// Loose chase camera on the overworld (Todd 2026-12-12: "Maybe the camera can follow the characters a
// little more loosely. It doesn't have to be 100% at their backs because when they're turning around
// really fast ... it's a little disorienting when the camera is swinging around so fast. ... If they were
// to look a bunch of different directions, the camera wouldn't move that much, but then if they started
// to go in one direction, then it would sweep around and follow them from behind.")
//
// The party itself still turns quickly to face where it walks (facing.ts, now the party's *body*); the
// camera follows that body loosely:
//  - it watches a low-passed heading (time constant TAU): glances one way and the other average out,
//    and the filtered vector's length is a confidence (short = mixed directions: hold still);
//  - a dead zone (DEAD): while the filtered heading stays within it the camera only drifts at DRIFT_RATE
//    (keeps the party at its back on a long straight walk without visibly swinging); once it leaves the
//    dead zone the camera sweeps round to it ...
//  - ... with a capped turn rate (MAX_RATE) and acceleration (ACCEL), braking so it eases into place and
//    never overshoots; an about-face takes about three seconds, never a whip;
//  - wrap-around: angles are relative to the camera, in (-180°, 180°]; a target that flips across the back
//    (±180°) mid-sweep keeps the sweep's own direction instead of reversing.
// A player's own drag (steering) is deliberate: the camera follows it sooner (STEER_TAU, STEER_DEAD).
// Pure and frame-rate independent (exact low-pass, rate limits per second), so it is easy to test.

const DEG = Math.PI / 180;

/** The low-pass time constant (s) of the heading the camera watches. */
export const TAU = 1.1;
/** While the player steers (drags), the camera watches a quicker low-pass. */
export const STEER_TAU = 0.45;
/** The camera sweeps round once the watched heading is this far off it ... */
export const DEAD = 50 * DEG;
export const STEER_DEAD = 20 * DEG;
/** ... and only when the watched heading is this sure (filtered vector length 0..1). */
export const CONF = 0.35;
/** Inside the dead zone, with a steady heading (this sure), the camera drifts round slowly. */
export const DRIFT_CONF = 0.9;
/** Turn rates (rad/s): the sweep's top speed, and the slow drift inside the dead zone. */
export const MAX_RATE = 80 * DEG;
export const DRIFT_RATE = 12 * DEG;
/** Angular acceleration and braking (rad/s²). */
export const ACCEL = 160 * DEG;
/** Proportional gain of the final approach (1/s): the last few degrees settle exponentially. */
export const SETTLE_GAIN = 2.2;
/** A sweep ends once the camera is within this of the watched heading and nearly still. */
export const SETTLE = 2 * DEG;

export interface LooseCam {
  /** The low-passed heading the camera watches, relative to the camera (x = right, y = screen-up). */
  sx: number; sy: number;
  /** The camera's turn rate (rad/s, + = turning right). */
  v: number;
  /** True while sweeping round (the watched heading left the dead zone). */
  sweep: boolean;
}

export function looseCam(): LooseCam { return { sx: 0, sy: 1, v: 0, sweep: false }; }

/** Snap: the camera is straight behind the party and still (a warp, a doorway, a new scene). */
export function looseReset(c: LooseCam): LooseCam { c.sx = 0; c.sy = 1; c.v = 0; c.sweep = false; return c; }

/** The watched heading, relative to the camera (rad), and how sure it is (0..1). */
export function looseWatch(c: LooseCam) { return { a: Math.atan2(c.sx, c.sy), conf: Math.hypot(c.sx, c.sy) }; }

/**
 * One frame: `dir` is where the party faces (rad, relative to the camera's screen-up, + = right).
 * Returns the camera's turn this frame (rad, + = right); the state's relative angles are turned with it.
 */
export function looseStep(c: LooseCam, dir: number, dt: number, steer = false): number {
  if (!(dt > 0) || !Number.isFinite(dir)) return 0;
  const tau = steer ? STEER_TAU : TAU, dead = steer ? STEER_DEAD : DEAD;
  const k = 1 - Math.exp(-dt / tau);
  c.sx += (Math.sin(dir) - c.sx) * k;
  c.sy += (Math.cos(dir) - c.sy) * k;
  let { a, conf } = looseWatch(c);
  let err = 0, top = 0;
  if (conf >= CONF) {
    if (!c.sweep && Math.abs(a) > dead) c.sweep = true;
    if (c.sweep) {
      // Across the back mid-sweep: keep turning the way it already turns (no reversal at ±180°).
      if (Math.abs(c.v) > 1e-3 && Math.sign(a) !== Math.sign(c.v) && Math.abs(a) > 120 * DEG) a += 2 * Math.PI * Math.sign(c.v);
      err = a; top = MAX_RATE;
    } else if (conf >= DRIFT_CONF) { err = a; top = DRIFT_RATE; }
  } else c.sweep = false;   // no clear way to follow: ease to a stop where it is
  // The speed it wants: capped, braking in time to stop at the target, settling exponentially at the end.
  const want = Math.sign(err) * Math.min(top, Math.sqrt(2 * ACCEL * 0.9 * Math.abs(err)), SETTLE_GAIN * Math.abs(err));
  const dv = Math.max(-ACCEL * dt, Math.min(ACCEL * dt, want - c.v));
  const v0 = c.v;
  c.v += dv;
  let step = (v0 + c.v) / 2 * dt;   // trapezoid: the same curve at 30, 60 or 120 fps
  if (err !== 0 && Math.sign(step) === Math.sign(err) && Math.abs(step) >= Math.abs(err)) { step = err; c.v = 0; }
  if (c.sweep && Math.abs(err - step) < SETTLE && Math.abs(c.v) < 5 * DEG) c.sweep = false;
  if (!step) return 0;
  // The camera turned right by `step`: everything relative to it turns left by as much.
  const cs = Math.cos(step), sn = Math.sin(step), x = c.sx, y = c.sy;
  c.sx = x * cs - y * sn; c.sy = y * cs + x * sn;
  return step;
}
