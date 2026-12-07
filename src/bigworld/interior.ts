// Castles and dungeons (design §2.10): seeded interior floors. A pure function of
// (world seed, POI id, floor), so saves only keep progress and opened chests.
import { ihash } from './noise';
import { WONDER_BY_PAL, type Castle, type PoiKind, type WonderKind } from './gen';

export type Theme = 'cave' | 'ruins' | 'ice' | 'volcano' | 'tower' | 'wreck' | 'haunted' | 'castle' | 'town' | 'port';
export const T = { Wall: 0, Floor: 1, Up: 2, Down: 3, Chest: 4, Throne: 5, Carpet: 6, Pillar: 7, Hazard: 8, Portal: 9, Counter: 10, Altar: 11, Road: 12, Roof: 13, Door: 14, Board: 15, Tree: 16 } as const;
/** Tiles the party cannot stand on (NPCs block separately). */
export const SOLID = new Uint8Array([1, 0, 0, 0, 0, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 1, 1]);

export interface Cell { x: number; y: number }
export type NpcRole = 'ruler' | 'guard' | 'smith' | 'merchant' | 'sage' | 'villager' | 'innkeeper' | 'shopkeeper' | 'priest' | 'board';
export interface Npc { role: NpcRole; name: string; at: Cell }
/** A castle visit is a sequence of stops: where to stand, and what happens there. */
export interface Stop { at: Cell; kind: 'ruler' | 'smith' | 'merchant' | 'chapel' | 'sage' | 'exit' | 'talk' | 'inn' | 'shop' | 'church' | 'board' | 'hidden'; npc?: number }
export interface Floor {
  w: number; h: number; tiles: Uint8Array;
  /** Where the party appears (next to the stairs up / the gate). */
  start: Cell; up: Cell; down: Cell | null;
  chests: Cell[];
  miniBoss: Cell | null; boss: Cell | null; portal: Cell | null;
  npcs: Npc[]; stops: Stop[];
  /** Town: a small hidden find (a sparkle), and building fronts by name. */
  hidden?: Cell | null;
  buildings?: { kind: 'inn' | 'shop' | 'church' | 'house'; x: number; y: number; w: number; h: number; door: Cell }[];
}
export interface InteriorPlan {
  id: string; kind: 'dungeon' | 'castle' | 'town'; theme: Theme; name: string;
  /** Number of floors (castles: 1). */
  floors: number;
  /** Danger at the entrance; encounter level is max(level + 0.35 * floor, P - 1.5). */
  level: number;
  seed: number; region: number; palette: number;
  castle?: Castle;
}

export const THEMES: Record<Theme, { wall: string; top: string; floor: string; floor2: string; accent: string; hazard: string; label: string }> = {
  cave: { wall: '#4a3c34', top: '#6e5a4c', floor: '#2c2420', floor2: '#352a24', accent: '#c8a060', hazard: '#2c5a78', label: 'Cave' },
  ruins: { wall: '#7a6a4c', top: '#a8946a', floor: '#3c3428', floor2: '#463c2e', accent: '#e0c070', hazard: '#4a6a3c', label: 'Ruins' },
  ice: { wall: '#6a8cb0', top: '#b8d8f0', floor: '#2c3c54', floor2: '#34465e', accent: '#e8f8ff', hazard: '#9ad0f0', label: 'Ice cavern' },
  volcano: { wall: '#4a2420', top: '#7a3a2c', floor: '#241414', floor2: '#2e1a18', accent: '#ffb040', hazard: '#ff6a20', label: 'Volcano' },
  tower: { wall: '#5c5878', top: '#8c88a8', floor: '#2a283c', floor2: '#323048', accent: '#c8b8ff', hazard: '#6a5aa8', label: 'Tower' },
  wreck: { wall: '#5a4028', top: '#8a6a44', floor: '#2a2018', floor2: '#33281e', accent: '#7ad8c8', hazard: '#1c4a5a', label: 'Sunken ship' },
  haunted: { wall: '#3c3848', top: '#5e5a70', floor: '#1c1a24', floor2: '#24212e', accent: '#9ff0c8', hazard: '#3a2a4a', label: 'Haunted keep' },
  town: { wall: '#3c6a3c', top: '#5c9a4c', floor: '#6aa84c', floor2: '#72b052', accent: '#ffe066', hazard: '#4a8ac8', label: 'Town' },
  port: { wall: '#3c6a3c', top: '#5c9a4c', floor: '#6aa84c', floor2: '#72b052', accent: '#9ff0ff', hazard: '#3a78b8', label: 'Port town' },
  castle: { wall: '#8c889c', top: '#c8c4d8', floor: '#5a5466', floor2: '#625c6e', accent: '#d84a4a', hazard: '#4a8ac8', label: 'Castle' },
};

