// Climbable mountainsides in the chase view (Todd: "Not the best visual representation of climbing up
// the side of a mountain"). Walkable ridge flanks rise up to ~8 tiles per tile; drawn as a smooth
// heightfield they were a painted wall: every steep sample one tall single-colour streak, snow in
// jagged per-tile triangles. Pure helpers shared by the ground renderer (ground3d.ts), sprite
// placement (Ground3D.altAt), the chart's props (stream.ts) and the autopilot (world.ts):
//   - terraces: a steep walkable slope is drawn as ledges, flat lit treads and shadowed rock risers;
//   - snow by altitude: cover thickens toward the peaks instead of following tile edges;
//   - switchback trails: world-anchored zig-zags across the slope that the party walks up.
// Impassable Mountain and Cliff tiles are never terraced: they stay sheer rock faces.
import { Tile } from './gen';

/** Walkable land that terraces on a steep slope (by tile id). */
export const CLIMB = new Uint8Array(14);
for (const t of [Tile.Ground, Tile.Road, Tile.Forest, Tile.Flowers, Tile.Sand, Tile.Snow, Tile.Marsh]) CLIMB[t] = 1;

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

/** Height drawn for a walkable point at smooth height h on a slope of `grade` (wobble from ledgeWobble). */
export const ledgeHeight = (h: number, grade: number, wobble = 0) => {
  const k = terraceK(grade);
  return k > 0 ? h + (terraced(h + wobble) - wobble - h) * k : h;
};

/** Snow cover (0..1) at height h (tiles) for a snow line at `line`; `jit` is ±1 noise. */
export function snowCover(h: number, line: number, jit: number) {
  return smooth((h - line + 2.5 + jit * 1.6) / 7);
}

// ---- switchback trails -------------------------------------------------------------------------
/**
 * Trails are TRAIL_SPACING tiles apart across the slope and zig TRAIL_AMP tiles sideways for every
 * TRAIL_RISE tiles they climb: laid out by height, so a steep face gets tight switchbacks (nearly
 * along the contours) and a gentle one long, lazy ones.
 */
export const TRAIL_SPACING = 16, TRAIL_RISE = 5, TRAIL_AMP = 3;
/** Trail half-width (tiles). */
export const TRAIL_HALF = 0.42;
/** A slope must be at least this steep (tiles per tile) to carry a switchback trail. */
export const TRAIL_GRADE = 0.6;
/** The party never walks more across the slope than this per tile up it (a very steep face). */
export const TRAIL_MAX_TRAVERSE = 3;

const tri = (t: number) => { const f = t - Math.floor(t); return f < 0.5 ? f * 2 : 2 - f * 2; };

/**
 * Signed offset (tiles, across the slope) from the point at world tile coordinates (gx, gy) and
 * smooth height h to the nearest switchback line. `alongY`: the slope climbs mostly along gy.
 */
export function trailOffset(gx: number, gy: number, h: number, alongY: boolean) {
  const s = alongY ? gx : gy;
  let r = (s - TRAIL_AMP * tri(h / TRAIL_RISE)) % TRAIL_SPACING;
  if (r < 0) r += TRAIL_SPACING;
  return r > TRAIL_SPACING / 2 ? r - TRAIL_SPACING : r;
}

/**
 * Unit direction (world tile axes) to walk the switchback through (gx, gy) at height h on a slope of
 * `grade`, pulled back onto the line when off it. `go` is the step along the slope's main axis u
 * (+1 toward +u, -1 away) and `rise` the sign of the slope along +u (+1: height grows toward +u).
 */
export function trailHeading(gx: number, gy: number, h: number, grade: number, alongY: boolean, go: number, rise: number): [number, number] {
  const f = h / TRAIL_RISE - Math.floor(h / TRAIL_RISE);
  // ds/du along the line: ds/dh is ±2·AMP/RISE and dh/du is the grade (signed by `rise`).
  const rate = Math.min(TRAIL_MAX_TRAVERSE, 2 * TRAIL_AMP / TRAIL_RISE * grade);
  const ds = (f < 0.5 ? 1 : -1) * rate * go * rise;
  const off = trailOffset(gx, gy, h, alongY);
  const sv = ds - Math.max(-1.5, Math.min(1.5, off * 0.8));
  const l = Math.hypot(sv, 1);
  return alongY ? [sv / l, go / l] : [go / l, sv / l];
}
