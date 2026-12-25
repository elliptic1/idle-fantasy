import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import { JOBS, JOB_INDEX, MAGIC_JOB_IDS, isSpell } from '../src/jobs/data';
import {
  vfxPlan, vfxForAbility, vfxForSkill, familyOf, VFX_FAMILIES, VFX_CAP, VFX_CAP_REDUCED, VFX_LEVEL_MAX, VFX_ZOOM_MAX, type SpellPlan, type VfxFamily,
} from '../src/jobs/vfx/gen';
import { drawOver, drawUnder, lastOps, lastOpsWanted, OP_BUDGET, OP_BUDGET_REDUCED, zoomOf, type CastScene, type Ctx2D } from '../src/jobs/vfx/render';
import { JobBattle } from '../src/jobs/battle';

const allSpells = () => JOBS.flatMap(j => [...j.abilities, ...j.adv.abilities]).filter(isSpell);
const sig = (p: SpellPlan) => p.emitters.map(e => `${e.prim}/${e.motion}/${e.origin}`).join(',');

test('vfx: same spell, level and seed give exactly the same plan', () => {
  for (const fam of VFX_FAMILIES) for (let level = 1; level <= VFX_LEVEL_MAX; level++) {
    const a = vfxPlan({ id: `x_${fam}`, family: fam, level, seed: 12345 });
    const b = vfxPlan({ id: `x_${fam}`, family: fam, level, seed: 12345 });
    assert.deepEqual(a, b);
    assert.equal(JSON.stringify(a), JSON.stringify(b));
  }
});

test('vfx: each cast varies but keeps the spell identity; spells of one element differ', () => {
  for (const fam of VFX_FAMILIES) {
    const casts = [1, 2, 3, 4, 5].map(seed => vfxPlan({ id: 'ember', family: fam, level: 4, seed }));
    // identity: the same shapes, motions and rune geometry every cast
    for (const c of casts) { assert.equal(sig(c), sig(casts[0]), fam); assert.equal(c.rune.sides, casts[0].rune.sides); }
    // variation: counts / colours / particle seeds differ between casts
    assert.ok(new Set(casts.map(c => JSON.stringify(c.emitters.map(e => [e.count, e.colors, e.spread, e.seed])))).size === casts.length, `${fam} casts vary`);
  }
  // two fire spells look different from each other (identity comes from the spell id)
  const ids = ['ember', 'inferno', 'firestorm', 'flicker', 'kindle', 'comet'];
  const looks = new Set(ids.map(id => { const p = vfxPlan({ id, family: 'fire', level: 4, seed: 9 }); return `${sig(p)}|${p.emitters[0].colors[1]}|${p.rune.sides}`; }));
  assert.ok(looks.size >= 4, `fire spells have their own identity (${looks.size} distinct looks)`);
});

test('vfx: higher levels are bigger: more layers and particles, shafts, scorch, sweep, subtle zoom', () => {
  for (const fam of VFX_FAMILIES) {
    let prevLayers = 0;
    for (let level = 1; level <= VFX_LEVEL_MAX; level++) {
      const p = vfxPlan({ id: 'grow', family: fam, level, seed: 3 });
      assert.ok(p.emitters.length >= prevLayers, `${fam} L${level} layers`);
      prevLayers = p.emitters.length;
      assert.ok(p.particles <= VFX_CAP && p.particles === p.emitters.reduce((t, e) => t + e.count, 0));
      assert.ok(p.zoom >= 1 && p.zoom <= VFX_ZOOM_MAX, 'zoom is subtle');
      assert.ok(!('shake' in p), 'no screen shake, ever');
      if (level < 4) assert.equal(p.zoom, 1);
      if (level < 3) assert.equal(p.scorch, 'none');
    }
    const lo = vfxPlan({ id: 'grow', family: fam, level: 1, seed: 3 }), hi = vfxPlan({ id: 'grow', family: fam, level: 6, seed: 3 });
    assert.ok(hi.particles > lo.particles, `${fam}: L6 has more particles`);
    assert.ok(hi.emitters.length > lo.emitters.length, `${fam}: L6 has more layers`);
    assert.ok(hi.coverage > lo.coverage && hi.dim >= lo.dim);
  }
  assert.ok(vfxPlan({ id: 'f', family: 'fire', level: 7, seed: 1 }).zoom > 1);
  assert.ok(vfxPlan({ id: 'f', family: 'fire', level: 7, seed: 1 }).shafts > 0);
  assert.equal(vfxPlan({ id: 'f', family: 'fire', level: 6, seed: 1 }).scorch, 'burn');
  assert.equal(vfxPlan({ id: 'f', family: 'fire', level: 6, seed: 1 }).sweep, true);
});

