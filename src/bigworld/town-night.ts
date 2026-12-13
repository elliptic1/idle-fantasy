// Town night lighting (Todd 2026-12-13: "it's okay to do a night effect, but don't just make everything
// darker ... add streetlights and house lights"). The open-air town map already gets the real-clock
// multiply tint (world.ts drawInside); this adds the light sources that make it read as night rather
// than as a dim day:
//   townLights        where the lights are, in town pixels: streetlamp posts along the streets, each
//                     building's windows and a lamp by its door, and a lantern on the notice board.
//   drawTownLampPosts the posts themselves, drawn with the town art (before the tint).
//   drawTownNight     after the tint: darker edges (vignette) and warm radial pools of light on the
//                     ground around every source, drawn with 'screen' so lit spots come back bright
//                     and warm while the grass and edges stay cool and dark; then the glowing heads,
//                     windows and door lamps on top.
// Pure placement, so tests can check it without a canvas.

import { T, type Floor } from './interior';
import type { DayLight } from './sky';

type Ctx = CanvasRenderingContext2D;
const TILE = 12;

export interface TownLight {
  /** Ground point of the light, in town pixels (tile * TILE space). */
  x: number; y: number;
  kind: 'street' | 'window' | 'door' | 'board';
  /** Pool radius in town pixels. */
  r: number;
  /** Street lamps: head height above y. */
  head?: number;
  /** Index into Floor.buildings for window/door lights (roof lifted = off). */
  b?: number;
}

/** How strongly the town's lights are on: full at night, coming on through dusk and dawn, off by day. */
export function townLightLevel(L: DayLight): number {
  return Math.max(L.night, L.warm * 0.6);
}

const isRoad = (t: number) => t === T.Road || t === T.Bridge || t === T.Stairs;

/** Streetlamp posts along the streets: on the verge beside a road, spaced out, deterministic. */
export function streetlamps(m: Floor): TownLight[] {
  const out: TownLight[] = [];
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= m.w || y >= m.h ? T.Wall : m.tiles[y * m.w + x]);
  const open = (t: number) => t === T.Floor || t === T.Flower || isRoad(t);
  const N = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const placed: [number, number][] = [];
  const GAP = 6;
  for (let y = 1; y < m.h - 1; y++) for (let x = 1; x < m.w - 1; x++) {
    const t = at(x, y);
    if (!open(t) || t === T.Bridge) continue;
    if (!N.some(([dx, dy]) => at(x + dx, y + dy) === T.Road)) continue;
    if (N.some(([dx, dy]) => at(x + dx, y + dy) === T.Door || at(x + dx, y + dy) === T.Locked)) continue;
    if (isRoad(t) && N.some(([dx, dy]) => at(x + dx, y + dy) === T.Floor)) continue;
    if (placed.some(([px, py]) => Math.hypot(px - x, py - y) < GAP)) continue;
    placed.push([x, y]);
    out.push({ x: (x + 0.5) * TILE, y: (y + 1) * TILE - 1, kind: 'street', r: 40, head: 17 });
  }
  return out;
}

/** Each building's windows (where renderRoofs paints them) and a lamp beside its door. */
export function houseLights(m: Floor): TownLight[] {
  const out: TownLight[] = [];
  (m.buildings ?? []).forEach((b, bi) => {
    const w = b.w * TILE, hh = b.h * TILE;
    const front = Math.min(hh - 8, Math.round(hh * 0.42));
    const dx = (b.door.x - b.x) * TILE;
    const top = b.y * TILE;
    for (let wx = 4; wx < w - 6; wx += 14) if (Math.abs(wx + 2 - (dx + 6)) > 8) {
      out.push({ x: b.x * TILE + wx + 3, y: top + hh - front + 3 + 2.5, kind: 'window', r: 20, b: bi });
    }
    const right = dx + 12 < w - 3;
    out.push({ x: b.x * TILE + (right ? dx + 12 : dx - 1), y: top + hh - 8, kind: 'door', r: 26, b: bi });
  });
  return out;
}

/** A lantern on the notice board in the plaza. */
export function boardLights(m: Floor): TownLight[] {
  const out: TownLight[] = [];
  for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) if (m.tiles[y * m.w + x] === T.Board) {
    out.push({ x: (x + 0.5) * TILE, y: y * TILE + 3, kind: 'board', r: 28 });
  }
  return out;
}

export function townLights(m: Floor): TownLight[] {
  return [...streetlamps(m), ...houseLights(m), ...boardLights(m)];
}

