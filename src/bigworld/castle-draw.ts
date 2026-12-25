// How the inside of a castle is drawn (castle-plan.ts lays it out; interior-draw.ts renderFloor calls in here):
// each room's floor, the castle-only tiles (lawns, pools, bars, steps, doors, hedges, a tree per style) and the
// furniture, wall hangings and things to do (town-life.ts castleDecor). All static: drawn once into the floor art.
import { box, ink } from '../art';
import { ihash } from './noise';
import { T, THEMES, type Floor, type Theme } from './interior';
import { castleDecor, type Decor, type DecorKind, type RoomKind } from './town-life';
import type { CastleStyle } from './castle-gen';

const TILE = 12;
type Ctx = CanvasRenderingContext2D;

// ---- floors ---------------------------------------------------------------------------------------

export type FloorTex = 'grass' | 'flag' | 'board' | 'plain' | 'check' | 'sand' | 'snow' | 'straw';
/** Floor looks by index (keepFloors): two shades and a texture. 0 = the theme's own floor. */
export const FLOORS: ([string, string, FloorTex] | null)[] = [
  null,
  ['#5c9a48', '#64a24e', 'grass'],      // 1 the wards, gardens
  ['#8a5a3c', '#925f40', 'flag'],       // 2 kitchen tiles
  ['#24222c', '#2a2834', 'flag'],       // 3 crypt, dungeon
  ['#5a3c28', '#62442e', 'board'],      // 4 library, solar, barracks
  ['#4a4a66', '#525270', 'flag'],       // 5 chapel
  ['#7a6a4a', '#82704e', 'straw'],      // 6 stables (straw)
  ['#d8c088', '#dcc690', 'sand'],       // 7 sand: the wards
  ['#dfe8f2', '#e8f0f8', 'snow'],       // 8 ice: the wards
  ['#3e5e40', '#446646', 'grass'],      // 9 dark: the wards (dull grass)
  ['#d0ccdc', '#aaa6bc', 'check'],      // 10 marble: ballroom, baths
  ['#34303e', '#3a3644', 'flag'],       // 11 the undercroft, cellars
  ['#8e8a9c', '#96929f', 'flag'],       // 12 the wall-walks
  ['#6a5a48', '#70604c', 'plain'],      // 13 beaten earth: forge, kennels, menagerie
  ['#3a5a7a', '#40607f', 'check'],      // 14 blue tiles: bathhouse, hot spring, laundry
  ['#44362a', '#4a3b2e', 'board'],      // 15 a dark quay (the smugglers' dock)
  ['#32284a', '#382e52', 'flag'],       // 16 the wizard's tower, the observatory, the summoning chamber
  ['#c8a870', '#cfae76', 'flag'],       // 17 sandstone paving (sun court, cloister in sand)
  ['#46684a', '#4c6e50', 'grass'],      // 18 moss (the heart-tree's hall)
  ['#6a2a36', '#70303c', 'plain'],      // 19 a carpeted room (bedchamber, nursery)
  ['#9a96a8', '#a29eae', 'flag'],       // 20 pale paving (cloister)
  ['#70543a', '#785a3e', 'board'],      // 21 pale boards (guest rooms, music room, servants)
];
const GROUND: Record<CastleStyle, number> = { stone: 1, sand: 7, ice: 8, elven: 1, dark: 9, sea: 1 };
const KIND_FLOOR: Partial<Record<RoomKind, number>> = {
  kitchen: 2, pantry: 2, crypt: 3, dungeon: 3, secret: 3, oubliette: 3, tomb: 3, ossuary: 3, library: 4, solar: 4, barracks: 4, scriptorium: 4, 'map-room': 4, 'war-room': 4, 'guard-room': 4,
  chapel: 5, shrine: 5, stables: 6, mews: 6, ballroom: 10, bathhouse: 14, 'hot-spring': 14, laundry: 14, undercroft: 11, 'wine-cellar': 11, cistern: 11, vault: 11, storeroom: 11, rampart: 12,
  forge: 13, kennels: 13, menagerie: 13, 'well-room': 13, 'smugglers-dock': 15, 'wizard-tower': 16, observatory: 16, 'summoning-circle': 16, 'sun-court': 17, 'heart-tree': 18,
  bedchamber: 19, nursery: 19, cloister: 20, 'guest-rooms': 21, 'music-room': 21, 'servants-hall': 21, 'trophy-hall': 21, laboratory: 2, 'spice-store': 21, 'round-table': 20,
};
const OUTDOOR: RoomKind[] = ['courtyard', 'garden', 'hedge-maze', 'ice-garden', 'moon-pool', 'tiltyard', 'greenhouse', 'aviary'];
const floorOf = (kind: RoomKind, style: CastleStyle) => OUTDOOR.includes(kind) ? GROUND[style] : kind === 'cloister' && style === 'sand' ? 17 : KIND_FLOOR[kind] ?? 0;
/** Each cell's floor look (index into FLOORS), by the room it is in (later rooms lie on top of earlier ones). */
export function keepFloors(f: Floor) {
  const out = new Uint8Array(f.w * f.h);
  const style = f.keep?.style ?? 'stone';
  for (const r of f.rooms ?? []) {
    const k = floorOf(r.kind, style);
    for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) out[y * f.w + x] = k;
  }
  return out;
}
/** The part of a floor's texture that repeats every two tiles (joints, boards, tile edges). */
function textureLines(ctx: Ctx, tex: FloorTex, px: number, py: number, y: number) {
  switch (tex) {
    case 'flag': box(ctx, '#00000018', px, py + TILE - 1, TILE, 1); box(ctx, '#00000018', px + ((y % 2) ? 5 : 11), py, 1, TILE); break;
    case 'board': box(ctx, '#00000020', px, py + 3, TILE, 1); box(ctx, '#00000020', px, py + 8, TILE, 1); break;
    case 'check': box(ctx, '#ffffff14', px, py, TILE, 1); box(ctx, '#00000020', px, py + TILE - 1, TILE, 1); break;
    case 'straw': box(ctx, '#00000018', px, py + 5, TILE, 1); break;
  }
}
/** The part that differs from tile to tile (tufts, grains, knots), by the tile's hash. */
export function textureSpecks(ctx: Ctx, tex: FloorTex, px: number, py: number, h: number) {
  switch (tex) {
    case 'grass': if (h % 3 === 0) box(ctx, '#00000022', px + (h >>> 4) % 10, py + (h >>> 8) % 9, 1, 2); if (h % 7 === 0) box(ctx, '#ffffff18', px + (h >>> 5) % 10, py + (h >>> 9) % 9, 1, 2); break;
    case 'board': if (h % 4 === 0) box(ctx, '#00000020', px + (h >>> 4) % 10, py + 4, 1, 4); break;
    case 'sand': if (h % 3 === 0) box(ctx, '#00000014', px + (h >>> 4) % 10, py + (h >>> 8) % 10, 2, 1); if (h % 5 === 0) box(ctx, '#ffffff30', px + (h >>> 6) % 10, py + (h >>> 10) % 10, 2, 1); break;
    case 'snow': if (h % 4 === 0) box(ctx, '#9ab8d4', px + (h >>> 4) % 10, py + (h >>> 8) % 10, 2, 1); if (h % 6 === 0) box(ctx, '#ffffff', px + (h >>> 6) % 10, py + (h >>> 10) % 10, 2, 2); break;
    case 'straw': if (h % 2 === 0) box(ctx, '#d8b858', px + (h >>> 4) % 9, py + (h >>> 8) % 10, 3, 1); break;
  }
}
/** The texture over a floor cell's two shades (a cell no room's floor was laid under). */
export function floorTexture(ctx: Ctx, tex: FloorTex, px: number, py: number, _x: number, y: number, h: number) {
  textureLines(ctx, tex, px, py, y);
  textureSpecks(ctx, tex, px, py, h);
}
/**
 * Lay every room's floor in one piece: its two shades and repeating texture as a pattern two tiles square, one fill
 * a room (a keep has some 7000 tiles; tile by tile this was half the drawing). Returns which cells are laid: for
 * those renderFloor adds only the specks and what stands on the tile.
 */
export function layFloors(ctx: Ctx, f: Floor, theme: Theme): Uint8Array {
  const laid = new Uint8Array(f.w * f.h), th = THEMES[theme], style = f.keep?.style ?? 'stone';
  const pats = new Map<number, CanvasPattern | null>();
  const pattern = (k: number) => {
    if (pats.has(k)) return pats.get(k)!;
    const c = document.createElement('canvas');
    c.width = c.height = 2 * TILE;
    const pc = c.getContext('2d')!, fl = FLOORS[k];
    for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) {
      box(pc, fl ? ((x + y) % 2 ? fl[0] : fl[1]) : (x + y) % 2 ? th.floor : th.floor2, x * TILE, y * TILE, TILE, TILE);
      if (fl) textureLines(pc, fl[2], x * TILE, y * TILE, y);
    }
    const p = ctx.createPattern(c, 'repeat');
    pats.set(k, p);
    return p;
  };
  for (const r of f.rooms ?? []) {
    const p = pattern(floorOf(r.kind, style));
    if (!p) continue;
    ctx.fillStyle = p;
    ctx.fillRect(r.x * TILE, r.y * TILE, r.w * TILE, r.h * TILE);
    for (let y = r.y; y < r.y + r.h; y++) laid.fill(1, y * f.w + r.x, y * f.w + r.x + r.w);
  }
  return laid;
}

