// GB-137: the campfire rest, up close.
//
// Todd: "When they rest at a campfire, I think it should be zoomed in a little bit and they should
// all get around it. Maybe sit down and get close to it. Maybe somebody would be holding out a stick
// with a marshmallow on it. Maybe we'd see a tent or four tents spread around. Kind of zoom in,
// kind of like a battle scene, I guess."
//
// Presentation only: world.ts still decides when the party rests and how fast it heals (recover());
// this file only follows that flag. A live rest on the map eases the camera in (like a fight), the
// heroes walk to a ring of seats round the fire and sit, one toasts a marshmallow, the others warm
// their hands, nod and yawn; when the rest ends (or the player taps) they get up and the camera
// eases back out. Rests that happen offline or in a time skip never show it (resync() aborts).

import type { Facing } from './walk-facing';
import { facingFrom } from './walk-facing';
import { POSE } from './hero-hd';

/** Seconds to ease the camera in / out, and to walk from the formation to the seats. */
export const CAMP_IN = 0.9, CAMP_OUT = 0.8, WALK_IN = 1.1;
/** How much closer the camera comes (the battle stage uses 1.35). */
export const CAMP_CLOSER = 1.3;
/** A marshmallow goes from white to golden to brown over this many seconds over the fire. */
export const TOAST_TIME = 7;

/** A seat round the fire: sprite units from the fire (scaled by the hero scale), facing the fire. */
export interface Seat { x: number; y: number; face: Facing }
/**
 * The ring, heroes 0-3 left to right as they walk: the outer two side-on at the fire's left and
 * right, the middle two behind it facing the camera (and the fire). The camera side stays open,
 * so nobody sits with their back to us.
 */
export const SEATS: readonly Seat[] = [
  { x: -21, y: 3, face: 'right' },
  { x: -10, y: -12, face: 'down' },
  { x: 11, y: -12, face: 'down' },
  { x: 22, y: 3, face: 'left' },
];
/** Tent spots behind the ring (sprite units from the fire); the first `n` are pitched. */
export const TENTS: readonly { x: number; y: number }[] = [
  { x: -38, y: -17 }, { x: 40, y: -16 }, { x: -24, y: -27 }, { x: 26, y: -28 },
];
/** One tent per hero, up to four. */
export const tentCount = (party: number) => Math.max(1, Math.min(4, party));

/** Small integer hash (seeded choices: who holds the marshmallow, the idle motions). */
export function mix(a: number, b: number) {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x632be5ab, 0xc2b2ae35);
  h ^= h >>> 13; h = Math.imul(h, 0x27d4eb2f); h ^= h >>> 16;
  return h >>> 0;
}

export type Motion = 'sit' | 'warm' | 'nod' | 'yawn';
const MOTION_POSE: Record<Motion, number> = { sit: POSE.SIT, warm: POSE.WARM, nod: POSE.NOD, yawn: POSE.STRETCH };
const MOTION_LEN: Record<Motion, number> = { sit: 0, warm: 1.4, nod: 0.6, yawn: 1.0 };

/**
 * What hero i is doing t seconds after sitting down: mostly sitting, now and then warming its
 * hands, nodding off a moment or stretching with a yawn. Seeded per rest, so each rest differs.
 */
export function motionAt(seed: number, i: number, t: number): Motion {
  // a beat every 1.6 s; a beat starts a motion about half the time
  const beat = Math.floor(t / 1.6), into = t - beat * 1.6;
  const h = mix(seed + beat * 7919, i);
  if (h % 100 >= 55) return 'sit';
  const m: Motion = (['warm', 'warm', 'nod', 'yawn'] as const)[(h >>> 8) % 4];
  return into < MOTION_LEN[m] ? m : 'sit';
}
export const motionPose = (m: Motion) => MOTION_POSE[m];

