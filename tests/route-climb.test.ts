// Routes go round mountains (Todd 2026-12-12, the way to The Whispering Crypt: "Is our fastest path
// really going to be to go up and down that mountain two times instead of just walking around it? I
// wonder if the pathfinding algorithm is taking into account mountains and how climbing a mountain is
// probably slower than walking around it."). Climbing now costs walking time in every planner (path.ts
// slopeCost: the chart's planner and the long route's coarse grid alike), and the walk goes at that
// pace, so a route climbs a range only where the pass is truly quicker than the way round.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planet, Tile } from '../src/bigworld/gen';
import { CLIMB_K, DESCEND_K, planRoute, slopeCost } from '../src/bigworld/path';
import { LongRoute } from '../src/bigworld/route';
import { tileCenter, tileOf, type V3 } from '../src/bigworld/sphere';

const S = 96;
/** A made-up chart: all open ground, altitudes (quarter tiles) from h(x, y) in tiles. */
function chart(h: (x: number, y: number) => number, rock: (x: number, y: number) => boolean = () => false) {
  const tiles = new Uint8Array(S * S), alt = new Float32Array(S * S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    tiles[y * S + x] = rock(x, y) ? Tile.Mountain : Tile.Ground;
    alt[y * S + x] = Math.round(h(x, y) * 4);
  }
  return { tiles, alt };
}

test('climbing costs walking time: a tile climbed is CLIMB_K tiles of level ground, a tile descended DESCEND_K', () => {
  assert.equal(slopeCost(0), 1);
  assert.ok(Math.abs(slopeCost(0.5) - (1 + 0.5 * CLIMB_K)) < 1e-9);
  assert.ok(Math.abs(slopeCost(-0.5) - (1 + 0.5 * DESCEND_K)) < 1e-9);
  assert.ok(CLIMB_K >= 1 && DESCEND_K < CLIMB_K, 'up is slow going, down a little');
});

test('chart planner: a hill between start and goal with level ground round it is walked round', () => {
  // A hill 14 tiles high, 1 tile of rise per tile (walkable all the way), 14 tiles round.
  const { tiles, alt } = chart((x, y) => Math.max(0, 14 - Math.hypot(x - 48, y - 48)));
  const r = planRoute(tiles, S, { x: 20, y: 48 }, { x: 76, y: 48 }, 0, true, S * S, alt);
  assert.equal(r.kind, 'goal');
  const top = Math.max(...r.cells.map(c => alt[c.y * S + c.x] / 4));
  assert.ok(top < 3, `the route keeps to the level ground round the hill (highest ${top.toFixed(1)} tiles)`);
  assert.ok(r.cells.length < 56 * 1.6, `and the way round is not far (${r.cells.length} steps for 56 straight)`);
});

test('chart planner: a pass clearly shorter than the way round a range is taken', () => {
  // A wall of rock across the chart (x 46..50) but for a pass at y 44..52 that climbs 6 tiles, and a
  // gap far off at the chart's edge (y 1..3).
  const pass = (y: number) => y >= 44 && y <= 52;
  const { tiles, alt } = chart(
    (x, y) => pass(y) ? Math.max(0, 6 - Math.abs(x - 48)) : 0,
    (x, y) => x >= 46 && x <= 50 && !pass(y) && !(y >= 1 && y <= 3));
  const r = planRoute(tiles, S, { x: 20, y: 48 }, { x: 76, y: 48 }, 0, true, S * S, alt);
  assert.equal(r.kind, 'goal');
  const over = r.cells.filter(c => c.x >= 46 && c.x <= 50);
  assert.ok(over.length && over.every(c => pass(c.y)), 'it goes over the pass');
  assert.ok(Math.max(...over.map(c => alt[c.y * S + c.x] / 4)) >= 5, 'climbing it');
});

// ---- the long route (the world-map planner) ----------------------------------------------------
const seed = 4242;
planet(seed);
const FACE = 1, CI = 443375, CJ = 242360;
const at = (di: number, dj: number) => tileCenter(FACE, CI + di, CJ + dj);
const rel = (p: V3) => { const t = tileOf(p); return { di: t.i - CI, dj: t.j - CJ }; };

function longRoute(tile: (di: number, dj: number) => number, corridor: (di: number, dj: number) => boolean, height: ((di: number, dj: number) => number) | null) {
  const L = new LongRoute(seed,
    p => { const r = rel(p); return tile(r.di, r.dj); },
    p => { const r = rel(p); return corridor(r.di, r.dj); },
    null,
    height && (p => { const r = rel(p); return height(r.di, r.dj); }));
  L.request(at(0, 0), at(0, 200), 0, true);
  let frames = 0;
  while (!L.step(50) && frames < 5000) frames++;
  assert.equal(L.state, 'ready');
  assert.equal(L.plan!.kind, 'goal');
  return L.path.map(rel);
}

test('long route: a mountain massif in the way with level land round it is walked round (it went straight over)', () => {
  // A walkable massif 60 tiles high, 70 tiles round, halfway to the goal.
  const height = (di: number, dj: number) => Math.max(0, 60 - 60 * Math.hypot(di, dj - 100) / 70);
  const round = longRoute(() => Tile.Ground, () => false, height);
  const topRound = Math.max(...round.map(r => height(r.di, r.dj)));
  assert.ok(topRound < 12, `the planned way keeps low (highest ${topRound.toFixed(0)} tiles)`);
  // Without the climbing costs (level land, as before) the way went straight over the top.
  const flat = longRoute(() => Tile.Ground, () => false, null);
  const topFlat = Math.max(...flat.map(r => height(r.di, r.dj)));
  assert.ok(topFlat > 45, `the old way went over the top (${topFlat.toFixed(0)} tiles)`);
});

test('long route: a mountain pass clearly shorter than the way round the range is taken', () => {
  // A range of rock across the way (dj 90..120) from far left to di 200, a gap past it, and a trail
  // corridor over it straight ahead (|di| <= 8) climbing 30 tiles.
  const range = (di: number, dj: number) => dj >= 90 && dj <= 120 && di <= 200;
  const trail = (di: number, dj: number) => range(di, dj) && Math.abs(di) <= 8;
  const height = (di: number, dj: number) => trail(di, dj) ? 30 - 2 * Math.abs(dj - 105) : 0;
  const way = longRoute((di, dj) => range(di, dj) ? Tile.Mountain : Tile.Ground, trail, height);
  const over = way.filter(r => r.dj >= 92 && r.dj <= 118);
  assert.ok(over.length && over.every(r => Math.abs(r.di) <= 14), `it crosses by the pass (${JSON.stringify(over.slice(0, 3))})`);
});
