// Level-gap travel (Todd 2026-12-12: "I'm at level 16-18 but still ... in the level one zone, because
// it takes so long to walk places. Even if monsters run up to me and we make contact, I shouldn't
// have to stop to fight them if they're so far below my level ... I don't want to change [the world
// size]"). src/bigworld/level-gap.ts: swat-in-passing, the faster walk, the nudge onward.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import * as LG from '../src/bigworld/level-gap';
import { etaSeconds } from '../src/bigworld/travel';
import { planet } from '../src/bigworld/gen';
import { RADIUS, walk, tangent, angle } from '../src/bigworld/sphere';

// ---- 1. pass-through ----------------------------------------------------------------------

test('swat threshold: SWAT_GAP levels below the party and more pass through, less stop', () => {
  assert.equal(LG.SWAT_GAP, 5);
  assert.equal(LG.passThrough({ gap: LG.SWAT_GAP }), true);
  assert.equal(LG.passThrough({ gap: LG.SWAT_GAP - 0.01 }), false);
  assert.equal(LG.passThrough({ gap: 14 }), true);
  assert.equal(LG.passThrough({ gap: 0 }), false);
  assert.equal(LG.passThrough({ gap: -3 }), false);
  assert.equal(LG.passThrough({ gap: NaN }), false);
});

test('swat exemptions: bosses, guardians, interiors, quest targets and rares always stop the party', () => {
  for (const k of ['boss', 'guardian', 'interior', 'quest', 'rare'] as const) {
    assert.equal(LG.passThrough({ gap: 30, [k]: true }), false, k);
  }
});

test('level gaps: a Lv 17 party in the home lands is far over; a fresh party is not', () => {
  const g = E.newGame(0, 11);
  g.heroes.forEach(h => h.level = 17);
  g.land = 0; g.level = E.encounterLevel(0, E.partyPower(g));
  // The encounter lift (power - 1.5) is taken off, as the XP falloff does.
  assert.ok(LG.levelGapOf(g, g.level) >= 13, `gap ${LG.levelGapOf(g, g.level)}`);
  assert.ok(Math.abs(LG.levelGapOf(g, g.level) - LG.landGapOf(g, 0)) < 1e-9);
  const f = E.newGame(0, 11);
  f.land = 0; f.level = E.encounterLevel(0, E.partyPower(f));
  assert.ok(LG.levelGapOf(f, f.level) < LG.SWAT_GAP);
  // XP still flows through the falloff (tiny or nothing): a swat pays what the fight would.
  assert.ok(E.xpGap(g, g.level) < E.xpGap(f, f.level));
});

// ---- 2. faster walk -----------------------------------------------------------------------

test('walk speed: 1x up to SPEED_GAP_START, linear to SPEED_MAX at SPEED_GAP_FULL, capped', () => {
  assert.equal(LG.travelSpeed(-5), 1);
  assert.equal(LG.travelSpeed(0), 1);
  assert.equal(LG.travelSpeed(LG.SPEED_GAP_START), 1);
  assert.equal(LG.travelSpeed(NaN), 1);
  const mid = (LG.SPEED_GAP_START + LG.SPEED_GAP_FULL) / 2;
  assert.ok(Math.abs(LG.travelSpeed(mid) - (1 + LG.SPEED_MAX) / 2) < 1e-9);
  assert.equal(LG.travelSpeed(LG.SPEED_GAP_FULL), LG.SPEED_MAX);
  assert.equal(LG.travelSpeed(99), LG.SPEED_MAX);
  assert.ok(LG.SPEED_MAX >= 2 && LG.SPEED_MAX <= 2.5);
  // Monotone and continuous (no jumps at ring borders).
  let prev = 1;
  for (let gap = 0; gap <= 20; gap += 0.05) {
    const v = LG.travelSpeed(gap);
    assert.ok(v >= prev - 1e-12 && v - prev < 0.02, `gap ${gap}`);
    prev = v;
  }
});

