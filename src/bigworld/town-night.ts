// Town night lighting (Todd 2026-12-13: "it's okay to do a night effect, but don't just make everything
// darker ... add streetlights and house lights"). The open-air town map gets the real-clock
// tint (world.ts skyTint); this adds the light sources that make it read as night rather
// than as a dim day:
//   townLights        where the lights are, in town pixels: streetlamp posts along the streets, each
//                     building's windows and a lamp by its door, and a lantern on the notice board.
//   drawTownLampPosts the posts themselves, drawn with the town art (before the tint).
//   drawTownNight     the night itself: a light map (the tint, darker toward the edges, with every lamp
//                     adding light back) multiplied over the town, so lit spots show their own daytime
//                     colours instead of a yellow haze (Todd 2026-12-23); then the glowing heads,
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
 * What a lamp of strength k adds to the light map: a share of what the night took, so k = 1 is full
 * daylight there, a little short of blue for warmth. Never more than daylight, so it can't wash colours out.
 */
export const lampAdd = (tint: number[], k: number) =>
  [1, 0.9, 0.68].map((c, i) => Math.round((255 - tint[i]) * Math.max(0, Math.min(1, k)) * c));

/**
 * Night over the town, screen space: multiplies `tint` (0..255 rgb) over the view, lifted round the
 * lights. `map` is a scratch canvas of W x H. toScreen maps town pixels to screen pixels; k is the
 * screen pixels per town pixel. lit says whether a light is on (a lifted roof hides its windows).
 */
export function drawTownNight(
  ctx: Ctx, map: HTMLCanvasElement, W: number, H: number, tint: number[], lights: TownLight[], L: DayLight, clock: number,
  toScreen: (x: number, y: number) => { x: number; y: number }, k: number,
  lit: (l: TownLight) => boolean = () => true,
) {
  const a = townLightLevel(L);
  // Headless test canvases may not implement gradients: plain tint rather than throw.
  const plain = a < 0.04 || typeof ctx.createRadialGradient !== 'function' || typeof ctx.createRadialGradient(0, 0, 0, 0, 0, 1)?.addColorStop !== 'function';
  if (plain) {
    if (!tint.some(v => v < 254)) return;
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = `rgb(${tint.join(',')})`;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
    return;
  }
  const lx = map.getContext('2d')!;
  lx.setTransform(1, 0, 0, 1, 0, 0);
  lx.globalAlpha = 1;
  lx.globalCompositeOperation = 'source-over';
  lx.fillStyle = `rgb(${tint.join(',')})`;
  lx.fillRect(0, 0, W, H);
  // Darker edges: the night closes in away from the middle of the view (under the lamps, which still light them).
  const vg = lx.createRadialGradient(W / 2, H * 0.48, Math.min(W, H) * 0.32, W / 2, H * 0.48, Math.max(W, H) * 0.72);
  vg.addColorStop(0, 'rgba(8,12,40,0)');
  vg.addColorStop(1, 'rgba(6,10,36,' + (0.42 * L.night + 0.12 * a).toFixed(3) + ')');
  lx.fillStyle = vg;
  lx.fillRect(0, 0, W, H);

  // Pools of lamplight: overlapping ones add up, to daylight at most.
  lx.globalCompositeOperation = 'lighter';
  const add = (s: number) => `rgb(${lampAdd(tint, s).join(',')})`;
  lights.forEach((l, i) => {
    if (!lit(l)) return;
    const p = toScreen(l.x, l.y);
    const r = l.r * k * 1.15;
    if (p.x < -r || p.y < -r || p.x > W + r || p.y > H + r) return;
    const flick = l.kind === 'window' ? 0.97 + 0.03 * Math.sin(clock * 3 + i) : 0.95 + 0.05 * Math.sin(clock * 6 + i * 1.7);
    const s = a * flick * (l.kind === 'window' ? 0.55 : 1);
    const g = lx.createRadialGradient(0, 0, 0, 0, 0, r);
    g.addColorStop(0, add(s));
    g.addColorStop(0.35, add(s * 0.75));
    g.addColorStop(0.7, add(s * 0.25));
    g.addColorStop(1, add(0));
    lx.save();
    lx.translate(p.x, l.kind === 'street' ? p.y + 2 * k : p.y);
    lx.scale(1, l.kind === 'street' ? 0.8 : 0.9);
    lx.fillStyle = g;
    lx.fillRect(-r, -r, 2 * r, 2 * r);
    lx.restore();
  });
  lx.globalCompositeOperation = 'source-over';

  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(map, 0, 0, W, H);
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
