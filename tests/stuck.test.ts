// Todd (2026-12-11, dev+61d9de6): the party in Sunpetal Downs, a Rock Golem group beside the way, "keeps
// walking, turning around and spinning in place without getting anywhere". The headless sim (ko-sim)
// stalled the same way for good on seeds 7 and 11, and the decision log (decide-log.ts) showed why: the
// berth round a group the party passes up was re-decided every frame against the current goal, with
// nothing kept. A chest (or the way on) beside the group flipped the target between "berth" and "chest"
// every ~1.5 s for ever (seed 7: a Puffcap pair); a berth point in a lake gave a route to "nearest" and a
// party pressed against the shore (seed 11: a Reef Golem pair). berth() now commits to one reachable
// step-round point (or none), and a stuck detector escalates when there is no net progress.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import { angle, norm, RADIUS, type V3 } from '../src/bigworld/sphere';
import { rescueParty } from '../src/bigworld/migrate';
import type { WorldSave } from '../src/bigworld/explore';
import { DecideLog } from '../src/bigworld/decide-log';
import { openGround } from './open-ground';

const noop = () => {};
const fakeCtx: unknown = new Proxy({}, {
  get: (_t, k) => k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }) : noop,
  set: () => true,
});
const g0 = globalThis as unknown as { document?: unknown };
g0.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => fakeCtx }) };
(globalThis as unknown as { ImageData?: unknown }).ImageData ??= class { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} };
const { World, STUCK_WINDOW, SHOVE_LEVEL, SHOVE_SECS } = await import('../src/world');
const signals = new Proxy({}, { get: () => noop }) as never;
const DT = 1 / 30;

/** A walking party (settled for 6 s) and a wild group planted relative to it, passed up ('ignore').
 *  `open`: start on open ground away from the walled home town (open-ground.ts). */
function setup(seed: number, fwd: number, side: number, open = false) {
  const g = E.newGame(0, seed);
  for (const h of g.heroes) h.level = 30;
  if (open) openGround(g);
  const w = new World({ getContext: () => fakeCtx } as never, g, signals);
  const W = w as unknown as Record<string, any>;
  W.dlog = new DecideLog(4000);
  W.nextChest = 1e9;
  W.folk.update = () => {};   // [talk-zoom] about groups, chests and getting stuck: no folk to stop and talk to (the party now talks to everyone it meets, which moved the walk into the home town, where nothing spawns)
  for (let f = 0; f < 30 * 6; f++) { w.update(DT, 0); W.battle = null; }
  W.nextEnemy = 0; W.spawnWaits = 9;
  for (let f = 0; f < 30 * 40 && !W.enemy; f++) { w.update(DT, 0); W.battle = null; W.nextEnemy = W.enemy ? 1e9 : 0; W.spawnWaits = 9; }
  const e = W.enemy;
  assert.ok(e, `a group spawned (seed ${seed})`);
  W.nextEnemy = 1e9;
  e.p = W.ahead(fwd, side); e.pick = { choice: 'ignore', why: 'trivial' }; e.traits = { temper: 'passive', aggro: 0, speed: 1 }; e.chase = undefined; e.tapped = false;
  return { w, W, g, e };
}

/** Times the logged target changed (each change is one decide-log 'target' entry). */
const targetChanges = (W: Record<string, any>) => (W.dlog as DecideLog).entries().filter(x => x.kind === 'target').length;

