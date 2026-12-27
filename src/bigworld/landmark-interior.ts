// Landmark interiors (Todd 2026-12-27: "When a landmark is a building, a cave, or something that looks like
// something I could go inside of, I do want the party to go inside of it ... The way that they claim it would
// be to do whatever has to be done inside of it, like explore all the rooms, open a treasure chest, read a
// piece of a map, or talk to a person that's inside of it").
//
// Which landmarks have a way in is read off their sculptures (landmark-parts-a.ts / -b.ts, formations.ts):
//   a door or a mouth:  ruined towers, ancient trees, dwarven gates, lighthouses, forest shrines (not the open
//                       wells), sunken shrines (not the bare or broken ones), and the natural caves;
//   open air:           stone arches, crystal spires, obelisks, statues, ice monoliths, smoking altars, the wells
//                       and the broken shrines. Those are claimed at their foot, as before.
// world.ts walks the party in, round the rooms to the aim and out again; offline.ts gives a visit its time.
//
// Pure and deterministic: a layout, its aim and its keeper are functions of (world seed, landmark id), so a
// place is the same on every visit and after a reload. interior.ts imports this file, so nothing here touches
// its exports at module load.
import { ihash } from './noise';
import { specOfPoi, type LandmarkSpec } from './landmarks';
import { formationOfChunk, regionAt, type Poi } from './gen';
import { caveName } from './places';
import { hashId, T, type Cell, type Floor, type InteriorPlan, type NpcRole, type Theme } from './interior';
import { connected } from './quest-visit';

/** What the inside of a landmark is: a tower, a hollow tree, a dwarven hall, a lighthouse, a shrine hall, a drowned temple, a cave. */
export type HallKind = 'tower' | 'tree' | 'gate' | 'light' | 'shrine' | 'temple' | 'cave' | 'icecave';
/** What claims it: every room seen, the chest opened, the piece of a map read, the one inside talked to. */
export type Aim = 'rooms' | 'chest' | 'map' | 'talk';
export interface Hall { kind: HallKind; aim: Aim }
export interface HallFloor {
  /** Rooms, the way in first; `at` is where the party stands to look round one, `lamp` the lamp it lights there (aim 'rooms'). */
  rooms: { name: string; at: Cell; lamp?: Cell }[];
  /** The chest, the map table or the person (null for aim 'rooms'), and where to stand for it. */
  aim: Cell | null; stand: Cell;
}

/** Seconds a visit takes (live: 15-45 s), as the offline walk counts it. */
export const HALL_SECS = 35;
/** A visit never drags on: past this the landmark is claimed and the party heads out, whatever happened inside. */
export const HALL_MAX = 90;
/** Left before the aim was reached: the party does not walk in again on its own for this long (ms). A tap on the Map still sends it back. */
export const HALL_AGAIN = 10 * 60_000;

/** A forest shrine that is an open well under a roof (landmark-parts-a.ts). */
const isWell = (s: Pick<LandmarkSpec, 'variant' | 'name'>) => s.variant === 3 || /well|spring|pool/i.test(s.name);
/** The inside of a landmark with this look, or null when it stands in the open. */
export function hallOf(s: Pick<LandmarkSpec, 'archetype' | 'variant' | 'wear' | 'name'>): HallKind | null {
  switch (s.archetype) {
    case 'ruined-tower': return 'tower';
    case 'ancient-tree': return 'tree';
    case 'dwarven-gate': return 'gate';
    case 'lighthouse': return 'light';
    case 'forest-shrine': return isWell(s) ? null : 'shrine';
    case 'sunken-shrine': return s.variant === 2 || s.wear > 0.6 ? null : 'temple';   // columns under the sky, or fallen in
    default: return null;
  }
}

const AIMS: Record<HallKind, Aim[]> = {
  tower: ['map', 'chest', 'rooms', 'talk'], tree: ['talk', 'chest', 'rooms'], gate: ['rooms', 'chest', 'map'], light: ['talk', 'map', 'rooms'],
  shrine: ['talk', 'chest', 'rooms'], temple: ['chest', 'rooms', 'map'], cave: ['rooms', 'chest', 'map', 'talk'], icecave: ['chest', 'rooms', 'map'],
};
export function aimOf(seed: number, id: string, kind: HallKind): Aim {
  const list = AIMS[kind];
  return list[(ihash(seed ^ 0xa13, hashId(id), 9) >>> 4) % list.length];
}

