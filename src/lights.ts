// Lights the party carries after dark (Todd 2026-12-14: "Give my guys lanterns or torches to carry. The
// magicians' staffs can turn into torches that shoot light, and the other two have lanterns."). The
// sprites draw the lantern in the off hand and a glowing orb at the staff's head; each records where it
// is on screen so the world's light map (world.ts drawLight) can light the ground round it and cast the
// shadows (bigworld/shadows.ts) from there.
import type { Context } from './pix';
import { BASE, logical, setBase } from './projection';
import { jobOf } from './jobs/data';

export type LightKind = 'staff' | 'lantern';

/** The magicians (robed staff jobs) light their staffs; everyone else carries a lantern. */
export function lightKindOf(job: number): LightKind {
  const j = jobOf(job);
  return j.weapon === 'staff' && j.armorClass === 'robe' ? 'staff' : 'lantern';
}

/** How dark it is for the party's lights (0 by day: no lanterns out). Set by the world each frame. */
let level = 0;
/**
 * A light on screen (logical px): `foot` the row its carrier stands on, `d` the carrier's depth (tiles), where
 * known, `out` how far the hand holds it toward the camera from the carrier's middle and `tall` the carrier's height (tiles).
 */
export interface LitPoint { x: number; y: number; kind: LightKind; foot?: number; d?: number; out?: number; tall?: number }
/** Where the lights were drawn this frame, when recording. */
export const litPoints: LitPoint[] = [];
let recording = false;

/** The world, before drawing the party: lights out (0) or how strongly they burn (0..1), and whether to record them. */
export function setPartyLights(a: number, record: boolean) { level = a; recording = record && a > 0; if (record) litPoints.length = 0; }
/** Lanterns and staff lights are showing. */
export const lightsOut = () => level > 0;

function record(ctx: Context, x: number, y: number, kind: LightKind) {
  if (!recording) return;
  const m = logical(ctx as CanvasRenderingContext2D);
  litPoints.push({ x: m.a * x + m.c * y + m.e, y: m.b * x + m.d * y + m.f, kind });
}

/** Draw without noting any lights (they were found already, or it is a shadow). */
export function quietly(draw: () => void) {
  const was = recording;
  recording = false;
  try { draw(); } finally { recording = was; }
}

let probe: CanvasRenderingContext2D | undefined;
/**
 * Find where a carrier's lights are this very frame, before it is drawn: its shadows go on the ground first,
 * and a light taken from the frame before trailed behind the hand (Todd 2026-12-24). The same drawing goes
 * into a one-pixel canvas: `stage` the canvas whose transform it starts from (none: the plain screen), `place`
 * puts the origin at its feet; `out` is how far toward the camera the hand holds each kind, `tall` its height (tiles).
 */
export function findLights(stage: CanvasRenderingContext2D | null, place: (c: CanvasRenderingContext2D) => void, d: number | undefined, out: (kind: LightKind) => number, draw: (c: CanvasRenderingContext2D) => void, tall?: number) {
  if (!recording) return;
  if (!probe) { probe = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d')!; setBase(probe, BASE); }
  const n = litPoints.length;
  probe.save();
  if (stage) probe.setTransform(stage.getTransform()); else probe.setTransform(BASE, 0, 0, BASE, 0, 0);
  place(probe);
  const foot = logical(probe).f;
  try { draw(probe); } finally { probe.restore(); }
  for (const l of litPoints.slice(n)) { l.foot = foot; l.d = d; l.out = out(l.kind); l.tall = tall; }
}

const px = (ctx: Context, c: string, x: number, y: number, w: number, h: number) => { ctx.fillStyle = c; ctx.fillRect(x, y, w, h); };

/** A small lantern hanging from a hand at (x, y): bail, cap, glowing glass, base. */
export function drawLantern(ctx: Context, x: number, y: number, clock = 0) {
  if (level <= 0) return;
  const fl = 0.85 + 0.15 * Math.sin(clock * 11 + x * 3);
  x = Math.round(x - 1.5); y = Math.round(y);
  px(ctx, '#3a2a1a', x + 1, y, 1, 1);            // bail
  px(ctx, '#4a3424', x, y + 1, 3, 1);            // cap
  px(ctx, '#ffd36a', x, y + 2, 3, 3);            // glass
  px(ctx, fl > 0.9 ? '#fff6c8' : '#ffe9a0', x + 1, y + 3, 1, 1);   // flame
  px(ctx, '#4a3424', x, y + 5, 3, 1);            // base
  record(ctx, x + 1.5, y + 3.5, 'lantern');
}

/** A lantern standing on the ground with its base at (x, y), in a flickering pool of its own light. */
export function drawGroundLantern(ctx: Context, x: number, y: number, clock = 0) {
  if (level <= 0) return;
  const a = ctx.globalAlpha, fl = 1 + Math.sin(clock * 9 + x) * 0.06;
  ctx.globalAlpha = a * 0.13 * level;
  for (const r of [17, 12, 7]) for (let dy = -Math.floor(r / 3); dy <= r / 3; dy++) {
    const half = Math.round(r * fl * Math.sqrt(1 - (dy * 3 / (r + 1)) ** 2));
    px(ctx, '#ffd98a', x - half, y + dy, half * 2, 1);
  }
  ctx.globalAlpha = a;
  px(ctx, '#00000050', x - 2, y, 5, 1);
  drawLantern(ctx, x, y - 6, clock);
}

/** The light at a staff's head (x, y, in the weapon's own frame): a bright orb with a soft halo. */
export function drawStaffLight(ctx: Context, x: number, y: number, clock = 0) {
  if (level <= 0) return;
  const r = 2 + Math.round(Math.sin(clock * 7) * 0.5 + 0.5);
  const a = ctx.globalAlpha;
  ctx.globalAlpha = a * 0.35 * level;
  px(ctx, '#fff2b0', x - r - 1, y - 1, 2 * r + 3, 3);
  px(ctx, '#fff2b0', x - 1, y - r - 1, 3, 2 * r + 3);
  ctx.globalAlpha = a;
  px(ctx, '#ffe89a', x - 1, y - 1, 3, 3);
  px(ctx, '#ffffff', x, y, 1, 1);
  record(ctx, x + 0.5, y + 0.5, 'staff');
}
