// Smarter hero turns (Todd): utility-scoring battle AI (jobs/ai.ts). The White Mage heals,
// wards or attacks by the fight's state; hybrids (Red Mage, Paladin) support only when the need is
// clearly high. Live fights go through world.ts on stand-in canvases (as in world.test.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import { chooseAction, scoreActions, type BattleSnapshot } from '../src/jobs/ai';
import { JobBattle } from '../src/jobs/battle';
import { JOBS, JOB_INDEX, JOB_LEVEL_MAX, type JobId } from '../src/jobs/data';
import { jobLevelUp } from '../src/jobs/progression';
import { levelAtRatio } from '../tools/combat-parties';

const job = (j: JobId) => JOBS[JOB_INDEX[j]];
const ally = (hp: number, down = false) => ({ hp, down, airborne: false });
function snap(j: JobId, over: Partial<BattleSnapshot> = {}): BattleSnapshot {
  return {
    self: 0, allies: [ally(1), ally(1), ally(1), ally(1)],
    learned: job(j).abilities.filter(a => a.jl <= JOB_LEVEL_MAX), cooldowns: {},
    foe: { hpFrac: 1, boss: false, weak: [], own: 'earth', terrain: 'storm' },
    status: { protect: false, haste: false, slow: false, song: false, cover: false, stolen: false },
    threat: 0.1, mag: job(j).mag, ...over,
  };
}
const ATTACKS = new Set(['attack', 'strike', 'magic']);

test('AI: the White Mage heals an ally at 25% instead of attacking', () => {
  const c = chooseAction(job('whitemage'), snap('whitemage', { allies: [ally(1), ally(0.25), ally(0.95), ally(1)] }));
  assert.ok(c.rule === 'heal' || c.rule === 'healAll', c.rule);
  if (c.rule === 'heal') assert.equal(c.target, 1);
  // Overheal is wasted: a light scratch is not worth a turn.
  assert.ok(ATTACKS.has(chooseAction(job('whitemage'), snap('whitemage', { allies: [ally(1), ally(0.85), ally(1), ally(1)] })).rule));
});

test('AI: the White Mage attacks when everyone is above 90%', () => {
  for (const hp of [0.91, 0.95, 1]) {
    const c = chooseAction(job('whitemage'), snap('whitemage', { allies: [ally(hp), ally(hp), ally(1), ally(hp)], threat: 0.05 }));
    assert.ok(ATTACKS.has(c.rule), `at ${hp}: ${c.rule}`);
  }
});

test('AI: Protect is never recast while active; a telegraphed blow makes it worth casting', () => {
  const boss = { hpFrac: 1, boss: true, weak: [], own: 'earth' as const, terrain: 'storm' as const };
  assert.equal(chooseAction(job('whitemage'), snap('whitemage', { foe: boss })).rule, 'protect', 'boss start: ward');
  const on = snap('whitemage', { foe: boss, status: { protect: true, haste: false, slow: false, song: false, cover: false, stolen: false } });
  assert.ok(!scoreActions(job('whitemage'), on).some(c => c.rule === 'protect'), 'not scored while active');
  const mid = { ...boss, hpFrac: 0.5 };
  assert.notEqual(chooseAction(job('whitemage'), snap('whitemage', { foe: mid })).rule, 'protect');
  assert.equal(chooseAction(job('whitemage'), snap('whitemage', { foe: mid, telegraph: true })).rule, 'protect', 'brace for the big blow');
  // Live: a White Mage at a boss wards once, then does something else while the ward holds.
  const g = E.newGame(0, 9);
  g.renown = 9; E.earnXp(g, 1e12);
  g.heroes[0].job = JOB_INDEX.whitemage;
  for (let k = 0; k < 8; k++) jobLevelUp(g, 0);
  const b = new JobBattle();
  b.begin(g, { boss: true, guardian: true, size: 3, family: 'Dragon', level: E.partyPower(g), seed: 5, biome: 0, atSea: false });
  const act = () => b.act(g, 0, { atk: 10, crit: false, roll: 1, special: null, foeGold: 1 }, 1).choice;
  assert.equal(act(), 'protect');
  for (let t = 0; t < 3; t++) { b.newRound(); assert.notEqual(act(), 'protect', `turn ${t + 2}: ward still up`); }
});

