// Climbable mountainsides in the chase view (Todd: "Not the best visual representation of climbing up
// the side of a mountain"). Walkable ridge flanks rise up to ~8 tiles per tile; drawn as a smooth
// heightfield they were a painted wall: every steep sample one tall single-colour streak, snow in
// jagged per-tile triangles. Pure helpers shared by the ground renderer (ground3d.ts), sprite
// placement (Ground3D.altAt), the chart's props (stream.ts) and the autopilot (world.ts):
//   - terraces: a steep walkable slope is drawn as ledges, flat lit treads and shadowed rock risers;
//   - snow by altitude: cover thickens toward the peaks instead of following tile edges;
//   (switchback trails are real ground now: gen.ts trailHeight regrades them into the heightmap.)
// Impassable Mountain and Cliff tiles are never terraced: they stay sheer rock faces.
import { Tile, TILE_KINDS } from './gen';

/** Walkable land that terraces on a steep slope (by tile id). Trails (Road) never do: they are graded. */
export const CLIMB = new Uint8Array(TILE_KINDS);
for (const t of [Tile.Ground, Tile.Forest, Tile.Flowers, Tile.Sand, Tile.Snow, Tile.Marsh]) CLIMB[t] = 1;

/** Ledge height (tiles). */
export const STEP = 2;
/** Grade (rise in tiles per tile) where terraces begin, and where they are fully formed. */
export const G0 = 0.45, G1 = 1.2;
/** Share of each step (by height) that is the flat tread; the rest is the riser. */
export const TREAD = 0.55;
/** A tread still climbs a little (so a long tread is not a dead-flat shelf). */
const TREAD_RISE = 0.12;

const clamp01 = (v: number) => v < 0 ? 0 : v > 1 ? 1 : v;
const smooth = (v: number) => { const t = clamp01(v); return t * t * (3 - 2 * t); };

/** How strongly a slope of `grade` (tiles per tile) terraces, 0..1. */
export const terraceK = (grade: number) => smooth((grade - G0) / (G1 - G0));

/** Where height h falls within its step, 0..1 (below TREAD: the tread; above: the riser). */
export function stepPhase(h: number) {
  const t = h / STEP;
  return t - Math.floor(t);
}

/** The fully terraced height for a smooth height h: monotonic and continuous, equal at step edges. */
export function terraced(h: number) {
  const t = h / STEP, i = Math.floor(t), f = t - i;
  const u = f < TREAD ? f * TREAD_RISE : TREAD * TREAD_RISE + (f - TREAD) / (1 - TREAD) * (1 - TREAD * TREAD_RISE);
  return (i + u) * STEP;
}

/**
 * World-anchored shift (tiles of height) of the ledges at world tile coordinates (gx, gy): ledges
 * wander up and down along the contours instead of ruling the slope into even stripes.
 */
export const ledgeWobble = (gx: number, gy: number) => 0.6 * Math.sin(gx * 0.41 + gy * 0.13) + 0.45 * Math.sin(gy * 0.33 - gx * 0.07);

/** Height drawn for a point at smooth height h where the slope terraces by k (terraceField; wobble from ledgeWobble). */
export const ledgeHeight = (h: number, k: number, wobble = 0) => k > 0 ? h + (terraced(h + wobble) - wobble - h) * k : h;

/**
 * How strongly the ground terraces at each cell corner of an n x n chart (corner (x, y) is the one cells
 * (x-1, y-1) and (x, y) share), 0 wherever any of its four cells is not CLIMB. Read between corners
 * (terraceAt) it is continuous, and 0 all over a trail, cliff or water cell, so the ledges fade out before
 * they meet one. (Todd 2026-12-20, "mountains are glitching and the characters are going up and down":
 * strength taken from the slope at the point itself jumped at every cell line and stopped dead at a
 * trail's edge, so the ground had height steps of up to a tile that the party hopped over.)
 */
export function terraceField(tiles: ArrayLike<number>, alt: ArrayLike<number>, n: number, out: Float32Array) {
  out.fill(0);
  for (let y = 1; y < n; y++) for (let x = 1; x < n; x++) {
    const d = y * n + x, c = d - 1, b = d - n, a = b - 1;
    if (!CLIMB[tiles[a]] || !CLIMB[tiles[b]] || !CLIMB[tiles[c]] || !CLIMB[tiles[d]]) continue;
    out[d] = terraceK(Math.hypot(alt[b] - alt[a] + alt[d] - alt[c], alt[c] - alt[a] + alt[d] - alt[b]) / 8);
  }
  return out;
}

/** The terrace strength (terraceField) at chart point (x, y), at least 0 and less than n - 1 each way. */
export function terraceAt(field: Float32Array, n: number, x: number, y: number) {
  const cx = x | 0, cy = y | 0, u = x - cx, v = y - cy, i = cy * n + cx;
  return (field[i] * (1 - u) + field[i + 1] * u) * (1 - v) + (field[i + n] * (1 - u) + field[i + n + 1] * u) * v;
}

/** Snow cover (0..1) at height h (tiles) for a snow line at `line`; `jit` is ±1 noise. */
export function snowCover(h: number, line: number, jit: number) {
  return smooth((h - line + 2.5 + jit * 1.6) / 7);
}
