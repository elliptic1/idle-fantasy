// Big castles (Todd 2026-12-12: "I want the castle to be big, really big, and huge up close, and then
// they should go into it to finish the quest. Do the same for all castles... spend some time making
// each castle big inside and fun").
//
// Every intact castle gets its own seeded keep, built from room modules on a five-row plan:
//
//   row 0:  [west wing]  throne room            [east wing]     (the treasury on one side)
//   row 1:  [west wing]  great hall             [east wing]     (the kitchens beside the hall)
//   row 2:  [west wing]  gallery | cloister     [east wing]
//   row 3:  the outer bailey: a yard the whole width, with two outbuildings (armory, barracks, stables...),
//           the sparring ring, training dummies, a fountain and a merchant's stall
//   row 4:  [gate tower]  gatehouse (the gate)  [gate tower]
//
// Column widths, row heights, which wing goes where, the doors (and extra doors that make loops),
// furniture, people, chests, towers, the crypt and 1-3 hidden rooms behind secret doors all come
// from the castle's seed, as do its style (stone, sandstone, ice, elven, dark, sea-white by region),
// its ruler's personality and its unique keepsake. Same castle, same keep; different castles differ.
//
// A visit is a tour (castleTour): the party presents itself to the ruler (the quest's contact), then
// explores the wings it has not seen yet, nearest first, until the visit's time is up; the rest waits
// for the next visit. Pure and deterministic: nothing here touches the save.
//
// Note: interior.ts imports this file (castleFloor), so nothing here may use its exports at module
// load (only inside functions).
import { ihash } from './noise';
import { distances, hashId, SOLID, T, type Cell, type Floor, type InteriorPlan, type Npc, type NpcRole, type Spot, type SpotKind, type Stop, type Theme } from './interior';
import type { CastleRoom, RoomKind } from './town-life';

export type CastleStyle = 'stone' | 'sand' | 'ice' | 'elven' | 'dark' | 'sea';
export type Personality = 'stern' | 'jovial' | 'scholarly' | 'warlike' | 'anxious' | 'dreamy';
/** What castle folk talk about (castleLine). */
export type Say = 'gate' | 'cook' | 'captain' | 'stable' | 'jailer' | 'prisoner' | 'steward' | 'gardener' | 'lookout' | 'maid' | 'knight' | 'scribe' | 'falconer';

/** What makes this keep itself: style, ruler, the hidden doors, the towers to climb, the crypt. */
export interface Keep {
  style: CastleStyle; personality: Personality;
  /** Secret doors: the wall cell that opens, where the party stands to search, the hidden room and its chest (index into floor.chests). */
  secrets: { door: Cell; front: Cell; room: number; chest: number; name: string }[];
  /** Spiral stairs to the top of each tower (the party climbs from this cell). */
  towers: { at: Cell; room: number; name: string }[];
  /** The crypt: where the dead stir (the party stands at `at`; foes rise at the coffins). */
  crypt: { room: number; at: Cell; coffins: Cell[] } | null;
  /** This castle's keepsake, given once when every room has been explored. */
  relic: string;
}

/** Castle style by region palette (content REGIONS order), and the tile theme each uses. */
const STYLE_BY_PAL: CastleStyle[] = ['stone', 'elven', 'sand', 'dark', 'ice', 'dark', 'sea', 'elven', 'dark', 'dark'];
export const STYLE_THEME: Record<CastleStyle, Theme> = { stone: 'castle', sand: 'keep_sand', ice: 'keep_ice', elven: 'keep_elven', dark: 'keep_dark', sea: 'keep_sea' };
/** One castle in four borrows a neighbour's style, so a region's castles are not all alike. */
export function castleStyle(seed: number, id: string, palette: number): CastleStyle {
  const h = ihash(seed ^ 0x57e1, hashId(id), 3);
  const base = STYLE_BY_PAL[palette] ?? 'stone';
  if (h % 4) return base;
  const all: CastleStyle[] = ['stone', 'sand', 'ice', 'elven', 'dark', 'sea'];
  return all[(h >>> 4) % all.length];
}
export const PERSONALITIES: Personality[] = ['stern', 'jovial', 'scholarly', 'warlike', 'anxious', 'dreamy'];
export function personalityOf(seed: number, id: string): Personality {
  return PERSONALITIES[ihash(seed ^ 0x9e75, hashId(id), 5) % PERSONALITIES.length];
}

const RELIC_A = ['Sunstone', 'Moonsilver', 'Ember', 'Frostglass', 'Thornwood', 'Starmetal', 'Amber', 'Ravenwing', 'Pearl', 'Copperleaf'];
const RELIC_B = ['Seal', 'Signet', 'Chalice', 'Pennant', 'Key', 'Brooch', 'Compass', 'Bell', 'Horn', 'Locket'];
export function castleRelic(seed: number, id: string, name: string): string {
  const h = ihash(seed ^ 0x2e11c, hashId(id), 9);
  return `the ${RELIC_A[h % RELIC_A.length]} ${RELIC_B[(h >>> 5) % RELIC_B.length]} of ${name.replace(/^(The|Castle) /, '')}`;
}

const rngOf = (seed: number) => { let k = 0; return () => ihash(seed, k++, 0xca5) >>> 0; };

// ---- names ---------------------------------------------------------------------------------------

const GUARDS = ['Sir Bram', 'Dame Ilsa', 'Sir Oswin', 'Dame Petra', 'Sir Tobin', 'Dame Wren', 'Sir Hale', 'Dame Corra', 'Sir Edric', 'Dame Lys'];
const SMITHS = ['Hagen', 'Marta', 'Orrin', 'Bess', 'Gundra', 'Tov'];
const MERCHANTS = ['Pim', 'Sella', 'Quill', 'Rudd', 'Maro', 'Fitch'];
const SAGES = ['Elder Maelis', 'Elder Thorne', 'Elder Sabine', 'Elder Corvo', 'Elder Yarrow', 'Elder Ombre'];
const GUESTS = ['Lady Fenna', 'Lord Ambry', 'the Court Jester', 'Baroness Quell', 'the Royal Cook', 'Squire Tam', 'the Bard Lio', 'Lord Pell', 'Lady Ysmay', 'the Herald'];
const COOKS = ['Mother Huddle', 'Big Rolf', 'Cook Agnet', 'Old Saffron', 'Cook Barnaby'];
const FOLK = ['Hob', 'Tilda', 'Wick', 'Marigold', 'Odo', 'Nettie', 'Garret', 'Posy', 'Alder', 'Fern'];
const SAINTS = ['St. Aldo', 'St. Brigid', 'St. Cuthwin', 'the Dawn', 'the Lantern', 'St. Elowen'];
const TOWERS = ['the Raven Tower', 'the Bell Tower', 'the Star Tower', 'the Wind Tower', 'the Maiden Tower', 'the Watch Tower', 'the Lantern Tower', 'the Old Tower'];
const DYNASTY = ['the old kings', 'the first queens', 'the Founders', 'the Hollow Crown', 'the Seven Lords'];

