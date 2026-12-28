// Town art (town-gen.ts): the floor tiles under the roofs, furniture by the kind of building it stands in,
// the things to do (Floor.features), and every building's roof, front and hanging sign, so a weapon shop
// reads differently from a bakery at a glance. Drawn once per visit into the floor canvas and one small
// canvas per roof (interior-draw.ts renderFloor / renderRoofs).
import { box, ink } from '../art';
import { ihash } from './noise';
import { T, type Building, type BuildingKind, type Feature, type Floor } from './interior';
import { roofFront, roofWindows, twoStoreys } from './town-kinds';
import { HOME_SKIN, type TownSkin } from './town-skin';

const TILE = 12;
type Ctx = CanvasRenderingContext2D;

/** The look of the town being drawn (town-skin.ts): what it is built of outside. Drawing is synchronous, a town at a time. */
let S: TownSkin = HOME_SKIN, plaster = '', plasterDark = '', stone = '', stoneTop = '', wood = '', woodL = '';
export function wearSkin(s: TownSkin) { S = s; plaster = s.plaster[0]; plasterDark = s.plasterDark; stone = s.stone; stoneTop = s.stoneTop; wood = s.wood; woodL = s.woodLight; }
const BOOKS = ['#b8483c', '#3c6cb8', '#c8a03c', '#4a8a4c', '#8a4aa8'];
const BLOOM = ['#f4ecd8', '#ffd040', '#e86a8a', '#b48aff'];

/** What the art needs to know about a town, worked out once per floor. */
export interface TownArt { owner: Int16Array; feat: Map<number, Feature> }
export function townArt(f: Floor): TownArt {
  const owner = new Int16Array(f.w * f.h).fill(-1);
  (f.buildings ?? []).forEach((b, i) => { for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.w; x++) owner[y * f.w + x] = i; });
  const feat = new Map<number, Feature>();
  for (const ft of f.features ?? []) feat.set(ft.at.y * f.w + ft.at.x, ft);
  return { owner, feat };
}

