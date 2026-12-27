// Todd (2026-12-12), from his son: "after I steered the party on screen, they went that way only a few
// seconds, then saw a treasure chest or something and turned around". A steer now holds the heading for
// STEER_HOLD seconds of game time (steerhold.ts): chests, wandering, folk and the story's walk wait;
// a fight that catches the party still happens and the walk goes on the same way afterwards; water,
// lava and cliffs are walked round toward the heading; a new steer replaces the old; a tap on the party
// lets go. All of this on the headless World, in game time (1/30 s frames).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import { angle, cross, dot, norm, RADIUS, turn, walk, type V3 } from '../src/bigworld/sphere';
import { DecideLog } from '../src/bigworld/decide-log';
import { holdClock, holdView, newHold, STEER_HOLD, tickHold } from '../src/bigworld/steerhold';
import { openGround } from './open-ground';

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
g0.DOMMatrix ??= class { a = 1; b = 0; c = 0; d = 1; e = 0; f = 0; };
g0.OffscreenCanvas ??= class { constructor(public width: number, public height: number) {} getContext() { return stub; } };
// The sim spends its chart-build budgets by performance.now(), so on a loaded machine the ground streamed in
// late and the party found "no way up" to the test's chest (failed on the busy integration box, passed idle).
// A fake clock that ticks 0.02 ms per read makes those budgets fixed amounts of work (as chest-loop.test.ts).
let fakeMs = 0;
performance.now = () => (fakeMs += 0.02);
const { World } = await import('../src/world');
const DT = 1 / 30;

/** `open`: start on open ground away from the walled home town (open-ground.ts). */
function setup(seed: number, level = 1, open = false) {
  const g = E.newGame(0, seed);
  if (open) openGround(g);
  g.heroes.forEach(h => { h.level = level; });
  g.totalKills = 50;
  const w = new World({ width: 0, height: 0, getContext: () => stub } as never, g, new Proxy({}, { get: () => noop }) as never);
  const W = w as unknown as Record<string, any>;
  W.dlog = new DecideLog(6000);
  W.startArrival = noop;   // no stops to look at landmarks on the way (arrival-shot.test.ts): the walk itself is timed here
  W.enterHall = () => false;   // nor going into one (landmark-interior-live.test.ts)
  for (const q of W.chart.pois) if (q.kind === 'lair') W.lairBlock.set(q.id, 1e12);
  for (let f = 0; f < 30 * 3; f++) { w.update(DT, 0); W.battle = null; W.enemy = null; W.nextEnemy = 1e9; }
  return { g, w, W };
}

/** Drag for `secs` at steer s (the player's finger), as main.ts passes it. */
function drag(w: any, s: number, secs: number) { for (let f = 0; f < 30 * secs; f++) w.update(DT, s); }

/** Where the party is along the great circle with pole n, measured from p0 (tiles), and how far off it. */
function along(n: V3, p0: V3, p: V3) {
  const e1 = norm([p0[0] - n[0] * dot(p0, n), p0[1] - n[1] * dot(p0, n), p0[2] - n[2] * dot(p0, n)] as V3);
  const e2 = norm(cross(n, e1));
  return { fwd: Math.atan2(dot(p, e2), dot(p, e1)) * RADIUS, off: Math.asin(Math.max(-1, Math.min(1, dot(p, n)))) * RADIUS };
}

test('steerhold helpers: the clock, the label, counting down only while the party walks', () => {
  assert.equal(STEER_HOLD, 180);
  assert.equal(holdClock(180), '3:00');
  assert.equal(holdClock(61.2), '1:02');
  assert.equal(holdClock(0.2), '0:01');
  const h = newHold([0, 0, 1] as V3);
  assert.ok(tickHold(h, 10, true) && h.left === 180, 'paused: no time passes');
  assert.ok(tickHold(h, 100, false) && h.left === 80);
  assert.equal(tickHold(h, 100, false), false);
  // At [1,0,0] on the equator, the circle with pole +y heads... cross(pole, p) = [0,0,-1] = south.
  const v = holdView(newHold([0, 1, 0] as V3), [1, 0, 0] as V3, [0, 0, 1]);
  assert.equal(v.dir, 'south');
  assert.equal(v.label, 'Heading south');
  assert.equal(v.frac, 1);
});


/** The forward direction of the circle with pole n at p. */
const fwdOf = (n: V3, p: V3) => norm(cross(n, p));
const escalations = (W: Record<string, any>) => (W.dlog as DecideLog).entries().filter(x => x.kind === 'escalate').map(x => x.msg);
const noFoes = (W: Record<string, any>) => { W.battle = null; W.enemy = null; W.nextEnemy = 1e9; };