// ---- the plan ------------------------------------------------------------------------------------

interface R { x: number; y: number; w: number; h: number }
type Module = 'treasury' | 'kitchen' | 'library' | 'chapel' | 'crypt' | 'solar' | 'tower' | 'dungeon' | 'gallery' | 'garden';
const HIDDEN_NAME: Partial<Record<Module, string>> = {
  library: 'the hidden study', crypt: 'the sealed ossuary', treasury: 'the secret vault', kitchen: "the smugglers' larder",
  chapel: 'the reliquary', solar: 'the secret stair', dungeon: 'the escape tunnel', gallery: 'the forgotten gallery', garden: 'the overgrown grotto',
};

/**
 * The keep for an intact castle: a pure function of (world seed, castle id, name, ruler, region palette).
 * Throws nothing; every room (with its hidden doors open) is reachable from the gate.
 */
export function castleFloor(plan: InteriorPlan, opts: { secrets?: number } = {}): Floor {
  const r = rngOf(ihash(plan.seed ^ 0xca57e, hashId(plan.id), 11));
  const ri = (a: number, b: number) => a + r() % (b - a + 1);
  const pick = <V>(list: readonly V[]) => list[r() % list.length];
  const c = plan.castle!;
  const short = plan.name.replace(/^(The|Castle) /, '');
  const style = castleStyle(plan.seed, plan.id, plan.palette);
  const personality = personalityOf(plan.seed, plan.id);
  // Columns: west wing, the spine (odd, so the carpet runs down the middle), east wing.
  const a = ri(11, 15), b = ri(8, 11) * 2 + 1, cw = ri(11, 15);
  const hs = [ri(9, 11), ri(10, 13), ri(8, 10), ri(13, 16), ri(6, 7)];
  const W = a + b + cw + 4;
  const Y = [1];
  for (let k = 0; k < 4; k++) Y.push(Y[k] + hs[k] + 1);
  const H = Y[4] + hs[4] + 2;
  const cx = a + 2 + (b >> 1);
  const tiles = new Uint8Array(W * H);
  const idx = (x: number, y: number) => y * W + x;
  const get = (x: number, y: number) => x < 0 || y < 0 || x >= W || y >= H ? T.Wall : tiles[idx(x, y)];
  const set = (x: number, y: number, t: number) => { tiles[idx(x, y)] = t; };
  const rect = (q: R, t: number = T.Floor) => { for (let y = q.y; y < q.y + q.h; y++) for (let x = q.x; x < q.x + q.w; x++) set(x, y, t); };
  const keep = new Uint8Array(W * H);   // cells that must stay open (doors, paths, stops)
  const hold = (x: number, y: number) => { keep[idx(x, y)] = 1; };
  const rooms: CastleRoom[] = [];
  const addRoom = (kind: RoomKind, name: string, q: R, hidden = false) => { rooms.push({ kind, name, x: q.x, y: q.y, w: q.w, h: q.h, ...(hidden ? { hidden: true } : {}) }); return rooms.length - 1; };
  const door = (x: number, y: number) => { set(x, y, T.Floor); hold(x, y); };

  const cellW = (side: number, row: number): R => ({ x: side < 0 ? 1 : a + b + 3, y: Y[row], w: side < 0 ? a : cw, h: hs[row] });
  const spine = (row: number): R => ({ x: a + 2, y: Y[row], w: b, h: hs[row] });

  // Which wing goes where. The treasury is beside the throne; the kitchens beside the great hall.
  const spine2: 'gallery' | 'garden' = r() % 2 ? 'gallery' : 'garden';
  const tSide = r() % 2 ? 1 : -1, kSide = r() % 2 ? 1 : -1;
  const extras: Module[] = (['solar', 'tower', 'dungeon', spine2 === 'gallery' ? 'garden' : 'gallery'] as Module[]).sort(() => (r() % 3) - 1);
  const rest: Module[] = ['library', 'chapel', 'crypt', extras[0]];
  for (let k = rest.length - 1; k > 0; k--) { const j = r() % (k + 1); [rest[k], rest[j]] = [rest[j], rest[k]]; }
  const slots = new Map<string, Module>();
  slots.set(`0:${tSide}`, 'treasury');
  slots.set(`1:${kSide}`, 'kitchen');
  const free = [[0, -tSide], [1, -kSide], [2, -1], [2, 1]] as const;
  // A tower stands only at the top (row 0); otherwise anything goes.
  const order = rest.slice();
  const towerAt = order.indexOf('tower');
  if (towerAt >= 0 && towerAt !== 0) { [order[0], order[towerAt]] = [order[towerAt], order[0]]; }
  free.forEach(([row, side], k) => slots.set(`${row}:${side}`, order[k]));

  // Carve: the spine, the wings, the bailey, the gate row.
  const throneR = spine(0), hallR = spine(1), midR = spine(2);
  rect(throneR); rect(hallR); rect(midR);
  const bailey: R = { x: 1, y: Y[3], w: W - 2, h: hs[3] };
  rect(bailey);
  const gateR: R = { x: cx - 4, y: Y[4], w: 9, h: hs[4] };
  rect(gateR);
  const towerW: R = { x: 1, y: Y[4], w: 7, h: hs[4] }, towerE: R = { x: W - 8, y: Y[4], w: 7, h: hs[4] };
  rect(towerW); rect(towerE);
  // The spine's doors (and the carpet through them): gate to bailey to gallery to hall to throne.
  for (const y of [Y[1] - 1, Y[2] - 1, Y[3] - 1, Y[4] - 1]) door(cx, y);
  // Gate towers open onto the bailey.
  door(towerW.x + 3, Y[4] - 1); door(towerE.x + 3, Y[4] - 1);

  const theRoom = addRoom('throne', 'the throne room', throneR);
  const hallRoom = addRoom('hall', `the great hall of ${short}`, hallR);
  const midRoom = addRoom(spine2 === 'gallery' ? 'gallery' : 'garden', spine2 === 'gallery' ? 'the long gallery' : 'the cloister garden', midR);
  const baileyRoom = addRoom('courtyard', 'the outer bailey', bailey);
  const gateRoom = addRoom('gatehouse', 'the gatehouse', gateR);
  const twName = TOWERS.slice().sort(() => (r() % 3) - 1);
  const towerRooms = [addRoom('tower', `${twName[0]}`, towerW), addRoom('tower', `${twName[1]}`, towerE)];

  const npcs: Npc[] = [];
  const stops: (Stop & { room: number })[] = [];
  const chests: Cell[] = [];
  const npcAt = new Set<number>();
  const secretList: Keep['secrets'] = [];
  const towers: Keep['towers'] = [];
  let crypt: Keep['crypt'] = null;
  const coffins: Cell[] = [];
  const beds: Cell[] = [], dummies: Cell[] = [], sparring: Cell[] = [];
  let royal: Cell = { x: cx, y: 1 };

  // ---- connectivity-safe placement -------------------------------------------------------------
  // Reachable open cells from the gate; a solid tile or a person is placed only where this count
  // drops by exactly one (nothing walled off).
  const start: Cell = { x: cx, y: Y[4] + hs[4] - 1 };
  const gate: Cell = { x: cx, y: Y[4] + hs[4] };
  set(gate.x, gate.y, T.Up);
  hold(start.x, start.y); hold(gate.x, gate.y);
  const blocked = (i: number) => SOLID[tiles[i]] === 1 || npcAt.has(i);
  const q = new Int32Array(W * H), seen = new Uint8Array(W * H);
  const reach = () => {
    seen.fill(0);
    let n = 0, head = 0, tail = 0;
    q[tail++] = idx(start.x, start.y); seen[q[0]] = 1;
    while (head < tail) {
      const i = q[head++]; n++;
      const x = i % W, y = (i - x) / W;
      if (x > 0 && !seen[i - 1] && !blocked(i - 1)) { seen[i - 1] = 1; q[tail++] = i - 1; }
      if (x < W - 1 && !seen[i + 1] && !blocked(i + 1)) { seen[i + 1] = 1; q[tail++] = i + 1; }
      if (y > 0 && !seen[i - W] && !blocked(i - W)) { seen[i - W] = 1; q[tail++] = i - W; }
      if (y < H - 1 && !seen[i + W] && !blocked(i + W)) { seen[i + W] = 1; q[tail++] = i + W; }
    }
    return n;
  };
  let open = 0;
  const solid = (x: number, y: number, t: number) => {
    const i = idx(x, y);
    if (tiles[i] !== T.Floor || keep[i] || npcAt.has(i)) return false;
    tiles[i] = t;
    const n = reach();
    // A chest may be walk-over (SOLID[Chest] is 0 today): then nothing may change at all.
    if (n === (SOLID[t] ? open - 1 : open)) { open = n; return true; }
    tiles[i] = T.Floor;
    return false;
  };
  const person = (role: NpcRole, name: string, x: number, y: number, extra: Partial<Npc> = {}) => {
    const i = idx(x, y), t = tiles[i];
    if (keep[i] || npcAt.has(i) || (t !== T.Floor && t !== T.Carpet && t !== T.Road && t !== T.Throne)) return -1;
    npcAt.add(i);
    if (t !== T.Throne) {
      const n = reach();
      if (n !== open - 1) { npcAt.delete(i); return -1; }
      open = n;
    }
    npcs.push({ role, name, at: { x, y }, ...extra });
    guard(x, y);
    return npcs.length - 1;
  };
  /** Keep one open neighbour of a person or solid target, so nothing placed later walls them in. */
  const guard = (x: number, y: number) => {
    for (const [dx, dy] of [[0, 1], [-1, 0], [1, 0], [0, -1]]) {
      const nx = x + dx, ny = y + dy, j = idx(nx, ny);
      if (nx < 1 || ny < 1 || nx >= W - 1 || ny >= H - 1 || blocked(j) || !seen[j]) continue;
      keep[j] = 1;
      return;
    }
  };
  /** A person somewhere in a rect (seeded scan), optionally with a talk stop beside them. */
  const personIn = (q: R, role: NpcRole, name: string, room: number, extra: Partial<Npc> = {}, talk = true) => {
    const cells: Cell[] = [];
    for (let y = q.y + 1; y < q.y + q.h - 1; y++) for (let x = q.x + 1; x < q.x + q.w - 1; x++) cells.push({ x, y });
    for (let k = 0; k < 24 && cells.length; k++) {
      const p = cells.splice(r() % cells.length, 1)[0];
      const n = person(role, name, p.x, p.y, extra);
      if (n >= 0) { if (talk) stops.push({ at: p, kind: 'talk', npc: n, room }); return n; }
    }
    return -1;
  };
  const chestIn = (q: R, room: number, corners = true) => {
    const cells: Cell[] = corners
      ? [{ x: q.x, y: q.y }, { x: q.x + q.w - 1, y: q.y }, { x: q.x, y: q.y + q.h - 1 }, { x: q.x + q.w - 1, y: q.y + q.h - 1 }]
      : [];
    for (let y = q.y; y < q.y + q.h; y++) for (let x = q.x; x < q.x + q.w; x++) if (x === q.x || x === q.x + q.w - 1 || y === q.y || y === q.y + q.h - 1) cells.push({ x, y });
    for (const p of cells) {
      if (chests.length >= MAX_CHESTS) return -1;
      if (solid(p.x, p.y, T.Chest)) { guard(p.x, p.y); chests.push(p); stops.push({ at: p, kind: 'crate', room, chest: chests.length - 1 }); return chests.length - 1; }
    }
    return -1;
  };

  // ---- the wings (rows 0-2, west and east) ------------------------------------------------------
  const wingRooms: { mod: Module; q: R; room: number; side: number; row: number; secret: R | null }[] = [];
  // Hidden rooms: 1-3 wings get one, in their outer top corner behind a secret door.
  const secretWant = 1 + r() % 3;
  const canHide: Module[] = ['library', 'crypt', 'treasury', 'kitchen', 'chapel', 'solar', 'dungeon', 'gallery', 'garden'];
  const wingKeys = [...slots.entries()].sort(() => (r() % 3) - 1);
  const hiddenIn = new Set(wingKeys.filter(([, m]) => canHide.includes(m)).slice(0, secretWant).map(([k]) => k));
  for (const row of [0, 1, 2]) for (const side of [-1, 1]) {
    const mod = slots.get(`${row}:${side}`)!;
    const q = cellW(side, row);
    rect(q);
    // Into the spine room beside it.
    const wallX = side < 0 ? a + 1 : a + b + 2;
    const dy = q.y + 4 + r() % Math.max(1, q.h - 5);
    door(wallX, Math.min(q.y + q.h - 2, dy));
    hold(wallX - side, Math.min(q.y + q.h - 2, dy)); hold(wallX + side, Math.min(q.y + q.h - 2, dy));
    const name = wingName(mod, short, c.ruler, pick);
    const room = addRoom(mod, name, q);
    wingRooms.push({ mod, q, room, side, row, secret: null });
  }
  // Extra doors between wings above and below, and from the lowest wings down into the bailey (loops).
  for (const side of [-1, 1]) for (const row of [0, 1, 2]) {
    if (r() % 2) continue;
    const q = cellW(side, row);
    const inner = side < 0 ? q.x + q.w - 3 : q.x + 2;   // stay clear of the hidden corner (outer side)
    door(inner, q.y + q.h);
    hold(inner, q.y + q.h - 1); hold(inner, q.y + q.h + 1);
  }
  // Hidden rooms (carved inside their wing, walls round them, the secret door shut for now).
  for (const wr of wingRooms) {
    if (!hiddenIn.has(`${wr.row}:${wr.side}`)) continue;
    const q = wr.q, outer = wr.side < 0 ? q.x : q.x + q.w - 3;
    const hr: R = { x: outer, y: q.y, w: 3, h: 3 };
    const wallX = wr.side < 0 ? q.x + 3 : q.x + q.w - 4;
    for (let y = q.y; y <= q.y + 3; y++) set(wallX, y, T.Wall);
    for (let x = Math.min(outer, wallX); x <= Math.max(outer + 2, wallX); x++) set(x, q.y + 3, T.Wall);
    const doorCell = { x: wallX, y: q.y + 1 }, front = { x: wallX + (wr.side < 0 ? 1 : -1), y: q.y + 1 };
    hold(front.x, front.y);
    const room = addRoom('secret', HIDDEN_NAME[wr.mod] ?? 'a hidden room', hr, true);
    wr.secret = hr;
    secretList.push({ door: doorCell, front, room, chest: -1, name: HIDDEN_NAME[wr.mod] ?? 'a hidden room' });
  }
  // With every secret door open the keep must be one piece; the doors are shut again further down.
  for (const s of secretList) set(s.door.x, s.door.y, T.Floor), hold(s.door.x, s.door.y);
  // The bailey's outbuildings: the armory always, and barracks, stables or the mews.
  const out2 = pick(['barracks', 'stables', 'mews'] as const);
  const armSide = r() % 2 ? 1 : -1;
  const outs: { kind: 'armory' | 'barracks' | 'stables' | 'mews'; q: R; room: number; side: number }[] = [];
  for (const side of [-1, 1]) {
    const kind = side === armSide ? 'armory' : out2;
    const ow = ri(7, 9), bh = ri(5, 6);
    const q: R = { x: side < 0 ? 1 : W - 1 - ow, y: Y[3], w: ow, h: bh };
    const wx = side < 0 ? q.x + q.w : q.x - 1;
    for (let y = q.y; y <= q.y + bh; y++) set(wx, y, T.Wall);
    for (let x = q.x - 1; x <= q.x + q.w; x++) if (x > 0 && x < W - 1) set(x, q.y + bh, T.Wall);
    const dx = q.x + (q.w >> 1);
    door(dx, q.y + bh); hold(dx, q.y + bh + 1); hold(dx, q.y + bh - 1);
    const name = kind === 'armory' ? 'the armory' : kind === 'barracks' ? 'the barracks' : kind === 'stables' ? 'the stables' : 'the mews';
    outs.push({ kind, q, room: addRoom(kind === 'mews' ? 'stables' : kind, name, q), side });
  }
  // Wings in row 2 may open down into the bailey (a door in the wall row) unless an outbuilding is there.
  for (const side of [-1, 1]) {
    const q = cellW(side, 2), o = outs.find(x => x.side === side)!;
    const x = side < 0 ? Math.max(q.x + 1, o.q.x + o.q.w + 2) : Math.min(q.x + q.w - 2, o.q.x - 3);
    if (x >= q.x && x < q.x + q.w && r() % 3) { door(x, Y[3] - 1); hold(x, Y[3]); hold(x, Y[3] - 2); }
  }

  // ---- paths (kept open) -----------------------------------------------------------------------
  // The carpet: from the gatehouse up the middle to the throne.
  for (let y = Y[0] + 1; y < Y[4] + hs[4]; y++) if (get(cx, y) === T.Floor) { hold(cx, y); if (y < Y[3] - 1 || y > Y[3] + hs[3]) set(cx, y, T.Carpet); }
  // The bailey: a gravel walk gate to gallery, across the yard, and a little square round the fountain.
  const ym = Y[3] + hs[3] - 5;
  for (let y = Y[3]; y < Y[3] + hs[3]; y++) set(cx, y, T.Road);
  for (let x = 2; x < W - 2; x++) if (get(x, ym + 2) === T.Floor) set(x, ym + 2, T.Road);
  for (let y = ym - 1; y <= ym + 1; y++) for (let x = cx - 2; x <= cx + 2; x++) set(x, y, T.Road);
  for (let x = 1; x < W - 1; x++) if (get(x, ym + 2) === T.Road) hold(x, ym + 2);
  for (let y = ym - 1; y <= ym + 1; y++) for (let x = cx - 2; x <= cx + 2; x++) if (y !== ym || Math.abs(x - cx) === 2) hold(x, y);
  for (const y of [Y[3], Y[3] + hs[3] - 1]) hold(cx, y);
  for (const t of [towerW, towerE]) hold(t.x + 3, Y[4] - 2);

  open = reach();
  // The fountain (solid water) in the middle of the square.
  for (let x = cx - 1; x <= cx + 1; x++) { keep[idx(x, ym)] = 0; tiles[idx(x, ym)] = T.Hazard; }
  open = reach();

  // ---- furnish the spine ----------------------------------------------------------------------
  // Throne room: the throne and the ruler at the top, guards either side, rows of pillars.
  set(cx, throneR.y, T.Throne);
  open = reach();
  person('ruler', `${c.title} ${c.ruler}`, cx, throneR.y);
  stops.push({ at: { x: cx, y: throneR.y + 1 }, kind: 'ruler', room: theRoom });
  hold(cx, throneR.y + 1);
  const gName = GUARDS.slice().sort(() => (r() % 3) - 1);
  person('guard', gName[0], cx - 2, throneR.y); person('guard', gName[1], cx + 2, throneR.y);
  const pStep = 2 + r() % 2, pOff = 3 + r() % Math.max(1, (b >> 1) - 4);
  for (let y = throneR.y + 2; y < throneR.y + throneR.h - 1; y += pStep) { solid(cx - pOff, y, T.Pillar); solid(cx + pOff, y, T.Pillar); }
  // Great hall: long tables each side of the carpet (two or three rows), guests feasting.
  const tables = hallR.h >= 12 ? [hallR.y + 2, hallR.y + (hallR.h >> 1), hallR.y + hallR.h - 3] : [hallR.y + 2, hallR.y + hallR.h - 3];
  const tl = Math.min(6, (b >> 1) - 3);
  let guestN = 0;
  for (const ty of tables) {
    for (let x = cx - 2 - tl + 1; x <= cx - 2; x++) solid(x, ty, T.Counter);
    for (let x = cx + 2; x < cx + 2 + tl; x++) solid(x, ty, T.Counter);
    for (const [gx, gy] of [[cx - 3, ty - 1], [cx + 3, ty + 1], [cx - 2 - tl + 2, ty + 1], [cx + tl, ty - 1]]) {
      if (person('villager', GUESTS[(guestN * 3 + (r() % 4)) % GUESTS.length], gx, gy, { act: 'feast' }) >= 0) guestN++;
    }
  }
  const bq = { x: cx, y: hallR.y + (hallR.h >> 1) + (hallR.h >= 12 ? 1 : 0) };
  stops.push({ at: bq, kind: 'banquet', room: hallRoom });
  for (const [x, y] of [[hallR.x + 1, hallR.y + 1], [hallR.x + hallR.w - 2, hallR.y + 1], [hallR.x + 1, hallR.y + hallR.h - 2], [hallR.x + hallR.w - 2, hallR.y + hallR.h - 2]]) solid(x, y, T.Pillar);
  // Row 2's spine room: the long gallery (portraits, a steward) or the cloister garden (hedges, a gardener).
  if (spine2 === 'gallery') {
    for (let y = midR.y + 1; y < midR.y + midR.h - 1; y += 3) { solid(midR.x + 1, y, T.Pillar); solid(midR.x + midR.w - 2, y, T.Pillar); }
    personIn(midR, 'villager', `Steward ${pick(FOLK)}`, midRoom, { say: 'steward' });
  } else {
    for (let x = midR.x + 1; x < midR.x + midR.w - 1; x++) if (Math.abs(x - cx) > 1 && (x + midR.y) % 4 !== 0) { solid(x, midR.y + 1, T.Hedge); solid(x, midR.y + midR.h - 2, T.Hedge); }
    personIn(midR, 'villager', `Gardener ${pick(FOLK)}`, midRoom, { say: 'gardener' });
  }
  // The bailey: the sparring ring and its knights, dummies, a merchant's stall, trees by the walls.
  const ringSide = r() % 2 ? 1 : -1;
  const ry = ym + 4 <= Y[3] + hs[3] - 2 ? ym + 4 : ym;
  const rx = ringSide < 0 ? Math.max(4, cx - 10 - r() % 3) : Math.min(W - 6, cx + 9 + r() % 3);
  sparring.push({ x: rx, y: ry });
  // The ring's middle is the knights' (nobody strolls through a bout).
  solid(rx, ry, T.Hedge); solid(rx + 1, ry, T.Hedge);
  const k0 = person('guard', gName[2], rx - 1, ry, { act: 'spar' });
  const k1 = person('guard', gName[3], rx + 2, ry, { act: 'spar' });
  const spar = { x: rx, y: ry + 2 <= Y[3] + hs[3] - 1 ? ry + 2 : ry - 2 };
  if (k0 >= 0 && k1 >= 0) { stops.push({ at: spar, kind: 'spar', room: baileyRoom }); hold(spar.x, spar.y); }
  const dx0 = ringSide < 0 ? cx + 6 : cx - 8;
  for (const dx of [dx0, dx0 + 3]) if (solid(dx, ry, T.Hedge)) dummies.push({ x: dx, y: ry });
  const mx = ringSide < 0 ? Math.min(W - 4, cx + 6 + r() % 4) : Math.max(3, cx - 8 - r() % 4), my = ym - 2;
  if (get(mx - 1, my) === T.Floor && solid(mx, my, T.Counter)) {
    hold(mx - 1, my);
    const mi = person('merchant', pick(MERCHANTS), mx + 1, my);
    if (mi >= 0) stops.push({ at: { x: mx - 1, y: my }, kind: 'merchant', room: baileyRoom });
  }
  for (let k = 0; k < 18; k++) {
    const tx = 2 + r() % (W - 4), ty = k % 2 ? Y[3] + hs[3] - 1 : Y[3] + 6 + r() % 3;
    if (Math.abs(tx - cx) < 4) continue;
    solid(tx, ty, T.Tree);
  }
  // Gatehouse: two guards flanking the way in.
  person('guard', gName[4], cx - 2, start.y, { say: 'gate' });
  person('guard', gName[5], cx + 2, start.y, { say: 'gate' });
  for (const [x, y] of [[gateR.x, gateR.y], [gateR.x + gateR.w - 1, gateR.y]]) solid(x, y, T.Pillar);
  // Gate towers: the spiral stair to the top.
  [towerW, towerE].forEach((t, k) => {
    const at = { x: t.x + 3, y: t.y + (t.h >> 1) };
    hold(at.x, at.y);
    towers.push({ at, room: towerRooms[k], name: rooms[towerRooms[k]].name });
    stops.push({ at, kind: 'tower', room: towerRooms[k] });
    if (r() % 2) chestIn(t, towerRooms[k]);
  });

  // ---- furnish the wings ------------------------------------------------------------------------
  const free4 = (wr: typeof wingRooms[number]): R => {
    // The wing without its hidden corner (and the wall round it).
    if (!wr.secret) return wr.q;
    const q = wr.q;
    return wr.side < 0 ? { x: q.x + 4, y: q.y, w: q.w - 4, h: q.h } : { x: q.x, y: q.y, w: q.w - 4, h: q.h };
  };
  for (const wr of wingRooms) {
    const q = free4(wr), room = wr.room;
    const top = { x: q.x, y: q.y, w: q.w, h: 1 };
    switch (wr.mod) {
      case 'treasury': {
        royal = { x: q.x + (q.w >> 1), y: q.y };
        keep[idx(royal.x, royal.y)] = 0;
        solid(royal.x, royal.y, T.Hedge);   // the royal chest (solid; drawn by castle decor)
        hold(royal.x, royal.y + 1);
        stops.push({ at: { x: royal.x, y: royal.y + 1 }, kind: 'treasury', room });
        personIn(q, 'guard', `Treasurer ${pick(FOLK)}`, room, { say: 'scribe' }, false);
        break;
      }
      case 'kitchen': {
        for (let x = top.x + 1; x < top.x + top.w - 1; x++) solid(x, top.y, T.Counter);   // the hearth and range
        const mid = q.y + (q.h >> 1);
        for (let x = q.x + 2; x < q.x + q.w - 3; x++) solid(x, mid, T.Counter);          // the big table
        personIn(q, 'villager', pick(COOKS), room, { say: 'cook' });
        personIn(q, 'villager', `Scullion ${pick(FOLK)}`, room, { say: 'maid' }, false);
        if (r() % 2) chestIn(q, room);
        break;
      }
      case 'library': {
        for (let x = top.x; x < top.x + top.w; x++) solid(x, top.y, T.Counter);           // shelves along the top wall
        for (let y = q.y + 3; y < q.y + q.h - 2; y += 3) for (let x = q.x + 2; x < q.x + q.w - 2; x++) if ((x - q.x) % 4 !== 0) solid(x, y, T.Counter);
        const n = personIn(q, 'sage', pick(SAGES), room, {}, false);
        if (n >= 0) stops.push({ at: npcs[n].at, kind: 'sage', room });
        break;
      }
      case 'chapel': {
        const ax = q.x + (q.w >> 1);
        solid(ax, q.y, T.Altar);
        hold(ax, q.y + 1);
        for (let y = q.y + 3; y < q.y + q.h - 1; y += 2) { for (let x = q.x + 1; x < ax - 1; x++) solid(x, y, T.Counter); for (let x = ax + 2; x < q.x + q.w - 1; x++) solid(x, y, T.Counter); }
        person('priest', `the chaplain of ${pick(SAINTS)}`, ax - 1, q.y + 1);
        stops.push({ at: { x: ax, y: q.y + 1 }, kind: 'chapel', room });
        break;
      }
      case 'crypt': {
        const at = { x: q.x + (q.w >> 1), y: q.y + (q.h >> 1) };
        hold(at.x, at.y);
        const cs: Cell[] = [];
        for (let y = q.y + 1; y < q.y + q.h - 1; y += 3) for (let x = q.x + 1; x < q.x + q.w - 1; x += 3) {
          if (Math.abs(x - at.x) + Math.abs(y - at.y) < 2) continue;
          if (solid(x, y, T.Hedge)) cs.push({ x, y });
        }
        coffins.push(...cs);
        crypt = { room, at, coffins: cs.slice(0, 6) };
        stops.push({ at, kind: 'crypt', room });
        chestIn(q, room);
        break;
      }
      case 'solar': {
        const bx = q.x + 1, by = q.y + 1;
        if (solid(bx, by, T.Counter)) beds.push({ x: bx, y: by });
        personIn(q, 'villager', `Lady ${pick(FOLK)}`, room, { say: 'maid' });
        chestIn(q, room);
        break;
      }
      case 'tower': {
        const at = { x: wr.side < 0 ? q.x + 2 : q.x + q.w - 3, y: q.y + 2 };
        hold(at.x, at.y);
        const tname = twName[2];
        rooms[room].name = tname;
        towers.push({ at, room, name: tname });
        stops.push({ at, kind: 'tower', room });
        personIn(q, 'guard', `${pick(GUARDS)}`, room, { say: 'lookout' });
        if (r() % 2) chestIn(q, room);
        break;
      }
      case 'dungeon': {
        // Cells along the top: bars (pillars) with a prisoner inside one.
        for (let x = q.x; x < q.x + q.w; x++) if ((x - q.x) % 3 !== 1) solid(x, q.y + 2, T.Pillar);
        personIn({ x: q.x, y: q.y, w: q.w, h: 3 }, 'villager', `Prisoner ${pick(FOLK)}`, room, { say: 'prisoner' });
        personIn({ x: q.x, y: q.y + 3, w: q.w, h: q.h - 3 }, 'guard', `Jailer ${pick(FOLK)}`, room, { say: 'jailer' });
        if (r() % 2) chestIn(q, room);
        break;
      }
      case 'gallery': {
        for (let y = q.y + 1; y < q.y + q.h - 1; y += 3) solid(q.x + (q.w >> 1), y, T.Pillar);
        personIn(q, 'villager', `Steward ${pick(FOLK)}`, room, { say: 'steward' });
        if (r() % 2) chestIn(q, room);
        break;
      }
      case 'garden': {
        for (let k = 0; k < 6; k++) solid(q.x + 1 + r() % (q.w - 2), q.y + 1 + r() % (q.h - 2), T.Tree);
        personIn(q, 'villager', `Gardener ${pick(FOLK)}`, room, { say: 'gardener' });
        break;
      }
    }
    // The hidden room behind the wing: its chest.
    if (wr.secret) {
      const s = secretList.find(x => x.room === rooms.findIndex(rm => rm.hidden && rm.x === wr.secret!.x && rm.y === wr.secret!.y))!;
      const ci = chestIn(wr.secret, s.room, false);
      s.chest = ci;
      if (ci >= 0) stops.pop();   // the hidden chest is a stop of its own, after the secret door (castleTour)
    }
  }
  // Outbuildings.
  for (const o of outs) {
    const q = o.q;
    if (o.kind === 'armory') {
      for (let x = q.x; x < q.x + q.w; x += 2) solid(x, q.y, T.Counter);
      const n = personIn(q, 'smith', pick(SMITHS), o.room, {}, false);
      if (n >= 0) stops.push({ at: npcs[n].at, kind: 'smith', room: o.room });
    } else if (o.kind === 'barracks') {
      for (let x = q.x; x < q.x + q.w; x += 2) if (solid(x, q.y, T.Counter)) beds.push({ x, y: q.y });
      personIn(q, 'guard', `Captain ${pick(FOLK)}`, o.room, { say: 'captain' });
    } else {
      for (let x = q.x; x < q.x + q.w; x += 3) solid(x, q.y, T.Hedge);
      personIn(q, 'villager', `${o.kind === 'mews' ? 'Falconer' : 'Stablehand'} ${pick(FOLK)}`, o.room, { say: o.kind === 'mews' ? 'falconer' : 'stable' });
    }
  }
  // A knight or two strolling the bailey and the hall to chat with.
  personIn({ x: 2, y: ym - 1, w: W - 4, h: 4 }, 'guard', gName[6], baileyRoom, { say: 'knight' });

  // ---- spots (one per room), the canonical stop order, the secret doors shut ------------------
  const spots: Spot[] = [];
  rooms.forEach((rm, k) => {
    if (rm.hidden) return;
    const at = roomSpot(rm, k === theRoom ? { x: cx, y: throneR.y + 2 } : null);
    if (!at) return;
    hold(at.x, at.y);
    spots.push({ at, kind: SPOT_OF[rm.kind] ?? 'castle', name: rm.name, district: 0, room: k });
    stops.push({ at, kind: 'area', room: k });
  });
  function roomSpot(rm: CastleRoom, prefer: Cell | null): Cell | null {
    const ok = (x: number, y: number) => x >= rm.x && y >= rm.y && x < rm.x + rm.w && y < rm.y + rm.h && !SOLID[get(x, y)] && !npcAt.has(idx(x, y)) && get(x, y) !== T.Up;
    if (prefer && ok(prefer.x, prefer.y)) return prefer;
    const mx = rm.x + (rm.w >> 1), my = rm.y + (rm.h >> 1);
    for (let rad = 0; rad < 8; rad++) for (let dy = -rad; dy <= rad; dy++) for (let dx = -rad; dx <= rad; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== rad) continue;
      if (ok(mx + dx, my + dy)) return { x: mx + dx, y: my + dy };
    }
    return null;
  }
  for (const s of secretList) {
    stops.push({ at: s.front, kind: 'secret', room: rooms.findIndex((rm, k) => !rm.hidden && k !== s.room && s.front.x >= rm.x && s.front.x < rm.x + rm.w && s.front.y >= rm.y && s.front.y < rm.y + rm.h), secret: secretList.indexOf(s) });
    if (s.chest >= 0) stops.push({ at: chests[s.chest], kind: 'crate', room: s.room, chest: s.chest });
  }
  const found = opts.secrets ?? 0;
  secretList.forEach((s, k) => { if (!(found & (1 << k))) set(s.door.x, s.door.y, T.Wall); });
  stops.push({ at: start, kind: 'exit', room: gateRoom });

  const keepInfo: Keep = { style, personality, secrets: secretList, towers, crypt, relic: castleRelic(plan.seed, plan.id, plan.name) };
  return {
    w: W, h: H, tiles, start, up: gate, down: null, chests, miniBoss: null, boss: null, portal: null, npcs, stops,
    rooms, royal, sparring, dummies, beds, spots, keep: keepInfo, coffins,
  };
}

