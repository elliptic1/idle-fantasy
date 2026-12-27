// Landmark arrival moment (t400u; Todd 2026-12-26: "a little more ceremony ... so they spend a little more
// time there and the camera can have a look at it"). The first time the party reaches a landmark it gathers
// in front of it and the camera turns to it, backs off until the whole of it is in view, looks slowly round
// it from one side to the other and comes back behind the party. A title card above it shows its name, one
// line of lore and the reward. A tap skips to the way back. In Peaceful View (the player's own camera)
// it stays the short stop it was; there is none aloft. Later visits show a small name label only.
// The visited flag lives in the save (module 'landmarks', economy.moduleState). Pure logic and camera math
// plus the card drawing; world.ts wires it in and never moves the party itself.
import { moduleState, type Game } from '../economy';
import type { LandmarkSpec } from './landmarks';
import { camOf, colAt, CX, rowAt, VW, type Cam } from './view3d';

/** Game seconds the moment lasts (live and in the offline sim). */
export const ARRIVAL_SECS = 12;
/** The short stop without a camera shot (Peaceful View). */
export const PLAIN_SECS = 5;
/** Camera ease-in factor (no shot) and a flat sprite's growth at the peak (a sculpture does not grow). */
export const ARRIVAL_ZOOM = 1.3, ARRIVAL_SCALE = 1.3;
/** Ease in and out of the short stop (s). */
const EASE_IN = 0.8, EASE_OUT = 0.7;
/** The shot (s): turning to the landmark, the way back, and the quicker ways back after a tap and into a fight. */
export const TURN_SECS = 1.7, BACK_SECS = 1.8, SKIP_SECS = 1.2, FIGHT_SECS = 0.6;
/** The look round it: out to one side by LOOK[1], then across to the other from LOOK[2] to LOOK[3]. */
const LOOK = [1.3, 4.3, 4.7, 9.9] as const;
/** How far round the landmark the camera goes to either side (radians). */
export const ORBIT = 35 * Math.PI / 180;
const SEEN_CAP = 4000;

interface LandmarkState { seen: string[] }
const state = (g: Game) => moduleState<LandmarkState>(g, 'landmarks', 1, { seen: [] });

/** Has the arrival moment already played for this landmark? */
export function arrivalSeen(g: Game, id: string) { return state(g).seen.includes(id); }
/** Mark a landmark's arrival as played (persisted with the save). */
export function markArrival(g: Game, id: string) {
  const s = state(g);
  if (s.seen.includes(id)) return;
  s.seen.push(id);
  if (s.seen.length > SEEN_CAP) s.seen.splice(0, s.seen.length - SEEN_CAP);
}

const smooth = (a: number, b: number, v: number) => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// ---- framing ------------------------------------------------------------------------------------

/** Top row a landmark may reach on screen (under the title card, three lines of lore) and the free margin at the sides (px). */
export const FRAME_TOP = 136, FRAME_SIDE = 6;
/** Pixels per tile in front of the landmark: as close as the shot comes, and as far off as it goes. */
const PX_NEAR = 14, PX_FAR = 2.6;
/** Camera pitches to try (degrees), low first: a steeper one looks over hills in front. */
export const PITCHES = [22, 30, 38] as const;
const HORIZON: Record<number, number> = { 22: 152, 30: 132, 38: 108 };

/** What the camera has to fit: each solid's farthest reach from the middle and its top (tiles), and the solid foot. */
export interface LandmarkSize { R: number; top: number; parts: { r: number; h: number }[] }

/** The size of a sculpture (structures.ts Structure). */
export function sizeOf(s: { R: number; top: number; alt0: number; elems: readonly { cx: number; cy: number; bound: number; base: number; h: number; rh: number }[] }): LandmarkSize {
  return { R: s.R, top: s.top, parts: s.elems.map(e => ({ r: Math.hypot(e.cx, e.cy) + e.bound, h: e.base - s.alt0 + e.h + e.rh })) };
}
/** The size of a flat sprite `top` tiles tall. */
export const spriteSize = (top: number): LandmarkSize => ({ R: 1.5, top, parts: [{ r: 1.5, h: top }] });

/** How far in front of the landmark's middle the party gathers and the camera's focus lies (tiles). */
export const ringOf = (z: LandmarkSize) => z.R + 2.4;