// ---- tiles ----------------------------------------------------------------------------------------

const LAWN: Record<CastleStyle, [string, string]> = {
  stone: ['#5c9a48', '#64a24e'], sand: ['#8aa850', '#92b058'], ice: ['#eef4fa', '#e2ecf6'], elven: ['#4ea858', '#58b262'], dark: ['#3e5e40', '#446646'], sea: ['#5aa066', '#62a86e'],
};
const WATER: Record<CastleStyle, [string, string]> = {
  stone: ['#3a78b8', '#5a98d0'], sand: ['#2a98b0', '#5ac0d0'], ice: ['#a8d8f0', '#e0f4ff'], elven: ['#3a8a9a', '#7ad0c8'], dark: ['#2a2a4a', '#4a4a7a'], sea: ['#1c6a8a', '#3cb0c0'],
};
const FLOWERS = ['#f4ecd8', '#ffd040', '#e86a8a', '#b48aff'];

/**
 * Castle-only tiles, drawn over the room's floor. Returns true when the tile is done (renderFloor draws nothing more
 * for it), false to let the shared tiles (carpet, pillar, counter, throne...) be drawn as usual.
 */
export function castleTile(ctx: Ctx, f: Floor, t: number, x: number, y: number, px: number, py: number, h: number, at: (x: number, y: number) => number, theme: Theme): boolean {
  const style = f.keep?.style ?? 'stone', th = THEMES[theme];
  const lawn = () => {
    const [a, b] = LAWN[style];
    box(ctx, (x + y) % 2 ? a : b, px, py, TILE, TILE);
    if (style === 'ice') { if (h % 4 === 0) box(ctx, '#9ab8d4', px + (h >>> 4) % 10, py + (h >>> 8) % 10, 2, 1); }
    else { if (h % 3 === 0) box(ctx, '#00000024', px + (h >>> 4) % 10, py + (h >>> 8) % 9, 1, 2); if (h % 5 === 0) box(ctx, '#ffffff20', px + (h >>> 6) % 10, py + (h >>> 10) % 9, 1, 2); }
  };
  switch (t) {
    case T.KProp: return true;
    case T.Grass: lawn(); return true;
    case T.Flower:
      lawn();
      for (let k = 0; k < 3; k++) {
        const fx = px + 1 + ((h >>> (k * 4)) % 9), fy = py + 1 + ((h >>> (k * 4 + 12)) % 9);
        box(ctx, style === 'ice' ? '#7aa8c8' : '#2c6a34', fx, fy + 1, 1, 2);
        box(ctx, style === 'ice' ? ['#c8ecff', '#ffffff', '#9fd0f0', '#d8c8ff'][(h >>> (k * 3 + 20)) % 4] : style === 'dark' ? ['#8a4aa8', '#c83a4a', '#d8d0e8', '#6a5aa8'][(h >>> (k * 3 + 20)) % 4] : FLOWERS[(h >>> (k * 3 + 20)) % 4], fx - 1, fy - 1, 3, 2);
      }
      return true;
    case T.Hedge: {
      const [dk, md, lt] = style === 'ice' ? ['#5a8a9a', '#8ab8c8', '#e8f4ff'] : style === 'dark' ? ['#1c2e24', '#2c4a34', '#3a5c40'] : style === 'sand' ? ['#4a6a2c', '#6a8a3c', '#8aa850'] : ['#1c4a24', '#2c6a34', '#3c8a44'];
      box(ctx, '#00000030', px, py + 9, TILE, 3);
      box(ctx, ink, px, py - 3, TILE, TILE + 2);
      box(ctx, md, px + 1, py - 2, TILE - 2, TILE);
      box(ctx, lt, px + 2, py - 2, TILE - 5, 3);
      box(ctx, dk, px + 1 + (h % 7), py + 3, 2, 2); box(ctx, dk, px + 1 + ((h >>> 3) % 8), py + 6, 2, 1);
      if (h % 5 === 0 && style !== 'ice') box(ctx, style === 'dark' ? '#c83a4a' : '#e86a8a', px + 3 + (h >>> 3) % 5, py + 1, 2, 2);
      return true;
    }
    case T.Pool: {
      const [a, b] = WATER[style];
      box(ctx, a, px, py, TILE, TILE);
      if (at(x, y - 1) !== T.Pool) { box(ctx, '#00000050', px, py, TILE, 3); box(ctx, th.top, px, py, TILE, 1); }
      if (at(x - 1, y) !== T.Pool) box(ctx, '#00000030', px, py, 1, TILE);
      if (at(x + 1, y) !== T.Pool) box(ctx, '#00000030', px + TILE - 1, py, 1, TILE);
      if (at(x, y + 1) !== T.Pool) box(ctx, '#ffffff30', px, py + TILE - 1, TILE, 1);
      box(ctx, b, px + 2 + (h % 6), py + 4 + ((h >>> 3) % 5), 3, 1);
      if (style === 'ice') { box(ctx, '#ffffff', px + 1 + (h >>> 5) % 8, py + 6 + (h >>> 8) % 4, 4, 1); box(ctx, '#7ab0d0', px + 3 + (h >>> 6) % 6, py + 3, 1, 5); }
      return true;
    }
    case T.Bars:
      box(ctx, '#00000030', px, py + 10, TILE, 2);
      for (let k = 1; k < TILE; k += 3) { box(ctx, ink, px + k - 1, py - 7, 3, 18); box(ctx, '#8a8698', px + k, py - 6, 1, 16); }
      box(ctx, ink, px, py - 8, TILE, 3); box(ctx, '#6a6478', px, py - 7, TILE, 1);
      box(ctx, ink, px, py + 7, TILE, 3); box(ctx, '#6a6478', px, py + 8, TILE, 1);
      return true;
    case T.Stairs: {
      // Steps through a wall (up to the wall-walk, down to the cellar): across the way through.
      const ns = at(x - 1, y) === T.Wall || at(x + 1, y) === T.Wall;
      for (let k = 0; k < 4; k++) {
        if (ns) { box(ctx, k % 2 ? th.top : th.wall, px, py + k * 3, TILE, 3); box(ctx, '#00000040', px, py + k * 3 + 2, TILE, 1); }
        else { box(ctx, k % 2 ? th.top : th.wall, px + k * 3, py, 3, TILE); box(ctx, '#00000040', px + k * 3 + 2, py, 1, TILE); }
      }
      if (ns) { box(ctx, ink, px, py, 1, TILE); box(ctx, ink, px + TILE - 1, py, 1, TILE); } else { box(ctx, ink, px, py, TILE, 1); box(ctx, ink, px, py + TILE - 1, TILE, 1); }
      return true;
    }
    case T.Door: {
      // An open doorway: the floor runs through; a worn sill, the jambs, and the door leaf swung back against the wall.
      const ns = at(x, y - 1) !== T.Wall && at(x, y + 1) !== T.Wall;
      box(ctx, '#00000018', px, py, TILE, TILE);
      if (ns) {
        const l = at(x - 1, y) === T.Wall, r = at(x + 1, y) === T.Wall;
        box(ctx, '#00000030', px, py, TILE, 1); box(ctx, '#00000030', px, py + TILE - 1, TILE, 1);
        if (l) { box(ctx, ink, px, py - 2, 3, TILE + 2); box(ctx, '#6e4a2e', px, py - 1, 2, TILE); box(ctx, '#8a6040', px, py - 1, 1, TILE); box(ctx, '#ffe066', px + 1, py + 5, 1, 1); }
        if (r) { box(ctx, ink, px + TILE - 2, py - 2, 2, TILE + 2); box(ctx, th.wall, px + TILE - 1, py - 1, 1, TILE); }
      } else {
        box(ctx, '#00000030', px, py, 1, TILE); box(ctx, '#00000030', px + TILE - 1, py, 1, TILE);
        box(ctx, ink, px, py - 1, TILE, 4); box(ctx, '#6e4a2e', px + 1, py, TILE - 2, 2); box(ctx, '#8a6040', px + 1, py, TILE - 2, 1); box(ctx, '#ffe066', px + 8, py + 1, 1, 1);
      }
      return true;
    }
    case T.Locked: {
      // A shut, iron-bound door (the lock is drawn by the decor).
      box(ctx, ink, px, py - 4, TILE, TILE + 4);
      box(ctx, '#5a3c26', px + 1, py - 3, TILE - 2, TILE + 2); box(ctx, '#6e4a2e', px + 2, py - 3, 3, TILE + 2); box(ctx, '#6e4a2e', px + 7, py - 3, 3, TILE + 2);
      box(ctx, '#3a3a44', px + 1, py - 1, TILE - 2, 2); box(ctx, '#3a3a44', px + 1, py + 6, TILE - 2, 2);
      return true;
    }
    case T.Tree: {
      if (style === 'stone') return false;
      box(ctx, '#00000030', px + 1, py + 9, 10, 3);
      if (style === 'sand') palm(ctx, px, py);
      else if (style === 'ice') pine(ctx, px, py, true);
      else if (style === 'sea') pine(ctx, px, py, false);
      else if (style === 'dark') {
        box(ctx, ink, px + 4, py - 6, 4, 17); box(ctx, '#3a2e34', px + 5, py - 5, 2, 15);
        box(ctx, ink, px + 1, py - 4, 4, 2); box(ctx, ink, px + 7, py - 7, 4, 2); box(ctx, '#3a2e34', px + 2, py - 4, 3, 1); box(ctx, '#3a2e34', px + 7, py - 7, 3, 1); box(ctx, ink, px + 1, py - 7, 1, 3); box(ctx, ink, px + 10, py - 10, 1, 3);
      } else {
        // Elven: a silver-barked tree with a pale crown.
        box(ctx, '#d8d4e0', px + 5, py + 4, 2, 7);
        box(ctx, ink, px, py - 6, 12, 12); box(ctx, '#6ac88a', px + 1, py - 5, 10, 10); box(ctx, '#a8e8b8', px + 2, py - 5, 6, 4); box(ctx, '#fff6c2', px + 3 + (h % 5), py - 1, 1, 1); box(ctx, '#fff6c2', px + 2 + ((h >>> 3) % 6), py + 2, 1, 1);
      }
      return true;
    }
  }
  return false;
}
function palm(ctx: Ctx, px: number, py: number) {
  box(ctx, ink, px + 4, py - 4, 4, 15); box(ctx, '#9a7a4a', px + 5, py - 3, 2, 13); box(ctx, '#7a5c34', px + 5, py, 2, 1); box(ctx, '#7a5c34', px + 5, py + 4, 2, 1);
  box(ctx, ink, px - 1, py - 8, 14, 5); box(ctx, '#3c9a4c', px, py - 7, 12, 3); box(ctx, '#6cc060', px + 1, py - 7, 4, 1); box(ctx, '#6cc060', px + 7, py - 7, 4, 1);
  box(ctx, ink, px + 3, py - 11, 6, 4); box(ctx, '#3c9a4c', px + 4, py - 10, 4, 3); box(ctx, '#2c7a3c', px, py - 5, 2, 2); box(ctx, '#2c7a3c', px + 10, py - 5, 2, 2);
}
function pine(ctx: Ctx, px: number, py: number, snow: boolean) {
  box(ctx, '#5a3c26', px + 5, py + 6, 2, 5);
  for (let k = 0; k < 4; k++) { const w = 4 + k * 2; box(ctx, ink, px + 6 - (w >> 1) - 1, py - 9 + k * 4, w + 2, 5); box(ctx, '#2c6a4a', px + 6 - (w >> 1), py - 8 + k * 4, w, 4); box(ctx, snow ? '#f4faff' : '#4a8a5c', px + 6 - (w >> 1), py - 8 + k * 4, w - 1, 1); }
}