/** Streetlamp posts (town pixel space; the caller's ctx is already offset and scaled like the town art). */
export function drawTownLampPosts(ctx: Ctx, lights: TownLight[], level: number) {
  for (const l of lights) {
    if (l.kind !== 'street') continue;
    const x = Math.round(l.x), y = Math.round(l.y), h = l.head ?? 17;
    ctx.fillStyle = '#00000040'; ctx.fillRect(x - 3, y - 1, 6, 2);
    ctx.fillStyle = '#1c1a26'; ctx.fillRect(x - 1, y - h, 2, h);
    ctx.fillRect(x - 3, y - 2, 6, 2);
    ctx.fillStyle = '#2e2a3a'; ctx.fillRect(x - 3, y - h - 6, 6, 6);
    ctx.fillStyle = level > 0.05 ? '#ffe9a0' : '#b8c4d0'; ctx.fillRect(x - 2, y - h - 5, 4, 4);
    ctx.fillStyle = '#1c1a26'; ctx.fillRect(x - 3, y - h - 7, 6, 1);
  }
}

/**
 * Night over the town, screen space. toScreen maps town pixels to screen pixels; k is the screen
 * pixels per town pixel. lit says whether a light is on (a lifted roof hides its windows).
 */
export function drawTownNight(
  ctx: Ctx, W: number, H: number, lights: TownLight[], L: DayLight, clock: number,
  toScreen: (x: number, y: number) => { x: number; y: number }, k: number,
  lit: (l: TownLight) => boolean = () => true,
) {
  const a = townLightLevel(L);
  if (a < 0.04) return;
  // Headless test canvases may not implement gradients: skip the glow rather than throw.
  if (typeof ctx.createRadialGradient !== "function" || typeof ctx.createRadialGradient(0, 0, 0, 0, 0, 1)?.addColorStop !== "function") return;
  ctx.save();
  // Darker edges: the night closes in away from the middle of the view.
  const vg = ctx.createRadialGradient(W / 2, H * 0.48, Math.min(W, H) * 0.32, W / 2, H * 0.48, Math.max(W, H) * 0.72);
  vg.addColorStop(0, 'rgba(8,12,40,0)');
  vg.addColorStop(1, 'rgba(6,10,36,' + (0.42 * L.night + 0.12 * a).toFixed(3) + ')');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, W, H);

  // Warm pools of light on the ground.
  ctx.globalCompositeOperation = 'screen';
  lights.forEach((l, i) => {
    if (!lit(l)) return;
    const p = toScreen(l.x, l.y);
    const r = l.r * k;
    if (p.x < -r || p.y < -r || p.x > W + r || p.y > H + r) return;
    const flick = l.kind === 'window' ? 0.94 + 0.06 * Math.sin(clock * 3 + i) : 0.9 + 0.1 * Math.sin(clock * 6 + i * 1.7);
    const s = a * flick;
    const cy = l.kind === 'street' ? p.y + 2 * k : p.y;
    const g = ctx.createRadialGradient(p.x, cy, 0, p.x, cy, r);
    const core = l.kind === 'window' ? 0.55 : 0.8;
    g.addColorStop(0, 'rgba(255,206,120,' + (core * s).toFixed(3) + ')');
    g.addColorStop(0.4, 'rgba(255,176,84,' + (0.36 * s).toFixed(3) + ')');
    g.addColorStop(1, 'rgba(255,150,60,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(p.x, cy, r, r * (l.kind === 'street' ? 0.8 : 0.9), 0, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.globalCompositeOperation = 'source-over';

  // The bright sources themselves.
  lights.forEach((l, i) => {
    if (!lit(l)) return;
    const p = toScreen(l.x, l.y);
    const flick = 0.88 + 0.12 * Math.sin(clock * 5 + i * 1.7);
    ctx.globalAlpha = Math.min(1, a * flick);
    if (l.kind === 'window') {
      ctx.fillStyle = '#fff1b8';
      ctx.fillRect(Math.round(p.x - 2 * k), Math.round(p.y - 1.5 * k), Math.round(4 * k), Math.round(3 * k));
    } else if (l.kind === 'street') {
      const hy = p.y - (l.head ?? 17) * k;
      ctx.fillStyle = '#fff3c4';
      ctx.fillRect(Math.round(p.x - 2 * k), Math.round(hy - 5 * k), Math.max(2, Math.round(4 * k)), Math.max(2, Math.round(4 * k)));
    } else {
      ctx.fillStyle = '#3a2a1a';
      ctx.fillRect(Math.round(p.x - 1.5 * k), Math.round(p.y - 2 * k), Math.max(2, Math.round(3 * k)), Math.max(2, Math.round(4 * k)));
      ctx.fillStyle = '#fff0b0';
      ctx.fillRect(Math.round(p.x - 1 * k), Math.round(p.y - 1.5 * k), Math.max(1, Math.round(2 * k)), Math.max(1, Math.round(3 * k)));
    }
  });
  ctx.restore();
}
