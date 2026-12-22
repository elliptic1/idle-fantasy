// Todd 2026-12-22, in canyon country: "They are having trouble getting down this cliff. Going around and around
// not getting anywhere. Make sure they can always navigate everywhere they need to go."
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import { angle, RADIUS, tangent, tileOf, turn, walk, type V3 } from '../src/bigworld/sphere';
import { altitudeAt, groundChunk, groundSample, CHUNK, tileAt } from '../src/bigworld/gen';
import { placesOf } from '../src/bigworld/places';
import { LongRoute } from '../src/bigworld/route';
import { DecideLog } from '../src/bigworld/decide-log';
import { openGround } from './open-ground';

const noop = () => {};
const any: unknown = new Proxy(noop, { get: (_t, k) => k === Symbol.toPrimitive ? () => 0 : any, apply: () => any, set: () => true });
const ctx: unknown = new Proxy({}, {
  get: (_t, k) => k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }) : k === 'measureText' ? () => ({ width: 10 }) : any,
  set: () => true,
});
const g0 = globalThis as unknown as Record<string, unknown>;
g0.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) };
g0.ImageData ??= class { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} };
const { World, LAP_TILES } = await import('../src/world');

function world(seed: number) {
  const g = E.newGame(0, seed);
  for (const h of g.heroes) h.level = 40;
  const w = new World({ width: 0, height: 0, getContext: () => ctx } as never, g, new Proxy({}, { get: () => noop }) as never), W = w as unknown as Record<string, any>;
  W.dlog = new DecideLog(4000);
  W.folk.update = noop;
  let warps = 0; w.events.on('party_unstuck', () => warps++);
  const quiet = () => { W.battle = null; W.enemy = null; W.nextEnemy = 1e9; W.treasure = null; W.nextChest = 1e9; };
  return { w, W, g, quiet, warps: () => warps };
}

test('the long route plans on the ground the party walks on: canyons, buttes, rivers and walls included', () => {
  const o = { tile: 0, alt: 0 };
  let n = 0;
  for (const q of placesOf(1).filter((_, i) => i % 40 === 0).slice(0, 8)) {
    const t = tileOf(q.p);
    for (let y = -60; y <= 60; y += 12) for (let x = -60; x <= 60; x += 12) {
      const i = t.i + x, j = t.j + y, cx = Math.floor(i / CHUNK), cy = Math.floor(j / CHUNK), k = (j - cy * CHUNK) * CHUNK + i - cx * CHUNK;
      groundSample(1, t.face, i, j, o);
      const c = groundChunk(1, t.face, cx, cy);
      assert.equal(o.tile, tileAt(1, t.face, i, j)); assert.equal(c.tiles[k], o.tile);
      assert.ok(Math.abs(o.alt - altitudeAt(1, t.face, i, j)) <= 0.13); assert.equal(c.alt[k] / 4, o.alt);
      n++;
    }
  }
  assert.ok(n > 600);
});

test('a place past the cliffs that the party used to give up on is walked to by the way there is', () => {
  const s = world(1), q = placesOf(1).find(x => x.name === 'The Hollow Sanctum')!, from: V3 = [0.5367260007715235, -0.637433569876105, 0.5528142943980476];
  // (No way to it within 480 tiles: the plan leads to where the rock between is thin, and the party climbs over.)
  const L = new LongRoute(1); L.request(from, q.p, 0, true, [], null, true); while (!L.step(50));
  const way = L.remaining(from), end = L.path.at(-1)!;
  assert.ok(L.landing && angle(end, L.landing) * RADIUS < 40, 'a thin wall');
  const on = new LongRoute(1); on.request(L.landing!, q.p, 0, true); while (!on.step(50));
  assert.equal(on.plan!.kind, 'goal', 'from there it is walked to');
  s.w.jump(from, tangent(from, q.p)); s.w.walkTo(q.id, q.name, q.p);
  let last = s.W.pos as V3, walked = 0, there = false;
  for (let f = 0; f < 15 * 600 && !there; f++) {
    s.w.update(1 / 15, 0); s.quiet();
    walked += angle(last, s.W.pos) * RADIUS; last = s.W.pos;
    there = angle(q.p, s.W.pos) * RADIUS < 8 || !!s.W.inside;
  }
  assert.ok(there, `not there\n${(s.W.dlog as DecideLog).toText()}`);
  assert.equal(s.warps(), 1, 'over the rock once');
  const all = way + on.remaining(L.landing!);
  assert.ok(walked < all * 1.6 + 80, `walked ${walked.toFixed(0)}, the way is ${all.toFixed(0)}`);
});

