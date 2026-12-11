// GB-136: heroes turn during a fight, instead of showing their backs the whole time.
//
// Todd: "During the battle, they could take two or three times the distance up towards the
// monster to do the attack, and then on the way back, you could see their face because they turn
// around to come back. At the end of the battle, when they're doing their dance, they can turn
// around and turn to the side, like you're looking at your friends and you're celebrating with
// them ... Maybe make that end-of-fight dance dynamically generated each time so it's different
// each time."
//
// Pure helpers (no canvas): which way a hero faces while it runs to the foe and back, and the
// victory dance, a seeded random string of moves per hero per fight. party.ts draws them with the
// four-direction walker (art.ts) and its gear.

import { facingFrom, type Facing } from './walk-facing';
import { POSE } from './hero-hd';

// ---- the attack run ------------------------------------------------------------------------

/** Seconds (at 1x pace) a hero takes to run back to its spot after its blow, face to the camera. */
export const RUN_BACK = 0.42;
/** Seconds it then stands side-on, turning back to the foe, before the back view returns. */
export const TURN_IN = 0.14;
/** Walk-cycle speed while running (walk phase per second; art.ts walkFrame runs 16 frames a phase). */
export const RUN_RATE = 1.7;

/**
 * Screen-space facing of a hero running along a stage offset (dSide, dFwd world units; the stage
 * maps side to +x 30 px and forward to -y 36 px, projection.ts STAGE). Out to the foe the hero
 * faces away or to the side; back to its spot the same line reversed: front or side.
 */
export function runFacing(dSide: number, dFwd: number, back: boolean): Facing {
  const dx = dSide * 30, dy = -dFwd * 36;
  return back ? facingFrom(-dx, -dy, 'down') : facingFrom(dx, dy, 'up');
}

// ---- the victory dance ---------------------------------------------------------------------

/**
 * Dance moves. look: turn to a neighbour and pump a fist; camera: face the camera, weapon up;
 * spin: turn through all four facings; hop: jump on the spot; raise: weapon raised high;
 * five: turn to the nearest friend and high-five; step: a little side-step.
 */
export type DanceMove = 'look' | 'camera' | 'spin' | 'hop' | 'raise' | 'five' | 'step';
export const DANCE_MOVES: readonly DanceMove[] = ['look', 'camera', 'spin', 'hop', 'raise', 'five', 'step'];
export interface DanceStep { move: DanceMove; dur: number; side: -1 | 1 }
/** One drawn moment of a dance: facing, body pose, lift (px up) and sideways shift (px). */
export interface DanceFrame { face: Facing; pose: number; lift: number; dx: number }

/**
 * A dance is at least this long (s): the longest victory beat (a guardian's 1.5 s plus the 0.7 s
 * world.ts holds the cheer on afterwards), so a dance never runs out mid-victory. Moves last
 * 0.3-0.46 s, so a normal win (0.45 + 0.7 s) shows three or four of them.
 */
export const DANCE_MIN = 2.3;
export const MOVE_MIN = 0.3, MOVE_MAX = 0.46;
/** Upper bound on a dance's length (tests). */
export const DANCE_MAX = DANCE_MIN + MOVE_MAX;

