// Clustered prop placement (Todd, t299u: "the trees and rocks are just everywhere randomly, instead of
// it looking like there's a clearing and a group of trees and a rocky place"). Replaces the per-tile
// uniform scatter with zones picked by low-frequency noise:
//   groves:   clumps of trees with dense centres and sparse edges (reed beds in a marsh, palm oases
//             on sand); Forest tiles are one big grove;
//   outcrops: boulder fields and rocky outcrops (each biome's rock: tundra ice spires, shardland
//             crystals, desert stone, snow-capped rocks on snow);
//   clearings: everywhere else, open meadow with only the odd straggler.
// Inside a zone, candidates keep a Poisson-disc-like spacing: a candidate stands only if no
// neighbouring candidate within its spacing radius has a higher priority (a deterministic, local
// maximal-independent-set, so the result is the same however the chart is cut). Roads, bridges and
// fords keep a one-tile margin clear. Pure and deterministic from the world seed and tile position
// (face, i, j), so the same spot always grows the same props for every save; Chart.rebuild runs it
// once per recentre (about every 16 tiles), never per frame.
import { Tile, TILE_KINDS } from './gen';
import { ihash, vnoise3 } from './noise';
import { GLOOM_R, pickSpecies, ROCK_TILE, speciesCode, WET_TILE } from './tree-species';

export const Prop = { None: 0, Tree: 1, Rock: 2, Reed: 3, Palm: 4, SnowRock: 5, Peak: 6 } as const;
export type Prop = typeof Prop[keyof typeof Prop];

/**
 * Grove richness per biome palette (plains, forest, desert, swamp, tundra, lava, coast, hills, mountains,
 * veil; climates 2026-12-14: jungle, red rock, canyons, snowy peaks, cold coast).
 */
export const FLORA_DENSITY = [1, 1.25, 0.45, 0.8, 0.9, 0.5, 0.7, 0.55, 0.6, 0.75, 1.2, 0.35, 0.4, 1.1, 0.7];
/** Outcrop richness per biome palette. */
export const ROCK_DENSITY = [0.55, 0.35, 0.85, 0.3, 0.9, 1, 0.5, 1, 1, 0.75, 0.2, 1, 0.9, 0.95, 0.8];
/** Least grove strength anywhere in a palette's land (the jungle is trees nearly wall to wall). */
const FLORA_FLOOR = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.55, 0, 0, 0, 0];

/** Zone noise scales (tiles): groves and outcrops are tens of tiles across. */
const GROVE_SCALE = 21, ROCK_SCALE = 17;
const sstep = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Raw zone noise at a face tile (grove, rock), before shaping. */
function rawZones(seed: number, face: number, i: number, j: number, out: Float64Array, o: number) {
  const z = face * 977.3;
  out[o] = 0.65 * vnoise3(seed ^ 0x6a0e, i / GROVE_SCALE, j / GROVE_SCALE, z) + 0.35 * vnoise3(seed ^ 0x6a1f, i / (GROVE_SCALE * 0.45), j / (GROVE_SCALE * 0.45), z);
  out[o + 1] = 0.65 * vnoise3(seed ^ 0x70c4, i / ROCK_SCALE, j / ROCK_SCALE, z + 31) + 0.35 * vnoise3(seed ^ 0x70d5, i / (ROCK_SCALE * 0.45), j / (ROCK_SCALE * 0.45), z + 31);
}

/** Zone noise is sampled every ZG tiles on a face-aligned lattice and interpolated (deterministic, ~14x cheaper). */
const ZG = 4;
type ZoneCache = Map<number, Float64Array>;
function corner(seed: number, face: number, ci: number, cj: number, cache: ZoneCache) {
  const key = (face * 8192 + ci) * 8192 + cj;
  let v = cache.get(key);
  if (!v) { v = new Float64Array(2); rawZones(seed, face, ci * ZG, cj * ZG, v, 0); cache.set(key, v); }
  return v;
}