/** Its highest row and widest half on screen (px), whichever side the camera looks from. */
export function framed(cam: Cam, z: LandmarkSize) {
  const D = cam.dp + ringOf(z);
  let top = Infinity, half = 0;
  for (const e of z.parts) {
    // Its top stands nearest the camera when it is straight in front of the middle.
    const d = Math.max(1, D - e.r);
    top = Math.min(top, rowAt(cam, d) - cam.f * e.h / d);
    // Things scattered well off it or low round it (a tree, a fence, fallen stones) may run off the sides; the landmark itself may not.
    if (e.r <= z.R || (e.h > z.top * 0.5 && e.r < z.R * 1.7 + 1)) half = Math.max(half, cam.f * e.r / Math.sqrt(Math.max(1, D * D - e.r * e.r)));
  }
  return { top, half };
}

/** The shot's camera: as close as shows the whole landmark under the title card, looking down at `pitch` degrees. */
export function shotCam(z: LandmarkSize, pitch: number = PITCHES[0]): Cam {
  const at = (px: number) => camOf(px, Math.max(0.55, Math.min(1, px / 18 * 1.3)), pitch, HORIZON[pitch] ?? 140, 0.42, 2);
  const fits = (px: number) => { const f = framed(at(px), z); return f.top >= FRAME_TOP && f.half <= VW / 2 - FRAME_SIDE; };
  if (fits(PX_NEAR)) return at(PX_NEAR);
  let lo = PX_FAR, hi = PX_NEAR;
  for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (fits(m)) lo = m; else hi = m; }
  return at(lo);
}

/** Between two cameras (0: `a`, 1: `b`): every parameter eased, scale geometrically. */
export function mixCam(a: Cam, b: Cam, w: number): Cam {
  if (w <= 0) return a;
  if (w >= 1) return b;
  const pa = a.f / a.dp, pb = b.f / b.dp, mix = (x: number, y: number) => x + (y - x) * w;
  const deg = (c: Cam) => Math.atan2(c.h, c.dp) * 180 / Math.PI, flat = (c: Cam) => c.rv / (520 * (c.h / 10.1));
  return camOf(pa * Math.pow(pb / pa, w), mix(a.heroScale, b.heroScale), mix(deg(a), deg(b)), mix(a.hy, b.hy), mix(a.vz, b.vz), mix(flat(a), flat(b)));
}

/** Screen row a hill `rel` tiles above the landmark's ground reaches at camera depth d, and the row that must stay clear of it. */
export const hides = (cam: Cam, z: LandmarkSize, d: number, rel: number) => {
  const D = cam.dp + ringOf(z);
  return rowAt(cam, d, rel) < rowAt(cam, D) - cam.f * z.top * 0.25 / D;
};

// ---- the moment ---------------------------------------------------------------------------------

/** The camera shot of one arrival. */
export interface Shot {
  size: LandmarkSize; cam: Cam;
  /** From the chase view to the landmark, the shorter way (radians, + = right). */
  turn: number;
  /** How far round it to the first side and to the other (radians). */
  first: number; second: number;
  /** How far from the landmark's middle the party stands (tiles). */
  from: number;
}
/** Where the view is: `w` 0 the chase camera .. 1 the shot; round the landmark by `round`, its focus `dist` tiles from the middle, turned by `yaw` from the chase view. */
export interface ShotPose { w: number; round: number; dist: number; yaw: number }

/** From where it was at the start of the way back (value, speed) to rest at 0, `u` 0..1 of the way through `secs`. */
const settle = (x: number, v: number, u: number, secs: number) => x * (1 + 2 * u) * (1 - u) * (1 - u) + v * secs * u * (1 - u) * (1 - u);

