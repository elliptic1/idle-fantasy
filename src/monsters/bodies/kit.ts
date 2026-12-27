// What every body plan file shares: the materials, the Body shape and the frame helpers.
import type { Pix } from '../../pix';

export interface BodyMats {
  /** Main hide, a lighter accent, the dark underside. */
  A: number; B: number; D: number;
  /** The species' accent colour, bright (glows, frills, markings). */
  G: number;
  bone: number; eye: number; metal: number; white: number; red: number; dark: number;
}
export type BodyDraw = (b: Pix, M: BodyMats, f: number, act: number, r: () => number) => void;

export interface Body {
  draw: BodyDraw;
  /** Canvas size in units at size 1 (default 32 x 28). */
  w?: number; h?: number;
  /** Drawn at this fraction of its size's scale (tiny monsters). */
  scale?: number;
  /** Animation speed (frames a second at size 1): fliers and swarms flutter fast. */
  fast?: number;
  /** Dark main hide (D is used for the body): the trait overlay still works. */
  note?: string;
}

export const STEP = [0, 1, 0, 1];
/** Frame value from a 4-frame table, tweened at fractional frames. */
export function wv(t: readonly number[], f: number) {
  const i = Math.floor(f), u = f - i, a = t[((i % 4) + 4) % 4], c = t[(((i + 1) % 4) + 4) % 4];
  return u ? a + (c - a) * u : a;
}
/** Smooth cycle -1..1 over the 4 frames. */
export const cyc = (f: number, k = 0) => Math.sin((f / 4 + k) * Math.PI * 2);
/** How far an attacking body leans: back on the wind-up (2), forward (left) on the strike (3). */
export const lunge = (act: number, back = 2, fwd = 4) => act === 2 ? back : act === 3 ? -fwd : 0;
/** Four trotting legs under a profile body: the far pair in the dark hide, drawn before it (`far`), the near pair after. */
export function legs(b: Pix, M: BodyMats, far: boolean, hind: number, fore: number, hip: number, r: number, f: number, act: number, foot = M.D) {
  const st = act === 1 ? cyc(f) : 0, s = far ? -1 : 1, m = far ? M.D : M.A;
  for (const [x, ph] of [[hind + (far ? -2 : 0), s], [fore + (far ? 2 : 0), -s]]) {
    const fx = x + st * ph * 2.2, lift = Math.max(0, st * ph) * 0.8;
    b.limb(x, hip, x + 0.7, hip / 2, r, m);
    b.limb(x + 0.7, hip / 2, fx, -0.8 - lift, r * 0.75, m);
    b.ell(fx - 0.6, -0.6 - lift, r + 0.4, 0.7, foot);
  }
}
/** A single eye with a pupil. */
export function eyeAt(b: Pix, M: BodyMats, x: number, y: number) { b.dot(x, y, M.eye, 4, 1); b.dot(x - 0.4, y, M.dark, 0, 1); }
