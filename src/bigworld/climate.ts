// The planet's climate and drainage (world gen 8, 2026-12-13; Todd: "everything seems randomly scattered
// ... It should have cold parts and hot parts, oceans, rivers, and lakes, with the lakes feeding out to
// the oceans. There should be mountains in the north where it's snowy, and mountains in the south where
// it's not snowy. Make it seem more like a real planet.").
//
// Everything here is world scale and a pure function of the seed, precomputed once per seed on coarse
// cube-map grids, then sampled by the tile generator (gen.ts) for chunk detail:
//   - Plates: a dozen seeded tectonic plates with a spin each. Where two plates close on each other
//     the boundary throws up a mountain BELT (beltAt): long chains along wandering plate lines, not
//     blobs. The tile ranges (gen.ts ridge noise) only rise inside the belts.
//   - Temperature: from latitude about the climate axis (cold poles, hot equator) and colder with
//     altitude (LAPSE a tile), so snow (SNOW_T) caps the northern ranges and the ranges toward the
//     equator are bare rock.
//   - Moisture (64 cells a face edge): the prevailing wind by latitude band (trade winds, westerlies,
//     polar easterlies) carries ocean air inland; it dries with distance and in the rain shadow behind
//     a belt; the rising air of the equator is wet and the subtropical highs are dry (the deserts).
//   - Drainage (128 cells a face edge, 6,400 tiles a cell, across face edges): a priority flood from
//     the ocean, so every land cell drains downhill to the sea; closed basins fill into lakes that
//     spill over their lowest rim into an outlet river. Rivers are the cells whose rain-weighted
//     catchment passes RIVER_ACC; they run from the belts and highlands to the coast as meandering
//     polylines (riverLines), wider downstream.
// Pure: no DOM. Measured by tools/planet-climate.ts (build time) and tests/planet-gen.test.ts.
import { fbm3, ihash, u01 } from './noise';
import { faceCoords, faceOf, fromFace, N, RADIUS, type V3 } from './sphere';

/** What the climate needs from the planet (gen.ts): its seed, sea level, climate axis and coarse elevation. */
export interface ClimateInput { seed: number; sea: number; axis: V3; elev: (p: V3) => number }

// ---- plates and mountain belts ------------------------------------------------------------------
export const PLATES = 16;
interface PlateSet { c: V3[]; w: V3[] }
const plateSets = new Map<number, PlateSet>();
function unit(h1: number, h2: number): V3 {
  const z = u01(h1) * 2 - 1, phi = u01(h2) * Math.PI * 2, r = Math.sqrt(1 - z * z);
  return [r * Math.cos(phi), r * Math.sin(phi), z];
}
function plates(seed: number): PlateSet {
  let s = plateSets.get(seed);
  if (!s) {
    const c: V3[] = [], w: V3[] = [];
    for (let k = 0; k < PLATES; k++) {
      // Spread the plate centres a little (best of a few tries against the ones already placed).
      let best: V3 = [0, 0, 1], bd = -2;
      for (let t = 0; t < 6; t++) {
        const q = unit(ihash(seed ^ 0x91a7e, k, 1 + 2 * t), ihash(seed ^ 0x91a7e, k, 2 + 2 * t));
        let near = -1;
        for (const o of c) near = Math.max(near, o[0] * q[0] + o[1] * q[1] + o[2] * q[2]);
        if (-near > bd) { bd = -near; best = q; }
      }
      c.push(best);
      const ax = unit(ihash(seed ^ 0x5a7e, k, 3), ihash(seed ^ 0x5a7e, k, 4)), sp = 0.4 + 0.6 * u01(ihash(seed ^ 0x5a7e, k, 5));
      w.push([ax[0] * sp, ax[1] * sp, ax[2] * sp]);
    }
    s = { c, w };
    if (plateSets.size > 8) plateSets.clear();
    plateSets.set(seed, s);
  }
  return s;
}
/** Half-width (tiles) of a mountain belt about its plate line (before the noise). */
export const BELT_W = 26000;
const sstep = (a: number, b: number, x: number) => { const t = x <= a ? 0 : x >= b ? 1 : (x - a) / (b - a); return t * t * (3 - 2 * t); };
/**
 * Mountain-belt strength at unit vector p, 0..1: 1 on the line where two plates collide, fading over
 * about BELT_W tiles either side; plates sliding past or apart leave a low, narrow line of hills (0.35).
 */
