// Where the rainbow stands (t-rainbow-sky). A rainbow is a ring around the antisolar point, the spot
// in the sky straight opposite the sun: the primary bow ~42° out from it (red outside, violet in),
// a faint secondary ~51° out with its colours reversed. So it is fixed to a WORLD direction (away
// from the sun), never to the camera or the party: turn round and it slides off the side of the
// view, and it can never share a view with the sun (they are 180° apart; the view is ~45° wide).
// The higher the sun, the lower the bow; with the sun above ~42° the whole primary is below the
// horizon, so there is no rainbow at all around midday in summer.
//
// The sun follows sky.ts's day: the same sunrise/sunset times at about 40° N, rising in the east
// (north of east in summer, south of east in winter), due south at 12:30 solar noon, setting in the
// west. Compass bearings come from the planet's +z pole (the map's north). Pure math, for tests.

import { cross, dot, tangent, type V3 } from './sphere';
import { sunTimes } from './sky';

const DEG = Math.PI / 180;
/** Latitude the day cycle is modelled on (sky.ts: a ~9.5 h December day to a ~15 h June one). */
const LAT = 40;
/** Angular radius of the primary and secondary bows (degrees). */
export const PRIMARY = 42, SECONDARY = 51;
/**
 * Screen px per degree the bow is drawn at. The chase view is only ~45° wide and ~19° of sky tall,
 * so a true-scale 42° bow would never fit; the ring is drawn at a bit over half true scale while its
 * centre tracks the real antisolar bearing through the camera's own projection, so the bow stays put
 * over the same hills as the view turns.
 */
export const BOW_K = 2;

export interface SunPos {
  /** Elevation above the horizon (degrees; negative at night). */
  elev: number;
  /** Compass bearing (degrees, 0 = north, clockwise). */
  az: number;
}

/** Solar declination (degrees) for a day of the year (0 = Jan 1). */
export const declination = (doy: number) => -23.44 * Math.cos((2 * Math.PI * (doy + 10)) / 365);

/** The sun's elevation and compass bearing at a local hour on a day of the year. */
export function sunPosition(hour: number, doy: number): SunPos {
  const h = ((hour % 24) + 24) % 24;
  const { rise, set } = sunTimes(doy);
  const dec = declination(doy);
  const noonElev = 90 - LAT + dec;
  // Sunrise bearing: 90° minus the amplitude (north of east in summer, south of east in winter).
  const riseAz = 90 - Math.asin(Math.max(-1, Math.min(1, Math.sin(dec * DEG) / Math.cos(LAT * DEG)))) / DEG;
  const t = (h - rise) / (set - rise);
  if (t >= 0 && t <= 1) return { elev: noonElev * Math.sin(Math.PI * t), az: riseAz + t * (360 - 2 * riseAz) };
  // Night: below the horizon, swinging on round through north.
  const nt = h > set ? (h - set) / (24 - (set - rise)) : (h + 24 - set) / (24 - (set - rise));
  return { elev: -18 * Math.sin(Math.PI * nt), az: (360 - riseAz + nt * 2 * riseAz) % 360 };
}

/** Compass bearing (degrees, 0 = north, clockwise) of a tangent direction `f` at surface point `p`. */
export function compassBearing(p: V3, f: V3) {
  const north = tangent(p, [0, 0, 1]), east = cross(north, p);
  return ((Math.atan2(dot(f, east), dot(f, north)) / DEG) % 360 + 360) % 360;
}

/** Signed difference a - b in degrees, wrapped to (-180, 180]. */
export const wrapDeg = (a: number) => { const d = ((a % 360) + 540) % 360 - 180; return d === -180 ? 180 : d; };

/** How strongly the sun's height allows a bow (1 low sun, fading out as it nears 42° or sets). */
export function bowSunFactor(elev: number) {
  const s = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  return s(-0.5, 2.5, elev) * (1 - s(36, PRIMARY, elev));
}

export interface BowView {
  /** Ring centre on screen (the antisolar point; below the horizon by the sun's elevation). */
  cx: number; cy: number;
  /** Primary and secondary radii (px). */
  r1: number; r2: number;
  /** Bearing of the antisolar point relative to the view's centre line (degrees, + = right). */
  rel: number;
}

/**
 * The bow on screen for a camera looking along compass bearing `viewAz` with focal length `f` px and
 * eye-level row `hy` (view3d.ts Cam), or null when none of it can be in view.
 */
export function bowView(sun: SunPos, viewAz: number, f: number, hy: number, W: number, cxView = W / 2): BowView | null {
  const rel = wrapDeg(sun.az + 180 - viewAz);
  // The camera's own horizontal projection: x = centre + f·tan(bearing). Behind the camera: gone.
  if (Math.abs(rel) >= 80) return null;
  const cx = cxView + f * Math.tan(rel * DEG);
  const r1 = PRIMARY * BOW_K, r2 = SECONDARY * BOW_K;
  if (cx + r2 + 8 < 0 || cx - r2 - 8 > W) return null;
  return { cx, cy: hy + Math.max(0, sun.elev) * BOW_K, r1, r2, rel };
}