// ---- furniture, wall hangings, things to do ----------------------------------------------------------

type Spr = readonly (string | number)[];
/** Draw a sprite: [colour, x, y, w, h] five at a time, relative to the cell's top-left corner. */
function sp(ctx: Ctx, px: number, py: number, s: Spr) { for (let i = 0; i < s.length; i += 5) box(ctx, s[i] as string, px + (s[i + 1] as number), py + (s[i + 2] as number), s[i + 3] as number, s[i + 4] as number); }
const SH = '#00000030', WD = '#5a3c26', WM = '#6e4a2e', WL = '#8a6040', IR = '#3a3a44', IL = '#6a6478', ST = '#c8d0dc', GD = '#ffd040', GL = '#fff6a8', GS = '#c88a20',
  SN = '#9a96a8', SL = '#c8c4d4', SD = '#6a6678', CL = '#f4ecd8', RD = '#b8343c', BL = '#3c6cb8', GR = '#3c8a44', FI = '#ff8a2a', FY = '#ffe066', BN = '#e8e2cc';

/** Banner colours (field, device) by hue: two per style (stone, sand, ice, elven, dark, sea). */
const BAN = [['#b8343c', '#ffe066'], ['#2c4cb0', '#f4f0e8'], ['#d8802c', '#fff6d8'], ['#2a8a8a', '#ffd040'], ['#6ab8e8', '#ffffff'], ['#2a3a7a', '#c8d8e8'],
  ['#3c8a4c', '#ffe066'], ['#e8f0e0', '#3c8a4c'], ['#5a2a6a', '#c83a4a'], ['#2a2430', '#c83a4a'], ['#2a9a9a', '#f4f8f8'], ['#1c3a6a', '#ffd040']];

/** Where each style's two banner colours start in BAN. */
const STYLE_HUE: Record<CastleStyle, number> = { stone: 0, sand: 2, ice: 4, elven: 6, dark: 8, sea: 10 };