const CAVE_ID = /^form:(\d+):(\d+):(\d+)$/;
/** The natural cave standing on chunk (face, cx, cy) as a place of its own, or null (formations.ts: most chunks have none). */
export function caveOfChunk(seed: number, face: number, cx: number, cy: number): (Poi & { R: number; ice: boolean }) | null {
  const s = formationOfChunk(seed, face, cx, cy);
  if (!s || (s.name !== 'cave' && s.name !== 'icecave')) return null;
  return { id: s.id, kind: 'cave', name: caveName(ihash(seed ^ 0xca7e, hashId(s.id), 1)), region: regionAt(seed, s.p), p: s.p, R: s.R, ice: s.name === 'icecave' };
}
export function caveById(seed: number, id: string) {
  const m = CAVE_ID.exec(id);
  return m ? caveOfChunk(seed, +m[1], +m[2], +m[3]) : null;
}
/** Is this id a natural cave's (not a catalog cave, which is a dungeon)? */
export const isCaveId = (id: string) => CAVE_ID.test(id);

/** The inside of this place if it is a landmark (or natural cave) the party goes into, else null. */
export function hallFor(seed: number, q: { id: string; kind: string; name: string; region: number }): Hall | null {
  let kind: HallKind | null = null;
  if (q.kind === 'landmark') { const s = specOfPoi(seed, q); kind = s.sea ? null : hallOf(s); }
  else if (isCaveId(q.id)) { const c = caveById(seed, q.id); kind = c && (c.ice ? 'icecave' : 'cave'); }
  return kind && { kind, aim: aimOf(seed, q.id, kind) };
}

export const HALL_THEME: Record<HallKind, Theme> = { tower: 'tower', tree: 'hollow', gate: 'dwarf', light: 'lamp', shrine: 'shrine', temple: 'temple', cave: 'cave', icecave: 'ice' };

// ---- the floor ----------------------------------------------------------------------------------

const ROOMS: Record<HallKind, string[]> = {
  tower: ['the foot of the stair', 'the guard room', 'the old library', 'the top chamber'],
  tree: ['the root hall', 'the burrow', 'the larder', 'the heart of the tree'],
  gate: ['the great hall', 'the forge', 'the store room', 'the vault'],
  light: ["the keeper's kitchen", 'the bunk room', 'the oil store', 'the lamp room'],
  shrine: ['the nave', 'the candle chapel', 'the quiet chapel', 'the sanctum'],
  temple: ['the tide hall', 'the shell chamber', 'the bell chamber', 'the drowned altar'],
  cave: ['the mouth of the cave', 'the dripping chamber', 'the bat gallery', 'the deep chamber'],
  icecave: ['the mouth of the cave', 'the mirror chamber', 'the blue gallery', 'the frozen heart'],
};
/** Rooms on a 21 x 24 plan: middle and half sizes; the way in first, the innermost last. Side rooms swap sides by seed. */
const PLANS: Record<HallKind, [number, number, number, number][]> = {
  tower: [[10, 18, 3, 3], [4, 11, 3, 3], [16, 12, 3, 3], [10, 4, 3, 3]],
  tree: [[10, 18, 4, 3], [4, 13, 2, 2], [16, 11, 3, 2], [10, 5, 4, 3]],
  gate: [[10, 14, 4, 6], [3, 13, 2, 2], [17, 14, 2, 3], [10, 4, 4, 2]],
  light: [[7, 18, 4, 2], [16, 18, 3, 2], [15, 11, 2, 2], [9, 6, 4, 4]],
  shrine: [[10, 14, 3, 6], [4, 13, 2, 2], [16, 15, 2, 2], [10, 4, 4, 2]],
  temple: [[10, 15, 4, 5], [3, 14, 2, 3], [17, 13, 2, 2], [10, 4, 4, 3]],
  cave: [[10, 18, 3, 3], [4, 12, 3, 3], [16, 11, 3, 3], [9, 4, 4, 2]],
  icecave: [[10, 18, 3, 3], [5, 11, 3, 2], [16, 12, 3, 3], [11, 4, 4, 2]],
};
const ROUND: ReadonlySet<HallKind> = new Set(['tower', 'tree', 'cave', 'icecave']);
type Prop = keyof typeof T;
/** What stands along the back walls, and on the open floor. */
const PROPS: Record<HallKind, { wall: Prop[]; floor: Prop[] }> = {
  tower: { wall: ['Shelf', 'Shelf', 'Barrel'], floor: ['Barrel', 'Rubble'] },
  tree: { wall: ['Shelf', 'Bed', 'Hearth'], floor: ['Barrel', 'Table'] },
  gate: { wall: ['Hearth', 'Shelf', 'Barrel'], floor: ['Pillar', 'Barrel'] },
  light: { wall: ['Hearth', 'Bed', 'Shelf', 'Barrel'], floor: ['Table', 'Barrel'] },
  shrine: { wall: ['Shelf', 'Pillar'], floor: ['Pillar', 'Bench'] },
  temple: { wall: ['Pillar', 'Rubble'], floor: ['Hazard', 'Pillar'] },
  cave: { wall: ['Rubble', 'Pillar'], floor: ['Hazard', 'Rubble'] },
  icecave: { wall: ['Pillar', 'Rubble'], floor: ['Hazard', 'Pillar'] },
};