test('vfx: reduced effects: small particle cap, no zoom, half dim, at most one shaft', () => {
  for (const fam of VFX_FAMILIES) for (const level of [1, 4, 8]) {
    const full = vfxPlan({ id: 'r', family: fam, level, seed: 7 });
    const red = vfxPlan({ id: 'r', family: fam, level, seed: 7, reduced: true });
    assert.ok(red.particles <= VFX_CAP_REDUCED, `${fam} L${level}: ${red.particles}`);
    assert.equal(red.zoom, 1);
    assert.ok(red.shafts <= 1 && red.dim <= full.dim && !red.sweep);
  }
});

test('vfx: every spell of every magic job has a plan; weapon skills never cast', () => {
  for (const ab of allSpells()) {
    const p = vfxForAbility(ab, { rank: 8, promoted: true, seed: 1 });
    assert.ok(p && VFX_FAMILIES.includes(p.family), ab.id);
  }
  for (const j of JOBS) for (const ab of [...j.abilities, ...j.adv.abilities]) if (!isSpell(ab)) assert.equal(vfxForAbility(ab, { rank: 8, promoted: true, seed: 1 }), null, `${j.id}: ${ab.name} is not a spell`);
  // families follow the spell: heals rise on allies, haste/protect shield the party, summons call a creature
  const ab = (id: string) => allSpells().find(a => a.id === id)!;
  assert.equal(familyOf(ab('mend')).family, 'heal');
  assert.equal(vfxForAbility(ab('mend_all'), { rank: 1, promoted: false, seed: 1 })!.target, 'party');
  assert.equal(familyOf(ab('ward')).family, 'support');
  assert.equal(familyOf(ab('quicken')).family, 'support');
  assert.equal(familyOf(ab('drag')).family, 'time');
  assert.equal(familyOf(ab('call_cinderwyrm')).family, 'summon');
  assert.equal(vfxForAbility(ab('call_cinderwyrm'), { rank: 1, promoted: false, seed: 1 })!.emitters[0].form, 'serpent');
  assert.equal(familyOf(ab('bolt')).family, 'lightning');
  assert.equal(familyOf(ab('tempest')).family, 'wind');
  assert.equal(familyOf(ab('learned_lore')).family, 'poison');
  // the promoted, high-rank version of a spell is a higher visual level
  const lo = vfxForAbility(ab('ember'), { rank: 1, promoted: false, seed: 1 })!, hi = vfxForAbility(ab('ember'), { rank: 6, promoted: true, seed: 1 })!;
  assert.ok(hi.level > lo.level);
  // mage hero-level skills grow with their index
  const s = E.skillList(JOB_INDEX.blackmage);
  assert.ok(vfxForSkill(s[4], 4, { rank: 1, promoted: false, seed: 1 }).level > vfxForSkill(s[0], 0, { rank: 1, promoted: false, seed: 1 }).level);
});