export class Arrival {
  t = 0;
  /** The way back: when it began, how long it takes, and what it eases out of. */
  private back: { at: number; secs: number; w: number; dw: number; round: number; dr: number; card: number; gather: number } | null = null;
  /**
   * `reward`: an optional line under the lore ("First discovery · +900 XP"). `shot`: the camera's look
   * round the landmark (none: the short stop).
   */
  constructor(readonly id: string, readonly spec: LandmarkSpec, readonly reward = '', readonly shot: Shot | null = null) {}
  /** Seconds it lasts in all. */
  get secs() { return this.back ? this.back.at + this.back.secs : this.shot ? ARRIVAL_SECS : PLAIN_SECS; }
  step(dt: number) {
    const t = this.t + Math.max(0, dt);
    if (this.shot && !this.back && t >= ARRIVAL_SECS - BACK_SECS) this.leave(BACK_SECS, ARRIVAL_SECS - BACK_SECS);
    this.t = Math.min(this.secs, t);
  }
  /** A tap (or a fight starting): on to the way back, from wherever the camera is. */
  skip(secs = SKIP_SECS) {
    if (this.shot) { if (!this.back) this.leave(secs, this.t); } else this.t = Math.max(this.t, PLAIN_SECS - EASE_OUT);
  }
  private leave(secs: number, at: number) {
    const e = 1e-3, a = Math.max(0, at - e), n = (f: (t: number) => number) => (f(a + e) - f(a)) / e;
    this.back = { at, secs, w: this.wAt(at), dw: n(t => this.wAt(t)), round: this.roundAt(at), dr: n(t => this.roundAt(t)), card: this.cardAt(at), gather: this.gatherAt(at) };
  }
  private wAt(t: number) { return smooth(0, TURN_SECS, t); }
  private roundAt(t: number) {
    const s = this.shot!;
    return s.first * smooth(LOOK[0], LOOK[1], t) + (s.second - s.first) * smooth(LOOK[2], LOOK[3], t);
  }
  private cardAt(t: number) { return smooth(TURN_SECS + 0.2, TURN_SECS + 0.9, t); }
  private gatherAt(t: number) { return smooth(0.15, 2.1, t); }
  get done() { return this.t >= this.secs; }
  /** On the way back already: a tap changes nothing more. */
  get leaving() { return this.back ? true : !this.shot && this.left <= EASE_OUT; }
  /** Seconds of the moment still to run. */
  get left() { return this.secs - this.t; }
  /** 0..1 through the way back. */
  private get u() { return this.back ? Math.max(0, Math.min(1, (this.t - this.back.at) / this.back.secs)) : 0; }
  /** Where the camera is. */
  get pose(): ShotPose {
    const s = this.shot;
    if (!s) return { w: 0, round: 0, dist: 0, yaw: 0 };
    const b = this.back, u = this.u;
    const w = Math.max(0, Math.min(1, b ? settle(b.w, b.dw, u, b.secs) : this.wAt(this.t)));
    const round = b ? settle(b.round, b.dr, u, b.secs) : this.roundAt(this.t);
    return { w, round, dist: s.from + (ringOf(s.size) - s.from) * w, yaw: s.turn * w + round };
  }
  /** 0..1 weight of the short stop's zoom, gathering and sprite growth (smoothstep in, hold, smoothstep out). */
  get k() {
    if (this.shot) return this.pose.w;
    return smooth(0, 1, Math.min(1, this.t / EASE_IN, (PLAIN_SECS - this.t) / EASE_OUT));
  }
  /** 0..1: how far each hero has walked from the party to its spot in front of the landmark. */
  get gather() { return !this.shot ? this.k : this.back ? this.back.gather * (1 - smooth(0, 1, this.u)) : this.gatherAt(this.t); }
  /** Title card opacity: after the camera has turned, until the way back. */
  get card() {
    if (this.shot) return this.back ? this.back.card * Math.max(0, 1 - (this.t - this.back.at) / 0.35) : this.cardAt(this.t);
    return Math.max(0, Math.min(1, (this.t - 0.4) / 0.4, (PLAIN_SECS - EASE_OUT - this.t) / 0.3 + 1));
  }
  get zoom() { return this.shot ? 1 : 1 + (ARRIVAL_ZOOM - 1) * this.k; }
  get scale() { return 1 + (ARRIVAL_SCALE - 1) * this.k; }
}

/** The party cheers its find as the card comes up (s into the shot, for so long). */
export const CHEER_AT = 2.5, CHEER_SECS = 1.1;
/** The heroes' reactions during the shot: which hero shows which emote at time t (or null). */
const EMOTES: readonly { t0: number; t1: number; hero: number; text: string }[] = [
  { t0: 0.3, t1: 1.6, hero: 1, text: '!' },
  { t0: 4.4, t1: 5.7, hero: 2, text: '♪' },
  { t0: 6.2, t1: 7.5, hero: 0, text: '?' },
  { t0: 8.1, t1: 9.5, hero: 3, text: '♥' },
];
export function arrivalEmote(a: Arrival): { hero: number; text: string } | null {
  if (!a.shot || a.leaving) return null;
  for (const e of EMOTES) if (a.t >= e.t0 && a.t < e.t1) return e;
  return null;
}

/** How far apart the heroes stand in front of the landmark (tiles), so their sprites stay clear of each other. */
export const spotGap = (cam: Cam) => Math.max(1.3, 24 * cam.heroScale * cam.dp / cam.f);
/** The heroes' angles round the landmark from the side the party came from (radians), `ring` tiles off its middle. */
export const spotAngles = (gap: number, ring: number) => [-1.5, -0.5, 0.5, 1.5].map(k => k * Math.min(gap / ring, 0.6));

