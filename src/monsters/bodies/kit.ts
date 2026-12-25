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