test('a party walking big laps with its goal no nearer is helped over; one getting nearer never is', () => {
  const s = world(7), c = openGround(s.g), dir = tangent(c, [0.3, 0.5, 0.8]), w0 = s.g.world!;
  const goal = walk(c, dir, 150).p;
  // Laps 25 tiles in radius (checkUnstuck sees circles of 12), as a party sent back and forth by its planner.
  const lap = (tiles: number) => walk(c, turn(c, dir, tiles / 25), 25).p;
  const go = (at: (tiles: number) => V3, tiles: number) => {
    w0.dest = { id: 'test:far', name: 'Farside', p: goal };
    s.W.laps = null; w0.p = at(0);
    for (let k = 0; k < tiles && !s.W.over; k++) { w0.p = at(k); s.W.clock += 0.4; s.W.walkFree = () => true; s.W.checkLaps(true); }
    return !!s.W.over;
  };
  assert.ok(!go(k => walk(c, dir, k * 0.3).p, 450), 'getting nearer: left alone');
  assert.ok(go(lap, 157 * 2 + LAP_TILES), 'round and round: helped');
  delete s.W.walkFree;
  const before = angle(goal, s.W.pos) * RADIUS;
  for (let f = 0; f < 4000 && s.W.over; f++) s.W.stepOver();
  assert.equal(s.warps(), 1, (s.W.dlog as DecideLog).toText());
  assert.ok(angle(goal, s.W.pos) * RADIUS < before - 10, 'set down nearer the goal');
});

test('help is dropped, not carried out, when the party is elsewhere by then; never a hop from afar or in mid-fight', () => {
  const s = world(7), c = openGround(s.g), dir = tangent(c, [0.3, 0.5, 0.8]), w0 = s.g.world!, goal = walk(c, dir, 150).p;
  const ask = () => { w0.dest = { id: 'test:far', name: 'Farside', p: goal }; w0.p = c; s.W.over = null; assert.ok(s.W.helpOver(w0.dest, goal, 'test')); };
  const steps = () => { for (let f = 0; f < 4000 && s.W.over; f++) s.W.stepOver(); };
  // A wipe, a gem travel, a flight: jump() lands the party elsewhere with the same destination.
  ask(); s.w.jump(walk(c, dir, 60).p, dir); assert.equal(s.W.over, null, 'a jump drops the plan');
  ask(); w0.p = walk(c, dir, 60).p; steps();
  assert.equal(s.warps(), 0, 'carried off by other means: dropped');
  ask(); s.W.resting = true; for (let f = 0; f < 3000; f++) s.W.stepOver();
  assert.equal(s.warps(), 0, 'not in the middle of a rest'); s.W.resting = false;
  assert.equal(s.W.mayHop(c, walk(c, dir, 200).p), false, 'never 200 tiles at once');
  // A plan that climbs over rock 50 tiles on, no nearer for minutes (a long fight): planned again, not hopped from here.
  s.W.over = null; w0.p = c;
  const L = s.W.longRoute = new LongRoute(7); L.request(c, goal, 0, true, [], null, true); while (!L.step(50));
  L.landing = walk(c, dir, 60).p; s.W.longOn = true; s.W.longBest = 0; s.W.longSince = s.W.clock - 300;
  s.W.updateLong();
  assert.equal(s.warps(), 0, 'no hop from afar'); assert.equal(s.W.longOn, false, 'planned again');
});
