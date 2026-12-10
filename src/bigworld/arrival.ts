// Landmark arrival moment (t400u). The first time the party reaches a landmark it forms up around
// it as it would around a foe, the camera eases in ~1.3x, the landmark grows, and a title card shows
// its name and one line of lore for ~5 s (a tap skips). Later visits show a small name label only.
// The visited flag lives in the save (module 'landmarks', economy.moduleState). Pure logic plus the
// card drawing; world.ts wires it in.
import { moduleState, type Game } from '../economy';
import type { LandmarkSpec } from './landmarks';

/** Game seconds the moment lasts (live and in the offline sim). */
export const ARRIVAL_SECS = 5;
/** Camera ease-in factor and landmark growth at the peak. */
export const ARRIVAL_ZOOM = 1.3, ARRIVAL_SCALE = 1.3;
/** Ease in and out (s). */
const EASE_IN = 0.8, EASE_OUT = 0.7;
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

/** The party's spots around a landmark (tiles: side to the right, fwd away from the camera), like a fight's ring. */
export const ARRIVAL_SPOTS: { side: number; fwd: number }[] = [
  { side: -2.1, fwd: 0.1 }, { side: -0.9, fwd: -1.2 }, { side: 0.9, fwd: -1.2 }, { side: 2.1, fwd: 0.1 },
];

export class Arrival {
  t = 0;
  /** `reward`: an optional line under the lore ("First discovery · +900 XP"). */
  constructor(readonly id: string, readonly spec: LandmarkSpec, readonly reward = '') {}
  step(dt: number) { this.t = Math.min(ARRIVAL_SECS, this.t + Math.max(0, dt)); }
  /** A tap: jump to the ease-out. */
  skip() { this.t = Math.max(this.t, ARRIVAL_SECS - EASE_OUT); }
  get done() { return this.t >= ARRIVAL_SECS; }
  /** Seconds of the moment still to run. */
  get left() { return ARRIVAL_SECS - this.t; }
  /** 0..1 camera, formation and scale weight (smoothstep in, hold, smoothstep out). */
  get k() {
    const a = Math.min(1, this.t / EASE_IN, (ARRIVAL_SECS - this.t) / EASE_OUT);
    const x = Math.max(0, a);
    return x * x * (3 - 2 * x);
  }
  /** Title card opacity: after the camera settles, until the ease-out. */
  get card() { return Math.max(0, Math.min(1, (this.t - 0.4) / 0.4, (ARRIVAL_SECS - EASE_OUT - this.t) / 0.3 + 1)); }
  get zoom() { return 1 + (ARRIVAL_ZOOM - 1) * this.k; }
  get scale() { return 1 + (ARRIVAL_SCALE - 1) * this.k; }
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