/** Town-only tiles (the floor art underneath roofs, streets and gardens). */
export function townTile(ctx: Ctx, f: Floor, art: TownArt, t: number, x: number, y: number, px: number, py: number, h: number, at: (x: number, y: number) => number, sea: string) {
  const bi = art.owner[y * f.w + x], b: Building | null = bi >= 0 ? f.buildings![bi] : null, kind = b?.kind;
  const ft = art.feat.get(y * f.w + x);
  const grass = () => { box(ctx, (x + y) % 2 ? S.turf : S.turf2, px, py, TILE, TILE); if (h % 5 === 0) box(ctx, '#ffffff10', px + (h >>> 4) % 9, py + (h >>> 8) % 9, 2, 1); if (h % 7 === 1) box(ctx, S.blade, px + (h >>> 5) % 10, py + (h >>> 9) % 9, 1, 2); };
  const plank = () => {
    const dark = kind === 'tavern' || kind === 'warehouse' || kind === 'stable' || kind === 'mill' || kind === 'curios', pale = kind === 'bank' || kind === 'museum' || kind === 'bathhouse' || kind === 'church';
    if (pale) {
      // Flagstones.
      box(ctx, (x + y) % 2 ? '#b4b0c0' : '#a8a4b6', px, py, TILE, TILE);
      box(ctx, '#00000018', px, py + TILE - 1, TILE, 1); box(ctx, '#00000018', px + TILE - 1, py, 1, TILE);
      return;
    }
    box(ctx, dark ? '#7e5634' : '#9a6a40', px, py, TILE, TILE);
    for (let k = 0; k < TILE; k += 4) box(ctx, dark ? '#644226' : '#7a5030', px, py + k, TILE, 1);
    box(ctx, dark ? '#946a44' : '#b07a4c', px + ((y * 5 + (h & 3)) % 9), py + 1, 1, 3);
    if (kind === 'stable' && h % 3 === 0) box(ctx, '#d8b858', px + (h >>> 4) % 8, py + (h >>> 7) % 8, 3, 1);
  };
  const cobble = () => {
    box(ctx, (x + y) % 2 ? S.pave : S.pave2, px, py, TILE, TILE);
    box(ctx, S.paveDark, px + (h % 6), py + ((h >>> 3) % 7), 5, 4);
    box(ctx, S.paveLight, px + ((h >>> 6) % 8), py + ((h >>> 9) % 8), 3, 2);
    box(ctx, '#00000014', px, py + 5, TILE, 1); box(ctx, '#00000014', px + (y % 2 ? 3 : 8), py, 1, TILE);
  };
  const dirt = () => {
    grass();
    const g = (dx: number, dy: number) => { const v = at(x + dx, y + dy); return v === T.Floor || v === T.Flower || v === T.Tree || v === T.Hedge; };
    const l = g(-1, 0) ? 2 : 0, r = g(1, 0) ? 2 : 0, u = g(0, -1) ? 2 : 0, d = g(0, 1) ? 2 : 0;
    box(ctx, (x + y) % 2 ? S.road : S.road2, px + l, py + u, TILE - l - r, TILE - u - d);
    box(ctx, S.roadDark, px + 2 + (h % 6), py + 2 + ((h >>> 3) % 6), 3, 2);
    if (h % 3 === 0) box(ctx, S.roadLight, px + 2 + ((h >>> 6) % 7), py + 2 + ((h >>> 9) % 7), 2, 1);
  };
  /** The ground a thing stands on: floorboards indoors, paving where the square is, else grass. */
  const ground = () => {
    if (b) return plank();
    const n = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => at(x + dx, y + dy));
    if (n.filter(v => v === T.Cobble).length >= 2) return cobble();
    if (n.filter(v => v === T.Hazard || v === T.Bridge).length >= 3) return box(ctx, sea, px, py, TILE, TILE);
    grass();
  };
  const shadow = () => box(ctx, '#00000030', px + 1, py + 9, 10, 3);
  switch (t) {
    case T.Plank: plank(); if (at(x, y - 1) === T.BWall || at(x, y - 1) === T.Secret) box(ctx, '#00000040', px, py, TILE, 3); break;
    case T.Door: plank(); box(ctx, wood, px + 2, py, TILE - 4, TILE); box(ctx, '#7a5434', px + 3, py + 1, TILE - 6, TILE - 2); break;
    case T.Cobble: cobble(); break;
    case T.Path: dirt(); break;
    case T.BWall: {
      if (b && b.enter) {
        // Interior wall, seen from above when the roof is lifted: plaster with a dark cap.
        const below = at(x, y + 1), open = below !== T.BWall && below !== T.Wall && y < b.y + b.h - 1;
        box(ctx, open ? plaster : plasterDark, px, py, TILE, TILE);
        if (open) box(ctx, '#3c3028', px, py, TILE, 3);
        else { box(ctx, S.wood, px + 1, py + 1, TILE - 2, TILE - 2); box(ctx, '#00000030', px, py + TILE - 1, TILE, 1); }
        if (open) { box(ctx, '#00000020', px, py + 7, TILE, 1); if (y === b.y && (x - b.x) % 3 === 1) { box(ctx, ink, px + 3, py + 4, 6, 5); box(ctx, '#a8d8f0', px + 4, py + 5, 4, 3); } }
      } else {
        // Terrace, town wall and castle stone: battlements where it faces the open.
        box(ctx, stone, px, py, TILE, TILE);
        box(ctx, stoneTop, px, py, TILE, 3);
        box(ctx, '#00000030', px + (y % 2 ? 2 : 7), py + 3, 1, TILE - 3);
        box(ctx, '#00000030', px, py + 7, TILE, 1);
        box(ctx, ink, px, py + TILE - 1, TILE, 1);
        if (!b && at(x, y - 1) !== T.BWall) { box(ctx, ink, px, py - 4, 5, 5); box(ctx, stoneTop, px + 1, py - 3, 3, 4); box(ctx, ink, px + 7, py - 4, 5, 5); box(ctx, stoneTop, px + 8, py - 3, 3, 4); }
      }
      break;
    }
    case T.Counter: {
      if (!b) {
        // A market stall: a striped awning over a table of wares.
        ground();
        box(ctx, wood, px + 1, py + 5, TILE - 2, 6);
        box(ctx, ['#e0604a', '#5f9de0', '#e8a040', '#7cc65a'][h % 4], px + 3, py + 6, 2, 2); box(ctx, ['#9ff0c8', '#f4ecd8', '#e86a8a'][(h >>> 2) % 3], px + 7, py + 6, 2, 2);
        const aw = [S.banner, S.cloth, S.cloth2][(h >>> 4) % 3];
        for (let k = 0; k < TILE; k += 3) box(ctx, k % 6 ? '#f4ecd8' : aw, px + k, py - 3, 3, 6);
        box(ctx, ink, px, py + 3, TILE, 1); box(ctx, wood, px, py - 3, 1, 14); box(ctx, wood, px + TILE - 1, py - 3, 1, 14);
        break;
      }
      plank();
      if (kind === 'library' || kind === 'school') {
        box(ctx, '#4a3020', px, py - 4, TILE, TILE + 3);
        for (let k = 0; k < 2; k++) for (let j = 0; j < 5; j++) box(ctx, BOOKS[(h >>> (j + k * 5)) % 5], px + 1 + j * 2, py - 3 + k * 6, 2, 5);
      } else if (kind === 'church') {
        box(ctx, '#00000030', px, py + 9, TILE, 2);
        box(ctx, '#6e4a2e', px, py + 3, TILE, 6); box(ctx, woodL, px, py + 3, TILE, 2);
      } else {
        box(ctx, '#00000030', px, py + 10, TILE, 2);
        box(ctx, wood, px, py + 2, TILE, 9);
        box(ctx, woodL, px, py + 2, TILE, 3);
        const v = h % 3;
        if ((kind === 'armory' || kind === 'weapons') && v) { box(ctx, '#c8d0dc', px + 3, py - 2, 1, 7); box(ctx, '#c8a050', px + 2, py + 3, 3, 1); if (v === 2) { box(ctx, '#8a94a8', px + 7, py, 3, 3); } }
        else if (kind === 'shop' && v) { box(ctx, '#c84040', px + 3, py, 3, 3); box(ctx, '#40a0c8', px + 7, py + 1, 2, 2); }
        else if (kind === 'inn' || kind === 'tavern') { box(ctx, '#e8d8a0', px + 3, py, 2, 3); box(ctx, '#f4f0e8', px + 3, py, 2, 1); if (v) box(ctx, '#e8d8a0', px + 7, py, 2, 3); }
        else if (kind === 'bakery') { box(ctx, '#d8a050', px + 2, py + 1, 4, 2); box(ctx, '#b87830', px + 7, py, 3, 3); }
        else if (kind === 'alchemist' || kind === 'herbalist') { box(ctx, ['#7cd8a0', '#e86a8a', '#9fb4ff'][v], px + 3, py, 2, 3); box(ctx, '#f4f0e8', px + 3, py - 1, 2, 1); if (v) box(ctx, '#7cc65a', px + 7, py + 1, 3, 2); }
        else if (kind === 'magic') { box(ctx, '#b48aff', px + 3, py, 3, 3); box(ctx, '#ffffff', px + 4, py, 1, 1); if (v) box(ctx, '#9ff0ff', px + 8, py + 1, 2, 2); }
        else if (kind === 'jeweler') { box(ctx, '#2a2438', px + 2, py + 1, 8, 2); box(ctx, '#9ff0ff', px + 3, py + 1, 1, 1); box(ctx, '#e86a8a', px + 6, py + 1, 1, 1); box(ctx, '#ffe066', px + 8, py + 1, 1, 1); }
        else if (kind === 'tailor') { box(ctx, ['#e86a8a', '#5f9de0', '#e8a040'][v], px + 2, py, 4, 3); box(ctx, '#f4ecd8', px + 7, py + 1, 3, 2); }
        else if (kind === 'bank') { box(ctx, '#ffd040', px + 3, py + 1, 2, 2); box(ctx, '#ffd040', px + 6, py, 2, 3); box(ctx, '#fff6a8', px + 6, py, 2, 1); }
        else if (kind === 'post') { box(ctx, '#f4ecd8', px + 2, py + 1, 4, 2); box(ctx, '#d84a4a', px + 3, py + 1, 1, 1); if (v) box(ctx, '#f4ecd8', px + 7, py, 3, 2); }
        else if (kind === 'fishmonger') { box(ctx, '#9fc4d8', px + 2, py + 1, 5, 2); box(ctx, '#f4f0e8', px + 2, py + 1, 1, 1); if (v) box(ctx, '#7aa8c0', px + 6, py, 4, 2); }
        else if (kind === 'butcher') { box(ctx, '#d87a7a', px + 2, py, 4, 3); box(ctx, '#f4e0d8', px + 3, py + 1, 2, 1); if (v) box(ctx, '#a83c3c', px + 7, py + 1, 3, 2); }
        else if (kind === 'cartographer') { box(ctx, '#e8dcc0', px + 2, py, 7, 3); box(ctx, '#d84a4a', px + 5, py + 1, 1, 1); box(ctx, '#3c6cb8', px + 3, py + 1, 2, 1); }
        else if (kind === 'carpenter') { box(ctx, '#d8b878', px + 2, py + 1, 7, 1); box(ctx, '#8a94a8', px + 3, py - 1, 4, 2); }
        else if (kind === 'curios') { box(ctx, ['#c8a050', '#7cd8a0', '#b48aff'][v], px + 3, py, 3, 3); box(ctx, '#f4ecd8', px + 7, py + 1, 2, 2); }
        else if (kind === 'guild' || kind === 'watch') { box(ctx, '#e8dcc0', px + 2, py + 1, 5, 2); box(ctx, '#2a2438', px + 8, py, 1, 3); }
      }
      break;
    }
    case T.Altar:
      if (!b) { grass(); box(ctx, ink, px + 1, py + 2, 10, 10); box(ctx, stone, px + 2, py + 3, 8, 8); box(ctx, '#ffe066', px + 5, py, 2, 5); break; }
      plank();
      box(ctx, '#00000030', px, py + 10, TILE, 2);
      box(ctx, ink, px, py + 3, 12, 9); box(ctx, '#d8d4e8', px + 1, py + 4, 10, 7); box(ctx, '#b8343c', px + 1, py + 4, 10, 2);
      box(ctx, '#ffe066', px + 5, py - 2, 2, 6); box(ctx, '#ffe066', px + 3, py - 1, 6, 1);
      box(ctx, '#f4f0e8', px + 1, py + 1, 1, 3); box(ctx, '#ffb04a', px + 1, py, 1, 1); box(ctx, '#f4f0e8', px + 10, py + 1, 1, 3); box(ctx, '#ffb04a', px + 10, py, 1, 1);
      break;
    case T.Down:
      plank();
      if (ft?.kind === 'trapdoor') {
        // Nailed shut: boards across, and a padlock for good measure.
        box(ctx, ink, px + 1, py + 1, TILE - 2, TILE - 2); box(ctx, '#6e4a2e', px + 2, py + 2, TILE - 4, TILE - 4);
        box(ctx, '#4a3020', px + 2, py + 5, TILE - 4, 1); box(ctx, '#4a3020', px + 2, py + 8, TILE - 4, 1);
        box(ctx, '#8a94a8', px + 1, py + 3, TILE - 2, 1); box(ctx, '#c8a050', px + 5, py + 6, 3, 3); box(ctx, ink, px + 6, py + 7, 1, 1);
        break;
      }
      // A trapdoor to the cellar, propped open on a ladder.
      box(ctx, ink, px + 1, py + 1, TILE - 2, TILE - 2); box(ctx, '#1a1410', px + 2, py + 2, TILE - 4, TILE - 4);
      for (let k = 3; k < TILE - 2; k += 3) box(ctx, woodL, px + 3, py + k, TILE - 6, 1);
      box(ctx, '#6e4a2e', px + 1, py - 2, TILE - 2, 3);
      break;
    case T.Stairs:
      if (b || ((at(x - 1, y) === T.BWall || at(x + 1, y) === T.BWall) && at(x, y + 1) !== T.Road && at(x, y - 1) !== T.Cobble && at(x, y - 1) !== T.Road)) {
        // A ladder or an outside stair up a wall.
        if (b) plank(); else grass();
        box(ctx, wood, px + 2, py - 6, 2, TILE + 6); box(ctx, wood, px + TILE - 4, py - 6, 2, TILE + 6);
        for (let k = -5; k < TILE; k += 3) box(ctx, woodL, px + 2, py + k, TILE - 4, 1);
      } else {
        // Broad stone steps (the great stairs).
        for (let k = 0; k < 4; k++) { box(ctx, k % 2 ? stoneTop : stone, px, py + k * 3, TILE, 3); box(ctx, '#00000030', px, py + k * 3 + 2, TILE, 1); }
      }
      break;
    case T.Bridge: {
      box(ctx, sea, px, py, TILE, TILE);
      const vert = at(x, y - 1) === T.Bridge || at(x, y + 1) === T.Bridge || at(x, y - 1) === T.Road || at(x, y + 1) === T.Road || at(x, y - 1) === T.Path || at(x, y + 1) === T.Path;
      if (vert && at(x - 1, y) !== T.Bridge && at(x + 1, y) !== T.Bridge || vert && (at(x, y - 1) === T.Bridge || at(x, y + 1) === T.Bridge) && at(x - 1, y) !== T.Cobble && at(x + 1, y) !== T.Cobble) {
        // Planks across the way you walk: a bridge over the stream.
        box(ctx, '#7a5434', px + 1, py, TILE - 2, TILE);
        for (let k = 0; k < TILE; k += 3) box(ctx, '#9a6e44', px + 1, py + k, TILE - 2, 2);
        if (at(x - 1, y) !== T.Bridge) box(ctx, '#4a3020', px, py, 2, TILE);
        if (at(x + 1, y) !== T.Bridge) box(ctx, '#4a3020', px + TILE - 2, py, 2, TILE);
      } else {
        box(ctx, '#7a5434', px, py + 1, TILE, TILE - 2);
        for (let k = 1; k < TILE; k += 3) box(ctx, '#9a6e44', px + k - 1, py + 1, 2, TILE - 2);
        if (at(x, y - 1) !== T.Bridge) box(ctx, '#4a3020', px, py, TILE, 2);
        if (at(x, y + 1) !== T.Bridge) box(ctx, '#4a3020', px, py + TILE - 2, TILE, 2);
        if (at(x + 1, y) === T.Hazard) { box(ctx, ink, px + TILE - 3, py - 2, 3, 6); box(ctx, wood, px + TILE - 2, py - 1, 1, 4); }
      }
      break;
    }
    case T.Hedge:
      grass();
      box(ctx, ink, px, py - 3, TILE, TILE + 2);
      box(ctx, S.leaf, px + 1, py - 2, TILE - 2, TILE);
      box(ctx, S.leafLight, px + 2, py - 2, TILE - 5, 4);
      box(ctx, S.leafDark, px + 1 + (h % 7), py + 3, 2, 2);
      if (h % 4 === 0) box(ctx, BLOOM[(h >>> 3) % 4], px + 3 + (h >>> 5) % 5, py, 2, 2);
      break;
    case T.Flower:
      grass();
      for (let k = 0; k < 3; k++) {
        const fx = px + 1 + ((h >>> (k * 4)) % 9), fy = py + 1 + ((h >>> (k * 4 + 12)) % 9);
        box(ctx, S.leafDark, fx, fy + 1, 1, 2);
        box(ctx, BLOOM[(h >>> (k * 3 + 20)) % 4], fx - 1, fy - 1, 3, 2);
      }
      break;
    case T.Field: {
      box(ctx, '#8a6438', px, py, TILE, TILE);
      const crop = ['#7cc65a', '#e8c850', '#5cac4c'][ihash(7, x >> 3, y >> 2) % 3];
      for (let k = 1; k < TILE; k += 4) { box(ctx, '#6e4c2a', px, py + k + 2, TILE, 1); box(ctx, crop, px + (k % 3) + 1, py + k, 2, 2); box(ctx, crop, px + (k % 3) + 6, py + k, 2, 2); }
      break;
    }
    case T.Locked:
      if (b && b.enter && y < b.y + b.h - 1) {
        if (y === b.y) {
          // The vault: a round steel door with a wheel.
          box(ctx, plasterDark, px, py, TILE, TILE);
          box(ctx, ink, px, py - 2, 12, 14); box(ctx, '#8a94a8', px + 1, py - 1, 10, 12); box(ctx, '#c8d0dc', px + 2, py, 8, 2);
          box(ctx, ink, px + 4, py + 3, 4, 4); box(ctx, '#ffd040', px + 5, py + 4, 2, 2); box(ctx, '#5a6478', px + 1, py + 9, 10, 1);
          for (const [bx, by] of [[2, 3], [9, 3], [2, 8], [9, 8]]) box(ctx, '#5a6478', px + bx, py + by, 1, 1);
        } else {
          // A cell door: iron bars.
          plank();
          box(ctx, ink, px + 3, py - 2, 6, 14);
          for (let k = 0; k < TILE; k += 3) box(ctx, '#8a94a8', px + 4, py - 1 + k, 4, 1);
          box(ctx, '#5a6478', px + 5, py - 2, 2, 14); box(ctx, '#c8a050', px + 4, py + 5, 2, 2);
        }
      } else plank();
      break;
    case T.Table: {
      ground(); shadow();
      box(ctx, ink, px, py + 1, 12, 9); box(ctx, woodL, px + 1, py + 2, 10, 6); box(ctx, wood, px + 1, py + 8, 10, 1);
      if (ft) break;
      const v = h % 3;
      if (kind === 'tavern' || kind === 'inn') { box(ctx, '#e8d8a0', px + 2, py + 3, 2, 3); box(ctx, '#f4f0e8', px + 2, py + 3, 2, 1); box(ctx, '#f4f0e8', px + 6, py + 4, 4, 2); if (v) box(ctx, '#e8d8a0', px + 8, py + 2, 2, 2); }
      else if (kind === 'guild' || kind === 'cartographer' || kind === 'hall') { box(ctx, '#e8dcc0', px + 2, py + 3, 8, 4); box(ctx, '#3c6cb8', px + 3, py + 4, 3, 1); box(ctx, '#d84a4a', px + 7, py + 5, 1, 1); box(ctx, '#4a8a4c', px + 5, py + 5, 2, 1); }
      else if (kind === 'school') { box(ctx, '#2a2438', px + 3, py + 3, 5, 4); box(ctx, '#f4ecd8', px + 4, py + 4, 2, 1); }
      else if (kind === 'library') { box(ctx, BOOKS[v], px + 2, py + 3, 4, 3); box(ctx, '#f4ecd8', px + 7, py + 4, 3, 3); }
      else { box(ctx, '#f4f0e8', px + 3, py + 3, 4, 3); box(ctx, '#c88a3c', px + 4, py + 4, 2, 1); if (v) { box(ctx, '#f4f0e8', px + 9, py + 2, 1, 3); box(ctx, '#ffb04a', px + 9, py + 1, 1, 1); } }
      break;
    }
    case T.Bed: {
      plank(); shadow();
      box(ctx, ink, px + 1, py - 3, 10, 14); box(ctx, '#6e4a2e', px + 2, py - 2, 8, 12);
      box(ctx, '#f4ecd8', px + 3, py - 1, 6, 3);
      box(ctx, ['#3c6cb8', '#b8483c', '#4a8a4c', '#8a4aa8'][h % 4], px + 2, py + 3, 8, 6); box(ctx, '#ffffff30', px + 2, py + 3, 8, 1);
      break;
    }
    case T.Shelf: {
      plank();
      const k0 = kind ?? 'house';
      if (k0 === 'hall') {
        // The town's banners on the wall.
        const c = ['#b8343c', '#2c4cb0', '#3c8a4c'][h % 3];
        box(ctx, ink, px + 2, py - 5, 8, 14); box(ctx, c, px + 3, py - 4, 6, 11); box(ctx, '#ffe066', px + 5, py - 2, 2, 4); box(ctx, '#c8a050', px + 1, py - 5, 10, 1);
        break;
      }
      box(ctx, ink, px, py - 5, TILE, TILE + 4); box(ctx, '#4a3020', px + 1, py - 4, TILE - 2, TILE + 2); box(ctx, '#6e4a2e', px + 1, py + 1, TILE - 2, 1);
      for (let r = 0; r < 2; r++) {
        const yy = py - 3 + r * 6;
        for (let j = 0; j < 3; j++) {
          const xx = px + 2 + j * 3, v = (h >>> (j * 3 + r * 9)) % 5;
          if (k0 === 'weapons' || k0 === 'armory' || k0 === 'watch') { if (v < 3) { box(ctx, '#c8d0dc', xx, yy - 1, 1, 5); box(ctx, '#c8a050', xx - 1, yy + 3, 3, 1); } else { box(ctx, '#8a94a8', xx - 1, yy, 3, 3); box(ctx, woodL, xx, yy + 3, 1, 2); } }
          else if (k0 === 'magic' || k0 === 'fortune') { box(ctx, ['#b48aff', '#9ff0ff', '#ff9ad8', '#ffe066', '#7cd8a0'][v], xx - 1, yy + 1, 3, 3); box(ctx, '#ffffff', xx, yy + 1, 1, 1); }
          else if (k0 === 'alchemist' || k0 === 'herbalist') { box(ctx, ['#7cd8a0', '#e86a8a', '#9fb4ff', '#ffd040', '#c8803c'][v], xx - 1, yy + 1, 2, 4); box(ctx, '#f4f0e8', xx - 1, yy, 2, 1); if (k0 === 'herbalist' && v > 2) box(ctx, '#4a8a4c', xx - 1, yy, 3, 2); }
          else if (k0 === 'bakery') { box(ctx, v % 2 ? '#d8a050' : '#b87830', xx - 1, yy + 2, 3, 2); box(ctx, '#e8c078', xx - 1, yy + 2, 3, 1); }
          else if (k0 === 'tailor') box(ctx, ['#e86a8a', '#5f9de0', '#e8a040', '#7cc65a', '#b48aff'][v], xx - 1, yy, 3, 5);
          else if (k0 === 'jeweler') { box(ctx, '#2a2438', xx - 1, yy + 2, 3, 3); box(ctx, ['#9ff0ff', '#e86a8a', '#ffe066', '#7cd8a0', '#ffffff'][v], xx, yy + 3, 1, 1); }
          else if (k0 === 'bank') { box(ctx, '#8a94a8', xx - 1, yy + 1, 3, 4); box(ctx, '#ffd040', xx, yy + 2, 1, 1); }
          else if (k0 === 'post') { box(ctx, '#2a2018', xx - 1, yy, 3, 5); if (v < 3) box(ctx, '#f4ecd8', xx - 1, yy + 2, 2, 2); }
          else if (k0 === 'fishmonger') { box(ctx, '#9fc4d8', xx - 1, yy + 1, 3, 2); box(ctx, '#7aa8c0', xx - 1, yy + 3, 2, 1); }
          else if (k0 === 'butcher') { box(ctx, '#d87a7a', xx - 1, yy, 2, 5); box(ctx, '#f4e0d8', xx - 1, yy + 1, 1, 2); box(ctx, '#3a3a40', xx, yy - 1, 1, 1); }
          else if (k0 === 'carpenter') { box(ctx, '#d8b878', xx - 1, yy, 1, 5); box(ctx, '#b89858', xx + 1, yy + 1, 1, 4); }
          else if (k0 === 'cartographer') { box(ctx, '#e8dcc0', xx - 1, yy + 1, 3, 3); box(ctx, '#b8a684', xx, yy + 2, 1, 1); }
          else if (k0 === 'mage' || k0 === 'library' || k0 === 'manor' || k0 === 'school' || k0 === 'guild') box(ctx, BOOKS[v], xx - 1, yy, 2 + (v & 1), 5);
          else if (k0 === 'shipwright' || k0 === 'mill') { box(ctx, '#c8b078', xx - 1, yy + 1, 3, 3); box(ctx, '#8a7448', xx - 1, yy + 2, 3, 1); }
          else if (v < 2) { box(ctx, '#f4f0e8', xx - 1, yy + 2, 3, 2); } else if (v < 4) { box(ctx, ['#c84040', '#40a0c8', '#c8a050'][v % 3], xx - 1, yy + 1, 2, 4); } else box(ctx, '#8a6a4a', xx - 1, yy + 2, 3, 3);
        }
      }
      break;
    }
    case T.Barrel: {
      ground(); shadow();
      const v = kind === 'mill' ? 2 : kind === 'tavern' || kind === 'inn' ? 0 : h % 3;
      if (kind === 'stable') { box(ctx, ink, px, py + 3, 12, 8); box(ctx, wood, px + 1, py + 4, 10, 6); box(ctx, '#5a9ad8', px + 2, py + 5, 8, 3); break; }
      if (v === 0) {
        box(ctx, ink, px + 2, py - 1, 8, 12); box(ctx, '#8a5a34', px + 3, py, 6, 10); box(ctx, '#a87444', px + 3, py, 6, 3);
        box(ctx, '#4a4a58', px + 3, py + 3, 6, 1); box(ctx, '#4a4a58', px + 3, py + 7, 6, 1);
        if (kind === 'tavern' || kind === 'inn') box(ctx, '#c8a050', px + 5, py + 5, 2, 2);
      } else if (v === 1) {
        box(ctx, ink, px + 1, py, 10, 11); box(ctx, '#a88450', px + 2, py + 1, 8, 9); box(ctx, '#c8a470', px + 2, py + 1, 8, 2);
        box(ctx, '#7a5c34', px + 2, py + 5, 8, 1); box(ctx, '#7a5c34', px + 5, py + 1, 1, 9);
      } else {
        box(ctx, ink, px + 1, py + 2, 10, 9); box(ctx, '#e0d4b0', px + 2, py + 3, 8, 7); box(ctx, '#c4b690', px + 2, py + 8, 8, 2);
        box(ctx, ink, px + 4, py, 5, 4); box(ctx, '#e8dcc0', px + 5, py + 1, 3, 3); box(ctx, '#8a6040', px + 5, py + 3, 3, 1);
      }
      break;
    }
    case T.Hearth: {
      plank();
      if (kind === 'bakery') {
        // The oven: a brick dome with a glowing mouth and a loaf on the peel.
        box(ctx, ink, px, py - 6, 12, 17); box(ctx, '#a85a3c', px + 1, py - 5, 10, 15); box(ctx, '#c87a54', px + 1, py - 5, 10, 3);
        box(ctx, ink, px + 3, py + 2, 6, 6); box(ctx, '#ff8a2a', px + 4, py + 3, 4, 4); box(ctx, '#ffe066', px + 5, py + 5, 2, 2); box(ctx, '#d8a050', px + 4, py + 9, 4, 2);
      } else if (kind === 'armory' || kind === 'weapons') {
        // The forge: coals under a hood, the anvil before it.
        box(ctx, ink, px, py - 6, 12, 17); box(ctx, '#5a5868', px + 1, py - 5, 10, 15); box(ctx, '#7a7888', px + 1, py - 5, 10, 3);
        box(ctx, '#2a1a14', px + 2, py + 1, 8, 5); box(ctx, '#ff6a20', px + 3, py + 3, 6, 3); box(ctx, '#ffe066', px + 5, py + 4, 2, 1);
        box(ctx, ink, px + 3, py + 7, 6, 4); box(ctx, '#3a3a48', px + 4, py + 8, 4, 2);
      } else if (ft?.kind === 'cauldron' || kind === 'alchemist') {
        box(ctx, '#00000030', px, py + 9, 12, 3);
        box(ctx, '#ff8a2a', px + 3, py + 9, 6, 2); box(ctx, ink, px + 1, py + 1, 10, 9); box(ctx, '#2e2a3a', px + 2, py + 2, 8, 7);
        box(ctx, '#6ad84a', px + 3, py + 2, 6, 2); box(ctx, '#c8ffa0', px + 4, py + 2, 1, 1); box(ctx, '#c8ffa0', px + 7, py, 1, 1); box(ctx, '#9fe870', px + 5, py - 2, 2, 2);
      } else {
        // A fireplace.
        box(ctx, ink, px, py - 6, 12, 17); box(ctx, '#6a5a58', px + 1, py - 5, 10, 15); box(ctx, '#8a7a76', px + 1, py - 5, 10, 2);
        box(ctx, '#2a1a14', px + 2, py + 1, 8, 8); box(ctx, '#ff8a2a', px + 3, py + 4, 6, 5); box(ctx, '#ffe066', px + 5, py + 6, 2, 3);
        if (kind === 'inn' || kind === 'tavern') box(ctx, '#3a3a40', px + 3, py - 1, 6, 3);
      }
      break;
    }
    case T.Rug: {
      plank();
      const [c1, c2] = kind === 'mage' ? ['#4a3a9a', '#c8b8ff'] : kind === 'fortune' ? ['#6a2a7a', '#ffe066'] : kind === 'museum' ? ['#8a2a3a', '#c8a050'] : ['#8a2a3a', '#c8a050'];
      box(ctx, c1, px, py, TILE, TILE);
      const e = (dx: number, dy: number) => at(x + dx, y + dy) !== T.Rug;
      if (e(-1, 0)) box(ctx, c2, px, py, 1, TILE); if (e(1, 0)) box(ctx, c2, px + TILE - 1, py, 1, TILE);
      if (e(0, -1)) box(ctx, c2, px, py, TILE, 1); if (e(0, 1)) box(ctx, c2, px, py + TILE - 1, TILE, 1);
      if (kind === 'mage' || kind === 'fortune') { if ((x + y) % 2) { box(ctx, c2, px + 5, py + 4, 2, 4); box(ctx, c2, px + 4, py + 5, 4, 2); } else box(ctx, c2, px + 5, py + 5, 2, 2); }
      else if ((x + y) % 2) box(ctx, '#a83a4a', px + 3, py + 3, 6, 6);
      break;
    }
    case T.Grave: {
      grass();
      box(ctx, '#4a6a34', px + 2, py + 7, 8, 4); box(ctx, '#00000028', px + 2, py + 10, 8, 1);
      const v = h % 3;
      if (v === 0) { box(ctx, ink, px + 3, py - 2, 6, 10); box(ctx, '#a8a4b4', px + 4, py - 1, 4, 8); box(ctx, '#c8c4d4', px + 4, py - 1, 4, 2); box(ctx, '#7a7688', px + 5, py + 2, 2, 1); box(ctx, '#7a7688', px + 5, py + 4, 2, 1); }
      else if (v === 1) { box(ctx, ink, px + 4, py - 4, 4, 12); box(ctx, ink, px + 2, py - 1, 8, 4); box(ctx, '#b8b4c4', px + 5, py - 3, 2, 10); box(ctx, '#b8b4c4', px + 3, py, 6, 2); }
      else { box(ctx, ink, px + 2, py, 8, 8); box(ctx, '#8a8698', px + 3, py + 1, 6, 6); box(ctx, '#a8a4b4', px + 3, py + 1, 6, 1); box(ctx, '#5a8a4a', px + 3, py + 5, 3, 2); }
      if (ft) { box(ctx, '#e86a8a', px + 1, py + 8, 2, 2); box(ctx, '#f4ecd8', px + 9, py + 8, 2, 2); }
      break;
    }
    case T.Fence: {
      grass();
      const up = at(x, y - 1) === T.Fence, dn = at(x, y + 1) === T.Fence, lf = at(x - 1, y) === T.Fence, rt = at(x + 1, y) === T.Fence;
      const c = '#8a6a44', d = '#5a4228';
      if (lf || rt || (!up && !dn)) { box(ctx, d, px + (lf ? 0 : 4), py + 4, TILE - (lf ? 0 : 4) - (rt ? 0 : 4), 1); box(ctx, c, px + (lf ? 0 : 4), py + 3, TILE - (lf ? 0 : 4) - (rt ? 0 : 4), 1); box(ctx, c, px + (lf ? 0 : 4), py + 7, TILE - (lf ? 0 : 4) - (rt ? 0 : 4), 1); }
      if (up) { box(ctx, c, px + 5, py - 2, 1, 6); box(ctx, c, px + 7, py - 2, 1, 6); }
      if (dn) { box(ctx, c, px + 5, py + 6, 1, 6); box(ctx, c, px + 7, py + 6, 1, 6); }
      box(ctx, ink, px + 4, py - 1, 4, 11); box(ctx, c, px + 5, py, 2, 9); box(ctx, '#a88458', px + 5, py, 2, 2);
      break;
    }
    case T.Statue: {
      const pool = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dy]) => at(x + dx, y + dy) === T.Hazard).length >= 3;
      if (pool) {
        // The fountain's heart: a bowl on a column, water spilling over.
        box(ctx, sea, px, py, TILE, TILE);
        box(ctx, ink, px + 3, py - 2, 6, 13); box(ctx, stoneTop, px + 4, py - 1, 4, 11);
        box(ctx, ink, px, py - 6, 12, 5); box(ctx, stone, px + 1, py - 5, 10, 3); box(ctx, '#9fe0ff', px + 2, py - 5, 8, 1);
        box(ctx, '#d8f4ff', px + 5, py - 10, 2, 5); box(ctx, '#9fe0ff', px + 1, py - 2, 1, 6); box(ctx, '#9fe0ff', px + 10, py - 2, 1, 6);
        break;
      }
      ground(); shadow();
      box(ctx, ink, px + 1, py + 4, 10, 7); box(ctx, stone, px + 2, py + 5, 8, 5); box(ctx, stoneTop, px + 2, py + 5, 8, 1);
      const v = kind === 'church' ? 3 : h % 3;
      if (v === 0) { box(ctx, ink, px + 3, py - 9, 6, 14); box(ctx, '#b8b4c4', px + 4, py - 8, 4, 12); box(ctx, '#d8d4e4', px + 4, py - 8, 2, 4); box(ctx, ink, px + 9, py - 7, 2, 9); box(ctx, '#c8c4d4', px + 9, py - 6, 1, 7); }
      else if (v === 1) { box(ctx, ink, px + 4, py - 10, 4, 15); box(ctx, '#b8b4c4', px + 5, py - 9, 2, 13); box(ctx, '#d8d4e4', px + 5, py - 9, 1, 13); box(ctx, '#ffe066', px + 5, py - 11, 2, 2); }
      else if (v === 2) { box(ctx, ink, px + 2, py - 6, 8, 11); box(ctx, '#a8a4b4', px + 3, py - 5, 6, 9); box(ctx, ink, px + 4, py - 9, 4, 4); box(ctx, '#c8c4d4', px + 5, py - 8, 2, 3); box(ctx, '#8a8698', px + 3, py - 1, 6, 1); }
      else { box(ctx, ink, px + 3, py - 8, 6, 13); box(ctx, '#f4f0e8', px + 4, py - 7, 4, 11); box(ctx, '#ffe066', px + 4, py - 9, 4, 1); box(ctx, '#e8d4b8', px + 5, py - 6, 2, 2); }
      break;
    }
    case T.Grate: {
      const n = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => at(x + dx, y + dy));
      if (n.some(v => v === T.Road)) { box(ctx, (x + y) % 2 ? S.road : S.road2, px, py, TILE, TILE); } else dirt();
      box(ctx, ink, px + 1, py + 2, 10, 8); box(ctx, '#14201a', px + 2, py + 3, 8, 6);
      for (let k = 3; k < 10; k += 2) box(ctx, '#6a6a78', px + k, py + 3, 1, 6);
      box(ctx, '#6ad84a', px + 4, py + 6, 1, 1); box(ctx, '#6ad84a', px + 7, py + 6, 1, 1);
      break;
    }
    case T.Sign: {
      ground(); shadow();
      box(ctx, wood, px + 5, py - 4, 2, 15);
      if (ft?.kind === 'notice') { box(ctx, ink, px + 1, py - 7, 10, 9); box(ctx, woodL, px + 2, py - 6, 8, 7); box(ctx, '#f4ecd8', px + 3, py - 5, 3, 4); box(ctx, '#f4ecd8', px + 7, py - 4, 2, 3); box(ctx, '#d84a4a', px + 4, py - 5, 1, 1); }
      else { box(ctx, ink, px - 1, py - 8, 11, 5); box(ctx, '#d8c49c', px, py - 7, 9, 3); box(ctx, ink, px + 2, py - 3, 11, 5); box(ctx, '#d8c49c', px + 3, py - 2, 9, 3); box(ctx, '#5a3c26', px + 1, py - 6, 5, 1); box(ctx, '#5a3c26', px + 6, py - 1, 5, 1); }
      break;
    }
    case T.Cart: {
      ground(); shadow();
      box(ctx, ink, px - 2, py + 1, 16, 8); box(ctx, '#8a6040', px - 1, py + 2, 14, 6); box(ctx, '#a87850', px - 1, py + 2, 14, 2);
      box(ctx, ink, px - 1, py + 6, 5, 5); box(ctx, '#4a3424', px, py + 7, 3, 3); box(ctx, ink, px + 8, py + 6, 5, 5); box(ctx, '#4a3424', px + 9, py + 7, 3, 3);
      if (h % 2) { box(ctx, '#d8b858', px, py - 2, 12, 5); box(ctx, '#b89838', px + 2, py - 1, 8, 1); } else { box(ctx, '#a88450', px + 1, py - 2, 4, 4); box(ctx, '#8a5a34', px + 7, py - 3, 4, 5); }
      box(ctx, wood, px + 12, py + 4, 4, 1);
      break;
    }
    case T.Hay:
      ground(); shadow();
      box(ctx, ink, px, py - 1, TILE, 12); box(ctx, '#d8b858', px + 1, py, TILE - 2, 10); box(ctx, '#e8cc70', px + 2, py, TILE - 5, 3);
      box(ctx, '#b89838', px + 2, py + 4, TILE - 4, 1); box(ctx, '#b89838', px + 3, py + 7, TILE - 6, 1);
      break;
    case T.Bench: {
      ground();
      if (kind === 'theatre') { box(ctx, ink, px, py + 2, 12, 8); box(ctx, '#6e4a2e', px, py + 3, 12, 6); box(ctx, '#a8283c', px + 1, py + 4, 10, 3); break; }
      box(ctx, '#00000030', px, py + 9, 12, 2);
      box(ctx, ink, px, py + 1, 12, 9); box(ctx, woodL, px + 1, py + 2, 10, 3); box(ctx, '#a87850', px + 1, py + 6, 10, 3); box(ctx, wood, px + 1, py + 5, 10, 1);
      if (kind === 'bathhouse') box(ctx, '#f4f0e8', px + 3, py + 5, 5, 3);
      break;
    }
    case T.Secret: {
      if (b) {
        // A wall like any other, but for the draught: the panel stands a finger open.
        plank();
        if (kind === 'library') { box(ctx, '#4a3020', px + 2, py - 4, TILE - 2, TILE + 3); for (let k = 0; k < 2; k++) for (let j = 0; j < 4; j++) box(ctx, BOOKS[(h >>> (j + k * 5)) % 5], px + 3 + j * 2, py - 3 + k * 6, 2, 5); }
        else { box(ctx, plasterDark, px + 2, py - 2, TILE - 2, TILE + 2); box(ctx, S.wood, px + 3, py - 1, TILE - 4, TILE); }
        box(ctx, '#0c0a12', px, py - 2, 2, TILE + 2);
      } else {
        box(ctx, stone, px, py, TILE, TILE); box(ctx, stoneTop, px, py, TILE, 3);
        box(ctx, ink, px + 3, py + 3, 6, 9); box(ctx, '#0c0a12', px + 4, py + 4, 4, 8);
        box(ctx, '#3c8a44', px + 1, py + 1, 3, 5); box(ctx, '#2c6a34', px + 8, py + 2, 3, 6); box(ctx, '#3c8a44', px + 7, py, 2, 3);
      }
      break;
    }
    case T.Stage: {
      box(ctx, '#b88a50', px, py, TILE, TILE);
      for (let k = 0; k < TILE; k += 4) box(ctx, '#9a7040', px + k, py, 1, TILE);
      if (at(x, y + 1) !== T.Stage) { box(ctx, '#6e4a2e', px, py + TILE - 3, TILE, 3); box(ctx, ink, px, py + TILE - 1, TILE, 1); }
      if (b && at(x, y - 1) === T.BWall) {
        // The curtain.
        box(ctx, '#8a1a2a', px, py - 6, TILE, 9); box(ctx, '#a8283c', px + 1, py - 6, 3, 9); box(ctx, '#a8283c', px + 7, py - 6, 3, 9); box(ctx, '#c8a050', px, py + 2, TILE, 1);
      }
      if (!b) {
        // A bandstand: posts at the corners.
        const cl = at(x - 1, y) !== T.Stage, cr = at(x + 1, y) !== T.Stage;
        if (cl) { box(ctx, ink, px, py - 8, 3, 14); box(ctx, '#f4ecd8', px + 1, py - 7, 1, 12); }
        if (cr) { box(ctx, ink, px + TILE - 3, py - 8, 3, 14); box(ctx, '#f4ecd8', px + TILE - 2, py - 7, 1, 12); }
        if (at(x, y - 1) !== T.Stage) { box(ctx, ink, px - 1, py - 10, TILE + 2, 4); box(ctx, '#3c8a6a', px, py - 9, TILE, 2); }
      }
      break;
    }
    case T.Rubble: {
      grass(); shadow();
      const v = h % 3;
      box(ctx, ink, px + 1, py + (v ? -3 : 1), 10, v ? 14 : 10); box(ctx, '#8a8698', px + 2, py + (v ? -2 : 2), 8, v ? 12 : 8); box(ctx, '#a8a4b4', px + 2, py + (v ? -2 : 2), 8, 2);
      box(ctx, '#6a6678', px + 4, py + 4, 5, 1); box(ctx, '#6a6678', px + 3, py + 7, 3, 1);
      box(ctx, '#5a8a4a', px + 2, py + 8, 4, 2); if (v === 2) box(ctx, '#5a8a4a', px + 7, py - 2, 3, 2);
      break;
    }
    case T.Prop: propArt(ctx, ft?.kind ?? (kind === 'stable' ? 'horse' : kind === 'shipwright' ? 'hull' : 'crate'), px, py, h, ground, shadow, sea, at(x - 1, y) === T.Prop, at(x + 1, y) === T.Prop); break;
  }
}

