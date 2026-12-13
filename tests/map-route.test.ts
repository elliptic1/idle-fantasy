// The way ahead on the World Map (Todd 2026-12-13: "make it really clear where I'm going, what my current
// destination is, and what the path is to get there"): bigworld/maproute.ts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chipText, formatTiles, frameRoute, labelBelow, MapRoute, NO_DEST, routeEta, shortEta, type Planner } from '../src/bigworld/maproute';
import { LongRoute } from '../src/bigworld/route';
import { Tile } from '../src/bigworld/gen';
import { angle, cross, dot, norm, RADIUS, type V3 } from '../src/bigworld/sphere';

const src = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const tiles = (a: V3, b: V3) => angle(a, b) * RADIUS;
/** A point d tiles east / n tiles north of the north-pole-ish origin used below. */
const O: V3 = norm([0.3, 0.2, 0.93]);
const E = norm(cross([0, 0, 1], O)), Nn = cross(O, E);
const at = (east: number, north: number): V3 => norm([O[0] + (E[0] * east + Nn[0] * north) / RADIUS, O[1] + (E[1] * east + Nn[1] * north) / RADIUS, O[2] + (E[2] * east + Nn[2] * north) / RADIUS]);
const east = (p: V3) => dot(p, E) * RADIUS, north = (p: V3) => dot(p, Nn) * RADIUS;

/** The walk's real long-route planner on a synthetic world: a wall of rock between party and goal with one gap far north. */
const wall = (p: V3) => {
  const x = east(p), y = north(p);
  return Math.abs(x - 60) < 8 && y < 70 ? Tile.Mountain : Tile.Ground;
};
const realPlanner = () => new LongRoute(1, wall, () => false, null);

/** Counts how often the planner is asked for a route and stepped. */
function counting(make: () => Planner) {
  const c = { requests: 0, steps: 0 };
  const wrap = (): Planner => {
    const p = make();
    return {
      request: (...a) => { c.requests++; p.request(...a); },
      step: (b) => { c.steps++; return p.step(b); },
      cancel: () => p.cancel(),
      get path() { return p.path; },
      get plan() { return p.plan; },
    };
  };
  return { c, wrap };
}

const settle = (r: MapRoute, party: V3, dest: { id: string; name: string; p: V3 }, partyRoute: Parameters<MapRoute['update']>[2] = null) => {
  r.update(party, dest, partyRoute, 50);
  for (let i = 0; i < 2000 && (r.pending || !r.pts.length); i++) r.update(party, dest, partyRoute, 50);
};

test('the route is the pathfinder\'s path round the wall, not a straight line', () => {
  const party = at(0, 0), goal = at(120, 0);
  const r = new MapRoute(realPlanner);
  settle(r, party, { id: 'g', name: 'Goal', p: goal });
  assert.ok(r.pts.length > 3, 'a route of many points');
  assert.equal(r.source, 'planned');
  assert.ok(r.complete, 'the route reaches the goal');
  // It is exactly the planner's own path (same planner, same input).
  const L = realPlanner();
  L.request(party, goal, 0, true);
  while (!L.step(50));
  assert.deepEqual(r.pts, L.path);
  // It goes round the north end of the wall: far from the straight line, and longer than it.
  const most = Math.max(...r.pts.map(north));
  assert.ok(most > 60, `bends north round the wall (max north ${most.toFixed(0)})`);
  assert.ok(r.remaining(party) > tiles(party, goal) * 1.3, 'the route is longer than the straight line');
  assert.ok(!r.pts.some(p => Math.abs(east(p) - 60) < 7 && north(p) < 68), 'never through the rock');
});

test('the party\'s own long route is reused as is: no pathfinding', () => {
  const party = at(0, 0), goal = at(120, 0);
  const path: V3[] = [party, at(20, 40), at(60, 80), at(100, 40), goal];
  const { c, wrap } = counting(realPlanner);
  const r = new MapRoute(wrap);
  for (let i = 0; i < 50; i++) r.update(party, { id: 'g', name: 'Goal', p: goal }, { goal, path, done: true }, 5);
  assert.equal(c.requests, 0, 'never asks the planner');
  assert.equal(r.source, 'party');
  assert.deepEqual(r.pts, path);
  assert.ok(r.complete);
  // A party route to somewhere else is not this destination's route.
  const r2 = new MapRoute(wrap);
  r2.update(party, { id: 'g', name: 'Goal', p: goal }, { goal: at(0, 300), path, done: true }, 5);
  assert.notEqual(r2.source, 'party');
});