/** Hard cap on chests in one keep (each opens once, ever). */
export const MAX_CHESTS = 10;

const SPOT_OF: Partial<Record<RoomKind, SpotKind>> = {
  library: 'library', armory: 'armory', tower: 'rooftop', crypt: 'cellar', dungeon: 'cellar', garden: 'garden', chapel: 'church', stables: 'farm', courtyard: 'fountain', gatehouse: 'castle', throne: 'castle',
};

function wingName(mod: Module, short: string, ruler: string, pick: <V>(l: readonly V[]) => V): string {
  switch (mod) {
    case 'treasury': return 'the treasury';
    case 'kitchen': return pick(['the kitchens', 'the great kitchen', 'the castle kitchens']);
    case 'library': return pick(['the library', `the library of ${short}`, 'the old library']);
    case 'chapel': return pick(['the chapel', `the chapel of ${SAINTS[short.length % SAINTS.length]}`, 'the castle chapel']);
    case 'crypt': return `the crypt of ${DYNASTY[short.length % DYNASTY.length]}`;
    case 'solar': return `${ruler}'s solar`;
    case 'tower': return 'the tower';
    case 'dungeon': return pick(['the dungeons', 'the old cells', 'the oubliette']);
    case 'gallery': return pick(['the long gallery', 'the portrait gallery', 'the hall of banners']);
    case 'garden': return pick(['the queen’s garden', 'the herb garden', 'the walled garden']);
  }
}