/** A tower's pointed roof: its tip at (cx, y), `w` wide at the eaves, `h` high, lit from the left. */
function cone(ctx: Ctx, cx: number, y: number, w: number, h: number, c: string) {
  for (let k = 0; k < h; k++) {
    const ww = Math.max(2, Math.round(w * (k + 1) / h / 2) * 2), x = cx - ww / 2;
    box(ctx, ink, x - 1, y + k, ww + 2, k === h - 1 ? 2 : 1); box(ctx, c, x, y + k, ww, 1);
    box(ctx, '#ffffff28', x, y + k, Math.ceil(ww / 4), 1); box(ctx, '#00000038', x + ww - Math.ceil(ww / 3), y + k, Math.ceil(ww / 3), 1);
  }
}

/** A tree on its tile: a clipped garden tree, or what grows wild in the country round the town. */
export function townTree(ctx: Ctx, px: number, py: number, h: number) {
  const L = S.leaf, hi = S.leafLight, lo = S.leafDark, kind = h % 3 === 0 ? 'round' : S.flora;
  box(ctx, '#00000030', px + 1, py + 9, 10, 3);
  /** Outlined rows, each [x, y, w, h]. */
  const blob = (c: string, ...rs: number[][]) => { for (const [x, y, w, hh] of rs) box(ctx, ink, px + x - 1, py + y - 1, w + 2, hh + 2); for (const [x, y, w, hh] of rs) box(ctx, c, px + x, py + y, w, hh); };
  switch (kind) {
    case 'pine': case 'snowpine':
      blob(wood, [5, 7, 2, 4]);
      blob(L, [5, -8, 2, 3], [4, -5, 4, 3], [2, -2, 8, 3], [3, 1, 6, 2], [1, 3, 10, 4]);
      for (const [x, y, w] of [[5, -8, 1], [4, -5, 2], [2, -2, 3], [1, 3, 4]]) box(ctx, kind === 'snowpine' ? '#f4f8ff' : hi, px + x, py + y, w + (kind === 'snowpine' ? 2 : 0), kind === 'snowpine' ? 2 : 1);
      box(ctx, lo, px + 7, py + 5, 4, 2);
      break;
    case 'cactus':
      blob(L, [5, -7, 3, 17], [1, -2, 2, 5], [1, 2, 5, 2], [10, -4, 2, 5], [7, 0, 5, 2]);
      box(ctx, hi, px + 5, py - 7, 1, 17); box(ctx, hi, px + 1, py - 2, 1, 5); box(ctx, lo, px + 7, py - 5, 1, 15);
      break;
    case 'deadtree': case 'spire':
      blob(wood, [5, -3, 2, 13], [2, -4, 2, 4], [2, 0, 4, 1], [9, -7, 1, 6], [6, -2, 4, 1]);
      box(ctx, woodL, px + 5, py - 3, 1, 13);
      break;
    case 'coral': case 'crystal': {
      const c = kind === 'coral' ? '#e88a8a' : '#b888e8';
      blob(c, [5, -7, 3, 17], [1, -1, 2, 6], [1, 4, 5, 2], [9, -3, 2, 6], [8, 3, 3, 2]);
      for (const [x, y] of [[5, -7], [1, -1], [9, -3]]) box(ctx, '#ffffff70', px + x, py + y, 1, 4);
      break;
    }
    default:   // round, jungle, reed, veil: a full crown
      blob(wood, [5, 6, 2, 5]);
      blob(L, [2, -5, 8, 12], [0, -3, 12, 8]);
      box(ctx, hi, px + 2, py - 5, 5, 3); box(ctx, hi, px + 1, py - 3, 3, 3); box(ctx, lo, px + 2, py + 5, 8, 2); box(ctx, lo, px + 9, py - 1, 3, 6);
  }
}