/** mulberry32: small, fast, good enough for dance steps. */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The seed for hero i's dance in fight number `fight` (each hero gets its own). */
export function danceSeed(fight: number, hero: number) {
  let h = Math.imul(fight ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(hero + 1, 0xc2b2ae35);
  h ^= h >>> 13; h = Math.imul(h, 0x27d4eb2f); h ^= h >>> 16;
  return h >>> 0;
}

/**
 * Hero i's dance (heroes stand 0-3 left to right on screen): a seeded string of moves, no move
 * twice in a row, at least DANCE_MIN seconds long. The first move always turns the hero round.
 */
export function makeDance(seed: number, hero: number): DanceStep[] {
  const r = rng(seed);
  const steps: DanceStep[] = [];
  let total = 0, last: DanceMove | null = null;
  while (total < DANCE_MIN) {
    const pool = DANCE_MOVES.filter(m => m !== last && !(steps.length === 0 && m === 'spin'));
    const move = pool[Math.floor(r() * pool.length)];
    // a friend's side: the outer heroes have one neighbour, the middle two pick a side
    const friend: -1 | 1 = hero <= 0 ? 1 : hero >= 3 ? -1 : r() < 0.5 ? -1 : 1;
    const side: -1 | 1 = move === 'five' ? (hero === 1 ? 1 : hero === 2 ? -1 : friend) : move === 'look' ? friend : r() < 0.5 ? -1 : 1;
    const dur = Math.round((MOVE_MIN + r() * (MOVE_MAX - MOVE_MIN)) * 100) / 100;
    steps.push({ move, dur, side });
    total += dur;
    last = move;
  }
  return steps;
}

/** Total length of a dance (s). */
export const danceLength = (d: readonly DanceStep[]) => d.reduce((s, x) => s + x.dur, 0);

const SPIN: readonly Facing[] = ['down', 'right', 'up', 'left', 'down'];
const sideFace = (s: number): Facing => s < 0 ? 'left' : 'right';

/** The dance frame at t seconds in; past the end it holds a weapon-up pose facing the camera. */
export function danceAt(d: readonly DanceStep[], t: number): DanceFrame {
  let at = Math.max(0, t);
  for (const st of d) {
    if (at < st.dur) return moveAt(st, at / st.dur, at);
    at -= st.dur;
  }
  return { face: 'down', pose: POSE.VICTORY, lift: 0, dx: 0 };
}

function moveAt(st: DanceStep, u: number, t: number): DanceFrame {
  const pump = Math.floor(t * 7) % 2 ? POSE.CHEER : POSE.VICTORY;
  switch (st.move) {
    case 'look':   // turn to a friend, fist pumping, a little bounce
      return { face: sideFace(st.side), pose: pump, lift: Math.round(Math.abs(Math.sin(u * Math.PI * 2)) * 2), dx: 0 };
    case 'camera':   // turn to the camera, weapon up, grinning
      return { face: 'down', pose: u < 0.5 ? POSE.VICTORY : POSE.CHEER, lift: u > 0.35 && u < 0.65 ? 1 : 0, dx: 0 };
    case 'spin': {   // all the way round, ending face-on
      const k = Math.min(SPIN.length - 1, Math.floor(u * SPIN.length));
      const face = st.side < 0 && (SPIN[k] === 'left' || SPIN[k] === 'right') ? (SPIN[k] === 'left' ? 'right' : 'left') : SPIN[k];
      return { face, pose: POSE.CHEER, lift: Math.round(Math.sin(u * Math.PI) * 2), dx: 0 };
    }
    case 'hop':   // two quick hops facing the camera (or a friend)
      return { face: st.side < 0 ? 'down' : sideFace(st.side), pose: POSE.CHEER, lift: Math.round(Math.abs(Math.sin(u * Math.PI * 2)) * 7), dx: 0 };
    case 'raise':   // weapon high, held
      return { face: u < 0.2 ? sideFace(st.side) : 'down', pose: POSE.VICTORY, lift: u < 0.2 ? 0 : 1, dx: 0 };
    case 'five':   // to the nearest friend, lean in, hand up: slap
      return { face: sideFace(st.side), pose: u < 0.35 ? POSE.IDLE + 1 : POSE.CHEER, lift: u > 0.45 && u < 0.6 ? 2 : 0, dx: Math.round(st.side * 3 * Math.sin(u * Math.PI)) };
    case 'step':   // shuffle sideways and back, walking
      return { face: sideFace(st.side), pose: POSE.WALK + (Math.floor(u * 8) % 8), lift: 0, dx: Math.round(st.side * 3 * Math.sin(u * Math.PI)) };
  }
}