const SPRITES: Partial<Record<DecorKind, Spr>> = {
  // on the walls
  torch: [ink, 4, 4, 4, 7, WM, 5, 6, 2, 5],
  antlers: [ink, 3, 5, 6, 5, WL, 4, 6, 4, 3, ink, 1, 1, 2, 5, ink, 9, 1, 2, 5, BN, 1, 2, 1, 4, BN, 10, 2, 1, 4, BN, 2, 4, 2, 1, BN, 8, 4, 2, 1],
  chains: [IL, 3, 3, 1, 7, IL, 8, 3, 1, 6, IR, 3, 5, 1, 1, IR, 8, 6, 1, 1, IR, 2, 10, 3, 2, IR, 7, 9, 3, 2],
  cobweb: ['#ffffff50', 0, 0, 7, 1, '#ffffff50', 0, 0, 1, 7, '#ffffff38', 1, 1, 4, 1, '#ffffff38', 1, 1, 1, 4, '#ffffff38', 2, 3, 2, 1, '#ffffff38', 4, 2, 1, 2],
  hams: [WD, 0, 2, 12, 1, '#a8503c', 2, 3, 3, 6, '#d88a6a', 2, 3, 1, 5, '#e8d0a0', 7, 3, 2, 7, '#c8a878', 7, 9, 2, 1],
  merlon: [SL, 0, 0, 12, 5, SN, 0, 5, 12, 2, ink, 0, 7, 12, 1, '#00000040', 5, 0, 2, 5],
  window: [ink, 3, 1, 6, 10, '#3c6cb8', 4, 2, 4, 8, '#e86a8a', 4, 2, 2, 3, '#ffd040', 6, 5, 2, 3, '#7cd8a0', 4, 7, 2, 3, ink, 4, 5, 4, 1],
  'clock-face': [ink, 1, -1, 10, 11, CL, 2, 0, 8, 9, ink, 6, 1, 1, 4, ink, 6, 4, 3, 1, GD, 2, 0, 8, 1],
  lock: [GD, 4, 3, 4, 4, ink, 5, 4, 2, 2, GD, 5, 1, 2, 2, ink, 5, 2, 2, 1],
  // furniture
  table: [],
  bench: [SH, 1, 9, 10, 2, ink, 1, 4, 10, 5, WL, 2, 5, 8, 2, WD, 2, 7, 8, 1],
  chair: [SH, 2, 9, 8, 2, ink, 3, 1, 6, 9, WM, 4, 2, 4, 3, RD, 4, 5, 4, 4],
  desk: [CL, 2, 0, 5, 3, ink, 8, -2, 1, 4, '#e8e8f0', 9, -3, 1, 2, IR, 9, 1, 2, 2],
  pew: [WD, 0, 2, 12, 9, WM, 0, 2, 12, 2, WL, 0, 5, 12, 1],
  ledger: [CL, 1, 0, 5, 4, '#b8a684', 3, 0, 1, 4, GD, 8, 1, 2, 2, GD, 9, 3, 2, 1, GS, 8, 3, 1, 1],
  maps: [CL, 1, -1, 10, 6, '#7ab0d0', 2, 0, 4, 3, '#a8c878', 6, 1, 4, 3, RD, 5, 2, 1, 1, ink, 8, 0, 1, 1],
  flasks: ['#7cd8a0', 2, -1, 2, 4, '#e86a8a', 6, 0, 2, 3, '#b48aff', 9, -2, 2, 5, CL, 2, -2, 2, 1, CL, 9, -3, 2, 1],
  wardrobe: [SH, 0, 9, 12, 3, ink, 0, -8, 12, 19, WM, 1, -7, 10, 17, WL, 1, -7, 10, 2, WD, 6, -5, 1, 14, GD, 4, 2, 1, 2, GD, 7, 2, 1, 2],
  fireplace: [ink, -1, -7, 14, 18, SN, 0, -6, 12, 16, SL, 0, -6, 12, 2, '#2a1a14', 2, 0, 8, 9, FI, 3, 4, 6, 5, FY, 5, 5, 2, 3, WD, 2, 8, 8, 1],
  barrel: [SH, 1, 9, 10, 3, ink, 2, 0, 8, 11, WM, 3, 1, 6, 9, WL, 3, 1, 6, 2, IR, 2, 3, 8, 1, IR, 2, 7, 8, 1],
  crate: [SH, 1, 9, 10, 3, ink, 1, 1, 10, 10, '#9a7648', 2, 2, 8, 8, '#7a5a34', 2, 2, 8, 1, '#7a5a34', 2, 9, 8, 1, '#7a5a34', 2, 2, 1, 8, '#7a5a34', 9, 2, 1, 8, '#7a5a34', 5, 5, 2, 2],
  sacks: [SH, 1, 9, 10, 3, ink, 1, 3, 6, 8, '#c8b088', 2, 4, 4, 6, ink, 6, 1, 5, 10, '#d8c098', 7, 2, 3, 8, '#a89068', 7, 2, 3, 1, '#a89068', 2, 4, 4, 1],
  bottles: [ink, 0, 0, 12, 11, WD, 1, 1, 10, 9, '#2c6a4a', 2, 2, 2, 3, '#2c6a4a', 5, 2, 2, 3, '#6a2a3a', 8, 2, 2, 3, '#6a2a3a', 2, 6, 2, 3, '#2c6a4a', 5, 6, 2, 3, '#c8a050', 8, 6, 2, 3],
  bucket: [SH, 2, 9, 8, 2, ink, 3, 4, 6, 7, WL, 4, 5, 4, 5, '#5a98d0', 4, 5, 4, 1, IR, 3, 7, 6, 1],
  drum: [SH, 1, 9, 10, 3, ink, 2, 2, 8, 9, RD, 3, 5, 6, 5, CL, 3, 3, 6, 2, GD, 3, 6, 1, 3, GD, 8, 6, 1, 3],
  organ: [ink, 0, -9, 12, 20, WM, 1, 2, 10, 8, CL, 2, 4, 8, 2, ink, 3, 4, 1, 2, ink, 6, 4, 1, 2, ink, 9, 4, 1, 2, GD, 1, -8, 2, 10, GD, 4, -6, 2, 8, GD, 7, -8, 2, 10, GS, 10, -5, 1, 7],
  stall: [WD, 1, 5, 10, 6, '#e0604a', 3, 6, 2, 2, '#9ff0c8', 7, 6, 2, 2, CL, 0, -2, 3, 5, RD, 3, -2, 3, 5, CL, 6, -2, 3, 5, RD, 9, -2, 3, 5, ink, 0, 3, 12, 1],
  cart: [SH, 0, 10, 12, 2, ink, 0, 2, 12, 7, WL, 1, 3, 10, 5, WD, 1, 5, 10, 1, ink, 1, 7, 4, 4, IL, 2, 8, 2, 2, ink, 7, 7, 4, 4, IL, 8, 8, 2, 2],
  stocks: [SH, 1, 10, 10, 2, ink, 1, 0, 2, 11, ink, 9, 0, 2, 11, ink, 0, 2, 12, 5, WL, 1, 3, 10, 3, ink, 3, 4, 2, 1, ink, 7, 4, 2, 1],
  fence: [SH, 0, 9, 12, 2, WL, 0, 3, 12, 2, WD, 0, 6, 12, 1, ink, 5, 0, 2, 10, WM, 5, 1, 1, 8],
  forge: [ink, 0, -6, 12, 17, '#7a4a3c', 1, -5, 10, 15, '#9a5a44', 1, -5, 10, 2, '#1a1010', 3, 1, 6, 7, FI, 4, 4, 4, 4, FY, 5, 5, 2, 2, '#00000030', 1, 0, 10, 1],
  bellows: [SH, 1, 9, 10, 2, ink, 1, 3, 9, 7, WL, 2, 4, 7, 5, '#3a2a20', 3, 5, 5, 3, IR, 10, 6, 2, 1],
  trough: [SH, 0, 10, 12, 2, ink, 0, 4, 12, 7, WM, 1, 5, 10, 5, '#5a98d0', 2, 6, 8, 2],
  perch: [SH, 3, 10, 6, 2, ink, 5, 0, 2, 11, WL, 5, 1, 1, 9, ink, 1, -1, 10, 3, WL, 2, 0, 8, 1, ink, 6, -6, 5, 6, '#8a6a4a', 7, -5, 3, 4, FY, 10, -4, 1, 1],
  dog: [SH, 1, 9, 10, 2, ink, 1, 4, 10, 6, '#a87a4a', 2, 5, 8, 4, '#8a5a34', 2, 5, 3, 3, ink, 3, 6, 1, 1, '#a87a4a', 9, 3, 2, 3],
  linen: [WD, 0, 0, 12, 1, CL, 1, 1, 4, 7, '#d8d0bc', 1, 7, 4, 1, '#a8c8e8', 7, 1, 4, 5, '#88a8c8', 7, 5, 4, 1],
  steam: ['#ffffff40', 3, 2, 5, 3, '#ffffff30', 5, -2, 4, 3, '#ffffff20', 2, -5, 5, 2],
  skeleton: [BN, 2, 3, 3, 3, ink, 3, 4, 1, 1, BN, 5, 5, 5, 1, BN, 6, 3, 1, 5, BN, 8, 3, 1, 5, BN, 4, 8, 6, 1, BN, 9, 9, 2, 1],
  bones: [BN, 2, 6, 5, 1, BN, 7, 4, 1, 4, BN, 9, 8, 2, 1],
  skulls: [ink, 0, -3, 12, 14, '#3a343c', 1, -2, 10, 12, BN, 2, -1, 3, 3, BN, 7, -1, 3, 3, BN, 2, 4, 3, 3, BN, 7, 4, 3, 3, ink, 3, 0, 1, 1, ink, 8, 0, 1, 1, ink, 3, 5, 1, 1, ink, 8, 5, 1, 1],
  ballista: [SH, 0, 10, 12, 2, ink, 4, 0, 4, 11, WL, 5, 1, 2, 9, ink, 0, 2, 12, 3, WM, 1, 3, 10, 1, ST, 5, -3, 2, 4],
  lantern: [SH, 3, 10, 6, 2, ink, 5, 0, 2, 11, IL, 5, 1, 1, 9, ink, 3, -7, 6, 8, '#fff6c2', 4, -6, 4, 6, FY, 5, -5, 2, 3, '#ffffff28', 1, -9, 10, 12],
  chandelier: ['#ffe9a030', -8, -8, 28, 28, '#ffe9a040', -3, -3, 18, 18, GS, 2, 5, 8, 2, GD, 5, 2, 2, 8, FY, 2, 3, 2, 2, FY, 8, 3, 2, 2, FY, 5, 0, 2, 2, FY, 5, 9, 2, 2],
  // things to do
  telescope: [SH, 1, 10, 10, 2, ink, 5, 2, 2, 9, WL, 5, 3, 1, 7, ink, 2, 8, 8, 2, ink, 0, -5, 12, 6, GD, 1, -4, 9, 4, GL, 1, -4, 9, 1, '#9fe0ff', 10, -4, 1, 4, GS, 4, -4, 1, 4],
  cauldron: [SH, 0, 10, 12, 2, ink, 0, 1, 12, 10, IR, 1, 2, 10, 8, IL, 1, 2, 10, 1, '#7cd85a', 2, 3, 8, 2, '#c8ffb0', 4, 3, 2, 1, '#7cd85a80', 3, -2, 2, 3, '#7cd85a60', 7, -4, 2, 3, FI, 3, 10, 6, 1],
  'map-table': [SH, 0, 10, 12, 2, ink, -1, 1, 14, 10, WM, 0, 2, 12, 8, CL, 1, 3, 10, 5, '#7ab0d0', 2, 4, 3, 3, '#a8c878', 6, 4, 4, 3, RD, 5, 5, 1, 1, BL, 9, 4, 1, 1, ink, 3, 6, 1, 1],
  harp: [SH, 2, 10, 8, 2, ink, 2, -8, 3, 19, GD, 3, -7, 1, 17, ink, 2, -9, 9, 3, GD, 3, -8, 7, 1, ink, 8, -7, 3, 12, GS, 9, -6, 1, 10, GL, 5, -6, 1, 13, GL, 7, -6, 1, 10, ink, 2, 8, 8, 3, GD, 3, 9, 6, 1],
  mirror: [SH, 2, 10, 8, 2, ink, 2, -8, 8, 19, GD, 3, -7, 6, 17, '#a8d8f0', 4, -6, 4, 13, '#e8f8ff', 4, -6, 1, 9, '#7ab8d8', 7, -2, 1, 8],
  'armor-stand': [SH, 2, 10, 8, 2, ink, 3, -8, 6, 6, ST, 4, -7, 4, 4, ink, 5, -5, 2, 1, RD, 5, -9, 2, 2, ink, 1, -2, 10, 9, ST, 2, -1, 8, 7, IL, 2, 3, 8, 1, '#e8f0f8', 3, -1, 2, 5, ink, 3, 7, 6, 4, IL, 4, 7, 1, 3, IL, 7, 7, 1, 3],
  lever: [SH, 2, 10, 8, 2, ink, 2, 5, 8, 6, SD, 3, 6, 6, 4, ink, 6, -4, 3, 10, WL, 7, -3, 1, 9, RD, 6, -5, 3, 3],
  bookcase: [ink, 0, -5, 12, 16, '#4a3020', 1, -4, 10, 14, RD, 2, -3, 2, 5, BL, 4, -3, 2, 5, '#c8a03c', 6, -3, 2, 5, GR, 8, -3, 2, 5, '#8a4aa8', 2, 3, 2, 5, GD, 4, 3, 2, 5, BL, 6, 3, 2, 5, RD, 8, 3, 2, 5, GL, 4, 4, 2, 1],
  clock: [SH, 0, 10, 12, 2, ink, 0, -4, 8, 8, GD, 1, -3, 6, 6, ink, 3, -1, 2, 2, ink, 5, 2, 7, 7, IL, 6, 3, 5, 5, ink, 8, 5, 1, 1, ink, 1, 5, 5, 5, GS, 2, 6, 3, 3],
  bell: [SH, 1, 10, 10, 2, ink, 0, -9, 12, 3, WM, 1, -8, 10, 1, ink, 2, -6, 8, 12, GD, 3, -5, 6, 10, GL, 3, -5, 2, 8, GS, 3, 4, 6, 1, ink, 5, 6, 2, 3, IR, 5, 7, 2, 2],
  fountain: [ink, 3, -4, 6, 11, SL, 4, -3, 4, 9, SN, 4, 3, 4, 3, '#e0f4ff', 5, -6, 2, 4, '#e0f4ff', 2, -3, 1, 4, '#e0f4ff', 9, -3, 1, 4, '#ffffff60', 1, 1, 2, 1, '#ffffff60', 9, 1, 2, 1],
  sarcophagus: [SH, -2, 10, 16, 2, ink, -3, -2, 18, 13, SN, -2, -1, 16, 11, SL, -2, -1, 16, 2, SD, -2, 8, 16, 2, SL, 2, 2, 8, 4, SN, 1, 3, 2, 2, GD, 5, 3, 2, 2],
  cask: [SH, 0, 10, 12, 2, ink, -1, -5, 14, 16, WM, 0, -4, 12, 14, WL, 0, -4, 12, 2, IR, -1, -1, 14, 1, IR, -1, 6, 14, 1, ink, 4, 1, 4, 4, WD, 5, 2, 2, 2, GD, 5, 7, 2, 2],
  loom: [SH, 0, 10, 12, 2, ink, 0, -7, 2, 18, ink, 10, -7, 2, 18, WL, 0, -6, 1, 16, WL, 11, -6, 1, 16, ink, 0, -7, 12, 2, WL, 1, -6, 10, 1, CL, 2, -4, 8, 6, RD, 2, -4, 8, 2, BL, 2, -1, 8, 1, ink, 0, 4, 12, 2, WL, 1, 4, 10, 1],
  anvil: [SH, 1, 10, 10, 2, ink, 3, 6, 6, 5, WD, 4, 7, 4, 3, ink, 0, 0, 12, 6, IL, 1, 1, 10, 3, '#9a94a8', 1, 1, 10, 1, IR, 3, 4, 6, 2],
  orrery: [SH, 1, 10, 10, 2, ink, 5, 0, 2, 11, GS, 5, 1, 1, 9, ink, 3, 9, 6, 2, GD, 3, -4, 6, 6, GL, 4, -3, 2, 2, GS, -1, -1, 14, 1, '#5a98d0', 0, -2, 2, 2, RD, 10, -2, 2, 2, GS, 2, -7, 1, 12, '#c8d0dc', 2, -8, 2, 2],
  globe: [SH, 1, 10, 10, 2, ink, 4, 6, 4, 5, WL, 5, 7, 2, 3, ink, 1, -5, 10, 11, '#3a78b8', 2, -4, 8, 9, '#6aa84c', 3, -3, 3, 4, '#6aa84c', 7, 0, 2, 4, '#a8d8f0', 2, -4, 3, 1, GS, 0, 0, 12, 1],
  chessboard: [SH, 0, 10, 12, 2, ink, 0, 1, 12, 10, WM, 1, 2, 10, 8, CL, 2, 3, 2, 2, CL, 6, 3, 2, 2, ink, 4, 3, 2, 2, ink, 8, 3, 2, 2, ink, 2, 5, 2, 2, ink, 6, 5, 2, 2, CL, 4, 5, 2, 2, CL, 8, 5, 2, 2, RD, 3, 1, 1, 2, CL, 8, 4, 1, 2],
  'throne-small': [SH, 2, 10, 8, 2, ink, 2, -3, 8, 13, GD, 3, -2, 6, 11, RD, 4, 2, 4, 5, GL, 4, -4, 1, 2, GL, 7, -4, 1, 2],
  cradle: [SH, 1, 10, 10, 2, ink, 1, 2, 10, 8, WL, 2, 3, 8, 6, CL, 3, 3, 6, 3, '#a8c8e8', 3, 5, 6, 3, ink, 1, -1, 3, 4, WM, 2, 0, 1, 3, ink, 0, 9, 12, 2, WD, 1, 9, 10, 1],
  well: [SH, 0, 10, 12, 2, ink, 0, 2, 12, 9, SN, 1, 3, 10, 7, SL, 1, 3, 10, 2, '#1c3a5a', 3, 4, 6, 3, ink, 0, -8, 2, 11, ink, 10, -8, 2, 11, WL, 0, -7, 1, 9, WL, 11, -7, 1, 9, ink, 0, -9, 12, 3, WM, 1, -8, 10, 1, '#c8b088', 6, -6, 1, 9],
  trapdoor: [ink, 1, 1, 10, 10, WD, 2, 2, 8, 8, WM, 2, 2, 8, 1, WM, 2, 5, 8, 1, WM, 2, 8, 8, 1, IR, 5, 4, 2, 3],
  balcony: [SL, 0, 0, 12, 2, '#ffffff30', 2, 4, 8, 6, SD, 1, 3, 1, 8, SD, 10, 3, 1, 8, GD, 5, 6, 2, 2],
  'pigeon-loft': [ink, 0, -8, 12, 19, WM, 1, -7, 10, 17, WL, 1, -7, 10, 2, ink, 2, -3, 3, 3, ink, 7, -3, 3, 3, ink, 2, 3, 3, 3, ink, 7, 3, 3, 3, '#d8d4e0', 3, -2, 2, 2, '#d8d4e0', 8, 4, 2, 2],
  kennel: [SH, 0, 10, 12, 2, ink, 0, -3, 12, 14, WL, 1, 1, 10, 9, RD, 0, -3, 12, 4, '#d84a4a', 1, -3, 10, 1, ink, 4, 4, 4, 6],
  'falcon-perch': [SH, 3, 10, 6, 2, ink, 5, 0, 2, 11, WL, 5, 1, 1, 9, ink, 2, -1, 8, 3, WL, 3, 0, 6, 1, ink, 3, -8, 6, 8, '#6a5a4a', 4, -7, 4, 6, CL, 5, -4, 2, 3, FY, 7, -6, 2, 1, RD, 4, -8, 2, 1],
  'weapon-rack': [SH, 0, 10, 12, 2, WD, 0, 2, 12, 2, WD, 0, 8, 12, 2, ST, 2, -6, 1, 15, GD, 1, 5, 3, 1, ST, 5, -4, 1, 13, '#8a6040', 5, 5, 1, 4, ST, 8, -7, 2, 3, WL, 9, -4, 1, 13, ST, 10, -5, 1, 2],
  'treasure-pile': [SH, 0, 10, 12, 2, ink, 0, 2, 12, 9, GD, 1, 3, 10, 7, GL, 2, 1, 6, 3, GS, 1, 9, 10, 1, '#9ff0ff', 7, 4, 2, 2, RD, 3, 5, 2, 2, GL, 5, 6, 2, 1, ST, 9, -2, 1, 6, GD, 8, 1, 3, 1],
  strongbox: [SH, 0, 10, 12, 2, ink, 0, 0, 12, 11, IR, 1, 1, 10, 9, IL, 1, 1, 10, 2, IL, 1, 5, 10, 1, GD, 5, 4, 2, 3, ink, 5, 5, 2, 1, IL, 2, 1, 1, 9, IL, 9, 1, 1, 9],
  crystal: [SH, 2, 10, 8, 2, ink, 3, 6, 6, 5, GS, 4, 7, 4, 3, '#b48aff40', -2, -9, 16, 16, ink, 2, -6, 8, 13, '#b48aff', 3, -5, 6, 11, '#e0d0ff', 4, -5, 2, 7, '#8a5ae0', 7, -1, 2, 7, '#ffffff', 4, -4, 1, 2],
  sundial: [SH, 0, 10, 12, 2, ink, 0, 2, 12, 9, '#e0c890', 1, 3, 10, 7, '#fff0c0', 1, 3, 10, 1, GS, 5, -2, 2, 7, '#00000050', 6, 5, 4, 1, ink, 3, 8, 1, 1, ink, 8, 8, 1, 1, ink, 2, 5, 1, 1],
  bath: [ink, 3, 0, 6, 9, GD, 4, 1, 4, 3, GS, 5, 4, 2, 4, '#a8d8f0', 5, 8, 2, 4, '#ffffff60', 4, 11, 4, 1],
  'hot-spring': [ink, 0, 2, 12, 9, SD, 1, 3, 10, 7, SN, 2, 3, 4, 3, SN, 7, 5, 4, 4, '#ffffff50', 3, -2, 5, 3, '#ffffff38', 5, -6, 4, 3],
  beacon: [SH, 0, 10, 12, 2, ink, 2, 3, 8, 8, IR, 3, 4, 6, 6, IL, 3, 4, 6, 1, '#ffe06640', -4, -12, 20, 18, ink, 2, -7, 8, 10, FI, 3, -6, 6, 8, FY, 4, -5, 4, 5, '#ffffff', 5, -3, 2, 2],
  quintain: [SH, 2, 10, 8, 2, ink, 5, -6, 2, 17, WL, 5, -5, 1, 15, ink, 0, -6, 12, 3, WM, 1, -5, 10, 1, ink, 0, -4, 4, 6, RD, 1, -3, 2, 4, CL, 1, -2, 2, 1, ink, 10, -4, 2, 5, '#c8b088', 10, -3, 1, 3],
  font: [SH, 1, 10, 10, 2, ink, 4, 4, 4, 7, SN, 5, 5, 2, 5, ink, 1, 0, 10, 5, SL, 2, 1, 8, 3, '#7ab8e8', 3, 1, 6, 2, '#ffffff', 4, 1, 2, 1],
  pit: [ink, 0, 0, 12, 12, '#0a0810', 1, 1, 10, 10, IL, 3, 0, 1, 12, IL, 6, 0, 1, 12, IL, 9, 0, 1, 12, IL, 0, 3, 12, 1, IL, 0, 8, 12, 1],
  'spice-jars': [SH, 0, 10, 12, 2, ink, 0, 3, 5, 8, '#d8802c', 1, 4, 3, 6, '#ffb040', 1, 4, 3, 1, ink, 4, 0, 5, 11, '#c83a2a', 5, 1, 3, 9, '#e8604a', 5, 1, 3, 1, ink, 8, 4, 4, 7, '#e8c040', 9, 5, 2, 5],
  'skull-shelf': [ink, 0, -6, 12, 17, '#3a343c', 1, -5, 10, 15, BN, 2, -4, 3, 3, BN, 7, -4, 3, 3, BN, 2, 1, 3, 3, BN, 7, 1, 3, 3, BN, 4, 6, 4, 3, ink, 3, -3, 1, 1, ink, 8, -3, 1, 1, ink, 3, 2, 1, 1, '#c83a4a', 8, 2, 1, 1, ink, 5, 7, 1, 1],
  'wash-tub': [SH, 0, 10, 12, 2, ink, 0, 1, 12, 10, WL, 1, 2, 10, 8, '#a8d8f0', 2, 3, 8, 4, '#ffffff', 3, 3, 3, 2, '#ffffff', 7, 4, 2, 2, IR, 0, 6, 12, 1],
  spit: [SH, 0, 10, 12, 2, ink, 0, 0, 2, 11, ink, 10, 0, 2, 11, IL, 0, 3, 12, 1, ink, 3, 1, 6, 5, '#a8603c', 4, 2, 4, 3, FI, 3, 8, 6, 3, FY, 5, 9, 2, 2],
  'strange-plant': [SH, 1, 10, 10, 2, ink, 3, 6, 6, 5, '#a8603c', 4, 7, 4, 3, GR, 5, 0, 2, 7, ink, 2, -7, 8, 8, '#c83a6a', 3, -6, 6, 6, '#f4ecd8', 4, -3, 1, 2, '#f4ecd8', 6, -3, 1, 2, '#f4ecd8', 8, -3, 1, 2, '#2a0a1a', 4, -4, 5, 1, GR, 1, 2, 3, 2, GR, 8, 3, 3, 2],
};

