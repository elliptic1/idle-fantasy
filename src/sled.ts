// The KO sled (Todd, 2026-12-11: "the survivors drag the unconscious members behind them, even one
// survivor dragging three"). Heroes knocked out in a fight lie on a small wooden sled pulled by rope
// behind the living (overworld, towns and dungeons alike); a bigger sled for more riders. Layout
// (pure, tested) and drawing; world.ts decides where the sled goes and who hauls it.
import { box, heroBody, heroDress, ink, POSE, resOf } from './art';
import type { Game } from './economy';
import { isPromoted } from './jobs/state';

type Ctx = CanvasRenderingContext2D;

export interface SledPlan {
  /** KO'd heroes riding the sled, front to back (lowest index first). */
  riders: number[];
  /** Living heroes; the rope runs from the rearmost one or two of them. */
  haulers: number[];
}

/** Who rides and who hauls: riders.length is always the number of KO'd heroes. */
export function sledPlan(ko: readonly boolean[]): SledPlan {
  const riders: number[] = [], haulers: number[] = [];
  ko.forEach((k, i) => (k ? riders : haulers).push(i));
  return { riders, haulers };
}

/** Sled length (px, at hero scale 1) for n riders: lengthwise (seen from behind) and sideways (seen side-on). */
export const sledLength = (n: number) => n <= 0 ? 0 : 10 + 15 * n;
export const sledLengthSide = (n: number) => n <= 0 ? 0 : 8 + 20 * n;
/** How far behind the rearmost hauler the sled's front rides (px at hero scale 1). */
export const SLED_GAP = 12;

/**
 * Draw the sled at the current origin: the middle of its front edge, on the ground. `dir` is the
 * screen direction from the haulers back toward the sled (any length): mostly up or down the screen
 * the sled runs lengthwise; mostly sideways it is seen side-on. Sprites are never rotated (pixel art):
 * the riders always lie flat across or along the planks, greyed and dimmed.
 */
export function drawSled(ctx: Ctx, g: Game, riders: readonly number[], clock: number, moving: boolean, dir: { x: number; y: number } = { x: 0, y: 1 }) {
  const n = riders.length;
  if (!n) return;
  const bump = moving ? Math.round(Math.sin(clock * 9) * 0.6) : 0;
  ctx.save();
  ctx.translate(0, bump);
  if (Math.abs(dir.y) >= Math.abs(dir.x)) {
    // Lengthwise: runners along y, cross planks, riders across it one behind the other.
    const s = dir.y < 0 ? -1 : 1, len = sledLength(n), half = 9;
    const y0 = s > 0 ? 0 : -len;
    box(ctx, '#00000030', -half - 2, y0, half * 2 + 4, len + 3);
    for (const x of [-half, half - 2]) {
      box(ctx, ink, x - 1, y0 - 1, 4, len + 2);
      box(ctx, '#8a5a34', x, y0, 2, len);
      box(ctx, '#c08a50', x, y0, 1, len);
    }
    box(ctx, ink, -half, y0, half * 2, len);
    for (let y = y0 + 1; y < y0 + len - 1; y += 4) { box(ctx, '#a8703f', -half + 1, y, half * 2 - 2, 3); box(ctx, '#c89058', -half + 1, y, half * 2 - 2, 1); }
    box(ctx, '#5e3c22', -half + 1, s > 0 ? 0 : -2, half * 2 - 2, 2);   // the front bar the rope ties to
    // Draw back to front so the nearer rider overlaps the farther one.
    const order = riders.map((i, k) => ({ i, y: s * (9 + 15 * k) })).sort((a, b) => a.y - b.y);
    for (const r of order) { ctx.save(); ctx.translate(0, r.y); drawRider(ctx, g, r.i); ctx.restore(); }
  } else {
    // Side-on: a low sled along x, the riders lying end to end.
    const s = dir.x < 0 ? -1 : 1, len = sledLengthSide(n);
    const x0 = s > 0 ? 0 : -len;
    box(ctx, '#00000030', x0 - 1, -1, len + 2, 4);
    box(ctx, ink, x0 - 1, -4, len + 2, 5);
    box(ctx, '#a8703f', x0, -3, len, 2);
    box(ctx, '#c89058', x0, -3, len, 1);
    box(ctx, '#8a5a34', x0, -1, len, 1);
    box(ctx, ink, s > 0 ? x0 - 3 : x0 + len, -6, 3, 4);   // the curled front
    riders.forEach((i, k) => { ctx.save(); ctx.translate(s * (12 + 20 * k), -2); drawRider(ctx, g, i); ctx.restore(); });
  }
  ctx.restore();
}

/** A KO'd hero lying down (the battle KO pose), dimmed and greyed. */
export function drawRider(ctx: Ctx, g: Game, i: number) {
  const h = g.heroes[i];
  if (!h) return;
  ctx.save();
  ctx.globalAlpha *= 0.85;
  try { (ctx as unknown as { filter: string }).filter = 'grayscale(0.55) brightness(0.9)'; } catch { /* old WebView: plain dim */ }
  if (resOf(ctx) >= 2) {
    ctx.scale(0.8, 0.8);
    ctx.translate(-2, 4);
    heroBody(ctx, h.job, POSE.KO, heroDress(g, i), false, isPromoted(g, i));
  } else {
    ctx.rotate(-Math.PI / 2);
    ctx.translate(4, 6);
    heroBody(ctx, h.job, 0, heroDress(g, i));
  }
  ctx.restore();
}