test('a chest right beside a passed-up group: the party gets the chest (or fights), no berth/chest flip-flop', () => {
  for (const seed of [7, 4242, 77]) for (const side of [0.3, -0.4]) {
    const { w, W } = setup(seed, 6, side, true);
    const e = W.enemy;
    // The chest one step past the group (the seed-7 stall: "berth Puffcap +1 (then chest)" <-> "chest").
    W.treasure = { p: W.ahead(7.2, side + 0.6), tier: 1 };
    const chest = W.treasure;
    let got = false, fought = false;
    for (let f = 0; f < 30 * 30; f++) {
      w.update(DT, 0);
      if (W.battle) { fought = true; break; }
      if (W.treasure !== chest) { got = true; break; }
    }
    const log = (W.dlog as DecideLog).toText();
    assert.ok(got || fought, `seed ${seed} side ${side}: neither got the chest nor fought ${e.name} in 30 s\n${log}`);
    assert.ok(targetChanges(W) <= 8, `seed ${seed} side ${side}: the target changed ${targetChanges(W)} times\n${log}`);
  }
});

test('walking on past a passed-up group: a step-round is decided once and finished', () => {
  for (const seed of [7, 11, 4242]) for (const [fwd, side] of [[6, 0], [5, 1], [6, -0.5]]) {
    const { w, W, e } = setup(seed, fwd, side, true);
    const p0 = W.pos as V3;
    let fought = false;
    for (let f = 0; f < 30 * 20; f++) { w.update(DT, 0); if (W.battle) { fought = true; break; } }
    const log = (W.dlog as DecideLog).entries();
    const steps = log.filter(x => x.kind === 'berth' && /step round on the/.test(x.msg)).length;
    assert.ok(steps <= 3, `seed ${seed} (${fwd}, ${side}): ${steps} step-rounds started\n${(W.dlog as DecideLog).toText()}`);
    if (!fought) assert.ok(angle(p0, W.pos) * RADIUS > 12, `seed ${seed} (${fwd}, ${side}): got only ${(angle(p0, W.pos) * RADIUS).toFixed(1)} tiles past ${e.name} in 20 s\n${(W.dlog as DecideLog).toText()}`);
  }
});

test('stuck detector: no net progress escalates (replan, wider berth, then fight or walk on) and logs it', () => {
  const { w, W } = setup(7, 4, 0.5, true);
  // Pin the party where it stands, turning all the while (whatever holds it there, the detector must
  // notice: turning in place never counted for stalled()).
  W.steerToward = () => 1;
  const p0 = W.pos as V3;
  let fought = false;
  for (let f = 0; f < 30 * (STUCK_WINDOW * 4 + 3); f++) { w.update(DT, 0); W.game.world.p = p0; if (W.battle) { fought = true; break; } }
  const esc = (W.dlog as DecideLog).entries().filter(x => x.kind === 'escalate').map(x => x.msg);
  assert.ok(esc.length >= 3, `escalations: ${JSON.stringify(esc)}\n${(W.dlog as DecideLog).toText()}`);
  assert.match(esc[0], /1: replan/);
  assert.match(esc[1], /2: wider step-round/);
  assert.match(esc[2], /3: (fight|walk on through)/);
  // A trivial group and a healthy party: it fights the group in the way.
  assert.ok(fought || /fight/.test(esc[2]), 'dealt with the group');
});

test('stuck detector stays quiet on an ordinary walk', () => {
  const g = E.newGame(0, 11);
  for (const h of g.heroes) h.level = 30;
  const w = new World({ getContext: () => fakeCtx } as never, g, signals);
  const W = w as unknown as Record<string, any>;
  W.dlog = new DecideLog(4000);
  for (let f = 0; f < 30 * 90; f++) { w.update(DT, 0); W.battle = null; W.enemy = null; W.nextEnemy = 1e9; }
  const esc = (W.dlog as DecideLog).entries().filter(x => x.kind === 'escalate');
  assert.equal(esc.length, 0, (W.dlog as DecideLog).toText());
});

/**
 * The two stalls exactly as the headless sim (tools/ko-sim.ts, NO_NUDGE=1) froze on big-world 61d9de6:
 * the party's state at minute 38 (seed 7) and 36 (seed 11), each with a group it had passed up standing
 * right on the party's spot. On 61d9de6 the seed-11 party got 1.1 tiles from there in 60 s (the sim
 * stayed there for the remaining two hours; seed 7's stall needs more of its history than this state
 * to come back); now each walks on (or fights its way out).
 */
