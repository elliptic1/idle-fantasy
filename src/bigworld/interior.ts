// Castles and dungeons (design §2.10): seeded interior floors. A pure function of
// (world seed, POI id, floor), so saves only keep progress and opened chests.
import { STARFORGE_ID } from './places';
import { STARFORGE_THREAT } from './pacing';
import { ihash } from './noise';
import { townFloor } from './town-gen';
import { siteFloor } from './quest-visit';
import { WONDER_BY_PAL, type Castle, type PoiKind, type WonderKind } from './gen';

export type Theme = 'cave' | 'ruins' | 'ice' | 'volcano' | 'tower' | 'wreck' | 'haunted' | 'castle' | 'town' | 'port' | 'shrine' | 'grove';
export const T = {
  Wall: 0, Floor: 1, Up: 2, Down: 3, Chest: 4, Throne: 5, Carpet: 6, Pillar: 7, Hazard: 8, Portal: 9, Counter: 10, Altar: 11, Road: 12, Roof: 13, Door: 14, Board: 15, Tree: 16,
  // Towns (town-gen.ts): bridges and steps, indoor planks and walls, garden hedges, flowers, fields, a locked door.
  Bridge: 17, Stairs: 18, Plank: 19, BWall: 20, Hedge: 21, Flower: 22, Field: 23, Locked: 24,
} as const;
/** Tiles the party cannot stand on (NPCs block separately). */
export const SOLID = new Uint8Array([1, 0, 0, 0, 0, 1, 0, 1, 1, 0, 1, 1, 0, 1, 0, 1, 1, 0, 0, 0, 1, 1, 0, 0, 1]);

export interface Cell { x: number; y: number }
export type NpcRole = 'ruler' | 'guard' | 'smith' | 'merchant' | 'sage' | 'villager' | 'innkeeper' | 'shopkeeper' | 'priest' | 'board'
  // Quest visits (quest-visit.ts): the one the quest is about, a local with word of a real place, a healer.
  | 'quest' | 'local' | 'healer';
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
  /** Town buildings (rect incl. walls). Enterable ones have planks and furniture under a roof that lifts when the leader walks in. */
  buildings?: Building[];
  /** Towns: size tier, districts, and the spots worth exploring (tracked per town). */
  tier?: TownTier;
  districts?: District[];
  spots?: Spot[];
}
export type TownTier = 'hamlet' | 'town' | 'city';
export type BuildingKind = 'inn' | 'shop' | 'church' | 'house' | 'armory' | 'library' | 'barn';
export interface Building { kind: BuildingKind; x: number; y: number; w: number; h: number; door: Cell; enter?: boolean; locked?: boolean; name?: string }
export type DistrictKind = 'market' | 'residential' | 'inn' | 'temple' | 'docks' | 'castle' | 'outskirts';
export interface District { kind: DistrictKind; name: string; x: number; y: number; w: number; h: number }
export type SpotKind = 'market' | 'fountain' | 'well' | 'garden' | 'secret' | 'rooftop' | 'docks' | 'farm' | 'bridge' | 'cellar' | 'attic'
  | 'library' | 'armory' | 'inn' | 'shop' | 'church' | 'castle' | 'stairs' | 'lane';
/** A place worth finding in town: where to stand, what it is, its name for toasts and the journal. */
export interface Spot { at: Cell; kind: SpotKind; name: string; district: number; chest?: number }
export interface InteriorPlan {
  id: string; kind: 'dungeon' | 'castle' | 'town' | 'site'; theme: Theme; name: string;
  /** Number of floors (castles: 1). */
  floors: number;
  /** Danger at the entrance; encounter level is max(level + 0.35 * floor, P - 1.5). */
  level: number;
  seed: number; region: number; palette: number;
  castle?: Castle;
  /** Towns: size from the place catalog (places.ts); otherwise town-gen picks by hash. */
  tier?: TownTier;
  /** t381u: this town holds armory N (bigworld/armories.ts): it always has an armory building, visited first. */
  armory?: number;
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
  // Quest sites (quest-visit.ts): a shrine's hall, and the grounds round a landmark (open air).
  shrine: { wall: '#9a8a70', top: '#d8c8a4', floor: '#4a4250', floor2: '#524a58', accent: '#ffe066', hazard: '#4a9ac8', label: 'Shrine' },
  grove: { wall: '#3c5a34', top: '#5a8a48', floor: '#5c9a48', floor2: '#64a24e', accent: '#ffe066', hazard: '#3a88c0', label: 'Landmark' },
};

