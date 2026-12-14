// Wildflowers (Todd 2026-12-13: "make the overworld feel more alive while the party walks"). Small
// clumps of flowers in patches on grassy ground: varied colours and a few shapes, clustered by a
// world-anchored noise (meadows, not even speckle), the same for a seed on every visit.
//
// Pure layout here (no DOM): one pass over a chart (stream.ts) when it is rebuilt, into flat typed
// arrays bucketed by chart cell, so the renderer (ambient/layer.ts) only looks at the cells near the
// party each frame and allocates nothing. Never on water, lava, rock, cliffs, snow, sand, roads, under
// a tree or rock, on a steep slope, or where the caller's `avoid` mask says so (towns, farms).
import { ihash } from '../noise';
import { BIOME, BLOCKED, Tile, WATER } from '../gen';

/** Flower shapes (sprites in ambient/art.ts). */
export const SHAPES = ['daisy', 'tulip', 'spike', 'cluster'] as const;
/** Petal colours: white, yellow, red, pink, violet, blue, orange. */
export const COLORS = ['#f4f1e6', '#f5d64a', '#d8453c', '#ef8fb4', '#9a6ad8', '#5d8be0', '#f0913a'] as const;
export const SPRITES = SHAPES.length * COLORS.length;
/** At most this many clumps per chart (a 160 x 160 chart rarely has half of it). */
export const MAX_FLOWERS = 6000;

/** How flowery each palette's grass is (gen.ts BIOME order); 0: none (desert, lava fields). */
export const FLOWER_DENSITY = [1, 0.55, 0, 0.35, 0.18, 0, 0.7, 0.85, 0.2, 0.5, 0.9, 0.08, 0.12, 0.6, 0.25];   // climates: jungle, red rock, canyons, peaks, cold coast

/** Grassy tiles flowers grow on. */
export const FLOWER_TILE = (t: number) => t === Tile.Ground || t === Tile.Flowers;

export interface FlowerInput {
  seed: number;
  /** Cells across (square chart). */
  n: number;
  tiles: ArrayLike<number>; palA: ArrayLike<number>; tid: ArrayLike<number>;
  /** World tile coordinates per cell (world-anchored noise). */
  cI: ArrayLike<number>; cJ: ArrayLike<number>;
  /** Altitude x4 per cell. */
  alt: ArrayLike<number>;
  /** Drawn trail 0..255 per cell. */
  path: ArrayLike<number>;
  /** Trees, rocks and reeds per cell (flora.ts Prop; 0 none). */
  props: ArrayLike<number>;
  /** Cells to keep clear (towns, farms): nonzero. */
  avoid?: ArrayLike<number>;
}

export interface FlowerLayout {
  count: number;
  /** Chart position (cells) of each clump's feet. */
  x: Float32Array; y: Float32Array;
  /** Sprite index: shape * COLORS.length + colour. */
  spr: Uint8Array;
  /** Sway phase 0..255. */
  ph: Uint8Array;
  /** Clumps of cell k are start[k] .. start[k + 1] - 1. */
  start: Int32Array;
}

export function emptyLayout(n: number): FlowerLayout {
  return { count: 0, x: new Float32Array(MAX_FLOWERS), y: new Float32Array(MAX_FLOWERS), spr: new Uint8Array(MAX_FLOWERS), ph: new Uint8Array(MAX_FLOWERS), start: new Int32Array(n * n + 1) };
}

const unit = (h: number) => (h >>> 0) / 4294967296;
const smooth = (t: number) => t * t * (3 - 2 * t);
/** Value noise 0..1 at world tile coordinates (x, y) / scale. */
function vnoise(seed: number, x: number, y: number) {
  const xi = Math.floor(x), yi = Math.floor(y), u = smooth(x - xi), v = smooth(y - yi);
  const a = unit(ihash(seed, xi, yi)), b = unit(ihash(seed, xi + 1, yi)), c = unit(ihash(seed, xi, yi + 1)), d = unit(ihash(seed, xi + 1, yi + 1));
  return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
}

/** Meadow strength 0..1 at a world tile: two octaves, so patches have ragged edges and small satellites. */
export function meadow(seed: number, i: number, j: number) {
  return vnoise(seed ^ 0x3f1a, i / 7, j / 7) * 0.72 + vnoise(seed ^ 0x6b2d, i / 2.6, j / 2.6) * 0.28;
}

