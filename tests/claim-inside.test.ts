// Castles, ruined castles, ruins, towers, caves, dungeons, volcanoes, wonders and wrecks are claimed by what the
// party does inside, not at the gate (Todd 2026-12-27). Towns and ports are still claimed on arrival.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import { BLOCKED, castleOf, terrain, WATER } from '../src/bigworld/gen';
import { freshWorld } from '../src/bigworld/migrate';
import { offlineWalk } from '../src/bigworld/offline';
import { placesOf, type Place } from '../src/bigworld/places';
import { newHold } from '../src/bigworld/steerhold';
import { bearingTo, cross, norm, tangent, turn, walk, type V3 } from '../src/bigworld/sphere';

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
const { World } = await import('../src/world');

const SEED = 7, DT = 1 / 20;
type Sort = 'castle' | 'ruined castle' | 'ruins' | 'tower' | 'cave' | 'dungeon' | 'volcano' | 'wonder' | 'wreck' | 'town' | 'port';
const sortOf = (q: Place): string => q.kind === 'castle' && castleOf(SEED, q.region)?.ruined ? 'ruined castle' : q.kind;
/** A dry spot within reach of the place. */
function door(q: { p: V3 }): V3 | null {
  for (let a = 0; a < 12; a++) {
    const p = walk(q.p, turn(q.p, tangent(q.p, [0.3, 0.2, 0.9]), a * Math.PI / 6), 1.2).p, t = terrain(SEED, p);
    if (!BLOCKED[t] && !WATER[t]) return p;
  }
  return null;
}
const find = (sort: Sort) => { for (const q of placesOf(SEED)) if (sortOf(q) === sort) { const p = door(q); if (p) return { ...q, door: p }; } return null; };
type Site = NonNullable<ReturnType<typeof find>>;

function play(q: Site, g = (() => { const n = E.newGame(0, SEED); n.world = freshWorld(SEED); return n; })()) {
  const toasts: string[] = [];
  const sig = new Proxy({}, { get: (_t, k) => k === 'toast' ? (n: { title: string }) => toasts.push(n.title) : () => {} }) as never;
  const w = new World({ width: 0, height: 0, getContext: () => stub } as never, g, sig), W = w as unknown as Record<string, any>;
  // No foes: the walk through the rooms is what is played here.
  W.interiorFight = () => { if (W.inside?.goal === null && W.inside.map.miniBoss) W.progress().m = 1; };
  const quiet = () => { W.battle = null; W.enemy = null; W.treasure = null; W.nextEnemy = W.nextChest = 1e9; };
  const step = (secs: number, until: () => boolean = () => false) => { for (let t = 0; t < secs && !until(); t += DT) { quiet(); w.update(DT, 0); } };
  const go = () => { g.world!.vehicles = { m: 1 }; w.jump(q.door, tangent(q.door, bearingTo(q.door, q.p))); quiet(); W.pauseUntil = 0; W.lastTownVisit = 1e9; };
  const discovered = () => toasts.filter(x => x === `Discovered ${q.name}`).length;
  return { g, w, W, step, go, quiet, discovered, known: () => W.explorer.known(q.id) as boolean };
}
const xp = (g: E.Game) => E.partyLevel(g) * 1e9 + g.heroes.reduce((a, h) => a + (h.xp ?? 0), 0);

for (const sort of ['castle', 'ruined castle', 'ruins', 'tower', 'cave', 'dungeon', 'volcano', 'wonder', 'wreck'] as Sort[]) test(`${sort}: not claimed at the gate, claimed once by what the party does inside`, t => {
  // (None on dry ground in this world: a made-up one, at a cave's door.)
  const real = find(sort), cave = find('cave')!;
  const region = sort === 'ruined castle' ? [...Array(400).keys()].find(r => castleOf(SEED, r)?.ruined)! : cave.region;
  const q: Site = real ?? { ...cave, id: `made-up:${sort}`, name: `The ${sort}`, kind: (sort === 'ruined castle' ? 'castle' : sort) as Place['kind'], region };
  const s = play(q), { W, g } = s;
  s.go(); if (real) s.step(4, () => !!W.inside); else W.enterInterior(q);
  assert.equal(W.inside?.plan.id, q.id, 'walked in');
  assert.equal(s.known(), false, 'not claimed at the gate'); assert.equal(s.discovered(), 0);
  const before = xp(g), inside = W.inside;
  s.step(200, () => s.known());
  assert.ok(s.known(), 'claimed'); assert.equal(W.inside, inside, 'while still inside');
  t.diagnostic(`${q.name}: claimed after ${inside.time.toFixed(0)} s on floor ${inside.floor}`);
  if (sort !== 'ruined castle') assert.ok(xp(g) > before, 'discovery XP');
  s.step(60);
  assert.equal(s.discovered(), 1, 'said once');
});

test('a castle visit ends by itself, claimed', () => {
  const s = play(find('castle')!), { W } = s;
  s.go(); s.step(4, () => !!W.inside); assert.ok(W.inside);
  s.step(400, () => !W.inside);
  assert.equal(W.inside, null); assert.ok(s.known());
});