/** Region palette (content REGIONS index) to dungeon theme. */
const WONDER_THEME: Record<WonderKind, Theme> = { tree: 'cave', obelisk: 'ruins', peak: 'ice', volcano: 'volcano', tower: 'tower', crystal: 'ruins' };
const PALETTE_THEME: Theme[] = ['cave', 'cave', 'ruins', 'ruins', 'ice', 'volcano', 'wreck', 'tower', 'cave', 'tower'];

export function planInterior(seed: number, poi: { id: string; kind: PoiKind; name: string; region: number }, level: number, palette: number, castle?: Castle | null, tier?: TownTier): InteriorPlan | null {
  const h = ihash(seed ^ 0x1a7e, hashId(poi.id), 0);
  const base = { id: poi.id, name: poi.name, level, seed, region: poi.region, palette };
  if (poi.kind === 'castle' && castle) {
    if (castle.ruined) return { ...base, kind: 'dungeon', theme: 'haunted', floors: 3, castle };
    return { ...base, kind: 'castle', theme: 'castle', floors: 1, castle };
  }
  if (poi.kind === 'town' || poi.kind === 'port') return { ...base, kind: 'town', theme: poi.kind, floors: 1, ...(tier ? { tier } : {}) };
  // Quest sites (quest-visit.ts): entered only while a quest step points at them.
  if (poi.kind === 'shrine') return { ...base, kind: 'site', theme: 'shrine', floors: 1 };
  if (poi.kind === 'landmark') return { ...base, kind: 'site', theme: 'grove', floors: 1 };
  // World rev 7 catalog kinds (places.ts): caves, towers, volcanoes and ruins are dungeons; shrines are passed, not entered.
  const deep = (n: number) => Math.min(5, n + Math.floor(Math.max(0, level) / 3));
  if (poi.kind === 'cave') return { ...base, kind: 'dungeon', theme: palette === 4 ? 'ice' : 'cave', floors: deep(2) };
  if (poi.kind === 'tower') return { ...base, kind: 'dungeon', theme: 'tower', floors: deep(3) };
  if (poi.kind === 'volcano') return { ...base, kind: 'dungeon', theme: 'volcano', floors: deep(3) };
  if (poi.kind === 'ruins') return { ...base, kind: 'dungeon', theme: castle?.haunted ? 'haunted' : 'ruins', floors: 3, ...(castle ? { castle } : {}) };
  if (poi.kind === 'wreck') return { ...base, kind: 'dungeon', theme: 'wreck', floors: 2 };
  if (poi.kind === 'wonder') {
    // Wonders (design §3.2): the climb or the delve, themed by kind.
    const theme = WONDER_THEME[WONDER_BY_PAL[palette]];
    return { ...base, kind: 'dungeon', theme, floors: Math.min(5, 3 + Math.floor(Math.max(0, level) / 4)) };
  }
  if (poi.kind !== 'dungeon') return null;
  // The Starforge (design §12): the world's cold forge-heart, five floors down.
  if (poi.id === STARFORGE_ID) return { ...base, level: STARFORGE_THREAT, kind: 'dungeon', theme: 'volcano', floors: 5 };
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

/** `opts.unlocked`: towns open their locked door (the quest-gated house). */
export function generateFloor(plan: InteriorPlan, floor: number, day = 0, opts: { unlocked?: boolean } = {}): Floor {
  if (plan.kind === 'castle') return castleFloor(plan);
  if (plan.kind === 'town') return townFloor(plan, day, !!opts.unlocked);
  if (plan.kind === 'site') return siteFloor(plan);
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

export const VILLAGERS = ['Old Tam', 'Mira', 'Little Pip', 'Goodwife Ada', 'Bertram', 'Nell', 'Farmer Joss', 'Wenna', 'Ulric', 'Dot', 'Captain Rook', 'Sefa', 'Old Hessa', 'Brin', 'Goodman Alder', 'Lark', 'Fenwick', 'Tilly'];