/** Region palette (content REGIONS index) to dungeon theme. */
const WONDER_THEME: Record<WonderKind, Theme> = { tree: 'cave', obelisk: 'ruins', peak: 'ice', volcano: 'volcano', tower: 'tower', crystal: 'ruins' };
const PALETTE_THEME: Theme[] = ['cave', 'cave', 'ruins', 'ruins', 'ice', 'volcano', 'wreck', 'tower', 'cave', 'tower'];

export function planInterior(seed: number, poi: { id: string; kind: PoiKind; name: string; region: number }, level: number, palette: number, castle?: Castle | null): InteriorPlan | null {
  const h = ihash(seed ^ 0x1a7e, hashId(poi.id), 0);
  const base = { id: poi.id, name: poi.name, level, seed, region: poi.region, palette };
  if (poi.kind === 'castle' && castle) {
    if (castle.ruined) return { ...base, kind: 'dungeon', theme: 'haunted', floors: 3, castle };
    return { ...base, kind: 'castle', theme: 'castle', floors: 1, castle };
  }
  if (poi.kind === 'town' || poi.kind === 'port') return { ...base, kind: 'town', theme: poi.kind, floors: 1 };
  if (poi.kind === 'wreck') return { ...base, kind: 'dungeon', theme: 'wreck', floors: 2 };
  if (poi.kind === 'wonder') {
    // Wonders (design §3.2): the climb or the delve, themed by kind.
    const theme = WONDER_THEME[WONDER_BY_PAL[palette]];
    return { ...base, kind: 'dungeon', theme, floors: Math.min(5, 3 + Math.floor(Math.max(0, level) / 4)) };
  }
  if (poi.kind !== 'dungeon') return null;
  const theme = h % 4 === 0 ? 'tower' : PALETTE_THEME[palette] ?? 'cave';
  return { ...base, kind: 'dungeon', theme, floors: Math.min(5, 2 + Math.floor(Math.max(0, level) / 3) + ((h >>> 3) & 1)) };
}

export function hashId(id: string) {
  let v = 2166136261;
  for (let i = 0; i < id.length; i++) v = Math.imul(v ^ id.charCodeAt(i), 16777619);
  return v >>> 0;
}

export const passable = (f: Floor, x: number, y: number) =>
  x >= 0 && y >= 0 && x < f.w && y < f.h && !SOLID[f.tiles[y * f.w + x]] && !f.npcs.some(n => n.at.x === x && n.at.y === y);

/** BFS distances from a cell (4-neighbour). -1 = unreachable. */
export function distances(f: Floor, from: Cell, through: (x: number, y: number) => boolean = (x, y) => passable(f, x, y)) {
  const d = new Int16Array(f.w * f.h).fill(-1);
  const q = [from.y * f.w + from.x];
  d[q[0]] = 0;
  for (let k = 0; k < q.length; k++) {
    const i = q[k], x = i % f.w, y = (i - x) / f.w;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const a = x + dx, b = y + dy, j = b * f.w + a;
      if (a < 0 || b < 0 || a >= f.w || b >= f.h || d[j] >= 0 || !through(a, b)) continue;
      d[j] = d[i] + 1;
      q.push(j);
    }
  }
  return d;
}

