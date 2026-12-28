// Interior view art (design §2.10): a pre-rendered top-down floor per theme, plus small animated bits.
import { box, ink } from '../art';
import { ihash } from './noise';
import { T, THEMES, type Floor, type Theme } from './interior';
import { decorAt } from './squad';
import { castleArt, castleTile, FLOORS, floorTexture, keepFloors, layFloors, textureSpecks } from './castle-draw';
import { forgeLive, renderForge } from './starforge-draw';
import { castleGate, townArt, townFeatures, townTile, townTree, wearSkin } from './town-draw';
import { HOME_SKIN, skinTheme, type TownSkin } from './town-skin';
export { renderRoofs, renderTowers, type GateTower, type Roof } from './town-draw';

export const TILE = 12;
type Ctx = CanvasRenderingContext2D;

/** Static floor art: walls with a lit top edge, floor speckle, carpet, stairs, throne, counters. Towns: in the look they have outside (`skin`). */
export function renderFloor(f: Floor, theme: Theme, seed: number, decor = false, skin: TownSkin = HOME_SKIN): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = f.w * TILE; c.height = f.h * TILE;
  const ctx = c.getContext('2d')!;
  const th = f.tier ? skinTheme(skin) : THEMES[theme];
  if (f.tier) wearSkin(skin);
  ctx.fillStyle = '#07060c';
  ctx.fillRect(0, 0, c.width, c.height);
  if (theme === 'forge') { renderForge(ctx, f, seed); return c; }
  const at = (x: number, y: number) => x < 0 || y < 0 || x >= f.w || y >= f.h ? T.Wall : f.tiles[y * f.w + x];
  // Towns (town-draw.ts): which building each tile belongs to, and what stands where.
  const town = !!f.tier, art = town ? townArt(f) : null;
  // Big castles: each room its own floor (grass in the bailey and gardens, flagstones, kitchen tiles,
  // dark crypt stone, wooden boards in the library and solar).
  const roomFloor = f.keep ? keepFloors(f) : null;
  // ...laid a room at a time (castle-draw.ts layFloors); the tiles below add the specks and what stands on them.
  const laid = f.keep ? layFloors(ctx, f, theme) : null;
  // Natural caves (landmark-interior.ts): rough rock, no courses, slabs or square corners.
  if (f.hall && (theme === 'cave' || theme === 'ice')) { caveArt(ctx, f, th, seed); return c; }
  for (let y = 0; y < f.h; y++) for (let x = 0; x < f.w; x++) {
    const t = at(x, y), px = x * TILE, py = y * TILE;
    const h = ihash(seed, x, y);
    if (town && t >= T.Bridge || town && (t === T.Door || t === T.Counter || t === T.Down || t === T.Altar)) {
      townTile(ctx, f, art!, t, x, y, px, py, h, at, th.hazard);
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
        box(ctx, town ? (x + y) % 2 ? skin.road : skin.road2 : (x + y) % 2 ? '#c8b08a' : '#bea67e', px, py, TILE, TILE);
        box(ctx, town ? skin.roadDark : '#a08a64', px + (h % 7), py + ((h >>> 3) % 7), 4, 3);
        box(ctx, town ? skin.roadLight : '#d8c49c', px + ((h >>> 6) % 8), py + ((h >>> 9) % 8), 3, 2);
        break;
      case T.Board:
        box(ctx, '#5a3c26', px + 2, py + 6, 2, 6); box(ctx, '#5a3c26', px + 8, py + 6, 2, 6);
        box(ctx, ink, px, py - 1, 12, 9);
        box(ctx, '#8a6040', px + 1, py, 10, 7);
        box(ctx, '#f4ecd8', px + 2, py + 1, 3, 4); box(ctx, '#f4ecd8', px + 6, py + 2, 4, 3);
        break;
      case T.Plank: case T.Rug: case T.Table: case T.Bed: case T.Shelf: case T.Barrel: case T.Hearth: case T.Bench: case T.Rubble: case T.Plinth: case T.MapTable: case T.Lamp:
        hallTile(ctx, t, px, py, h, th, at(x - 1, y), at(x, y - 1), at(x + 1, y), at(x, y + 1));
        break;
      case T.Tree:
        if (town) { townTree(ctx, px, py, h); break; }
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

/**
 * A natural cave: one ragged outline instead of square tiles. Every pixel is floor or rock by its distance to the
 * open tiles, bent by noise; the rock facing the party is a lumpy cliff, the rest falls off into the dark.
 */
function caveArt(ctx: Ctx, f: Floor, th: (typeof THEMES)[Theme], seed: number) {
  const W = f.w * TILE, H = f.h * TILE, FACE = 11;
  const at = (x: number, y: number) => x < 0 || y < 0 || x >= f.w || y >= f.h ? T.Wall : f.tiles[y * f.w + x];
  // Smooth noise on a grid of `s` px, 0..1.
  const noise = (x: number, y: number, s: number, k: number) => {
    const gx = Math.floor(x / s), gy = Math.floor(y / s), fx = x / s - gx, fy = y / s - gy;
    const v = (a: number, b: number) => (ihash(seed + k, a, b) & 1023) / 1023, u = fx * fx * (3 - 2 * fx), w = fy * fy * (3 - 2 * fy);
    return (v(gx, gy) * (1 - u) + v(gx + 1, gy) * u) * (1 - w) + (v(gx, gy + 1) * (1 - u) + v(gx + 1, gy + 1) * u) * w;
  };
  /** How far (px) a pixel is into the rock; 0 on an open tile. */
  const depth = (x: number, y: number) => {
    const tx = Math.floor(x / TILE), ty = Math.floor(y / TILE);
    if (at(tx, ty) !== T.Wall) return 0;
    let best = 99;
    for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) if (at(tx + i, ty + j) !== T.Wall) {
      const dx = Math.max((tx + i) * TILE - x, 0, x - (tx + i) * TILE - TILE + 1), dy = Math.max((ty + j) * TILE - y, 0, y - (ty + j) * TILE - TILE + 1);
      best = Math.min(best, Math.hypot(dx, dy));
    }
    return best;
  };
  // The floor spills a little (0-6 px) into the wall tiles, never the other way: what looks open is open.
  const deep = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) deep[y * W + x] = depth(x, y) - noise(x, y, 7, 1) * 5 - noise(x, y, 3, 2) * 2;
  const open = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H && deep[y * W + x] <= 0;
  const px = (c: string, x: number, y: number) => { ctx.fillStyle = c; ctx.fillRect(x, y, 1, 1); };
  for (let x = 0; x < W; x++) {
    let below = 99;   // px of rock between here and the floor under it
    for (let y = H - 1; y >= 0; y--) {
      const n = noise(x, y, 13, 3), m = noise(x, y, 5, 4), g = ihash(seed, x, y) % 100;
      if (open(x, y)) {
        below = 0;
        px(n > 0.52 ? th.floor2 : th.floor, x, y);
        if (n * 0.6 + m * 0.4 < 0.3) px('#0000002e', x, y);
        if (m > 0.8) px('#ffffff0c', x, y);
        if (g === 0) px('#ffffff1c', x, y); else if (g === 1) px('#00000040', x, y);
        // The shadow at the foot of the rock.
        const up = open(x, y - 1) ? open(x, y - 3) ? open(x, y - 5) ? 0 : 1 : 2 : 3;
        if (up) px(up === 3 ? '#00000078' : up === 2 ? '#00000050' : '#00000028', x, y);
        if (!open(x - 1, y) || !open(x + 1, y) || !open(x, y + 1)) px('#00000060', x, y);
        continue;
      }
      below++;
      const face = FACE - 3 + noise(x, 0, 6, 5) * 6, d = deep[y * W + x];
      if (below <= face) {
        // The cliff: upright lumps and cracks, lighter to the top, black where it meets the floor.
        const lump = noise(x, y * 0.45, 5, 6), crack = Math.abs(noise(x, y * 0.35, 9, 7) - 0.5) < 0.035;
        px(th.wall, x, y);
        if (lump > 0.6) px('#ffffff16', x, y); else if (lump < 0.36) px('#00000034', x, y);
        if (crack) px('#00000058', x, y);
        if (below <= 1) px('#00000088', x, y); else if (below < 4) px('#00000030', x, y);
      } else if (below <= face + 2) px(th.top, x, y);
      else if (d < 17) {
        // The rock from above: broken boulders going dark.
        const c = noise(x, y, 8, 8), e = noise(x + 2, y + 2, 8, 8);
        px(th.wall, x, y);
        if (c > e + 0.05) px('#ffffff14', x, y); else if (e > c + 0.05) px('#00000040', x, y);
        ctx.globalAlpha = Math.min(1, Math.max(0, (d - 2) / 14)); px('#07060c', x, y); ctx.globalAlpha = 1;
      }
    }
  }
  const ice = th.accent === THEMES.ice.accent;
  for (let y = 0; y < f.h; y++) for (let x = 0; x < f.w; x++) {
    const t = at(x, y), X = x * TILE, Y = y * TILE, h = ihash(seed, x, y);
    if (t === T.Up) {
      // Daylight at the mouth.
      ctx.globalAlpha = 0.16; box(ctx, '#fff2c8', X - 7, Y - 12, 26, 24); ctx.globalAlpha = 0.3; box(ctx, '#fff2c8', X - 2, Y - 5, 16, 17); ctx.globalAlpha = 1;
      box(ctx, '#fff8dc', X + 1, Y + 5, 10, 7);
    } else if (t === T.Pillar) {
      // A stalagmite.
      box(ctx, '#00000048', X, Y + 8, 12, 4);
      for (let k = 0; k < 16; k++) { const w = 1 + Math.round(k * 0.55 + ((h >>> k) & 1)); box(ctx, ink, X + 5 - (w >> 1), Y - 6 + k, w + 2, 1); box(ctx, th.wall, X + 6 - (w >> 1), Y - 6 + k, w, 1); box(ctx, th.top, X + 6 - (w >> 1), Y - 6 + k, Math.max(1, w >> 1), 1); }
    } else if (t === T.Plinth || t === T.MapTable || t === T.Altar) {
      // A flat boulder; a torn map lies on it, or glowing crystals stand on it.
      box(ctx, '#00000048', X, Y + 9, 13, 3); box(ctx, ink, X + 1, Y + 2, 10, 9); box(ctx, ink, X, Y + 4, 12, 6);
      box(ctx, th.wall, X + 1, Y + 4, 10, 6); box(ctx, th.top, X + 2, Y + 3, 8, 3); box(ctx, th.top, X + 1, Y + 4, 7, 2); box(ctx, '#00000040', X + 7, Y + 7, 1, 3);
      if (t === T.MapTable) { box(ctx, ink, X + 1, Y, 10, 7); box(ctx, '#f0dfae', X + 2, Y + 1, 8, 5); box(ctx, '#c8a86a', X + 2, Y + 5, 5, 1); box(ctx, '#5a94b8', X + 2, Y + 1, 2, 2); box(ctx, '#7a5a34', X + 5, Y + 4, 1, 1); box(ctx, '#7a5a34', X + 6, Y + 3, 1, 1); box(ctx, '#d83a3a', X + 8, Y + 2, 1, 1); }
      if (t === T.Altar) for (const [cx, ch] of [[2, 6], [5, 10], [8, 5]]) { box(ctx, ink, X + cx - 1, Y + 4 - ch, 4, ch + 1); box(ctx, th.accent, X + cx, Y + 5 - ch, 2, ch); box(ctx, '#ffffff', X + cx, Y + 5 - ch, 1, 2); }
    } else if (t === T.Rubble || t === T.Lamp) hallTile(ctx, t, X, Y, h, th, 0, 0, 0, 0);
    else if (t === T.Floor && h % 11 === 0) {
      // Loose stones; now and then glowing mushrooms (ice: a shard).
      if (h % 3) { box(ctx, '#00000040', X + 3, Y + 7, 6, 2); box(ctx, th.wall, X + 3, Y + 5, 4, 3); box(ctx, th.top, X + 3, Y + 5, 3, 1); box(ctx, th.wall, X + 7, Y + 7, 2, 1); }
      else if (ice) { box(ctx, th.top, X + 4, Y + 2, 2, 7); box(ctx, th.accent, X + 4, Y + 2, 1, 5); box(ctx, th.top, X + 7, Y + 5, 1, 4); }
      else { ctx.globalAlpha = 0.14; box(ctx, '#7af0c0', X, Y, 12, 11); ctx.globalAlpha = 1; box(ctx, '#d8d0b8', X + 4, Y + 5, 1, 4); box(ctx, '#58c8a0', X + 2, Y + 3, 5, 2); box(ctx, '#a8f8d8', X + 3, Y + 3, 2, 1); box(ctx, '#d8d0b8', X + 8, Y + 7, 1, 2); box(ctx, '#58c8a0', X + 7, Y + 6, 3, 1); }
    }
  }
}

