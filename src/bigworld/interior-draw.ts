// Interior view art (design §2.10): a pre-rendered top-down floor per theme, plus small animated bits.
import { box, ink } from '../art';
import { ihash } from './noise';
import { T, THEMES, type Building, type Floor, type Theme } from './interior';
import { decorAt } from './squad';
import { castleDecor } from './town-life';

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
  // Which building each tile belongs to (towns): interior walls, shelves and pews depend on it.
  const owner = new Int16Array(f.w * f.h).fill(-1);
  (f.buildings ?? []).forEach((b, i) => { for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.w; x++) owner[y * f.w + x] = i; });
  const town = !!f.tier;
  // Big castles: each room its own floor (grass in the bailey and gardens, flagstones, kitchen tiles,
  // dark crypt stone, wooden boards in the library and solar).
  const roomFloor = f.keep ? keepFloors(f) : null;
  for (let y = 0; y < f.h; y++) for (let x = 0; x < f.w; x++) {
    const t = at(x, y), px = x * TILE, py = y * TILE;
    const h = ihash(seed, x, y);
    if (town && t >= T.Bridge || town && (t === T.Door || t === T.Counter || t === T.Down || t === T.Altar)) {
      townTile(ctx, f, t, x, y, px, py, h, owner[y * f.w + x] >= 0 ? f.buildings![owner[y * f.w + x]] : null, at, theme);
      continue;
    }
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
    const fl = roomFloor ? FLOORS[roomFloor[y * f.w + x]] : null;
    box(ctx, fl ? ((x + y) % 2 ? fl[0] : fl[1]) : (x + y) % 2 ? th.floor : th.floor2, px, py, TILE, TILE);
    if (fl && fl[2] === 'grass') { if (h % 3 === 0) box(ctx, '#3c7a34', px + (h >>> 4) % 10, py + (h >>> 8) % 9, 1, 2); }
    else if (fl && fl[2] === 'flag') { box(ctx, '#00000018', px, py + TILE - 1, TILE, 1); box(ctx, '#00000018', px + ((y % 2) ? 5 : 11), py, 1, TILE); }
    else if (fl && fl[2] === 'board') { box(ctx, '#00000020', px, py + 3, TILE, 1); box(ctx, '#00000020', px, py + 8, TILE, 1); }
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
  if (f.tier) { castleGate(ctx, f); return c; }
  if (f.rooms) castleArt(ctx, f, seed);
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

/** Floor looks by index (keepFloors): two shades and a texture. 0 = the theme's own floor. */
const FLOORS: ([string, string, 'grass' | 'flag' | 'board' | 'plain'] | null)[] = [
  null,
  ['#5c9a48', '#64a24e', 'grass'],      // 1 bailey, garden
  ['#8a5a3c', '#925f40', 'flag'],       // 2 kitchen tiles
  ['#24222c', '#2a2834', 'flag'],       // 3 crypt, dungeon
  ['#5a3c28', '#62442e', 'board'],      // 4 library, solar, barracks
  ['#4a4a66', '#525270', 'flag'],       // 5 chapel
  ['#7a6a4a', '#82704e', 'board'],      // 6 stables (straw)
];
const KIND_FLOOR: Partial<Record<string, number>> = { courtyard: 1, garden: 1, kitchen: 2, crypt: 3, dungeon: 3, secret: 3, library: 4, solar: 4, barracks: 4, chapel: 5, stables: 6 };
function keepFloors(f: Floor) {
  const out = new Uint8Array(f.w * f.h);
  for (const r of f.rooms ?? []) {
    const k = KIND_FLOOR[r.kind] ?? 0;
    for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) out[y * f.w + x] = k;
  }
  return out;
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

const plaster = '#e4d6b8', plasterDark = '#b8a684', stone = '#9a96a8', stoneTop = '#c8c4d4';

/** Town-only tiles (the floor art underneath roofs, streets and gardens). */
function townTile(ctx: Ctx, f: Floor, t: number, x: number, y: number, px: number, py: number, h: number, b: Building | null, at: (x: number, y: number) => number, theme: Theme) {
  const th = THEMES[theme];
  const grass = () => { box(ctx, (x + y) % 2 ? th.floor : th.floor2, px, py, TILE, TILE); if (h % 5 === 0) box(ctx, '#ffffff10', px + (h >>> 4) % 9, py + (h >>> 8) % 9, 2, 1); };
  const plank = () => {
    box(ctx, '#9a6a40', px, py, TILE, TILE);
    for (let k = 0; k < TILE; k += 4) box(ctx, '#7a5030', px, py + k, TILE, 1);
    box(ctx, '#b07a4c', px + ((y * 5 + (h & 3)) % 9), py + 1, 1, 3);
  };
  switch (t) {
    case T.Plank: plank(); if (at(x, y - 1) === T.BWall) box(ctx, '#00000040', px, py, TILE, 3); break;
    case T.Door: plank(); box(ctx, '#5a3c26', px + 2, py, TILE - 4, TILE); box(ctx, '#7a5434', px + 3, py + 1, TILE - 6, TILE - 2); break;
    case T.BWall: {
      if (b) {
        // Interior wall, seen from above when the roof is lifted: plaster with a dark cap.
        const open = at(x, y + 1) === T.Plank || at(x, y + 1) === T.Counter || at(x, y + 1) === T.Altar || at(x, y + 1) === T.Down || at(x, y + 1) === T.Stairs;
        box(ctx, open ? plaster : plasterDark, px, py, TILE, TILE);
        if (open) box(ctx, '#3c3028', px, py, TILE, 3);
        else { box(ctx, '#7a6648', px + 1, py + 1, TILE - 2, TILE - 2); box(ctx, '#00000030', px, py + TILE - 1, TILE, 1); }
        if (open) { box(ctx, '#00000020', px, py + 7, TILE, 1); if (b.kind !== 'barn' && x % 3 === 0) { box(ctx, ink, px + 3, py + 4, 6, 5); box(ctx, '#a8d8f0', px + 4, py + 5, 4, 3); } }
      } else {
        // Terrace and castle stone.
        box(ctx, stone, px, py, TILE, TILE);
        box(ctx, stoneTop, px, py, TILE, 3);
        box(ctx, '#00000030', px + (y % 2 ? 2 : 7), py + 3, 1, TILE - 3);
        box(ctx, '#00000030', px, py + 7, TILE, 1);
        box(ctx, ink, px, py + TILE - 1, TILE, 1);
      }
      break;
    }
    case T.Counter: {
      plank();
      if (b?.kind === 'library') {
        box(ctx, '#4a3020', px, py - 4, TILE, TILE + 3);
        for (let k = 0; k < 2; k++) for (let j = 0; j < 5; j++) box(ctx, ['#b8483c', '#3c6cb8', '#c8a03c', '#4a8a4c', '#8a4aa8'][(h >>> (j + k * 5)) % 5], px + 1 + j * 2, py - 3 + k * 6, 2, 5);
      } else if (b?.kind === 'church') {
        box(ctx, '#00000030', px, py + 9, TILE, 2);
        box(ctx, '#6e4a2e', px, py + 3, TILE, 6); box(ctx, '#8a6040', px, py + 3, TILE, 2);
      } else if (!b) {
        // A market stall: a striped awning over a table of wares.
        grass();
        box(ctx, '#5a3c26', px + 1, py + 5, TILE - 2, 6);
        box(ctx, ['#e0604a', '#5f9de0', '#e8a040'][h % 3], px + 3, py + 6, 2, 2); box(ctx, '#9ff0c8', px + 7, py + 6, 2, 2);
        for (let k = 0; k < TILE; k += 3) box(ctx, k % 6 ? '#f4ecd8' : '#d84a4a', px + k, py - 2, 3, 5);
        box(ctx, ink, px, py + 3, TILE, 1);
      } else {
        box(ctx, '#5a3c26', px, py + 2, TILE, 9);
        box(ctx, '#8a6040', px, py + 2, TILE, 2);
        if (b.kind === 'armory' && h % 2) { box(ctx, '#c8d0dc', px + 3, py - 2, 1, 7); box(ctx, '#c8a050', px + 2, py + 3, 3, 1); }
        if (b.kind === 'shop' && h % 2) { box(ctx, '#c84040', px + 3, py, 3, 3); box(ctx, '#40a0c8', px + 7, py + 1, 2, 2); }
        if (b.kind === 'inn') { box(ctx, '#e8d8a0', px + 3, py, 2, 3); box(ctx, '#e8d8a0', px + 7, py, 2, 3); }
      }
      break;
    }
    case T.Altar:
      plank();
      box(ctx, '#d8d4e8', px + 1, py + 4, 10, 7);
      box(ctx, '#ffe066', px + 5, py, 2, 5); box(ctx, '#ffe066', px + 3, py + 1, 6, 1);
      break;
    case T.Down:
      // A trapdoor to the cellar, propped open on a ladder.
      plank();
      box(ctx, ink, px + 1, py + 1, TILE - 2, TILE - 2); box(ctx, '#1a1410', px + 2, py + 2, TILE - 4, TILE - 4);
      for (let k = 3; k < TILE - 2; k += 3) box(ctx, '#8a6040', px + 3, py + k, TILE - 6, 1);
      box(ctx, '#6e4a2e', px + 1, py - 2, TILE - 2, 3);
      break;
    case T.Stairs:
      if (b || at(x - 1, y) === T.BWall || at(x + 1, y) === T.BWall && at(x, y + 1) !== T.Road) {
        // A ladder or an outside stair up a wall.
        if (b) plank(); else grass();
        box(ctx, '#5a3c26', px + 2, py - 6, 2, TILE + 6); box(ctx, '#5a3c26', px + TILE - 4, py - 6, 2, TILE + 6);
        for (let k = -5; k < TILE; k += 3) box(ctx, '#8a6040', px + 2, py + k, TILE - 4, 1);
      } else {
        // Broad stone steps (the great stairs).
        for (let k = 0; k < 4; k++) { box(ctx, k % 2 ? stoneTop : stone, px, py + k * 3, TILE, 3); box(ctx, '#00000030', px, py + k * 3 + 2, TILE, 1); }
      }
      break;
    case T.Bridge:
      box(ctx, th.hazard, px, py, TILE, TILE);
      box(ctx, '#7a5434', px, py + 1, TILE, TILE - 2);
      for (let k = 1; k < TILE; k += 3) box(ctx, '#9a6e44', px, py + k, TILE, 2);
      if (at(x - 1, y) !== T.Bridge && at(x - 1, y) !== T.Road) box(ctx, '#4a3020', px, py, 2, TILE);
      if (at(x + 1, y) !== T.Bridge && at(x + 1, y) !== T.Road) box(ctx, '#4a3020', px + TILE - 2, py, 2, TILE);
      break;
    case T.Hedge:
      grass();
      box(ctx, ink, px, py - 3, TILE, TILE + 2);
      box(ctx, '#2c6a34', px + 1, py - 2, TILE - 2, TILE);
      box(ctx, '#3c8a44', px + 2, py - 2, TILE - 5, 4);
      box(ctx, '#1c4a24', px + 1 + (h % 7), py + 3, 2, 2);
      break;
    case T.Flower:
      grass();
      for (let k = 0; k < 3; k++) {
        const fx = px + 1 + ((h >>> (k * 4)) % 9), fy = py + 1 + ((h >>> (k * 4 + 12)) % 9);
        box(ctx, '#2c6a34', fx, fy + 1, 1, 2);
        box(ctx, ['#f4ecd8', '#ffd040', '#e86a8a', '#b48aff'][(h >>> (k * 3 + 20)) % 4], fx - 1, fy - 1, 3, 2);
      }
      break;
    case T.Field:
      box(ctx, '#8a6438', px, py, TILE, TILE);
      for (let k = 1; k < TILE; k += 4) { box(ctx, '#6e4c2a', px, py + k + 2, TILE, 1); box(ctx, '#7cc65a', px + (k % 3) + 1, py + k, 2, 2); box(ctx, '#7cc65a', px + (k % 3) + 6, py + k, 2, 2); }
      break;
    case T.Locked: plank(); break;
  }
}

/** The castle gate at the top of a city: two towers and a portcullis over the stone. */
function castleGate(ctx: Ctx, f: Floor) {
  const d = f.districts?.find(x => x.kind === 'castle');
  if (!d) return;
  let x0 = Infinity, x1 = -1;
  for (let x = 0; x < f.w; x++) if (f.tiles[f.w + x] === T.BWall) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); }
  if (x1 < 0) return;
  const px = x0 * TILE, w = (x1 - x0 + 1) * TILE, cx = px + w / 2;
  box(ctx, ink, px - 1, 0, w + 2, 4 * TILE);
  box(ctx, stone, px, 0, w, 4 * TILE - 1);
  for (let k = 0; k < w; k += 6) box(ctx, stoneTop, px + k, 0, 3, 3);
  for (let r = 4; r < 4 * TILE; r += 6) box(ctx, '#00000022', px, r, w, 1);
  for (const tx of [px - 4, px + w - 14]) {
    box(ctx, ink, tx - 1, -1, 20, 4 * TILE + 2);
    box(ctx, stone, tx, 0, 18, 4 * TILE);
    box(ctx, stoneTop, tx, 0, 18, 4);
    box(ctx, ink, tx + 7, 14, 4, 8); box(ctx, '#ffe9a0', tx + 8, 15, 2, 6);
  }
  box(ctx, ink, cx - 13, 3 * TILE - 22, 26, 22 + 1);
  box(ctx, '#2a2030', cx - 12, 3 * TILE - 21, 24, 21);
  for (let k = -10; k <= 10; k += 4) box(ctx, '#6a6478', cx + k, 3 * TILE - 21, 1, 21);
  for (let k = 3 * TILE - 18; k < 3 * TILE; k += 5) box(ctx, '#6a6478', cx - 12, k, 24, 1);
  box(ctx, '#d84a4a', cx - 3, 4, 6, 10); box(ctx, '#ffe066', cx - 1, 6, 2, 3);
}