/** One-off things (Floor.features) that stand on a Prop tile. */
function propArt(ctx: Ctx, kind: string, px: number, py: number, h: number, ground: () => void, shadow: () => void, sea: string, left: boolean, right: boolean) {
  if (kind === 'boat') {
    box(ctx, sea, px, py, TILE, TILE);
    box(ctx, ink, px - 1, py + 2, 14, 8); box(ctx, '#8a5a34', px, py + 3, 12, 6); box(ctx, '#a87444', px, py + 3, 12, 2);
    box(ctx, '#5a3c26', px + 3, py + 5, 1, 4); box(ctx, '#5a3c26', px + 8, py + 5, 1, 4); box(ctx, ink, px + 5, py - 8, 2, 12); box(ctx, '#f4ecd8', px + 7, py - 7, 4, 6);
    return;
  }
  ground(); shadow();
  switch (kind) {
    case 'bounty-board':
      box(ctx, ink, px - 2, py - 6, 16, 14); box(ctx, '#8a6040', px - 1, py - 5, 14, 12);
      box(ctx, '#f4ecd8', px, py - 4, 4, 5); box(ctx, '#f4ecd8', px + 5, py - 3, 3, 4); box(ctx, '#e8dcc0', px + 9, py - 4, 3, 6); box(ctx, '#f4ecd8', px + 1, py + 2, 5, 4);
      box(ctx, '#d84a4a', px + 1, py - 4, 1, 1); box(ctx, '#d84a4a', px + 10, py - 4, 1, 1); box(ctx, '#2a2438', px + 6, py - 2, 1, 2);
      break;
    case 'trophy':
      box(ctx, ink, px + 1, py - 5, 10, 12); box(ctx, '#6e4a2e', px + 2, py - 4, 8, 10);
      if (h % 2) { box(ctx, '#e8e2cc', px + 4, py - 2, 4, 5); box(ctx, ink, px + 5, py, 1, 1); box(ctx, ink, px + 7, py, 1, 1); box(ctx, '#e8e2cc', px + 1, py - 7, 2, 5); box(ctx, '#e8e2cc', px + 9, py - 7, 2, 5); }
      else { box(ctx, '#8a94a8', px + 3, py - 3, 6, 7); box(ctx, '#c8d0dc', px + 4, py - 2, 2, 4); box(ctx, '#d84a4a', px + 5, py - 1, 2, 3); }
      break;
    case 'telescope':
      box(ctx, wood, px + 3, py + 2, 1, 9); box(ctx, wood, px + 8, py + 2, 1, 9); box(ctx, wood, px + 5, py + 1, 2, 9);
      box(ctx, ink, px + 1, py - 8, 5, 5); box(ctx, ink, px + 4, py - 5, 5, 5); box(ctx, ink, px + 7, py - 2, 4, 5);
      box(ctx, '#c8a050', px + 2, py - 7, 3, 3); box(ctx, '#c8a050', px + 5, py - 4, 3, 3); box(ctx, '#e8c870', px + 8, py - 1, 2, 3); box(ctx, '#9fe0ff', px + 2, py - 7, 2, 1);
      break;
    case 'cage':
      box(ctx, ink, px + 1, py - 5, 10, 15); box(ctx, '#2a2438', px + 2, py - 4, 8, 13);
      box(ctx, ['#6ad84a', '#ffb04a', '#b48aff'][h % 3], px + 4, py + 2, 4, 4); box(ctx, '#ffffff', px + 5, py + 3, 1, 1); box(ctx, '#ffffff', px + 7, py + 3, 1, 1);
      for (let k = 3; k < 10; k += 2) box(ctx, '#c8a050', px + k, py - 4, 1, 13);
      box(ctx, '#c8a050', px + 1, py - 5, 10, 1); box(ctx, '#c8a050', px + 5, py - 8, 2, 3);
      break;
    case 'horse':
      box(ctx, '#d8b858', px, py + 8, 12, 3);
      box(ctx, ink, px + 1, py - 2, 10, 11); box(ctx, ['#8a5a3a', '#5a4030', '#c8c0b0', '#3a3034'][h % 4], px + 2, py - 1, 8, 9);
      box(ctx, ink, px + 3, py - 8, 6, 8); box(ctx, ['#8a5a3a', '#5a4030', '#c8c0b0', '#3a3034'][h % 4], px + 4, py - 7, 4, 7); box(ctx, '#2a2018', px + 4, py - 8, 4, 2);
      box(ctx, '#f4ecd8', px + 5, py - 4, 2, 3); box(ctx, ink, px + 4, py - 5, 1, 1); box(ctx, ink, px + 7, py - 5, 1, 1);
      break;
    case 'exhibit': {
      box(ctx, ink, px + 2, py + 2, 8, 9); box(ctx, '#d8d4e8', px + 3, py + 3, 6, 7); box(ctx, '#f4f0ff', px + 3, py + 3, 6, 1);
      const v = h % 5;
      if (v === 0) { box(ctx, '#ffd040', px + 3, py - 3, 6, 4); box(ctx, '#ffd040', px + 3, py - 5, 1, 2); box(ctx, '#ffd040', px + 5, py - 5, 2, 2); box(ctx, '#ffd040', px + 8, py - 5, 1, 2); box(ctx, '#e03848', px + 5, py - 2, 2, 1); }
      else if (v === 1) { box(ctx, ink, px + 3, py - 6, 6, 8); box(ctx, '#a8a4b4', px + 4, py - 5, 4, 6); box(ctx, '#c8c4d4', px + 4, py - 5, 2, 2); }
      else if (v === 2) { box(ctx, '#8a6a4a', px + 5, py - 8, 2, 10); box(ctx, '#c8a050', px + 3, py - 1, 6, 1); }
      else if (v === 3) { box(ctx, ink, px + 3, py - 6, 6, 8); box(ctx, '#f4ecd8', px + 4, py - 5, 4, 6); box(ctx, ink, px + 5, py - 3, 1, 1); box(ctx, ink, px + 7, py - 3, 1, 1); box(ctx, '#d84a4a', px + 5, py - 1, 2, 1); }
      else { box(ctx, ink, px + 3, py - 5, 6, 7); box(ctx, '#7ad8c8', px + 4, py - 4, 4, 5); box(ctx, '#f4f0e8', px + 4, py - 6, 4, 1); }
      break;
    }
    case 'millstone':
      box(ctx, wood, px + 5, py - 10, 2, 12);
      box(ctx, ink, px - 1, py - 1, 14, 11); box(ctx, '#a8a4b4', px, py, 12, 9); box(ctx, '#c8c4d4', px, py, 12, 2); box(ctx, '#7a7688', px, py + 5, 12, 1); box(ctx, ink, px + 5, py + 2, 2, 2);
      box(ctx, '#f4f0e8', px + 9, py + 8, 3, 2);
      break;
    case 'hull':
      box(ctx, ink, px - (left ? 1 : 0), py - 2, TILE + (left ? 1 : 0) + (right ? 1 : 0), 12);
      box(ctx, '#8a5a34', px + (left ? 0 : 2), py - 1, TILE - (left ? 0 : 2) - (right ? 0 : 2), 10); box(ctx, '#a87444', px + (left ? 0 : 2), py - 1, TILE - (left ? 0 : 2) - (right ? 0 : 2), 2);
      for (let k = 1; k < TILE; k += 4) box(ctx, '#d8b878', px + k, py, 1, 8);
      box(ctx, '#5a3c26', px, py + 5, TILE, 1);
      break;
    case 'pigeons':
      box(ctx, ink, px + 1, py - 6, 10, 16); box(ctx, '#8a6040', px + 2, py - 5, 8, 14);
      for (let r = 0; r < 3; r++) for (let c = 0; c < 2; c++) { box(ctx, '#2a2018', px + 3 + c * 4, py - 4 + r * 4, 3, 3); if ((h >>> (r * 2 + c)) & 1) box(ctx, '#f4f0e8', px + 3 + c * 4, py - 3 + r * 4, 2, 2); }
      break;
    case 'globe':
      box(ctx, wood, px + 5, py + 4, 2, 6); box(ctx, wood, px + 3, py + 9, 6, 2);
      box(ctx, ink, px + 1, py - 6, 10, 11); box(ctx, '#3c6cb8', px + 2, py - 5, 8, 9); box(ctx, '#4a8a4c', px + 3, py - 4, 3, 3); box(ctx, '#4a8a4c', px + 6, py, 3, 3); box(ctx, '#9fc4ff', px + 2, py - 5, 3, 1);
      break;
    case 'anvil':
      box(ctx, ink, px + 1, py - 2, 10, 12); box(ctx, '#a8a4b4', px + 2, py - 1, 8, 8); box(ctx, '#c8c4d4', px + 2, py - 1, 8, 2); box(ctx, ink, px + 5, py + 2, 2, 2); box(ctx, wood, px + 2, py + 7, 8, 3);
      break;
    case 'scarecrow':
      box(ctx, wood, px + 5, py - 6, 2, 17); box(ctx, wood, px, py - 2, 12, 2);
      box(ctx, ink, px + 2, py - 3, 8, 8); box(ctx, '#b8483c', px + 3, py - 2, 6, 6); box(ctx, '#d8b858', px - 1, py - 3, 3, 3); box(ctx, '#d8b858', px + 10, py - 3, 3, 3);
      box(ctx, ink, px + 3, py - 9, 6, 6); box(ctx, '#e8d890', px + 4, py - 8, 4, 4); box(ctx, ink, px + 2, py - 10, 8, 2); box(ctx, '#5a3c26', px + 4, py - 12, 4, 3);
      break;
    case 'shrine':
      box(ctx, ink, px + 1, py - 4, 10, 15); box(ctx, '#9a96a8', px + 2, py - 3, 8, 13); box(ctx, ink, px, py - 8, 12, 5); box(ctx, '#b8483c', px + 1, py - 7, 10, 3);
      box(ctx, '#2a2438', px + 4, py, 4, 6); box(ctx, '#ffe066', px + 5, py + 2, 2, 3); box(ctx, '#ffb04a', px + 5, py + 1, 2, 1);
      box(ctx, '#e86a8a', px + 1, py + 9, 2, 2); box(ctx, '#f4ecd8', px + 9, py + 9, 2, 2);
      break;
    case 'gallows-tree':
      box(ctx, ink, px + 4, py - 10, 5, 21); box(ctx, '#4a3a30', px + 5, py - 9, 3, 19);
      box(ctx, ink, px - 3, py - 12, 10, 3); box(ctx, '#4a3a30', px - 2, py - 11, 8, 1); box(ctx, ink, px + 7, py - 8, 8, 3); box(ctx, '#4a3a30', px + 8, py - 7, 6, 1);
      box(ctx, '#4a3a30', px + 12, py - 12, 1, 5); box(ctx, '#4a3a30', px - 2, py - 15, 1, 4);
      box(ctx, '#c8b078', px + 12, py - 6, 1, 6); box(ctx, '#c8b078', px + 11, py, 3, 1); box(ctx, '#c8b078', px + 11, py + 2, 3, 1); box(ctx, '#c8b078', px + 11, py, 1, 3); box(ctx, '#c8b078', px + 13, py, 1, 3);
      break;
    case 'beehive':
      for (const ox of [0, 6]) { box(ctx, ink, px + ox, py - 1 + (ox ? 2 : 0), 6, 9); box(ctx, '#d8b050', px + ox + 1, py + (ox ? 2 : 0), 4, 7); box(ctx, '#b88a30', px + ox + 1, py + 2 + (ox ? 2 : 0), 4, 1); box(ctx, '#b88a30', px + ox + 1, py + 4 + (ox ? 2 : 0), 4, 1); box(ctx, ink, px + ox + 2, py + 5 + (ox ? 2 : 0), 2, 2); }
      box(ctx, '#ffe066', px + 5, py - 4, 1, 1); box(ctx, '#ffe066', px + 9, py - 2, 1, 1);
      break;
    case 'dock-crane':
      box(ctx, ink, px + 3, py - 16, 5, 27); box(ctx, '#7a5434', px + 4, py - 15, 3, 25);
      box(ctx, ink, px + 3, py - 18, 16, 4); box(ctx, '#9a6e44', px + 4, py - 17, 14, 2);
      box(ctx, '#3a3a40', px + 16, py - 14, 1, 10); box(ctx, '#8a94a8', px + 15, py - 4, 3, 2); box(ctx, ink, px + 13, py - 2, 7, 6); box(ctx, '#a88450', px + 14, py - 1, 5, 4);
      box(ctx, ink, px + 1, py + 7, 10, 4); box(ctx, '#5a3c26', px + 2, py + 8, 8, 2);
      break;
    case 'maypole':
      box(ctx, ink, px + 4, py - 22, 4, 33); box(ctx, '#f4ecd8', px + 5, py - 21, 2, 31);
      for (let k = 0; k < 8; k++) box(ctx, k % 2 ? '#d84a4a' : '#3c6cb8', px + 5, py - 20 + k * 4, 2, 2);
      box(ctx, '#ffe066', px + 4, py - 24, 4, 3);
      for (let k = 0; k < 7; k++) { box(ctx, '#e86a8a', px + 3 - k, py - 20 + k * 3, 1, 3); box(ctx, '#7cc65a', px + 8 + k, py - 20 + k * 3, 1, 3); }
      break;
    default:
      // A crate of something.
      box(ctx, ink, px + 1, py, 10, 11); box(ctx, '#a88450', px + 2, py + 1, 8, 9); box(ctx, '#c8a470', px + 2, py + 1, 8, 2); box(ctx, '#7a5c34', px + 2, py + 5, 8, 1); box(ctx, '#7a5c34', px + 5, py + 1, 1, 9);
  }
}

