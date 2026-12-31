// Todd 2026-12-30: "I was on my way to a destination ... passing by an unknown landmark, so I tapped on the landmark and
// they went there ... I kind of expected my party to continue on to the previous destination, but instead they picked a new
// place to go. ... a queue of destinations and if you tap a landmark, it'll just put it at the top of the queue".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import { BLOCKED, CHUNK, landmarkOfChunk, structureStep, terrain, WATER, type Poi } from '../src/bigworld/gen';
import { EXPLORE_GO, newExplore } from '../src/bigworld/exploremode';
import { offlineWalk } from '../src/bigworld/offline';
import { homeOf } from '../src/bigworld/places';
import { queued, sideTrip, nextDest, dropDest, type Dest } from '../src/bigworld/side-trip';
import { angle, RADIUS, tangent, tileOf, turn, walk, type V3 } from '../src/bigworld/sphere';
import { chainLeft } from '../src/notify/forecast';
import { worldAdapter } from '../src/quests/adapter';
import { QuestSystem } from '../src/quests/engine';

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
let fakeMs = 0;
performance.now = () => (fakeMs += 0.02);
const { World } = await import('../src/world');

const SEED = 7, DT = 1 / 30, at: V3 = [1, 0, 0];
const place = (id: string) => ({ id, name: id.toUpperCase(), p: at });

test('the queue: tapped places go on top, the walk they interrupt comes back whole', () => {
  const story: Dest = { ...place('d'), story: true, then: [{ ...place('e'), hold: true }] };
  const w: { dest?: Dest; explore?: any } = { dest: story };
  sideTrip(w, place('a')); sideTrip(w, place('b'));
  assert.equal(w.dest!.id, 'b');
  assert.deepEqual(queued(w.dest), ['A', 'D']);
  nextDest(w, w.dest!); assert.equal(w.dest!.id, 'a');
  dropDest(w, w.dest!); assert.deepEqual(w.dest, story);
  nextDest(w, w.dest!); assert.deepEqual(w.dest, { ...place('e'), hold: true, story: true });
  nextDest(w, w.dest!); assert.equal(w.dest, undefined);
});

test('a place already in the queue is skipped to, not queued twice', () => {
  const w: { dest?: Dest } = { dest: place('d') };
  sideTrip(w, place('a')); sideTrip(w, place('b')); sideTrip(w, place('b'));
  assert.deepEqual(queued(w.dest), ['A', 'D']);
  sideTrip(w, place('d'));
  assert.deepEqual(w.dest, place('d'));
});

test('exploring an area, and a stop on a flight, are taken up again', () => {
  const area = newExplore(at, 'Ashen Reach', 1);
  for (const id of ['explore:3', EXPLORE_GO]) {
    const w: { dest?: Dest; explore?: any } = { dest: place(id), explore: area };
    sideTrip(w, place('a'));
    assert.equal(w.explore, undefined);
    assert.deepEqual(queued(w.dest), ['exploring Ashen Reach']);
    nextDest(w, w.dest!);
    assert.deepEqual(w, { dest: place(id), explore: area });
  }
  const w: { dest?: Dest } = { dest: { ...place('airship-stop'), stop: { seconds: 20, onward: place('far') } } };
  sideTrip(w, place('a'));
  assert.deepEqual(queued(w.dest), ['FAR']);
});

test('the notification plan measures the whole way', () => {
  const p = walk(at, [0, 1, 0], 100).p, q = walk(at, [0, 1, 0], 300).p;
  assert.ok(Math.abs(chainLeft(at, { ...place('a'), p, back: { ...place('d'), p: q } }) - 300) < 1);
});

// ---- the real world ----
const home = homeOf(SEED).p, h = tileOf(home);
let lm: Poi | undefined;
const sights: Poi[] = [];
for (let y = -9; y <= 9; y++) for (let x = -9; x <= 9; x++) {
  const q = landmarkOfChunk(SEED, h.face, Math.floor(h.i / CHUNK) + x, Math.floor(h.j / CHUNK) + y);
  if (q && Math.max(Math.abs(x), Math.abs(y)) <= 5) sights.push(q as Poi);
  if (q?.name === 'The Beacon Hill') lm = q as Poi;
}
const hill = lm!;
/** A party 25 tiles off the hill, and a spot 400 tiles off on the other side of the party. */
function scene() {
  structureStep(SEED, hill, 1e9);
  let from: V3 | null = null, far: V3 = home;
  for (let a = 0; a < 16 && !from; a++) {
    const f = turn(hill.p, tangent(hill.p, [0.3, 0.2, 0.9]), a * Math.PI / 8);
    let ok = true;
    for (let e = 14; e <= 29 && ok; e++) { const t = terrain(SEED, walk(hill.p, f, e).p); ok = !BLOCKED[t] && !WATER[t]; }
    if (ok) { from = walk(hill.p, f, 25).p; far = walk(hill.p, f, 400).p; }
  }
  assert.ok(from);
  const g = E.newGame(0, SEED), told: boolean[] = [];
  const w = new World({ width: 0, height: 0, getContext: () => stub } as never, g, new Proxy({}, { get: (_t, k) => k === 'walkSet' ? (side: boolean) => told.push(side) : () => {} }) as never);
  const W = w as unknown as Record<string, any>;
  const quiet = () => { W.battle = null; W.enemy = null; W.treasure = null; W.nextEnemy = W.nextChest = 1e9; };
  w.jump(from!, tangent(from!, [hill.p[0] - from![0], hill.p[1] - from![1], hill.p[2] - from![2]]));
  quiet();
  return { g, w, W, quiet, told, far };
}