test('vfx: battle casts carry a plan only for magic jobs, seeded per cast', () => {
  const g = E.newGame(0, 42);
  const b = new JobBattle();
  b.begin(g, { boss: false, guardian: false, size: 1, family: 'Slime', level: 1, seed: 7, biome: 0, atSea: false });
  g.heroes[3].job = JOB_INDEX.blackmage;
  const m1 = b.act(g, 3, { atk: 10, crit: false, roll: 1, special: null, foeGold: 10 }, 1);
  assert.ok(m1.spell && m1.vfx, 'Black Mage casts with a plan');
  for (const id of ['warrior', 'knight', 'monk', 'thief', 'ninja', 'samurai', 'berserker', 'dragoon', 'ranger'] as const) {
    g.heroes[0].job = JOB_INDEX[id];
    for (let k = 0; k < 6; k++) {
      const r = b.act(g, 0, { atk: 10, crit: false, roll: 1, special: E.skillList(JOB_INDEX[id])[k % 5], foeGold: 10 }, 1);
      assert.equal(r.vfx, undefined, `${id} never gets a cast effect`);
    }
  }
  assert.ok(MAGIC_JOB_IDS.every(id => JOBS[JOB_INDEX[id]].abilities.some(isSpell)));
});

// ---- renderer: deterministic, within the op budget -------------------------------------------
function recorder() {
  const calls: string[] = [];
  const ctx: Ctx2D = {
    fillStyle: '', globalAlpha: 1,
    fillRect(x, y, w, h) { calls.push(`${this.fillStyle}@${x},${y},${w},${h}|${this.globalAlpha.toFixed(2)}`); },
    save() {}, restore() {},
  };
  return { ctx, calls };
}
const sceneFor = (plan: SpellPlan, t: number): CastScene => ({
  plan, t, caster: { x: 50, y: 250 }, target: { x: 90, y: 150 }, ground: { x: 90, y: 162 },
  allies: [{ x: 40, y: 240 }, { x: 50, y: 250 }, { x: 130, y: 240 }, { x: 140, y: 250 }], W: 180, H: 320,
});

test('vfx renderer: identical frames for identical input, pixel-snapped, within the op budget', () => {
  for (const fam of VFX_FAMILIES as VfxFamily[]) for (const reduced of [false, true]) {
    const plan = vfxPlan({ id: 'r_' + fam, family: fam, sub: fam === 'summon' ? 'ice' : undefined, level: VFX_LEVEL_MAX, seed: 99, reduced });
    for (let t = 0; t <= 1; t += 0.04) {
      const a = recorder(), b = recorder();
      drawUnder(a.ctx, sceneFor(plan, t)); drawOver(a.ctx, sceneFor(plan, t));
      const opsA = lastOpsWanted();
      drawUnder(b.ctx, sceneFor(plan, t)); drawOver(b.ctx, sceneFor(plan, t));
      assert.deepEqual(a.calls, b.calls, `${fam} t=${t}`);
      assert.ok(opsA <= (reduced ? OP_BUDGET_REDUCED : OP_BUDGET), `${fam} L8 t=${t.toFixed(2)}: wants ${opsA} ops (nothing may be dropped)`);
      for (const c of a.calls) { const [x, y] = c.split('@')[1].split(','); assert.ok(Number.isInteger(+x) && Number.isInteger(+y), 'pixel-snapped'); }
    }
  }
  // something is actually drawn mid-effect, and zoom peaks at the impact then returns to 1
  const p = vfxPlan({ id: 'z', family: 'fire', level: 7, seed: 1 });
  const r = recorder(); drawUnder(r.ctx, sceneFor(p, 0.6)); drawOver(r.ctx, sceneFor(p, 0.6));
  assert.ok(r.calls.length > 50);
  assert.ok(zoomOf(p, 0.7) > zoomOf(p, 0.55) && zoomOf(p, 1) < 1.001 && zoomOf(p, 0.2) === 1);
});