export function beltAt(seed: number, p: V3): number {
  const pl = plates(seed);
  const x = p[0] * RADIUS, y = p[1] * RADIUS, z = p[2] * RADIUS;
  // Domain warp: the plate lines wander at two scales (continental bends and the range's own kinks).
  const S = 190000, s = 26000;
  const wx = (fbm3(seed ^ 0xb1a1, x / S, y / S, z / S, 2) - 0.5) * 0.36 + (fbm3(seed ^ 0xb1a4, x / s, y / s, z / s, 2) - 0.5) * 0.05;
  const wy = (fbm3(seed ^ 0xb1a2, x / S, y / S, z / S, 2) - 0.5) * 0.36 + (fbm3(seed ^ 0xb1a5, x / s, y / s, z / s, 2) - 0.5) * 0.05;
  const wz = (fbm3(seed ^ 0xb1a3, x / S, y / S, z / S, 2) - 0.5) * 0.36 + (fbm3(seed ^ 0xb1a6, x / s, y / s, z / s, 2) - 0.5) * 0.05;
  let qx = p[0] + wx, qy = p[1] + wy, qz = p[2] + wz;
  const l = Math.hypot(qx, qy, qz) || 1; qx /= l; qy /= l; qz /= l;
  let a = 0, b = 1, da = -2, db = -2;
  for (let k = 0; k < PLATES; k++) {
    const c = pl.c[k], d = c[0] * qx + c[1] * qy + c[2] * qz;
    if (d > da) { b = a; db = da; a = k; da = d; } else if (d > db) { b = k; db = d; }
  }
  const ca = pl.c[a], cb = pl.c[b];
  // Distance (tiles) to the bisecting plane of the two nearest plates.
  let nx = ca[0] - cb[0], ny = ca[1] - cb[1], nz = ca[2] - cb[2];
  const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
  const dist = Math.abs(qx * nx + qy * ny + qz * nz) * RADIUS;
  // Closing speed: plate a's surface velocity minus b's, along the way from a toward b (-n).
  const wa = pl.w[a], wb = pl.w[b];
  const vx = (wa[1] - wb[1]) * qz - (wa[2] - wb[2]) * qy, vy = (wa[2] - wb[2]) * qx - (wa[0] - wb[0]) * qz, vz = (wa[0] - wb[0]) * qy - (wa[1] - wb[1]) * qx;
  const closing = -(vx * nx + vy * ny + vz * nz);
  const width = BELT_W * (0.7 + 0.6 * fbm3(seed ^ 0xb1a7, x / 60000, y / 60000, z / 60000, 2));
  // Every plate line carries hills; where the plates collide they build a high range, wider too.
  const hit = sstep(-0.2, 0.4, closing), w2 = width * (0.55 + 0.45 * hit);
  return (0.4 + 0.6 * hit) * Math.exp(-((dist / w2) ** 2));
}

// ---- temperature ----------------------------------------------------------------------------------
/** Degrees (Celsius-like) lost per tile of altitude. */
export const LAPSE = 0.36;
/** Ground at or below this temperature lies under snow. */
export const SNOW_T = -1;
/** Sea-level temperature at sin(latitude) s (about the climate axis), before the local noise. */
export function seaTemp(s: number) {
  const lat = Math.abs(Math.asin(Math.max(-1, Math.min(1, s)))) / (Math.PI / 2);
  // Todd (2026-12-13): "mountains in the north where it's snowy, and mountains in the south where it's
  // not snowy". A frozen north (its pole at -24) and a hot south (its pole a warm 16): the south's
  // ranges stay bare rock to their peaks.
  return 28 - (s >= 0 ? 52 : 12) * Math.pow(lat, 1.6);
}
/** Latitude in degrees at unit vector p (positive toward the climate north). */
export const latDeg = (axis: V3, p: V3) => Math.asin(Math.max(-1, Math.min(1, p[0] * axis[0] + p[1] * axis[1] + p[2] * axis[2]))) * 180 / Math.PI;
/** Sea-level temperature at p: latitude plus a broad, gentle wobble (warm and cool lands, +-3). */
export function tempAt(seed: number, axis: V3, p: V3) {
  const x = p[0] * RADIUS, y = p[1] * RADIUS, z = p[2] * RADIUS, S = 70000;
  return seaTemp(p[0] * axis[0] + p[1] * axis[1] + p[2] * axis[2]) + (fbm3(seed ^ 0x7e3a, x / S, y / S, z / S, 2) - 0.5) * 6;
}