/** A building's roof and front wall, drawn over the floor art unless the leader is inside. */
export interface Roof { c: HTMLCanvasElement; x: number; y: number; b: Building }
const ROOF_UP = 20;
export function renderRoofs(f: Floor, seed: number): Roof[] {
  return (f.buildings ?? []).map(b => {
    const w = b.w * TILE, hh = b.h * TILE;
    const c = document.createElement('canvas');
    c.width = w + 2; c.height = hh + ROOF_UP + 1;
    const ctx = c.getContext('2d')!;
    ctx.translate(1, ROOF_UP);
    const roof = b.kind === 'inn' ? '#b8483c' : b.kind === 'shop' ? '#3c6cb8' : b.kind === 'church' ? '#d8d4e8' : b.kind === 'armory' ? '#5a5a6e'
      : b.kind === 'library' ? '#6a4aa8' : b.kind === 'barn' ? '#a83c2c' : ['#c8a03c', '#8a6a4a', '#4a8a6a', '#b86a3c'][ihash(seed, b.x, b.y) % 4];
    const front = Math.min(hh - 8, Math.round(hh * 0.42));
    box(ctx, ink, -1, -1, w + 2, hh + 1);
    for (let k = 0; k < hh - front; k++) box(ctx, k % 3 === 2 ? '#00000030' : roof, 0, k, w, 1);
    box(ctx, '#ffffff30', 0, 0, w, 2);
    box(ctx, '#00000040', 0, hh - front - 2, w, 2);
    const wall = b.kind === 'barn' ? '#8a4a34' : b.kind === 'armory' ? '#a8a4b4' : '#e8dcc0';
    box(ctx, wall, 0, hh - front, w, front);
    box(ctx, '#00000030', 0, hh - front, w, 2);
    const dx = (b.door.x - b.x) * TILE;
    box(ctx, ink, dx + 2, hh - 10, 8, 10);
    box(ctx, b.kind === 'barn' ? '#5a2c20' : '#6e4a2e', dx + 3, hh - 9, 6, 9);
    if (b.locked) { box(ctx, '#c8a050', dx + 4, hh - 6, 4, 3); box(ctx, ink, dx + 5, hh - 5, 2, 1); box(ctx, '#c8a050', dx + 5, hh - 8, 2, 2); }
    else box(ctx, '#ffe066', dx + 7, hh - 5, 1, 1);
    for (let wx = 4; wx < w - 6; wx += 14) if (Math.abs(wx + 2 - (dx + 6)) > 8) { box(ctx, ink, wx, hh - front + 3, 6, 5); box(ctx, '#ffe9a0', wx + 1, hh - front + 4, 4, 3); }
    const sx = w - 9, sy = 2;
    const sign = (draw: () => void) => { box(ctx, ink, sx - 1, sy - 1, 9, 9); box(ctx, '#f4ecd8', sx, sy, 7, 7); draw(); };
    if (b.kind === 'church') {
      box(ctx, ink, (w >> 1) - 3, -12, 6, 13); box(ctx, '#e8e4f0', (w >> 1) - 2, -11, 4, 12);
      box(ctx, '#ffe066', (w >> 1) - 1, -18, 2, 7); box(ctx, '#ffe066', (w >> 1) - 3, -16, 6, 2);
    } else if (b.kind === 'inn') sign(() => { box(ctx, '#c88a3c', sx + 2, sy + 2, 3, 4); box(ctx, '#ffffff', sx + 2, sy + 1, 3, 1); });
    else if (b.kind === 'shop') sign(() => box(ctx, '#ffd040', sx + 2, sy + 2, 3, 3));
    else if (b.kind === 'armory') sign(() => { box(ctx, '#8a94a8', sx + 3, sy + 1, 1, 5); box(ctx, '#c8a050', sx + 1, sy + 4, 5, 1); });
    else if (b.kind === 'library') sign(() => { box(ctx, '#6a4aa8', sx + 1, sy + 2, 5, 4); box(ctx, '#f4ecd8', sx + 3, sy + 2, 1, 4); });
    else if (b.kind === 'house') { box(ctx, ink, w - 10, -6, 5, 8); box(ctx, '#8a5a44', w - 9, -5, 3, 7); }
    return { c, x: b.x * TILE - 1, y: b.y * TILE - ROOF_UP, b };
  });
}

