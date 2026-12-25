// Big castles (Todd 2026-12-12: "I want the castle to be big, really big, and huge up close, and then
// they should go into it to finish the quest. Do the same for all castles... spend some time making
// each castle big inside and fun"; 2026-12-25: "make them bigger and more interesting... adventurous,
// mysterious, and exciting to explore, with more places to go").
//
// Every intact castle gets its own seeded keep. The layout is built in castle-plan.ts (castleFloor): an
// outer ward behind the gatehouse, an inner ward with a court, the keep's rows of rooms either side of the
// great hall and the throne room, a cellar level down a stair, wall-walks up on the ramparts, towers,
// hidden rooms, secret passages and locked doors. Which rooms a castle has, where they are, its style
// (stone, sandstone, ice, elven, dark, sea-white by region), its ruler's personality and its keepsake all
// come from the castle's seed. Same castle, same keep; different castles differ.
//
// A visit is a tour (castleTour): the party presents itself to the ruler (the quest's contact), then
// explores the wings it has not seen yet, nearest first, until the visit's time is up; the rest waits
// for the next visit. Pure and deterministic: nothing here touches the save.
//
// Note: interior.ts imports this file (castleFloor), so nothing here may use its exports at module
// load (only inside functions).
import { ihash } from './noise';
import { hashId, SOLID, T, type Cell, type Floor, type Stop, type Theme } from './interior';
import type { Decor } from './town-life';
import { mysteryAt, mysterySecrets, nextSteps, refRoom, roomAt, stepsDone, type Mystery } from './castle-life';

export { castleFloor } from './castle-plan';

export type CastleStyle = 'stone' | 'sand' | 'ice' | 'elven' | 'dark' | 'sea';
export type Personality = 'stern' | 'jovial' | 'scholarly' | 'warlike' | 'anxious' | 'dreamy';
/** What castle folk talk about (castleLine). */
export type Say = 'gate' | 'cook' | 'captain' | 'stable' | 'jailer' | 'prisoner' | 'steward' | 'gardener' | 'lookout' | 'maid' | 'knight' | 'scribe' | 'falconer';
/**
 * Who a castle person is (Npc.who, set on everyone castle-plan.ts places). `role` stays the nearest old role
 * (so looks and talk work as before); castle-life.ts gives each of these its own look and lines.
 */
export type Who = 'ruler' | 'throne-guard' | 'gate-guard' | 'knight' | 'guard' | 'captain' | 'general' | 'lookout' | 'squire' | 'page' | 'herald'
  | 'steward' | 'treasurer' | 'jester' | 'minstrel' | 'guest' | 'dancer' | 'lady' | 'spy' | 'prince' | 'princess' | 'nurse' | 'maid' | 'laundress' | 'bath-keeper'
  | 'cook' | 'scullion' | 'cellarer' | 'armorer' | 'blacksmith' | 'merchant' | 'stablehand' | 'falconer' | 'kennel-master' | 'beast-keeper' | 'gardener'
  | 'librarian' | 'scribe' | 'cartographer' | 'astronomer' | 'court-wizard' | 'alchemist' | 'chaplain' | 'hermit' | 'bell-ringer' | 'clock-keeper' | 'lamp-keeper'
  | 'jailer' | 'prisoner'
  // Only one style has these: sand, ice, elven, dark, sea.
  | 'spicer' | 'sun-priest' | 'ice-carver' | 'moon-singer' | 'acolyte' | 'smuggler';

/** One end of a mystery: a feature (floor.features), a person (floor.npcs), a secret or locked door (keep.secrets), or a place in a room. */
export interface LinkEnd { feature?: number; npc?: number; secret?: number; room?: number; at?: Cell }
/**
 * A mystery in two places (castle-life.ts makes it play): `from` is where it starts, `to` where it pays off.
 *   key      a key hidden at a feature opens the locked door `to.secret`
 *   lever    the lever `from.feature` swings open the hidden door `to.secret` somewhere else
 *   ghost    a ghost seen at `from.at` (in `from.room`) leads to the hidden door `to.secret`
 *   painting the portrait `from.feature` holds a clue to the bookcase or other thing `to.feature` (and the hidden door `to.secret` beside it, if any)
 *   riddle   the jester `from.npc` asks; the answer is found at `to.feature`
 *   tip      the prisoner `from.npc` knows about `to.feature` (the strongbox, the treasure) or the door `to.secret`
 */