/** Shortest path from a to b (excluding a). The goal itself may be solid (a chest, a counter). */
export function pathTo(f: Floor, a: Cell, b: Cell): Cell[] {
  const goal = b.y * f.w + b.x;
  const d = distances(f, b, (x, y) => passable(f, x, y) || (x === a.x && y === a.y));
  if (d[a.y * f.w + a.x] < 0) return [];
  const out: Cell[] = [];
  let x = a.x, y = a.y;
  while (y * f.w + x !== goal) {
    let best: Cell | null = null, bd = d[y * f.w + x];
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= f.w || ny >= f.h) continue;
      const v = d[ny * f.w + nx];
      if (v >= 0 && v < bd) { bd = v; best = { x: nx, y: ny }; }
    }
    if (!best) break;
    x = best.x; y = best.y;
    out.push(best);
  }
  return out;
}

/** The cell next to a solid target the party stands on to use it (a chest, a counter, a throne). */
export function besideOf(f: Floor, from: Cell, target: Cell): Cell {
  const path = pathTo(f, from, target);
  return path.length >= 2 ? path[path.length - 2] : from;
}

interface Room { x: number; y: number; w: number; h: number }
const center = (r: Room): Cell => ({ x: r.x + (r.w >> 1), y: r.y + (r.h >> 1) });