const FROZEN = [
  { seed: 7, p: [-0.8652999749759825, 0.058112840558388244, -0.4978743326069334], f: [-0.4907536511653838, 0.10402484768157927, 0.8650662893285515], detourSide: -1,
    e: { p: [-0.8653029015571502, 0.05811493395041611, -0.49786900185562394], pick: { choice: 'ignore', why: 'trivial' }, traits: { temper: 'passive', aggro: 0, speed: 1.40184 }, left: true, passed: true, berthSide: -1 } },
  { seed: 11, p: [0.6868513326692672, 0.012990731077649163, 0.7266818338974218], f: [0.6809484300224562, 0.33799718338392304, -0.6496669451915242], detourSide: 0,
    e: { p: [0.6868686101631131, 0.012987152403487277, 0.7266655669873465], pick: { choice: 'ignore', why: 'trivial' }, traits: { temper: 'aggressive', aggro: 12, speed: 0.62304 }, left: true, passed: true, berthSide: 1, chase: { outcome: 'escaped', t: 4, ambush: false } },
    treasure: [0.6868507785318243, 0.012980048307139893, 0.7266825485562255], wander: [0.6868662126544428, 0.012962234265138657, 0.7266682780998476] },
] as const;

/** A FROZEN stall moved with rescueParty onto open walkable ground if its spot is not that any more. */
function moved<T extends (typeof FROZEN)[number]>(c: T): T {
  const w = { p: [...c.p] as V3, f: [...c.f] as V3 } as unknown as WorldSave;
  if (!rescueParty(c.seed, w)) return c;
  const q = w.p as V3, sh = (v: readonly number[]) => norm([v[0] - c.p[0] + q[0], v[1] - c.p[1] + q[1], v[2] - c.p[2] + q[2]]);
  const out = { ...c, p: q, e: { ...c.e, p: sh(c.e.p) } } as Record<string, unknown>;
  if ('treasure' in c) { out.treasure = sh(c.treasure); out.wander = sh(c.wander); }
  return out as unknown as T;
}

test('the sim stalls of seeds 7 and 11 (a passed-up group on the party\'s spot): the party gets going again', () => {
  for (const c0 of FROZEN) {
    // Mountains-wide: the ranges grew and seed 11's spot is rock now; the same stall one rescue away
    // (the party, the group, the chest and the wander point moved together onto open ground).
    const c = moved(c0);
    const g = E.newGame(0, c.seed);
    for (const h of g.heroes) h.level = 30;
    const w = new World({ getContext: () => fakeCtx } as never, g, signals);
    const W = w as unknown as Record<string, any>;
    W.dlog = new DecideLog(4000);
    for (let f = 0; f < 30; f++) { w.update(DT, 0); W.battle = null; W.enemy = null; }
    g.world!.p = [...c.p] as V3; g.world!.f = [...c.f] as V3;
    W.pole = g.world!.pole = W.pole;   // keep the free-roam circle; the walk below re-aims it
    W.nextChest = 1e9; W.path = []; W.detourSide = c.detourSide;
    for (let f = 0; f < 30 * 3; f++) { w.update(DT, 0); W.battle = null; W.enemy = null; W.nextEnemy = 1e9; W.treasure = null; }
    g.world!.p = [...c.p] as V3; g.world!.f = [...c.f] as V3;
    // The group: a spawned one, moved onto the party's spot with the state the sim had.
    W.nextEnemy = 0; W.spawnWaits = 9;
    for (let f = 0; f < 30 * 40 && !W.enemy; f++) { w.update(DT, 0); W.battle = null; g.world!.p = [...c.p] as V3; }
    const e = W.enemy;
    assert.ok(e, `seed ${c.seed}: a group spawned`);
    W.nextEnemy = 1e9;
    Object.assign(e, JSON.parse(JSON.stringify(c.e)));
    g.world!.p = [...c.p] as V3; g.world!.f = [...c.f] as V3;
    if ('treasure' in c) { W.treasure = { p: [...c.treasure] as V3, tier: 1 }; W.wander = { p: [...c.wander] as V3, label: 'open country', feature: true, until: W.clock + 30 }; }
    const p0 = [...c.p] as V3;
    let far = 0, fought = false;
    for (let f = 0; f < 30 * 60; f++) {
      w.update(DT, 0);
      if (W.battle) { fought = true; W.battle = null; }
      far = Math.max(far, angle(p0, W.pos) * RADIUS);
    }
    assert.ok(far > 15 || fought, `seed ${c.seed}: got only ${far.toFixed(1)} tiles from the stall spot in 60 s\n${(W.dlog as DecideLog).toText()}`);
  }
});