// ---- the tour -----------------------------------------------------------------------------------

/** How long a castle visit may run (s): longer while rooms are left to explore. */
export function castleVisitMax(todo: number) { return Math.max(90, Math.min(200, 80 + 10 * todo)); }

/** What the party has done here (TownRec fields, all optional). */
export interface KeepProgress {
  /** Spot indices explored (bitmask, same as town spots). */
  x?: number;
  /** Secret doors found (bitmask over keep.secrets). */
  cx?: number;
  /** Chests opened (bitmask over floor.chests). */
  c?: number;
  /** Tower tops climbed (bitmask over keep.towers); the crypt fought at least once. */
  cv?: number; crypt?: boolean;
}

/**
 * This visit's route: the audience with the ruler and the treasury first (the quest's contact is the
 * ruler, so a quest visit reports in at once), then every room not yet explored, nearest first, with
 * its people, chests, encounters and secret doors; then out by the gate. A keep explored end to end
 * gets a short stroll through three rooms (seeded by `h`, e.g. the day). Returns stops (a copy).
 */
export function castleTour(f: Floor, p: KeepProgress, h: number): { stops: Stop[]; todo: number } {
  const all = f.stops as (Stop & { room?: number })[];
  const rooms = f.rooms ?? [];
  const spotOf = new Map<number, number>();
  (f.spots ?? []).forEach((s, i) => { if (s.room !== undefined) spotOf.set(s.room, i); });
  const explored = (room: number) => { const i = spotOf.get(room); return i === undefined || !!((p.x ?? 0) & (1 << i)); };
  const opened = (ci: number | undefined) => ci !== undefined && !!((p.c ?? 0) & (1 << ci));
  const found = (si: number | undefined) => si !== undefined && !!((p.cx ?? 0) & (1 << si));
  const live = (s: Stop & { room?: number }) => !(s.kind === 'crate' && opened(s.chest)) && !(s.kind === 'secret' && found(s.secret));
  // Once-ever sights keep their room on the list until seen: the crypt's fight, each tower's view.
  const towerIx = (s: Stop) => f.keep?.towers.findIndex(t => t.at.x === s.at.x && t.at.y === s.at.y) ?? -1;
  const unseen = (s: Stop) => (s.kind === 'crypt' && !p.crypt) || (s.kind === 'tower' && towerIx(s) >= 0 && !((p.cv ?? 0) & (1 << towerIx(s))));
  const byRoom = new Map<number, (Stop & { room?: number })[]>();
  for (const s of all) {
    if (s.kind === 'exit' || s.room === undefined) continue;
    const list = byRoom.get(s.room) ?? [];
    list.push(s);
    byRoom.set(s.room, list);
  }
  // A hidden room's chest follows its secret door (in the host room's list).
  const hiddenChest = new Map<number, Stop>();
  for (const s of all) if (s.kind === 'crate' && s.room !== undefined && rooms[s.room]?.hidden) hiddenChest.set(s.room, s);
  /** The hidden chest behind a secret stop, if any. */
  const behind = (s: Stop) => { const sec = s.secret !== undefined ? f.keep?.secrets[s.secret] : undefined; return sec ? hiddenChest.get(sec.room) : undefined; };
  const roomStops = (room: number, fresh: boolean) => {
    const out: Stop[] = [];
    const list = byRoom.get(room) ?? [];
    const area = list.find(s => s.kind === 'area');
    if (area) out.push(area);
    for (const s of list) {
      if (s.kind === 'area') continue;
      if (s.kind === 'secret') {
        if (!fresh) continue;
        if (!found(s.secret)) out.push(s);
        const hc = behind(s);
        if (hc && live(hc)) out.push(hc);
        continue;
      }
      if (!live(s) || (!fresh && s.kind === 'crate')) continue;
      out.push(s);
    }
    return out;
  };
  const throne = rooms.findIndex(r => r.kind === 'throne'), treasury = rooms.findIndex(r => r.kind === 'treasury');
  const out: Stop[] = [];
  const court = [throne, treasury].filter(k => k >= 0);
  for (const k of court) {
    const st = (byRoom.get(k) ?? []).filter(s => s.kind === 'ruler' || s.kind === 'treasury');
    out.push(...st);
  }
  // Rooms with something left: not yet explored, a secret door not found, a chest not opened.
  const pending = (room: number) => !rooms[room].hidden && (!explored(room) || (byRoom.get(room) ?? []).some(s =>
    unseen(s) || (s.kind === 'crate' && live(s)) || (s.kind === 'secret' && (!found(s.secret) || !!behind(s) && live(behind(s)!)))));
  let todo = rooms.map((_, k) => k).filter(k => pending(k));
  const nTodo = todo.length;
  let fresh = true;
  if (!todo.length) {
    // Everything found: a stroll through three rooms (talk, the banquet, a tower, the crypt), for fun.
    fresh = false;
    const pool = rooms.map((_, k) => k).filter(k => !rooms[k].hidden && k !== throne && k !== treasury && (byRoom.get(k) ?? []).some(s => s.kind !== 'area'));
    const want = new Set<number>();
    for (let j = 0; j < 6 && want.size < 3 && pool.length; j++) want.add(pool[ihash(h, j, 0x5701) % pool.length]);
    todo = [...want];
  }
  // Nearest first from the throne room (walking distance).
  let from: Cell = out[out.length - 1]?.at ?? f.start;
  const ordered: number[] = [];
  const left = todo.filter(k => !court.includes(k) || !explored(k) || pending(k));
  while (left.length) {
    const d = distances(f, from, (x, y) => !SOLID[f.tiles[y * f.w + x]] || f.tiles[y * f.w + x] === T.Wall && isSecretDoor(f, x, y));
    let bi = 0, bd = Infinity;
    left.forEach((k, j) => {
      const at = (f.spots ?? []).find(s => s.room === k)?.at ?? (byRoom.get(k) ?? [])[0]?.at;
      const v = at ? d[at.y * f.w + at.x] : -1;
      const dd = v < 0 ? 1e6 : v;
      if (dd < bd) { bd = dd; bi = j; }
    });
    const k = left.splice(bi, 1)[0];
    ordered.push(k);
    from = (f.spots ?? []).find(s => s.room === k)?.at ?? from;
  }
  for (const k of ordered) {
    const st = roomStops(k, fresh).filter(s => !out.includes(s));
    out.push(...st);
  }
  out.push(all.find(s => s.kind === 'exit') ?? { at: f.start, kind: 'exit' });
  return { stops: out.map(s => ({ ...s, at: { ...s.at } })), todo: nTodo };
}
function isSecretDoor(f: Floor, x: number, y: number) { return !!f.keep?.secrets.some(s => s.door.x === x && s.door.y === y); }