/** Grove and outcrop strength (0..1 each) at a face tile: 0 is a clearing. */
export function zonesAt(seed: number, face: number, i: number, j: number, cache: ZoneCache = new Map()) {
  const ci = Math.floor(i / ZG), cj = Math.floor(j / ZG), u = (i - ci * ZG) / ZG, v = (j - cj * ZG) / ZG;
  const a = corner(seed, face, ci, cj, cache), b = corner(seed, face, ci + 1, cj, cache);
  const c = corner(seed, face, ci, cj + 1, cache), d = corner(seed, face, ci + 1, cj + 1, cache);
  const gz = (a[0] * (1 - u) + b[0] * u) * (1 - v) + (c[0] * (1 - u) + d[0] * u) * v;
  const rz = (a[1] * (1 - u) + b[1] * u) * (1 - v) + (c[1] * (1 - u) + d[1] * u) * v;
  return { grove: sstep(0.58, 0.74, gz), rock: sstep(0.64, 0.79, rz) };
}

export interface FloraInput {
  seed: number;
  /** Grid width and height (cells). */
  w: number; h: number;
  tiles: ArrayLike<number>;
  /** Face tile coordinates of each cell. */
  face: ArrayLike<number>; i: ArrayLike<number>; j: ArrayLike<number>;
  /** Biome blend per cell: palettes A and B and the mix toward B (0..255). */
  palA: ArrayLike<number>; palB: ArrayLike<number>; mix: ArrayLike<number>;
  /** Per-cell identity hash (Chart.tid): props on mountains and cliffs keep their old look. */
  tid: ArrayLike<number>;
  /** Places on the grid (chart coordinates), for tree species: dark ones grow twisted woods (tree-species.ts). */
  places?: readonly { x: number; y: number; dark: boolean }[];
  /** The tile's own biome palette (Chart.biome); without it, the nearer of palA / palB. */
  biome?: ArrayLike<number>;
}

const CLEAR = new Uint8Array(TILE_KINDS);
CLEAR[Tile.Road] = CLEAR[Tile.Bridge] = CLEAR[Tile.Ford] = CLEAR[Tile.Wall] = CLEAR[Tile.Quicksand] = 1;

/**
 * Lay out props for a grid. Writes a Prop per cell into `out` and returns it. Mountains carry none
 * and cliffs the odd rock (the rock is part of the terrain there).
 */
export function layoutProps(inp: FloraInput, out = new Uint8Array(inp.w * inp.h), sizes?: Uint8Array, spec?: Uint8Array): Uint8Array {
  const steps = layoutPropsSteps(inp, out, sizes, spec);
  while (!steps.next().done) { /* run to the end */ }
  return out;
}

/**
 * layoutProps in slices: yields every few rows, so a chart can be laid out across several frames
 * (stream.ts builds the next chart in the background). Same result as layoutProps.
 */
