// Steering holds (Todd 2026-12-12, from his son: "I steered them that way, they went a few seconds,
// then saw a treasure chest or something and turned around"). Steering used to last only while the
// finger was down (and 6 s after): the autopilot then went straight back to chests, wandering, folk to
// talk to and the long route. Now a steer (a drag that really turns the party, or a tap on the far
// ground or a landmark) is a command: the party holds that heading for STEER_HOLD seconds of game time
// (the World's clock, paused while it fights, opens a chest or rests at a fire), ignoring side trips.
// A fight that catches the party still happens; afterwards the walk goes on the same way. Obstacles
// (water, lava, cliffs) are walked round toward the heading by the usual planners (path.ts, route.ts).
// A new steer replaces the old one; tapping the party or the indicator lets the autopilot take over.
import { compassOf } from './level-gap';
import { cross, norm, type V3 } from './sphere';

/** How long (s of game time) a steer holds the heading. */
export const STEER_HOLD = 180;
/** A drag must turn the heading this much (rad) to count as a steer: the jitter of a tap does not. */
export const STEER_MIN_TURN = 0.08;
/** A hold toward a place (a tapped landmark) ends this close to it (tiles). */
export const HOLD_ARRIVE = 4;

export interface SteerHold {
  /** The great circle the party keeps to (as World.pole). */
  pole: V3;
  /** Seconds of the hold left, and how long it was set for. */
  left: number;
  total: number;
  /** A tapped place: the hold ends on arrival there. */
  to?: V3;
  name?: string;
}

export function newHold(pole: V3, to?: V3, name?: string): SteerHold {
  return { pole: [...pole] as V3, left: STEER_HOLD, total: STEER_HOLD, ...(to ? { to } : {}), ...(name ? { name } : {}) };
}

/** Count a hold down by dt unless the party is held up (a fight, a chest reveal, a campfire). Returns false once it has run out. */
export function tickHold(h: SteerHold, dt: number, paused: boolean): boolean {
  if (!paused) h.left = Math.max(0, h.left - dt);
  return h.left > 1e-6;
}

/** "2:41" (minutes:seconds, rounded up so a hold never shows 0:00 while it is on). */
export function holdClock(secs: number) {
  const s = Math.max(0, Math.ceil(secs));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export interface HoldView {
  /** Eight-way compass word for the held heading at the party ("north-east"). */
  dir: string;
  /** "Heading north-east" or "Heading for Thornwatch". */
  label: string;
  /** Seconds left, the share of the hold left (1 -> 0), and the clock text. */
  left: number;
  frac: number;
  time: string;
}

/** What the indicator shows for hold h with the party at p. */
export function holdView(h: SteerHold, p: V3, home: V3): HoldView {
  const dir = compassOf(p, norm(cross(h.pole, p)), home);
  return { dir, label: h.name ? `Heading for ${h.name}` : `Heading ${dir}`, left: h.left, frac: h.total > 0 ? Math.max(0, Math.min(1, h.left / h.total)) : 0, time: holdClock(h.left) };
}