// ---- cube-map grids --------------------------------------------------------------------------------
/** Index of cell (face, i, j) on a grid of g cells a face edge. */
const idx = (g: number, f: number, i: number, j: number) => (f * g + j) * g + i;
/** Centre of cell (face, i, j) on a grid of g cells a face edge (i, j may run one past the face: the next face's cell). */
const centre = (g: number, f: number, i: number, j: number) => fromFace(f, (i + 0.5) * N / g, (j + 0.5) * N / g);
/** Cell of a grid of g cells a face edge under unit vector p. */
export function cellOf(g: number, p: V3) {
  const f = faceOf(p), { a, b } = faceCoords(p, f);
  const i = Math.min(g - 1, Math.max(0, Math.floor(a / N * g))), j = Math.min(g - 1, Math.max(0, Math.floor(b / N * g)));
  return idx(g, f, i, j);
}
/** The 8 neighbours of every cell (across face edges too), per grid size: seed-independent, built once. */
const nbCache = new Map<number, Int32Array>();
function neighbours(g: number): Int32Array {
  let nb = nbCache.get(g);
  if (nb) return nb;
  nb = new Int32Array(6 * g * g * 8);
  for (let f = 0; f < 6; f++) for (let j = 0; j < g; j++) for (let i = 0; i < g; i++) {
    const k = idx(g, f, i, j);
    let n = 0;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      if (!di && !dj) continue;
      const ii = i + di, jj = j + dj;
      if (ii >= 0 && jj >= 0 && ii < g && jj < g) nb[k * 8 + n++] = idx(g, f, ii, jj);
      else {
        // Off the face: the cell of the next face under that point (corner cells meet three faces; a
        // repeat there is harmless).
        nb[k * 8 + n++] = cellOf(g, centre(g, f, ii, jj));
      }
    }
  }
  nbCache.set(g, nb);
  return nb;
}
/** Bilinear sample of a per-cell field on grid g at p (clamped at the face's edge cells). */
function sample(g: number, field: Float32Array, p: V3) {
  const f = faceOf(p), { a, b } = faceCoords(p, f);
  let x = a / N * g - 0.5, y = b / N * g - 0.5;
  x = Math.max(0, Math.min(g - 1.0001, x)); y = Math.max(0, Math.min(g - 1.0001, y));
  const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, o = (f * g + j) * g + i;
  const a0 = field[o] + (field[o + 1] - field[o]) * u, a1 = field[o + g] + (field[o + g + 1] - field[o + g]) * u;
  return a0 + (a1 - a0) * v;
}

