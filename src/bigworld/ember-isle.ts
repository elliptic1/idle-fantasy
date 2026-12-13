// The Starforge's isle and the Molten Sea (Todd, 2026-12-12): "There should be a reason you need the
// airship, and lava could be it. Nothing but the airship can cross lava, so the final island that's
// glowing red at the bottom of the world should be reachable ONLY by airship."
//
// The glow at the far side of the world is the Starforge (places.ts, the land nearest the antipode).
// A ring of lava, the Molten Sea, ISLE_R..MOAT_OUT tiles from it, makes the ground inside an island
// that only the airship reaches:
//   - gen.ts tileAt / generateChunk turn every tile of the ring to Tile.Lava (rock walls, Mountain
//     and Cliff, stay as they are: they block too). Land, sea, rivers, roads and bridges alike: no
//     ford, no bridge, no boat. baseTerrain stays as it was, so places, camps and springs never move.
//   - planners that do not read the live tiles ask crossesMoat: the long-range route's coarse grid
//     (route.ts), the airship's walking costs and landings (airship.ts), the offline walk
//     (offline.ts) and gem travel (gemtravel.ts, it never lands inside from outside).
//   - the airship flies over it, and lands inside on clear ground (airship.ts isleLanding) outside the
//     Starforge's walk-only last stretch (STORY_WALK), so the party still walks the last of the way.
// Nothing outside the ring changes: no place, camp, spring or lair lies in the ring (tests), and
// the only catalog place inside is the Starforge (the last ring's camp may lie inside too: the isle's
// checkpoint, reached with the airship). Pure: no DOM.
import { fbm3 } from './noise';
import { placeById, STARFORGE_ID } from './places';
import { angle, cross, dot, norm, RADIUS, type V3 } from './sphere';

/** Inner shore of the Molten Sea (tiles from the Starforge). */
export const ISLE_R = 3600;
/** Width of the ring of lava (tiles). */
export const MOAT_W = 40;
/** Outer shore of the Molten Sea. */
export const MOAT_OUT = ISLE_R + MOAT_W;
/** Each shore wavers inward by up to this many tiles (the middle of the ring is always lava). */
export const MOAT_WOB = 10;
/** Which side of the ring a point is on: inside the isle within this many tiles of the Starforge (the ring's midline). */
export const ISLE_SIDE = ISLE_R + MOAT_W / 2;
export const ISLE_NAME = 'the Starforge\'s isle';
export const MOAT_NAME = 'the Molten Sea';

const COS_IN = Math.cos((ISLE_R - 1) / RADIUS), COS_OUT = Math.cos((MOAT_OUT + 1) / RADIUS);
const COS_SIDE = Math.cos(ISLE_SIDE / RADIUS);

const centres = new Map<number, V3 | null>();
let computing = false;
/** The isle's middle: the Starforge (null while the place catalog is being built, or none). */
export function isleCentre(seed: number): V3 | null {
  const hit = centres.get(seed);
  if (hit !== undefined) return hit;
  if (computing) return null;
  computing = true;
  try {
    const p = placeById(seed, STARFORGE_ID)?.p ?? null;
    if (centres.size > 8) centres.clear();
    centres.set(seed, p);
    return p;
  } finally { computing = false; }
}

/** Tiles from p to the Starforge (Infinity without one). */
export function isleDistance(seed: number, p: V3) {
  const c = isleCentre(seed);
  return c ? angle(p, c) * RADIUS : Infinity;
}

/** Is p on the isle side of the Molten Sea (inside its midline)? */
export function onForgeIsle(seed: number, p: V3) {
  const c = isleCentre(seed);
  return !!c && dot(p, c) > COS_SIDE;
}

/**
 * Is p in the Molten Sea (lava)? The ring between the wavering shores. Cheap away from it (one dot
 * product), so tileAt and generateChunk can ask for every tile.
 */
export function inMoat(seed: number, p: V3) {
  const c = isleCentre(seed);
  if (!c) return false;
  const d = dot(p, c);
  if (d > COS_IN || d < COS_OUT) return false;
  const r = angle(p, c) * RADIUS;
  if (r < ISLE_R || r > MOAT_OUT) return false;
  const x = p[0] * RADIUS, y = p[1] * RADIUS, z = p[2] * RADIUS;
  const inner = ISLE_R + MOAT_WOB * clamp01(fbm3(seed ^ 0x3a7e, x / 45, y / 45, z / 45, 2) * 1.6 - 0.3);
  const outer = MOAT_OUT - MOAT_WOB * clamp01(fbm3(seed ^ 0x3a7f, x / 45, y / 45, z / 45, 2) * 1.6 - 0.3);
  return r >= inner && r <= outer;
}
const clamp01 = (v: number) => v < 0 ? 0 : v > 1 ? 1 : v;

/** Could any tile within `pad` tiles of p be in the Molten Sea? (A chunk's quick skip.) */
export function nearMoat(seed: number, p: V3, pad: number) {
  const c = isleCentre(seed);
  if (!c) return false;
  const r = angle(p, c) * RADIUS;
  return r > ISLE_R - pad && r < MOAT_OUT + pad;
}

/**
 * Does the straight way from a to b cross the Molten Sea? Yes when a and b are on different sides of
 * it, or both outside and the great-circle arc between them passes over the isle. (Both inside: no,
 * the isle is a disc.)
 */
export function crossesMoat(seed: number, a: V3, b: V3) {
  const c = isleCentre(seed);
  if (!c) return false;
  const ia = dot(a, c) > COS_SIDE, ib = dot(b, c) > COS_SIDE;
  if (ia !== ib) return true;
  if (ia) return false;
  return closestApproach(a, b, c) < ISLE_SIDE / RADIUS;
}

/** Least angle (radians) between point c and the great-circle arc a..b. */
export function closestApproach(a: V3, b: V3, c: V3) {
  const d = angle(a, b);
  if (d < 1e-12) return angle(a, c);
  const n = norm(cross(a, b)), sn = dot(c, n);
  const off: V3 = [c[0] - sn * n[0], c[1] - sn * n[1], c[2] - sn * n[2]];
  if (Math.hypot(off[0], off[1], off[2]) < 1e-12) return Math.PI / 2;
  const on = norm(off);
  const within = angle(a, on) <= d + 1e-12 && angle(on, b) <= d + 1e-12;
  return within ? Math.asin(Math.min(1, Math.abs(sn))) : Math.min(angle(c, a), angle(c, b));
}
