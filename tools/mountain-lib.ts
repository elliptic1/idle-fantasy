// Shared by tools/mountain-stats.ts and tests/mountain-wide.test.ts: find mountain trails on the real
// generator and measure how wide they are where the party walks.
import { offset, planet, Tile, walkSample, BLOCKED, WATER, generateChunk, CHUNK, type Chunk } from '../src/bigworld/gen';
import { flood, planRoute, tooSteep } from '../src/bigworld/path';
import { N, tileOf, type V3 } from '../src/bigworld/sphere';

export interface Spot { face: number; i: number; j: number; r: number }

/** The first `n` high trail tiles (alt >= minAlt) on rings out from home, at least `apart` tiles from each other. */
export function highTrailSpots(seed: number, n: number, minAlt = 22, apart = 400, maxR = 4000): Spot[] {
  const pl = planet(seed), out: Spot[] = [], o = { tile: 0, alt: 0 };
  for (let r = 60; r < maxR && out.length < n; r += 20) for (let a = 0; a < 360 && out.length < n; a += 360 / Math.max(8, r / 5)) {
    const t = tileOf(offset(pl.spawn, Math.cos(a * Math.PI / 180) * r, Math.sin(a * Math.PI / 180) * r));
    walkSample(seed, t.face, t.i, t.j, o);
    if (o.tile !== Tile.Road || o.alt < minAlt) continue;
    if (out.some(s => s.face === t.face && Math.hypot(s.i - t.i, s.j - t.j) < apart)) continue;
    out.push({ face: t.face, i: t.i, j: t.j, r });
  }
  return out;
}

export interface Window { S: number; T: Uint8Array; Q: Uint8Array; A: Float32Array; i0: number; j0: number; face: number }
/** Tile classes and altitudes (quarter tiles) of an S x S window centred on (face, ci, cj), as walkSample has them. */
export function window(seed: number, face: number, ci: number, cj: number, S: number): Window {
  const T = new Uint8Array(S * S), Q = new Uint8Array(S * S), A = new Float32Array(S * S), o = { tile: 0, alt: 0 };
  const i0 = ci - (S >> 1), j0 = cj - (S >> 1);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    walkSample(seed, face, i0 + x, j0 + y, o);
    const k = y * S + x;
    T[k] = o.tile; A[k] = o.alt; Q[k] = Math.max(0, Math.min(255, Math.round(o.alt * 4)));
  }
  return { S, T, Q, A, i0, j0, face };
}

const walkable = (t: number) => !BLOCKED[t] && !WATER[t];
const DIRS = [[1, 0], [0, 1], [1, 1], [1, -1]] as const;
/**
 * Walkable chord through cell k: along each of four lines (two axes, two diagonals) the run of walkable
 * tiles through it with no step the planners refuse; the shortest of the four (tiles, diagonals x sqrt 2).
 * In a corridor this is its width wherever in the corridor k lies.
 */
export function chord(w: Window, k: number, cap = 12) {
  const { S, T, Q } = w, x0 = k % S, y0 = (k - x0) / S;
  let best = Infinity;
  for (const [dx, dy] of DIRS) {
    let n = 1;
    for (const s of [1, -1]) {
      let x = x0, y = y0;
      for (let m = 0; m < cap; m++) {
        const nx = x + dx * s, ny = y + dy * s;
        if (nx < 0 || ny < 0 || nx >= S || ny >= S) { n += cap; break; }
        const a = y * S + x, b = ny * S + nx;
        if (!walkable(T[b]) || tooSteep(Q, a, b, dx !== 0 && dy !== 0)) break;
        n++; x = nx; y = ny;
      }
    }
    best = Math.min(best, n * (dx && dy ? Math.SQRT2 : 1));
  }
  return best;
}

/**
 * Trail widths in an S x S window round a trail spot: the walkable chord at every high trail tile the
 * low ground reaches (percentiles), and along a route over the range between the farthest-apart low
 * tiles that reach each other through it (its narrowest point, ignoring single cells at turns).
 */
export function trailWidths(seed: number, face: number, ci: number, cj: number, S = 140, high = 12) {
  const w = window(seed, face, ci, cj, S), { T, Q, A } = w;
  // Low walkable ground reached from the trail spot, climbing and descending by the step rule.
  const c = (S >> 1) * S + (S >> 1);
  const fl = flood(T, S, { x: S >> 1, y: S >> 1 }, S * S, Q);
  const reach = (k: number) => fl.dist[k] < Infinity;
  const widths: number[] = [];
  let peak = 0, rock = 0;
  for (let k = 0; k < S * S; k++) {
    if (BLOCKED[T[k]]) rock++;
    peak = Math.max(peak, A[k]);
    if (T[k] === Tile.Road && A[k] >= high && reach(k)) widths.push(chord(w, k));
  }
  widths.sort((a, b) => a - b);
  const pct = (p: number) => widths.length ? +widths[Math.min(widths.length - 1, Math.floor(p * widths.length))].toFixed(2) : NaN;
  // A route over the range: between the two reached tiles on the window's rim farthest apart.
  const lows: number[] = [];
  for (let k = 0; k < S * S; k++) { const x = k % S, y = (k - x) / S; if (reach(k) && (x < 3 || y < 3 || x >= S - 3 || y >= S - 3)) lows.push(k); }
  let route: { min: number; p10: number; cells: number; top: number } | null = null;
  if (lows.length > 1) {
    let a = lows[0], b = lows[0], bd = -1;
    for (let m = 0; m < lows.length; m += 3) for (let n2 = m + 1; n2 < lows.length; n2 += 3) {
      const p = lows[m], q = lows[n2], d = Math.hypot(p % S - q % S, Math.floor(p / S) - Math.floor(q / S));
      if (d > bd) { bd = d; a = p; b = q; }
    }
    const r = planRoute(T, S, { x: a % S, y: Math.floor(a / S) }, { x: b % S + 0.5, y: Math.floor(b / S) + 0.5 }, 0, true, S * S, Q);
    if (r.kind === 'goal') {
      const ws: number[] = [], cw = r.cells.map(p => chord(w, p.y * S + p.x));
      let top = 0;
      r.cells.forEach((p, n) => {
        const k = p.y * S + p.x;
        top = Math.max(top, A[k]);
        if (A[k] < high || T[k] !== Tile.Road) return;
        // The corridor's width here: the widest chord within a cell either way along the route (a
        // route cell at a hairpin's inner corner has a short chord across the corner itself).
        ws.push(Math.max(cw[n], cw[n - 1] ?? 0, cw[n + 1] ?? 0));
      });
      ws.sort((x, y) => x - y);
      route = ws.length ? { min: +ws[0].toFixed(2), p10: +ws[Math.floor(ws.length * 0.1)].toFixed(2), cells: ws.length, top: +top.toFixed(1) } : null;
    }
  }
  void c;
  return { n: widths.length, min: pct(0), p5: pct(0.05), p10: pct(0.1), p50: pct(0.5), peak: +peak.toFixed(1), rock, route };
}

