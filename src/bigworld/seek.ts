// Walking up to a target close by: a chest, a foe worth fighting (Todd: "when the party leader heads
// for a treasure chest right next to them, they can't turn tightly enough. They orbit the chest in a
// circle ... miss it and keep circling").
//
// At full pace the party turns at TURN_RATE while it walks at SPEED: its tightest circle has a radius
// of SPEED / TURN_RATE (~0.94 tiles), barely inside the 1-tile pickup reach. A chest just beside or
// behind the party sat inside that circle, and any slower turn (a frame hitch, the camera's walk gate,
// heavy going that slows the turn less than the walk) meant circling it for good. So, near a target:
//  - turn sharper (up to TURN_BOOST x the usual rate, easing in over ARRIVE tiles);
//  - walk only as fast as still lets the party turn onto it: the circle it turns in must fit well
//    inside the distance (radius <= FIT x d / 2 sin bearing), and slow a little more on the approach
//    (arrive); a target close behind is faced by turning on the spot;
//  - pick it up within PICKUP, or within SNAP when it is roughly ahead (one more stride);
//  - and a watchdog: a target that stays within ARRIVE for STUCK seconds is reached anyway.
// Pure functions in tiles and radians, so the law is easy to test (tests/seek.test.ts).

/** Usual turn rate (rad/s) at full steer. */
export const TURN_RATE = 2.4;
/** Walking pace (tiles/s) before terrain and slope. */
export const SPEED = 2.25;
/** Within this (tiles) the party slows and may turn sharper. */
export const ARRIVE = 3.5;
/** Turn rate multiplier right at the target (eases to 1 at ARRIVE). */
export const TURN_BOOST = 2.5;
/** Slowest approach pace (x full) from the arrive slow-down alone. */
export const MIN_PACE = 0.5;
/** Safety margin on the turning circle (it must fit inside FIT x what pure geometry allows). */
export const FIT = 0.6;
/** A target closer than BEHIND_D and more than BEHIND_A (rad) off ahead: turn round on the spot. */
export const BEHIND_D = 2.6;
export const BEHIND_A = 2.0;
/** Reach (tiles): always within PICKUP; within SNAP when the target is within SNAP_CONE of ahead. */
export const PICKUP = 1.0;
export const SNAP = 1.35;
export const SNAP_CONE = 1.2;
/** Seconds within ARRIVE after which a target counts as reached whatever happened (no endless circling). */
export const STUCK = 5;

export interface Seek {
  /** Steer, in units of TURN_RATE (may exceed 1 near the target, up to TURN_BOOST). */
  turn: number;
  /** Walking pace factor 0..1 (0 = turn on the spot). */
  pace: number;
}

/** How to steer toward a target `side` tiles to the right and `fwd` tiles ahead. */
export function seek(side: number, fwd: number): Seek {
  const d = Math.hypot(side, fwd);
  if (d < 1e-6) return { turn: 0, pace: 0 };
  const bearing = Math.atan2(side, fwd);
  const near = Math.max(0, Math.min(1, 1 - d / ARRIVE));
  const boost = 1 + (TURN_BOOST - 1) * near;
  const turn = Math.max(-1, Math.min(1, bearing * 2)) * boost;
  if (near <= 0) return { turn, pace: 1 };
  const a = Math.abs(bearing);
  if (d < BEHIND_D && a > BEHIND_A) return { turn, pace: 0 };
  // Arrive: a little slower the closer it is.
  const arrive = MIN_PACE + (1 - MIN_PACE) * Math.min(1, d / ARRIVE);
  // The turning circle (radius SPEED x pace / (TURN_RATE x boost)) must fit: a target at bearing a
  // and distance d lies on the circle of radius d / (2 sin a) through it, tangent to the heading.
  const fit = FIT * d * TURN_RATE * boost / (2 * SPEED * Math.sin(Math.min(a, Math.PI / 2)) + 1e-9);
  return { turn, pace: Math.max(0, Math.min(1, arrive, fit)) };
}

/** Whether a target `side`/`fwd` tiles away counts as reached. */
export function reached(side: number, fwd: number) {
  const d = Math.hypot(side, fwd);
  return d <= PICKUP || (d <= SNAP && Math.abs(Math.atan2(side, fwd)) <= SNAP_CONE);
}
