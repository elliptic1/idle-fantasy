// Interior view art (design §2.10): a pre-rendered top-down floor per theme, plus small animated bits.
import { box, ink } from '../art';
import { ihash } from './noise';
import { T, THEMES, type Floor, type Theme } from './interior';

export const TILE = 12;
type Ctx = CanvasRenderingContext2D;

/** Static floor art: walls with a lit top edge, floor speckle, carpet, stairs, throne, counters. */
export function renderFloor(f: Floor, theme: Theme, seed: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = f.w * TILE; c.height = f.h * TILE;
  const ctx = c.getContext('2d')!;
  const th = THEMES[theme];
  ctx.fillStyle = '#07060c';
  ctx.fillRect(0, 0, c.width, c.height);
  const at = (x: number, y: number) => x < 0 || y < 0 || x >= f.w || y >= f.h ? T.Wall : f.tiles[y * f.w + x];
  for (let y = 0; y < f.h; y++) for (let x = 0; x < f.w; x++) {
    const t = at(x, y), px = x * TILE, py = y * TILE;
    const h = ihash(seed, x, y);
    if (t === T.Wall) {
      const open = at(x, y + 1) !== T.Wall;
      const near = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]].some(([dx, dy]) => at(x + dx, y + dy) !== T.Wall);
      if (!near) continue;
      box(ctx, th.wall, px, py, TILE, TILE);
      if (open) {
        // Front face toward the room below: bricks or rock courses.
        box(ctx, th.top, px, py, TILE, 3);
        box(ctx, ink, px, py + TILE - 1, TILE, 1);
        for (let k = 5; k < TILE - 1; k += 4) box(ctx, '#00000030', px, py + k, TILE, 1);
        box(ctx, '#00000030', px + (y % 2 ? 3 : 8), py + 3, 1, TILE - 4);
      } else {
        box(ctx, th.top, px, py, TILE, TILE);
        box(ctx, '#00000022', px + (h % 8), py + ((h >>> 3) % 8), 3, 2);
      }
      continue;
    }
    box(ctx, (x + y) % 2 ? th.floor : th.floor2, px, py, TILE, TILE);
    if (h % 5 === 0) box(ctx, '#ffffff10', px + (h >>> 4) % 9, py + (h >>> 8) % 9, 2, 1);
    if (at(x, y - 1) === T.Wall) box(ctx, '#00000040', px, py, TILE, 2);
    switch (t) {
      case T.Carpet:
        box(ctx, '#8a2a3a', px + 1, py, TILE - 2, TILE);
        box(ctx, '#c8a050', px + 1, py, 1, TILE); box(ctx, '#c8a050', px + TILE - 2, py, 1, TILE);
        break;
      case T.Up:
        for (let k = 0; k < 4; k++) box(ctx, k % 2 ? th.top : th.wall, px + 1, py + k * 3, TILE - 2, 3);
        box(ctx, ink, px, py, 1, TILE); box(ctx, ink, px + TILE - 1, py, 1, TILE);
        break;
      case T.Down:
        for (let k = 0; k < 4; k++) box(ctx, k % 2 ? '#14101c' : '#221c2c', px + 1 + k, py + 2 + k * 2, TILE - 2 - k * 2, 2);
        box(ctx, ink, px, py, TILE, 1);
        break;
      case T.Throne:
        box(ctx, '#c8a050', px + 2, py + 1, 8, 10);
        box(ctx, '#8a2a3a', px + 3, py + 3, 6, 6);
        box(ctx, '#ffe066', px + 4, py, 4, 2);
        break;
      case T.Pillar:
        box(ctx, '#00000040', px + 2, py + 9, 9, 3);
        box(ctx, th.wall, px + 3, py - 6, 6, 15);
        box(ctx, th.top, px + 2, py - 7, 8, 3);
        box(ctx, '#ffffff20', px + 3, py - 4, 1, 12);
        break;
      case T.Counter:
        box(ctx, '#5a3c26', px, py + 3, TILE, 8);
        box(ctx, '#8a6040', px, py + 3, TILE, 2);
        break;
      case T.Altar:
        box(ctx, '#d8d4e8', px + 1, py + 4, 10, 7);
        box(ctx, '#ffe066', px + 5, py, 2, 5);
        box(ctx, '#ffe066', px + 3, py + 1, 6, 1);
        break;
    }
  }
  return c;
}

/** Animated tiles drawn over the static floor: hazards shimmer, the portal swirls. */
export function drawLive(ctx: Ctx, f: Floor, theme: Theme, ox: number, oy: number, clock: number, x0: number, y0: number, x1: number, y1: number) {
  const th = THEMES[theme];
  for (let y = Math.max(0, y0); y <= Math.min(f.h - 1, y1); y++) for (let x = Math.max(0, x0); x <= Math.min(f.w - 1, x1); x++) {
    const t = f.tiles[y * f.w + x], px = ox + x * TILE, py = oy + y * TILE;
    if (t === T.Hazard) {
      box(ctx, th.hazard, px + 1, py + 1, TILE - 2, TILE - 2);
      const k = Math.floor(clock * 3 + x * 1.7 + y) % 3;
      box(ctx, '#ffffff30', px + 2 + k * 3, py + 3 + (k % 2) * 4, 3, 1);
      box(ctx, ink, px + 1, py + TILE - 2, TILE - 2, 1);
    } else if (t === T.Portal) {
      const r = 3 + Math.round(Math.sin(clock * 5) * 1.5);
      box(ctx, th.accent, px + 6 - r, py + 6 - r, r * 2, r * 2);
      box(ctx, '#ffffff', px + 5, py + 5, 2, 2);
    }
  }
}