/** Open a secret door on a floor (the party found it). */
export function openSecret(f: Floor, k: number) {
  const s = f.keep?.secrets[k];
  if (s) f.tiles[s.door.y * f.w + s.door.x] = T.Floor;
}

// ---- talk ----------------------------------------------------------------------------------------

const RULER: Record<Personality, string[]> = {
  stern: ['Speak plainly. My time is the kingdom’s time.', 'The roads are no safer for wishing. Be useful out there.', 'We keep the law here. See that you do too.', 'Rise. Kneeling wastes daylight.'],
  jovial: ['Ha! Adventurers! Someone fetch more pie!', 'Welcome, welcome! Mind the dog, he eats boots.', 'You look hungry. Everyone looks hungry. Feast!', 'Tell me a story from the road, a true one, with monsters!'],
  scholarly: ['Did you know this hall is older than the road outside?', 'Bring me any old map you find. Any at all.', 'Our library has a book on every monster. Mostly.', 'History is just the news, gone cold. Make some!'],
  warlike: ['Show me those blades! Sharp? Good.', 'My knights spar at dawn. Join them, if you dare.', 'A good fight before breakfast settles the stomach.', 'Bring me a trophy from the wilds next time.'],
  anxious: ['Did anyone follow you? No? Good. Good.', 'Check the crypt on your way, would you? It… creaks.', 'The walls are thick. Are they thick enough?', 'Stay a while. Safer with you about.'],
  dreamy: ['I dreamt of four travellers. And here you are.', 'Have you seen the view from the towers at dusk?', 'The stars said you’d come. They are rarely wrong.', 'Wander where you like. The castle likes visitors.'],
};
export function rulerLine(p: Personality, h: number) { const l = RULER[p] ?? RULER.stern; return l[(h >>> 0) % l.length]; }

