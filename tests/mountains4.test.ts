// Mountains pass 4: the slope cap stays (steeper ground is cliff), but ranges carry real switchback
// trails regraded into the heightmap (gen.ts trailHeight): gentle, connected from the foothills to
// the crest, preferred by the route planner, and old saves still load onto open ground.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import { partyTile, altitudeAt, BLOCKED, generateChunk, planet, SLOPE_MAX, Tile, tileAt, trailCorridor, WATER } from '../src/bigworld/gen';
import { planRoute, TILE_COST } from '../src/bigworld/path';
import { rescueParty, WORLD_GEN } from '../src/bigworld/migrate';
import { angle, RADIUS, tangent, tileCenter, tileOf, type V3 } from '../src/bigworld/sphere';

const seed = 4242;
planet(seed);
// A range on face 1 near this seed's spawn region, with a trail over it (found by survey; mountains-wide
// moved it: tests/mountain-wide.test.ts CROSSINGS, seed 4242).
const FACE = 1, CI = 443845, CJ = 242019, S = 160;
const T = new Uint8Array(S * S), A = new Float32Array(S * S), Q = new Uint8Array(S * S);
for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
  const k = y * S + x, i = CI - S / 2 + x, j = CJ - S / 2 + y;
  T[k] = tileAt(seed, FACE, i, j); A[k] = altitudeAt(seed, FACE, i, j); Q[k] = Math.round(A[k] * 4);
}
const START = { x: 21, y: 48 }, GOAL = { x: 139.5, y: 111.5 };
const route = planRoute(T, S, START, GOAL, 0, true, S * S, Q);
const at = (c: { x: number; y: number }) => c.y * S + c.x;

test('trails are walkable ground the renderer and planner know (Road), cut into the range', () => {
  let road = 0, high = 0;
  for (let k = 0; k < S * S; k++) if (T[k] === Tile.Road) { road++; if (A[k] > 20) high++; }
  assert.ok(road > 200 && high > 40, `${road} trail tiles, ${high} high on the range`);
  assert.equal(BLOCKED[Tile.Road], 0);
  assert.ok(TILE_COST[Tile.Road] < TILE_COST[Tile.Ground], 'trail tiles are cheaper to walk');
  // The chunk generator stores the same regraded heights (continuous across chunk edges).
  const c = generateChunk(seed, FACE, Math.floor(CI / 32), Math.floor(CJ / 32));
  for (let n = 0; n < 32 * 32; n += 37) {
    const i = Math.floor(CI / 32) * 32 + (n % 32), j = Math.floor(CJ / 32) * 32 + Math.floor(n / 32);
    assert.ok(Math.abs(c.alt[n] / 4 - altitudeAt(seed, FACE, i, j)) <= 0.13, 'chunk altitude = altitudeAt');
    assert.equal(c.tiles[n], tileAt(seed, FACE, i, j));
  }
});

test('trail grade stays under the cap: about 0.8 rise per tile, never a step beyond SLOPE_MAX', () => {
  assert.equal(route.kind, 'goal');
  let rise = 0, run = 0, steps = 0, gentle = 0;
  for (let n = 1; n < route.cells.length; n++) {
    const a = at(route.cells[n - 1]), b = at(route.cells[n]);
    const dist = Math.hypot(route.cells[n].x - route.cells[n - 1].x, route.cells[n].y - route.cells[n - 1].y);
    const d = Math.abs(A[b] - A[a]);
    assert.ok(d <= (SLOPE_MAX + 0.25) * dist, `step ${d.toFixed(2)} over ${dist.toFixed(2)}`);
    if (T[a] !== Tile.Road || T[b] !== Tile.Road) continue;
    rise += d; run += dist; steps++;
    if (d / dist <= 0.8) gentle++;
  }
  assert.ok(steps > 60, `${steps} steps on the trail`);
  assert.ok(rise / run <= 0.8, `mean trail grade ${(rise / run).toFixed(2)}`);
  assert.ok(gentle / steps >= 0.85, `${gentle} of ${steps} trail steps at <= 0.8`);
  // Across the whole trail network here, neighbouring trail tiles on one tier rarely exceed 0.8.
  let pairs = 0, steep = 0;
  for (let y = 0; y < S - 1; y++) for (let x = 0; x < S - 1; x++) for (const k2 of [y * S + x + 1, (y + 1) * S + x]) {
    const k = y * S + x;
    if (T[k] !== Tile.Road || T[k2] !== Tile.Road) continue;
    const d = Math.abs(A[k2] - A[k]);
    if (d > SLOPE_MAX) continue;   // two tiers of a switchback, a wall of rock between
    pairs++; if (d > 0.8) steep++;
  }
  assert.ok(pairs > 300 && steep / pairs < 0.03, `${steep} of ${pairs} trail pairs steeper than 0.8`);
});