/** The keeper of a place whose aim is to talk to someone. */
const KEEPER: Partial<Record<HallKind, { role: NpcRole; title: string }>> = {
  tower: { role: 'sage', title: 'Scholar' }, tree: { role: 'herbalist', title: 'Herbalist' }, light: { role: 'sailor', title: 'Keeper' },
  shrine: { role: 'priest', title: 'Sister' }, cave: { role: 'elder', title: 'Hermit' },
};
const NAMES = ['Alder', 'Bryn', 'Coral', 'Dorrin', 'Edda', 'Fable', 'Gwil', 'Hazel', 'Isolde', 'Juniper', 'Lark', 'Merrit', 'Nell', 'Osric', 'Pell', 'Quill', 'Rowan', 'Sorrel', 'Thorn', 'Wren'];

/**
 * The inside of a landmark: three or four rooms joined by passages, the way in at the bottom and the
 * innermost room at the top, with its aim (chest, map or person) in there. Every open tile can be reached:
 * nothing is stood where it would cut the floor.
 */
export function hallFloor(plan: InteriorPlan): Floor {
  const { kind, aim } = plan.hall!;
  let k = 0;
  const h0 = ihash(plan.seed ^ 0x4a11, hashId(plan.id), 7), r = (n: number) => (ihash(h0, k++, 0x4a) >>> 3) % n;
  const W = 21, H = 24, t = new Uint8Array(W * H);
  const f: Floor = { w: W, h: H, tiles: t, start: { x: 0, y: 0 }, up: { x: 0, y: 0 }, down: null, chests: [], miniBoss: null, boss: null, portal: null, npcs: [], stops: [] };
  const flip = r(2) === 1, round = ROUND.has(kind), natural = kind === 'cave' || kind === 'icecave', drop = r(3) === 0 ? 1 + r(2) : 0;   // now and then one side room fewer
  const rooms = PLANS[kind].map(([cx, cy, rx, ry], i) => {
    const x = flip ? W - 1 - cx : cx, last = i === 3;
    return { x, y: cy + (i === 1 || i === 2 ? r(3) - 1 : 0), rx: rx + (last && rx < 4 ? r(2) : 0), ry, name: ROOMS[kind][i] };
  }).filter((_, i) => i !== drop);
  const set = (x: number, y: number, v: number) => { if (x > 0 && y > 0 && x < W - 1 && y < H - 1) t[y * W + x] = v; };
  const get = (x: number, y: number) => t[y * W + x];
  const base = kind === 'light' ? T.Plank : T.Floor;
  for (const o of rooms) for (let y = -o.ry; y <= o.ry; y++) for (let x = -o.rx; x <= o.rx; x++) {
    const d = (x / (o.rx + 0.45)) ** 2 + (y / (o.ry + 0.45)) ** 2;
    if (round && d > 1 + ((natural || kind === 'tree') && r(3) === 0 ? 0.35 : 0)) continue;
    set(o.x + x, o.y + y, base);
  }
  // Passages: the way in to each side room, and on to the innermost one; no furniture ever stands in them.
  const keep = new Set<number>();
  const dig = (a: Cell, b: Cell, down: boolean) => {
    let { x, y } = a;
    const step = () => {
      if (get(x, y) === T.Wall) set(x, y, base);
      keep.add(y * W + x);
      // Caves: a passage widens and narrows as it goes.
      if (natural && y < H - 3) for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (r(5) < 2 && get(x + i, y + j) === T.Wall) set(x + i, y + j, base);
    };
    step();
    for (const vert of down ? [true, false] : [false, true]) while (vert ? y !== b.y : x !== b.x) { if (vert) y += Math.sign(b.y - y); else x += Math.sign(b.x - x); step(); }
  };
  const first = rooms[0], last = rooms[rooms.length - 1];
  for (const o of rooms.slice(1)) dig(first, o, o !== last && Math.abs(o.y - first.y) > first.ry);
  if (rooms.length > 2 && r(2)) dig(rooms[1], last, true);
  // The way in, a short porch under the first room.
  f.up = { x: first.x, y: first.y + first.ry + 2 }; f.start = { x: first.x, y: f.up.y - 1 };
  t[f.start.y * W + f.start.x] = base; t[f.up.y * W + f.up.x] = T.Up;
  dig(f.start, first, true);
  if (kind === 'gate' || kind === 'shrine') for (let y = last.y; y < f.up.y; y++) if (get(first.x, y) === base) set(first.x, y, T.Carpet);

  // The innermost room: what the party came for at its far end, with room to stand before it.
  const stand: Cell = { x: last.x, y: last.y - last.ry + 1 }, spot: Cell = { x: last.x, y: stand.y - 1 };
  dig(last, stand, true);
  const hall: HallFloor = { rooms: rooms.map(o => ({ name: o.name, at: { x: o.x, y: o.y } })), aim: aim === 'rooms' ? null : spot, stand: aim === 'rooms' ? { x: last.x, y: last.y } : stand };
  set(spot.x, spot.y, aim === 'chest' ? T.Plinth : aim === 'map' ? T.MapTable : aim === 'rooms' ? T.Altar : base);
  if (aim === 'chest') f.chests.push(spot);
  if (aim === 'talk') { const w = KEEPER[kind] ?? KEEPER.cave!; f.npcs.push({ role: w.role, name: `${w.title} ${NAMES[r(NAMES.length)]}`, at: spot }); }
  keep.add(spot.y * W + spot.x);

  /** Stand something on an open tile, unless it is on the way or would cut the floor. */
  const put = (x: number, y: number, v: number) => {
    const i = y * W + x, was = t[i];
    if (x < 1 || y < 1 || x >= W - 1 || y >= H - 1 || was !== base || keep.has(i)) return false;
    t[i] = v;
    if (connected(f)) return true;
    t[i] = was;
    return false;
  };
  if (aim === 'rooms') rooms.forEach((o, i) => {
    for (const [dx, dy] of [[1, -1], [-1, -1], [1, 1], [-1, 1], [2, 0], [-2, 0]]) if (put(o.x + dx, o.y + dy, T.Lamp)) { hall.rooms[i].lamp = { x: o.x + dx, y: o.y + dy }; break; }
  });
  const props = PROPS[kind];
  for (const o of rooms) {
    let wall = 2 + r(2), open = 1 + r(2);
    for (let a = 0; a < 24 && wall > 0; a++) {
      const x = o.x - o.rx + r(o.rx * 2 + 1);
      for (let y = o.y - o.ry; y < o.y; y++) if (get(x, y) !== T.Wall) { if (get(x, y - 1) === T.Wall && put(x, y, T[props.wall[r(props.wall.length)]])) wall--; break; }
    }
    for (let a = 0; a < 16 && open > 0; a++) if (put(o.x - o.rx + r(o.rx * 2 + 1), o.y - o.ry + 1 + r(o.ry * 2), T[props.floor[r(props.floor.length)]])) open--;
  }
  if (kind === 'tower' || kind === 'light' || kind === 'tree') for (const o of rooms) for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) if (get(o.x + x, o.y + y) === base) set(o.x + x, o.y + y, T.Rug);
  f.hall = hall;
  // Round the rooms (all of them, or one on the way in), to the aim, and out.
  const seen = aim === 'rooms' ? hall.rooms.map((_, i) => i) : [1 % hall.rooms.length];
  f.stops = [...seen.map(i => ({ at: hall.rooms[i].at, kind: 'look' as const, room: i })), ...(aim === 'rooms' ? [] : [{ at: hall.stand, kind: 'aim' as const }]), { at: f.up, kind: 'exit' as const }];
  return f;
}

// ---- words --------------------------------------------------------------------------------------

/** The action bar's second line while the aim is still to do. */
export function aimText(h: Hall, seen: number, rooms: number): string {
  switch (h.aim) {
    case 'rooms': return `Exploring · ${seen}/${rooms} rooms`;
    case 'chest': return 'Somewhere in here is a chest';
    case 'map': return 'Looking for a piece of a map';
    case 'talk': return 'Someone lives here';
  }
}
/** ...and once it is done (the journal's words). */
export function doneText(aim: Aim): string {
  return aim === 'rooms' ? 'explored every room' : aim === 'chest' ? 'opened the treasure chest' : aim === 'map' ? 'read a piece of a map' : 'talked to the one who lives there';
}
/** The bar, as it is claimed. */
export const claimedText = (aim: Aim) => ({ rooms: 'Every room explored!', chest: 'Treasure chest opened!', map: 'Map piece read!', talk: 'A new friend made!' })[aim];
const KEEPER_LINES = ['Visitors, after all these years!', 'You came inside! Most only stare.', 'Mind the step. Be welcome.', 'I thought I heard boots. Come in!'];
export const hallKeeperLine = (h: number) => KEEPER_LINES[h % KEEPER_LINES.length];