test('AI: the Red Mage heals only when the need is high and no White Mage can act first', () => {
  const rdm = job('redmage');
  assert.ok(ATTACKS.has(chooseAction(rdm, snap('redmage', { allies: [ally(1), ally(0.4), ally(1), ally(1)] })).rule), 'ally at 40%: attack');
  assert.ok(ATTACKS.has(chooseAction(rdm, snap('redmage', { allies: [ally(1), ally(0.25), ally(1), ally(1)], healerReady: true })).rule), 'the White Mage will heal');
  const c = chooseAction(rdm, snap('redmage', { allies: [ally(1), ally(0.25), ally(1), ally(1)], healerReady: false }));
  assert.equal(c.rule, 'heal'); assert.equal(c.target, 1);
  // Paladin: Cover for a low ally first.
  const p = chooseAction(job('paladin'), snap('paladin', { allies: [ally(0.9), ally(1), ally(0.2), ally(1)] }));
  assert.equal(p.rule, 'cover'); assert.equal(p.target, 2);
});

test('AI: no double-healing one target in a round (intent reservation)', () => {
  const s = snap('whitemage', { allies: [ally(1), ally(0.45), ally(0.48), ally(1)], reserved: [1] });
  const c = chooseAction(job('whitemage'), s);
  if (c.rule === 'heal') assert.equal(c.target, 2, 'heals the other wounded ally');
});

// ---- live: the Cinder Drake (a guardian dragon) with a White Mage / Red Mage / Paladin party ----
const noop = () => {};
const fakeCtx: unknown = new Proxy({}, {
  get: (_t, k) => k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }) : k === 'measureText' ? () => ({ width: 10 }) : noop,
  set: () => true,
});
const g0 = globalThis as unknown as { document?: unknown };
g0.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => fakeCtx }) };
(globalThis as unknown as { ImageData?: unknown }).ImageData ??= class { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} };
const { World } = await import('../src/world');
const signals = new Proxy({}, { get: () => noop }) as never;

function supportParty(seed: number) {
  const g = E.newGame(0, 300 + seed);
  g.renown = 5;
  const jobs: JobId[] = ['paladin', 'whitemage', 'redmage', 'blackmage'];
  g.heroes.forEach((h, i) => { h.level = 22; h.job = JOB_INDEX[jobs[i]]; });
  E.earnXp(g, 1e13);
  for (let i = 0; i < 4; i++) for (let k = 0; k < 8; k++) jobLevelUp(g, i);
  g.xp = 0;
  g.gear.forEach((r, k) => { r.level = 30 - Math.floor(k / 3) * 2; r.tier = 4; });
  return g;
}
function drake(r: number, seed: number) {
  const g = supportParty(seed);
  const w = new World({ getContext: () => fakeCtx } as never, g, signals) as unknown as Record<string, any>;
  w.nextEnemy = 1e9; w.nextChest = 1e9; g.hp = 1;
  w.startBattle({ p: w.ahead(1.2, 0), look: { archetype: 5, hue: 210, size: 3, seed: 40 + seed }, name: 'Cinder Drake', boss: true, level: levelAtRatio(E.partyPower(g), r), interior: 'boss' });
  const b = w.battle, jb = w.jobs, rules = new Set<string>();
  let won = false;
  const real = jb.act.bind(jb);
  jb.act = (...a: unknown[]) => { const o = real(...a); rules.add(o.choice); return o; };
  for (let f = 0; f < 30 * 400 && w.battle; f++) { w.update(1 / 30, 0); if (w.battle) won = b.hp <= 0; }
  return { won, rounds: b.round as number, rules };
}

test('Cinder Drake: winnable at the intended power, lost below it; healers heal and ward', () => {
  const even = [0, 1, 2, 3].map(k => drake(1, k));
  const low = [0, 1, 2, 3].map(k => drake(0.65, k));
  assert.ok(even.filter(x => x.won).length >= 3, `even: ${even.map(x => x.won).join(',')}`);
  const er = even.reduce((t, x) => t + x.rounds, 0) / even.length;
  assert.ok(er >= 6 && er <= 10, `even: ${er.toFixed(1)} rounds (healing does not drag it out)`);
  assert.ok(low.filter(x => x.won).length <= 1, `below power: ${low.map(x => x.won).join(',')}`);
  const used = new Set(even.flatMap(x => [...x.rules]));
  for (const r of ['heal', 'protect']) assert.ok(used.has(r), `the party used ${r} (${[...used].join(', ')})`);
});