/**
 * The towers either side of every gate in the town wall, drawn in among the people and roofs: `sort` is behind the
 * watch (who stand at a tower's foot, on the row above the wall) and before the houses along the wall street.
 */
export interface GateTower { c: HTMLCanvasElement; x: number; y: number; sort: number }
export function renderTowers(f: Floor, skin: TownSkin = HOME_SKIN): GateTower[] {
  wearSkin(skin);
  const w = 20, h = TILE + 25, up = 18, out: GateTower[] = [], owned = townArt(f).owner;
  const at = (x: number, y: number) => f.tiles[y * f.w + x];
  for (let y = 1; y < f.h - 1; y++) for (let x = 1; x < f.w - 1; x++) {
    const right = at(x + 1, y) === T.Road;
    if (at(x, y) !== T.BWall || owned[y * f.w + x] >= 0 || !(right || at(x - 1, y) === T.Road)) continue;
    const c = document.createElement('canvas');
    c.width = w + 6; c.height = h + up + 1;
    const ctx = c.getContext('2d')!;
    ctx.translate(3, up);
    // Round, as wide as it can be without closing the road, under a pointed roof, the town's banner down its front.
    box(ctx, ink, -1, -1, w + 2, h + 2); box(ctx, stone, 0, 0, w, h); box(ctx, stoneTop, 0, 0, w, 2);
    for (let k = 6, n = 0; k < h; k += 5, n++) { box(ctx, '#0000001c', 0, k, w, 1); for (let j = n % 2 ? 4 : 8; j < w; j += 8) box(ctx, '#0000001c', j, k - 4, 1, 4); }
    box(ctx, '#ffffff20', 0, 0, 4, h); box(ctx, '#00000030', w - 5, 0, 5, h);
    cone(ctx, w / 2, -17, w + 4, 18, S.tower);
    box(ctx, ink, 6, 5, 8, 19); box(ctx, S.banner, 7, 6, 6, 16); box(ctx, S.gold, 9, 11, 2, 4);
    out.push({ c, x: x * TILE + (right ? TILE - w : 0) - 3, y: (y + 1) * TILE - 1 - h - up, sort: y - 1.2 });
  }
  return out;
}

