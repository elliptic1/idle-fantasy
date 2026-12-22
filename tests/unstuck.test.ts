// Stuck-party safety net (Todd 2026-12-15): the player cannot steer, so a party that never leaves a
// small circle (a range it cannot pass, a loop on a path) is warped aside to open ground (world.ts
// checkUnstuck). A party that walks on, or stops for a reason (a talk, a fight, a held stop, the game
// paused), is never warped.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import { angle, RADIUS, type V3 } from '../src/bigworld/sphere';
import { campById, campsOf, HEARTH_ID } from '../src/bigworld/camps';
import { BLOCKED, terrain, WATER } from '../src/bigworld/gen';
import { unstuckSpot } from '../src/bigworld/migrate';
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
const { World, UNSTUCK_SECS, UNSTUCK_HOP_MIN, UNSTUCK_RADIUS } = await import('../src/world');
const signals = new Proxy({}, { get: () => noop }) as never;
const DT = 1 / 30;

/** A party on open ground with nothing to stop for: no fights, chests or folk. */
function setup(seed: number) {
  const g = E.newGame(0, seed);
  for (const h of g.heroes) h.level = 30;
  openGround(g);
  const w = new World({ getContext: () => fakeCtx } as never, g, signals);
  const W = w as unknown as Record<string, any>;
  W.dlog = new DecideLog(4000);
  W.folk.update = () => {};
  const quiet = () => { W.battle = null; W.enemy = null; W.nextEnemy = 1e9; W.treasure = null; W.nextChest = 1e9; };
  const warps: { secs: number; hop: number; from: V3; to: V3 }[] = [];
  w.events.on('party_unstuck', e => warps.push(e as never));
  quiet();
  return { w, W, g, warps, quiet };
}

/** Run `secs` of game time; `pin` puts the party back where it was every frame (walking, getting nowhere). */
function run(s: ReturnType<typeof setup>, secs: number, pin?: V3, until?: () => boolean) {
  for (let f = 0; f < secs / DT; f++) {
    s.w.update(DT, 0); s.quiet();
    if (until?.()) return;
    if (pin && !s.warps.length) s.g.world!.p = pin;
  }
}

test('a party that never leaves a small circle is warped aside to open ground and walks on', () => {
  for (const seed of [7, 11, 4242]) {
    const s = setup(seed);
    const p0 = s.W.pos as V3;
    run(s, UNSTUCK_SECS - 10, p0);
    assert.equal(s.warps.length, 0, `seed ${seed}: warped before ${UNSTUCK_SECS} s`);
    run(s, 25, p0, () => s.warps.length > 0);
    assert.equal(s.warps.length, 1, `seed ${seed}: not warped after ${UNSTUCK_SECS + 15} s stuck\n${(s.W.dlog as DecideLog).toText()}`);
    const wp = s.warps[0];
    assert.ok(wp.secs >= UNSTUCK_SECS - 1 && wp.secs <= UNSTUCK_SECS + 3, `seed ${seed}: stuck for ${wp.secs} s`);
    const at = s.W.pos as V3;
    assert.ok(angle(p0, at) * RADIUS >= UNSTUCK_HOP_MIN - 1, `seed ${seed}: hopped only ${(angle(p0, at) * RADIUS).toFixed(1)} tiles`);
    assert.ok(angle(wp.to, at) * RADIUS < 1, `seed ${seed}: the event's landing is not where the party is`);
    const t = terrain(seed, at);
    assert.ok(!BLOCKED[t] && !WATER[t], `seed ${seed}: landed on tile kind ${t}`);
    // Logged with where it was, where it went and for how long.
    const log = (s.W.dlog as DecideLog).entries().filter(x => x.kind === 'unstuck');
    assert.equal(log.length, 1);
    assert.match(log[0].msg, /stuck \d+ s within \d+ tiles .*warped [\d.]+ tiles from .* to /);
    // It walks on from there (not another dead end): out of the new circle within a minute.
    const after = at;
    let left = false;
    run(s, 90, undefined, () => (left = angle(after, s.W.pos) * RADIUS > UNSTUCK_RADIUS));
    assert.ok(left, `seed ${seed}: stuck again after the warp`);
    assert.equal(s.warps.length, 1);
  }
});

test('a party walking on is never warped', () => {
  for (const seed of [7, 11]) {
    const s = setup(seed);
    run(s, UNSTUCK_SECS * 2);
    assert.equal(s.warps.length, 0, `seed ${seed}: warped while walking\n${(s.W.dlog as DecideLog).toText()}`);
  }
});