// ---- moisture ---------------------------------------------------------------------------------------
/** Cells a face edge of the climate grid (12,800 tiles a cell). */
export const CG = 64;
export interface Climate {
  seed: number; sea: number; axis: V3;
  /** Per climate cell: land (1) or ocean (0), sea-level temperature, moisture 0..1, belt strength. */
  land: Uint8Array; temp: Float32Array; moist: Float32Array; belt: Float32Array;
  ms: number;
}
/** Wet rising air at the equator, dry subtropical highs (~26 deg), damp westerlies (~50 deg), dry poles. */
export function circulation(lat: number) {
  const a = Math.abs(lat);
  return 0.26 * Math.exp(-((a / 9) ** 2)) - 0.32 * Math.exp(-(((a - 23) / 7) ** 2)) + 0.12 * Math.exp(-(((a - 50) / 12) ** 2))
    // The frozen north's pole is a cold desert; the warm south's far lands are wet (rain forest round its pole).
    + (lat >= 0 ? -0.15 * sstep(60, 82, a) : 0.14 * sstep(42, 66, a));
}
/** Unit east at p for climate axis ax (null at the poles). */
function eastAt(ax: V3, p: V3): V3 | null {
  const ex = ax[1] * p[2] - ax[2] * p[1], ey = ax[2] * p[0] - ax[0] * p[2], ez = ax[0] * p[1] - ax[1] * p[0];
  const l = Math.hypot(ex, ey, ez);
  return l < 1e-6 ? null : [ex / l, ey / l, ez / l];
}
const climates = new Map<number, Climate>();
/** The climate grid of a planet (built once per seed, ~50 ms). */
export function climate(inp: ClimateInput): Climate {
  const hit = climates.get(inp.seed);
  if (hit && hit.sea === inp.sea) return hit;
  const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
  const g = CG, n = 6 * g * g, nb = neighbours(g);
  const land = new Uint8Array(n), temp = new Float32Array(n), moist = new Float32Array(n), belt = new Float32Array(n), lift = new Float32Array(n);
  const pts: V3[] = new Array(n);
  for (let f = 0; f < 6; f++) for (let j = 0; j < g; j++) for (let i = 0; i < g; i++) {
    const k = idx(g, f, i, j), p = centre(g, f, i, j);
    pts[k] = p;
    const e = inp.elev(p);
    land[k] = e >= inp.sea ? 1 : 0;
    lift[k] = e - inp.sea;
    temp[k] = tempAt(inp.seed, inp.axis, p);
    belt[k] = land[k] ? beltAt(inp.seed, p) : 0;
  }
  // Distance to the ocean (cells, 8-connected), for the damp coasts.
  const dist = new Float32Array(n).fill(1e9), q: number[] = [];
  for (let k = 0; k < n; k++) if (!land[k]) { dist[k] = 0; q.push(k); }
  for (let h = 0; h < q.length; h++) {
    const c = q[h];
    for (let m = 0; m < 8; m++) { const kk = nb[c * 8 + m]; if (dist[kk] > dist[c] + 1) { dist[kk] = dist[c] + 1; q.push(kk); } }
  }
  // Wind: march upwind from each land cell; the air was last over the ocean `up` steps away, and it
  // crossed belts on the way (rain shadow). Trade winds blow from the east (|lat| < 30), the
  // westerlies from the west (30..60), the polar easterlies from the east again.
  const STEP = 0.6 * (N / g) / RADIUS, STEPS = 22, cellTiles = N / g;
  for (let k = 0; k < n; k++) {
    const p = pts[k];
    if (!land[k]) { moist[k] = 1; continue; }
    const lat = latDeg(inp.axis, p), east = eastAt(inp.axis, p);
    let adv = 0;
    if (east) {
      const from = Math.abs(lat) >= 30 && Math.abs(lat) < 60 ? -1 : 1;   // upwind: west in the westerlies, east elsewhere
      let shadow = 1, cur: V3 = p;
      for (let s = 1; s <= STEPS; s++) {
        // Step upwind along the local east (re-taken each step so the march follows the latitude circle).
        const e2 = eastAt(inp.axis, cur) ?? east;
        const nx = cur[0] + e2[0] * from * STEP, ny = cur[1] + e2[1] * from * STEP, nz = cur[2] + e2[2] * from * STEP, l = Math.hypot(nx, ny, nz);
        cur = [nx / l, ny / l, nz / l];
        const c = cellOf(g, cur);
        if (!land[c]) { adv = shadow * Math.exp(-(s * STEP * RADIUS) / 110000); break; }
        // A belt's high crest wrings the air out: what crosses it reaches the lee dry.
        shadow *= 1 - 0.32 * belt[c] * sstep(0.01, 0.06, lift[c]);
      }
    }
    const coast = Math.exp(-(dist[k] * cellTiles) / 45000);
    const x = p[0] * RADIUS, y = p[1] * RADIUS, z = p[2] * RADIUS, S = 90000;
    const wob = (fbm3(inp.seed ^ 0x3015, x / S, y / S, z / S, 3) - 0.5) * 0.3;
    moist[k] = Math.max(0, Math.min(1, 0.17 + 0.6 * adv + 0.22 * coast + circulation(lat) + wob));
  }
  const out: Climate = { seed: inp.seed, sea: inp.sea, axis: inp.axis, land, temp, moist, belt, ms: 0 };
  out.ms = typeof performance !== 'undefined' ? performance.now() - t0 : 0;
  if (climates.size > 4) climates.clear();
  climates.set(inp.seed, out);
  return out;
}
/** Moisture (0..1) at p from the climate grid. */
export const moistAt = (c: Climate, p: V3) => sample(CG, c.moist, p);
/** Sea-level temperature at p from the climate grid (its cells hold tempAt). */
export const tempGrid = (c: Climate, p: V3) => sample(CG, c.temp, p);