test('planned once per destination and cached: not recomputed every frame', () => {
  const { c, wrap } = counting(realPlanner);
  const r = new MapRoute(wrap);
  const dest = { id: 'g', name: 'Goal', p: at(120, 0) };
  settle(r, at(0, 0), dest);
  const req = c.requests, steps = c.steps;
  assert.equal(req, 1);
  // 600 frames of the party walking along the route: no new pathfind, no planner work.
  for (let f = 0; f < 600; f++) {
    const i = Math.min(r.pts.length - 1, Math.floor(f / 600 * (r.pts.length - 1) * 0.5));
    r.update(r.pts[i], dest, null, 5);
  }
  assert.equal(c.requests, req, 'no new route while the party follows it');
  assert.equal(c.steps, steps, 'the planner is not stepped once the route is ready');
});

test('the travelled part is trimmed as the party walks', () => {
  const r = new MapRoute(realPlanner);
  const dest = { id: 'g', name: 'Goal', p: at(120, 0) };
  settle(r, at(0, 0), dest);
  const total = r.remaining(at(0, 0)), mid = r.pts[Math.floor(r.pts.length / 2)];
  for (let i = 0; i <= Math.floor(r.pts.length / 2); i++) r.update(r.pts[i], dest, null, 5);
  assert.ok(r.at > 0, 'the party has moved along the route');
  const a = r.ahead(mid);
  assert.equal(a.route[0], mid, 'the line starts at the party');
  assert.ok(a.route.length < r.pts.length * 0.7, 'what is behind the party is not drawn');
  assert.ok(r.remaining(mid) < total * 0.65 && r.remaining(mid) > total * 0.35, 'about half the way left');
});

test('a new destination plans a new route', () => {
  const { c, wrap } = counting(realPlanner);
  const r = new MapRoute(wrap);
  settle(r, at(0, 0), { id: 'a', name: 'A', p: at(120, 0) });
  const first = r.pts;
  settle(r, at(0, 0), { id: 'b', name: 'B', p: at(-40, -60) });
  assert.equal(c.requests, 2);
  assert.notEqual(r.pts, first);
  assert.ok(tiles(r.pts[r.pts.length - 1], at(-40, -60)) < 2, 'ends at the new destination');
  assert.equal(r.dest?.name, 'B');
  // The same destination again (same id, same place): nothing new.
  for (let i = 0; i < 20; i++) r.update(at(0, 0), { id: 'b', name: 'B', p: at(-40, -60) }, null, 5);
  assert.equal(c.requests, 2);
});

test('a party far off the route gets a fresh one', () => {
  const { c, wrap } = counting(realPlanner);
  const r = new MapRoute(wrap);
  const dest = { id: 'g', name: 'Goal', p: at(120, 0) };
  settle(r, at(0, 0), dest);
  r.update(at(0, -90), dest, null, 5);   // dragged 90 tiles south
  assert.equal(c.requests, 2);
});

test('no destination: nothing planned, nothing drawn, the chip says so', () => {
  const { c, wrap } = counting(realPlanner);
  const r = new MapRoute(wrap);
  for (let i = 0; i < 10; i++) r.update(at(0, 0), null, null, 5);
  assert.equal(c.requests, 0);
  assert.deepEqual(r.ahead(at(0, 0)), { route: [], course: null });
  assert.equal(chipText(null), 'No destination: tap a place to travel');
  assert.equal(chipText(null), NO_DEST);
  // Clearing the destination drops the route.
  settle(r, at(0, 0), { id: 'g', name: 'Goal', p: at(120, 0) });
  r.update(at(0, 0), null, null, 5);
  assert.equal(r.pts.length, 0);
  assert.equal(r.dest, null);
});