test('towns and ports are claimed on arrival, as before', () => {
  for (const k of ['town', 'port'] as Sort[]) {
    const q = find(k); if (!q) continue;
    const s = play(q); s.go(); s.step(2, () => s.known());
    assert.ok(s.known(), k);
  }
});

test('an old save keeps its claim: the castle is visited again and pays no second discovery', () => {
  const q = find('castle')!, s = play(q), { W } = s;
  W.explorer.record({ id: q.id, kind: q.kind, name: q.name, region: q.region, p: q.p, at: 1 });
  s.go(); s.step(4, () => !!W.inside);
  assert.ok(W.inside); assert.equal(W.inside.unclaimed, false);
  s.step(400, () => !W.inside);
  assert.ok(s.known()); assert.equal(s.discovered(), 0);
});

test('a dungeon cleared in an old save but gone from the journal is noted down at its door', () => {
  const q = find('cave')!, s = play(q), { W, g } = s;
  (g.world!.interiors ??= {})[q.id] = { f: 1, c: [], b: 5, at: 5 };
  s.go(); s.step(2, () => s.known());
  assert.ok(s.known()); assert.equal(W.inside, null);
});

for (const sort of ['castle', 'cave'] as Sort[]) test(`${sort}: left early it stays open to claim, and never holds the party at its gate`, () => {
  const q = find(sort)!, s = play(q), { W } = s;
  s.go(); s.step(4, () => !!W.inside); assert.ok(W.inside);
  W.leaveInterior(undefined, true); s.step(10, () => !W.inside);
  assert.equal(W.inside, null); assert.equal(s.known(), false);
  // Left just now: not dragged straight back in, and free to walk on.
  s.go(); s.step(3);
  assert.equal(W.inside, null); assert.ok(W.clock >= W.pauseUntil, 'not frozen at the gate');
  // Sent there: in again at once; so it is after a while on its own.
  s.go(); W.arrivedAt = { id: q.id, until: W.clock + 25 }; s.step(4, () => !!W.inside);
  assert.ok(W.inside, 'back in when sent');
  W.leaveInterior(undefined, true); s.step(10, () => !W.inside);
  W.explorer.found[q.id] = Date.now() - 11 * 60_000;
  s.go(); s.step(4, () => !!W.inside); assert.ok(W.inside, 'back in later');
  s.step(200, () => s.known()); assert.ok(s.known());
});

test('a monster near or a steered heading at the gate does not lose the claim', () => {
  const q = find('castle')!, s = play(q), { W, g } = s;
  s.go();
  Object.defineProperty(W, 'foeNear', { configurable: true, get: () => true });
  Object.defineProperty(W, 'foeBlocksEntry', { configurable: true, get: () => true });
  s.step(2);
  assert.equal(W.inside, null); assert.equal(s.known(), false); assert.equal(W.explorer.found[q.id], undefined, 'not counted as a visit');
  delete W.foeNear; delete W.foeBlocksEntry;
  W.hold = newHold(norm(cross(g.world!.p, g.world!.f)));
  s.step(20, () => !!W.inside);
  assert.ok(W.inside, 'in once it is gone');
  s.step(200, () => s.known()); assert.ok(s.known());
});

test('the app going away cuts a castle visit short: the party goes back in and claims it', () => {
  const q = find('castle')!, s = play(q), { W, w } = s;
  s.go(); s.step(4, () => !!W.inside); assert.ok(W.inside);
  w.suspend();
  assert.equal(W.inside, null); assert.equal(s.known(), false);
  s.step(6, () => !!W.inside);
  assert.ok(W.inside, 'back in'); s.step(200, () => s.known()); assert.ok(s.known());
});

test('a dungeon unclaimed when the app closes is claimed when it is taken up again', () => {
  const q = find('cave')!, s = play(q);
  s.go(); s.step(4, () => !!s.W.inside); assert.ok(s.W.inside);
  const again = play(q, JSON.parse(JSON.stringify(s.g)));
  assert.equal(again.W.inside?.plan.id, q.id); assert.equal(again.known(), false);
  again.w.catchUpInterior(1800);
  assert.ok(again.known());
});

test('away: a walk to a castle goes inside to claim it, and takes the time of a visit', () => {
  const q = find('castle')!, g = E.newGame(0, SEED);
  for (const h of g.heroes) h.level = 60;
  g.world = freshWorld(SEED); g.world.p = walk(q.p, tangent(q.p, [0.3, 0.2, 0.9]), 12).p;
  g.world.dest = { id: q.id, name: q.name, p: q.p };
  const r = offlineWalk(g, 1200, 1e12);
  assert.equal(r.arrived, q.name);
  assert.ok(g.world.journal!.some(j => j.id === q.id));
  assert.ok(r.journal?.some(n => JSON.stringify(n).includes(`Went inside ${q.name}: an audience`)), JSON.stringify(r.journal));
});