export function generateFloor(plan: InteriorPlan, floor: number, day = 0): Floor {
  if (plan.kind === 'castle') return castleFloor(plan);
  if (plan.kind === 'town') return townFloor(plan, day);
  const rnd = (() => { let k = 0; const base = ihash(plan.seed ^ 0xd00d, hashId(plan.id), floor); return () => ihash(base, k++, 7); })();
  const tower = plan.theme === 'tower';
  const W = tower ? 18 : 24, H = tower ? 18 : 24;
  const tiles = new Uint8Array(W * H);
  const rooms: Room[] = [];
  const want = 6 + rnd() % 4;
  for (let a = 0; a < 80 && rooms.length < want; a++) {
    const w = 4 + rnd() % 4, h = 4 + rnd() % 3;
    const x = 1 + rnd() % (W - w - 2), y = 1 + rnd() % (H - h - 2);
    if (tower) { const c = (W - 1) / 2; if (Math.hypot(x + w / 2 - c, y + h / 2 - c) > c - 2) continue; }
    if (rooms.some(r => x < r.x + r.w + 1 && r.x < x + w + 1 && y < r.y + r.h + 1 && r.y < y + h + 1)) continue;
    rooms.push({ x, y, w, h });
  }
  for (const r of rooms) for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) tiles[y * W + x] = T.Floor;
  // Corridors: each room joins its nearest earlier room with an L-shaped corridor (a tree, so dead ends exist).
  const degree = rooms.map(() => 0);
  const dig = (a: Cell, b: Cell, flip: boolean) => {
    const corner = flip ? { x: a.x, y: b.y } : { x: b.x, y: a.y };
    for (const [p, q] of [[a, corner], [corner, b]] as const) {
      for (let x = Math.min(p.x, q.x); x <= Math.max(p.x, q.x); x++) for (let y = Math.min(p.y, q.y); y <= Math.max(p.y, q.y); y++) {
        if (tiles[y * W + x] === T.Wall) tiles[y * W + x] = T.Floor;
      }
    }
  };
  for (let i = 1; i < rooms.length; i++) {
    let best = 0, bd = Infinity;
    for (let j = 0; j < i; j++) {
      const d = Math.abs(center(rooms[i]).x - center(rooms[j]).x) + Math.abs(center(rooms[i]).y - center(rooms[j]).y);
      if (d < bd) { bd = d; best = j; }
    }
    dig(center(rooms[i]), center(rooms[best]), (rnd() & 1) === 1);
    degree[i]++; degree[best]++;
  }
  const f: Floor = { w: W, h: H, tiles, start: center(rooms[0]), up: center(rooms[0]), down: null, chests: [], miniBoss: null, boss: null, portal: null, npcs: [], stops: [] };
  const up = { ...center(rooms[0]) };
  up.y = rooms[0].y;
  f.up = up;
  f.start = { x: up.x, y: up.y + 1 };
  // The farthest room holds the stairs down (or the boss chamber on the last floor).
  const d0 = distances(f, f.start);
  let far = 1;
  for (let i = 1; i < rooms.length; i++) if (d0[center(rooms[i]).y * W + center(rooms[i]).x] > d0[center(rooms[far]).y * W + center(rooms[far]).x]) far = i;
  const last = floor === plan.floors - 1;
  const fc = center(rooms[far]);
  if (last) {
    f.boss = fc;
    f.portal = { x: fc.x, y: rooms[far].y };
    tiles[f.portal.y * W + f.portal.x] = T.Portal;
  } else {
    f.down = fc;
    tiles[fc.y * W + fc.x] = T.Down;
    if (plan.floors >= 3 && floor === Math.ceil(plan.floors / 2) - 1) f.miniBoss = besideOf(f, f.start, fc);
  }
  tiles[up.y * W + up.x] = T.Up;
  // Chests in dead-end rooms (not the start or the far room): 1-3 per floor.
  const candidates = rooms.map((r, i) => ({ r, i })).filter(o => o.i !== 0 && o.i !== far);
  candidates.sort((a, b) => (degree[a.i] - degree[b.i]) || (rnd() % 3) - 1);
  for (const { r } of candidates.slice(0, 1 + rnd() % 3)) {
    for (const c of [{ x: r.x + r.w - 1, y: r.y }, { x: r.x, y: r.y + r.h - 1 }, { x: r.x + r.w - 1, y: r.y + r.h - 1 }]) {
      if (tiles[c.y * W + c.x] !== T.Floor) continue;
      tiles[c.y * W + c.x] = T.Chest;
      f.chests.push(c);
      if (reachable(f) && blocksNothing(f, c)) break;
      tiles[c.y * W + c.x] = T.Floor;
      f.chests.pop();
    }
  }
  // Decoration: pillars in big rooms and hazard pools (lava, water, ice) along room edges, kept only
  // if every stair, chest and boss stays reachable.
  for (const r of rooms) {
    const deco: Cell[] = [];
    if (r.w >= 6 && r.h >= 5 && (tower || plan.theme === 'ruins' || plan.theme === 'haunted')) deco.push({ x: r.x + 1, y: r.y + 1 }, { x: r.x + r.w - 2, y: r.y + r.h - 2 });
    if (rnd() % 3 === 0) deco.push({ x: r.x + (rnd() % r.w), y: r.y + r.h - 1 });
    for (const c of deco) {
      const k = c.y * W + c.x;
      if (tiles[k] !== T.Floor) continue;
      tiles[k] = deco.indexOf(c) < 2 && r.w >= 6 && r.h >= 5 && (tower || plan.theme === 'ruins' || plan.theme === 'haunted') ? T.Pillar : T.Hazard;
      if (!reachable(f) || !blocksNothing(f, c)) tiles[k] = T.Floor;
    }
  }
  return f;
}

/** A solid tile at c must not cut the floor in two: every open neighbour stays reachable. */
function blocksNothing(f: Floor, c: Cell) {
  const d = distances(f, f.start);
  return [[1, 0], [-1, 0], [0, 1], [0, -1]].every(([dx, dy]) => !passable(f, c.x + dx, c.y + dy) || d[(c.y + dy) * f.w + c.x + dx] >= 0);
}