const LINES: Record<Say, string[]> = {
  gate: ['Welcome to {c}. Wipe your boots.', 'State your business. Oh, it’s you lot. Go on in.', 'The gate shuts at dusk. Mostly.', 'Mind the portcullis. It bites.'],
  cook: ['Taste this! No? More salt, then.', 'Out of my kitchen! …After you try the stew.', 'Feeding a castle is a war, every single day.', 'Pie for heroes. It’s the rule.'],
  captain: ['Drills at dawn, drills at dusk. That’s the life.', 'My guards could use a lesson from you four.', 'Keep your swords sharp and your boots dry.', 'We sleep in shifts. Someone’s always watching.'],
  stable: ['Easy, girl. Easy. They’re friends.', 'This one bites. That one kicks. That one sings.', 'The {r} rides out at first light, most days.', 'Fresh hay, clean water, happy horses.'],
  jailer: ['Nobody escapes on my watch. Well. Hardly anybody.', 'Quiet down there! Oh, visitors.', 'The keys? Safe. Somewhere. Very safe.', 'Most of them are only here for stealing pies.'],
  prisoner: ['I only borrowed the goose! Borrowed!', 'Psst. The old stones in this keep hide doors. Look close.', 'Tell the cook I’m sorry about the pies.', 'Got any lockpicks? No? Worth asking.'],
  steward: ['Those portraits? Every ruler of {c}, back to the first stone.', 'The {r} likes things tidy. So do I.', 'Do not touch the tapestries. They are older than me.', 'If you’re lost, follow the carpet. It always leads to the throne.'],
  gardener: ['Roses are easy. Courtiers are hard.', 'The fountain’s fed by a spring under the keep.', 'Mind the beds! I just planted those.', 'Even castles need something growing.'],
  lookout: ['From up here I can see three valleys and a cloud shaped like a duck.', 'Nothing on the road. Nothing ever on the road.', 'Climb up to the top. Best view in {c}.', 'I count the crows. Forty-one today.'],
  maid: ['The {r} is in a good mood today. Mostly.', 'Every candle in this castle, I light myself.', 'Don’t mind me, just dusting. Forever.', 'They say a draught in the old wing means a hidden door.'],
  knight: ['A fine day for a spar, don’t you think?', 'The {r} speaks well of you.', 'I’ve guarded these walls twenty years. Never a dull one.', 'The crypt? I don’t go in the crypt.'],
  scribe: ['Every coin counted, every coin accounted.', 'The royal chest opens for friends of the crown.', 'Shh. I’m counting. One, two… now I’ve lost it.', 'Gold is heavy. Ledgers are heavier.'],
  falconer: ['This is Talon. She hunts better than any knight.', 'Hold out your arm. Slowly. Good.', 'The birds see the whole land from up there.', 'A falcon’s trust is earned, not given.'],
};
/** What a castle person says (seeded; {c} the castle, {r} the ruler's title). */
export function castleLine(say: Say, castle: string, rulerTitle: string, h: number) {
  const l = LINES[say] ?? LINES.knight;
  return l[(h >>> 0) % l.length].replace('{c}', castle).replace('{r}', rulerTitle);
}