test('a party stopped for a reason is never warped: a long pause, a held stop, the player steering', () => {
  const seed = 7;
  // A talk / look round (pauseUntil) far longer than the safety net's time.
  {
    const s = setup(seed);
    const p0 = s.W.pos as V3;
    s.W.pauseUntil = 1e9;
    run(s, UNSTUCK_SECS * 2, p0);
    assert.equal(s.warps.length, 0, 'warped during a pause');
  }
  // A held stop at the destination (a quest stop the party waits at).
  {
    const s = setup(seed);
    const p0 = s.W.pos as V3;
    s.g.world!.dest = { id: 'test:hold', name: 'Test stop', p: p0, hold: true } as never;
    run(s, UNSTUCK_SECS * 2, p0);
    assert.equal(s.warps.length, 0, 'warped at a held stop');
  }
  // The player steering (not idle): what the player does is never second-guessed.
  {
    const s = setup(seed);
    const p0 = s.W.pos as V3;
    for (let f = 0; f < UNSTUCK_SECS * 2 / DT; f++) { s.w.update(DT, 1); s.quiet(); s.g.world!.p = p0; }
    assert.equal(s.warps.length, 0, 'warped while the player steered');
  }
});

test('only free walking time counts: time paused or stopped in between adds nothing', () => {
  const s = setup(7);
  const p0 = s.W.pos as V3;
  run(s, UNSTUCK_SECS - 30, p0);               // stuck, but not long enough yet
  // The game paused / in the background: update is not called (main.ts frame), so no clock passes.
  // A long stop (a chat, a look round) in the same spot: no walking time either.
  s.W.pauseUntil = s.W.clock + UNSTUCK_SECS;
  run(s, UNSTUCK_SECS, p0);
  assert.equal(s.warps.length, 0, 'the stop counted as stuck time');
  run(s, 20, p0);                                // back to walking, still short
  assert.equal(s.warps.length, 0, 'warped early');
  run(s, 20, p0, () => s.warps.length > 0);      // now past UNSTUCK_SECS of walking
  assert.equal(s.warps.length, 1, 'never warped');
});

test('unstuckSpot: open dry ground, outside the stuck circle, toward the preferred side', () => {
  for (const seed of [7, 11, 4242]) {
    const g = E.newGame(0, seed);
    const p = openGround(g), f = g.world!.f as V3;
    const q = unstuckSpot(seed, p, f, UNSTUCK_HOP_MIN, 60);
    assert.ok(q, `seed ${seed}: no spot`);
    const d = angle(p, q!) * RADIUS;
    assert.ok(d >= UNSTUCK_HOP_MIN && d <= 60, `seed ${seed}: ${d.toFixed(1)} tiles`);
    const t = terrain(seed, q!);
    assert.ok(!BLOCKED[t] && !WATER[t]);
    const v = [q![0] - p[0], q![1] - p[1], q![2] - p[2]];
    assert.ok(v[0] * f[0] + v[1] * f[1] + v[2] * f[2] > 0, `seed ${seed}: landed behind the preferred way`);
  }
});

test('emergency escape clears held steering and returns to the last unlocked checkpoint immediately', () => {
  const s = setup(7);
  const camp = campsOf(7).find(c => c.ring === 1)!;
  s.g.world!.camps!.push(camp.id);
  s.g.world!.lastCamp = camp.id;
  s.w.walkTo('test:camp', camp.name, camp.p);
  s.w.headToward(camp.p, camp.name, true, {});
  assert.ok(s.w.steerHold);
  s.W.battle = {};
  assert.equal(s.w.emergencyEscape(), null);
  assert.ok(s.w.destination);
  s.W.battle = null;
  assert.equal(s.w.emergencyEscape()?.id, camp.id);
  assert.deepEqual(s.w.pos, camp.p);
  assert.equal(s.w.steerHold, null);
  assert.equal(s.w.destination, null);
});

test('emergency escape falls back to Hearth Camp for a save without a valid checkpoint', () => {
  const s = setup(7);
  s.g.world!.lastCamp = 'camp:invalid';
  assert.equal(s.w.emergencyEscape()?.id, HEARTH_ID);
  assert.deepEqual(s.w.pos, campById(7, HEARTH_ID)!.p);
});