/** Features drawn over their tile after the floor: the things on tables, kerbs round the fountain and the wells. */
export function townFeatures(ctx: Ctx, f: Floor, art: TownArt) {
  const at = (x: number, y: number) => x < 0 || y < 0 || x >= f.w || y >= f.h ? T.Wall : f.tiles[y * f.w + x];
  for (const ft of f.features ?? []) {
    const px = ft.at.x * TILE, py = ft.at.y * TILE;
    if (ft.kind === 'crystal-ball') {
      box(ctx, ink, px + 3, py - 5, 6, 9); box(ctx, '#b48aff', px + 4, py - 4, 4, 5); box(ctx, '#e8d8ff', px + 4, py - 4, 2, 2); box(ctx, '#c8a050', px + 4, py + 1, 4, 2);
      ctx.globalAlpha = 0.25; box(ctx, '#c8b8ff', px + 1, py - 7, 10, 11); ctx.globalAlpha = 1;
    } else if (ft.kind === 'gem-case') {
      box(ctx, '#2a2438', px + 2, py + 3, 8, 4); box(ctx, '#9ff0ff', px + 3, py + 4, 1, 1); box(ctx, '#e86a8a', px + 5, py + 5, 1, 1); box(ctx, '#ffe066', px + 7, py + 4, 1, 1); box(ctx, '#7cd8a0', px + 8, py + 5, 1, 1);
      box(ctx, '#ffffff40', px + 2, py + 2, 8, 1);
    }
  }
  // Stone kerbs round the fountain, the pond and the wells: drawn on the neighbouring tiles, so the live water stays inside.
  for (let y = 1; y < f.h - 1; y++) for (let x = 1; x < f.w - 1; x++) {
    if (at(x, y) !== T.Hazard) continue;
    const lone = [[1, 0], [-1, 0], [0, 1], [0, -1]].every(([dx, dy]) => { const v = at(x + dx, y + dy); return v !== T.Hazard && v !== T.Bridge; });
    const paved = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => at(x + dx, y + dy) === T.Cobble) || art.owner[y * f.w + x] >= 0;
    if (!lone && !paved) continue;
    const px = x * TILE, py = y * TILE, c = stoneTop, d = stone;
    const dry = (dx: number, dy: number) => { const v = at(x + dx, y + dy); return v !== T.Hazard && v !== T.Statue; };
    if (dry(0, -1)) { box(ctx, d, px - 1, py - 3, TILE + 2, 3); box(ctx, c, px - 1, py - 3, TILE + 2, 2); }
    if (dry(0, 1)) { box(ctx, d, px - 1, py + TILE, TILE + 2, 3); box(ctx, c, px - 1, py + TILE, TILE + 2, 2); }
    if (dry(-1, 0)) { box(ctx, d, px - 2, py - 1, 2, TILE + 2); box(ctx, c, px - 2, py - 1, 1, TILE + 2); }
    if (dry(1, 0)) { box(ctx, d, px + TILE, py - 1, 2, TILE + 2); box(ctx, c, px + TILE + 1, py - 1, 1, TILE + 2); }
    if (lone) {
      // A well: the windlass over it.
      box(ctx, ink, px - 2, py - 12, 3, 12); box(ctx, wood, px - 1, py - 11, 1, 10); box(ctx, ink, px + TILE - 1, py - 12, 3, 12); box(ctx, wood, px + TILE, py - 11, 1, 10);
      box(ctx, ink, px - 3, py - 15, TILE + 6, 4); box(ctx, S.roofs[0], px - 2, py - 14, TILE + 4, 2);
    }
  }
}

/** The castle gate at the top of a city: two towers and a portcullis over the stone. */
export function castleGate(ctx: Ctx, f: Floor) {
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
    box(ctx, ink, tx + 7, 14, 4, 8); box(ctx, S.glass, tx + 8, 15, 2, 6);
  }
  box(ctx, ink, cx - 13, 3 * TILE - 22, 26, 22 + 1);
  box(ctx, '#2a2030', cx - 12, 3 * TILE - 21, 24, 21);
  for (let k = -10; k <= 10; k += 4) box(ctx, '#6a6478', cx + k, 3 * TILE - 21, 1, 21);
  for (let k = 3 * TILE - 18; k < 3 * TILE; k += 5) box(ctx, '#6a6478', cx - 12, k, 24, 1);
  box(ctx, S.banner, cx - 3, 4, 6, 10); box(ctx, '#ffe066', cx - 1, 6, 2, 3);
  for (const bx of [px + 18, px + w - 26]) { box(ctx, ink, bx, 8, 8, 16); box(ctx, S.banner, bx + 1, 9, 6, 13); box(ctx, '#ffe066', bx + 3, 12, 2, 5); }
}

// ---- roofs and signs -------------------------------------------------------------------------------

/**
 * What each kind is built of, as outside (town3d.ts): the great houses of stone, barns and warehouses of wood, all
 * else timber and plaster under the town's own roofs. The hanging sign, awning and chimney tell the trades apart.
 */
const STONE_BUILT = new Set<BuildingKind>(['church', 'armory', 'weapons', 'bank', 'bathhouse', 'museum', 'hall', 'watch', 'crypt', 'mage']);
const WOOD_BUILT = new Set<BuildingKind>(['barn', 'stable', 'warehouse', 'shipwright']);
/** Shops with a cloth awning over the door. */
const AWNING = new Set<BuildingKind>(['shop', 'bakery', 'tailor', 'jeweler', 'butcher', 'fishmonger', 'herbalist', 'magic', 'curios', 'cartographer', 'alchemist']);
const SIGN: Partial<Record<BuildingKind, string>> = {
  inn: 'bed', shop: 'bag', armory: 'anvil', library: 'book', tavern: 'mug', weapons: 'sword', magic: 'star', alchemist: 'flask', bakery: 'bread', guild: 'shield', bank: 'coin', stable: 'shoe',
  bathhouse: 'drop', jeweler: 'gem', tailor: 'spool', fortune: 'eye', theatre: 'mask', mage: 'moon', museum: 'urn', post: 'letter', herbalist: 'leaf', fishmonger: 'fish', shipwright: 'anchor',
  mill: 'wheat', school: 'abc', cartographer: 'map', hall: 'scales', watch: 'helm', butcher: 'ham', carpenter: 'saw', curios: 'what',
};
/** Roof and wall colours: the outside's rules (town3d.ts church, inn, guildHall, speciality, house). */
function buildingLook(kind: BuildingKind, h: number): { roof: string; wall: string } {
  const [r1, r2, r3] = S.roofs, wall = S.plaster[h % 3];
  switch (kind) {
    case 'church': return { roof: r3, wall: stone };
    case 'mage': return { roof: S.arcaneRoof, wall: stone };
    case 'bathhouse': case 'hall': case 'museum': return { roof: S.tower, wall: stone };
    case 'bank': case 'crypt': case 'watch': return { roof: stoneTop, wall: stone };
    case 'armory': case 'weapons': return { roof: r2, wall: stone };
    case 'guild': return { roof: r2, wall: S.plaster[2] };
    case 'inn': case 'tavern': return { roof: r1, wall: S.plaster[1] };
    case 'mill': return { roof: r1, wall: S.light };
    case 'lighthouse': return { roof: S.banner, wall: S.light };
    case 'stable': return { roof: S.hay, wall: woodL };
    case 'barn': case 'warehouse': case 'shipwright': return { roof: r2, wall: woodL };
    case 'fortune': return { roof: S.cloth2, wall: S.cloth };
    default: return { roof: [r1, r1, r2, r3][(h >>> 3) % 4], wall };
  }
}