test('a landmark tapped on the way to a far place: there first, then on with the walk, moving away from it', () => {
  const { w, W, quiet, told, far } = scene();
  w.walkTo('spot:far', 'Far Place', far);
  W.tapWalk(hill.id, hill.name, hill.p, true);
  assert.equal(w.destination?.id, hill.id);
  assert.deepEqual(told, [true]);
  let f = 0;
  for (; f < 30 * 120 && w.destination?.id === hill.id; f++) { w.update(DT, 0); quiet(); }
  assert.deepEqual(w.destination, { id: 'spot:far', name: 'Far Place', p: far });
  assert.ok(angle(w.pos, hill.p) * RADIUS < 20, 'it went to the landmark');
  const left = angle(w.pos, far) * RADIUS;
  // (it admires the landmark and looks round it for up to half a minute first)
  for (f = 0; f < 30 * 120; f++) { w.update(DT, 0); quiet(); }
  assert.ok(angle(w.pos, far) * RADIUS < left - 20, `on toward the far place: ${left.toFixed(0)} -> ${(angle(w.pos, far) * RADIUS).toFixed(0)} tiles`);
});

test('no way to the landmark: on with the walk', () => {
  const { w, W, far } = scene();
  w.walkTo('spot:far', 'Far Place', far);
  W.tapWalk('spot:shut', 'Shut', far, true);
  W.noWay(true);
  assert.equal(w.destination?.id, 'spot:far');
});

test('away, the party visits it and goes on too, on foot and on the coarse road', () => {
  for (const opts of [{}, { approach: true }, { approach: true, coarse: true }]) {
    const { g, w, W, far } = scene(), left = angle(w.pos, far) * RADIUS;
    w.walkTo('spot:far', 'Far Place', far);
    W.tapWalk(hill.id, hill.name, hill.p, true);
    const r = offlineWalk(g, 4 * 3600, Date.now(), Infinity, opts), what = JSON.stringify(opts);
    assert.ok(r.passed?.includes(hill.name), `${what}: ${JSON.stringify(r)}`);
    assert.ok(r.found.includes(hill.name), `${what}: found on the way`);
    assert.equal(g.world!.dest?.id ?? 'spot:far', 'spot:far', what);
    assert.ok(angle(g.world!.p, far) * RADIUS < left / 2, `${what}: ${(angle(g.world!.p, far) * RADIUS).toFixed(0)} of ${left.toFixed(0)} tiles left`);
  }
});

test('away, every landmark near home can be a side trip: none of them holds the party', () => {
  const stuck: string[] = [];
  for (const q of sights) {
    const { g, w, W } = scene(), f = turn(q.p, tangent(q.p, [0.3, 0.2, 0.9]), 1);
    let from = walk(q.p, f, 40).p;
    for (let a = 0; a < 16; a++) { const s = walk(q.p, turn(q.p, f, a * Math.PI / 8), 40).p, t = terrain(SEED, s); if (!BLOCKED[t] && !WATER[t]) { from = s; break; } }
    w.jump(from, tangent(from, [q.p[0] - from[0], q.p[1] - from[1], q.p[2] - from[2]]));
    w.walkTo('spot:home', 'Home', home);
    W.tapWalk(q.id, q.name, q.p, true);
    offlineWalk(g, 4 * 3600, Date.now(), Infinity, { approach: true });
    if (g.world!.dest?.id === q.id) stuck.push(`${q.name} ${(angle(g.world!.p, q.p) * RADIUS).toFixed(0)} tiles off`);
  }
  assert.deepEqual(stuck, []);
});

test('away, exploring goes on after the landmark: a full share of the area, and a far area still by the long road', () => {
  const { g, w, W, far } = scene();
  w.exploreArea(w.pos);
  assert.ok(w.destination?.id.startsWith('explore:'));
  W.tapWalk(hill.id, hill.name, hill.p, true);
  const r = offlineWalk(g, 8 * 3600, Date.now(), Infinity, { approach: true });
  assert.ok(r.passed?.includes(hill.name));
  assert.ok(r.walked > 700 || g.world!.explore?.done, `${r.walked} tiles`);
  // A far area, the side trip ending on the coarse road.
  const s = scene(), left = angle(s.w.pos, far) * RADIUS;
  s.w.exploreArea(far);
  assert.equal(s.w.destination?.id, EXPLORE_GO);
  s.W.tapWalk(hill.id, hill.name, hill.p, true);
  offlineWalk(s.g, 4 * 3600, Date.now(), Infinity, { approach: true, coarse: true });
  assert.ok(angle(s.g.world!.p, far) * RADIUS < left / 2, `${(angle(s.g.world!.p, far) * RADIUS).toFixed(0)} of ${left.toFixed(0)} tiles left`);
});

test('the story goes on after a tapped landmark, and a tracked quest keeps head to quest but does not pull meanwhile', () => {
  const { g, w, W } = scene();
  const sys = new QuestSystem(g, worldAdapter(w as never), { now: () => 1e12 });
  sys.start(); sys.tick();
  const story = structuredClone(w.destination);
  assert.ok(story?.story, 'the story walk');
  sys.st.autopilot = true;
  W.tapWalk(hill.id, hill.name, hill.p, true);
  sys.tick();
  assert.equal(w.destination?.id, hill.id);
  assert.equal(w.bias, null);
  W.advanceDest(w.destination);
  sys.tick();
  assert.deepEqual(w.destination, story);
});