/** Furniture inside landmarks (landmark-interior.ts), in the theme's own stone and wood; `l, u, r, d` are the tiles beside it. */
function hallTile(ctx: Ctx, t: number, px: number, py: number, h: number, th: (typeof THEMES)[Theme], l: number, u: number, r: number, d: number) {
  const shade = () => box(ctx, '#00000038', px + 1, py + 9, 11, 3);
  switch (t) {
    case T.Plank:
      box(ctx, '#00000026', px, py + 3, TILE, 1); box(ctx, '#00000026', px, py + 9, TILE, 1);
      box(ctx, '#00000026', px + (h % 2 ? 4 : 9), py + 4, 1, 5);
      break;
    case T.Rug:
      box(ctx, '#7a3046', px, py, TILE, TILE); box(ctx, '#94425a', px + 3, py + 3, 6, 6); box(ctx, '#d8b060', px + 5, py + 5, 2, 2);
      if (l !== T.Rug) box(ctx, '#d8b060', px, py, 1, TILE);
      if (r !== T.Rug) box(ctx, '#d8b060', px + TILE - 1, py, 1, TILE);
      if (u !== T.Rug) box(ctx, '#d8b060', px, py, TILE, 1);
      if (d !== T.Rug) box(ctx, '#d8b060', px, py + TILE - 1, TILE, 1);
      break;
    case T.Table: case T.MapTable:
      shade();
      box(ctx, ink, px, py + 1, 12, 8); box(ctx, '#8a6040', px + 1, py + 2, 10, 5); box(ctx, '#a87a50', px + 1, py + 2, 10, 1);
      box(ctx, '#5a3c26', px + 1, py + 8, 2, 3); box(ctx, '#5a3c26', px + 9, py + 8, 2, 3);
      if (t === T.Table) { box(ctx, '#d8d4e8', px + 3, py + 3, 3, 2); box(ctx, '#c88a3c', px + 8, py + 2, 2, 3); break; }
      // A torn map: coast, a dotted way and a red cross.
      box(ctx, ink, px + 1, py, 10, 7); box(ctx, '#f0dfae', px + 2, py + 1, 8, 5); box(ctx, '#c8a86a', px + 2, py + 5, 5, 1);
      box(ctx, '#5a94b8', px + 2, py + 1, 2, 2); box(ctx, '#7a5a34', px + 5, py + 4, 1, 1); box(ctx, '#7a5a34', px + 6, py + 3, 1, 1); box(ctx, '#d83a3a', px + 8, py + 2, 1, 1);
      break;
    case T.Bed:
      shade();
      box(ctx, ink, px + 1, py - 3, 10, 14); box(ctx, '#7a5432', px + 2, py - 2, 8, 2); box(ctx, '#f4ecd8', px + 2, py, 8, 3); box(ctx, '#4a6aa8', px + 2, py + 3, 8, 7); box(ctx, '#6a8ac8', px + 2, py + 3, 8, 1);
      break;
    case T.Shelf:
      box(ctx, ink, px, py - 7, 12, 17); box(ctx, '#6e4a2e', px + 1, py - 6, 10, 15);
      for (let k = 0; k < 3; k++) {
        box(ctx, '#2c1c12', px + 2, py - 5 + k * 5, 8, 4);
        for (let b = 0; b < 4; b++) if ((h >>> (k * 4 + b)) % 5) box(ctx, ['#b8483c', '#3c6cb8', '#c8a03c', '#4a8a4c', '#d8d4e8'][(h >>> (k * 3 + b * 2)) % 5], px + 2 + b * 2, py - 4 + k * 5, 1 + (b % 2), 3);
      }
      break;
    case T.Barrel:
      shade();
      box(ctx, ink, px + 2, py - 1, 8, 12); box(ctx, '#8a5c34', px + 3, py, 6, 10); box(ctx, '#a87444', px + 4, py, 2, 10);
      box(ctx, '#5c5c6c', px + 2, py + 2, 8, 1); box(ctx, '#5c5c6c', px + 2, py + 7, 8, 1);
      break;
    case T.Hearth:
      box(ctx, ink, px, py - 6, 12, 17); box(ctx, th.top, px + 1, py - 5, 10, 4); box(ctx, th.wall, px + 1, py - 1, 10, 11);
      box(ctx, '#140c10', px + 3, py + 1, 6, 8); box(ctx, '#c8501c', px + 3, py + 5, 6, 4); box(ctx, '#ffb040', px + 4, py + 4, 4, 4); box(ctx, '#ffe9a0', px + 5, py + 6, 2, 2);
      break;
    case T.Bench:
      box(ctx, '#00000038', px, py + 8, 12, 3); box(ctx, ink, px, py + 3, 12, 6); box(ctx, '#8a6040', px + 1, py + 4, 10, 2); box(ctx, '#5a3c26', px + 1, py + 6, 2, 2); box(ctx, '#5a3c26', px + 9, py + 6, 2, 2);
      break;
    case T.Rubble:
      box(ctx, '#00000038', px + 1, py + 8, 10, 3);
      box(ctx, ink, px + 1, py + 3, 7, 7); box(ctx, th.wall, px + 2, py + 4, 5, 5); box(ctx, th.top, px + 2, py + 4, 4, 2);
      box(ctx, ink, px + 6, py + 6, 5, 4); box(ctx, th.top, px + 7, py + 7, 3, 2);
      break;
    case T.Plinth:
      box(ctx, '#00000040', px, py + 9, 12, 3); box(ctx, ink, px, py + 4, 12, 7); box(ctx, th.wall, px + 1, py + 7, 10, 3); box(ctx, th.top, px + 1, py + 5, 10, 3); box(ctx, '#ffffff28', px + 1, py + 5, 10, 1);
      break;
    case T.Lamp:   // the stand; drawLamp lights it once the room is seen
      box(ctx, '#00000038', px + 3, py + 9, 7, 2); box(ctx, ink, px + 4, py - 2, 4, 12); box(ctx, '#a8803c', px + 5, py - 1, 2, 10); box(ctx, ink, px + 2, py + 8, 8, 3); box(ctx, '#c8a050', px + 3, py + 9, 6, 1);
      box(ctx, ink, px + 3, py - 7, 6, 6); box(ctx, '#4a4450', px + 4, py - 6, 4, 4);
      break;
  }
}

