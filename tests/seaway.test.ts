// The ship goes round landmarks and enemies (seaway.ts), and only sea creatures live in the sea.
import assert from 'node:assert/strict';
import test from 'node:test';
import { Seaway, type Hazard } from '../src/bigworld/seaway';
import { angle, norm, RADIUS, tangent, walk, type V3 } from '../src/bigworld/sphere';
import { canSpawn, HOME, SPECIES, speciesOf } from '../src/monsters/species';

const A: V3 = norm([1, 0.2, 0.1]), F = tangent(A, [0, 1, 0.3]);
const tiles = (a: V3, b: V3) => angle(a, b) * RADIUS;
/** Sail 60 tiles past the hazards: the nearest it came to each (as a share of its room), and the steps taken. */
function sail(hazards: Hazard[], dry: (q: V3) => boolean = () => false) {
  const goal = walk(A, F, 60).p, s = new Seaway(), near = hazards.map(() => Infinity);
  let p = A, n = 0;
  for (; n < 2000 && tiles(p, goal) > 1; n++) {
    const f = s.course(p, tangent(p, [goal[0] - p[0], goal[1] - p[1], goal[2] - p[2]]), hazards, dry, 1 / 30, tiles(p, goal));
    p = walk(p, f, 0.1).p;
    hazards.forEach((h, i) => { near[i] = Math.min(near[i], tiles(p, h.p) / h.r); });
  }
  return { near, n };
}

test('the ship sails round what lies dead ahead, and on to its goal', () => {
  const at = (d: number, side = 0) => { const q = walk(A, F, d); return walk(q.p, tangent(q.p, norm([q.p[1] * q.f[2] - q.p[2] * q.f[1], q.p[2] * q.f[0] - q.p[0] * q.f[2], q.p[0] * q.f[1] - q.p[1] * q.f[0]])), side).p; };
  for (const hs of [[{ p: at(20), r: 4 }], [{ p: at(20, 1), r: 4 }, { p: at(28, -3), r: 4 }], [{ p: at(10), r: 5 }, { p: at(12, 6), r: 4 }]]) {
    const { near, n } = sail(hs);
    assert.ok(near.every(k => k > 0.95), `keeps clear (${near})`);
    assert.ok(n < 700, `no great detour (${n} steps)`);
  }
  assert.equal(sail([]).n, sail([{ p: at(20, 12), r: 4 }]).n, 'nothing in the way: straight on');
  // Land on one side: round by the other.
  const L = at(20, 8);
  const shore = sail([{ p: at(20), r: 4 }], q => tiles(q, L) < 6);
  assert.ok(shore.near[0] > 0.95 && shore.n < 700);
  // Ringed in: it gives up going round and still gets there.
  assert.ok(sail([{ p: A, r: 3 }, ...[0, 1, 2, 3, 4, 5, 6, 7].map(k => ({ p: walk(A, tangent(A, [Math.sin(k * 0.785), Math.cos(k * 0.785), 0.3]), 9).p, r: 5 }))]).n < 2000);
});

test('only sea creatures out at sea', () => {
  const ctx = { sea: true, night: false, alt: 0, near: { sea: true } };
  for (const s of SPECIES) if (s.home !== HOME.Sea) assert.ok(!canSpawn(s, ctx) && !canSpawn(s, { ...ctx, night: true }), s.name);
  const water = new Set(['fish', 'turtle', 'octo', 'jelly', 'ray', 'seahorse', 'squid', 'puffer', 'lobster', 'seal', 'nautilus']);
  for (const s of speciesOf(HOME.Sea)) assert.ok(s.special || (s.body ? water.has(s.body) : s.family === 6 || s.family === 7), `${s.name} looks like a sea creature`);
});
