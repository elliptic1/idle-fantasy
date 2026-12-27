// The sky dome over the World view (Todd, 2026-12-10: "The moon in the sky doesn't move with the
// sky. Check the other sky things too.").
//
// Everything in the open sky (the moon, the sun, the rainbow in rainbow.ts and the stars in starglobe.ts) sits at a WORLD
// direction, a compass bearing and an elevation, and is put on screen through the chase camera's own
// projection (view3d.ts Cam: focal length `f`, eye-level row `hy`) from the camera's true compass
// bearing. So the whole sky turns as one with the hills under it, whatever turned the view (a swipe,
// the camera easing onto the route, a steer round a tree, a fight, coming back from the World Map),
// and the sun and moon ride the day-night arc (rainbow.ts sunPosition) rather than a fixed screen spot.
// Pure math, for tests.

import { smooth } from './sky';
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
  /** The view tilted up (lookaround.ts): the sky goes through this camera instead of `f` and `hy`. */
  tilt?: Tilt;
}

/** A pinhole tilted up by `pitch` (radians): its focal length (px) and the screen row it looks straight at. */
export interface Tilt { f: number; py: number; pitch: number }

/** Screen spot of a direction (`a` ahead along the ground, `r` right, `u` up) through a tilted pinhole, or null behind it or well off the side. */
export function tiltPoint(a: number, r: number, u: number, t: Tilt, cx: number): { x: number; y: number } | null {
  const c = Math.cos(t.pitch), s = Math.sin(t.pitch), z = a * c + u * s;
  if (z < 0.5) return null;
  return { x: cx + t.f * r / z, y: t.py - t.f * (u * c - a * s) / z };
}

/**
 * Screen spot of a sky direction (bearing `az`, elevation `elev`, degrees), or null when it is behind
 * the camera or well off the side. A pinhole projection: x = cx + f·tan(rel), y = hy - f·tan(elev)/cos(rel).
 */
export function skyPoint(az: number, elev: number, v: SkyView, maxRel = 70): { x: number; y: number; rel: number } | null {
  const rel = wrapDeg(az - v.az);
  if (v.tilt) {
    const ce = Math.cos(elev * DEG), p = tiltPoint(ce * Math.cos(rel * DEG), ce * Math.sin(rel * DEG), Math.sin(elev * DEG), v.tilt, v.cx);
    return p && { ...p, rel };
  }
  if (Math.abs(rel) > maxRel) return null;
  const c = Math.cos(rel * DEG);
  return { x: v.cx + v.f * Math.tan(rel * DEG), y: v.hy - v.f * Math.tan(elev * DEG) / c, rel };
}

/**
 * The moon's arc, degrees of elevation: it comes up out of the hills (MOON_LOW: the planet's curve drops
 * the skyline well under eye level) and tops out at MOON_HIGH around midnight.
 * Todd, 2026-12-12: "Put the moon lower in the night sky because it's right at the top of my screen
 * and it's hard to see." At its highest the whole disc (moon.ts MOON_R, bigger since 2026-12-27) sits in
 * the band of open sky between the HUD (resource bar, destination and quest chips, ~160 css px on a
 * 412x915 phone) and the skyline, in every zoom.
 */
export const MOON_LOW = -8, MOON_HIGH = -0.6;

/**
 * Where the moon stands: a full-moon-like arc opposite the sun, so it rises in the east as the sun sets
 * in the west, crosses the south around midnight and sets at dawn. sunPosition's night elevation (0
 * down to -18°) sets how far through the night it is; the moon's own height runs MOON_LOW..MOON_HIGH,
 * kept low so it stays on screen below the HUD (and drops well out of sight in the day).
 */
export function moonPosition(sun: SunPos): SunPos {
  const s = -sun.elev / 18;   // 0 at sunset and sunrise, 1 at the bottom of the sun's night arc
  return { az: (sun.az + 180) % 360, elev: MOON_LOW + (MOON_HIGH - MOON_LOW) * s };
}

/**
 * Where the sun is drawn. The skyline lies well under eye level (MOON_LOW), so a low sun is lowered to
 * meet it: it comes up out of the hills at sunrise, sinks into them at sunset, and in the hours between
 * stands whole in the open sky under the HUD. High up it is where sunPosition puts it. Only the picture
 * moves: light, shadows and the rainbow keep the true height.
 */
export function sunShown({ az, elev: e }: SunPos): SunPos {
  // Quickly under the hills before the stars come out; -9 at sunrise, slowing toward -0.7 (the highest that clears the HUD at every zoom), then up to its true height.
  const low = e < 0 ? -9 + e * 5 : -0.7 - 8.3 * Math.exp(-e / 5), k = smooth(12, 35, e);
  return { az, elev: low + (e - low) * k };
}

/** Unwrapped change of bearing from `prev` to `az` (degrees, the short way round). */
export const bearingStep = (prev: number, az: number) => wrapDeg(az - prev);