/** Statues by hue: weathered stone, a gilded saint, a dark old king. */
function statue(ctx: Ctx, px: number, py: number, hue: number, ice = false) {
  const [a, b, c] = ice ? ['#a8d8f0', '#e0f4ff', '#7ab0d0'] : hue % 3 === 1 ? ['#d8d4e0', '#f4f0f8', '#a8a4b8'] : hue % 3 === 2 ? ['#5a5668', '#7a7688', '#3a3644'] : [SN, SL, SD];
  sp(ctx, px, py, [SH, 1, 10, 10, 2, ink, 1, 5, 10, 6, c, 2, 6, 8, 4, b, 2, 6, 8, 1, ink, 3, -8, 6, 14, a, 4, -4, 4, 9, b, 4, -4, 1, 8, ink, 4, -9, 4, 5, a, 5, -8, 2, 3, c, 7, -2, 1, 7]);
  if (ice) box(ctx, '#ffffff', px + 5, py - 7, 1, 2);
  else if (hue % 3 === 1) box(ctx, GD, px + 4, py - 10, 4, 1);
  else if (hue % 3 === 0) box(ctx, '#4a8a4c', px + 2, py + 7, 3, 2);
}
const BEASTS = [['#8a5a34', '#6a4020'], ['#3c8ad8', '#7cd8a0'], ['#5aa84c', '#c8d840'], ['#8a8698', '#e8e8f0'], ['#a87a4a', '#f4ecd8']];
const TROPHY = ['#f4ecd8', '#8a6040', '#6a5a4a', '#5a4a8a', '#c8a050'];
const RUGS = [['#8a2a3a', '#c8a050'], ['#2c4c8a', '#c8d0dc'], ['#3c6a4a', '#ffe066'], ['#6a2a5a', '#e8a0c8'], ['#b8682c', '#fff6d8'], ['#2a2a5a', '#ffe066']];