test('a trail connects low ground to the crest (no dead end in a wall)', () => {
  // The crest the trail crosses: the highest walkable ground on and beside the planner's way over
  // (since pass 6 the range's summits rise beside the saddle the trail crosses at, as impassable rock;
  // mountains-wide: the bigger window also holds other tops off the way).
  let crest = 0;
  for (const c of route.cells) for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
    const x = c.x + dx, y = c.y + dy, k = y * S + x;
    if (x >= 0 && y >= 0 && x < S && y < S && !BLOCKED[T[k]] && !WATER[T[k]]) crest = Math.max(crest, A[k]);
  }
  // Flood from low walkable ground on the start side, steps capped as for the planner.
  const seen = new Uint8Array(S * S), st = [at(START)];
  seen[st[0]] = 1;
  let top = 0;
  const ok = (k: number) => !BLOCKED[T[k]] && !WATER[T[k]] && T[k] !== Tile.River;
  while (st.length) {
    const k = st.pop()!, x = k % S, y = (k - x) / S;
    top = Math.max(top, A[k]);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy, j = ny * S + nx;
      if (nx < 0 || ny < 0 || nx >= S || ny >= S || seen[j] || !ok(j) || Math.abs(A[j] - A[k]) > SLOPE_MAX + 0.25) continue;
      seen[j] = 1; st.push(j);
    }
  }
  assert.ok(A[at(START)] < 8, 'starts on low ground');
  assert.ok(top >= crest - 1.5, `climbs to ${top.toFixed(1)} of a crest at ${crest.toFixed(1)}`);
  assert.ok(seen[at({ x: 139, y: 111 })], 'and reaches low ground on the far side');
});

test('routing crosses the range by the trail (and cannot without it)', () => {
  assert.equal(route.kind, 'goal');
  let high = 0, onTrail = 0, top = 0;
  for (const c of route.cells) { const k = at(c); top = Math.max(top, A[k]); if (A[k] > 12) { high++; if (T[k] === Tile.Road) onTrail++; } }
  assert.ok(top > 30, `goes over the top (${top.toFixed(1)})`);
  assert.ok(high > 40 && onTrail / high >= 0.95, `${onTrail} of ${high} cells up on the range are trail`);
  const noTrail = T.map(t => t === Tile.Road ? Tile.Mountain : t);
  assert.notEqual(planRoute(noTrail, S, START, GOAL, 0, true, S * S, Q).kind, 'goal', 'without the trail the range is a wall');
  // The long-range planner sees the range as crossable where a trail carries it.
  let corridor = 0;
  for (const c of route.cells) if (A[at(c)] > 20 && trailCorridor(seed, tileCenter(FACE, CI - S / 2 + c.x, CJ - S / 2 + c.y))) corridor++;
  assert.ok(corridor > 10, `${corridor} high route cells in a trail corridor`);
});

test('an old save on the mountainside still loads, onto open ground that is not a walled-in ledge', () => {
  // Standing on a high trail tier (or the rock beside it) in a save from before pass 4.
  for (const c of [route.cells[Math.floor(route.cells.length / 2)], { x: 80, y: 80 }]) {
    const p = tileCenter(FACE, CI - S / 2 + c.x, CJ - S / 2 + c.y);
    const g = E.newGame(Date.now(), seed);
    g.world = { p, f: tangent(p, [0, 0, 1]), gen: WORLD_GEN };
    const back = E.readSave(JSON.stringify(g), g.stamp);
    const q = back.world!.p as V3, t = tileOf(q), u = tileAt(seed, t.face, t.i, t.j);
    assert.ok(!BLOCKED[partyTile(u, altitudeAt(seed, t.face, t.i, t.j))] && !WATER[u], 'on walkable land');
    assert.ok(angle(p, q) * RADIUS < 60, `moved at most a little (${(angle(p, q) * RADIUS).toFixed(1)} tiles)`);
    assert.equal(rescueParty(seed, back.world), false, 'and stays put on the next load');
  }
});
