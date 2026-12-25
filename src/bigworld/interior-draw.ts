// Interior view art (design §2.10): a pre-rendered top-down floor per theme, plus small animated bits.
import { box, ink } from '../art';
import { ihash } from './noise';
import { T, THEMES, type Floor, type Theme } from './interior';
import { decorAt } from './squad';
import { castleArt, castleTile, FLOORS, floorTexture, keepFloors, layFloors, textureSpecks } from './castle-draw';
import { castleGate, townArt, townFeatures, townTile } from './town-draw';
export { renderRoofs, type Roof } from './town-draw';

export const TILE = 12;
type Ctx = CanvasRenderingContext2D;

/** Static floor art: walls with a lit top edge, floor speckle, carpet, stairs, throne, counters. */
export function renderFloor(f: Floor, theme: Theme, seed: number, decor = false): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = f.w * TILE; c.height = f.h * TILE;
  const ctx = c.getContext('2d')!;
  const th = THEMES[theme];
  ctx.fillStyle = '#07060c';
  ctx.fillRect(0, 0, c.width, c.height);
  const at = (x: number, y: number) => x < 0 || y < 0 || x >= f.w || y >= f.h ? T.Wall : f.tiles[y * f.w + x];
  // Towns (town-draw.ts): which building each tile belongs to, and what stands where.
  const town = !!f.tier, art = town ? townArt(f) : null;
  // Big castles: each room its own floor (grass in the bailey and gardens, flagstones, kitchen tiles,
  // dark crypt stone, wooden boards in the library and solar).
  const roomFloor = f.keep ? keepFloors(f) : null;
  // ...laid a room at a time (castle-draw.ts layFloors); the tiles below add the specks and what stands on them.
  const laid = f.keep ? layFloors(ctx, f, theme) : null;
  for (let y = 0; y < f.h; y++) for (let x = 0; x < f.w; x++) {
    const t = at(x, y), px = x * TILE, py = y * TILE;
    const h = ihash(seed, x, y);
    if (town && t >= T.Bridge || town && (t === T.Door || t === T.Counter || t === T.Down || t === T.Altar)) {
      townTile(ctx, f, art!, t, x, y, px, py, h, at, theme);
      continue;
    }
    if (t === T.Wall) {
      const open = at(x, y + 1) !== T.Wall;
      const near = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]].some(([dx, dy]) => at(x + dx, y + dy) !== T.Wall);
      if (!near) { if (laid?.[y * f.w + x]) box(ctx, '#07060c', px, py, TILE, TILE); continue; }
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
    const fl = roomFloor ? FLOORS[roomFloor[y * f.w + x]] : null;
    if (laid?.[y * f.w + x]) { if (fl) textureSpecks(ctx, fl[2], px, py, h); }
    else {
      box(ctx, fl ? ((x + y) % 2 ? fl[0] : fl[1]) : (x + y) % 2 ? th.floor : th.floor2, px, py, TILE, TILE);
      if (fl) floorTexture(ctx, fl[2], px, py, x, y, h);
    }
    if (h % 5 === 0) box(ctx, '#ffffff10', px + (h >>> 4) % 9, py + (h >>> 8) % 9, 2, 1);
    if (at(x, y - 1) === T.Wall) box(ctx, '#00000040', px, py, TILE, 2);
    // Castles: lawns, pools, bars, steps, doorways, hedges, a tree per style (castle-draw.ts).
    if (f.keep && castleTile(ctx, f, t, x, y, px, py, h, at, theme)) continue;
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
      case T.Road:
        box(ctx, (x + y) % 2 ? '#c8b08a' : '#bea67e', px, py, TILE, TILE);
        box(ctx, '#a08a64', px + (h % 7), py + ((h >>> 3) % 7), 4, 3);
        box(ctx, '#d8c49c', px + ((h >>> 6) % 8), py + ((h >>> 9) % 8), 3, 2);
        break;
      case T.Board:
        box(ctx, '#5a3c26', px + 2, py + 6, 2, 6); box(ctx, '#5a3c26', px + 8, py + 6, 2, 6);
        box(ctx, ink, px, py - 1, 12, 9);
        box(ctx, '#8a6040', px + 1, py, 10, 7);
        box(ctx, '#f4ecd8', px + 2, py + 1, 3, 4); box(ctx, '#f4ecd8', px + 6, py + 2, 4, 3);
        break;
      case T.Tree:
        box(ctx, '#00000030', px + 1, py + 9, 10, 3);
        box(ctx, '#5a3c26', px + 5, py + 6, 2, 5);
        box(ctx, ink, px, py - 4, 12, 11);
        box(ctx, '#3c8a3c', px + 1, py - 3, 10, 9);
        box(ctx, '#5cac4c', px + 2, py - 3, 5, 4);
        break;
    }
  }
  if (f.tier) { townFeatures(ctx, f, art!); castleGate(ctx, f); return c; }
  if (f.rooms) castleArt(ctx, f, seed, theme);
  // Dungeons: torches on the wall faces and old bones on the floor (heroes stop to look at them; squad.ts).
  if (decor) for (let y = 1; y < f.h - 1; y++) for (let x = 1; x < f.w - 1; x++) {
    const d = decorAt(f, seed, x, y), px = x * TILE, py = y * TILE;
    if (d === 'torch') {
      ctx.globalAlpha = 0.18; box(ctx, '#ffb04a', px - 6, py + 2, TILE + 12, TILE + 10); ctx.globalAlpha = 0.22; box(ctx, '#ffd27a', px - 2, py + 4, TILE + 4, TILE + 4); ctx.globalAlpha = 1;
      box(ctx, ink, px + 4, py + 4, 4, 7); box(ctx, '#6e4a2e', px + 5, py + 6, 2, 5);
      box(ctx, '#ff8a2a', px + 4, py + 1, 4, 4); box(ctx, '#ffe066', px + 5, py + 2, 2, 2);
    } else if (d === 'bones') {
      box(ctx, '#00000030', px + 1, py + 8, 10, 3);
      box(ctx, '#e8e2cc', px + 2, py + 6, 3, 3); box(ctx, ink, px + 3, py + 7, 1, 1);   // skull
      box(ctx, '#d8d0b8', px + 5, py + 8, 6, 1); box(ctx, '#d8d0b8', px + 6, py + 6, 1, 4); box(ctx, '#d8d0b8', px + 8, py + 9, 3, 1);
    }
  }
  // Old-style buildings drawn into the floor (kept for floors without roofs).
  for (const b of f.buildings ?? []) {
    const px = b.x * TILE, py = b.y * TILE, w = b.w * TILE, hh = b.h * TILE;
    const roof = b.kind === 'inn' ? '#b8483c' : b.kind === 'shop' ? '#3c6cb8' : b.kind === 'church' ? '#d8d4e8' : '#c8a03c';
    const front = Math.round(hh * 0.45);
    box(ctx, ink, px - 1, py - 1, w + 2, hh + 1);
    for (let k = 0; k < hh - front; k++) box(ctx, k % 3 === 2 ? '#00000030' : roof, px, py + k, w, 1);
    box(ctx, '#ffffff30', px, py, w, 2);
    box(ctx, '#e8dcc0', px, py + hh - front, w, front);
    box(ctx, '#00000030', px, py + hh - front, w, 2);
    const dx = b.door.x * TILE;
    box(ctx, ink, dx + 2, py + hh - 10, 8, 10);
    box(ctx, '#6e4a2e', dx + 3, py + hh - 9, 6, 9);
    box(ctx, '#ffe066', dx + 7, py + hh - 5, 1, 1);
    for (let wx = px + 4; wx < px + w - 6; wx += 14) if (Math.abs(wx + 2 - (dx + 6)) > 8) { box(ctx, ink, wx, py + hh - front + 4, 6, 5); box(ctx, '#ffe9a0', wx + 1, py + hh - front + 5, 4, 3); }
    const sx = px + w - 9, sy = py + 2;
    if (b.kind === 'church') {
      box(ctx, ink, px + (w >> 1) - 3, py - 12, 6, 13);
      box(ctx, '#e8e4f0', px + (w >> 1) - 2, py - 11, 4, 12);
      box(ctx, '#ffe066', px + (w >> 1) - 1, py - 18, 2, 7); box(ctx, '#ffe066', px + (w >> 1) - 3, py - 16, 6, 2);
    } else if (b.kind === 'inn') {
      box(ctx, ink, sx - 1, sy - 1, 9, 9); box(ctx, '#f4ecd8', sx, sy, 7, 7); box(ctx, '#c88a3c', sx + 2, sy + 2, 3, 4); box(ctx, '#ffffff', sx + 2, sy + 1, 3, 1);
    } else if (b.kind === 'shop') {
      box(ctx, ink, sx - 1, sy - 1, 9, 9); box(ctx, '#f4ecd8', sx, sy, 7, 7); box(ctx, '#ffd040', sx + 2, sy + 2, 3, 3);
    }
  }
  return c;
}

/** Animated tiles drawn over the static floor: hazards shimmer, the portal swirls. */
export function drawLive(ctx: Ctx, f: Floor, theme: Theme, ox: number, oy: number, clock: number, x0: number, y0: number, x1: number, y1: number) {
  const th = THEMES[theme];
  for (let y = Math.max(0, y0); y <= Math.min(f.h - 1, y1); y++) for (let x = Math.max(0, x0); x <= Math.min(f.w - 1, x1); x++) {
    const t = f.tiles[y * f.w + x], px = ox + x * TILE, py = oy + y * TILE;
    if (t === T.Hazard && f.tier) {
      // Town water (river, harbour, well, fountain): whole tiles so a river reads as one stream.
      box(ctx, th.hazard, px, py, TILE, TILE);
      const k = Math.floor(clock * 2 + x * 0.7 + y * 1.3) % 4;
      box(ctx, '#ffffff38', px + 1 + k * 2, py + 3 + (k % 2) * 5, 4, 1);
      if (f.tiles[(y - 1) * f.w + x] !== T.Hazard && f.tiles[(y - 1) * f.w + x] !== T.Bridge) box(ctx, '#00000040', px, py, TILE, 2);
    } else if (t === T.Hazard) {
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