test('far destinations: planned legs, then the course on to it', () => {
  const r = new MapRoute(() => new LongRoute(1, () => Tile.Ground, () => false, null));
  const goal = at(3000, 0);
  settle(r, at(0, 0), { id: 'far', name: 'Far', p: goal });
  for (let i = 0; i < 4000 && r.pending; i++) r.update(at(0, 0), { id: 'far', name: 'Far', p: goal }, null, 50);
  assert.ok(!r.complete);
  const a = r.ahead(at(0, 0));
  assert.ok(a.course, 'the course goes on past the planned legs');
  assert.ok(tiles(a.course![1], goal) < 1);
  assert.ok(tiles(at(0, 0), r.pts[r.pts.length - 1]) > 400, 'several legs planned');
  assert.ok(Math.abs(r.remaining(at(0, 0)) - 3000) < 60, `about 3,000 tiles (${r.remaining(at(0, 0)).toFixed(0)})`);
});

test('distance and ETA wording', () => {
  assert.equal(formatTiles(1), '1 tile');
  assert.equal(formatTiles(0.2), '0 tiles');
  assert.equal(formatTiles(1240.4), '1,240 tiles');
  assert.equal(formatTiles(48200), '48,200 tiles');
  assert.equal(formatTiles(312_400), '312k tiles');
  assert.equal(shortEta(20), '<1m');
  assert.equal(shortEta(12 * 60), '~12m');
  assert.equal(shortEta(3 * 3600), '~3h');
  assert.equal(shortEta(19 * 86400), '~19d');
  assert.equal(chipText({ name: 'Brookmere' }, 1240, 40 * 60), 'Heading to Brookmere · 1,240 tiles · ~40m');
  // The ETA follows the route's length, never shorter than the straight line's.
  assert.equal(routeEta(600, 150, 100), 900);
  assert.equal(routeEta(600, 90, 100), 600);
  assert.equal(routeEta(0, 0, 0), 0);
});

test('framing fits the party and the destination, with the zoom clamped', () => {
  const a = at(0, 0), b = at(400, 300);
  const f = frameRoute([a, b], 180, 180, 30, 1, 4096);
  const half = 90;
  for (const p of [a, b]) {
    const th = Math.acos(dot(f.c, p));
    assert.ok(Math.sin(th) * half * f.zoom <= half - 30 + 1e-6, 'inside the padded view');
  }
  assert.ok(Math.sin(Math.acos(dot(f.c, b))) * half * f.zoom > half - 31, 'and as close as that allows');
  // A destination next door: clamped, not zoomed in for ever.
  assert.equal(frameRoute([a, at(1, 0)], 180, 180, 30, 1, 4096).zoom, 4096);
  // The far side of the planet: the whole globe.
  assert.equal(frameRoute([O, norm([-O[0], -O[1], -O[2] + 0.01])], 180, 180, 30, 1, 4096).zoom, 1);
});

test('the Map draws the route overlay from the real destination and the party\'s route', () => {
  const main = src('src/main.ts');
  assert.match(main, /route\.update\(world\.pos, rd, world\.routeAhead, 3\)/);
  assert.match(main, /drawRouteLine\(c, rv, ahead\.route, ahead\.course/);
  assert.match(main, /drawRouteMarks\(c, rv, party, rd, info/);
  assert.match(main, /if \(mapFrameNext\)/, 'the map frames the route when it opens');
  assert.match(src('src/world.ts'), /get routeAhead\(\)/);
  assert.match(src('src/bigworld/mapview.ts'), /s\.route\?\.over\(ctx\)/);
});

test('labels go on the side away from the route, unless there is no room there', () => {
  const room = { above: 100, below: 100 };
  assert.equal(labelBelow({ x: 50, y: 50 }, { x: 50, y: 20 }, room), true, 'route leaves upward: label below');
  assert.equal(labelBelow({ x: 50, y: 50 }, { x: 50, y: 80 }, room), false, 'route leaves downward: label above');
  assert.equal(labelBelow({ x: 50, y: 50 }, { x: 50, y: 20 }, { above: 100, below: 10 }), false, 'no room below: above after all');
  assert.equal(labelBelow({ x: 50, y: 50 }, null, room), false, 'no route: above');
});