// ---- drainage -----------------------------------------------------------------------------------------
/** Cells a face edge of the drainage grid (6,400 tiles a cell). */
export const HG = 128;
/** Rain-weighted catchment (cells of full rain) where a stream becomes a river shown on the land and the Map. */
export const RIVER_ACC = 5;
/** Filled depth (drainage units) over a cell's own ground that makes it a lake (with a river through it). */
export const LAKE_DEPTH = 1.1;
/** Meander points per river segment (cell to cell). */
export const RIVER_SUB = 8;
/** Water bodies smaller than this many drainage cells are inland seas (great lakes), not the ocean. */
export const INLAND = 40;
export interface Drainage {
  seed: number;
  /** Per drainage cell: 1 ocean; drainage altitude, filled level and the cell it drains to (-1 ocean). */
  ocean: Uint8Array; alt: Float32Array; level: Float32Array; down: Int32Array;
  /** Rain-weighted catchment (cells), and lake (1: a filled basin with a river through it). */
  acc: Float32Array; lake: Uint8Array;
  /** River polyline of each river cell (RIVER_SUB + 1 points, xyz), from its centre to its outflow; null if none. */
  line: (Float32Array | null)[];
  /** River width in tiles of each river cell (0 none). */
  width: Float32Array;
  /** Lake radius (tiles) of each lake cell. */
  lakeR: Float32Array;
  /** Cell centres (xyz). */
  pts: Float32Array;
  ms: number;
}
const drains = new Map<number, Drainage>();
export const drainageReady = (seed: number) => drains.has(seed);
/**
 * Drainage of the planet (built once per seed): priority flood from the ocean over the whole sphere,
 * catchment, rivers, lakes and the meandering river lines.
 */