/** The rope from a hauler's hand (x0, y0) to the sled's front bar (x1, y1), sagging a little. */
export function drawRope(ctx: Ctx, x0: number, y0: number, x1: number, y1: number, clock: number) {
  const d = Math.hypot(x1 - x0, y1 - y0), steps = Math.max(2, Math.ceil(d / 1.5));
  const sag = Math.min(4, d * 0.12) * (0.85 + 0.15 * Math.sin(clock * 5));
  for (let k = 0; k <= steps; k++) {
    const t = k / steps;
    const x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t + Math.sin(t * Math.PI) * sag;
    box(ctx, '#6a4a2a', x - 0.5, y - 0.5, 1.2, 1.2);
  }
}

// ---- framing (Todd 2026-12-11: "part of the animation is hidden behind the toolbar at the bottom") ----

/** The part of the canvas nobody covers: rows below `top` (the HUD) and above `bottom` (the tab bar), canvas px. */
export interface Band { top: number; bottom: number; left: number; right: number }
/** Margin (canvas px) the sled keeps from the band's edges. */
export const SLED_MARGIN = 3;
/** The sled never draws smaller than this to fit (it slides in toward the haulers first). */
export const SLED_MIN_SCALE = 0.6;

/**
 * The sled's box at hero scale 1, relative to drawSled's origin (the middle of its front edge), with
 * the rider overhang and the bump: lengthwise when `dir` is mostly up/down the screen, else side-on.
 */
export function sledBox(n: number, dir: { x: number; y: number } = { x: 0, y: 1 }) {
  if (n <= 0) return { x0: 0, y0: 0, x1: 0, y1: 0 };
  if (Math.abs(dir.y) >= Math.abs(dir.x)) {
    const len = sledLength(n) + 4;
    return dir.y < 0 ? { x0: -13, y0: -len - 22, x1: 13, y1: 4 } : { x0: -13, y0: -22, x1: 13, y1: len };
  }
  const len = sledLengthSide(n) + 6;
  return dir.x < 0 ? { x0: -len, y0: -24, x1: 6, y1: 5 } : { x0: -6, y0: -24, x1: len, y1: 5 };
}

/**
 * Fit a sled drawn at screen point (x, y) with scale `k` (canvas px per sled px) into `band`: first
 * slide it back toward its haulers along `dir` by up to `slack` canvas px (the rope gap), then draw it
 * smaller (to SLED_MIN_SCALE), then nudge it sideways/up/down whatever is left. Returns where to draw
 * it and at what scale; unchanged when it already fits.
 */
export function fitSled(x: number, y: number, k: number, n: number, dir: { x: number; y: number }, band: Band, slack = 0) {
  const b = sledBox(n, dir), m = SLED_MARGIN;
  const over = (px: number, py: number, s: number) => ({
    down: py + b.y1 * s - (band.bottom - m), up: (band.top + m) - (py + b.y0 * s),
    right: px + b.x1 * s - (band.right - m), left: (band.left + m) - (px + b.x0 * s),
  });
  const len = Math.hypot(dir.x, dir.y) || 1, ux = dir.x / len, uy = dir.y / len;
  // How far past the band the sled reaches along the way it trails (only that direction is slid/shrunk).
  const along = (o: ReturnType<typeof over>) => Math.max(uy > 0.5 ? o.down : uy < -0.5 ? o.up : 0, ux > 0.5 ? o.right : ux < -0.5 ? o.left : 0, 0);
  let s = k, px = x, py = y;
  const need = along(over(px, py, s));
  if (need > 0) {
    const slide = Math.min(need, Math.max(0, slack));
    px -= ux * slide; py -= uy * slide;
    const rest = along(over(px, py, s));
    if (rest > 0) {
      // the sled's reach along dir at scale s is reach * s: shrink it by what is left
      const reach = Math.max(Math.abs(b.y1), Math.abs(b.y0), Math.abs(b.x1), Math.abs(b.x0));
      s = Math.max(k * SLED_MIN_SCALE, (reach * s - rest) / reach);
    }
  }
  // Whatever is still out (a sideways overhang, or a band too small): nudge it in.
  const o = over(px, py, s);
  if (o.down > 0) py -= o.down; else if (o.up > 0) py += o.up;
  if (o.right > 0) px -= o.right; else if (o.left > 0) px += o.left;
  return { x: px, y: py, k: s };
}

/** Screen box of a sled drawn at (x, y) with scale k (canvas px). */
export function sledScreenBox(x: number, y: number, k: number, n: number, dir: { x: number; y: number }) {
  const b = sledBox(n, dir);
  return { x0: x + b.x0 * k, y0: y + b.y0 * k, x1: x + b.x1 * k, y1: y + b.y1 * k };
}