/** The tower top: what the party sees (no rumour left to reveal, or with one). */
export function towerLine(tower: string, h: number) {
  const T0 = tower[0].toUpperCase() + tower.slice(1);
  return [`From the top of ${tower} the land rolls away for leagues.`, `Wind, crows and a sky that goes on forever. ${T0} was worth the climb.`, 'Up here the whole kingdom looks like a map.'][(h >>> 0) % 3];
}

// ---- the crypt ---------------------------------------------------------------------------------

/** The dead stir: how many rise (2-3), how long the fight lasts and when each falls (seconds in). */
export function cryptFight(seed: number, id: string, day: number, level: number): { foes: number; falls: number[]; dur: number } {
  const h = ihash(seed ^ 0xc4f7, hashId(id), day);
  const foes = 2 + (h % 2);
  const falls: number[] = [];
  let t = 1.4;
  for (let k = 0; k < foes; k++) { t += 1.2 + ((h >>> (k * 4)) % 8) / 10 + Math.min(0.6, Math.max(0, level) / 100); falls.push(t); }
  return { foes, falls, dur: t + 1.2 };
}
/** Crypt reward (fraction of a chest's gold, minutes of XP): once a day per castle, out of the daily town budget. */
export const CRYPT_GOLD = 0.5, CRYPT_XP_MIN = 2;