/** Keep a chest planted beside and a little behind the party (5 tiles off): the autopilot would go for it. */
function plantChest(W: Record<string, any>) {
  const t = W.treasure;
  if (!t || angle(t.p, W.pos) * RADIUS > 8) W.treasure = { p: W.ahead(-2, 5), tier: 1 };
}

test('without a steer the party goes for a chest beside it (the pull a steer must resist)', () => {
  const { g, w, W } = setup(7, 1, true);
  W.treasure = { p: W.ahead(-2, 5), tier: 1 };
  const chests = g.chests;
  for (let f = 0; f < 30 * 20 && g.chests === chests; f++) { w.update(DT, 0); noFoes(W); }
  assert.ok(g.chests > chests, 'the party fetched the chest');
});

test('after a steer the party keeps heading that way for 3 minutes of game time, a chest beside it all along; then the autopilot is back', () => {
  // Two open stretches (no range in the way for 3 minutes, so no long route: the run is the same on any machine).
  // Both start on open ground away from the walled home town, so how the town is laid out (its gates,
  // the gaps kept where a trail comes down) doesn't change which way the steer points.
  for (const [seed, s] of [[2, -1], [6, -1]]) {
    const { g, w, W } = setup(seed, 1, true);
    drag(w, s, 0.5);
    assert.ok(w.steerHold, 'the steer holds');
    const n = W.pole as V3, p0 = W.pos as V3, chests = g.chests;
    let last = along(n, p0, W.pos).fwd, minStep = Infinity, t = 0;
    for (; W.hold && t < STEER_HOLD + 30; t += 10) {
      for (let f = 0; f < 30 * 10; f++) { plantChest(W); w.update(DT, 0); noFoes(W); }
      const a = along(n, p0, W.pos);
      if (W.hold) minStep = Math.min(minStep, a.fwd - last);
      last = a.fwd;
      // (Round a range the walk may stray from the line a while; it never turns back: minStep below.)
      assert.ok(Math.abs(a.off) < 60, `seed ${seed}: ${a.off.toFixed(1)} tiles off the steered line at ${t + 10} s`);
    }
    const log = (W.dlog as DecideLog).toText();
    assert.ok(t >= STEER_HOLD - 10 && t <= STEER_HOLD + 10, `seed ${seed}: the hold lasted ${t} s\n${log}`);
    assert.ok(minStep > 8, `seed ${seed}: some 10 s of the hold went only ${minStep.toFixed(1)} tiles the steered way\n${log}`);
    assert.ok(last > 150, `seed ${seed}: ${last.toFixed(0)} tiles along the steered heading in 3 min`);
    assert.equal(g.chests, chests, `seed ${seed}: no chest was fetched while the steer held`);
    assert.match(log, /heading released: the held heading ran out/);
    assert.deepEqual(escalations(W), [], `seed ${seed}: the stuck detector fired on a held heading\n${log}`);
    // The hold is over: the next chest beside the party is fetched as usual.
    W.treasure = { p: W.ahead(-2, 5), tier: 1 };
    for (let f = 0; f < 30 * 20 && g.chests === chests; f++) { w.update(DT, 0); noFoes(W); }
    assert.ok(g.chests > chests, `seed ${seed}: after the hold the party went for the chest again`);
    assert.equal(w.steerHold, null);
  }
});

test('a new steer replaces the old one (fresh 3 minutes, the new heading)', () => {
  const { w, W } = setup(7);
  drag(w, 1, 0.5);
  const first = W.hold.pole as V3;
  for (let f = 0; f < 30 * 40; f++) { w.update(DT, 0); noFoes(W); }
  assert.ok(W.hold.left < STEER_HOLD - 35);
  drag(w, -1, 0.6);
  const second = W.hold.pole as V3;
  assert.ok(dot(first, second) < 0.999, 'a new heading');
  assert.ok(W.hold.left > STEER_HOLD - 1, 'the clock starts again');
  assert.match((W.dlog as DecideLog).toText(), /replaces the last steer/);
  const p0 = W.pos as V3;
  for (let f = 0; f < 30 * 20; f++) { w.update(DT, 0); noFoes(W); }
  const a = along(second, p0, W.pos);
  assert.ok(a.fwd > 25 && Math.abs(a.off) < 5, `went ${a.fwd.toFixed(1)} along the new heading, ${a.off.toFixed(1)} off it`);
});

test('a tiny drag (a tap\'s jitter) is no steer', () => {
  const { w } = setup(7);
  drag(w, 0.05, 0.2);
  assert.equal(w.steerHold, null);
});

