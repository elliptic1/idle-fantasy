// Towns (design §2.11, rev 3): seeded, procedural towns in three sizes, each with its own districts and its
// own selection of shops, halls and oddities (town-kinds.ts), so two towns differ in WHAT they have.
//   hamlet  26 x 24: a lane, a green with the well, a chapel and its churchyard, a few shops, farms
//   town    44 x 44: market square, temple hill with a graveyard, craftsmen's row, an inn quarter, lanes,
//           often a stone wall with farms and a mill outside it, sometimes a river or a park
//   city    64 x 68: all of that plus a river with bridges, a poor quarter of alleys, a rich terrace with a
//           park up the great stairs, and the castle approach; ports add a quay, piers and a lighthouse.
// Buildings have real interiors (town-rooms.ts): counters, shelves, back rooms, cellars and ladders, keepers and
// customers, under roofs the renderer lifts when the leader walks in. Things to do and to find are
// Floor.features; `stops` is the canonical list (one stop per venue, feature, person worth a word, the board;
// `hidden` and `exit` last): town-life's tour picks each visit's stops from it.
// A pure function of (plan, day, unlocked): saves keep only progress. Seeded randoms only.
import { ihash } from './noise';
import {
  hashId, SOLID, T, VILLAGERS,
  type Building, type BuildingKind, type Cell, type District, type DistrictKind, type Feature, type Floor, type InteriorPlan, type Npc, type NpcRole, type Spot, type SpotKind, type Stop, type TownTier,
} from './interior';
import { DISTRICT_NAMES, DRAWS, ESSENTIAL, FIRST_NAMES, GRAVE_NAMES, KINDS, POOL, PORT_KINDS, SECOND, STALL_WARES, STATUES } from './town-kinds';
import { furnish } from './town-rooms';

/** Town size from the plan: ports are never hamlets. */
export function townTier(plan: Pick<InteriorPlan, 'seed' | 'id' | 'theme' | 'tier'>): TownTier {
  if (plan.tier) return plan.tier;
  const h = ihash(plan.seed ^ 0x7177, hashId(plan.id), 5) % 100;
  if (plan.theme === 'port') return h < 55 ? 'town' : 'city';
  return h < 30 ? 'hamlet' : h < 75 ? 'town' : 'city';
}
/** Size in tiles (walls included). At the close town camera a phone shows about 10 x 12 tiles. */
export const TOWN_SIZE: Record<TownTier, [number, number]> = { hamlet: [30, 26], town: [44, 46], city: [64, 68] };
/** Chests a town may hold (cellars, attics, odd corners): once-ever finds, so their number stays small. */
export const TOWN_CHESTS: Record<TownTier, number> = { hamlet: 3, town: 6, city: 10 };

const N4 = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
const RING = [[0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]] as const;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** The town being built: the grid, the seeded dice, and the lists the generator fills. */
export class Gen {
  readonly tiles: Uint8Array;
  readonly buildings: Building[] = [];
  readonly npcs: Npc[] = [];
  readonly chests: Cell[] = [];
  readonly spots: Spot[] = [];
  readonly stops: Stop[] = [];
  readonly features: Feature[] = [];
  readonly districts: District[] = [];
  readonly anchors: { kind: DistrictKind; x: number; y: number }[] = [];
  /** Cells that must stay open (the gate, doors, where the party stands at a stop, chests): 1 = held. */
  readonly keep: Uint8Array;
  /** Cells somebody stands on. */
  readonly occ: Uint8Array;
  /** interior.ts SOLID, held here (the generator asks it constantly). */
  private readonly solid = SOLID;
  readonly base: number;
  readonly big: boolean; readonly small: boolean; readonly port: boolean;
  private rk = 0;
  constructor(readonly plan: InteriorPlan, readonly tier: TownTier, readonly W: number, readonly H: number, readonly unlocked: boolean) {
    this.tiles = new Uint8Array(W * H).fill(T.Floor);
    this.occ = new Uint8Array(W * H);
    this.keep = new Uint8Array(W * H);
    this.base = ihash(plan.seed ^ 0x70e1, hashId(plan.id), 7);
    this.big = tier === 'city'; this.small = tier === 'hamlet'; this.port = plan.theme === 'port';
  }
  rnd = () => ihash(this.base, this.rk++, 13);
  ri = (a: number, b: number) => (b <= a ? a : a + this.rnd() % (b - a + 1));
  pick = <V>(a: readonly V[]): V => a[this.rnd() % a.length];
  chance = (pct: number) => this.rnd() % 100 < pct;
  inb = (x: number, y: number) => x > 0 && y > 0 && x < this.W - 1 && y < this.H - 1;
  get = (x: number, y: number) => (x < 0 || y < 0 || x >= this.W || y >= this.H ? T.Wall : this.tiles[y * this.W + x]);
  set = (x: number, y: number, t: number) => { if (this.inb(x, y)) this.tiles[y * this.W + x] = t; };
  idx = (x: number, y: number) => y * this.W + x;
  hold = (c: Cell) => { if (c.x >= 0 && c.y >= 0 && c.x < this.W && c.y < this.H) this.keep[c.y * this.W + c.x] = 1; };
  held = (x: number, y: number) => x >= 0 && y >= 0 && x < this.W && y < this.H && this.keep[y * this.W + x] === 1;
  /** Nobody can stand here: a solid tile or a person. */
  blocked = (x: number, y: number) => x < 0 || y < 0 || x >= this.W || y >= this.H || !!this.solid[this.tiles[y * this.W + x]] || !!this.occ[y * this.W + x];
  /**
   * Blocking this cell cuts nothing off: its open neighbours stay joined round it. (The open cells among the
   * eight around it, walked as a ring, form one run that holds every open 4-neighbour.)
   */
  safe = (x: number, y: number) => {
    let runs = 0;
    const open = RING.map(([dx, dy]) => !this.blocked(x + dx, y + dy));
    if (!open[0] && !open[2] && !open[4] && !open[6]) return true;
    for (let k = 0; k < 8; k++) {
      if (!open[k] || open[(k + 7) % 8]) continue;
      // A run starts here: does it hold a 4-neighbour?
      let j = k, has = false;
      while (open[j % 8] && j < k + 8) { if (j % 2 === 0) has = true; j++; }
      if (has) runs++;
    }
    if (runs === 0) return open.every(Boolean) || !open.some((o, k) => o && k % 2 === 0);
    return runs <= 1;
  };
  /** Put a solid thing on open ground or floor, if it walls nothing off and nobody needs the cell. */
  put = (x: number, y: number, t: number, over: (t: number) => boolean = v => v === T.Floor || v === T.Plank || v === T.Flower || v === T.Cobble || v === T.Path || v === T.Road) => {
    if (!this.inb(x, y) || this.held(x, y) || this.occ[y * this.W + x] || !over(this.get(x, y))) return false;
    if (SOLID[t] && !this.safe(x, y)) return false;
    this.tiles[y * this.W + x] = t;
    return true;
  };
  /** Stand somebody on an open cell (never where it would block the way). Returns their index, or -1. */
  npc = (role: NpcRole, name: string, at: Cell, force = false): number => {
    const i = this.idx(at.x, at.y);
    if (!this.inb(at.x, at.y) || this.occ[i] || SOLID[this.tiles[i]]) return -1;
    if (!force && (this.held(at.x, at.y) || !this.safe(at.x, at.y))) return -1;
    this.occ[i] = 1;
    return this.npcs.push({ role, name, at: { ...at } }) - 1;
  };
  districtAt = (c: Cell) => {
    let bi = 0, bd = Infinity;
    this.anchors.forEach((a, i) => { const d = Math.abs(a.x - c.x) + Math.abs(a.y - c.y); if (d < bd) { bd = d; bi = i; } });
    return bi;
  };
  spot = (at: Cell, kind: SpotKind, name: string, chest?: number) => {
    this.hold(at);
    this.spots.push({ at: { ...at }, kind, name, district: this.districtAt(at), ...(chest !== undefined ? { chest } : {}) });
  };
  /** A chest (the cell stays open floor: the chest is drawn on it), while the town has room for more. */
  chest = (at: Cell): number | undefined => {
    if (this.chests.length >= TOWN_CHESTS[this.tier]) return undefined;
    this.hold(at);
    return this.chests.push({ ...at }) - 1;
  };
  /** The open cell to use a thing from: below it, beside it, above it; the thing's own cell if it is open. */
  standBy = (at: Cell): Cell | null => {
    if (!this.blocked(at.x, at.y)) return at;
    for (const [dx, dy] of [[0, 1], [-1, 0], [1, 0], [0, -1]]) if (this.inb(at.x + dx, at.y + dy) && !this.blocked(at.x + dx, at.y + dy)) return { x: at.x + dx, y: at.y + dy };
    return null;
  };
  /** Something to do or look at, with its stop. Returns the feature's index, or -1 when nobody could reach it. */
  feature = (kind: string, at: Cell, o: { stand?: Cell; name?: string; building?: number; npc?: number } = {}): number => {
    const stand = o.stand ?? this.standBy(at);
    if (!stand) return -1;
    this.hold(stand);
    const fi = this.features.push({ kind, at: { ...at }, stand: { ...stand }, ...(o.name ? { name: o.name } : {}), ...(o.building !== undefined ? { building: o.building } : {}), ...(o.npc !== undefined && o.npc >= 0 ? { npc: o.npc } : {}) }) - 1;
    this.stops.push({ at: { ...stand }, kind: 'feature', feature: fi });
    return fi;
  };
  name = () => this.pick(FIRST_NAMES);
}