/** Sign pictures: 9 x 8, a letter per colour ('.' is the board). */
const PAL: Record<string, string> = { k: '#2a2438', w: '#ffffff', y: '#ffd040', o: '#e8a040', r: '#d84a4a', b: '#3c6cb8', c: '#5fc8e0', g: '#4a9a4c', p: '#8a4ac8', n: '#8a5a34', s: '#8a94a8', l: '#c8d0dc', m: '#e86a8a', t: '#d8b878' };
const SIGNS: Record<string, string[]> = {
  bed: ['.........', '.n.......', '.nww.....', '.nwwrrrr.', '.nnnnnnnn', '.nrrrrrrn', '.n......n', '.........'],
  bag: ['...nnn...', '..n...n..', '.ttttttt.', '.ttyyytt.', '.ttyttyt.', '.ttyyytt.', '.ttttttt.', '.........'],
  anvil: ['.........', '.kkkkkkk.', 'kkkkkkkk.', '..kkkkk..', '...kkk...', '..kkkkk..', '.kkkkkkk.', '.........'],
  book: ['.........', '.bb...bb.', '.bwb.bwb.', '.bwwbwwb.', '.bwwbwwb.', '.bwwbwwb.', '.bbbbbbb.', '.........'],
  mug: ['.........', '.wwwww...', '.ooooonn.', '.ooooo.n.', '.ooooo.n.', '.ooooonn.', '.ooooo...', '.........'],
  sword: ['.......l.', '......ll.', '.....ll..', '....ll...', '.y.ll....', '..yl.....', '.nyy.....', 'n........'],
  star: ['....p....', '....p....', '.ppppppp.', '..ppppp..', '..ppppp..', '.pp...pp.', '.p.....p.', '.........'],
  flask: ['...ww....', '...ww....', '...ww....', '..wggw...', '.wggggw..', '.wggggw..', '..wwww...', '.........'],
  bread: ['.........', '..ooooo..', '.ooooooo.', '.otototo.', '.ooooooo.', '.nnnnnnn.', '.........', '.........'],
  shield: ['.bbbbbbb.', '.bbbybbb.', '.bbyyybb.', '.bbbybbb.', '.bbbybbb.', '..bbbbb..', '...bbb...', '....b....'],
  coin: ['...yyy...', '..yyyyy..', '.yyykyyy.', '.yykkyyy.', '.yyykyyy.', '.yykkkyy.', '..yyyyy..', '...yyy...'],
  shoe: ['.........', '.ss...ss.', '.ss...ss.', '.ss...ss.', '.ss...ss.', '.sss.sss.', '..sssss..', '.........'],
  drop: ['....c....', '....c....', '...ccc...', '..ccccc..', '.ccwcccc.', '.ccccccc.', '..ccccc..', '.........'],
  gem: ['.........', '..ccccc..', '.cwccccc.', 'ccccccccc', '.ccccccc.', '..ccccc..', '...ccc...', '....c....'],
  spool: ['.nnnnnnn.', '..mmmmm..', '..mmmmm..', '..mmmmm..', '..mmmmm..', '.nnnnnnn.', '.....l...', '......l..'],
  eye: ['.........', '..ppppp..', '.pwwwwwp.', 'pwwkkkwwp', '.pwwkwwp.', '..ppppp..', '.........', '.........'],
  mask: ['.........', '.yyyyyyy.', '.ykyyyky.', '.yyyyyyy.', '.ykyyyky.', '.yykkkyy.', '..yyyyy..', '.........'],
  moon: ['...yyy...', '..yy.....', '.yy......', '.yy....y.', '.yy...yyy', '.yyy...y.', '..yyyy...', '...yyy...'],
  urn: ['..nnnnn..', '...nnn...', '..nnnnn..', '.nnonnnn.', '.nnonnnn.', '..nnnnn..', '...nnn...', '..nnnnn..'],
  letter: ['.........', '.wwwwwww.', '.wkwwwkw.', '.wwkwkww.', '.wwwkwww.', '.wwwwwww.', '.wwwwwww.', '.........'],
  leaf: ['......g..', '....gggg.', '...ggggg.', '..gggwgg.', '.gggwggg.', '.ggwggg..', '.gwgg....', 'n........'],
  fish: ['.........', '..bbbb..b', '.bbbbbbbb', 'bkbbbbbb.', '.bbbbbbbb', '..bbbb..b', '.........', '.........'],
  anchor: ['...kkk...', '...k.k...', '...kkk...', '.kkkkkkk.', '....k....', 'k...k...k', '.kk.k.kk.', '..kkkkk..'],
  wheat: ['....y....', '...yyy...', '..y.y.y..', '...yyy...', '..y.y.y..', '...yyy...', '....y....', '....n....'],
  abc: ['.........', '.kkkkkkk.', '.kwkkkkk.', '.kwkwwkk.', '.kwkwkwk.', '.kkkkkkk.', '..n...n..', '.........'],
  map: ['.........', '.ttttttt.', '.tbttgtt.', '.tbbtggt.', '.ttbtttt.', '.tttrttt.', '.ttttttt.', '.........'],
  scales: ['....y....', '.yyyyyyy.', '.y..y..y.', 'yyy.y.yyy', '....y....', '....y....', '..yyyyy..', '.........'],
  helm: ['...sss...', '..sssss..', '.sssssss.', '.sslllss.', '.skkkkks.', '.ss.s.ss.', '.ss.s.ss.', '.........'],
  ham: ['.......n.', '......n..', '..mmmm...', '.mmmmmm..', '.mmwmmm..', '.mmmmmm..', '..mmmm...', '.........'],
  saw: ['.........', 'nn.......', 'nnlllllll', 'nnlllllll', '..l.l.l.l', '.........', '.........', '.........'],
  what: ['..ppppp..', '.pp...pp.', '.....pp..', '....pp...', '...pp....', '.........', '...pp....', '.........'],
};

function drawSign(ctx: Ctx, name: string, x: number, y: number) {
  const rows = SIGNS[name];
  if (!rows) return;
  // A bracket, then the board hanging from it.
  box(ctx, ink, x + 4, y - 3, 3, 3);
  box(ctx, ink, x - 1, y - 1, 13, 12); box(ctx, '#f4ecd8', x, y, 11, 10); box(ctx, '#d8c8a8', x, y + 9, 11, 1);
  rows.forEach((row, r) => { for (let c = 0; c < row.length; c++) { const col = PAL[row[c]]; if (col) box(ctx, col, x + 1 + c, y + 1 + r, 1, 1); } });
}