test('walk speed eases (frame-rate independent) and the stride cadence takes part of it', () => {
  let a = 1, b = 1;
  for (let k = 0; k < 30; k++) a = LG.easeSpeed(a, 2, 1 / 30);
  for (let k = 0; k < 120; k++) b = LG.easeSpeed(b, 2, 1 / 120);
  assert.ok(Math.abs(a - b) < 1e-3, `${a} vs ${b}`);
  assert.ok(a > 1 && a < 2);
  // Per-frame change stays small: no jolt when the target jumps.
  assert.ok(LG.easeSpeed(1, LG.SPEED_MAX, 1 / 30) - 1 < 0.05);
  assert.equal(LG.easeSpeed(1.5, 1.5, 0), 1.5);
  assert.equal(LG.strideRate(1), 1);
  assert.ok(LG.strideRate(LG.SPEED_MAX) > 1 && LG.strideRate(LG.SPEED_MAX) < LG.SPEED_MAX);
});

test('ETAs follow the faster walk on land (world size unchanged)', () => {
  const seed = 5, pl = planet(seed), a = pl.spawn;
  const b = walk(a, tangent(a, [0, 0, 1]), 3000).p;
  const base = etaSeconds(seed, a, b, 8);
  const fresh = etaSeconds(seed, a, b, 8, 1);
  const strong = etaSeconds(seed, a, b, 8, 18);
  assert.ok(Math.abs(base - fresh) / base < 1e-9, 'a fresh party walks at the plain pace');
  assert.ok(strong < base && strong >= base / LG.SPEED_MAX - 1e-6, `${strong} vs ${base}`);
  assert.ok(Math.abs(angle(a, b) * RADIUS - 3000) < 1, 'distances are untouched');
});

// ---- 3. the nudge onward ----------------------------------------------------------------

test('hint: only far over the lands, once per zone entry, and at most every 10 minutes', () => {
  assert.equal(LG.HINT_GAP, 8);
  assert.equal(LG.HINT_COOLDOWN_MS, 10 * 60_000);
  const t0 = 1_000_000_000;
  assert.equal(LG.hintDue(LG.HINT_GAP - 0.1, 3, t0, {}), false);
  assert.equal(LG.hintDue(LG.HINT_GAP, 3, t0, {}), true);
  const s = { gapHintAt: t0, gapHintZone: 3 };
  assert.equal(LG.hintDue(12, 3, t0 + 60 * 60_000, s), false, 'same zone: never again until it changes');
  assert.equal(LG.hintDue(12, 4, t0 + 60_000, s), false, 'new zone but on cooldown');
  assert.equal(LG.hintDue(12, 4, t0 + LG.HINT_COOLDOWN_MS - 1, s), false);
  assert.equal(LG.hintDue(12, 4, t0 + LG.HINT_COOLDOWN_MS, s), true);
  assert.equal(LG.hintDue(12, 4, t0 - 5000, s), true, 'a clock set back does not lock it out');
});

test('hint: points outward (away from home) to the nearest ring that fits, names its zone and level', () => {
  const seed = 5, pl = planet(seed);
  const p = walk(pl.spawn, tangent(pl.spawn, [0, 0, 1]), 500).p;
  const h = LG.zoneHint(seed, p, tangent(p, [1, 0, 0]), 17);
  assert.ok(h, 'a Lv 17 party near home gets a hint');
  assert.ok(h!.level > 1 && h!.level <= 60);
  assert.match(h!.detail, /^Head (north|north-east|east|south-east|south|south-west|west|north-west) to .+ \(Lv \d+\)\.$/);
  assert.equal(h!.title, 'Your party has outgrown this area');
  // That ring fits (gap <= FIT_GAP) and the one before it did not.
  const fit = LG.fitRing(17, 2)!;
  assert.equal(fit, h!.level);
  // Lands at the target ring are the zone named (outward = away from home).
  const out = tangent(p, [p[0] - pl.spawn[0], p[1] - pl.spawn[1], p[2] - pl.spawn[2]]);
  assert.equal(h!.dir, LG.compassOf(p, out, pl.spawn));
  // No ring fits a party past everything: no hint.
  assert.equal(LG.zoneHint(seed, p, out, 500), null);
});