// ---- reachability round places, camps and roads (tests/mountain-wide.test.ts) ------------------
const chunkCache = new Map<string, Chunk>();
function chunkOf(seed: number, face: number, cx: number, cy: number) {
  const key = `${seed}|${face}|${cx}|${cy}`;
  let c = chunkCache.get(key);
  if (!c) { if (chunkCache.size > 4000) chunkCache.clear(); c = generateChunk(seed, face, cx, cy); chunkCache.set(key, c); }
  return c;
}
/**
 * From the walkable tile nearest p (within 3 tiles), the ground a walk reaches inside a (2R+1)^2 window
 * (the chunks' own tiles and heights, water and rivers included, steps capped as the planners cap them):
 * how many tiles, how many of them road (not a mountain trail: road below `trailAlt`), and whether the
 * walk gets out to the window's rim (so it is no pocket).
 */
export function localReach(seed: number, p: V3, R = 40, trailAlt = 6) {
  const t = tileOf(p), S = 2 * R + 1, i0 = t.i - R, j0 = t.j - R;
  const T = new Uint8Array(S * S), Q = new Uint8Array(S * S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = i0 + x, j = j0 + y;
    if (i < 0 || j < 0 || i >= N || j >= N) { T[y * S + x] = Tile.Mountain; continue; }
    const c = chunkOf(seed, t.face, Math.floor(i / CHUNK), Math.floor(j / CHUNK)), k = (j - Math.floor(j / CHUNK) * CHUNK) * CHUNK + (i - Math.floor(i / CHUNK) * CHUNK);
    T[y * S + x] = c.tiles[k]; Q[y * S + x] = c.alt[k];
  }
  let start = -1;
  for (let r = 0; r <= 3 && start < 0; r++) for (let dy = -r; dy <= r && start < 0; dy++) for (let dx = -r; dx <= r && start < 0; dx++) {
    const k = (R + dy) * S + R + dx;
    if (walkable(T[k])) start = k;
  }
  if (start < 0) return { tiles: 0, roads: 0, rim: false };
  const fl = flood(T, S, { x: start % S, y: Math.floor(start / S) }, S * S, Q);
  let tiles = 0, roads = 0, rim = false;
  for (let k = 0; k < S * S; k++) {
    if (!(fl.dist[k] < Infinity) || !walkable(T[k])) continue;
    tiles++;
    if (T[k] === Tile.Road && Q[k] < trailAlt * 4) roads++;
    const x = k % S, y = (k - x) / S;
    if (x === 0 || y === 0 || x === S - 1 || y === S - 1) rim = true;
  }
  return { tiles, roads, rim };
}

/**
 * The planner's route from tile (fi, fj) to (ti, tj) on face `face` (a window round both with `margin`
 * tiles to spare) and the path's width along it: the walkable chord at each route cell up on the
 * range (altitude >= high), widest of the cell and its neighbours along the route (a cell at a
 * hairpin's inner corner has a short chord across the corner itself).
 */
export function routeWidth(seed: number, face: number, fi: number, fj: number, ti: number, tj: number, margin = 30, high = 12) {
  const ci = Math.round((fi + ti) / 2), cj = Math.round((fj + tj) / 2);
  const S = Math.max(Math.abs(fi - ti), Math.abs(fj - tj)) + 2 * margin;
  const w = window(seed, face, ci, cj, S), { T, A } = w;
  const r = planRoute(T, S, { x: fi - w.i0, y: fj - w.j0 }, { x: ti - w.i0 + 0.5, y: tj - w.j0 + 0.5 }, 0, true, S * S, w.Q);
  if (r.kind !== 'goal') return { kind: r.kind, min: 0, cells: 0, top: 0 };
  const cw = r.cells.map(p => chord(w, p.y * S + p.x));
  let min = Infinity, cells = 0, top = 0;
  r.cells.forEach((p, n) => {
    const k = p.y * S + p.x;
    top = Math.max(top, A[k]);
    if (A[k] < high) return;
    cells++;
    min = Math.min(min, Math.max(cw[n], cw[n - 1] ?? 0, cw[n + 1] ?? 0));
  });
  return { kind: r.kind, min: +min.toFixed(2), cells, top: +top.toFixed(1) };
}
