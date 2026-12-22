// The scout view's dotted way ran out ahead, turned and came back past the party (Todd 2026-12-22, on the
// way to the Ruins of Gullspire): a goal over 90 degrees round the globe was planned for in the opposite direction.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { placesOf } from '../src/bigworld/places';
import { LongRoute } from '../src/bigworld/route';
import { angle, dot, norm, RADIUS, tangent, tileCenter, walk, type V3 } from '../src/bigworld/sphere';
import { Tile } from '../src/bigworld/gen';
import { World } from '../src/world';

test('a long route heads toward its goal, however far round the globe', () => {
  const seed = 1337, all = placesOf(seed), goal = all.find(q => q.name === 'Ruins of Gullspire')!.p;
  const deg = (p: V3) => angle(p, goal) * 180 / Math.PI;
  const far = all.filter(q => deg(q.p) > 95).slice(0, 3), mid = all.filter(q => deg(q.p) > 65 && deg(q.p) < 85).slice(0, 2);
  assert.equal(far.length + mid.length, 5);
  for (const q of [...far, ...mid]) {
    const L = new LongRoute(seed);
    L.request(q.p, goal, 0, true, [], { v: undefined, sea: true });
    while (!L.step(1000));
    const gain = (angle(q.p, goal) - angle(L.path[L.path.length - 1], goal)) * RADIUS;
    assert.ok(gain > 100, `${q.name}, ${deg(q.p).toFixed(0)} degrees off: ${gain.toFixed(0)} tiles nearer`);
  }
});

test('the way out of the window bears on the goal when the planned exit is shut', () => {
  const from: V3 = norm([0.3, 0.2, 0.93]), f = tangent(from, [0, 0, 1]);
  for (const degrees of [45, 75, 120, 170]) {
    const goal = walk(from, f, degrees * Math.PI / 180 * RADIUS).p;
    // The tiles show a wall 100 tiles ahead that the coarse look misses.
    const fine = (face: number, i: number, j: number, out: { tile: number; alt: number }) => { out.alt = 0; out.tile = wall(face, i, j) ? Tile.Mountain : Tile.Ground; };
    const wall = (face: number, i: number, j: number) => { const p = tileCenter(face, i, j); return Math.abs(dot(p, f) * RADIUS - 100) < 4; };
    const L = new LongRoute(1, () => Tile.Ground, () => false, fine, null);
    L.request(from, goal, 0, true);
    while (!L.step(1000));
    const end = L.path[L.path.length - 1];
    assert.ok(dot(end, f) * RADIUS > 60, `${degrees} degrees: ends ${(dot(end, f) * RADIUS).toFixed(0)} tiles on`);
  }
});

test('a route planned for a steered heading is not shown as the way to the destination', () => {
  const pos: V3 = [0, 0, 1], next = norm([0.001, 0, 1]);
  const w = { game: { world: {} }, pos, longOn: true, longRoute: { path: [pos, next], ahead: () => [next] }, hold: null as unknown };
  const way = () => World.prototype.wayAhead.call(w as unknown as World);
  assert.deepEqual(way(), [pos, next]);
  w.hold = {};
  assert.equal(way(), null);
});
