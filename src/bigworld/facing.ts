// The party always turns to face where it walks (Todd: "sometimes the whole party walks sideways and
// backwards to get somewhere instead of turning ... when something is really close").
//
// The overworld heroes are drawn from behind, so "facing" is the chase camera: what the party faces
// is screen-up. The camera used to ease only toward the intended great circle, while the party's
// actual heading (w.f) swung freely toward a nearby foe, chest or wander spot: the heroes then
// slid sideways or backwards across the screen with the walk cycle playing. Now:
//  - the camera's target stays within FACE_LEAD of the way the party actually walks (it still
//    prefers the intended heading inside that cone, so the horizon stays steady on gentle curves);
//  - the camera swings faster the further it is off (a quick turn, not a slow pan);
//  - the party only steps forward while it roughly faces its way: past WALK_FULL it slows, and past
//    WALK_STOP it stops and turns in place (no walk cycle) until the camera has come round.
// Pure functions on angles (radians, + = to the right of screen-up), so they are easy to test.

const DEG = Math.PI / 180;

/** How far the camera may sit off the party's walking direction (it prefers the intended heading inside). */
export const FACE_LEAD = 12 * DEG;
/** Full walking pace while the walking direction is within this of screen-up. */
export const WALK_FULL = 30 * DEG;
/** Past this the party stops and turns in place before it walks on. */
export const WALK_STOP = 50 * DEG;
/** Gentle drift (the old camera law): eases at 2.2/s, at most 50°/s. */
const EASE = 2.2, SLOW = 50 * DEG;
/** A real turn: 10/s on the error past 12°, up to 270°/s (a full about-face in well under a second). */
const GAIN = 10, FAST = 270 * DEG, KNEE = 12 * DEG;

/** Wrap an angle into [-π, π). */
export function wrap(a: number) {
  a = (a + Math.PI) % (2 * Math.PI);
  if (a < 0) a += 2 * Math.PI;
  return a - Math.PI;
}

/**
 * The camera's target, as an angle from screen-up: the intended heading `intended`, but never more
 * than FACE_LEAD from the walking direction `walking` (both relative to screen-up).
 */
export function camAim(walking: number, intended: number) {
  const off = wrap(intended - walking);
  return wrap(walking + Math.max(-FACE_LEAD, Math.min(FACE_LEAD, off)));
}

/** Camera turn rate (rad/s) for an error `err` (rad): slow drift when close, a quick turn when far. */
export function camRate(err: number) {
  const e = Math.abs(err);
  return Math.max(Math.min(SLOW, e * EASE), Math.min(FAST, (e - KNEE) * GAIN));
}

/** The camera's turn this frame toward `err` (rad, signed): never overshoots. */
export function camStep(err: number, dt: number) {
  return Math.sign(err) * Math.min(Math.abs(err), camRate(err) * dt);
}

/** Walking pace factor (0..1) when the walking direction is `rel` (rad) from screen-up. */
export function walkGate(rel: number) {
  const a = Math.abs(wrap(rel));
  if (a <= WALK_FULL) return 1;
  if (a >= WALK_STOP - 1e-9) return 0;
  return 1 - (a - WALK_FULL) / (WALK_STOP - WALK_FULL);
}

/**
 * Which way a hero shows on screen (walk-facing.ts Facing) when the party's body faces `rel` (rad, + =
 * right) from the camera's screen-up (Todd 2026-12-12: with the loose camera "we would get to see the
 * other sprites that show them sideways and facing us"): within 45° the back ('up'), past 135° the front
 * ('down'), in between the side it turns to. HYST keeps the last one a little past a boundary, so a
 * heading that hovers at 45° does not flicker between the back and the side.
 */
export const FACE_HYST = 10 * DEG;
export function spriteFacing(rel: number, last: 'up' | 'down' | 'left' | 'right' = 'up'): 'up' | 'down' | 'left' | 'right' {
  const a = wrap(rel), m = Math.abs(a);
  const pick = (h: number): 'up' | 'down' | 'left' | 'right' => m <= 45 * DEG + h ? 'up' : m >= 135 * DEG - h ? 'down' : a > 0 ? 'right' : 'left';
  const plain = pick(0);
  if (plain === last) return last;
  // Hold the last facing while within FACE_HYST of the boundary it would cross.
  if (last === 'up' && m <= 45 * DEG + FACE_HYST) return 'up';
  if (last === 'down' && m >= 135 * DEG - FACE_HYST) return 'down';
  if ((last === 'left' || last === 'right') && m > 45 * DEG - FACE_HYST && m < 135 * DEG + FACE_HYST && (last === 'right') === (a > 0)) return last;
  return plain;
}