/** A building's roof and front wall, drawn over the floor art unless the leader is inside. */
export interface Roof { c: HTMLCanvasElement; x: number; y: number; b: Building }
const ROOF_UP = 20;
export function renderRoofs(f: Floor, seed: number, skin: TownSkin = HOME_SKIN): Roof[] {
  wearSkin(skin);
  return (f.buildings ?? []).map(b => {
    const w = b.w * TILE, hh = b.h * TILE, hsh = ihash(seed, b.x, b.y), { roof, wall } = buildingLook(b.kind, hsh), sign = SIGN[b.kind];
    const c = document.createElement('canvas');
    c.width = w + 2; c.height = hh + ROOF_UP + 1;
    const ctx = c.getContext('2d')!;
    ctx.translate(1, ROOF_UP);
    const front = roofFront(b), rh = hh - front;
    const dx = (b.door.x - b.x) * TILE;
    if (b.kind === 'lighthouse' || b.kind === 'mage') {
      // A round tower: stone up to a pointed cap (the lighthouse: red bands and its lamp).
      const light = b.kind === 'lighthouse', cx = w >> 1, tw = Math.min(w - 8, 30);
      if (!light) {
        // The wizard's hall under the tower: a low slate roof over the whole house.
        box(ctx, ink, -1, -1, w + 2, hh + 1); box(ctx, roof, 0, 0, w, rh); box(ctx, '#ffffff30', 0, 0, w, 2);
        for (let k = 3; k < rh; k += 4) box(ctx, '#00000022', 0, k, w, 1);
        box(ctx, wall, 0, rh, w, front - 1); box(ctx, '#00000030', 0, rh, w, 2);
      }
      box(ctx, ink, cx - (tw >> 1) - 1, -9, tw + 2, hh + 9); box(ctx, wall, cx - (tw >> 1), -8, tw, hh + 7);
      box(ctx, '#ffffff40', cx - (tw >> 1), -8, 3, hh + 7); box(ctx, '#00000030', cx + (tw >> 1) - 4, -8, 4, hh + 7);
      if (light) { for (let k = 2; k < hh - 12; k += 12) box(ctx, S.banner, cx - (tw >> 1), k, tw, 5); box(ctx, ink, cx - 7, -15, 14, 8); box(ctx, '#ffe9a0', cx - 6, -14, 12, 6); box(ctx, '#ffffff', cx - 2, -13, 4, 4); }
      else { for (let k = 4; k < hh - 14; k += 9) box(ctx, '#00000022', cx - (tw >> 1), k, tw, 1); for (const [wx, wy] of [[cx - 3, 6], [cx + 4, 20], [cx - 6, 34]]) if (wy < hh - 16) { box(ctx, ink, wx, wy, 5, 7); box(ctx, '#ffe9a0', wx + 1, wy + 1, 3, 5); } }
      for (let k = 0; k < 11; k++) { const ww = Math.round((tw + 6) * (k + 1) / 11); box(ctx, ink, cx - (ww >> 1) - 1, -20 + k + (light ? 0 : 0), ww + 2, 2); box(ctx, roof, cx - (ww >> 1), -20 + k, ww, 1); }
      if (!light) { box(ctx, S.arcane, cx - 1, -20, 2, 3); }
      box(ctx, ink, dx + 2, hh - 11, 8, 11); box(ctx, light ? '#5a3c26' : '#3a2a5a', dx + 3, hh - 10, 6, 10);
      if (b.locked) { box(ctx, '#c8a050', dx + 4, hh - 6, 4, 3); box(ctx, ink, dx + 5, hh - 5, 2, 1); } else box(ctx, '#ffe066', dx + 7, hh - 5, 1, 1);
      if (sign) drawSign(ctx, sign, dx + 13 < w - 12 ? dx + 13 : dx - 13, hh - 22);
      return { c, x: b.x * TILE - 1, y: b.y * TILE - ROOF_UP, b };
    }
    box(ctx, ink, -1, -1, w + 2, hh + 1);
    if (b.kind === 'fortune') {
      // A tent: stripes running down to scalloped eaves.
      for (let k = 0; k < w; k += 6) box(ctx, (k / 6) % 2 ? wall : roof, k, 0, 6, rh);
      for (let k = 0; k < rh; k += 3) box(ctx, '#00000018', 0, k, w, 1);
      box(ctx, ink, (w >> 1) - 1, -10, 2, 11); box(ctx, S.banner, (w >> 1) + 1, -10, 6, 4);
    } else if (b.kind === 'bank' || b.kind === 'crypt' || b.kind === 'watch') {
      // A flat stone roof behind a parapet.
      box(ctx, roof, 0, 0, w, rh); box(ctx, '#ffffff30', 0, 0, w, 2);
      for (let k = 0; k < w; k += 8) { box(ctx, '#00000020', k + 5, 0, 3, 3); }
      for (let k = 6; k < rh; k += 7) box(ctx, '#00000018', 0, k, w, 1);
      if (b.kind === 'crypt') { box(ctx, ink, (w >> 1) - 2, -9, 4, 10); box(ctx, '#c8c4d4', (w >> 1) - 1, -8, 2, 8); box(ctx, '#c8c4d4', (w >> 1) - 3, -6, 6, 2); }
    } else {
      // A pitched roof: courses of tiles, a ridge, lighter toward the top.
      const thatch = b.kind === 'stable' || b.kind === 'barn' || (b.kind === 'house' && hsh % 5 === 0);
      for (let k = 0; k < rh; k++) box(ctx, k % 3 === 2 ? '#00000030' : roof, 0, k, w, 1);
      if (!thatch) for (let k = 0; k < rh; k += 3) for (let j = (k % 6 ? 0 : 3); j < w; j += 6) box(ctx, '#00000020', j, k, 1, 2);
      else for (let j = 2; j < w; j += 4) box(ctx, '#00000018', j, 0, 1, rh);
      box(ctx, '#ffffff30', 0, 0, w, 2);
      box(ctx, '#00000028', 0, (rh >> 1) - 1, w, 2); box(ctx, '#ffffff20', 0, (rh >> 1) - 2, w, 1);
    }
    box(ctx, '#00000040', 0, rh - 2, w, 2);
    box(ctx, wall, 0, rh, w, front);
    box(ctx, '#00000030', 0, rh, w, 2);
    const two = twoStoreys(b), mid0 = hh - 13;
    if (b.kind === 'fortune') { /* canvas */ }
    else if (STONE_BUILT.has(b.kind)) {
      // Dressed stone: courses and staggered joints, a pale string course between the storeys.
      for (let y = rh + 5, r = 0; y < hh; y += 4, r++) { box(ctx, '#0000001c', 0, y, w, 1); for (let x = r % 2 ? 3 : 7; x < w; x += 8) box(ctx, '#0000001c', x, y - 3, 1, 3); }
      if (two) box(ctx, stoneTop, 0, mid0, w, 1);
    } else if (WOOD_BUILT.has(b.kind)) for (let x = 0; x < w; x += 4) box(ctx, '#00000030', x, rh + 2, 1, front - 2);
    else if (b.kind !== 'mill') {
      // Half-timbering: a stone foot, posts, a beam under every floor, braces in the corners.
      box(ctx, stone, 0, hh - 3, w, 3);
      for (const y of two ? [rh + 2, mid0] : [rh + 2]) box(ctx, S.timber, 0, y, w, 1);
      for (let x = 0; x < w; x += 14) box(ctx, S.timber, x, rh + 2, 1, front - 5);
      box(ctx, S.timber, w - 2, rh + 2, 2, front - 5); box(ctx, S.timber, 0, rh + 2, 2, front - 5);
      if (two) for (let k = 0; k < 3; k++) { box(ctx, S.timber, 2 + k, mid0 - 3 + k, 1, 1); box(ctx, S.timber, w - 3 - k, mid0 - 3 + k, 1, 1); }
      // A gabled bay breaks the eaves on some houses, on the side away from the door.
      if ((b.kind === 'house' || b.kind === 'inn' || b.kind === 'manor' || b.kind === 'guild') && w >= 48 && rh >= 16 && (b.kind !== 'house' || hsh % 5 < 3)) {
        const cx = dx + 6 < w / 2 ? w - 13 : 13;
        for (let k = 0; k < 12; k++) { const ww = 2 + Math.round(k * 1.6) , y = rh - 11 + k; box(ctx, S.timber, cx - (ww >> 1) - 2, y, ww + 4, 1); if (k > 2) box(ctx, wall, cx - (ww >> 1), y, ww, 1); }
        box(ctx, ink, cx - 2, rh - 5, 4, 5); box(ctx, S.glass, cx - 1, rh - 4, 2, 3);
      }
    }
    if (b.kind === 'bank' || b.kind === 'museum' || b.kind === 'hall') for (let k = 3; k < w - 3; k += 9) if (Math.abs(k - dx - 4) > 7) { box(ctx, stoneTop, k, rh + 2, 3, front - 2); box(ctx, '#00000020', k + 2, rh + 2, 1, front - 2); }
    // The door.
    const wide = b.kind === 'barn' || b.kind === 'stable' || b.kind === 'warehouse' || b.kind === 'shipwright';
    if (wide) { box(ctx, ink, dx - 2, hh - 13, 16, 13); box(ctx, wood, dx - 1, hh - 12, 14, 12); box(ctx, '#00000040', dx + 5, hh - 12, 1, 12); box(ctx, '#f4ecd8', dx, hh - 11, 5, 1); box(ctx, '#f4ecd8', dx + 7, hh - 11, 5, 1); }
    else if (b.kind === 'crypt') { box(ctx, ink, dx + 1, hh - 12, 10, 12); box(ctx, '#3a3a48', dx + 2, hh - 11, 8, 11); for (let k = 3; k < 9; k += 2) box(ctx, '#6a6a78', dx + k, hh - 11, 1, 11); }
    else { box(ctx, ink, dx + 2, hh - 10, 8, 10); box(ctx, '#6e4a2e', dx + 3, hh - 9, 6, 9); box(ctx, '#8a6040', dx + 3, hh - 9, 6, 1); }
    if (b.locked) { box(ctx, '#c8a050', dx + 4, hh - 6, 4, 3); box(ctx, ink, dx + 5, hh - 5, 2, 1); box(ctx, '#c8a050', dx + 5, hh - 8, 2, 2); }
    else if (!wide) box(ctx, '#ffe066', dx + 7, hh - 5, 1, 1);
    // Windows (town-night.ts lights the same ones).
    for (const [wx, wy] of roofWindows(b)) {
      box(ctx, STONE_BUILT.has(b.kind) ? stoneTop : S.timber, wx - 1, wy - 1, 8, 7); box(ctx, S.glass, wx, wy, 6, 5); box(ctx, '#ffffff38', wx, wy, 2, 2); box(ctx, S.timber, wx + 3, wy, 1, 5);
      // Flowers on the sills upstairs.
      if ((b.kind === 'house' || b.kind === 'manor' || b.kind === 'inn') && wy < hh - 12 && (hsh >>> (wx & 7)) % 2) { box(ctx, S.leaf, wx, wy + 5, 6, 1); box(ctx, BLOOM[(hsh >>> (wx & 7)) % 4], wx, wy + 4, 2, 1); box(ctx, BLOOM[(hsh >>> 3) % 4], wx + 4, wy + 4, 2, 1); }
    }
    if (AWNING.has(b.kind)) {
      const c = hsh % 2 ? S.cloth : S.cloth2;
      box(ctx, ink, dx - 2, hh - 15, 16, 5); for (let k = 0; k < 14; k++) box(ctx, k % 4 < 2 ? c : S.light, dx - 1 + k, hh - 14, 1, 3);
    }
    // What tells the kinds apart from afar: steeples, sails, chimneys, flags; then the hanging sign.
    const mid = w >> 1;
    if (b.kind === 'church') {
      box(ctx, ink, mid - 4, -12, 8, 13); box(ctx, stone, mid - 3, -11, 6, 12); box(ctx, ink, mid - 1, -5, 2, 4);
      cone(ctx, mid, -19, 10, 11, S.tower); box(ctx, S.gold, mid - 1, -20, 2, 3);
      box(ctx, ink, dx + 2, rh + 1, 8, 6); box(ctx, '#9fc4ff', dx + 3, rh + 2, 6, 4); box(ctx, '#e86a8a', dx + 5, rh + 2, 2, 4);
    } else if (b.kind === 'mill') {
      // The sails.
      const cy = (rh >> 1) - 2;
      for (let k = -17; k <= 17; k++) { box(ctx, ink, mid + k - 1, cy + k - 1, 3, 3); box(ctx, ink, mid + k - 1, cy - k - 1, 3, 3); }
      for (let k = -16; k <= 16; k++) { box(ctx, '#f4ecd8', mid + k, cy + k, 1, 1); box(ctx, '#f4ecd8', mid + k, cy - k, 1, 1); if (Math.abs(k) > 4) { box(ctx, '#d8c8a8', mid + k + (k > 0 ? -2 : 2), cy + k, 2, 1); box(ctx, '#d8c8a8', mid + k + (k > 0 ? -2 : 2), cy - k, 2, 1); } }
      box(ctx, ink, mid - 2, cy - 2, 5, 5); box(ctx, '#8a6040', mid - 1, cy - 1, 3, 3);
    } else if (b.kind === 'house' || b.kind === 'manor' || b.kind === 'bakery' || b.kind === 'inn' || b.kind === 'tavern' || b.kind === 'alchemist') {
      box(ctx, ink, w - 10, -6, 5, 8); box(ctx, stone, w - 9, -5, 3, 7);
      if (b.kind === 'manor') { box(ctx, ink, 5, -6, 5, 8); box(ctx, stone, 6, -5, 3, 7); }
      if (b.kind === 'alchemist') { ctx.globalAlpha = 0.6; box(ctx, '#9fe870', w - 9, -11, 3, 4); box(ctx, '#9fe870', w - 7, -15, 3, 3); ctx.globalAlpha = 1; }
    } else if (b.kind === 'guild' || b.kind === 'hall' || b.kind === 'theatre' || b.kind === 'museum') {
      const fc = [S.banner, S.cloth];
      for (const [k, fx] of [3, w - 5].entries()) { box(ctx, ink, fx, -14, 2, 15); box(ctx, fc[k], fx + (k ? -6 : 2), -14, 6, 5); }
      if (b.kind === 'hall') { box(ctx, ink, mid - 4, 2, 9, 9); box(ctx, '#f4ecd8', mid - 3, 3, 7, 7); box(ctx, ink, mid, 4, 1, 3); box(ctx, ink, mid, 6, 3, 1); }
    } else if (b.kind === 'bathhouse') {
      box(ctx, ink, mid - 9, 2, 18, rh - 5); box(ctx, '#7ad0d0', mid - 8, 3, 16, rh - 7); box(ctx, '#b8f0f0', mid - 6, 4, 6, 3);
      ctx.globalAlpha = 0.5; box(ctx, '#ffffff', mid - 2, -6, 4, 5); box(ctx, '#ffffff', mid + 2, -12, 4, 4); ctx.globalAlpha = 1;
    } else if (b.kind === 'watch') {
      for (let k = 0; k < w; k += 8) { box(ctx, ink, k, -5, 5, 6); box(ctx, '#8a8a9a', k + 1, -4, 3, 5); }
    } else if (b.kind === 'magic') {
      for (const [sx, sy] of [[5, 4], [w - 9, 7], [mid, 3], [mid - 9, rh - 8]]) if (sy < rh - 3) { box(ctx, '#ffe066', sx, sy, 3, 1); box(ctx, '#ffe066', sx + 1, sy - 1, 1, 3); }
    } else if (b.kind === 'weapons' || b.kind === 'armory') {
      box(ctx, ink, 4, -7, 6, 9); box(ctx, '#5a5868', 5, -6, 4, 8); ctx.globalAlpha = 0.5; box(ctx, '#3a3a40', 5, -12, 4, 5); ctx.globalAlpha = 1;
    } else if (b.kind === 'stable') {
      box(ctx, '#d8b858', dx - 8 > 2 ? dx - 9 : dx + 15, hh - 7, 7, 7); box(ctx, '#b89838', dx - 8 > 2 ? dx - 8 : dx + 16, hh - 4, 5, 1);
    } else if (b.kind === 'warehouse') {
      box(ctx, ink, 3, rh + 3, 8, 8); box(ctx, '#a88450', 4, rh + 4, 6, 6); box(ctx, '#7a5c34', 4, rh + 6, 6, 1);
    }
    if (sign) {
      // Beside the door, where the street sees it.
      const room = dx + 13 <= w - 12, sx = room ? dx + 13 : dx - 13;
      drawSign(ctx, sign, Math.max(1, Math.min(w - 12, sx)), Math.max(rh - 4, hh - 23));
    }
    return { c, x: b.x * TILE - 1, y: b.y * TILE - ROOF_UP, b };
  });
}