export function* layoutPropsSteps(inp: FloraInput, out: Uint8Array, sizes?: Uint8Array, spec?: Uint8Array): Generator<void, void, void> {
  const { w, h, tiles, tid } = inp;
  const n = w * h;
  const kind = new Uint8Array(n), prio = new Uint32Array(n), rad = new Uint8Array(n), str = new Float32Array(n);
  const cache: ZoneCache = new Map();
  out.fill(0);
  for (let y = 0; y < h; y++) {
    if ((y & 7) === 7) yield;
    for (let x = 0; x < w; x++) {
    const k = y * w + x, t = tiles[k];
    if (t === Tile.Sea || t === Tile.River || t === Tile.Lava || CLEAR[t]) continue;
    // Pass 5 (Todd: "all the tiny mountains at the top of the big one look stupid"): no peak sprite
    // per mountain tile any more; the massif is the heightfield's own shape, rock and snowcap.
    if (t === Tile.Mountain) continue;
    if (t === Tile.Cliff) { if (tid[k] % 5 === 0) out[k] = Prop.Rock; continue; }
    if (t === Tile.Shallows) { if (tid[k] % 41 === 0) out[k] = Prop.Rock; continue; }
    // Keep paths clear: no props on or right beside roads, bridges and fords.
    let nearRoad = false;
    for (let dy = -1; dy <= 1 && !nearRoad; dy++) for (let dx = -1; dx <= 1; dx++) {
      const xx = x + dx, yy = y + dy;
      if (xx >= 0 && yy >= 0 && xx < w && yy < h && CLEAR[tiles[yy * w + xx]]) { nearRoad = true; break; }
    }
    if (nearRoad) continue;
    const m = inp.mix[k] / 255, pa = inp.palA[k], pb = inp.palB[k];
    const dens = FLORA_DENSITY[pa] + (FLORA_DENSITY[pb] - FLORA_DENSITY[pa]) * m;
    const rocky = ROCK_DENSITY[pa] + (ROCK_DENSITY[pb] - ROCK_DENSITY[pa]) * m;
    const z = zonesAt(inp.seed, inp.face[k], inp.i[k], inp.j[k], cache);
    let g = z.grove * Math.min(1.2, dens), r = z.rock * rocky;
    const floor = FLORA_FLOOR[pa] + (FLORA_FLOOR[pb] - FLORA_FLOOR[pa]) * m;
    if (floor > 0 && (t === Tile.Ground || t === Tile.Flowers)) g = Math.max(g, floor * (0.7 + 0.3 * z.grove));
    if (t === Tile.Forest) g = Math.max(g, 0.75 + 0.25 * z.grove);   // a forest is one big grove, densest in its heart
    const hh = ihash(inp.seed ^ 0x51ab, inp.i[k] + inp.face[k] * 8192, inp.j[k]);
    const u = (hh & 0xffff) / 65536;
    let want: number = Prop.None, strength = 0;
    if (g >= r && g > 0.02) {
      // Dense centres, sparse edges.
      // A snowfield grows nothing (a grove of snow-capped rocks read as scattered cubes).
      if (t !== Tile.Snow && u < 0.25 + 0.75 * g) { want = t === Tile.Marsh ? Prop.Reed : t === Tile.Sand ? Prop.Palm : Prop.Tree; strength = g; }
    } else if (r > 0.02) {
      // Snow: only the odd boulder where an outcrop zone is strongest.
      if (u < (t === Tile.Snow ? 0.15 * r : 0.2 + 0.7 * r)) { want = t === Tile.Snow ? Prop.SnowRock : Prop.Rock; strength = r; }
    }
    if (want === Prop.None) {
      // Clearings: mostly empty, the odd straggler between zones.
      if (u > 0.9985) want = t === Tile.Marsh ? Prop.Reed : t === Tile.Sand ? Prop.Palm : t === Tile.Snow ? Prop.SnowRock : Prop.Tree;
      else if (u < 0.001) want = t === Tile.Snow ? Prop.SnowRock : Prop.Rock;
      strength = 0;
    }
    if (want === Prop.None) continue;
    kind[k] = want;
    prio[k] = hh >>> 1 | 1;
    str[k] = Math.min(1, strength);
    // Spacing: tight in a grove's heart or a boulder field, looser at the edges and between stragglers.
    rad[k] = strength > 0.35 ? 1 : 2;
    }
  }
  // Poisson-disc-like thinning: keep a candidate only if it outranks every candidate within its radius.
  for (let y = 0; y < h; y++) {
    if ((y & 15) === 15) yield;
    for (let x = 0; x < w; x++) {
    const k = y * w + x;
    if (!kind[k]) continue;
    const R = rad[k], p = prio[k];
    let keep = true;
    for (let dy = -R; dy <= R && keep; dy++) for (let dx = -R; dx <= R; dx++) {
      if (!dx && !dy) continue;
      if (R === 1 && dx && dy) continue;                 // hearts: only the 4 neighbours (trees can touch diagonally)
      if (dx * dx + dy * dy > R * R + 1) continue;
      const xx = x + dx, yy = y + dy;
      if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
      const q = yy * w + xx;
      if (kind[q] && prio[q] > p) { keep = false; break; }
    }
    if (keep) out[k] = kind[k];
    }
  }
  if (sizes) yield* treeSizes(inp, out, prio, str, sizes);
  if (sizes && spec) yield* treeSpecies(inp, out, sizes, spec);
}

/**
 * Tree species per cell (tree-species.ts, 2026-12-13): a pure pick from the tile, its biome and its
 * surroundings, written as a species code (0 for cells without a tree). Only the sprite depends on it.
 */
