// Todd (2026-12-10): "my White Mage casts Mend to heal a party member, but at the same time
// something is shot toward the enemy." A heal / buff must show its effect only on the allies:
// no projectile, light shaft, bolt or damage aimed at a foe. Attack spells still go to the foe.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import { JOBS, JOB_INDEX, isSpell, type Ability } from '../src/jobs/data';
import { vfxForAbility } from '../src/jobs/vfx/gen';
import { castFocus, drawOver, drawUnder, type CastScene, type Ctx2D, type P } from '../src/jobs/vfx/render';
import { JobBattle } from '../src/jobs/battle';
import { aimsAtFoe } from '../src/party';

const allAbilities = () => JOBS.flatMap(j => [...j.abilities, ...j.adv.abilities]);
const byId = (id: string) => allAbilities().find(a => a.id === id)!;
const ALLY_KINDS = new Set<Ability['kind']>(['heal', 'healAll', 'raise', 'protect', 'haste']);

const W = 180, H = 320;
const FOE: P = { x: 150, y: 140 }, FOE_GROUND: P = { x: 150, y: 152 };
const ALLIES: P[] = [{ x: 20, y: 250 }, { x: 34, y: 262 }, { x: 48, y: 250 }, { x: 62, y: 262 }];

/** Every fillRect of a whole cast (t 0..1), ignoring full-screen dims. */
function marksOf(scene: (t: number) => CastScene) {
  const xs: number[] = [];
  const ctx: Ctx2D = { fillStyle: '', globalAlpha: 1, fillRect(x, _y, w) { if (w < W) xs.push(x); }, save() {}, restore() {} };
  for (let t = 0; t <= 1.0001; t += 0.02) { drawUnder(ctx, scene(t)); drawOver(ctx, scene(t)); }
  return xs;
}
const sceneFor = (ab: Ability, allies: P[]) => {
  const plan = vfxForAbility(ab, { rank: 8, promoted: true, seed: 1234 })!;
  const at = castFocus(plan.target, FOE, FOE_GROUND, allies);
  return (t: number): CastScene => ({ plan, t, caster: ALLIES[1], target: at.target, ground: at.ground, allies, W, H });
};

test('Mend (and every ally-targeted spell) draws nothing near the foe', () => {
  const support = allAbilities().filter(a => isSpell(a) && ALLY_KINDS.has(a.kind));
  assert.ok(support.some(a => a.id === 'mend') && support.length >= 4, support.map(a => a.id).join(','));
  for (const ab of support) {
    const xs = marksOf(sceneFor(ab, ab.kind === 'heal' || ab.kind === 'raise' ? [ALLIES[2]] : ALLIES));
    assert.ok(xs.length > 20, `${ab.id} draws its effect`);
    const near = xs.filter(x => x > 110);
    assert.equal(near.length, 0, `${ab.id}: ${near.length} marks drawn over the foe side (x ${Math.min(...near)}..)`);
  }
});

test('attack spells still land on the foe', () => {
  for (const id of ['fire', 'blizzard', 'thunder']) {
    const ab = allAbilities().find(a => isSpell(a) && a.kind === 'magic' && a.id.includes(id)) ?? allAbilities().find(a => isSpell(a) && a.kind === 'magic')!;
    const xs = marksOf(sceneFor(ab, ALLIES));
    assert.ok(xs.filter(x => x > 120).length > 20, `${ab.id} is drawn on the foe`);
  }
  assert.deepEqual(castFocus('foe', FOE, FOE_GROUND, ALLIES), { target: FOE, ground: FOE_GROUND });
});

test('a support turn throws no projectile at the foe; attacks and attack spells do', () => {
  const mend = byId('mend');
  assert.equal(aimsAtFoe({ support: true, vfx: vfxForAbility(mend, { rank: 1, promoted: false, seed: 1 })!, heals: [{ target: 2, amount: 30 }] }), false);
  assert.equal(aimsAtFoe({ support: true, physical: true }), false, 'song / steal / leap');
  assert.equal(aimsAtFoe({ support: false }), true, 'plain attack');
  assert.equal(aimsAtFoe(null), true);
  const bolt = allAbilities().find(a => isSpell(a) && a.kind === 'magic')!;
  assert.equal(aimsAtFoe({ support: false, vfx: vfxForAbility(bolt, { rank: 1, promoted: false, seed: 1 })! }), true);
  const slow = allAbilities().find(a => isSpell(a) && a.kind === 'slow');
  if (slow) assert.equal(aimsAtFoe({ support: true, vfx: vfxForAbility(slow, { rank: 1, promoted: false, seed: 1 })! }), true, 'Slow is cast at the foe');
});

test('White Mage Mend heals the wounded ally and deals no damage', () => {
  const g = E.newGame(0, 42);
  const b = new JobBattle();
  b.begin(g, { boss: false, guardian: false, size: 1, family: 'Slime', level: 1, seed: 7, biome: 0, atSea: false });
  g.heroes[1].job = JOB_INDEX.whitemage;
  b.hp[2] = 0.25;
  const r = b.act(g, 1, { atk: 10, crit: false, roll: 1, special: null, foeGold: 10 }, 1);
  assert.equal(r.choice, 'heal');
  assert.equal(r.name, 'Mend');
  assert.equal(r.support, true);
  assert.equal(r.dmg, 0, 'a heal deals no damage');
  assert.deepEqual(r.heals.map(h => h.target), [2]);
  assert.ok(r.vfx && r.vfx.target === 'ally');
  assert.equal(aimsAtFoe({ support: r.support, vfx: r.vfx, heals: r.heals }), false);
});