/** One piece of decor at its cell. */
function drawDecor(ctx: Ctx, d: Decor, px: number, py: number, h: number, style: CastleStyle, th: (typeof THEMES)[Theme]) {
  const hue = d.hue ?? 0;
  const s = SPRITES[d.kind];
  if (s) {
    if (d.kind === 'torch') return sp(ctx, px, py, s);
    sp(ctx, px, py, s);
    return;
  }
  switch (d.kind) {
    case 'banner': {
      const [a, b] = BAN[hue % BAN.length];
      box(ctx, ink, px + 2, py + 1, 8, 13); box(ctx, a, px + 3, py + 2, 6, 10);
      box(ctx, b, px + 5, py + 4, 2, 4); box(ctx, b, px + 4, py + 5, 4, 1);
      box(ctx, ink, px + 3, py + 12, 2, 2); box(ctx, ink, px + 7, py + 12, 2, 2); box(ctx, a, px + 3, py + 12, 1, 1); box(ctx, a, px + 8, py + 12, 1, 1);
      box(ctx, '#c8a050', px + 1, py + 1, 10, 1);
      break;
    }
    case 'banner-stand': {
      // A standard on a pole, in the castle's colours.
      const [a, b] = BAN[(STYLE_HUE[style] + hue % 2) % BAN.length];
      sp(ctx, px, py, [SH, 3, 9, 6, 2, ink, 5, -8, 2, 19, WL, 5, -8, 1, 18, ink, 6, -8, 6, 8, a, 7, -7, 4, 6, b, 8, -5, 2, 2]);
      break;
    }
    case 'tapestry': {
      const [a, b] = RUGS[hue % RUGS.length];
      box(ctx, ink, px, py + 1, TILE, 11); box(ctx, a, px + 1, py + 2, TILE - 2, 9); box(ctx, b, px + 1, py + 2, TILE - 2, 1); box(ctx, b, px + 1, py + 10, TILE - 2, 1);
      box(ctx, b, px + 3, py + 5, 2, 3); box(ctx, b, px + 7, py + 4, 2, 4); box(ctx, '#f4ecd8', px + 5, py + 6, 2, 2);
      break;
    }
    case 'rack':
      box(ctx, '#5a3c26', px + 1, py + 2, TILE - 2, 2); box(ctx, '#5a3c26', px + 1, py + 9, TILE - 2, 2);
      box(ctx, '#c8d0dc', px + 3, py - 2, 1, 11); box(ctx, '#c8a050', px + 2, py + 6, 3, 1);
      box(ctx, '#a8a4b4', px + 7, py - 1, 3, 9); box(ctx, '#8a6040', px + 8, py + 8, 1, 3);
      break;
    case 'shelf': case 'scrolls': case 'jars':
      box(ctx, '#4a3020', px, py - 4, TILE, TILE + 3);
      if (d.kind === 'shelf') for (let k = 0; k < 2; k++) for (let j = 0; j < 5; j++) box(ctx, ['#b8483c', '#3c6cb8', '#c8a03c', '#4a8a4c', '#8a4aa8'][(h >>> (j + k * 5)) % 5], px + 1 + j * 2, py - 3 + k * 6, 2, 5);
      else if (d.kind === 'scrolls') for (let k = 0; k < 2; k++) for (let j = 0; j < 3; j++) { box(ctx, CL, px + 1 + j * 4, py - 2 + k * 6, 3, 3); box(ctx, '#b8a684', px + 2 + j * 4, py - 1 + k * 6, 1, 1); }
      else for (let k = 0; k < 2; k++) for (let j = 0; j < 3; j++) { box(ctx, ['#7cd8a0', '#e86a8a', '#b48aff', '#ffd040', '#a8d8f0'][(h >>> (j * 2 + k * 6)) % 5], px + 1 + j * 4, py - 2 + k * 6, 3, 4); box(ctx, CL, px + 1 + j * 4, py - 3 + k * 6, 3, 1); }
      box(ctx, '#2a1a10', px, py + 2, TILE, 1);
      break;
    case 'gold':
      box(ctx, '#00000030', px + 1, py + 8, 10, 3);
      box(ctx, ink, px + 1, py + 5, 10, 6); box(ctx, '#ffd040', px + 2, py + 6, 8, 4); box(ctx, '#fff6a8', px + 3, py + 4, 5, 3); box(ctx, '#c88a20', px + 2, py + 9, 8, 1);
      if (h % 3 === 0) { box(ctx, '#9ff0ff', px + 6, py + 5, 2, 2); }
      break;
    case 'food': {
      // Plates, a roast, goblets and candles along the banquet table.
      box(ctx, '#f4f0e8', px + 1, py + 2, TILE - 2, 1);
      const v = hue % 4;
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
      for (let k = 0; k < 6; k++) box(ctx, FLOWERS[(h >>> (k * 2)) % 4], px - 2 + k * 4, py + 4 + (k % 2) * 3, 2, 2);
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
      if (hue === 1) { box(ctx, ink, px + 2, py - 7, 8, 8); box(ctx, ['#8a5a3a', '#3a3038', '#d8d0c0'][h % 3], px + 3, py - 6, 6, 6); box(ctx, '#f4ecd8', px + 4, py - 4, 1, 1); box(ctx, ink, px + 7, py - 4, 1, 1); }   // a horse's head over the stall
      break;
    case 'painting': case 'portrait': {
      const fr = ['#c8a050', '#8a6040', '#d8d4e8'][hue % 3];
      box(ctx, ink, px + 1, py + 1, 10, 10); box(ctx, fr, px + 2, py + 2, 8, 8);
      box(ctx, ['#3c6cb8', '#4a8a4c', '#8a2a3a', '#5a4a8a', '#c88a3c'][hue % 5], px + 3, py + 3, 6, 6);
      box(ctx, '#e8d4b8', px + 5, py + 4, 2, 2); box(ctx, '#2a2438', px + 4, py + 6, 4, 3);   // a stern ancestor
      if (d.kind === 'portrait') { box(ctx, '#ffe066', px + 2, py + 11, 8, 1); box(ctx, ink, px + 5, py + 4, 1, 1); box(ctx, ink, px + 6, py + 4, 1, 1); }
      break;
    }
    case 'cot':
      box(ctx, ink, px, py, TILE, 11); box(ctx, '#6e4a2e', px + 1, py + 1, TILE - 2, 9);
      box(ctx, '#f4ecd8', px + 2, py + 2, 4, 3); box(ctx, ['#3c6cb8', '#8a2a3a', '#3c6a4a'][hue % 3], px + 2, py + 5, TILE - 4, 4);
      break;
    case 'stair':
      box(ctx, ink, px - 1, py - 1, TILE + 2, TILE + 2);
      for (let k = 0; k < 4; k++) box(ctx, k % 2 ? '#8c88a0' : '#a8a4bc', px + 1 + k, py + 1 + k * 2, TILE - 2 - k * 2, 2);
      box(ctx, '#14101c', px + 5, py + 9, 2, 2);
      break;
    case 'crack':
      // A secret door: a faint seam and a draughty gap in the stones.
      box(ctx, '#00000050', px + 5, py + 3, 1, 8); box(ctx, '#00000050', px + 6, py + 6, 1, 4); box(ctx, '#ffffff22', px + 4, py + 3, 1, 2);
      break;
    case 'hedge': break;
    case 'candle': {
      const purple = hue === 1 || style === 'dark';
      sp(ctx, px, py, [SH, 3, 10, 6, 2, ink, 5, 2, 2, 9, GS, 5, 3, 1, 7, ink, 3, 9, 6, 2, GD, 4, 9, 4, 1, purple ? '#3a2a4a' : CL, 5, -3, 2, 5, purple ? '#b48aff' : FY, 5, -6, 2, 3, '#ffffff', 5, -5, 1, 1]);
      ctx.globalAlpha = 0.16; box(ctx, purple ? '#b48aff' : '#ffd27a', px - 3, py - 10, 18, 14); ctx.globalAlpha = 1;
      break;
    }
    case 'brazier':
      sp(ctx, px, py, [SH, 1, 10, 10, 2, ink, 2, 4, 8, 7, IR, 3, 5, 6, 3, ink, 3, 8, 1, 3, ink, 8, 8, 1, 3, ink, 2, -3, 8, 7, style === 'ice' ? '#6ac0f0' : FI, 3, -2, 6, 6, style === 'ice' ? '#e0f4ff' : FY, 4, -1, 4, 4, '#ffffff', 5, 1, 2, 2]);
      ctx.globalAlpha = 0.16; box(ctx, style === 'ice' ? '#9fe0ff' : '#ffb04a', px - 5, py - 9, 22, 20); ctx.globalAlpha = 1;
      break;
    case 'royal-bed':
      // Two cells wide and two deep (the cell given is its top right).
      sp(ctx, px - TILE, py, [SH, 0, 22, 24, 3, ink, 0, -6, 24, 30, WM, 1, -5, 22, 5, GD, 3, -4, 18, 1, GD, 11, -8, 2, 4, CL, 2, 1, 9, 6, CL, 13, 1, 9, 6, '#d8d0bc', 2, 6, 9, 1, '#d8d0bc', 13, 6, 9, 1, RD, 1, 8, 22, 14, '#d84a4a', 1, 8, 22, 2, GD, 1, 19, 22, 1, GD, 10, 12, 4, 4, WD, 1, 22, 22, 1]);
      break;
    case 'toys':
      if (hue) sp(ctx, px, py, [RD, 1, 7, 4, 4, BL, 6, 6, 4, 5, GD, 3, 3, 4, 4, ink, 4, 4, 1, 1]);
      else sp(ctx, px, py, [SH, 1, 10, 10, 2, ink, 1, 8, 10, 3, WL, 2, 9, 8, 1, ink, 2, 0, 9, 8, '#c8a878', 3, 3, 7, 4, '#c8a878', 8, 1, 3, 3, ink, 10, 2, 1, 1, RD, 5, 3, 3, 2, WD, 4, 7, 1, 2, WD, 8, 7, 1, 2]);
      break;
    case 'rug': {
      // Three cells by two, centred on its cell (under everything: drawn first).
      const [a, b] = RUGS[hue % RUGS.length];
      box(ctx, a, px - TILE + 1, py - 5, 3 * TILE - 2, 22); box(ctx, b, px - TILE + 2, py - 4, 3 * TILE - 4, 1); box(ctx, b, px - TILE + 2, py + 15, 3 * TILE - 4, 1);
      box(ctx, b, px - TILE + 2, py - 4, 1, 20); box(ctx, b, px + 2 * TILE - 3, py - 4, 1, 20);
      box(ctx, b, px + 3, py + 3, 6, 6); box(ctx, a, px + 5, py + 5, 2, 2);
      if (hue === 5) for (let k = 0; k < 7; k++) box(ctx, '#ffffff', px - TILE + 4 + (ihash(h, k, 1) % 30), py - 3 + (ihash(h, k, 2) % 18), 1, 1);
      break;
    }
    case 'planter':
      sp(ctx, px, py, [SH, 0, 10, 12, 2, ink, 0, 4, 12, 7, '#8a5a3c', 1, 5, 10, 5, '#4a3424', 1, 5, 10, 1, GR, 2, 1, 2, 4, GR, 6, 0, 2, 5, GR, 9, 2, 2, 3]);
      box(ctx, FLOWERS[hue % 4], px + 1, py - 1, 3, 2); box(ctx, FLOWERS[(hue + 1) % 4], px + 5, py - 2, 3, 2); box(ctx, ['#e0604a', '#ffb040'][hue % 2], px + 9, py, 2, 2);
      break;
    case 'beast': {
      const [a, b] = BEASTS[hue % BEASTS.length];
      sp(ctx, px, py, [SH, 1, 9, 10, 2, ink, 1, 2, 10, 9, a, 2, 3, 8, 7, b, 2, 3, 3, 3, ink, 3, 4, 1, 1, b, 8, 1, 2, 3]);
      break;
    }
    case 'cage': {
      const [a, b] = BEASTS[hue % BEASTS.length];
      if (hue === 5) sp(ctx, px, py, [SH, 1, 10, 10, 2, ink, 1, -8, 10, 19, '#2a2430', 2, -7, 8, 17, '#ffd040', 3, -2, 2, 2, '#e86a8a', 6, 1, 2, 2, '#7cd8a0', 4, 4, 2, 2, GD, 1, -8, 10, 1, GD, 2, -7, 1, 17, GD, 5, -7, 1, 17, GD, 8, -7, 1, 17, GD, 1, 9, 10, 1, GD, 5, -10, 2, 2]);
      else {
        // A beast behind bars (the cells either side are bars too): thin bars, so it shows between them.
        sp(ctx, px, py, ['#1a1620', 0, -6, 12, 17, '#d8b858', 0, 8, 12, 3, ink, 1, -2, 10, 11, a, 2, -1, 8, 9, b, 2, -1, 4, 4, '#ffffff', 3, 0, 1, 1, '#ffffff', 6, 0, 1, 1, ink, 3, 1, 1, 1, ink, 6, 1, 1, 1, b, 8, 5, 2, 3]);
        for (let k = 1; k < TILE; k += 3) box(ctx, '#8a8698', px + k, py - 6, 1, 16);
        box(ctx, ink, px, py - 8, TILE, 3); box(ctx, '#6a6478', px, py - 7, TILE, 1); box(ctx, ink, px, py + 9, TILE, 2);
      }
      break;
    }
    case 'statue': statue(ctx, px, py, hue); break;
    case 'ice-statue': statue(ctx, px, py, hue, true); break;
    case 'trophy':
      sp(ctx, px, py, [SH, 1, 10, 10, 2, ink, 2, 3, 8, 8, SN, 3, 4, 6, 6, SL, 3, 4, 6, 1, ink, 2, -7, 8, 11, TROPHY[hue % 5], 3, -6, 6, 9, '#ffffff30', 3, -6, 2, 7, ink, 5, -3, 1, 1, ink, 7, -3, 1, 1, GD, 4, 6, 4, 1]);
      break;
    case 'summoning-circle':
      // Chalked on the floor, three cells across, glowing.
      ctx.globalAlpha = 0.25; box(ctx, '#c83a6a', px - 14, py - 14, 40, 40); ctx.globalAlpha = 1;
      for (const [x, y, w, hh] of [[-10, -14, 32, 1], [-10, 25, 32, 1], [-14, -10, 1, 32], [25, -10, 1, 32], [-13, -12, 3, 2], [22, -12, 3, 2], [-13, 22, 3, 2], [22, 22, 3, 2], [-6, -6, 24, 1], [-6, 17, 24, 1], [-6, -6, 1, 24], [17, -6, 1, 24]]) box(ctx, '#ff8ab8', px + x, py + y, w, hh);
      sp(ctx, px, py, [ink, 1, 1, 10, 10, '#3a1a3a', 2, 2, 8, 8, '#ff8ab8', 5, 2, 2, 8, '#ff8ab8', 2, 5, 8, 2, '#ffffff', 5, 5, 2, 2]);
      break;
    case 'moon-pool':
      ctx.globalAlpha = 0.3; box(ctx, '#e8f8ff', px - 12, py - 8, 36, 28); ctx.globalAlpha = 1;
      sp(ctx, px, py, ['#f4faff', 2, 1, 8, 9, '#fff6c2', 3, 2, 6, 7, WATER.elven[0], 5, 1, 5, 7, '#ffffff', 1, 4, 1, 2, '#ffffff', -6, 2, 2, 1, '#ffffff', 15, 8, 2, 1]);
      break;
    case 'heart-tree':
      // The great tree: its trunk on this cell, its crown over the cells round it.
      sp(ctx, px, py, [SH, -8, 9, 28, 4, ink, 1, -6, 10, 18, '#e0dce8', 2, -5, 8, 16, '#b8b4c8', 7, -5, 2, 16, '#b8b4c8', 0, 8, 3, 3, '#b8b4c8', 9, 8, 3, 3,
        ink, -14, -26, 40, 24, '#4ea868', -13, -25, 38, 22, '#7cd89a', -11, -25, 20, 8, '#a8f0b8', -8, -24, 10, 3, '#3c8a54', 8, -12, 16, 8, '#fff6c2', -6, -15, 2, 2, '#fff6c2', 10, -20, 2, 2, '#fff6c2', 18, -9, 2, 2, '#fff6c2', -10, -8, 2, 2, '#ffd0e8', 2, -18, 2, 2]);
      break;
    case 'round-table':
      // Three cells across.
      sp(ctx, px, py, [SH, -10, 20, 32, 4, ink, -8, -12, 28, 34, ink, -12, -8, 36, 26, WM, -7, -11, 26, 32, WM, -11, -7, 34, 24, WL, -7, -11, 26, 2, WL, -11, -7, 4, 2, WL, 19, -7, 4, 2, WD, -3, -3, 18, 16, GD, 4, 3, 4, 4, RD, 5, 4, 2, 2,
        CL, -6, -6, 3, 2, CL, 15, -6, 3, 2, CL, -6, 14, 3, 2, CL, 15, 14, 3, 2, ST, 4, -8, 1, 4, ST, 7, 17, 1, 4]);
      break;
    case 'boat':
      sp(ctx, px, py, [ink, -6, 0, 24, 11, WM, -5, 1, 22, 9, WL, -5, 1, 22, 2, WD, -2, 4, 16, 5, WL, 3, 4, 1, 5, WL, 9, 4, 1, 5, ink, -8, 3, 3, 5, WM, -7, 4, 2, 3, ink, 17, 3, 3, 5, WM, 17, 4, 2, 3, '#c8b088', 12, -1, 1, 4]);
      break;
    case 'palm': box(ctx, SH, px + 1, py + 9, 10, 3); palm(ctx, px, py); break;
    case 'pine': box(ctx, SH, px + 1, py + 9, 10, 3); pine(ctx, px, py, style === 'ice'); break;
    case 'willow':
      sp(ctx, px, py, [SH, 0, 9, 12, 3, WM, 5, 2, 2, 9, ink, -2, -10, 16, 15, '#5aa870', -1, -9, 14, 13, '#8ad8a0', 0, -9, 8, 4, '#3c8a54', -1, 0, 2, 5, '#3c8a54', 3, 1, 2, 5, '#3c8a54', 7, 0, 2, 6, '#3c8a54', 11, 1, 2, 4]);
      break;
    default: {
      // Anything not drawn yet: a plain crate, so nothing is ever invisible.
      void th;
      sp(ctx, px, py, SPRITES.crate!);
    }
  }
}

/** Kinds that lie flat on the floor, under the furniture. */
const FLAT = new Set<DecorKind>(['rug', 'ring', 'summoning-circle', 'trapdoor', 'balcony', 'chandelier', 'bones', 'skeleton', 'cobweb', 'moon-pool', 'pit']);

/**
 * The castle's furnishings (town-life.ts castleDecor): banners and torch brackets on the walls, the banquet spread,
 * weapon racks, bookshelves, the treasury's gold, every room's furniture and the things to do in it. Torch flames
 * flicker live (world.ts, drawTorchGlow).
 */
export function castleArt(ctx: Ctx, f: Floor, seed: number, theme: Theme) {
  const style = f.keep?.style ?? 'stone', th = THEMES[theme];
  // The cellar level lies in shadow.
  ctx.globalAlpha = 0.28;
  for (const r of f.rooms ?? []) if (r.area === 'cellar') box(ctx, '#05040c', (r.x - 1) * TILE, (r.y - 1) * TILE, (r.w + 2) * TILE, (r.h + 2) * TILE);
  ctx.globalAlpha = 1;
  // A rug before the throne.
  const throne = f.rooms!.find(r => r.kind === 'throne');
  if (throne) { const cx = (throne.x + (throne.w >> 1)) * TILE; box(ctx, '#6a1a2a', cx - TILE - 2, throne.y * TILE + 8, 3 * TILE + 4, 2); }
  const decor = castleDecor(f);
  const order = decor.map((d, i) => ({ d, i })).sort((a, b) => (FLAT.has(a.d.kind) ? 0 : 1) - (FLAT.has(b.d.kind) ? 0 : 1) || a.d.at.y - b.d.at.y || a.i - b.i);
  for (const { d } of order) drawDecor(ctx, d, d.at.x * TILE, d.at.y * TILE, ihash(seed, d.at.x, d.at.y), style, th);
}