/** A lamp lit in a room the party has looked round. */
export function drawLamp(ctx: Ctx, px: number, py: number, clock: number) {
  const k = Math.floor(clock * 7 + px) % 3;
  ctx.globalAlpha = 0.13; box(ctx, '#ffc860', px - 11, py - 16, 34, 30); box(ctx, '#ffd880', px - 5, py - 12, 22, 20); ctx.globalAlpha = 1;
  box(ctx, '#ffb040', px + 4, py - 6, 4, 4); box(ctx, '#fff2b8', px + 5, py - 6 + (k === 1 ? 1 : 0), 2, 3);
}

/** Animated tiles drawn over the static floor: hazards shimmer, the portal swirls. */
export function drawLive(ctx: Ctx, f: Floor, theme: Theme, ox: number, oy: number, clock: number, x0: number, y0: number, x1: number, y1: number, skin: TownSkin = HOME_SKIN) {
  if (theme === 'forge') { forgeLive(ctx, f, ox, oy, clock, x0, y0, x1, y1); return; }
  const th = f.tier ? skinTheme(skin) : THEMES[theme];
  for (let y = Math.max(0, y0); y <= Math.min(f.h - 1, y1); y++) for (let x = Math.max(0, x0); x <= Math.min(f.w - 1, x1); x++) {
    const t = f.tiles[y * f.w + x], px = ox + x * TILE, py = oy + y * TILE;
    if (t === T.Hazard && f.tier) {
      // Town water (river, harbour, well, fountain): whole tiles so a river reads as one stream.
      box(ctx, th.hazard, px, py, TILE, TILE);
      const k = Math.floor(clock * 2 + x * 0.7 + y * 1.3) % 4;
      box(ctx, '#ffffff38', px + 1 + k * 2, py + 3 + (k % 2) * 5, 4, 1);
      if (f.tiles[(y - 1) * f.w + x] !== T.Hazard && f.tiles[(y - 1) * f.w + x] !== T.Bridge) box(ctx, '#00000040', px, py, TILE, 2);
    } else if (t === T.Hazard && f.hall && (theme === 'cave' || theme === 'ice')) {
      // A still pool in the rock.
      box(ctx, '#00000060', px + 1, py + 2, 11, 9); box(ctx, '#00000060', px + 3, py + 1, 7, 11);
      box(ctx, th.hazard, px + 2, py + 3, 9, 7); box(ctx, th.hazard, px + 4, py + 2, 5, 9);
      box(ctx, '#ffffff38', px + 3 + Math.floor(clock * 2 + x * 1.7 + y) % 4, py + 5, 3, 1);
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