// Todd 2026-12-16: "just spinning around in a circle". Past every re-plan the party walks one fixed
// heading (a shove) for a few seconds, and gets somewhere, and the next shove tries another heading.
test('escalated past every re-plan: the party is shoved along a fixed heading and gets clear', () => {
  for (const seed of [7, 11, 4242]) {
    const { w, W } = setup(seed, 40, 0, true);
    W.enemy = null;
    const p0 = W.pos as V3;
    W.stuckLevel = SHOVE_LEVEL - 1;
    W.escalateStuck(++W.stuckLevel, 0, STUCK_WINDOW);
    const sh = W.shove;
    assert.ok(sh, `seed ${seed}: a shove started`);
    const first = sh.q as V3;
    for (let f = 0; f < 30 * SHOVE_SECS; f++) { w.update(DT, 0); W.battle = null; }
    const moved = angle(p0, W.pos) * RADIUS;
    assert.ok(moved > 4, `seed ${seed}: moved only ${moved.toFixed(1)} tiles during the shove\n${(W.dlog as DecideLog).toText()}`);
    for (let f = 0; f < 30; f++) { w.update(DT, 0); W.battle = null; }
    assert.equal(W.shove, null, `seed ${seed}: the shove ended`);
    W.escalateStuck(SHOVE_LEVEL, 0, STUCK_WINDOW);
    assert.ok(angle(W.shove.q, first) * RADIUS > 3, `seed ${seed}: the next shove tries another heading`);
  }
});

// Todd 2026-12-16 (screenshot: "Explored The Grey Main · resting", the party walking round and round).
// Resting at an explored area's heart, the last stretch aimed at the heart itself; never standing
// still, the party circled it (and the stuck detector is off there). Near the heart it now roams.
test('resting in an explored area: the party roams near the heart instead of circling it', async () => {
  const { REST_ROAM } = await import('../src/world');
  for (const seed of [7, 11, 4242]) {
    const { w, W, g } = setup(seed, 40, 0, true);
    W.enemy = null;
    const c = W.pos as V3;
    g.world!.explore = { c, r: 30, name: 'Test Downs', n: 9, done: 1, paid: 1 } as never;
    g.world!.dest = { id: 'explore:rest', name: 'Test Downs', p: c };
    let far = 0;
    for (let f = 0; f < 30 * 40; f++) { w.update(DT, 0); W.battle = null; far = Math.max(far, angle(c, W.pos) * RADIUS); }
    const log = (W.dlog as DecideLog).entries().filter(x => x.kind === 'target').map(x => x.msg);
    const back = log.filter(m => /last stretch to Test Downs/.test(m)).length;
    assert.ok(back <= 10, `seed ${seed}: turned back to the heart ${back} times in 40 s (flip-flopping at the edge)\n${log.join('\n')}`);
    assert.ok(far > 4, `seed ${seed}: stayed within ${far.toFixed(1)} tiles of the heart (circling it)`);
    assert.ok(far < REST_ROAM + 25, `seed ${seed}: roamed ${far.toFixed(1)} tiles away`);
  }
});