/** Is the whole party still in view with the camera `round` the landmark (radians), standing `ring` tiles off its middle? */
export const partyInView = (cam: Cam, ring: number, round: number) => spotAngles(spotGap(cam), ring).every(a =>
  Math.abs(colAt(cam, cam.dp + ring * (1 - Math.cos(a - round)), ring * Math.sin(a - round)) - CX) <= VW / 2 - 12);

/** The widest stretch of the look round (radians, within ORBIT either side) with nothing in the way at any step. */
export function clearSweep(clear: (a: number) => boolean): [number, number] {
  let best: [number, number] = [0, 0], from: number | null = null;
  for (let k = -5; k <= 5; k++) {
    const a = ORBIT * k / 5;
    if (!clear(a)) { from = null; continue; }
    from ??= a;
    if (a - from > best[1] - best[0]) best = [from, a];
  }
  return best;
}

/** Greedy word wrap to `maxW` px with the context's current font. */
export function wrapText(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const out: string[] = [];
  let line = '';
  for (const w of text.split(/\s+/)) {
    const t = line ? `${line} ${w}` : w;
    if (line && ctx.measureText(t).width > maxW) { out.push(line); line = w; } else line = t;
  }
  if (line) out.push(line);
  return out;
}

const INK = '#1c1830';
/** Highest the title card may sit (logical px): below the HUD rows and the quest tracker. */
export const CARD_TOP = 76;

/** The title card centred at x with its bottom at y (screen px, 180-wide canvas), clamped on screen. */
export function drawTitleCard(ctx: CanvasRenderingContext2D, font: string, s: LandmarkSpec, x: number, y: number, alpha: number, W = 180, reward = '') {
  if (alpha <= 0.01) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = `bold 9px ${font}`;
  const name = s.name;
  const nw = Math.ceil(ctx.measureText(name).width);
  ctx.font = `7px ${font}`;
  const lore = wrapText(ctx, s.lore, W - 28);
  ctx.font = `bold 8px ${font}`;
  const rw = reward ? Math.ceil(ctx.measureText(reward).width) : 0;
  ctx.font = `7px ${font}`;
  const lw = Math.max(nw, rw, ...lore.map(l => Math.ceil(ctx.measureText(l).width)));
  const bw = Math.min(W - 8, lw + 14), bh = 16 + lore.length * 8 + 4 + (reward ? 11 : 0);
  // Top clamp below the HUD and the quest tracker (~64 logical px on a 412 css-px phone, ~73 at 360).
  const bx = Math.round(Math.max(4, Math.min(W - 4 - bw, x - bw / 2))), by = Math.round(Math.max(CARD_TOP, y - bh));
  const accent = `rgb(${s.glowK ? s.glow.join(',') : s.accent.join(',')})`;
  ctx.fillStyle = INK; ctx.fillRect(bx - 1, by - 1, bw + 2, bh + 2);
  ctx.fillStyle = 'rgba(20,16,32,0.92)'; ctx.fillRect(bx, by, bw, bh);
  ctx.fillStyle = accent; ctx.fillRect(bx, by, bw, 1); ctx.fillRect(bx + 6, by + 14, bw - 12, 1);
  ctx.textAlign = 'center';
  ctx.font = `bold 9px ${font}`;
  ctx.fillStyle = '#fff6c2';
  ctx.fillText(name, bx + bw / 2, by + 11);
  ctx.font = `7px ${font}`;
  ctx.fillStyle = '#e8e4f4';
  lore.forEach((l, i) => ctx.fillText(l, bx + bw / 2, by + 23 + i * 8));
  if (reward) {
    // The discovery reward, in the XP float colour, under a thin rule.
    const ry = by + 23 + lore.length * 8;
    ctx.fillStyle = accent; ctx.fillRect(bx + 6, ry - 5, bw - 12, 1);
    ctx.font = `bold 8px ${font}`;
    ctx.fillStyle = '#9ff0c8';
    ctx.fillText(reward, bx + bw / 2, ry + 4);
  }
  ctx.restore();
}

/** The small name label of a landmark already visited. */
export function drawNameLabel(ctx: CanvasRenderingContext2D, font: string, name: string, x: number, y: number, alpha = 1) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = `bold 7px ${font}`;
  ctx.textAlign = 'center';
  const w = Math.ceil(ctx.measureText(name).width) + 6;
  ctx.fillStyle = 'rgba(20,16,32,0.7)'; ctx.fillRect(Math.round(x - w / 2), Math.round(y - 8), w, 9);
  ctx.fillStyle = '#fff6c2'; ctx.fillText(name, Math.round(x), Math.round(y - 1));
  ctx.restore();
}