export function drainage(inp: ClimateInput): Drainage {
  const hit = drains.get(inp.seed);
  if (hit) return hit;
  const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
  const cl = climate(inp);
  const g = HG, n = 6 * g * g, nb = neighbours(g);
  const ocean = new Uint8Array(n), alt = new Float32Array(n), rain = new Float32Array(n), pts = new Float32Array(n * 3), lift = new Float32Array(n);
  for (let f = 0; f < 6; f++) for (let j = 0; j < g; j++) for (let i = 0; i < g; i++) {
    const k = idx(g, f, i, j), p = centre(g, f, i, j);
    pts[k * 3] = p[0]; pts[k * 3 + 1] = p[1]; pts[k * 3 + 2] = p[2];
    const e = inp.elev(p);
    lift[k] = e - inp.sea;
    if (e < inp.sea) ocean[k] = 1;
    // The drainage surface: the land's rise over the sea, the belts standing high (rivers rise there).
    alt[k] = (e - inp.sea) * 40 + sample(CG, cl.belt, p) * 6;
    // Frozen lands send little water down (ice caps); dry lands little rain.
    rain[k] = ocean[k] ? 0 : Math.max(0.04, moistAt(cl, p)) ** 1.3 * sstep(-7, 2, tempGrid(cl, p));
  }
  // Inland seas: water bodies of fewer than INLAND cells are not the world ocean but great lakes,
  // filled like any basin and spilling to the sea by a river.
  const comp = new Int32Array(n).fill(-1), inland = new Uint8Array(n), stack: number[] = [];
  for (let k0 = 0; k0 < n; k0++) {
    if (!ocean[k0] || comp[k0] >= 0) continue;
    const members: number[] = [];
    comp[k0] = k0; stack.push(k0);
    while (stack.length) {
      const c = stack.pop()!;
      members.push(c);
      for (let m = 0; m < 8; m++) { const kk = nb[c * 8 + m]; if (ocean[kk] && comp[kk] < 0) { comp[kk] = k0; stack.push(kk); } }
    }
    if (members.length < INLAND) for (const c of members) { ocean[c] = 0; inland[c] = 1; }
  }
  // Priority flood from every ocean cell: each land cell drains to the neighbour it was reached from,
  // and a closed basin fills to its spill point (level > alt: a lake). The pop order runs low to high
  // on the filled surface: reversed, it is the order the catchment adds up in.
  const level = new Float32Array(n), down = new Int32Array(n).fill(-1), closed = new Uint8Array(n);
  const heap = new Int32Array(n), hv = new Float32Array(n), popped = new Int32Array(n);
  let hn = 0, np = 0;
  const push = (k: number, v: number) => {
    let i = hn++;
    while (i > 0) { const p = (i - 1) >> 1; if (hv[p] < v || (hv[p] === v && heap[p] < k)) break; heap[i] = heap[p]; hv[i] = hv[p]; i = p; }
    heap[i] = k; hv[i] = v;
  };
  const pop = () => {
    const top = heap[0], k = heap[--hn], v = hv[hn];
    let i = 0;
    for (;;) {
      const l = 2 * i + 1, r = l + 1;
      if (l >= hn) break;
      let m = l;
      if (r < hn && (hv[r] < hv[l] || (hv[r] === hv[l] && heap[r] < heap[l]))) m = r;
      if (hv[m] > v || (hv[m] === v && heap[m] > k)) break;
      heap[i] = heap[m]; hv[i] = hv[m]; i = m;
    }
    heap[i] = k; hv[i] = v;
    return top;
  };
  for (let k = 0; k < n; k++) if (ocean[k]) { closed[k] = 1; level[k] = -1e3; push(k, -1e3); }
  while (hn) {
    const c = pop();
    if (!ocean[c]) popped[np++] = c;
    for (let m = 0; m < 8; m++) {
      const kk = nb[c * 8 + m];
      if (closed[kk]) continue;
      closed[kk] = 1;
      level[kk] = Math.max(alt[kk], level[c] + 1e-4);
      down[kk] = c;
      push(kk, level[kk]);
    }
  }
  // Catchment: high to low on the filled surface.
  const order = popped.subarray(0, np).reverse();
  const acc = new Float32Array(n);
  for (const k of order) { acc[k] += rain[k]; if (down[k] >= 0 && !ocean[down[k]]) acc[down[k]] += acc[k]; }
  // Lakes: a filled basin with a river through it (shallow dry hollows stay land).
  const lake = new Uint8Array(n), lakeR = new Float32Array(n), width = new Float32Array(n);
  const cellTiles = N / g;
  for (const k of order) {
    if (acc[k] >= RIVER_ACC) width[k] = Math.min(5, 2 + 0.9 * Math.log2(acc[k] / RIVER_ACC));
    if (inland[k]) { lake[k] = 1; continue; }   // its own sea tiles are the lake
    if (acc[k] >= RIVER_ACC * 0.7 && level[k] - alt[k] > LAKE_DEPTH) {
      lake[k] = 1;
      lakeR[k] = cellTiles * Math.min(0.62, 0.36 + 0.05 * Math.log2(1 + acc[k] / RIVER_ACC) + 0.04 * (level[k] - alt[k]));
    }
  }
  // A river leaves every lake (its spill), even when the inflow is below RIVER_ACC: lakes feed the sea.
  for (const k of order) if (lake[k] && width[k] === 0) {
    let c = k;
    for (let s = 0; s < n && c >= 0 && !ocean[c]; s++) { if (width[c] === 0) width[c] = 2; c = down[c]; }
  }
  // River lines: centre to centre (to the outflow cell), with a seeded meander that is zero at both
  // ends so tributaries meet exactly. A mouth runs on into the ocean cell's centre.
  const line: (Float32Array | null)[] = new Array(n).fill(null);
  for (const k of order) {
    if (width[k] === 0 || down[k] < 0) continue;
    const d = down[k];
    const ax = pts[k * 3], ay = pts[k * 3 + 1], az = pts[k * 3 + 2];
    const bx = pts[d * 3], by = pts[d * 3 + 1], bz = pts[d * 3 + 2];
    // Side vector: across the segment, in the tangent plane at its middle.
    let mx = ax + bx, my = ay + by, mz = az + bz; const ml = Math.hypot(mx, my, mz); mx /= ml; my /= ml; mz /= ml;
    const dx = bx - ax, dy = by - ay, dz = bz - az;
    let sx = my * dz - mz * dy, sy = mz * dx - mx * dz, sz = mx * dy - my * dx; const sl = Math.hypot(sx, sy, sz) || 1; sx /= sl; sy /= sl; sz /= sl;
    const len = Math.hypot(dx, dy, dz), h = ihash(inp.seed ^ 0x71e5, k, 3);
    const c1 = (u01(h) - 0.5) * 0.32, c2 = (u01(ihash(h, 1, 1)) - 0.5) * 0.18, c3 = (u01(ihash(h, 2, 2)) - 0.5) * 0.1;
    const L = new Float32Array((RIVER_SUB + 1) * 3);
    for (let s = 0; s <= RIVER_SUB; s++) {
      const t = s / RIVER_SUB, off = len * (c1 * Math.sin(Math.PI * t) + c2 * Math.sin(2 * Math.PI * t) + c3 * Math.sin(3 * Math.PI * t));
      let x = ax + dx * t + sx * off, y = ay + dy * t + sy * off, z = az + dz * t + sz * off;
      const l = Math.hypot(x, y, z); x /= l; y /= l; z /= l;
      L[s * 3] = x; L[s * 3 + 1] = y; L[s * 3 + 2] = z;
    }
    line[k] = ocean[d] ? mouth(inp, L, dx / len, dy / len, dz / len) : L;
  }
  const out: Drainage = { seed: inp.seed, ocean, alt, level, down, acc, lake, line, width, lakeR, pts, ms: 0 };
  out.ms = typeof performance !== 'undefined' ? performance.now() - t0 : 0;
  if (drains.size > 2) drains.clear();
  drains.set(inp.seed, out);
  return out;
}
/**
 * A river reaching an ocean cell runs on out to sea until the coarse elevation is low enough that no
 * tile-scale detail can lift it above the sea (MOUTH_DEEP), so it never stops short on a spit of land.
 */