// Peaceful View draws the fight as a miniature on the map: `k` screen px per stage unit, feet at (90, 256).
const miniScene = (plan: SpellPlan, t: number, k: number): CastScene => {
  const top = 248 - 256 / k;
  const foe = (x: number) => ({ target: { x, y: 158 }, ground: { x, y: 178 } });
  return { ...sceneFor(plan, t), ...foe(90), mini: { top, px: 1 / k, foes: plan.target === 'foe' ? [foe(90), foe(62), foe(118)] : [] } };
};
const markRec = () => {
  const marks: { x: number; y: number; w: number; h: number; a: number }[] = [];
  const ctx = { fillStyle: '', globalAlpha: 1, fillRect(x: number, y: number, w: number, h: number) { marks.push({ x, y, w, h, a: ctx.globalAlpha }); } };
  return { marks, ctx: ctx as unknown as Ctx2D };
};

/** What a cast draws over the sprites (drawUnder first, as in the game: it starts the frame's draw budget). */
const overMarks = (s: CastScene) => {
  const { marks, ctx } = markRec();
  drawUnder(ctx, s); marks.length = 0; drawOver(ctx, s);
  return marks;
};

test('Peaceful View: no spell dims the map, so there is no dark box round the fight (Todd 2026-12-22)', () => {
  for (const family of VFX_FAMILIES) for (const level of [1, 5, VFX_LEVEL_MAX]) for (let t = 0; t <= 1; t += 0.05) {
    const { marks, ctx } = markRec();
    drawUnder(ctx, miniScene(vfxPlan({ id: family, family, level, seed: 12 }), t, 0.28));
    assert.ok(marks.every(m => m.w * m.h < 400), `${family} L${level} t=${t}`);
  }
});

test('Peaceful View: holy columns and lightning come from the top of the screen and land on the foes', () => {
  for (const family of ['holy', 'lightning'] as const) for (const k of [0.2, 0.28, 0.6]) {
    const s = miniScene(vfxPlan({ id: family, family, level: 1, seed: 12 }), 0.65, k);
    const marks = overMarks(s);
    assert.ok(marks.some(m => Math.abs(m.y - s.mini!.top) <= 1), `${family} starts at the screen top`);
    const y = family === 'holy' ? s.ground.y : s.target.y;
    assert.ok(marks.some(m => Math.abs(m.x + m.w / 2 - s.target.x) <= 6 && Math.abs(m.y + m.h - y) <= 6), `${family} hits the foe`);
  }
});

test('Peaceful View: every attack spell stays with the fight, never strewn over the map', () => {
  for (const family of VFX_FAMILIES) for (const level of [1, 5, VFX_LEVEL_MAX]) for (const t of [0.5, 0.65, 0.8]) {
    const plan = vfxPlan({ id: family, family, level, seed: 12 });
    if (plan.target !== 'foe') continue;
    const s = miniScene(plan, t, 0.28);
    const marks = overMarks(s);
    // Near the ground (the sky part of a bolt may wander), everything is around the foes.
    const near = marks.filter(m => m.y + m.h > 120);
    assert.ok(near.every(m => m.x > 62 - 75 && m.x + m.w < 118 + 75), `${family} L${level} t=${t}`);
  }
});

test('Peaceful View: ice and dark pillars stand on the foes, not beside them', () => {
  for (const family of ['ice', 'dark'] as const) {
    const s = miniScene(vfxPlan({ id: family, family, level: 6, seed: 12 }), 0.65, 0.28);
    const marks = overMarks(s);
    const pillars = marks.filter(m => m.h > 30 && m.y > 60);
    assert.ok(pillars.length, `${family} has pillars`);
    for (const m of pillars) assert.ok(s.mini!.foes.some(f => Math.abs(m.x + m.w / 2 - f.target.x) <= 12), `${family} ${m.x}`);
  }
});

test('Peaceful View: falling fire pillars drop on the foes and stop at their feet', () => {
  let seen = 0;
  for (let t = 0.4; t < 0.95; t += 0.03) {
    const s = miniScene({ ...vfxPlan({ id: 'fire', family: 'fire', level: 6, seed: 12 }), shafts: 0 }, t, 0.28);   // (light shafts slant)
    for (const m of overMarks(s).filter(m => m.h > 15 && m.h < 40)) {
      seen++;
      assert.ok(m.y + m.h <= s.ground.y + 1 && s.mini!.foes.some(f => Math.abs(m.x + m.w / 2 - f.target.x) <= 12), JSON.stringify(m));
    }
  }
  assert.ok(seen > 0);
});