export function townFloor(plan: InteriorPlan, day: number, unlocked = false): Floor {
  const tier = townTier(plan);
  const [W, H] = TOWN_SIZE[tier];
  const g = new Gen(plan, tier, W, H, unlocked);
  const { tiles, keep, big, small, port, rnd, ri, pick, chance, get, set, inb } = g;
  // The tile ids and the solid table as locals: these are read a great many times.
  const FLOOR = T.Floor, ROAD = T.Road, COBBLE = T.Cobble, PATH = T.Path, HAZARD = T.Hazard, BRIDGE = T.Bridge, STAIRS = T.Stairs, FLOWER = T.Flower, TREE = T.Tree;
  const solid = SOLID, occ = g.occ;
  const isRoad = (t: number) => t === ROAD || t === COBBLE || t === PATH;
  const crossing = (t: number) => t === ROAD || t === COBBLE || t === PATH || t === BRIDGE || t === STAIRS;
  for (let x = 0; x < W; x++) { tiles[x] = T.Wall; tiles[(H - 1) * W + x] = T.Wall; }
  for (let y = 0; y < H; y++) { tiles[y * W] = T.Wall; tiles[y * W + W - 1] = T.Wall; }

  // ---- the harbour (ports): open water down the east side ----------------------------------------
  const dockX = port ? W - 1 - (big ? 9 : 7) : W - 1;          // first water column
  if (port) for (let y = 1; y < H - 1; y++) for (let x = dockX; x < W - 1; x++) tiles[y * W + x] = HAZARD;
  const right = port ? dockX - 1 : W - 2;                      // last land column
  const cx = (1 + right) >> 1;
  const side = rnd() % 2 ? 1 : -1;                             // which way the town leans: temple and poor quarter swap sides
  const gx = clamp(cx + ri(-1, 1) * (small ? 2 : big ? 7 : 5) + ri(-1, 1), 6, right - 6);
  tiles[(H - 1) * W + gx] = T.Up;
  const start = { x: gx, y: H - 2 };
  g.hold(start);

  // ---- the bands of the town, bottom to top ------------------------------------------------------
  // Every band of houses has a street along its foot (doors face south): the wall street inside the wall, the
  // lower street, the lane on the river's bank, the market's street, the upper street, the terrace walk.
  const walled = big || (!small && ihash(g.base, 3, 71) % 4 !== 0);
  const gap = big || ihash(g.base, 4, 71) % 2 === 0;           // a way under the wall, for those who know it
  const wallY = small ? 0 : H - (big ? 10 : 8);                // the wall's row (an unwalled town keeps the bands)
  const ty = big ? 14 : 0;                                     // the terrace wall (cities)
  const castle = big ? { x: cx - 5, y: 1, w: 11, h: 3 } : null;
  const top = big ? 4 : small ? 4 : 3;                         // where the main street ends
  const mw = small ? 1 : 2;
  const wantRiver = big || (!small && ihash(g.base, 99, 1) % 10 < 4);
  const L3 = small ? 0 : wallY - 1;
  const LM = small ? 12 : big ? 33 : 19;                       // the market's street
  const L0 = big ? 23 : small ? 0 : 10;
  const ry0 = big ? 41 : 27;                                   // the river's first row
  const L2 = small ? 0 : big ? wallY - 7 : wantRiver ? 0 : 28;
  const [pw, ph] = small ? [5, 4] : big ? [13, 9] : [9, 7];
  /** The town wall and the terrace: houses may back onto them. */
  const wallMask = new Uint8Array(W * H);

  // ---- main street: winds up from the gate to the square, then on to the top ---------------------
  const mx = new Int16Array(H).fill(gx);
  const px0 = clamp(gx + ri(-1, 1) * ri(2, small ? 3 : 6), 4 + (pw >> 1), right - 4 - (pw >> 1));   // the square's centre column
  const topX = big ? cx : clamp(px0 + ri(-1, 1) * ri(2, 5), 5, right - 6);
  {
    let x = gx, prev = gx, run = 2;
    for (let y = H - 2; y >= top; y--) {
      const target = y > LM ? px0 : topX, goalY = y > LM ? LM + (ph >> 1) + 1 : big ? ty + 2 : top;
      const calm = (walled && Math.abs(y - wallY) <= 2) || (big && y <= ty + 2) || y >= H - 4 || Math.abs(y - LM) <= (ph >> 1) + 1;
      if (calm) { if (big && y <= ty + 2) x = cx; }
      else if (Math.abs(target - x) >= Math.max(1, y - goalY - 1)) x += Math.sign(target - x);
      else if (--run <= 0) { x = clamp(x + (rnd() % 3 === 0 ? ri(-1, 1) : Math.sign(target - x)), 4, right - mw - 3); run = ri(2, 5); }
      mx[y] = x;
      for (let c = Math.min(x, prev); c <= Math.max(x, prev) + mw - 1; c++) set(c, y, ROAD);
      prev = x;
    }
  }
  const mainAt = (y: number) => mx[clamp(y, top, H - 2)];

  // ---- cross streets and side streets ------------------------------------------------------------
  /** A street along a row, wandering a row up or down now and then. */
  const hroad = (y0: number, xa: number, xb: number, amp: number, wide = 1) => {
    let y = y0, prev = y0, run = ri(3, 6);
    for (let x = Math.min(xa, xb); x <= Math.max(xa, xb); x++) {
      if (amp && --run <= 0 && Math.abs(x - mainAt(y)) > 3) { y = clamp(y + ri(-1, 1), y0 - amp, y0 + amp); run = ri(4, 8); }
      for (let r = Math.min(y, prev); r <= Math.max(y, prev) + wide - 1; r++) if (get(x, r) === FLOOR) set(x, r, ROAD);
      prev = y;
    }
  };
  /** A street down a column, between two rows. */
  const vroad = (x0: number, ya: number, yb: number, amp: number) => {
    let x = x0, prev = x0, run = ri(3, 5);
    for (let y = Math.min(ya, yb); y <= Math.max(ya, yb); y++) {
      if (amp && --run <= 0 && y < Math.max(ya, yb) - 1) { x = clamp(x + ri(-1, 1), Math.max(2, x0 - amp), Math.min(right - 1, x0 + amp)); run = ri(3, 6); }
      for (let c = Math.min(x, prev); c <= Math.max(x, prev); c++) if (get(c, y) === FLOOR) set(c, y, ROAD);
      prev = x;
    }
  };
  const eastEnd = port ? dockX - 1 : right;
  if (small) {
    // One lane across the green, and a back lane on one side.
    hroad(LM, 3, right - 2, 1);
    if (chance(70)) { const m = mainAt(6); if (side > 0) hroad(6, m, right - 3, 1); else hroad(6, 3, m, 1); }
  } else {
    const part = (lv: number, full: boolean) => {
      const m = mainAt(lv);
      if (full) hroad(lv, 2, eastEnd, 1); else if ((rnd() & 1) === 0) hroad(lv, 2, m + mw - 1, 1); else hroad(lv, m, eastEnd, 1);
    };
    part(L0, big || chance(65));
    hroad(LM, 2, eastEnd, big ? 0 : 1, big ? 2 : 1);
    if (L2) part(L2, big || chance(75));
    hroad(L3, 2, eastEnd, 0);
    if (wantRiver) hroad(ry0 - 1, 2, eastEnd, 0);
    // Side streets: down each half of the town between the cross streets, so the blocks stay small.
    const rows = [...(big ? [ty + 1] : []), L0, LM, ...(wantRiver ? [ry0 - 1] : []), ...(L2 ? [L2] : []), L3];
    for (let r = 0; r + 1 < rows.length; r++) {
      const a = rows[r], b = rows[r + 1];
      if (b - a < 6) continue;
      for (const sd of [-1, 1]) {
        const m = mainAt((a + b) >> 1), lo = sd < 0 ? 5 : m + mw + 6, hi = sd < 0 ? m - 7 : right - 5;
        if (hi - lo < 2) continue;
        const n = big && hi - lo > 18 ? 2 : 1;
        for (let k = 0; k < n; k++) {
          if (!chance(big ? 85 : 70)) continue;
          const x = n === 2 ? (k ? ri(lo + (hi - lo >> 1) + 3, hi) : ri(lo, lo + (hi - lo >> 1) - 3)) : ri(lo, hi);
          vroad(x, a, b, 1);
        }
      }
    }
  }

  // ---- river with bridges (cities, some towns) ---------------------------------------------------
  let river: { y: number; bridges: Cell[] } | null = null;
  if (wantRiver) {
    let y = ry0, run = ri(3, 6);
    const cols: number[] = [];
    for (let x = 1; x <= right; x++) {
      if (--run <= 0 && Math.abs(x - mainAt(y)) > 3) { y = ry0 + (y === ry0 ? 1 : 0) * (rnd() & 1); run = ri(4, 8); }
      const deep = big && ihash(g.base, x >> 2, 77) % 3 === 0 ? 3 : 2;
      // A street that crosses carries its bridge over the whole stream.
      let bridge = false;
      for (let r = ry0; r < y + deep; r++) { const t = get(x, r); if (isRoad(t) || t === BRIDGE) bridge = true; }
      for (let r = ry0; r < y + deep; r++) if (r >= y || bridge) set(x, r, bridge ? BRIDGE : HAZARD);
      if (bridge) { cols.push(x); if (get(x, y + deep) === FLOOR) set(x, y + deep, ROAD); }
    }
    river = { y: ry0, bridges: cols.map(x => ({ x, y: ry0 })) };
  }

  // ---- walls: the town wall with its gate, the terrace with the great stairs, the castle ----------
  if (walled) {
    for (let x = 1; x <= right; x++) {
      const t = get(x, wallY);
      if (t === ROAD) continue;
      set(x, wallY, T.BWall);   // stone, as seen from outside (town3d.ts)
      wallMask[wallY * W + x] = 1;
    }
  }
  if (big) {
    for (let x = 1; x <= right; x++) { set(x, ty, Math.abs(x - cx) <= 1 ? STAIRS : T.BWall); wallMask[ty * W + x] = 1; }
    // The grand avenue: three wide from the stairs to the castle gate, lined with trees and statues.
    for (let y = top; y <= ty + 1; y++) for (let x = cx - 1; x <= cx + 1; x++) if (y !== ty) set(x, y, y < ty ? COBBLE : ROAD);
    for (let y = castle!.y; y < castle!.y + castle!.h; y++) for (let x = castle!.x; x < castle!.x + castle!.w; x++) set(x, y, T.BWall);
    for (let y = ty - 3; y > top; y -= 2) { set(cx - 3, y, (y & 3) === 1 ? T.Statue : TREE); set(cx + 3, y, (y & 3) === 1 ? T.Statue : TREE); }
    // The terrace walk along the balustrade, and a second, narrow stair at its far end.
    for (let x = 2; x <= right - 1; x++) if (get(x, ty - 1) === FLOOR) set(x, ty - 1, COBBLE);
    const sx = side > 0 ? ri(4, 8) : ri(right - 8, right - 4);
    set(sx, ty, STAIRS);
    for (let y = ty + 1; y < L0 && !isRoad(get(sx, y)); y++) set(sx, y, ROAD);
  }

  // ---- market square -----------------------------------------------------------------------------
  const plaza = { x: clamp(mainAt(LM) + (mw >> 1) - (pw >> 1), 2, right - pw - 1), y: LM - (ph >> 1), w: pw, h: ph };
  for (let y = plaza.y; y < plaza.y + ph; y++) for (let x = plaza.x; x < plaza.x + pw; x++) { const t = get(x, y); if (t === FLOOR || t === ROAD) set(x, y, small ? ROAD : COBBLE); }
  const pcx = plaza.x + (pw >> 1), pcy = plaza.y + (ph >> 1);
  // The fountain (a well on a hamlet's green) stands off the street's line.
  const fx = clamp(pcx + (mainAt(LM) >= pcx ? -2 : 2 + mw), plaza.x + 1, plaza.x + pw - 3), fy = pcy - (small ? 0 : 1);
  const water: Cell[] = small ? [{ x: fx, y: fy }] : big ? [0, 1, 2].flatMap(i => [0, 1, 2].map(j => ({ x: fx - 1 + i, y: fy - 1 + j }))).filter(c => c.x !== fx || c.y !== fy)
    : [{ x: fx, y: fy }, { x: fx + 1, y: fy }, { x: fx, y: fy + 1 }, { x: fx + 1, y: fy + 1 }];
  for (const c of water) set(c.x, c.y, HAZARD);
  if (big) set(fx, fy, T.Statue);
  const fountainAt = { x: fx, y: fy + (small ? 1 : 2) };
  const board = { x: plaza.x + pw - 1, y: plaza.y };
  set(board.x, board.y, T.Board);

  // ---- districts ---------------------------------------------------------------------------------
  const addD = (kind: DistrictKind, x: number, y: number, r: number) => {
    x = clamp(x, 3, right - 2); y = clamp(y, 2, H - 3);
    g.anchors.push({ kind, x, y });
    g.districts.push({ kind, name: pick(DISTRICT_NAMES[kind]), x: clamp(x - r, 1, W - 2), y: clamp(y - r, 1, H - 2), w: r * 2 + 1, h: r * 2 + 1 });
  };
  const half = Math.round((right - 1) * 0.3);
  addD('market', pcx, pcy, (pw >> 1) + 2);
  const inTop = big ? ty + 1 : 2, inBot = small ? H - 3 : wallY - 1;
  if (small) {
    addD('temple', cx - side * 7, 5, 4);
    addD('inn', gx + side * 5, H - 7, 4);
    addD('residential', cx + side * 7, 6, 4);
    addD('outskirts', cx - side * 8, H - 7, 4);
  } else {
    addD('temple', cx - side * half, inTop + (big ? 8 : 4), big ? 8 : 6);
    addD('craft', cx + side * half, inTop + (big ? 5 : 5), big ? 8 : 6);
    addD('inn', gx + side * (big ? 9 : 7), inBot - (big ? 3 : 3), big ? 7 : 5);
    addD('residential', cx - side * half, LM + (big ? 4 : 5), big ? 8 : 6);
    addD(big ? 'poor' : 'residential', cx + side * half, big ? L2 - 2 : LM + 7, big ? 8 : 6);
    if (big) { addD('residential', cx - side * half, L2 - 1, 8); addD('residential', cx + side * half, LM - 4, 8); }
    addD('outskirts', gx - side * half, wallY + (big ? 5 : 4), big ? 6 : 5);
    if (big) { addD('rich', cx + side * (half + 2), 8, 7); addD('park', cx - side * (half + 2), 8, 7); addD('castle', cx, 3, 4); }
  }
  if (port) addD('docks', dockX - 4, Math.round(H * 0.5), 6);
  const anchorOf = (k: DistrictKind, n = 0) => g.anchors.filter(a => a.kind === k)[n] ?? null;
  const dIndex = (k: DistrictKind) => g.anchors.findIndex(a => a.kind === k);

  // ---- carving -----------------------------------------------------------------------------------
  const carvable = (t: number) => t === FLOOR || t === FLOWER || t === TREE;
  const lanePrev = new Int32Array(W * H), laneLen = new Int16Array(W * H);
  /** Shortest carve from c through grass to any street; paints it as a footpath. False if too far. */
  const lane = (c: Cell, maxLen: number, avoid?: (x: number, y: number) => boolean, paint: number = PATH) => {
    if (crossing(get(c.x, c.y))) return true;
    if (!carvable(get(c.x, c.y)) || !inb(c.x, c.y)) return false;
    const prev = lanePrev, len = laneLen, q = [c.y * W + c.x];
    prev.fill(-2);
    prev[q[0]] = -1; len[q[0]] = 0;
    for (let k = 0; k < q.length; k++) {
      const i = q[k], x = i % W, y = (i - x) / W;
      if (len[i] > maxLen) continue;
      for (const [dx, dy] of [[0, 1], [1, 0], [-1, 0], [0, -1]]) {
        const a = x + dx, b = y + dy, j = b * W + a;
        if (!inb(a, b) || prev[j] !== -2 || avoid?.(a, b)) continue;
        const t = tiles[j];
        if (isRoad(t)) {
          for (let p = i; p >= 0; p = prev[p]) if (carvable(tiles[p])) tiles[p] = paint;
          return true;
        }
        if (!carvable(t)) continue;
        prev[j] = i; len[j] = len[i] + 1;
        q.push(j);
      }
    }
    return false;
  };
  const allFloor = (x0: number, y0: number, w: number, h: number) => {
    if (x0 < 1 || y0 < 1 || x0 + w > right + 1 || y0 + h > H - 1) return false;
    for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) if (tiles[y * W + x] !== FLOOR || g.held(x, y)) return false;
    return true;
  };

  // ---- the park (cities; some towns): hedged, with a pond, benches and a bandstand or a statue -----
  let park: { x: number; y: number; w: number; h: number } | null = null;
  if (big || (!small && chance(45))) {
    const [kw, kh] = big ? [ri(13, 16), 7] : [ri(9, 10), 6];
    const a = big ? anchorOf('park')! : { x: cx + side * half, y: inTop + 3 };
    for (let t = 0; t < 40 && !park; t++) {
      const x0 = clamp(a.x - (kw >> 1) + ri(-3, 3), 2, right - kw), y0 = big ? 5 : clamp(a.y - (kh >> 1) + ri(-2, 2), 2, H - kh - 3);
      if (!allFloor(x0 - 1, y0 - 1, kw + 2, kh + 2) || (big && Math.abs(x0 + (kw >> 1) - cx) < (kw >> 1) + 5)) continue;
      park = { x: x0, y: y0, w: kw, h: kh };
    }
    if (park && !big) addD('park', park.x + (park.w >> 1), park.y + (park.h >> 1), park.w >> 1);
    if (park) {
      const { x: x0, y: y0, w: kw, h: kh } = park, mxp = x0 + (kw >> 1), myp = y0 + (kh >> 1);
      for (let y = y0; y < y0 + kh; y++) for (let x = x0; x < x0 + kw; x++) {
        const edge = x === x0 || y === y0 || x === x0 + kw - 1 || y === y0 + kh - 1;
        set(x, y, edge ? T.Hedge : (x === mxp || y === myp) ? PATH : ihash(g.base, x * 91 + y, 5) % 4 === 0 ? FLOWER : FLOOR);
      }
      // Gates: one in each side that can reach a street.
      const gates = [{ x: mxp, y: y0 + kh - 1, o: { x: mxp, y: y0 + kh } }, { x: x0, y: myp, o: { x: x0 - 1, y: myp } }, { x: x0 + kw - 1, y: myp, o: { x: x0 + kw, y: myp } }, { x: mxp, y: y0, o: { x: mxp, y: y0 - 1 } }];
      const inPark = (x: number, y: number) => x >= x0 && x < x0 + kw && y >= y0 && y < y0 + kh;
      let opened = 0;
      for (const gt of gates) {
        if (opened >= 2) break;
        if (lane(gt.o, 16, inPark, big ? COBBLE : PATH)) { set(gt.x, gt.y, PATH); opened++; }
      }
      if (!opened) { for (let y = y0; y < y0 + kh; y++) for (let x = x0; x < x0 + kw; x++) set(x, y, FLOOR); park = null; }
      else {
        // The pond in one quarter, the bandstand (or a statue) in another, trees in the corners.
        const qx = (rnd() & 1) ? x0 + 2 : mxp + 2, qy = (rnd() & 1) ? y0 + 1 : myp + 1;
        const pondW = Math.min(3, (kw >> 1) - 3), pond: Cell[] = [];
        for (let y = qy; y < qy + 2; y++) for (let x = qx; x < qx + pondW; x++) if (get(x, y) === FLOOR || get(x, y) === FLOWER) { set(x, y, HAZARD); pond.push({ x, y }); }
        if (pond.length) {
          // Stand on the bank: below the water, else above it, else beside it.
          const bank = [{ x: qx + 1, y: qy + 2 }, { x: qx + 1, y: qy - 1 }, { x: qx - 1, y: qy }, { x: qx + pondW, y: qy }].find(c => inPark(c.x, c.y) && !g.blocked(c.x, c.y) && get(c.x, c.y) !== HAZARD);
          if (bank) g.feature('pond', { x: bank.x === qx + 1 ? bank.x : bank.x < qx ? qx : qx + pondW - 1, y: bank.y > qy ? qy + 1 : qy }, { stand: bank, name: 'the duck pond' });
        }
        const ox = qx < mxp ? mxp + 2 : x0 + 2, oy = qy < myp ? myp + 1 : y0 + 1;
        if (big || chance(50)) {
          for (let x = ox; x < ox + 3; x++) for (let y = oy; y < oy + 2; y++) if (get(x, y) === FLOOR || get(x, y) === FLOWER) set(x, y, T.Stage);
          g.feature('bandstand', { x: ox + 1, y: oy }, { stand: { x: ox + 1, y: oy + 1 }, name: 'the bandstand' });
        } else if (g.put(ox + 1, oy, T.Statue)) g.feature('statue', { x: ox + 1, y: oy }, { name: `the statue of ${pick(STATUES)}` });
        for (const [bx, by] of [[mxp - 1, myp - 1], [mxp + 1, myp + 1], [mxp + 1, myp - 1]]) if (g.put(bx, by, T.Bench) && !g.features.some(f => f.kind === 'bench')) g.feature('bench', { x: bx, y: by }, { stand: { x: bx === mxp - 1 ? mxp : mxp, y: by }, name: 'a park bench' });
        for (const [tx, tyy] of [[x0 + 1, y0 + 1], [x0 + kw - 2, y0 + 1], [x0 + 1, y0 + kh - 2], [x0 + kw - 2, y0 + kh - 2]]) g.put(tx, tyy, TREE, v => v === FLOOR || v === FLOWER);
        g.spot({ x: mxp, y: myp }, 'park', `in ${g.districts[dIndex('park')]?.name ?? 'the park'}`);
      }
    }
  }

  // ---- the quay and the piers (ports) ------------------------------------------------------------
  const piers: Cell[] = [];
  if (port) {
    for (let y = 2; y < H - 2; y++) for (let x = dockX - 2; x < dockX; x++) { const t = get(x, y); if (t === FLOOR || t === ROAD) set(x, y, COBBLE); }
    let y = ri(4, 7), k = 0;
    const lightAt = ri(0, 1);
    while (y < H - 5) {
      if (get(dockX - 1, y) === COBBLE && get(dockX, y) === HAZARD && get(dockX, y - 1) === HAZARD && get(dockX, y + 1) === HAZARD) {
        const light = k === lightAt, len = light ? W - 3 - dockX : ri(3, W - 4 - dockX);
        for (let x = dockX; x < dockX + len; x++) set(x, y, BRIDGE);
        const end = { x: dockX + len - 1, y };
        if (light && y > 6) {
          // The lighthouse on its rock at the end of the long pier: locked, with a light that never goes out.
          const lx = end.x - 2, ly = y - 3;
          for (let yy = ly; yy < ly + 3; yy++) for (let xx = lx; xx < lx + 3; xx++) set(xx, yy, T.BWall);
          set(lx + 1, ly + 2, T.Locked);
          const bi = g.buildings.push({ kind: 'lighthouse', x: lx, y: ly, w: 3, h: 3, door: { x: lx + 1, y: ly + 2 }, enter: false, name: pick(KINDS.lighthouse.names!), district: dIndex('docks') }) - 1;
          g.feature('lighthouse-door', { x: lx + 1, y: ly + 2 }, { stand: { x: lx + 1, y }, name: g.buildings[bi].name, building: bi });
          g.spot({ x: lx, y }, 'lighthouse', `at the foot of ${g.buildings[bi].name}`);
        } else {
          if (len >= 4 && chance(60)) { set(end.x, y - 1, BRIDGE); set(end.x, y + 1, BRIDGE); }   // a T-head
          piers.push(end);
        }
        // A boat tied up alongside.
        if (len >= 3 && chance(70) && get(dockX + 1, y + 1) === HAZARD) { set(dockX + 1, y + 1, T.Prop); g.feature('boat', { x: dockX + 1, y: y + 1 }, { stand: { x: dockX + 1, y }, name: `the ${pick(['Gull', 'Marigold', 'Sea Otter', 'Lucky Kipper', 'Old Salt', 'Morning Star'])}` }); }
        k++;
        y += ri(6, 9);
      } else y++;
    }
    if (piers.length) { const p = piers.reduce((a, b) => (b.x > a.x ? b : a)); g.spot(p, 'docks', 'at the end of the pier'); }
  }

  // ---- buildings ---------------------------------------------------------------------------------
  const zoneOf = (near: DistrictKind) => (y0: number, h: number) => {
    if (small) return true;
    if (near === 'outskirts') return y0 > wallY;
    if (near === 'rich' || near === 'park') return big ? y0 >= 5 && y0 + h < ty : y0 + h < wallY;
    return y0 > ty && y0 + h < wallY;
  };
  // Free lots in O(1): prefix sums over "not open grass" (the footprint) and "a structure" (the ring round it,
  // which may be street, or the town wall at its back, but never another building). Rebuilt before each building.
  const SA = new Int32Array((W + 1) * (H + 1)), SB = new Int32Array((W + 1) * (H + 1));
  const survey = () => {
    for (let y = 0; y < H; y++) {
      let ra = 0, rb = 0;
      for (let x = 0; x < W; x++) {
        const i = y * W + x, t = tiles[i], grass = t === FLOOR;
        if (!grass || keep[i]) ra++;
        if (!grass && t !== ROAD && t !== COBBLE && t !== PATH && !wallMask[i] && t !== HAZARD && t !== BRIDGE) rb++;
        SA[(y + 1) * (W + 1) + x + 1] = SA[y * (W + 1) + x + 1] + ra;
        SB[(y + 1) * (W + 1) + x + 1] = SB[y * (W + 1) + x + 1] + rb;
      }
    }
  };
  const sum = (S: Int32Array, x0: number, y0: number, x1: number, y1: number) => S[(y1 + 1) * (W + 1) + x1 + 1] - S[y0 * (W + 1) + x1 + 1] - S[(y1 + 1) * (W + 1) + x0] + S[y0 * (W + 1) + x0];
  const free = (x0: number, y0: number, w: number, h: number) =>
    x0 >= 2 && y0 >= 2 && x0 + w <= right && y0 + h <= H - 2 && sum(SA, x0, y0, x0 + w - 1, y0 + h - 1) === 0 && sum(SB, x0 - 1, y0 - 1, x0 + w, y0 + h) === 0;
  /**
   * After furnishing: every open cell of the room can be walked to from the door (people count as in the way).
   * Where a piece of loose furniture shuts a corner off it is taken out again. A room behind a locked door stays shut.
   */
  const mend = (b: Building) => {
    const loose = (t: number) => t === T.Table || t === T.Barrel || t === T.Shelf || t === T.Bench || t === T.Bed || t === T.Hay || t === T.Hearth;
    const inRoom = (x: number, y: number) => x > b.x && x < b.x + b.w - 1 && y > b.y && y < b.y + b.h - 1;
    for (let pass = 0; pass < 8; pass++) {
      const seen = new Set<number>([b.door.y * W + b.door.x]), q = [...seen];
      for (let k = 0; k < q.length; k++) {
        const i = q[k], x = i % W, y = (i - x) / W;
        for (const [dx, dy] of N4) { const j = i + dy * W + dx; if (!inRoom(x + dx, y + dy) || seen.has(j) || SOLID[tiles[j]] || g.occ[j]) continue; seen.add(j); q.push(j); }
      }
      let fixed = false;
      for (let y = b.y + 1; y < b.y + b.h - 1 && !fixed; y++) for (let x = b.x + 1; x < b.x + b.w - 1 && !fixed; x++) {
        const i = y * W + x;
        if (SOLID[tiles[i]] || seen.has(i)) continue;
        // An open cell nobody can get to: is there one loose thing between it and the rest of the room?
        for (const [dx, dy] of N4) {
          const j = i + dy * W + dx;
          if (!inRoom(x + dx, y + dy) || !loose(tiles[j]) || g.features.some(ft => ft.at.x === x + dx && ft.at.y === y + dy)) continue;
          if (!N4.some(([ex, ey]) => seen.has(j + ey * W + ex))) continue;
          tiles[j] = T.Plank; fixed = true;
          break;
        }
      }
      if (!fixed) break;
    }
  };
  let lockedDone = false;
  const dead: [number, number, number][] = [];
  /** Build one building of a kind near an anchor: the best free lot with its door on (or a short path from) a street. */
  const build = (kind: BuildingKind, near: DistrictKind, o: { at?: Cell; size?: [number, number]; locked?: boolean; name?: string; reach?: number } = {}): number => {
    const def = KINDS[kind], a = o.at ?? anchorOf(near) ?? g.anchors[0], zone = zoneOf(near);
    survey();
    // A hamlet's buildings are a size smaller: a chapel, a cottage inn.
    const cut = (n: number, lo: number) => small && !o.size ? Math.max(lo, n - 1) : n;
    const sizes: [number, number][] = o.size ? [o.size] : [[cut(ri(def.size[0], def.size[1]), 5), cut(ri(def.size[2], def.size[3]), 5)], [cut(def.size[0], 5), cut(def.size[2], 5)]];
    const paint = near === 'rich' || near === 'market' ? COBBLE : PATH;
    // Lots only ever get fewer: a size that fits nowhere in this band of the town never fits again.
    const band = small ? 0 : near === 'outskirts' ? 1 : near === 'rich' || near === 'park' ? 2 : 3;
    for (const [w, h] of sizes) {
      if (dead.some(d => d[0] === band && d[1] <= w && d[2] <= h)) continue;
      const reach = o.reach ?? (small ? 30 : big ? 16 : 13), lots: [number, number, number][] = [];
      for (let y0 = Math.max(2, a.y - reach); y0 <= Math.min(H - 2 - h, a.y + reach); y0++) for (let x0 = Math.max(2, a.x - reach - (w >> 1)); x0 <= Math.min(right - w, a.x + reach); x0++) {
        if (!zone(y0, h) || !free(x0, y0, w, h)) continue;
        let front = 3;
        for (let x = x0 + 1; x < x0 + w - 1; x++) if (isRoad(tiles[(y0 + h) * W + x])) { front = 0; break; }
        lots.push([x0, y0, Math.abs(x0 + (w >> 1) - a.x) + Math.abs(y0 + (h >> 1) - a.y) + front + ihash(g.base, x0 * 64 + y0, 41) % 3]);
      }
      if (!lots.length && (reach >= 60 || small)) dead.push([band, w, h]);
      lots.sort((p, q) => p[2] - q[2]);
      for (let t = 0; t < Math.min(lots.length, 16); t++) {
        const [x0, y0] = lots[t];
        const doors = Array.from({ length: w - 2 }, (_, i) => x0 + 1 + i);
        const dx = doors.find(x => isRoad(get(x, y0 + h))) ?? doors[ri(0, doors.length - 1)], below = { x: dx, y: y0 + h };
        const inRect = (x: number, y: number) => x >= x0 && x < x0 + w && y >= y0 && y < y0 + h;
        if (!lane(below, 14, inRect, paint)) continue;
        const enter = !def.shut, locked = !!o.locked;
        for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) {
          const edge = x === x0 || y === y0 || x === x0 + w - 1 || y === y0 + h - 1;
          tiles[y * W + x] = !enter || edge ? T.BWall : T.Plank;
        }
        const door = { x: dx, y: y0 + h - 1 };
        tiles[door.y * W + door.x] = enter ? (locked && !unlocked ? T.Locked : T.Door) : kind === 'crypt' ? T.Locked : T.BWall;
        g.hold(door); g.hold(below);
        const fresh = def.names?.filter(n => !g.buildings.some(b => b.name === n));
        const name = o.name ?? (fresh?.length ? pick(fresh) : def.names ? pick(def.names) : undefined);
        const bi = g.buildings.push({ kind, x: x0, y: y0, w, h, door, enter, ...(locked ? { locked } : {}), ...(name ? { name } : {}), district: g.districtAt({ x: x0 + (w >> 1), y: y0 + (h >> 1) }) }) - 1;
        if (enter) { furnish(g, bi); mend(g.buildings[bi]); }
        return bi;
      }
    }
    return -1;
  };
  const districtFor = (kind: BuildingKind): DistrictKind => KINDS[kind].near.find(k => anchorOf(k)) ?? 'market';

  // ---- the graveyard by the church, with a mausoleum nobody has the key to ------------------------
  const graveyard = (church: number) => {
    const cb = g.buildings[church], [gw, gh] = big ? [9, 6] : small ? [5, 4] : [7, 5];
    // The nearest clear plot to the church: beside it first, then behind or before it.
    const tries: [number, number, number][] = [];
    for (let y0 = cb.y - gh - 3; y0 <= cb.y + cb.h + 3; y0++) for (let x0 = cb.x - gw - 4; x0 <= cb.x + cb.w + 4; x0++) {
      if ((big && y0 <= ty + 1) || (!small && y0 + gh >= wallY) || !allFloor(x0 - 1, y0 - 1, gw + 2, gh + 2)) continue;
      tries.push([x0, y0, Math.abs(x0 + (gw >> 1) - (cb.x + (cb.w >> 1))) + 2 * Math.abs(y0 + gh - (cb.y + cb.h))]);
    }
    tries.sort((p, q) => p[2] - q[2]);
    for (const [x0, y0] of tries.slice(0, 6)) {
      const inYard = (x: number, y: number) => x >= x0 && x < x0 + gw && y >= y0 && y < y0 + gh;
      const gate = { x: x0 + (gw >> 1), y: y0 + gh - 1 }, out = { x: gate.x, y: y0 + gh };
      if (!lane(out, 14, inYard)) continue;
      for (let y = y0; y < y0 + gh; y++) for (let x = x0; x < x0 + gw; x++) {
        const edge = x === x0 || y === y0 || x === x0 + gw - 1 || y === y0 + gh - 1;
        set(x, y, edge ? T.Fence : FLOOR);
      }
      set(gate.x, gate.y, PATH); g.hold(gate);
      for (let y = y0 + 1; y < y0 + gh - 1; y++) set(gate.x, y, PATH);
      // The mausoleum in a back corner (cities, and towns that have one).
      let cryptX = -1;
      if (!small && (big || chance(55)) && gw >= 7) {
        cryptX = (rnd() & 1) ? x0 + 1 : x0 + gw - 4;
        for (let y = y0; y < y0 + 3; y++) for (let x = cryptX; x < cryptX + 3; x++) set(x, y, T.BWall);
        set(cryptX + 1, y0 + 2, T.Locked);
        const bi = g.buildings.push({ kind: 'crypt', x: cryptX, y: y0, w: 3, h: 3, door: { x: cryptX + 1, y: y0 + 2 }, enter: false, name: `the ${pick(['Alder', 'Voss', 'Greymoor', 'Thorne', 'Ashby', 'Kessel'])} vault`, district: cb.district }) - 1;
        g.feature('crypt-door', { x: cryptX + 1, y: y0 + 2 }, { stand: { x: cryptX + 1, y: y0 + 3 }, name: g.buildings[bi].name, building: bi });
      }
      const graves: Cell[] = [];
      for (let y = y0 + 1; y < y0 + gh - 1; y += 2) for (let x = x0 + 1; x < x0 + gw - 1; x += 2) {
        if (x === gate.x || (cryptX >= 0 && x >= cryptX - 1 && x <= cryptX + 3 && y <= y0 + 3)) continue;
        if (g.put(x, y, T.Grave)) graves.push({ x, y });
      }
      const names = GRAVE_NAMES.slice();
      for (let k = 0; k < Math.min(graves.length, small ? 1 : 2); k++) { const c = graves.splice(rnd() % graves.length, 1)[0]; g.feature('grave', c, { name: `the grave of ${names.splice(rnd() % names.length, 1)[0]}` }); }
      g.put(x0 + gw - 2, y0 + gh - 2, TREE, v => v === FLOOR);
      g.spot({ x: gate.x, y: y0 + gh - 2 }, 'graveyard', small ? 'in the churchyard' : 'among the graves');
      const dg = g.npc('gravedigger', `${pick(['Old', 'Silent', 'Mossy', 'Grim'])} ${g.name()}`, { x: gate.x + (gate.x + 1 < x0 + gw - 1 ? 1 : -1), y: y0 + gh - 2 });
      if (dg >= 0) g.stops.push({ at: g.npcs[dg].at, kind: 'talk', npc: dg });
      return;
    }
  };


  // The town's own selection (by seed): the essentials, then its draw from the pool, then port trades.
  // The church goes up first (it needs the most room, and its graveyard beside it), the port's trades before the draw.
  const venues: BuildingKind[] = ['church', ...(plan.armory ? ['armory' as const] : []), ...ESSENTIAL[tier].filter(k => k !== 'church' && !(plan.armory && k === 'armory'))];
  {
    if (port) for (const k of PORT_KINDS) if (big || k === 'fishmonger' || chance(60)) venues.push(k);
    // A great house or two for the rich quarter before the terrace fills up; some towns have one as well.
    if (big) { venues.push('manor'); if (chance(50)) venues.push('manor'); } else if (!small && chance(35)) venues.push('manor');
    const pool = POOL[tier].filter(k => !venues.includes(k));
    const [lo, hi] = DRAWS[tier];
    for (let n = ri(lo, hi); n > 0 && pool.length; n--) { const k = pool.splice(rnd() % pool.length, 1)[0]; if (!venues.includes(k)) venues.push(k); }
    if (big) { const sec = SECOND.slice(); for (let n = ri(2, 3); n > 0; n--) venues.push(sec.splice(rnd() % sec.length, 1)[0]); }
  }
  const seen = new Set<BuildingKind>();
  for (const kind of venues) {
    // A second inn, shop or library stands in another quarter than the first.
    const second = seen.has(kind), near = second ? (KINDS[kind].near.filter(k => anchorOf(k))[1] ?? 'residential') : districtFor(kind);
    seen.add(kind);
    let bi = build(kind, near);
    if (bi < 0) bi = build(kind, near, { reach: 60 });
    // No lot its size anywhere: a smaller house of the same trade, wherever the town still has room.
    if (bi < 0) {
      const [w0, , h0] = KINDS[kind].size, tried = new Set([`${w0},${h0}`]);
      for (const [w, h] of [[Math.max(6, w0 - 1), h0], [6, Math.max(5, h0 - 1)], [6, 5], ...(ESSENTIAL[tier].includes(kind) || kind === 'armory' ? [[5, 5]] : [])]) {
        if (bi >= 0 || tried.has(`${w},${h}`) || w > w0 || h > h0) continue;
        tried.add(`${w},${h}`);
        bi = build(kind, near, { reach: 60, size: [w, h] });
      }
    }
    if (kind === 'church' && bi >= 0) graveyard(bi);
  }

  // ---- farms and fields outside the wall (or at the town's edge) ---------------------------------
  const out = anchorOf('outskirts')!;
  const farmBand = (_x0: number, y0: number, _w: number, h: number) => (small || y0 > wallY) && y0 + h < H - 1;
  const barns = small ? 1 : big ? 3 : 2;
  for (let i = 0; i < barns; i++) {
    const at = i === 0 ? out : { x: clamp(i === 1 ? gx + side * half : ri(4, right - 4), 4, right - 4), y: out.y };
    const bi = build('barn', 'outskirts', { at });
    if (bi < 0) continue;
    const b = g.buildings[bi];
    // A fenced field beside the barn, a haystack, and somebody's scarecrow.
    const [fw, fh] = [ri(4, 6), ri(3, 4)];
    for (const fxx of [b.x + b.w + 1, b.x - fw - 1]) {
      const fyy = clamp(b.y - 1, small ? 2 : wallY + 2, H - 2 - fh);
      if (!farmBand(fxx, fyy, fw, fh) || !allFloor(fxx, fyy, fw, fh)) continue;
      for (let y = fyy; y < fyy + fh; y++) for (let x = fxx; x < fxx + fw; x++) set(x, y, T.Field);
      for (let x = fxx - 1; x <= fxx + fw; x++) g.put(x, fyy - 1, T.Fence, v => v === FLOOR);
      const sc = { x: fxx + (fw >> 1), y: fyy + (fh >> 1) };
      if (i === 0) { set(sc.x, sc.y, T.Prop); g.feature('scarecrow', sc, { stand: { x: sc.x, y: sc.y + 1 }, name: 'a scarecrow in somebody’s old hat' }); }
      const at2 = { x: fxx + 1, y: fyy + fh };
      if (get(at2.x, at2.y) === FLOOR && lane(at2, 12)) g.spot(at2, 'farm', i ? 'by the barley' : 'out in the fields');
      break;
    }
    g.put(b.x - 1, b.y + b.h - 1, T.Hay, v => v === FLOOR);
    const fm = g.npc('farmer', `Farmer ${g.name()}`, { x: b.door.x + 1, y: b.door.y + 1 });
    if (fm >= 0 && i === 0) g.stops.push({ at: g.npcs[fm].at, kind: 'talk', npc: fm });
  }
  // A farmhouse or two outside the wall, and more strips of crops wherever the land is still bare.
  if (!small) for (let i = 0; i < (big ? 2 : 1); i++) build('house', 'outskirts', { at: { x: ri(5, right - 5), y: out.y }, size: [ri(4, 5), 4] });
  for (let t = 0, made = 0; t < 40 && made < (small ? 1 : big ? 4 : 3); t++) {
    const fw = ri(4, 8), fh = ri(2, 3), x0 = ri(2, right - fw), y0 = small ? clamp(out.y + ri(-5, 5), 2, H - 3 - fh) : ri(wallY + 2, H - 3 - fh);
    if (!allFloor(x0 - 1, y0 - 1, fw + 2, fh + 2)) continue;
    for (let y = y0; y < y0 + fh; y++) for (let x = x0; x < x0 + fw; x++) set(x, y, T.Field);
    if (chance(50)) for (let x = x0 - 1; x <= x0 + fw; x++) g.put(x, y0 - 1, T.Fence, v => v === FLOOR);
    made++;
  }
  // An orchard: rows of trees with a path between.
  if (!small || chance(50)) {
    for (let t = 0; t < 30; t++) {
      const [ow, oh] = [ri(5, 7), 4], x0 = clamp(out.x + ri(-12, 12), 2, right - ow), y0 = small ? clamp(out.y + ri(-6, 6), 2, H - 2 - oh) : ri(wallY + 2, H - 2 - oh);
      if (!allFloor(x0 - 1, y0 - 1, ow + 2, oh + 2)) continue;
      const at = { x: x0 + 1, y: y0 + 1 };
      if (!lane({ x: x0, y: y0 + 1 }, 12)) continue;
      for (let x = x0; x < x0 + ow; x++) { set(x, y0 + 1, PATH); if ((x - x0) % 2 === 1) { g.put(x, y0, TREE, v => v === FLOOR); g.put(x, y0 + 2, TREE, v => v === FLOOR); } }
      g.spot(at, 'orchard', 'under the apple trees');
      if (chance(60) && g.put(x0 + ow - 1, y0 + 3, T.Prop, v => v === FLOOR)) g.feature('beehive', { x: x0 + ow - 1, y: y0 + 3 }, { name: 'a row of beehives' });
      break;
    }
  }

  // ---- houses: every quarter its own sort ----------------------------------------------------------
  const houseCount = small ? ri(4, 5) : big ? ri(18, 22) : ri(8, 10);
  const homes: DistrictKind[] = small ? ['residential', 'inn', 'temple', 'outskirts', 'residential'] : big
    ? ['residential', 'poor', 'residential', 'poor', 'inn', 'rich', 'temple', 'craft', 'poor', 'residential', 'rich', 'market']
    : ['residential', 'residential', 'inn', 'temple', 'craft', 'residential', 'market'];
  let resN = 0;
  for (let i = 0; i < houseCount; i++) {
    const near = homes[i % homes.length];
    const a = near === 'residential' ? anchorOf('residential', resN++ % g.anchors.filter(q => q.kind === 'residential').length) : anchorOf(near);
    if (!a) continue;
    if (near === 'rich') { build('manor', 'rich', { at: a }); continue; }
    const size: [number, number] = near === 'poor' ? [4, 4] : [ri(4, 6), ri(4, 5)];
    // One house in every town stays locked until the party has finished a quest.
    const locked = !lockedDone && i >= 2 && near !== 'poor';
    let bi = build('house', near, { at: a, size, locked });
    if (bi < 0) bi = build('house', near, { at: a, size: [ri(4, 5), 4], locked, reach: 60 });
    if (bi >= 0 && locked) lockedDone = true;
  }

  // ---- hidden corners ----------------------------------------------------------------------------
  // A secret garden in a quiet corner: hedges all round, one gap, flowers and a tree inside.
  if (!small || chance(50)) {
    const [gw, gh] = big ? [5, 5] : [4, 4];
    for (let t = 0; t < 140; t++) {
      const edge = t < 70;
      const x0 = edge ? (t % 2 ? 1 : right - gw + 1) : ri(1, right - gw + 1), y0 = ri(big ? ty + 1 : 1, H - gh - 2);
      if (!allFloor(x0, y0, gw, gh)) continue;
      const snapshot = tiles.slice();
      for (let y = y0; y < y0 + gh; y++) for (let x = x0; x < x0 + gw; x++) {
        const e = x === x0 || y === y0 || x === x0 + gw - 1 || y === y0 + gh - 1;
        set(x, y, e ? T.Hedge : FLOWER);
      }
      set(x0 + gw - 2, y0 + 1, TREE);
      const gaps = [{ x: x0 + (gw >> 1), y: y0 + gh - 1, o: { x: x0 + (gw >> 1), y: y0 + gh } }, { x: x0, y: y0 + (gh >> 1), o: { x: x0 - 1, y: y0 + (gh >> 1) } }, { x: x0 + gw - 1, y: y0 + (gh >> 1), o: { x: x0 + gw, y: y0 + (gh >> 1) } }];
      const gap = gaps.find(q => get(q.o.x, q.o.y) === FLOOR && inb(q.o.x, q.o.y));
      const inside = (x: number, y: number) => x >= x0 && x < x0 + gw && y >= y0 && y < y0 + gh;
      if (!gap || !lane(gap.o, 14, inside)) { tiles.set(snapshot); continue; }
      set(gap.x, gap.y, FLOWER); g.hold(gap); g.hold(gap.o);
      g.spot({ x: x0 + 1, y: y0 + gh - 2 }, 'garden', 'in a secret garden');
      break;
    }
  }
  // An old ruin, older than the town: broken walls round a chest nobody remembers.
  if (!small || chance(40)) {
    for (let t = 0; t < 80; t++) {
      const x0 = ri(2, right - 5), y0 = ri(big ? ty + 2 : 2, H - 6);
      if (!allFloor(x0 - 1, y0 - 1, 6, 6)) continue;
      if (!lane({ x: x0 + 1, y: y0 + 3 }, 14)) continue;
      for (const [dx, dy] of [[0, 0], [1, 0], [3, 0], [0, 1], [3, 1], [3, 2], [0, 2]]) if (ihash(g.base, dx * 7 + dy, 9) % 5) set(x0 + dx, y0 + dy, T.Rubble);
      set(x0 + 1, y0 + 2, FLOOR); set(x0 + 1, y0 + 3, PATH);
      const ci = g.chest({ x: x0 + 2, y: y0 + 1 });
      g.spot({ x: x0 + 1, y: y0 + 1 }, 'ruin', 'inside the old ruin', ci);
      g.feature('ruin', { x: x0, y: y0 }, { stand: { x: x0 + 1, y: y0 + 2 }, name: `the ${pick(['old watchtower', 'broken chapel', 'giants’ wall', 'first keep'])}` });
      break;
    }
  }
  // A well among the houses (the hamlet's sits on its green instead).
  if (small) g.spot(fountainAt, 'well', 'by the village well');
  else {
    g.spot(fountainAt, 'fountain', 'by the fountain');
    const a = anchorOf('residential')!;
    for (let t = 0; t < 60; t++) {
      const x = a.x + ri(-6, 6), y = a.y + ri(-6, 6);
      if (!inb(x, y) || !allFloor(x - 1, y - 1, 3, 3)) continue;
      if (!lane({ x, y: y + 1 }, 9)) continue;
      set(x, y, HAZARD);
      g.spot({ x, y: y + 1 }, 'well', 'by an old well');
      g.feature('well-rope', { x, y }, { stand: { x: x - 1, y }, name: 'the old well' });
      break;
    }
  }
  g.spot({ x: plaza.x + 1, y: plaza.y + ph - 1 }, 'market', small ? 'on the village green' : 'at the market stalls');
  // Rooftops: an outside stair up the side of a house or an inn.
  if (!small) for (const b of g.buildings) {
    if (b.kind !== 'house' && b.kind !== 'inn' && b.kind !== 'tavern') continue;
    const sx = b.x + b.w, sy = b.y + b.h - 1;
    if (get(sx, sy) !== FLOOR || get(sx, sy + 1) === T.BWall || !inb(sx, sy) || get(sx + 1, sy) === T.BWall) continue;
    if (!lane({ x: sx, y: sy + 1 }, 6)) continue;
    set(sx, sy, STAIRS);
    g.spot({ x: sx, y: sy }, 'rooftop', 'up on the rooftops');
    break;
  }
  if (river) {
    const far = river.bridges.filter(c => Math.abs(c.x - mainAt(river!.y)) > 3);
    const b = far.length ? pick(far) : river.bridges[0];
    if (b) { let y = b.y; while (get(b.x, y) !== BRIDGE && y < b.y + 4) y++; if (get(b.x, y) === BRIDGE) g.spot({ x: b.x, y }, 'bridge', 'on the old bridge'); }
  }
  if (big) { g.spot({ x: cx, y: ty }, 'stairs', 'on the great stairs'); g.spot({ x: cx, y: castle!.y + castle!.h }, 'castle', 'before the castle gate'); }
  if (walled) g.spot({ x: mainAt(wallY), y: wallY }, 'gate', 'under the town gate');

  // ---- the market: stalls with their keepers, a cart, the statue ----------------------------------
  {
    const wares = STALL_WARES.slice(), n = small ? ri(1, 2) : big ? ri(6, 8) : ri(3, 5);
    const cells: Cell[] = [];
    for (const y of [plaza.y + 1, plaza.y + ph - 2]) for (let x = plaza.x + 1; x < plaza.x + pw - 1; x += 2) cells.push({ x, y });
    for (let k = 0, made = 0; k < cells.length * 2 && made < n; k++) {
      const c = cells[rnd() % cells.length], m = mainAt(c.y);
      if (c.x >= m - 1 && c.x <= m + mw || !isRoad(get(c.x, c.y)) || get(c.x - 1, c.y) === T.Counter || get(c.x + 1, c.y) === T.Counter) continue;
      const below = c.y > pcy;                                  // the keeper stands behind, the party in front
      const keeper = { x: c.x, y: c.y + (below ? 1 : -1) }, stand = { x: c.x, y: c.y + (below ? -1 : 1) };
      if (g.blocked(stand.x, stand.y) || g.blocked(keeper.x, keeper.y) || !g.put(c.x, c.y, T.Counter)) continue;
      const ware = wares.splice(rnd() % wares.length, 1)[0] ?? 'odds and ends';
      const ni = g.npc('vendor', `${g.name()} the ${pick(['stallholder', 'pedlar', 'hawker', 'trader'])}`, keeper);
      g.feature('stall', c, { stand, name: `a stall of ${ware}`, npc: ni });
      made++;
    }
    if (!small) {
      const c = { x: plaza.x + (mainAt(LM) > pcx ? 1 : pw - 2), y: plaza.y + ph - 1 };
      if (g.put(c.x, c.y, T.Cart)) g.feature('cart', c, { name: `a ${pick(['carter’s wagon', 'hay cart', 'pedlar’s cart', 'brewer’s dray'])}` });
      if (!big) { const s = { x: fx + (mainAt(LM) >= pcx ? -2 : 3), y: fy + 2 }; if (g.put(s.x, s.y, T.Statue)) g.feature('statue', s, { name: `the statue of ${pick(STATUES)}` }); }
      else g.feature('statue', { x: fx, y: fy }, { stand: { x: fx, y: fy + 2 }, name: `the fountain of ${pick(STATUES)}` });
    } else {
      const c = { x: plaza.x + pw - 2, y: plaza.y + ph - 1 };
      if (chance(60) && g.put(c.x, c.y, T.Prop)) g.feature('maypole', c, { name: 'the maypole' });
    }
  }

  // ---- things by the wayside ---------------------------------------------------------------------
  const roadside = (y0: number, y1: number, pred: (x: number, y: number) => boolean = () => true): Cell | null => {
    for (let t = 0; t < 60; t++) {
      const x = ri(2, right - 1), y = ri(Math.max(2, y0), Math.min(H - 3, y1));
      if (get(x, y) !== FLOOR || g.held(x, y) || !pred(x, y)) continue;
      if (N4.some(([dx, dy]) => isRoad(get(x + dx, y + dy)))) return { x, y };
    }
    return null;
  };
  const beside = (c: Cell) => { const n = N4.map(([dx, dy]) => ({ x: c.x + dx, y: c.y + dy })).find(q => isRoad(get(q.x, q.y)) && !g.blocked(q.x, q.y)); return n ?? null; };
  const wayside = (kind: string, tile: number, name: string, y0: number, y1: number, pred?: (x: number, y: number) => boolean) => {
    const c = roadside(y0, y1, pred);
    if (!c) return null;
    const st = beside(c);
    if (!st || !g.put(c.x, c.y, tile)) return null;
    g.feature(kind, c, { stand: st, name });
    return c;
  };
  // The signpost just inside the gate, a wayside shrine, the old gallows tree out past the fields.
  wayside('signpost', T.Sign, 'the signpost', H - 6, H - 3, (x) => Math.abs(x - gx) <= 3);
  const sh = wayside('shrine', T.Prop, `a wayside shrine to ${pick(['the Wanderer', 'the Lady of Roads', 'Saint Bram', 'the Lost Star', 'the Harvest Mother'])}`, small ? 2 : wallY + 1, H - 3);
  if (sh) { g.spot(g.features[g.features.length - 1].stand!, 'shrine', 'at a wayside shrine'); const pi = g.npc('pilgrim', `Pilgrim ${g.name()}`, { x: sh.x + 1, y: sh.y }); if (pi >= 0) g.stops.push({ at: g.npcs[pi].at, kind: 'talk', npc: pi }); }
  if (!small && chance(70)) wayside('gallows-tree', T.Prop, 'the old gallows tree', wallY + 1, H - 3, (x) => Math.abs(x - gx) > 6);
  if (!small) wayside('notice', T.Sign, 'a tattered notice', inTop, L0 + 4);
  if (big) wayside('cart', T.Cart, 'a broken-down cart', L2, wallY - 2);
  // Sewer grates (towns and cities): something lives down there.
  if (!small) {
    const pa = anchorOf('poor') ?? anchorOf('inn')!;
    for (let t = 0, made = 0; t < 80 && made < (big ? 2 : 1); t++) {
      const x = clamp(pa.x + ri(-9, 9), 2, right - 1), y = clamp(pa.y + ri(-7, 7), inTop, inBot);
      if (get(x, y) !== ROAD && get(x, y) !== PATH || g.held(x, y) || Math.abs(x - mainAt(y)) < 3) continue;
      set(x, y, T.Grate);
      g.feature('sewer', { x, y }, { name: 'a sewer grate' });
      if (!made) g.spot({ x, y }, 'sewer', 'over a sewer grate');
      made++;
    }
  }
  // Benches where there is something to look at.
  if (!small) { const c = { x: fountainAt.x + 2, y: fountainAt.y }; if (g.put(c.x, c.y, T.Bench) && !g.features.some(f => f.kind === 'bench')) g.feature('bench', c, { name: 'a bench by the fountain' }); }
  // The watch on the gate, and (walled towns) a way under the wall that only the urchins know.
  if (walled) {
    const m = mainAt(wallY);
    const w1 = g.npc('watchman', `Watchman ${g.name()}`, { x: m - 1, y: wallY - 1 }), w2 = big ? g.npc('watchman', `Watchman ${g.name()}`, { x: m + mw, y: wallY - 1 }) : -1;
    if (w1 >= 0) g.stops.push({ at: g.npcs[w1].at, kind: 'talk', npc: w1 });
    void w2;
    if (gap) for (let t = 0; t < 40; t++) {
      const x = ri(3, right - 3);
      if (Math.abs(x - m) < 8 || get(x, wallY) !== T.BWall || get(x, wallY - 1) !== FLOOR || get(x, wallY + 1) !== FLOOR) continue;
      if (!lane({ x, y: wallY - 1 }, 12) || !lane({ x, y: wallY + 1 }, 14)) continue;
      set(x, wallY, T.Secret);
      g.hold({ x, y: wallY });
      g.feature('secret-door', { x, y: wallY }, { stand: { x, y: wallY - 1 }, name: 'a loose stone in the town wall' });
      g.spot({ x, y: wallY }, 'wall', 'through a gap under the wall');
      g.put(x - 1, wallY - 1, T.Hedge, v => v === FLOOR); g.put(x + 1, wallY + 1, T.Hedge, v => v === FLOOR);
      break;
    }
  }
  // The quay: a crane, crates and barrels, and the people of the harbour.
  if (port) {
    for (let t = 0, made = 0; t < 40 && made < 1; t++) {
      const y = ri(4, H - 5);
      if (get(dockX - 1, y) !== COBBLE || get(dockX, y) !== HAZARD || g.held(dockX - 1, y)) continue;
      if (!g.put(dockX - 1, y, T.Prop)) continue;
      g.feature('dock-crane', { x: dockX - 1, y }, { stand: { x: dockX - 2, y }, name: 'the harbour crane' });
      made++;
    }
    for (let t = 0, made = 0; t < 60 && made < (big ? 8 : 5); t++) {
      const y = ri(3, H - 4), x = dockX - 1 - (rnd() & 1);
      if (get(x, y) === COBBLE && get(x, y - 1) !== BRIDGE && g.put(x, y, T.Barrel)) made++;
    }
    for (const p of piers.slice(1)) { const i = g.npc('fisher', `${g.name()} the fisher`, p); if (i >= 0 && !g.stops.some(s => s.kind === 'talk' && g.npcs[s.npc!]?.role === 'fisher')) g.stops.push({ at: g.npcs[i].at, kind: 'talk', npc: i }); }
    for (let t = 0, made = 0; t < 40 && made < (big ? 3 : 2); t++) {
      const y = ri(3, H - 4);
      if (get(dockX - 2, y) !== COBBLE) continue;
      const i = g.npc('sailor', `${pick(['Bosun', 'Mate', 'Deckhand', 'Old Salt'])} ${g.name()}`, { x: dockX - 2, y });
      if (i >= 0) { if (!made) g.stops.push({ at: g.npcs[i].at, kind: 'talk', npc: i }); made++; }
    }
  }

  // ---- each quarter's own clutter and greenery ----------------------------------------------------
  const kindAt = (x: number, y: number) => g.anchors[g.districtAt({ x, y })].kind;
  const nearRoad = (x: number, y: number) => N4.some(([dx, dy]) => { const t = get(x + dx, y + dy); return crossing(t) || t === T.Door || t === T.Locked || t === T.Grate; });
  // Back gardens and copses: what is still empty between the houses grows something. (A plot with open grass
  // all round it walls nothing off.)
  survey();
  for (let k = 0, made = 0; k < W * H / 6 && made < W * H / 55; k++) {
    const w = ri(2, 4), h = ri(2, 3), x0 = ri(2, right - w), y0 = ri(2, H - 3 - h);
    if (sum(SA, x0 - 1, y0 - 1, x0 + w, y0 + h) !== 0) continue;
    const d = kindAt(x0, y0), v = rnd() % 100;
    const each = (fn: (x: number, y: number) => void) => { for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) fn(x, y); };
    if (d === 'rich' || d === 'castle' || d === 'park') each((x, y) => set(x, y, (x === x0 || x === x0 + w - 1) && (y === y0 || y === y0 + h - 1) ? T.Hedge : FLOWER));
    else if (v < (d === 'poor' || d === 'residential' || d === 'outskirts' ? 45 : 15)) each((x, y) => set(x, y, T.Field));
    else if (v < 85) each((x, y) => { if (ihash(g.base, x * 64 + y, 77) % 3) set(x, y, TREE); else if (ihash(g.base, x * 64 + y, 78) % 2) set(x, y, FLOWER); });
    else each((x, y) => set(x, y, FLOWER));
    made++;
    survey();
  }
  for (let k = 0; k < W * H / 9; k++) {
    const x = ri(1, right), y = ri(1, H - 3);
    if (get(x, y) !== FLOOR || g.held(x, y)) continue;
    const d = kindAt(x, y), near = nearRoad(x, y), h = rnd() % 100;
    if (d === 'poor') {
      // Trodden mud, crates and barrels against the walls; hardly a tree.
      if (near && h < 45) set(x, y, PATH); else if (h < 12) g.put(x, y, T.Barrel); else if (h < 18 && !near) g.put(x, y, TREE);
    } else if (d === 'rich' || d === 'castle') {
      if (!near && h < 30) g.put(x, y, T.Hedge); else if (h < 70) set(x, y, FLOWER); else if (!near && h < 80) g.put(x, y, TREE);
    } else if (d === 'market' || d === 'craft' || d === 'inn') {
      if (near && h < 8) g.put(x, y, T.Barrel); else if (!near && h < 30) g.put(x, y, TREE); else if (h < 45) set(x, y, FLOWER);
    } else if (d === 'docks') {
      if (h < 14) g.put(x, y, T.Barrel); else if (!near && h < 24) g.put(x, y, TREE);
    } else if (d === 'outskirts') {
      if (!near && h < 30) g.put(x, y, TREE); else if (h < 50) set(x, y, FLOWER); else if (!near && h < 54) g.put(x, y, T.Hay);
    } else if (!near && h < 42) g.put(x, y, TREE); else if (h < 62) set(x, y, FLOWER);
  }
  // Front gardens: flowers under the windows of ordinary houses, hedges round the manors.
  for (const b of g.buildings) {
    if (b.kind === 'manor') for (let x = b.x - 1; x <= b.x + b.w; x++) for (const y of [b.y - 1, b.y + b.h]) { if (x !== b.door.x && get(x, y) === FLOOR && (x + y) % 2 === 0) g.put(x, y, T.Hedge, v => v === FLOOR); }
    if (b.kind === 'house' || b.kind === 'manor') for (let x = b.x; x < b.x + b.w; x++) if (get(x, b.y + b.h) === FLOOR && !g.held(x, b.y + b.h)) set(x, b.y + b.h, FLOWER);
    if ((b.kind === 'tavern' || b.kind === 'inn' || b.kind === 'warehouse' || b.kind === 'shop') && chance(70)) g.put(b.x - 1, b.y + b.h - 1, T.Barrel, v => v === FLOOR || v === FLOWER);
    if (b.kind === 'stable') { g.put(b.x + b.w, b.y + b.h - 1, T.Hay, v => v === FLOOR || v === FLOWER); g.put(b.x - 1, b.y + b.h - 1, T.Hay, v => v === FLOOR || v === FLOWER); }
  }

  const f: Floor = {
    w: W, h: H, tiles, start, up: { x: gx, y: H - 1 }, down: null, chests: g.chests, miniBoss: null, boss: null, portal: null, npcs: g.npcs, stops: [],
    buildings: g.buildings, tier, districts: g.districts, spots: [], features: g.features,
  };

  // ---- people of the streets, each quarter its own -----------------------------------------------
  const FOLK: Partial<Record<DistrictKind, NpcRole[]>> = {
    poor: ['beggar', 'urchin', 'urchin', 'villager', 'mystery'], rich: ['noble', 'noble', 'villager', 'elder'], park: ['child', 'elder', 'noble', 'child'],
    temple: ['pilgrim', 'elder', 'villager'], market: ['villager', 'child', 'villager', 'elder', 'bard'], inn: ['villager', 'watchman', 'child'], craft: ['villager', 'villager', 'child'],
    residential: ['villager', 'child', 'elder', 'villager'], outskirts: ['farmer', 'child', 'villager'], docks: ['sailor', 'fisher', 'villager'], castle: ['watchman', 'noble'],
  };
  const TITLES: Partial<Record<NpcRole, string[]>> = {
    beggar: ['One-Eyed', 'Ragged', 'Lame', 'Blind'], urchin: ['Little', 'Quick', 'Sly', 'Sooty'], noble: ['Lady', 'Lord', 'Dame', 'Sir'], elder: ['Old', 'Granny', 'Grandfather', 'Old'],
    pilgrim: ['Pilgrim', 'Brother', 'Sister'], child: ['Little', 'Young', 'Wee'], watchman: ['Watchman', 'Corporal'], farmer: ['Farmer', 'Goodman', 'Goodwife'], sailor: ['Mate', 'Deckhand'],
    fisher: ['Fisher', 'Old'], bard: ['Minstrel', 'Piper', 'Fiddler'],
  };
  const street = small ? 5 : big ? 26 : 13, talkers = small ? 3 : big ? 9 : 6;
  let mystery = false, talks = 0;
  for (let a = 0, n = 0; a < 600 && n < street; a++) {
    const c = { x: ri(1, right), y: ri(1, H - 3) };
    const t = get(c.x, c.y);
    if (!(isRoad(t) || t === FLOOR || t === FLOWER) || g.blocked(c.x, c.y) || Math.abs(c.x - start.x) + Math.abs(c.y - start.y) < 4) continue;
    if (g.npcs.some(o => Math.abs(o.at.x - c.x) + Math.abs(o.at.y - c.y) < 4)) continue;
    const d = kindAt(c.x, c.y);
    let role: NpcRole = pick<NpcRole>(FOLK[d] ?? ['villager']);
    if (role === 'mystery') { if (mystery || !chance(50)) role = 'beggar'; else mystery = true; }
    const name = role === 'villager' ? pick(VILLAGERS) : role === 'mystery' ? 'a hooded stranger' : `${pick(TITLES[role] ?? ['Goodman'])} ${g.name()}`;
    const i = g.npc(role, name, c);
    if (i < 0) continue;
    n++;
    // Some stop for a word: the first few villagers, and whoever is not just a villager.
    if (talks < talkers && (role !== 'villager' || n % 2 === 0)) { g.stops.push({ at: c, kind: 'talk', npc: i }); talks++; }
  }

  // ---- what can be reached: spots, stops and features the party can walk to -----------------------
  const d = new Int16Array(W * H).fill(-1);
  {
    const q = [start.y * W + start.x];
    d[q[0]] = 0;
    for (let k = 0; k < q.length; k++) {
      const i = q[k];
      // (the border is wall, so a neighbour is always on the map)
      for (let n = 0; n < 4; n++) { const j = i + (n === 0 ? 1 : n === 1 ? -1 : n === 2 ? W : -W); if (d[j] < 0 && !solid[tiles[j]] && !occ[j]) { d[j] = d[i] + 1; q.push(j); } }
    }
  }
  const reach = (c: Cell) => d[c.y * W + c.x] >= 0;
  const nearReach = (c: Cell) => reach(c) || N4.some(([dx, dy]) => (d[(c.y + dy) * W + c.x + dx] ?? -1) >= 0);
  f.spots = g.spots.filter(s => reach(s.at));
  // A thing whose standing place was shut off or taken since (a keeper stood there, a table went down): the party
  // stands by it somewhere else, or looks at it over the counter. If nobody can get near, it is not listed at all.
  const kept = new Map<number, number>();
  g.features.forEach((ft, fi) => {
    if (!ft.stand || !reach(ft.stand)) {
      const alt = [[0, 1], [-1, 0], [1, 0], [0, -1], ...(ft.building !== undefined ? [[0, 2], [0, 3]] : [])]
        .map(([dx, dy]) => ({ x: ft.at.x + dx, y: ft.at.y + dy })).find(c => inb(c.x, c.y) && reach(c));
      if (!alt) { if (get(ft.at.x, ft.at.y) === T.Prop) set(ft.at.x, ft.at.y, T.Barrel); return; }
      ft.stand = alt;
    }
    kept.set(fi, kept.size);
  });
  f.features = g.features.filter((_, fi) => kept.has(fi));
  for (const s of g.stops) if (s.kind === 'feature') { const fi = kept.get(s.feature!); s.feature = fi; if (fi !== undefined) s.at = { ...f.features![fi].stand! }; }

  // ---- the canonical stops: every venue, feature and talker, in a sensible walk from the gate -----
  const route: Stop[] = g.stops.filter(s => (s.kind === 'talk' ? nearReach(s.at) : s.kind === 'feature' ? s.feature !== undefined : reach(s.at)));
  route.push({ at: board, kind: 'board' });
  const ordered: Stop[] = [];
  let cur: Cell = start;
  const rest = route.slice();
  while (rest.length) {
    let bi = 0, bd = Infinity;
    rest.forEach((s, i) => { const dd = Math.abs(s.at.x - cur.x) + Math.abs(s.at.y - cur.y); if (dd < bd) { bd = dd; bi = i; } });
    cur = rest[bi].at;
    ordered.push(rest.splice(bi, 1)[0]);
  }
  // A small hidden find: a different tile each day.
  for (let a = 0; a < 60; a++) {
    const h = ihash(plan.seed ^ 0x41de, hashId(plan.id), day * 31 + a);
    const c = { x: 1 + h % (W - 2), y: 1 + (h >>> 8) % (H - 3) };
    if (!g.blocked(c.x, c.y) && (get(c.x, c.y) === FLOOR || get(c.x, c.y) === FLOWER) && reach(c)) { f.hidden = c; break; }
  }
  // t381u: in an armory town the party heads for the armory first.
  const smith = plan.armory ? ordered.findIndex(s => s.kind === 'smith') : -1;
  if (smith > 0) ordered.unshift(...ordered.splice(smith, 1));
  if (f.hidden) ordered.push({ at: f.hidden, kind: 'hidden' });
  ordered.push({ at: start, kind: 'exit' });
  f.stops = ordered;
  return f;
}