// ---- the live walk: a Lv 18 party crossing the Lv 1 lands --------------------------------

const noop = () => {};
const stub: any = new Proxy(function () {}, {
  get: (_t, k) => k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h })
    : k === 'getTransform' ? () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 })
    : k === 'measureText' ? (t: string) => ({ width: String(t).length * 4 })
    : k === 'getImageData' ? (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(Math.max(1, w * h * 4)), width: w, height: h })
    : k === Symbol.toPrimitive ? () => 0 : stub,
  apply: () => stub, set: () => true,
});
const g0 = globalThis as any;
g0.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => stub }) };
g0.ImageData ??= class { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} };
g0.DOMMatrix ??= class { a: number; b: number; c: number; d: number; e: number; f: number; constructor(m: number[] = [1, 0, 0, 1, 0, 0]) { [this.a, this.b, this.c, this.d, this.e, this.f] = m; } };
g0.OffscreenCanvas ??= class { constructor(public width: number, public height: number) {} getContext() { return stub; } };
const { World } = await import('../src/world');

/** Walk a party of hero level `lv` near home for `secs` s; count fights, swats, kills and how far it went. */
function trek(seed: number, lv: number, secs: number) {
  const g = E.newGame(0, seed);
  g.heroes.forEach(h => h.level = lv);
  g.totalKills = 50;   // past the gentle opening fights
  const kills: string[] = [], toasts: { title: string; detail: string }[] = [];
  const signals = new Proxy({}, { get: (_t, k) => k === 'toast' ? (n: { title: string; detail: string }) => toasts.push(n) : noop });
  const w = new World({ width: 0, height: 0, getContext: () => stub } as never, g, signals as never);
  const W = w as unknown as Record<string, any>;
  for (const q of W.chart.pois) if (q.kind === 'lair') W.lairBlock.set(q.id, 1e12);
  w.events.on('kill', (e: { monsterType: string }) => kills.push(e.monsterType));
  const decide: string[] = [];
  const dec = W.decide.bind(w);
  W.decide = (k: string, s: string) => { decide.push(`${k}: ${s}`); return dec(k, s); };
  let battleFrames = 0, maxMul = 1, fightsStarted = 0;
  const start = W.pos;
  let walked = 0, last = start;
  const sb = W.startBattle.bind(w);
  let rares = 0;
  W.startBattle = (foe: { rare?: boolean }) => { fightsStarted++; if (foe.rare) rares++; return sb(foe); };
  for (let f = 0; f < 30 * secs; f++) {
    w.update(1 / 30, 0);
    if (f % 2 === 0) w.draw();
    if (W.battle && !W.battle.foe.rare) battleFrames++;   // a rare (a Golden Jelly) is still a fight of its own
    maxMul = Math.max(maxMul, W.gapMul);
    walked += angle(last, W.pos) * RADIUS; last = W.pos;
  }
  const swats = decide.filter(s => s.startsWith('swat:')).length;
  const easy = decide.filter(s => s.startsWith('easy:')).length;
  return { g, rares, swats, easy, kills: kills.length, battleFrames, maxMul, walked, fightsStarted, toasts, decide, W };
}