export const MOUTH_DEEP = 0.085;
function mouth(inp: ClimateInput, L: Float32Array, dx: number, dy: number, dz: number) {
  const m = L.length / 3 - 1;
  let x = L[m * 3], y = L[m * 3 + 1], z = L[m * 3 + 2];
  const step = 0.25 * (N / HG) / RADIUS, extra: number[] = [];
  for (let s = 0; s < 16 && inp.elev([x, y, z]) >= inp.sea - MOUTH_DEEP; s++) {
    x += dx * step; y += dy * step; z += dz * step;
    const l = Math.hypot(x, y, z); x /= l; y /= l; z /= l;
    extra.push(x, y, z);
  }
  if (!extra.length) return L;
  const out = new Float32Array(L.length + extra.length);
  out.set(L); out.set(extra, L.length);
  return out;
}
/** Points in a river line (RIVER_SUB + 1, more at a mouth). */
export const linePoints = (L: Float32Array) => L.length / 3;
/** Drainage cell under p. */
export const drainCell = (p: V3) => cellOf(HG, p);
/** The drainage cell and its 8 neighbours (the cells whose rivers and lakes can reach p's cell). */
export function drainNear(k: number): number[] {
  const nb = neighbours(HG), out = [k];
  for (let m = 0; m < 8; m++) { const kk = nb[k * 8 + m]; if (!out.includes(kk)) out.push(kk); }
  return out;
}
/** Distance in tiles from p to the nearest river line or lake edge around it (Infinity if none within a cell). */
export function waterDistance(d: Drainage, p: V3): { river: number; w: number; lake: number } {
  const k = drainCell(p);
  let river = Infinity, w = 0, lake = Infinity;
  for (const c of drainNear(k)) {
    if (d.lake[c]) {
      const dd = Math.acos(Math.max(-1, Math.min(1, p[0] * d.pts[c * 3] + p[1] * d.pts[c * 3 + 1] + p[2] * d.pts[c * 3 + 2]))) * RADIUS - d.lakeR[c];
      if (dd < lake) lake = dd;
    }
    const L = d.line[c];
    if (!L) continue;
    for (let s = 0; s < L.length / 3 - 1; s++) {
      const r = segDist(p, L, s) * RADIUS;
      if (r < river) { river = r; w = d.width[c]; }
    }
  }
  return { river, w, lake };
}
/** Chord distance (radians, small angles) from p to sub-segment s of polyline L. */
function segDist(p: V3, L: Float32Array, s: number) {
  const ax = L[s * 3], ay = L[s * 3 + 1], az = L[s * 3 + 2], bx = L[s * 3 + 3], by = L[s * 3 + 4], bz = L[s * 3 + 5];
  const vx = bx - ax, vy = by - ay, vz = bz - az, l2 = vx * vx + vy * vy + vz * vz;
  let t = l2 > 0 ? ((p[0] - ax) * vx + (p[1] - ay) * vy + (p[2] - az) * vz) / l2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return Math.hypot(p[0] - ax - vx * t, p[1] - ay - vy * t, p[2] - az - vz * t);
}