/** Flower clumps on cell k (0..3): from the meadow strength, the palette and the tile. */
export function clumpsAt(inp: FlowerInput, k: number) {
  const t = inp.tiles[k];
  if (!FLOWER_TILE(t)) return 0;
  const w = FLOWER_DENSITY[inp.palA[k]] ?? 0;
  if (w <= 0) return 0;
  const m = meadow(inp.seed, inp.cI[k], inp.cJ[k]);
  let dens = Math.max(0, Math.min(1, (m - 0.56) / 0.22)) * w;
  if (t === Tile.Flowers) dens = Math.max(dens, 0.55 * Math.max(w, 0.4));
  if (dens <= 0.02) return 0;
  const h = inp.tid[k] >>> 0;
  return (unit(ihash(h, 1, 2)) < dens ? 1 : 0) + (unit(ihash(h, 3, 4)) < dens - 0.4 ? 1 : 0) + (unit(ihash(h, 5, 6)) < dens - 0.7 ? 1 : 0);
}

/** May anything grow on cell k (x, y)? Grass, flat, off the path and the banks, nothing standing there. */
export function canGrow(inp: FlowerInput, x: number, y: number) {
  const n = inp.n, k = y * n + x;
  if (x < 1 || y < 1 || x >= n - 1 || y >= n - 1) return false;
  if (!FLOWER_TILE(inp.tiles[k]) || inp.props[k] || inp.path[k] || (inp.avoid && inp.avoid[k])) return false;
  for (const o of [-1, 1, -n, n]) {
    const t = inp.tiles[k + o];
    if (BLOCKED[t] || WATER[t] || t === Tile.River || t === Tile.Lava || t === Tile.Road || t === Tile.Bridge || t === Tile.Ford) return false;
    if (inp.path[k + o] > 160) return false;
    if (Math.abs(inp.alt[k + o] - inp.alt[k]) > 3) return false;   // steeper than ~3/4 tile per tile
  }
  return true;
}

/**
 * Lay the clumps out over a chart. Each cell's clumps depend only on its own world tile (and its
 * neighbours), so two charts over the same ground agree on every flower they share.
 */
export function layoutFlowers(inp: FlowerInput, out: FlowerLayout = emptyLayout(inp.n)): FlowerLayout {
  const n = inp.n, NC = COLORS.length;
  let c = 0;
  for (let k = 0; k < n * n; k++) {
    out.start[k] = c;
    if (c >= MAX_FLOWERS) continue;
    const cnt = clumpsAt(inp, k);
    if (!cnt) continue;
    const x = k % n, y = (k - x) / n;
    if (!canGrow(inp, x, y)) continue;
    // A patch keeps one main colour and shape (a drift of poppies, a bank of bluebells), with strays.
    const pi = Math.floor(inp.cI[k] / 9), pj = Math.floor(inp.cJ[k] / 9);
    const ph = ihash(inp.seed ^ 0x51f0, pi, pj), main = ph % NC, mainShape = (ph >>> 8) % SHAPES.length;
    const h = inp.tid[k] >>> 0;
    for (let q = 0; q < cnt && c < MAX_FLOWERS; q++) {
      const r = ihash(h, 11 + q, 7);
      const col = unit(ihash(r, 1, 1)) < 0.72 ? main : ihash(r, 2, 2) % NC;
      const shp = unit(ihash(r, 3, 3)) < 0.65 ? mainShape : ihash(r, 4, 4) % SHAPES.length;
      out.x[c] = x + 0.12 + unit(ihash(r, 5, 5)) * 0.76;
      out.y[c] = y + 0.12 + unit(ihash(r, 6, 6)) * 0.76;
      out.spr[c] = shp * NC + col;
      out.ph[c] = r & 255;
      c++;
    }
  }
  out.start[n * n] = c;
  out.count = c;
  return out;
}

/** Palettes with flowers (for tests and the docs): every palette with a nonzero density. */
export const FLOWERY_PALETTES = FLOWER_DENSITY.map((d, p) => d > 0 ? p : -1).filter(p => p >= 0);
export const NO_FLOWERS = [BIOME.Desert, BIOME.Lava];