export interface KeepLink { kind: 'key' | 'lever' | 'ghost' | 'painting' | 'riddle' | 'tip'; from: LinkEnd; to: LinkEnd }

/** What makes this keep itself: style, ruler, the hidden doors, the towers to climb, the crypt. */
export interface Keep {
  style: CastleStyle; personality: Personality;
  /**
   * Secret doors: the wall cell that opens, where the party stands to search, the hidden room and its chest (index into
   * floor.chests, -1 for none). `lock`: not hidden but locked (a door everyone can see: T.Locked until it is opened).
   * `pass`: the other end of the same secret passage (index into this list).
   */
  secrets: { door: Cell; front: Cell; room: number; chest: number; name: string; lock?: true; pass?: number }[];
  /** Spiral stairs to the top of each tower (the party climbs from this cell). */
  towers: { at: Cell; room: number; name: string }[];
  /** The crypt: where the dead stir (the party stands at `at`; foes rise at the coffins). */
  crypt: { room: number; at: Cell; coffins: Cell[] } | null;
  /** This castle's keepsake, given once when every room has been explored. */
  relic: string;
  /** Where the cellar level lies on the map (down a stair from the keep). */
  cellar?: 'north' | 'west' | 'east';
  /** The places for this castle's mysteries (2-4 linked pairs). */
  links?: KeepLink[];
  /** Everything castle-plan.ts furnished the rooms with (town-life.ts castleDecor returns it; castle-draw.ts draws it). */
  decor?: Decor[];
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

/** Hard cap on chests in one keep (each opens once, ever). A keep is far bigger now, but holds about what it held. */
export const MAX_CHESTS = 10;

// ---- the tour -----------------------------------------------------------------------------------

/**
 * How long a castle visit may run (s): longer while rooms are left to explore. (In the bigger keeps the walk to the
 * throne and back out by the banquet is a minute by itself, so a few rooms left still get a proper visit.)
 */
export function castleVisitMax(todo: number) { return todo <= 0 ? 90 : Math.max(90, Math.min(200, 110 + 15 * todo)); }

/** What the party has done here (TownRec fields, all optional). */
export interface KeepProgress {
  /** Spots explored and chests opened: lookups for any number (explore.ts spotFound / chestTaken)... */
  explored?: (spot: number) => boolean; opened?: (chest: number) => boolean;
  /** ...or, as before, bitmasks over the first 30 (tests, old callers). */
  x?: number; c?: number;
  /** Features whose first look is done (castle-life.ts featureSeen). Without it, a feature counts as seen once its room is explored. */
  seen?: (feature: number) => boolean;
  /** Secret doors found (bitmask over keep.secrets). */
  cx?: number;
  /** Tower tops climbed (bitmask over keep.towers); the crypt fought at least once. */
  cv?: number; crypt?: boolean;
  /** Mystery steps done (TownRec.my), with the castle's mysteries in TourOpts. */
  my?: readonly number[];
  /** Rooms the party has stopped in (castle-life.ts roomSeen). Without it, an explored room counts as toured. */
  arrived?: (room: number) => boolean;
}
export interface TourOpts {
  /** Fit the visit into its time (castleVisitMax + `extra` seconds): rooms that do not fit wait for the next visit. */
  fit?: boolean; extra?: number;
  /** The castle's mysteries (castle-life.ts castleMysteries): the room of each open one's next step is on the visit. */
  mysteries?: readonly Mystery[];
}
export interface Tour {
  stops: Stop[];
  /** Rooms with something left to do (before this visit); the rooms this visit goes to, in order; every room not explored yet. */
  todo: number; rooms: number[]; fresh: number[];
  /** Estimated seconds for the whole visit (walking and lingering), and the time it was fitted into. */
  est: number; max: number;
  /** When the party is expected to be done with each stop (seconds into the visit), for tests and tuning. */
  eta: number[];
}

/** Seconds the party lingers at each kind of stop (world.ts castleStop), for fitting a visit into its time. */
const STOP_SECS: Partial<Record<Stop['kind'], number>> = {
  ruler: 3.6, treasury: 3, banquet: 3.4, spar: 4.7, smith: 3.2, merchant: 3.2, chapel: 1.7, sage: 3, talk: 3.4, area: 3, crate: 1.6, secret: 2.8, tower: 4.6, crypt: 7.5, feature: 3.1, exit: 1.6,
};
/** Tiles a second the party walks indoors (world.ts IN_SPEED). */
const TOUR_SPEED = 4;
/** No visit is planned longer than this, whatever is left (a castle is at most about four minutes). */
const HARD_SECS = 226;
/** Time kept back for each room where a mystery's next step waits, until the route gets there. */
const STEP_ROOM_SECS = 12;

/**
 * This visit's route, a small adventure with a beginning, a middle and an end:
 *   - the audience with the ruler and the treasury first (the quest's contact is the ruler, so a quest visit
 *     reports in at once);
 *   - then the rooms with something left, nearest first, new wings before known ones: each room's remark, its
 *     people (one or two), its chests, sights and secret doors, up to two features not seen yet, and whatever
 *     step of a mystery waits there (the rooms of open mysteries' next steps are always on the list);
 *   - last a seat at the banquet on the way out, and the gate.
 * With `fit`, rooms that do not fit the visit's time wait for the next one. A keep with nothing left gets a
 * short stroll through two rooms (seeded by `h`, e.g. the day). Returns stops (a copy).
 */
export function castleTour(f: Floor, p: KeepProgress, h: number, opts: TourOpts = {}): Tour {
  type RS = Stop & { room?: number };
  const all = f.stops as RS[];
  const rooms = f.rooms ?? [], spots = f.spots ?? [], ms = opts.mysteries ?? [];
  const spotOf = new Map<number, number>();
  spots.forEach((s, i) => { if (s.room !== undefined) spotOf.set(s.room, i); });
  const spotDone = (i: number) => p.explored ? p.explored(i) : i < 30 && !!((p.x ?? 0) & (1 << i));
  const explored = (room: number) => { const i = spotOf.get(room); return i === undefined || spotDone(i); };
  const opened = (ci: number | undefined) => ci !== undefined && (p.opened ? p.opened(ci) : ci < 30 && !!((p.c ?? 0) & (1 << ci)));
  const roomOf = (s: RS) => s.room ?? (s.kind === 'feature' ? f.features?.[s.feature ?? -1]?.room : undefined) ?? roomAt(f, s.at);
  const seen = (s: RS) => s.feature === undefined || (p.seen ? p.seen(s.feature) : explored(roomOf(s)));
  // Secret doors: found already, or opened earlier on this very route (a mystery's lever).
  const simFound = new Set<number>();
  const open1 = (si: number | undefined) => { if (si === undefined) return; simFound.add(si); const mate = f.keep?.secrets[si]?.pass; if (mate !== undefined) simFound.add(mate); };
  const found = (si: number | undefined) => si !== undefined && (!!((p.cx ?? 0) & (1 << si)) || simFound.has(si));
  const owned = mysterySecrets(ms);
  // Once-ever sights keep their room on the list until seen: the crypt's fight, each tower's view.
  const towerIx = (s: Stop) => f.keep?.towers.findIndex(t => t.at.x === s.at.x && t.at.y === s.at.y) ?? -1;
  const unseen = (s: Stop) => (s.kind === 'crypt' && !p.crypt) || (s.kind === 'tower' && towerIx(s) >= 0 && !((p.cv ?? 0) & (1 << towerIx(s))));
  const byRoom = new Map<number, RS[]>();
  for (const s of all) {
    if (s.kind === 'exit') continue;
    const k = roomOf(s);
    if (k < 0) continue;
    const list = byRoom.get(k) ?? [];
    list.push(s);
    byRoom.set(k, list);
  }
  /** What waits behind a secret door: its hidden room's chest and things, those not done yet. */
  const behind = (si: number | undefined): RS[] => {
    const sec = si !== undefined ? f.keep?.secrets[si] : undefined;
    if (!sec) return [];
    const inside = (byRoom.get(sec.room) ?? []).filter(s => s.kind === 'crate' ? !opened(s.chest) : s.kind === 'feature' ? !seen(s) : false);
    return [...inside.filter(s => s.kind === 'crate'), ...inside.filter(s => s.kind !== 'crate')].slice(0, 3);
  };
  // Mysteries: steps done so far, and as the route does them.
  const sim = ms.map((_, k) => stepsDone(p.my, k));
  const stepHere = (s: RS) => mysteryAt(ms, sim, s);
  const open = nextSteps(ms, sim);
  // Two open mysteries move on per visit (which two turns with `h`), so no visit is all errands.
  const lead = open.length > 2 ? [open[h % open.length], open[(h + 1) % open.length]] : open;
  const stepRooms = new Set(lead.map(o => refRoom(f, o.ref)).filter(k => k >= 0));
  const laterRooms = new Map<number, number>();   // the room of the step after next -> the room it must follow
  for (const o of lead) if (o.after) { const a = refRoom(f, o.after), b = refRoom(f, o.ref); if (a >= 0 && b >= 0 && a !== b) laterRooms.set(a, b); }

  const pendingStop = (s: RS) => unseen(s) || (s.kind === 'crate' && !opened(s.chest)) || (s.kind === 'feature' && !seen(s))
    || (s.kind === 'secret' && (owned.has(s.secret!) ? found(s.secret) && behind(s.secret).length > 0 : !found(s.secret) || behind(s.secret).length > 0));
  // Rooms with something left: not yet explored, a door not found, a chest not opened, a thing not looked at, a mystery's next step.
  // Toured: the party has stopped in the room (not merely walked past its spot on the way elsewhere).
  const toured = (room: number) => explored(room) && (!p.arrived || p.arrived(room) || !(byRoom.get(room) ?? []).some(s => s.kind === 'area'));
  const pending = (room: number) => !rooms[room].hidden && (!toured(room) || stepRooms.has(room) || (byRoom.get(room) ?? []).some(pendingStop));
  const todo = rooms.map((_, k) => k).filter(pending);
  const nTodo = todo.length;
  const fresh = rooms.map((_, k) => k).filter(k => !rooms[k].hidden && !toured(k));

  // The end of every visit: a seat at the banquet on the way out (the great hall lies between the throne and the gate).
  const finale: RS | undefined = all.find(s => s.kind === 'banquet');
  /** A room's stops for this visit. mode: 'new' (never explored: everything), 'left' (only what is left), 'stroll' (a look round). */
  const roomStops = (room: number, mode: 'new' | 'left' | 'stroll'): RS[] => {
    const list = byRoom.get(room) ?? [];
    const units: RS[][] = [];
    let feats = 0, talks = 0;
    // A new room: its best few things and people; a known one: what is left in it (more at a time, with nobody to meet).
    const featCap = mode === 'stroll' ? 1 : mode === 'new' ? 3 : 4, talkCap = mode === 'new' ? 2 : mode === 'stroll' ? 1 : 0;
    // Which people and things get the visit turns with `h`, so a second look meets someone else.
    const turn = <V>(a: V[]) => a.length ? [...a.slice((h + room) % a.length), ...a.slice(0, (h + room) % a.length)] : a;
    const feat = list.filter(s => s.kind === 'feature'), talk = list.filter(s => s.kind === 'talk');
    const ordered = [...list.filter(s => s.kind !== 'feature' && s.kind !== 'talk'), ...feat.filter(s => !seen(s)), ...turn(feat.filter(s => seen(s))), ...turn(talk)];
    for (const s of ordered) {
      if (s.kind === 'area' || s.kind === 'ruler' || s.kind === 'treasury' || s === finale) continue;
      const must = stepHere(s)?.turn === 'advance';
      switch (s.kind) {
        case 'secret': {
          const k = s.secret!;
          if (mode === 'stroll') break;
          if (owned.has(k)) {
            // A mystery's door: no searching finds it. The party comes here for the mystery's step, or (new room) for the hint.
            if (must) units.push([s, ...behind(k)]);
            else if (found(k)) { const b = behind(k); if (b.length) units.push(b); }
            else if (mode === 'new' && stepHere(s)?.turn === 'early') units.push([s]);
          } else {
            const b = behind(k);
            if (!found(k)) units.push([s, ...b]); else if (b.length) units.push(b);
          }
          break;
        }
        case 'crate': if (mode !== 'stroll' && !opened(s.chest)) units.push([s]); break;
        case 'feature':
          if (must) units.push([s]);
          else if (feats < featCap && (mode === 'stroll' || !seen(s))) { feats++; units.push([s]); }
          break;
        case 'talk':
          if (must) units.push([s]);
          else if (talks < talkCap) { talks++; units.push([s]); }
          break;
        case 'crypt': case 'tower': if (mode !== 'left' || unseen(s)) units.push([s]); break;
        default: if (mode !== 'left') units.push([s]);
      }
    }
    // Walk the room in a sensible order: from where the party comes in, the nearest thing next.
    const out: RS[] = [];
    const area = list.find(s => s.kind === 'area');
    if (area) out.push(area);
    let at = area?.at ?? units[0]?.[0].at;
    while (units.length) {
      let bi = 0, bd = Infinity;
      units.forEach((u, j) => { const d = Math.abs(u[0].at.x - at!.x) + Math.abs(u[0].at.y - at!.y); if (d < bd) { bd = d; bi = j; } });
      const u = units.splice(bi, 1)[0];
      out.push(...u);
      at = u[u.length - 1].at;
    }
    return out;
  };

  // ---- walking distances (for nearest-first and for the visit's time) ----
  const W = f.w, N = f.w * f.h;
  const wall = new Uint8Array(N);
  for (let i = 0; i < N; i++) wall[i] = SOLID[f.tiles[i]];
  for (const s of f.keep?.secrets ?? []) wall[s.door.y * W + s.door.x] = 0;   // a hidden room counts as walkable for distances
  for (const n of f.npcs) wall[n.at.y * W + n.at.x] = 1;
  const queue = new Int32Array(N);
  const bfs = (from: Cell, d = new Int16Array(N)) => {
    d.fill(-1);
    let head = 0, tail = 0;
    const i0 = from.y * W + from.x;
    d[i0] = 0; queue[tail++] = i0;
    while (head < tail) {
      const i = queue[head++], x = i % W, v = d[i] + 1;
      if (x > 0 && d[i - 1] < 0 && !wall[i - 1]) { d[i - 1] = v; queue[tail++] = i - 1; }
      if (x < W - 1 && d[i + 1] < 0 && !wall[i + 1]) { d[i + 1] = v; queue[tail++] = i + 1; }
      if (i >= W && d[i - W] < 0 && !wall[i - W]) { d[i - W] = v; queue[tail++] = i - W; }
      if (i + W < N && d[i + W] < 0 && !wall[i + W]) { d[i + W] = v; queue[tail++] = i + W; }
    }
    return d;
  };
  /** Steps to a cell (to stand beside it when it is solid or someone stands there), and where the party ends up. */
  const reach = (d: Int16Array, c: Cell): { steps: number; at: Cell } => {
    const i = c.y * W + c.x;
    if (d[i] >= 0) return { steps: d[i], at: c };
    let best = { steps: 60, at: c };
    for (const [dx, dy] of [[0, 1], [-1, 0], [1, 0], [0, -1]]) {
      const x = c.x + dx, y = c.y + dy;
      if (x < 0 || y < 0 || x >= W || y >= f.h) continue;
      const v = d[y * W + x];
      if (v >= 0 && v < best.steps) best = { steps: v, at: { x, y } };
    }
    return best;
  };
  const exitStop: RS = all.find(s => s.kind === 'exit') ?? { at: f.start, kind: 'exit' };
  const dExit = bfs(exitStop.at);
  // The way out goes by the banquet: steps from anywhere to the seat there, and from the seat to the gate.
  const seat = finale ? reach(dExit, finale.at) : null;
  const dSeat = seat ? bfs(seat.at) : dExit;
  const wayOut = (c: Cell) => Math.max(0, dSeat[c.y * W + c.x]) + (seat?.steps ?? 0);
  const throne = rooms.findIndex(r => r.kind === 'throne'), treasury = rooms.findIndex(r => r.kind === 'treasury');
  const tail = (finale ? STOP_SECS.banquet! : 0) + STOP_SECS.exit!;
  const max = castleVisitMax(nTodo) + (opts.extra ?? 0), limit = opts.fit ? max : Infinity;

  const out: RS[] = [], eta: number[] = [];
  let pos: Cell = f.start, t = 0;
  const d = new Int16Array(N);
  const go = (s: RS) => {
    const r = reach(bfs(pos, d), s.at);
    t += r.steps / TOUR_SPEED + (STOP_SECS[s.kind] ?? 2.5);
    pos = r.at;
    out.push(s); eta.push(t);
    const hit = stepHere(s);
    if (hit?.turn === 'advance') { sim[hit.k]++; const o = ms[hit.k].steps[hit.j].opens; if (o !== undefined) open1(o); if (s.kind === 'secret') open1(s.secret); }
    else if (s.kind === 'secret' && !owned.has(s.secret!)) open1(s.secret);
  };
  // The beginning: the court.
  const court = [throne, treasury].filter(k => k >= 0);
  for (const k of court) for (const s of (byRoom.get(k) ?? []).filter(s => s.kind === 'ruler' || s.kind === 'treasury')) go(s);

  // The middle: rooms with something left; or, with little or nothing left, a stroll through a room or two.
  const left = todo.filter(k => !court.includes(k) || !toured(k) || pending(k));
  const stroll: number[] = [];
  if (left.length < 3) {
    const pool = rooms.map((_, k) => k).filter(k => !rooms[k].hidden && !court.includes(k) && !left.includes(k) && (byRoom.get(k) ?? []).some(s => s.kind !== 'area' && s !== finale));
    // A few to choose from (which ones turns with `h`): the tour takes those that fit the time.
    const want = new Set<number>();
    for (let j = 0; j < 12 && want.size < 6 && pool.length; j++) want.add(pool[ihash(h, j, 0x5701) % pool.length]);
    stroll.push(...want);
  }
  const strollMax = Math.max(0, (finale ? 2 : 3) - left.length);
  let strolled = 0;
  const cands = [...left, ...stroll];
  // Where today's visit begins: a wing picked by the day (a new one while any are left), so no far tower waits for
  // ever behind nearer rooms, and two visits are not the same walk. From there, the nearest next.
  // (One of the nearer half, so the visit is not mostly a walk; the far ones come up as the near ones are done.)
  const wings = left.filter(k => !toured(k) && !court.includes(k)), pool0 = wings.length ? wings : left.filter(k => !court.includes(k));
  bfs(pos, d);
  const far = (k: number) => { const at = spots[spotOf.get(k) ?? -1]?.at ?? (byRoom.get(k) ?? [])[0]?.at; return at ? reach(d, at).steps : 500; };
  const firstPool = pool0.map(k => ({ k, far: far(k) })).sort((a, b) => a.far - b.far || a.k - b.k).slice(0, Math.max(1, Math.ceil(pool0.length / 2))).map(o => o.k);
  const first = firstPool.length ? firstPool[ihash(h, firstPool.length, 0x5eed) % firstPool.length] : -1;
  const gone: number[] = [];
  let misses = 0;
  while (cands.length && misses < 4) {
    if (!cands.some(k => !stroll.includes(k)) && strolled >= strollMax) break;
    bfs(pos, d);
    // Nearest first; a mystery's next room counts as nearer, a known room as further, and a room whose mystery step is not due yet comes last.
    let bi = -1, bd = Infinity;
    cands.forEach((k, j) => {
      const at = spots[spotOf.get(k) ?? -1]?.at ?? (byRoom.get(k) ?? [])[0]?.at;
      let dd = at ? reach(d, at).steps : 500;
      if (stroll.includes(k)) dd += 300;   // strolls after the errands, the nearest of the day's few first
      else if (stepRooms.has(k)) dd = dd * 0.5 - 4;
      else if (toured(k)) dd += 60;   // (new wings before what is left over in known ones)
      const before = laterRooms.get(k);
      if (before !== undefined && cands.includes(before)) dd += 400;
      else if (k === first && !gone.length) dd = -1000;
      if (dd < bd) { bd = dd; bi = j; }
    });
    const k = cands.splice(bi, 1)[0];
    const mode = stroll.includes(k) ? 'stroll' : toured(k) ? 'left' : 'new';
    if (mode === 'stroll' && strolled >= strollMax) continue;
    // Try the room; if the visit would run over, take it back and look for a smaller one.
    const mark = { n: out.length, pos, t, sim: sim.slice(), found: [...simFound] };
    for (const s of roomStops(k, mode)) if (!out.includes(s)) go(s);
    const back = wayOut(pos);
    // A mystery's room may run the visit over a little; other rooms leave time for the mystery rooms still to come.
    const step = stepRooms.has(k), owed = cands.filter(x => stepRooms.has(x)).length * STEP_ROOM_SECS;
    const end = t + back / TOUR_SPEED + tail;
    // The first room always goes, and the second unless it runs past four minutes (so every keep gets finished, and every visit has a middle).
    const fitsIn = step ? end <= limit + 20 : end + owed <= limit;
    if (out.length > mark.n && (fitsIn || gone.length === 0 || (gone.length < 2 && end <= HARD_SECS))) { gone.push(k); misses = 0; if (mode === 'stroll') strolled++; continue; }
    out.length = eta.length = mark.n; pos = mark.pos; t = mark.t;
    sim.splice(0, sim.length, ...mark.sim); simFound.clear(); for (const x of mark.found) simFound.add(x);
    if (mode !== 'stroll') misses++;
  }
  // The end: the banquet, and out by the gate.
  if (finale) go(finale);
  go(exitStop);
  // A far room that had to go (or a mystery's) stretches the visit to what the route takes, never past four minutes.
  const cap = Math.max(max, Math.min(240 + (opts.extra ?? 0), Math.ceil(t) + 12));
  return { stops: out.map(s => ({ ...s, at: { ...s.at } })), todo: nTodo, rooms: gone, fresh, est: t, max: opts.fit ? cap : max, eta };
}

/** A secret door's bit in TownRec.cx, with the far end of its passage: one found, both open. */
export function secretBits(f: Floor, k: number): number {
  const s = f.keep?.secrets[k];
  if (!s) return 0;
  return (1 << k) | (s.pass !== undefined && f.keep!.secrets[s.pass] ? 1 << s.pass : 0);
}
/** Open a secret door on a floor (the party found it), and the other end of its passage: a hidden door becomes floor, a locked one a door. */
export function openSecret(f: Floor, k: number) {
  const secs = f.keep?.secrets ?? [];
  for (const s of [secs[k], secs[secs[k]?.pass ?? -1]]) if (s) f.tiles[s.door.y * f.w + s.door.x] = s.lock ? T.Door : T.Floor;
}

// ---- talk ----------------------------------------------------------------------------------------

const RULER: Record<Personality, string[]> = {
  stern: ['You have the run of the keep. Break nothing. Wake nobody.', 'I hear you looked into every room last time. Good. I like thorough.', 'Speak plainly. My time is the kingdom’s time.', 'The roads are no safer for wishing. Be useful out there.', 'We keep the law here. See that you do too.', 'Rise. Kneeling wastes daylight.'],
  jovial: ['Explore! Poke about! If you find my other slipper, there is a reward.', 'Stay for the banquet. There is always a banquet.', 'Ha! Adventurers! Someone fetch more pie!', 'Welcome, welcome! Mind the dog, he eats boots.', 'You look hungry. Everyone looks hungry. Feast!', 'Tell me a story from the road, a true one, with monsters!'],
  scholarly: ['This keep has more rooms than its plans admit. I have counted. Twice.', 'If you find a door that is not on my map, mark it. Please. In ink.', 'Did you know this hall is older than the road outside?', 'Bring me any old map you find. Any at all.', 'Our library has a book on every monster. Mostly.', 'History is just the news, gone cold. Make some!'],
  warlike: ['Something growls in my cellars at night. Find it. Hit it.', 'The armory is yours to look at. LOOK at.', 'Show me those blades! Sharp? Good.', 'My knights spar at dawn. Join them, if you dare.', 'A good fight before breakfast settles the stomach.', 'Bring me a trophy from the wilds next time.'],
  anxious: ['If you see a pale lady in the gallery, do not tell me. I sleep badly enough.', 'Try every door. I would rather you found what is behind them than I did.', 'Did anyone follow you? No? Good. Good.', 'Check the crypt on your way, would you? It… creaks.', 'The walls are thick. Are they thick enough?', 'Stay a while. Safer with you about.'],
  dreamy: ['The castle hides things from me. It may show them to you. It likes new faces.', 'Follow the cat, if it lets you. It knows every secret here.', 'I dreamt of four travellers. And here you are.', 'Have you seen the view from the towers at dusk?', 'The stars said you’d come. They are rarely wrong.', 'Wander where you like. The castle likes visitors.'],
};
/** What a ruler says of their own castle, by its style (one audience in four). */
const RULER_STYLE: Record<CastleStyle, string[]> = {
  stone: ['Four sieges these walls have seen off. I mean them to see off a fifth.', 'My grandmother laid the east tower. With her own hands, to hear her tell it.'],
  sand: ['Drink before you speak. The desert takes the hasty first.', 'This court was built to hold the noon sun. Stand in it at midday, if you dare.'],
  ice: ['Warm yourselves. The ice is beautiful, and it does not care whether you live.', 'My throne has never thawed. Neither, they say, have I.'],
  elven: ['These halls were grown, not built. Tread softly. They remember feet.', 'The trees outside were saplings when this court was old.'],
  dark: ['You came into the black keep of your own will? Good. I like the bold.', 'Do not wander below the cellars. That is not a rule. It is advice.'],
  sea: ['Hear that? The tide, under the floor. It keeps better time than my clocks.', 'Every ship on this coast steers by my lamp. I have never let it go out.'],
};
export function rulerLine(p: Personality, h: number, style?: CastleStyle) {
  const l = style && (h >>> 7) % 4 === 0 ? RULER_STYLE[style] ?? RULER[p] : RULER[p] ?? RULER.stern;
  return l[(h >>> 0) % l.length];
}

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
/** The lines of one trade, as written ({c} the castle, {r} the ruler's title): castle-life.ts courtLine adds to them. */
export const sayLines = (say: Say): readonly string[] => LINES[say] ?? [];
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
