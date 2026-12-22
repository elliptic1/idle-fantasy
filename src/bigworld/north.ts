// Which way is north (Todd, 2026-12-22): home is the planet's North Pole and the Starforge, on the far
// side, its South Pole, so the story runs from the top of the globe to the bottom. The Map's "up", the
// compass words people use and the sun all read north from here.
//
// Right at a pole every way is south (or north) and a few steps swing the compass right round, so close
// to one a fixed "grid" north is used instead, as polar maps do; it turns into the true one on the way out.
import { angle, cross, dot, RADIUS, tangent, turn, walk, type V3 } from './sphere';

const DEG = Math.PI / 180;
/** Grid north within this angle of a pole (~18,000 tiles), true north beyond the second (~36,000). */
export const GRID_IN = 2 * DEG, GRID_OUT = 4 * DEG;

/** Unit tangent at p pointing north, on the planet whose North Pole is `home`. */
export function northAt(p: V3, home: V3): V3 {
  const a = angle(p, home), off = Math.min(a, Math.PI - a);
  const north = off < GRID_IN ? null : tangent(p, home);
  if (north && off >= GRID_OUT) return north;
  const grid = tangent(p, Math.abs(home[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]);
  if (!north) return grid;
  const t = (off - GRID_IN) / (GRID_OUT - GRID_IN);
  return turn(p, grid, bearing(p, north, grid) * t * t * (3 - 2 * t));
}

/** Clockwise angle (radians, -PI..PI) from tangent `north` to tangent `t` at p. */
const bearing = (p: V3, t: V3, north: V3) => Math.atan2(dot(t, cross(north, p)), dot(t, north));

/** Compass bearing (radians, 0 = north, clockwise) of tangent direction `t` at p. */
export const bearingOf = (p: V3, t: V3, home: V3) => bearing(p, t, northAt(p, home));

/** Compass bearing (radians) from one place toward another. */
export const bearingBetween = (from: V3, to: V3, home: V3) =>
  bearingOf(from, tangent(from, [to[0] - from[0], to[1] - from[1], to[2] - from[2]]), home);

/** How far the side view leans toward the Starforge: seen dead level its glow hides behind the globe's edge. */
const LEAN = 15 * DEG;
/** Where to look at the whole globe from the side, over p's own lands: home at the top edge, the Starforge's glow at the bottom. */
export function sideOf(p: V3, home: V3): V3 {
  const n = northAt(p, home), a = angle(p, home);
  const e = tangent(home, a < GRID_OUT ? [-n[0], -n[1], -n[2]] : Math.PI - a < GRID_OUT ? n : p);   // on the equator
  return walk(e, tangent(e, [-home[0], -home[1], -home[2]]), LEAN * RADIUS).p;
}