/**
 * The grand castle's furnishings (town-life.ts castleDecor): banners and torch brackets on the walls,
 * the banquet spread, weapon racks, bookshelves, the treasury's gold, the sparring ring, straw dummies,
 * the royal chest and chapel flowers. Torch flames flicker live (world.ts, drawTorchGlow).
 */
function castleArt(ctx: Ctx, f: Floor, seed: number) {
  const BAN = [['#b8343c', '#ffe066'], ['#2c4cb0', '#f4f0e8']];
  // A red runner along the great hall's walls and a rug before the throne.
  const throne = f.rooms!.find(r => r.kind === 'throne');
  if (throne) { const cx = (throne.x + (throne.w >> 1)) * TILE; box(ctx, '#6a1a2a', cx - TILE - 2, throne.y * TILE + 8, 3 * TILE + 4, 2); }
  for (const d of castleDecor(f)) {
    const px = d.at.x * TILE, py = d.at.y * TILE, h = ihash(seed, d.at.x, d.at.y);
    switch (d.kind) {
      case 'banner': {
        const [a, b] = BAN[(d.hue ?? 0) % 2];
        box(ctx, ink, px + 2, py + 1, 8, 13); box(ctx, a, px + 3, py + 2, 6, 10);
        box(ctx, b, px + 5, py + 4, 2, 4); box(ctx, b, px + 4, py + 5, 4, 1);
        box(ctx, ink, px + 3, py + 12, 2, 2); box(ctx, ink, px + 7, py + 12, 2, 2); box(ctx, a, px + 3, py + 12, 1, 1); box(ctx, a, px + 8, py + 12, 1, 1);
        box(ctx, '#c8a050', px + 1, py + 1, 10, 1);
        break;
      }
      case 'torch':
        box(ctx, ink, px + 4, py + 4, 4, 7); box(ctx, '#6e4a2e', px + 5, py + 6, 2, 5);
        break;
      case 'rack':
        box(ctx, '#5a3c26', px + 1, py + 2, TILE - 2, 2); box(ctx, '#5a3c26', px + 1, py + 9, TILE - 2, 2);
        box(ctx, '#c8d0dc', px + 3, py - 2, 1, 11); box(ctx, '#c8a050', px + 2, py + 6, 3, 1);
        box(ctx, '#a8a4b4', px + 7, py - 1, 3, 9); box(ctx, '#8a6040', px + 8, py + 8, 1, 3);
        break;
      case 'shelf':
        box(ctx, '#4a3020', px, py - 4, TILE, TILE + 3);
        for (let k = 0; k < 2; k++) for (let j = 0; j < 5; j++) box(ctx, ['#b8483c', '#3c6cb8', '#c8a03c', '#4a8a4c', '#8a4aa8'][(h >>> (j + k * 5)) % 5], px + 1 + j * 2, py - 3 + k * 6, 2, 5);
        break;
      case 'gold':
        box(ctx, '#00000030', px + 1, py + 8, 10, 3);
        box(ctx, ink, px + 1, py + 5, 10, 6); box(ctx, '#ffd040', px + 2, py + 6, 8, 4); box(ctx, '#fff6a8', px + 3, py + 4, 5, 3); box(ctx, '#c88a20', px + 2, py + 9, 8, 1);
        if (h % 3 === 0) { box(ctx, '#9ff0ff', px + 6, py + 5, 2, 2); }
        break;
      case 'food': {
        // Plates, a roast, goblets and candles along the banquet table.
        box(ctx, '#f4f0e8', px + 1, py + 2, TILE - 2, 1);
        const v = d.hue ?? 0;
        if (v === 0) { box(ctx, '#a8603c', px + 3, py + 1, 6, 4); box(ctx, '#f4f0e8', px + 8, py, 2, 2); }
        else if (v === 1) { box(ctx, '#c8d0dc', px + 2, py + 1, 3, 3); box(ctx, '#d84a3c', px + 7, py + 1, 3, 3); }
        else if (v === 2) { box(ctx, '#f4f0e8', px + 5, py - 3, 2, 5); box(ctx, '#ffe066', px + 5, py - 5, 2, 2); }
        else { box(ctx, '#7cc65a', px + 2, py + 1, 3, 3); box(ctx, '#e8a040', px + 6, py + 1, 4, 3); }
        break;
      }
      case 'ring':
        ctx.globalAlpha = 0.55;
        box(ctx, '#c8b08a', px - 2 * TILE + 4, py - TILE + 4, 5 * TILE - 8, 3 * TILE - 6);
        box(ctx, '#c8b08a', px - 2 * TILE, py - TILE + 8, 5 * TILE, 3 * TILE - 14);
        ctx.globalAlpha = 1;
        for (const [x, y] of [[px - 2 * TILE, py - TILE + 2], [px + 3 * TILE - 2, py - TILE + 2], [px - 2 * TILE, py + 2 * TILE - 4], [px + 3 * TILE - 2, py + 2 * TILE - 4]]) { box(ctx, ink, x - 1, y - 6, 4, 9); box(ctx, '#8a6040', x, y - 5, 2, 7); }
        box(ctx, '#d8c49c', px - 2 * TILE + 2, py - TILE + 1, 5 * TILE - 4, 1);
        break;
      case 'dummy':
        box(ctx, '#00000030', px + 1, py + 9, TILE - 2, 3);
        box(ctx, '#5a3c26', px + 5, py + 1, 2, 10);
        box(ctx, ink, px + 1, py - 4, 10, 9); box(ctx, '#d8c070', px + 2, py - 3, 8, 7);
        box(ctx, ink, px + 3, py - 9, 6, 6); box(ctx, '#e8d890', px + 4, py - 8, 4, 4);
        box(ctx, '#d84a3c', px + 5, py - 1, 2, 2);
        break;
      case 'chest':
        box(ctx, '#00000030', px, py + 9, TILE, 3);
        box(ctx, ink, px, py + 1, TILE, 10); box(ctx, '#8a2a3a', px + 1, py + 2, TILE - 2, 8);
        box(ctx, '#ffd040', px + 1, py + 4, TILE - 2, 1); box(ctx, '#ffd040', px + 5, py + 2, 2, 8); box(ctx, '#fff6a8', px + 5, py + 5, 2, 2);
        break;
      case 'bed':
        // A flower bed in the courtyard (decor only: the party may stroll through it).
        box(ctx, '#4a3424', px - 4, py + 2, TILE * 2, TILE - 3); box(ctx, '#5c9a48', px - 3, py + 3, TILE * 2 - 2, TILE - 5);
        for (let k = 0; k < 6; k++) box(ctx, ['#f4ecd8', '#ffd040', '#e86a8a', '#b48aff'][(h >>> (k * 2)) % 4], px - 2 + k * 4, py + 4 + (k % 2) * 3, 2, 2);
        break;
      case 'flowers':
        box(ctx, '#2c6a34', px + 3, py + 6, 1, 4); box(ctx, '#2c6a34', px + 7, py + 5, 1, 5);
        box(ctx, '#f4ecd8', px + 2, py + 4, 3, 2); box(ctx, '#e86a8a', px + 6, py + 3, 3, 2); box(ctx, ink, px + 2, py + 9, 7, 3); box(ctx, '#8a6040', px + 3, py + 9, 5, 2);
        break;
      case 'coffin':
        box(ctx, '#00000038', px, py + 9, TILE, 3);
        box(ctx, ink, px + 1, py - 2, 10, 13); box(ctx, '#6a5a4a', px + 2, py - 1, 8, 11); box(ctx, '#8a7a64', px + 2, py - 1, 8, 2);
        box(ctx, '#c8c0a8', px + 5, py + 1, 2, 7); box(ctx, '#c8c0a8', px + 3, py + 3, 6, 2);
        break;
      case 'hearth':
        box(ctx, ink, px, py - 6, TILE, 16); box(ctx, '#6a5a58', px + 1, py - 5, TILE - 2, 14);
        box(ctx, '#2a1a14', px + 2, py + 1, TILE - 4, 7); box(ctx, '#ff8a2a', px + 3, py + 4, TILE - 6, 4); box(ctx, '#ffe066', px + 5, py + 5, 2, 2);
        box(ctx, '#3a3a40', px + 3, py - 1, 6, 3);   // the pot
        break;
      case 'hay':
        box(ctx, '#00000030', px, py + 9, TILE, 3);
        box(ctx, ink, px, py, TILE, 11); box(ctx, '#d8b858', px + 1, py + 1, TILE - 2, 9);
        box(ctx, '#b89838', px + 2, py + 3, TILE - 4, 1); box(ctx, '#b89838', px + 3, py + 6, TILE - 6, 1);
        if ((d.hue ?? 0) === 1) { box(ctx, ink, px + 2, py - 7, 8, 8); box(ctx, '#8a5a3a', px + 3, py - 6, 6, 6); box(ctx, '#f4ecd8', px + 4, py - 4, 1, 1); }   // a horse's head over the stall
        break;
      case 'painting': {
        const fr = ['#c8a050', '#8a6040', '#d8d4e8'][(d.hue ?? 0) % 3];
        box(ctx, ink, px + 1, py + 1, 10, 10); box(ctx, fr, px + 2, py + 2, 8, 8);
        box(ctx, ['#3c6cb8', '#4a8a4c', '#8a2a3a', '#5a4a8a', '#c88a3c'][(d.hue ?? 0) % 5], px + 3, py + 3, 6, 6);
        box(ctx, '#e8d4b8', px + 5, py + 4, 2, 2); box(ctx, '#2a2438', px + 4, py + 6, 4, 3);   // a stern ancestor
        break;
      }
      case 'cot':
        box(ctx, ink, px, py, TILE, 11); box(ctx, '#6e4a2e', px + 1, py + 1, TILE - 2, 9);
        box(ctx, '#f4ecd8', px + 2, py + 2, 4, 3); box(ctx, '#3c6cb8', px + 2, py + 5, TILE - 4, 4);
        break;
      case 'stair':
        box(ctx, ink, px - 1, py - 1, TILE + 2, TILE + 2);
        for (let k = 0; k < 4; k++) box(ctx, k % 2 ? '#8c88a0' : '#a8a4bc', px + 1 + k, py + 1 + k * 2, TILE - 2 - k * 2, 2);
        box(ctx, '#14101c', px + 5, py + 9, 2, 2);
        break;
      case 'hedge':
        box(ctx, '#00000030', px, py + 9, TILE, 3);
        box(ctx, ink, px, py - 1, TILE, 11); box(ctx, '#2c6a34', px + 1, py, TILE - 2, 9); box(ctx, '#4a8a3c', px + 2, py, TILE - 5, 3);
        if (h % 3 === 0) box(ctx, '#e86a8a', px + 3 + (h >>> 3) % 5, py + 3, 2, 2);
        break;
      case 'crack':
        // A secret door: a faint seam and a draughty gap in the stones.
        box(ctx, '#00000050', px + 5, py + 3, 1, 8); box(ctx, '#00000050', px + 6, py + 6, 1, 4); box(ctx, '#ffffff22', px + 4, py + 3, 1, 2);
        break;
    }
  }
}