// ---- climate biomes -------------------------------------------------------------------------------------
/** Climate biomes (temperature x moisture), before they are drawn with the game's palettes (gen.ts biomeAt). */
export const CLIM = { Ice: 0, Tundra: 1, Taiga: 2, Forest: 3, Grass: 4, Steppe: 5, Desert: 6, Savanna: 7, Jungle: 8, Swamp: 9 } as const;
export const CLIM_NAMES = ['polar ice', 'tundra', 'taiga', 'temperate forest', 'grassland', 'steppe', 'desert', 'savanna', 'jungle', 'swamp'];
/** Climate biome from sea-level temperature t, moisture m and lift over the sea (elevation units). */
export function climBiome(t: number, m: number, lift: number): number {
  if (t < -6) return CLIM.Ice;
  if (t < 1) return CLIM.Tundra;
  if (t < 7) return m < 0.3 ? CLIM.Tundra : CLIM.Taiga;
  if (t < 19) {
    if (m < 0.18) return CLIM.Desert;
    if (m < 0.34) return CLIM.Steppe;
    if (m > 0.86 && lift < 0.025) return CLIM.Swamp;
    if (m > 0.56) return CLIM.Forest;
    return CLIM.Grass;
  }
  if (m < 0.27) return CLIM.Desert;
  if (m < 0.5) return CLIM.Savanna;
  if (m > 0.88 && lift < 0.02) return CLIM.Swamp;
  return m > 0.62 ? CLIM.Jungle : CLIM.Savanna;
}

// ---- distance to water (the range field's valleys) ---------------------------------------------------
/** Per drainage cell: the river sub-segments (ax ay az bx by bz half-width) and lakes (x y z -1 -1 -1 r) of the cells round it. */
const nearCache = new Map<string, Float32Array>();
/**
 * Distance (tiles) from p to the nearest river bank or lake shore of the drainage, about a cell's
 * reach (Infinity beyond). Cheap: per cell, the nearby water is gathered once.
 */
export function nearWater(d: Drainage, p: V3): number {
  const k = cellOf(HG, p), key = d.seed + ':' + k;
  let L = nearCache.get(key);
  if (!L) {
    const v: number[] = [], nb = neighbours(HG), cells = new Set<number>([k]);
    for (let m = 0; m < 8; m++) { const c = nb[k * 8 + m]; cells.add(c); for (let n2 = 0; n2 < 8; n2++) cells.add(nb[c * 8 + n2]); }
    for (const c of cells) {
      if (d.lake[c] && d.lakeR[c] > 0) v.push(d.pts[c * 3], d.pts[c * 3 + 1], d.pts[c * 3 + 2], -1, -1, -1, d.lakeR[c]);
      const ln = d.line[c];
      if (!ln) continue;
      for (let s = 0; s < ln.length / 3 - 1; s++) v.push(ln[s * 3], ln[s * 3 + 1], ln[s * 3 + 2], ln[s * 3 + 3], ln[s * 3 + 4], ln[s * 3 + 5], d.width[c] / 2);
    }
    L = new Float32Array(v);
    if (nearCache.size > 4096) nearCache.clear();
    nearCache.set(key, L);
  }
  let best = Infinity;
  for (let o = 0; o < L.length; o += 7) {
    if (L[o + 3] === -1 && L[o + 4] === -1) {
      const dd = Math.hypot(p[0] - L[o], p[1] - L[o + 1], p[2] - L[o + 2]) * RADIUS - L[o + 6];
      if (dd < best) best = dd;
      continue;
    }
    const ax = L[o], ay = L[o + 1], az = L[o + 2], vx = L[o + 3] - ax, vy = L[o + 4] - ay, vz = L[o + 5] - az, l2 = vx * vx + vy * vy + vz * vz;
    let t = l2 > 0 ? ((p[0] - ax) * vx + (p[1] - ay) * vy + (p[2] - az) * vz) / l2 : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const dd = Math.hypot(p[0] - ax - vx * t, p[1] - ay - vy * t, p[2] - az - vz * t) * RADIUS - L[o + 6];
    if (dd < best) best = dd;
  }
  return best;
}