/** Marshmallow colour after `toast` seconds over the fire: white, then golden, then brown. */
export function toastColor(toast: number): string {
  const u = Math.max(0, Math.min(1, toast / TOAST_TIME));
  const stops: [number, number, number][] = [[255, 250, 240], [236, 196, 112], [150, 88, 40]];
  const s = u < 0.5 ? 0 : 1, f = u < 0.5 ? u / 0.5 : (u - 0.5) / 0.5;
  const a = stops[s], b = stops[s + 1];
  const c = a.map((v, k) => Math.round(v + (b[k] - v) * f));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

const ease = (u: number) => { const x = Math.max(0, Math.min(1, u)); return x * x * (3 - 2 * x); };

/** One hero's place and look in the scene this frame. */
export interface CampHero {
  /** 0..1 from its formation spot (0) to its seat (1). */
  at: number;
  face: Facing;
  /** A walk phase while walking, else null (the pose says what it does). */
  walk: number | null;
  pose: number;
  seated: boolean;
  holder: boolean;
}

/**
 * The scene's state. update() follows world.ts's resting flag (and whether a scene may play
 * there: on the open map, no fight, no fall); k is the camera blend (0 = normal walk view).
 */
export class CampScene {
  /** Camera blend 0..1 (smoothstepped). */
  k = 0;
  /** Seconds since this rest's scene began (-1 none). */
  t = -1;
  /** Playing (rest under way); false while easing back out. */
  on = false;
  /** Rests seen so far (the seed for who toasts and how they fidget). */
  rests = 0;
  /** The hero holding the marshmallow this rest. */
  holder = 0;
  seed = 0;
  private kt = 0;
  /** Tapped away: stay out until this rest ends. */
  private skipped = false;

  /** Advance. `resting`: world.ts is resting; `ok`: a scene may show here (open map, no fight). */
  update(dt: number, resting: boolean, ok: boolean, seed: number) {
    if (!resting) this.skipped = false;
    if (!this.on && resting && ok && !this.skipped && this.kt === 0) this.begin(seed);
    if (this.on && (!resting || !ok)) this.on = false;
    if (this.on) this.t += dt;
    this.kt = Math.max(0, Math.min(1, this.kt + (this.on ? dt / CAMP_IN : -dt / CAMP_OUT)));
    this.k = ease(this.kt);
    if (!this.on && this.kt === 0) this.t = -1;
  }
  private begin(seed: number) {
    this.rests++;
    this.seed = mix(seed, this.rests);
    this.holder = this.seed % 4;
    this.on = true;
    this.t = 0;
  }
  /** The player tapped: get up and zoom back out now (the rest itself goes on). */
  skip() {
    if (!this.on) return false;
    this.on = false;
    this.skipped = true;
    return true;
  }
  /** No cutscene (offline catch-up, time skip, a warp): straight back to the normal view. */
  abort() {
    this.on = false; this.kt = 0; this.k = 0; this.t = -1;
    this.skipped = true;
  }
  /** Showing at all (easing in, playing, or easing out). */
  get shown() { return this.k > 0; }

  /**
   * Hero i this frame. `dx, dy`: screen offset from its formation spot to its seat (for the
   * facing while it walks there or back).
   */
  hero(i: number, dx: number, dy: number): CampHero {
    const holder = i === this.holder;
    if (!this.on) {
      // getting up and walking back into formation as the camera eases out
      const at = this.k;
      return { at, face: at > 0.05 ? facingFrom(-dx, -dy, 'up') : 'up', walk: at > 0.05 ? this.k * 3 + i * 0.13 : null, pose: POSE.IDLE, seated: false, holder: false };
    }
    const w = ease((this.t - i * 0.08) / WALK_IN);
    if (w < 1) return { at: w, face: facingFrom(dx, dy, 'down'), walk: this.t * 1.1 + i * 0.13, pose: POSE.IDLE, seated: false, holder: false };
    const sat = this.t - i * 0.08 - WALK_IN;
    const m = motionAt(this.seed, i, sat);
    const pose = holder ? (m === 'nod' ? POSE.NOD : POSE.WARM) : motionPose(m);
    return { at: 1, face: SEATS[i].face, walk: null, pose, seated: true, holder };
  }
  /** Seconds the holder's marshmallow has been over the fire. */
  toast(i: number) { return i === this.holder && this.on ? Math.max(0, this.t - i * 0.08 - WALK_IN) : 0; }
}