function* treeSpecies(inp: FloraInput, props: Uint8Array, sizes: Uint8Array, spec: Uint8Array): Generator<void, void, void> {
  const { w, h, tiles } = inp;
  spec.fill(0);
  const places = inp.places ?? [];
  const count = (x: number, y: number, R: number, kind: (t: number) => number) => {
    let n = 0;
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
      if (dx * dx + dy * dy > R * R + 1) continue;
      const xx = x + dx, yy = y + dy;
      if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
      n += kind(tiles[yy * w + xx]);
    }
    return n;
  };
  const wet = (t: number) => WET_TILE[t], rock = (t: number) => ROCK_TILE[t];
  const snow = (t: number) => t === Tile.Snow ? 1 : 0, bloom = (t: number) => t === Tile.Flowers ? 1 : 0;
  for (let y = 0; y < h; y++) {
    if ((y & 15) === 15) yield;
    for (let x = 0; x < w; x++) {
      const k = y * w + x, pr = props[k];
      if (pr !== Prop.Tree && pr !== Prop.Palm) continue;
      let place = Infinity, dark = Infinity;
      for (const q of places) {
        const d = Math.hypot(q.x - (x + 0.5), q.y - (y + 0.5));
        if (q.dark) { if (d < dark) dark = d; } else if (d < place) place = d;
      }
      const pal = inp.biome ? inp.biome[k] : inp.mix[k] > 127 ? inp.palB[k] : inp.palA[k];
      spec[k] = speciesCode(pickSpecies({
        seed: inp.seed, face: inp.face[k], i: inp.i[k], j: inp.j[k], pal, tile: tiles[k],
        prop: pr === Prop.Palm ? 'palm' : 'tree', size: sizes[k],
        water: count(x, y, 2, wet), rock: count(x, y, 3, rock), snow: count(x, y, 2, snow), flowers: count(x, y, 1, bloom),
        gloom: Math.max(0, Math.min(1, (GLOOM_R - dark) / 8)), place,
      }));
    }
  }
}

/**
 * Size classes for trees and palms (trees.ts TreeSize: shrub, young, mature, old growth), t383u.
 * A grove's heart grows old giants, its edges and the clearings' stragglers stay young or small.
 * Big trees keep their distance: a mature tree yields to a bigger (or equal, higher-ranked) one beside
 * it, an old giant to another giant within two cells, so a canopy has a few towering crowns with smaller trees
 * between. Deterministic per tile like the layout (desired classes depend only on the tile).
 */
function* treeSizes(inp: FloraInput, props: Uint8Array, prio: Uint32Array, str: Float32Array, sizes: Uint8Array): Generator<void, void, void> {
  const { w, h } = inp, n = w * h;
  const want = new Uint8Array(n);
  sizes.fill(0);
  for (let k = 0; k < n; k++) {
    const pr = props[k];
    if (pr !== Prop.Tree && pr !== Prop.Palm) continue;
    const g = str[k], u = (ihash(inp.seed ^ 0x7ee5, inp.i[k] + inp.face[k] * 8192, inp.j[k]) & 0xffff) / 65536;
    const pOld = 0.03 + 0.4 * g * g, pMature = pOld + 0.22 + 0.3 * g, pYoung = pMature + 0.32;
    want[k] = u < pOld ? 3 : u < pMature ? 2 : u < pYoung ? 1 : 0;
  }
  /** Does a tree wanting at least class `min`, and outranking one that wants `mine`, stand within radius R of (x, y)? */
  const outranked = (x: number, y: number, R: number, min: number, mine: number, p: number) => {
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
      if ((!dx && !dy) || dx * dx + dy * dy > R * R + 1) continue;
      const xx = x + dx, yy = y + dy;
      if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
      const q = yy * w + xx, wq = want[q];
      // Outranked by a bigger tree, or an equal one with the higher priority.
      if (wq >= min && (wq > mine || (wq === mine && prio[q] > p))) return true;
    }
    return false;
  };
  for (let y = 0; y < h; y++) {
    if ((y & 15) === 15) yield;
    for (let x = 0; x < w; x++) {
    const k = y * w + x;
    let c = want[k];
    if (c === 3 && outranked(x, y, 2, 3, 3, prio[k])) c = 2;
    if (c === 2 && outranked(x, y, 1, 2, want[k], prio[k])) c = 1;
    sizes[k] = c;
    }
  }
}

/** Props within radius r (cells) of a cell: how crowded a spot is (encounters prefer clearings). */
export function crowdAt(props: ArrayLike<number>, w: number, h: number, cx: number, cy: number, r = 3) {
  let n = 0;
  const x0 = Math.floor(cx), y0 = Math.floor(cy);
  for (let y = y0 - r; y <= y0 + r; y++) for (let x = x0 - r; x <= x0 + r; x++) {
    if (x < 0 || y < 0 || x >= w || y >= h || (x - x0) ** 2 + (y - y0) ** 2 > r * r) continue;
    const v = props[y * w + x];
    if (v && v !== Prop.Peak) n++;
  }
  return n;
}