/** Every goal (stairs, chests, boss) reachable from the start. */
export function reachable(f: Floor) {
  const d = distances(f, f.start, (x, y) => passable(f, x, y) || f.tiles[y * f.w + x] === T.Chest);
  const goals = [f.up, ...(f.down ? [f.down] : []), ...f.chests, ...(f.boss ? [f.boss] : []), ...(f.portal ? [f.portal] : [])];
  return goals.every(c => d[c.y * f.w + c.x] >= 0 || [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => d[(c.y + dy) * f.w + c.x + dx] >= 0));
}

/** A fixed castle plan with seeded names: courtyard, great hall, throne room, side rooms. */
function castleFloor(plan: InteriorPlan): Floor {
  const W = 23, H = 29;
  const tiles = new Uint8Array(W * H);
  const rect = (x0: number, y0: number, x1: number, y1: number, t: number = T.Floor) => {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) tiles[y * W + x] = t;
  };
  rect(8, 1, 14, 7);          // throne room
  rect(1, 1, 6, 6);           // chapel
  rect(16, 1, 21, 6);         // trial hall
  rect(6, 9, 16, 16);         // great hall
  rect(1, 10, 4, 15);         // armory
  rect(18, 10, 21, 15);       // shop
  rect(3, 18, 19, 26);        // courtyard
  for (const [x, y] of [[7, 4], [15, 4], [11, 8], [5, 12], [17, 12], [11, 17]]) tiles[y * W + x] = T.Floor; // doors
  rect(11, 3, 11, 16, T.Carpet);
  tiles[2 * W + 11] = T.Throne;
  for (const [x, y] of [[8, 11], [14, 11], [8, 14], [14, 14]]) tiles[y * W + x] = T.Pillar;
  tiles[2 * W + 3] = T.Altar;
  tiles[12 * W + 2] = T.Counter;
  tiles[12 * W + 20] = T.Counter;
  tiles[22 * W + 11] = T.Hazard; // fountain
  tiles[22 * W + 10] = T.Hazard;
  tiles[27 * W + 11] = T.Up;     // the gate
  const c = plan.castle!;
  const h = ihash(plan.seed ^ 0xc0de, hashId(plan.id), 1);
  const GUARDS = ['Sir Bram', 'Dame Ilsa', 'Sir Oswin', 'Dame Petra', 'Sir Tobin', 'Dame Wren'];
  const SMITHS = ['Hagen', 'Marta', 'Orrin', 'Bess'];
  const MERCHANTS = ['Pim', 'Sella', 'Quill', 'Rudd'];
  const SAGES = ['Elder Maelis', 'Elder Thorne', 'Elder Sabine', 'Elder Corvo'];
  const npcs: Npc[] = [
    { role: 'ruler', name: `${c.title} ${c.ruler}`, at: { x: 11, y: 2 } },
    { role: 'guard', name: GUARDS[h % 6], at: { x: 10, y: 26 } },
    { role: 'guard', name: GUARDS[(h >>> 3) % 6 === h % 6 ? (h % 6 + 1) % 6 : (h >>> 3) % 6], at: { x: 12, y: 26 } },
    { role: 'guard', name: GUARDS[(h >>> 6) % 6], at: { x: 9, y: 2 } },
    { role: 'guard', name: GUARDS[(h >>> 9) % 6], at: { x: 13, y: 2 } },
    { role: 'smith', name: SMITHS[(h >>> 12) % 4], at: { x: 1, y: 12 } },
    { role: 'merchant', name: MERCHANTS[(h >>> 14) % 4], at: { x: 21, y: 12 } },
    { role: 'sage', name: SAGES[(h >>> 16) % 4], at: { x: 19, y: 2 } },
  ];
  // The gate guards stand aside of the gate path (x 10 and 12 at the bottom row of the courtyard).
  const stops: Stop[] = [
    { at: { x: 3, y: 12 }, kind: 'smith' },
    { at: { x: 19, y: 12 }, kind: 'merchant' },
    { at: { x: 11, y: 3 }, kind: 'ruler' },
    { at: { x: 3, y: 4 }, kind: 'chapel' },
    { at: { x: 19, y: 4 }, kind: 'sage' },
    { at: { x: 11, y: 26 }, kind: 'exit' },
  ];
  return { w: W, h: H, tiles, start: { x: 11, y: 26 }, up: { x: 11, y: 27 }, down: null, chests: [], miniBoss: null, boss: null, portal: null, npcs, stops };
}