test('cancel: a tap on the party (or the indicator) lets go, and the autopilot takes over at once', () => {
  const { g, w, W } = setup(7, 1, true);
  // No hold: a tap on the party does nothing (as before).
  assert.equal(w.tap(90, 240), false);
  drag(w, 1, 0.5);
  for (let f = 0; f < 30 * 5; f++) { w.update(DT, 0); noFoes(W); }
  assert.ok(w.steerHold);
  assert.ok(w.tap(90, 240), 'the tap on the party is used');
  assert.equal(w.steerHold, null);
  assert.match((W.dlog as DecideLog).toText(), /heading released: let go by the player/);
  W.treasure = { p: W.ahead(-2, 5), tier: 1 };
  const chests = g.chests;
  for (let f = 0; f < 30 * 20 && g.chests === chests; f++) { w.update(DT, 0); noFoes(W); }
  assert.ok(g.chests > chests, 'back to fetching chests');
  // The indicator's button calls this directly.
  drag(w, 1, 0.5);
  assert.equal(w.cancelSteerHold(), true);
  assert.equal(w.cancelSteerHold(), false);
  assert.equal(w.steerHold, null);
});

test('a tap on the far ground is a steer too: it holds that way', () => {
  const { w, W } = setup(11);
  w.headToward(W.ahead(25, 20), 'the far lands', false, {});
  const v = w.steerHold!;
  assert.ok(v && v.left === STEER_HOLD && v.frac === 1);
  assert.match(v.label, /^Heading (north|south|east|west)/);
  // The Map's "Walk there" is a new order: it ends the hold.
  w.walkTo('x', 'Somewhere', W.ahead(60, -10));
  assert.equal(w.steerHold, null);
});

/** A heading from the party's spot with thick rock or water a few tiles ahead (or null). */
function wallAhead(W: Record<string, any>) {
  const p = W.pos as V3, f0 = W.heading as V3;
  for (let k = 0; k < 72; k++) {
    const f = turn(p, f0, k * Math.PI / 36);
    for (let d = 4; d <= 20; d += 0.5) {
      if (!W.chart.blocked(walk(p, f, d).p)) continue;
      let thick = true;
      for (let e = 0.5; e <= 4; e += 0.5) if (!W.chart.blocked(walk(p, f, d + e).p)) thick = false;
      if (thick) return walk(p, f, 30).p;
      break;
    }
  }
  return null;
}

test('a heading into impassable ground: the party walks round it and keeps going the steered way', () => {
  let tried = 0;
  for (const seed of [6, 14, 16]) {
    if (tried >= 2) break;
    const { w, W } = setup(seed);
    const q = wallAhead(W);
    if (!q) continue;
    tried++;
    w.headToward(q, 'the peaks', false, {});
    const n = W.pole as V3, p0 = W.pos as V3;
    let still = 0, maxStill = 0, prev = W.pos as V3;
    for (let f = 0; f < 30 * STEER_HOLD && W.hold; f++) {
      w.update(DT, 0); noFoes(W);
      still = angle(prev, W.pos) * RADIUS < 1e-4 && !W.opening ? still + DT : 0;
      maxStill = Math.max(maxStill, still); prev = W.pos;
    }
    const a = along(n, p0, W.pos), log = (W.dlog as DecideLog).toText();
    assert.ok(a.fwd > 100, `seed ${seed}: only ${a.fwd.toFixed(0)} tiles the steered way past the obstacle\n${log}`);
    assert.ok(maxStill < 5, `seed ${seed}: stood still ${maxStill.toFixed(1)} s`);
    assert.doesNotMatch(log, /no way on/, `seed ${seed}: gave up`);
  }
  assert.ok(tried >= 2, 'found obstacles to steer into');
});

test('a held heading with no way on (pinned in place): replan, the other side, then it lets go and says so', () => {
  const { w, W } = setup(7, 1, true);
  drag(w, 1, 0.5);
  const p0 = W.pos as V3;
  let released = -1;
  for (let f = 0; f < 30 * 60 && released < 0; f++) {
    w.update(DT, 0); noFoes(W); W.game.world.p = p0;
    if (!W.hold) released = f / 30;
  }
  const esc = escalations(W), log = (W.dlog as DecideLog).toText();
  assert.ok(released >= 25, `let go after ${released.toFixed(1)} s (too soon or never)\n${log}`);
  assert.match(esc[0] ?? '', /1: replan/);
  assert.ok(esc.some(m => /2: .*other way/.test(m)), log);
  assert.ok(esc.some(m => /no way on .*let go of the held heading/.test(m)), log);
});