test('a Lv 18 party in the Lv 1 lands walks on: contacts are "too easy" walk-pasts, no stops, faster walk, a hint', () => {
  const r = trek(3, 18, 150);
  assert.ok(r.maxMul > 2 && r.maxMul <= LG.SPEED_MAX + 1e-9, `walk multiplier ${r.maxMul}`);
  assert.equal(r.battleFrames, 0, 'no frame is spent in a stopping fight (rares aside)');
  // Todd 2026-12-13: no XP in it, so no fight and no kill: the party walks past ("too easy").
  // (At least two in 150 s: wild groups are fewer and further apart since 2026-12-27, it was three.)
  assert.ok(r.easy >= 2, `contacts are walked past as too easy (${r.easy})`);
  assert.ok(r.fightsStarted - r.swats <= r.rares, `no non-rare fight starts (${r.fightsStarted} started, ${r.swats} nuisance swats, ${r.rares} rares)`);
  assert.ok(r.swats <= Math.ceil(r.easy / 2), `only nuisances are swatted (${r.swats} of ${r.easy})`);
  assert.ok(r.kills >= r.swats, 'a nuisance swat still counts as a kill (quests, bestiary, achievements)');
  assert.ok(r.toasts.some(t => t.title === 'Your party has outgrown this area'), r.toasts.map(t => t.title).join(' | '));
  const hints = r.toasts.filter(t => t.title === 'Your party has outgrown this area');
  assert.equal(hints.length, 1, 'shown once');
  assert.ok(r.g.world!.gapHintAt !== undefined && r.g.world!.gapHintZone !== undefined, 'cooldown persisted in the save');
  console.log(`  Lv 18: walked ${r.walked.toFixed(0)} tiles in 150 s, x${r.maxMul.toFixed(2)}, swats ${r.swats}, kills ${r.kills}; ${hints[0]?.detail}`);
});

test('a Lv 1 party near home still stops and fights, at the normal pace, with no hint', () => {
  const r = trek(3, 1, 150);
  assert.equal(r.maxMul, 1);
  assert.equal(r.swats, 0);
  assert.ok(!r.toasts.some(t => t.title === 'Your party has outgrown this area'));
  console.log(`  Lv 1: walked ${r.walked.toFixed(0)} tiles in 150 s, fights ${r.fightsStarted}, battle frames ${r.battleFrames}`);
});

test('too easy: a foe far below the party that stays on it (a nuisance) is swatted after NUISANCE_S; one walked past is not killed', () => {
  const g = E.newGame(0, 3);
  g.heroes.forEach(h => h.level = 18);
  g.totalKills = 50;
  const w = new World({ width: 0, height: 0, getContext: () => stub } as never, g, new Proxy({}, { get: () => noop }) as never);
  const W = w as unknown as Record<string, any>;
  for (const q of W.chart.pois) if (q.kind === 'lair') W.lairBlock.set(q.id, 1e12);
  const kills: string[] = [];
  w.events.on('kill', (e: { monsterType: string }) => kills.push(e.monsterType));
  for (let f = 0; f < 30 * 60 && !(W.enemy && W.enemy.swat && !W.enemy.rare); f++) { w.update(1 / 30, 0); W.battle = null; }
  const e = W.enemy;
  assert.ok(e && e.swat, 'a group far below the party');
  W.nextEnemy = 1e9;
  // Walked into: too easy, no fight, no kill; it stays on the map, no longer solid.
  e.p = W.ahead(0.3, 0); e.group = undefined;
  for (let f = 0; f < 10 && e.easy === undefined; f++) w.update(1 / 30, 0);
  assert.equal(e.easy !== undefined && e.left, true, 'walked past as too easy');
  assert.equal(kills.length, 0, 'no kill');
  assert.equal(W.battle, null, 'no fight');
  // It keeps on the party (pinned to it): a nuisance, swatted after NUISANCE_S.
  let t = 0;
  while (W.enemy === e && t < LG.NUISANCE_S + 2) { e.p = W.pos; w.update(1 / 30, 0); t += 1 / 30; }
  assert.notEqual(W.enemy, e, 'the nuisance is cleared');
  assert.ok(t > LG.NUISANCE_S - 0.1 && t < LG.NUISANCE_S + 1, `swatted after about ${LG.NUISANCE_S} s (${t.toFixed(2)} s)`);
  assert.equal(kills.length, 1, 'the nuisance swat is a kill');
});
