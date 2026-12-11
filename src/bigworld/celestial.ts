// The sky dome over the World view (Todd, 2026-12-10: "The moon in the sky doesn't move with the
// sky. Check the other sky things too.").
//
// Everything in the open sky (stars, the moon, the sun, and the rainbow in rainbow.ts) sits at a WORLD
// direction, a compass bearing and an elevation, and is put on screen through the chase camera's own
// projection (view3d.ts Cam: focal length `f`, eye-level row `hy`) from the camera's true compass
// bearing. So the whole sky turns as one with the hills under it, whatever turned the view (a swipe,
// the camera easing onto the route, a steer round a tree, a fight, coming back from the World Map),
// and the sun and moon ride the day-night arc (rainbow.ts sunPosition) rather than a fixed screen spot.
// Pure math, for tests.

import { wrapDeg, type SunPos } from './rainbow';

const DEG = Math.PI / 180;

/** The camera the sky is seen through this frame. */
export interface SkyView {
  /** Compass bearing the camera looks along (degrees, 0 = north, clockwise). */
  az: number;
  /** Focal length (screen px) and the eye-level row (view3d.ts Cam). */
  f: number; hy: number;
  /** Screen column of the view's centre line. */
  cx: number;
}

/**
 * Screen spot of a sky direction (bearing `az`, elevation `elev`, degrees), or null when it is behind
 * the camera or well off the side. A pinhole projection: x = cx + f·tan(rel), y = hy - f·tan(elev)/cos(rel).
 */
export function skyPoint(az: number, elev: number, v: SkyView, maxRel = 70): { x: number; y: number; rel: number } | null {
  const rel = wrapDeg(az - v.az);
  if (Math.abs(rel) > maxRel) return null;
  const c = Math.cos(rel * DEG);
  return { x: v.cx + v.f * Math.tan(rel * DEG), y: v.hy - v.f * Math.tan(elev * DEG) / c, rel };
}

/** A star: bearing and elevation (degrees), brightness 0..1, twinkle phase. */
export interface Star { az: number; elev: number; b: number; ph: number }

/**
 * The star field all round the sky, seeded once. Elevations reach a little below eye level, since the
 * planet's curve drops the skyline under the horizon row, and up past the top of the widest view.
 * About the old screen field's density (~35 stars in the sky of one ~45° view).
 */
export const SKY_STARS: Star[] = (() => {
  let s = 0x9e3779b9;
  const r = () => { s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x6d2b79f5) >>> 0; return s / 4294967296; };
  return Array.from({ length: 840 }, () => ({ az: r() * 360, elev: -18 + r() * 56, b: 0.35 + r() * 0.65, ph: r() * 6.28 }));
})();

/**
 * Where the moon stands: a full-moon-like arc opposite the sun, so it rises in the east as the sun sets
 * in the west, crosses the south around midnight and sets at dawn. sunPosition's night elevation is a
 * gentle stand-in (down to -18°), which puts the moon's highest point just inside the chase view's sky.
 */
export function moonPosition(sun: SunPos): SunPos {
  return { az: (sun.az + 180) % 360, elev: -sun.elev };
}

/** Unwrapped change of bearing from `prev` to `az` (degrees, the short way round). */
export const bearingStep = (prev: number, az: number) => wrapDeg(az - prev);