test('combat that catches the party interrupts the hold; afterwards it walks on the steered way (no stuck alarm)', () => {
  const { w, W, g } = setup(7, 8, true);
  drag(w, -1, 0.5);   // the open way: a crag (formations.ts) stands on the other, and is walked round
  const n = W.hold.pole as V3;
  for (let f = 0; f < 30 * 10; f++) { w.update(DT, 0); noFoes(W); }
  // A group springs up right on the way, worth a fight (not one far below the party that is swatted).
  W.nextEnemy = 0; W.spawnWaits = 9;
  for (let f = 0; f < 30 * 40 && !W.enemy; f++) { w.update(DT, 0); W.battle = null; W.nextEnemy = W.enemy ? 1e9 : 0; W.spawnWaits = 9; }
  const e = W.enemy;
  assert.ok(e, 'a group spawned');
  W.nextEnemy = 1e9;
  e.p = W.ahead(1, 0); e.swat = false; e.pick = { choice: 'fight', why: 'needed' }; e.chase = undefined;
  let fought = false;
  for (let f = 0; f < 30 * 5 && !fought; f++) { w.update(DT, 0); fought = !!W.battle; }
  assert.ok(fought, 'the fight started');
  const left = W.hold.left;
  let secs = 0;
  for (; W.battle && secs < 300; secs += DT) w.update(DT, 0);
  assert.equal(W.battle, null, 'the fight ended');
  assert.ok(!W.defeat, 'the party won');
  assert.ok(W.hold, 'still holding the heading after the fight');
  assert.ok(Math.abs(W.hold.left - left) < 0.5, `the hold's clock waited during the ${secs.toFixed(0)} s fight`);
  W.nextEnemy = 1e9;
  const p1 = W.pos as V3;
  for (let f = 0; f < 30 * 30; f++) { w.update(DT, 0); noFoes(W); }
  const a = along(n, p1, W.pos);
  assert.ok(a.fwd > 30 && Math.abs(a.off) < 6, `after the fight: ${a.fwd.toFixed(1)} tiles the steered way, ${a.off.toFixed(1)} off it`);
  assert.ok(dot(W.heading, fwdOf(n, W.pos)) > 0.8, 'facing the steered way');
  assert.deepEqual(escalations(W), [], (W.dlog as DecideLog).toText());
  assert.ok(g.totalKills > 50);
});

test('a group far below the party on the way is walked past (too easy, no fight); the hold goes on', () => {
  // On open ground (open-ground.ts): by home the held heading meets a range and follows the long route round
  // it, and a group set straight ahead is passed at arm's length instead of walked into.
  const { w, W } = setup(7, 40, true);
  drag(w, 1, 0.5);
  for (let f = 0; f < 30 * 5; f++) { w.update(DT, 0); noFoes(W); }
  W.nextEnemy = 0; W.spawnWaits = 9;
  for (let f = 0; f < 30 * 40 && !W.enemy; f++) { w.update(DT, 0); W.battle = null; W.nextEnemy = W.enemy ? 1e9 : 0; W.spawnWaits = 9; }
  const e = W.enemy;
  assert.ok(e && e.swat, 'a trivial group (walked past as too easy)');
  W.nextEnemy = 1e9;
  e.p = W.ahead(1.2, 0); e.group = undefined;   // one body, right on the way
  const left = W.hold.left;
  let fought = false;
  for (let f = 0; f < 30 * 5; f++) { w.update(DT, 0); fought ||= !!W.battle && !W.battle.swat; W.nextEnemy = 1e9; }
  assert.equal(fought, false, 'no stop to fight');
  assert.ok(W.enemy !== e || e.left, 'the group is left behind');
  assert.match((W.dlog as DecideLog).toText(), /too easy, walked past/);
  assert.ok(W.hold && W.hold.left < left, 'the hold goes on');
});

test('touching the screen during a fight sets no heading, even with the finger still down as the fight ends (Todd 2026-12-22)', () => {
  const { w, W } = setup(7, 8, true);
  const pole = [...W.pole];
  W.battle = { foe: { look: { size: 1 } }, foes: [] };   // update() only asks whether a fight is on; the fight itself is stubbed out here
  const tick = W.fight;
  W.fight = noop;
  drag(w, 1, 1);
  assert.equal(W.hold, null, 'no hold from a drag in the fight');
  assert.deepEqual([...W.pole], pole, 'the heading is untouched');
  W.battle = null; W.fight = tick;
  drag(w, 1, 0.5);
  assert.equal(W.hold, null, 'the same drag, after the fight: still no steer');
  W.stageT = 0.5;
  assert.equal(w.tap(90, 100), false, 'a tap as the view eases out of the fight sets no heading');
  assert.equal(W.hold, null);
  W.stageT = 0;
  w.update(DT, 0);   // the finger lifts
  drag(w, 1, 0.5);
  assert.ok(W.hold, 'a new drag steers as usual');
});