test('Peaceful View: no cast runs out of draw budget, so the hit on the foe is always drawn', () => {
  let worst = 0;
  for (const family of VFX_FAMILIES) for (let level = 1; level <= VFX_LEVEL_MAX; level++) for (const k of [0.2, 0.28]) for (const one of [false, true]) for (const seed of [3, 12, 40]) {
    const plan = vfxPlan({ id: family, family, sub: family === 'summon' ? 'lightning' : undefined, level, seed });
    for (let t = 0.4; t <= 0.96; t += 0.04) {
      const s = miniScene(plan, t, k);
      if (one) s.mini!.foes.length = Math.min(1, s.mini!.foes.length);
      overMarks(s);
      worst = Math.max(worst, lastOpsWanted());
      assert.ok(lastOpsWanted() <= OP_BUDGET, `${family} L${level} k=${k} one=${one} t=${t.toFixed(2)}: ${lastOpsWanted()}`);
    }
  }
  assert.ok(worst > 100);
});

test('spells rank up: Ember, Ember II, Ember III are each bigger, and every magic job has spells to rotate (Todd 2026-12-25)', async () => {
  const { spellRank, rankedName, SPELL_RANK_AFTER } = await import('../src/jobs/data');
  const ember = allSpells().find(a => a.id === 'ember')!, slash = JOBS[JOB_INDEX.warrior].abilities[0];
  assert.deepEqual([1, 1 + SPELL_RANK_AFTER[0], 1 + SPELL_RANK_AFTER[1]].map(lv => rankedName(ember, lv)), ['Ember', 'Ember II', 'Ember III']);
  assert.equal(spellRank(slash, 99), 0); assert.equal(rankedName(slash, 99), slash.name);
  const plans = [1, 11, 26].map(heroLevel => vfxForAbility(ember, { rank: 1, heroLevel, promoted: false, seed: 5 })!);
  assert.ok(plans[0].level < plans[1].level && plans[1].level < plans[2].level);
  assert.ok(plans[0].particles < plans[1].particles && plans[1].particles < plans[2].particles);
  assert.ok(!plans[0].flash && plans[2].emitters.length > plans[0].emitters.length);
  // the fight names the rank
  const g = E.newGame(0, 42); g.heroes[3].job = JOB_INDEX.blackmage; g.heroes[3].level = 30;
  const b = new JobBattle(); b.begin(g, { boss: false, guardian: false, size: 1, family: 'Slime', level: 1, seed: 7, biome: 0, atSea: false });
  const names = new Set<string>();
  for (let k = 0; k < 24; k++) { const r = b.act(g, 3, { atk: 10, crit: false, roll: 1, special: null, foeGold: 10 }, 1); if (r.spell && r.name) names.add(r.name); }
  assert.ok(names.size >= 5, `a Lv 30 Black Mage rotates its spells: ${[...names].join(', ')}`);
  assert.ok([...names].some(n => / III?$/.test(n)), [...names].join(', '));
  for (const id of MAGIC_JOB_IDS) assert.ok(JOBS[JOB_INDEX[id]].abilities.filter(isSpell).length >= 6, `${id} has at least 6 spells`);
  // a variety spell stands in for one that hits at least as hard (so fights are no easier), and each can be seen
  const kinds = ['magic', 'summon', 'lore', 'terrain'];
  for (const j of JOBS) for (const v of j.abilities.filter(a => a.alt)) {
    assert.ok(kinds.includes(v.kind) && isSpell(v), v.id);
    assert.ok([...j.abilities, ...j.adv.abilities].some(a => !a.alt && kinds.includes(a.kind) && a.power * (a.hits ?? 1) >= v.power), `${j.id}: ${v.name} can stand in for something`);
  }
});