const VILLAGERS = ['Old Tam', 'Mira', 'Little Pip', 'Goodwife Ada', 'Bertram', 'Nell', 'Farmer Joss', 'Wenna', 'Ulric', 'Dot', 'Captain Rook', 'Sefa'];

/** A seeded town screen (design §2.11): hedge border, cross roads, inn, shop, church, a house, quest board, well, trees. */
function townFloor(plan: InteriorPlan, day: number): Floor {
  const W = 24, H = 22;
  const tiles = new Uint8Array(W * H).fill(T.Floor);
  const rnd = (() => { let k = 0; const base = ihash(plan.seed ^ 0x70e1, hashId(plan.id), 0); return () => ihash(base, k++, 13); })();
  for (let x = 0; x < W; x++) { tiles[x] = T.Wall; tiles[(H - 1) * W + x] = T.Wall; }
  for (let y = 0; y < H; y++) { tiles[y * W] = T.Wall; tiles[y * W + W - 1] = T.Wall; }
  const port = plan.theme === 'port';
  if (port) for (let y = 1; y < H - 1; y++) for (let x = W - 4; x < W - 1; x++) tiles[y * W + x] = T.Hazard;
  const roadX = 11, roadY = 10 + rnd() % 2;
  for (let y = 1; y < H - 1; y++) { tiles[y * W + roadX] = T.Road; tiles[y * W + roadX + 1] = T.Road; }
  for (let x = 1; x < (port ? W - 2 : W - 1); x++) tiles[roadY * W + x] = T.Road;
  if (port) for (let x = W - 4; x < W - 1; x++) tiles[roadY * W + x] = T.Road; // the pier
  const right = port ? W - 5 : W - 2;
  const kinds = ['inn', 'shop', 'church', 'house'] as const;
  // Shuffle which quadrant holds which building.
  const order = [0, 1, 2, 3].sort((a, b) => ((ihash(plan.seed, hashId(plan.id), a) & 255) - (ihash(plan.seed, hashId(plan.id), b) & 255)));
  const quads = [
    { x0: 2, x1: roadX - 2, y0: 2, y1: roadY - 2 }, { x0: roadX + 3, x1: right, y0: 2, y1: roadY - 2 },
    { x0: 2, x1: roadX - 2, y0: roadY + 2, y1: H - 4 }, { x0: roadX + 3, x1: right, y0: roadY + 2, y1: H - 4 },
  ];
  const buildings: NonNullable<Floor['buildings']> = [];
  quads.forEach((q, i) => {
    const kind = kinds[order[i]];
    const w = Math.min(q.x1 - q.x0 + 1, 5 + rnd() % 2), h = Math.min(q.y1 - q.y0, 4);
    const x = q.x0 + rnd() % Math.max(1, q.x1 - q.x0 + 2 - w), y = q.y0;
    for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) tiles[yy * W + xx] = T.Roof;
    const door = { x: x + (w >> 1), y: y + h - 1 };
    tiles[door.y * W + door.x] = T.Door;
    // A path from the door to the nearest road.
    for (let yy = door.y + 1; yy < H - 1 && tiles[yy * W + door.x] !== T.Road; yy++) { if (tiles[yy * W + door.x] === T.Floor) tiles[yy * W + door.x] = T.Road; else break; }
    buildings.push({ kind, x, y, w, h, door });
  });
  const board = { x: roadX + 2, y: roadY - 1 };
  tiles[board.y * W + board.x] = T.Board;
  const well = { x: roadX - 2, y: roadY + 1 };
  tiles[well.y * W + well.x] = T.Hazard;
  tiles[(H - 1) * W + roadX] = T.Up;
  const f: Floor = { w: W, h: H, tiles, start: { x: roadX, y: H - 2 }, up: { x: roadX, y: H - 1 }, down: null, chests: [], miniBoss: null, boss: null, portal: null, npcs: [], stops: [], buildings };
  // Trees on open grass, never cutting anything off.
  for (let k = 0; k < 14; k++) {
    const x = 1 + rnd() % (W - 2), y = 1 + rnd() % (H - 2), i = y * W + x;
    if (tiles[i] !== T.Floor) continue;
    tiles[i] = T.Tree;
    if (!reachable(f) || !blocksNothing(f, { x, y }) || buildings.some(b => Math.abs(b.door.x - x) + Math.abs(b.door.y + 1 - y) < 2)) tiles[i] = T.Floor;
  }
  // NPCs: keepers beside their doors, villagers on the streets.
  const front = (b: typeof buildings[number]) => ({ x: b.door.x, y: b.door.y + 1 });
  const free = (c: Cell) => passable(f, c.x, c.y) && !(c.x === f.start.x && c.y === f.start.y);
  const keeper: Record<string, NpcRole> = { inn: 'innkeeper', shop: 'shopkeeper', church: 'priest' };
  for (const b of buildings) {
    const role = keeper[b.kind];
    if (!role) continue;
    for (const dx of [1, -1, 2, -2]) {
      const c = { x: b.door.x + dx, y: b.door.y + 1 };
      if (free(c)) { f.npcs.push({ role, name: role === 'innkeeper' ? 'the innkeeper' : role === 'shopkeeper' ? 'the shopkeeper' : 'the priest', at: c }); break; }
    }
  }
  const villagers = 4 + rnd() % 3;
  for (let a = 0; a < 60 && f.npcs.filter(n => n.role === 'villager').length < villagers; a++) {
    const c = { x: 1 + rnd() % (W - 2), y: 1 + rnd() % (H - 3) };
    if (!free(c) || f.npcs.some(n => Math.abs(n.at.x - c.x) + Math.abs(n.at.y - c.y) < 3)) continue;
    f.npcs.push({ role: 'villager', name: VILLAGERS[rnd() % VILLAGERS.length], at: c });
    if (!reachable(f) || buildings.some(b => !passableOrStart(f, front(b)))) f.npcs.pop();
  }
  // Hidden find: a different tile each day.
  for (let a = 0; a < 30; a++) {
    const h = ihash(plan.seed ^ 0x41de, hashId(plan.id), day * 31 + a);
    const c = { x: 1 + h % (W - 2), y: 1 + (h >>> 8) % (H - 3) };
    if (free(c) && tiles[c.y * W + c.x] === T.Floor) { f.hidden = c; break; }
  }
  // The visit route: three villager chats and the four places, shuffled; the hidden find; the gate.
  const stops: Stop[] = [];
  const vill = f.npcs.map((n, i) => ({ n, i })).filter(o => o.n.role === 'villager');
  for (const { n, i } of vill.slice(0, 3)) stops.push({ at: n.at, kind: 'talk', npc: i });
  for (const b of buildings) {
    const kind = b.kind === 'house' ? null : b.kind === 'inn' ? 'inn' : b.kind === 'shop' ? 'shop' : 'church';
    if (kind) stops.push({ at: front(b), kind });
  }
  stops.push({ at: board, kind: 'board' });
  stops.sort((a, b) => (ihash(plan.seed, a.at.x * 31 + a.at.y, day) & 1023) - (ihash(plan.seed, b.at.x * 31 + b.at.y, day) & 1023));
  if (f.hidden) stops.push({ at: f.hidden, kind: 'hidden' });
  stops.push({ at: f.start, kind: 'exit' });
  f.stops = stops;
  return f;
}

const passableOrStart = (f: Floor, c: Cell) => passable(f, c.x, c.y);
