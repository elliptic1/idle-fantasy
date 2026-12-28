// Town and castle visits (design §2.11): the party splits up. The leader does the stops (NPCs,
// shop, inn, church, board, the audience); the other three wander off on small job-flavoured
// agendas of their own, then everyone meets at the gate and leaves together.
// Pure and seeded: the same floor, seed and party give the same visit. Cheap: a few BFS paths per
// companion per visit, a handful of numbers per frame.
import { pathTo, passable, T, type Cell, type Floor } from './interior';

/** What kind of hero this is, for picking an agenda (from the job's role and armour). */
export type Arche = 'fighter' | 'mage' | 'rogue' | 'healer';
export type Emote = '♪' | '!' | '?' | '…' | 'zzz';
/** Idle animations: sit on a bench, look around, nod along, pet a cat, or just stand. */
export type Pose = 'stand' | 'sit' | 'look' | 'nod' | 'pet';
/** A small discovery at an activity: a trinket (flavour), a few coins, or a rumour from someone nearby. */
export type FindKind = 'item' | 'gold' | 'rumour';

export interface Act {
  /** Where to stand (always a passable cell), and the thing being looked at (for facing). */
  at: Cell; face: Cell;
  pose: Pose; dur: number; emote?: Emote;
  /** Short phrase for toasts: "by the well", "at the weapon shop". */
  label: string;
  find?: FindKind;
  /** The NPC index this act is about (an elder, a villager to help), for rumours. */
  npc?: number;
  /** The town spot this act explores (Floor.spots index). */
  spot?: number;
}

export interface Mate {
  /** Hero slot (1..3; 0 is usually the leader). */
  i: number;
  x: number; y: number; cell: Cell; route: Cell[];
  acts: Act[]; k: number;
  /** Seconds left at the current act (or of a pause on the way); tiles per second. */
  t: number; pace: number;
  /** Walking, or doing something (an act index), or waiting at the gate. */
  state: 'walk' | 'act' | 'pause' | 'home';
  pose: Pose; emote: Emote | null; emoteT: number;
  /** -1 facing left, 1 facing right (sprites flip). */
  dir: number;
  /** Seeded stream for pauses on the way. */
  r: number;
}

/** A find (or rumour) that happened this frame, for the game to resolve into a toast. */
export interface FindEvent { mate: number; kind: FindKind; label: string; npc?: number }

const rng = (seed: number) => {
  let s = seed >>> 0 || 1;
  return () => { s = Math.imul(s ^ (s >>> 15), 0x2c1b3c6d); s = Math.imul(s ^ (s >>> 12), 0x297a2d39); s ^= s >>> 15; return (s >>> 0) / 4294967296; };
};

const near = (f: Floor, c: Cell, taken: Set<number>, from: Cell): Cell => {
  // The nearest free passable cell to c (c itself if it is), reachable from the gate.
  for (let r = 0; r <= 3; r++) {
    let best: Cell | null = null, bd = Infinity;
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      const x = c.x + dx, y = c.y + dy;
      if (!passable(f, x, y) || taken.has(y * f.w + x)) continue;
      const d = Math.abs(dx) + Math.abs(dy) + (dy < 0 ? 0.3 : 0);   // prefer standing in front (below)
      if (d < bd) { bd = d; best = { x, y }; }
    }
    if (best && (best.x === from.x && best.y === from.y || pathTo(f, from, best).length)) return best;
  }
  return { ...from };
};

interface Site { at: Cell; label: string; npc?: number; spot?: number }

type RoomRect = { x: number; y: number; w: number; h: number };
const roomHas = (r: RoomRect, c: Cell) => c.x >= r.x && c.x < r.x + r.w && c.y >= r.y && c.y < r.y + r.h;
/** The named castle room a cell is in (castles built with rooms; town-life.ts). */
function roomAt(f: Floor, x: number, y: number) { return f.rooms?.find(r => roomHas(r, { x, y })); }

// --- Towns: which heroes like which of the new venues, street features and people (town block) ---
const VENUE_SITES: Record<string, string[]> = {
  weapons: ['shop'], guild: ['shop', 'hall'], stable: ['shop', 'bench'], watch: ['shop'], carpenter: ['shop'], shipwright: ['shop', 'water'],
  magic: ['books'], mage: ['books', 'elder'], alchemist: ['books'], museum: ['books', 'hall'], school: ['books', 'elder'], cartographer: ['books', 'hall'],
  tavern: ['tavern'], bank: ['tavern'], jeweler: ['tavern', 'market'], fortune: ['tavern', 'books'], theatre: ['tavern', 'hall'], curios: ['tavern', 'market'],
  tailor: ['market'], bakery: ['market'], fishmonger: ['market', 'water'], butcher: ['market'], post: ['market', 'hall'], mill: ['market', 'hall'], warehouse: ['hall'],
  herbalist: ['church'], bathhouse: ['church', 'water'], crypt: ['church'], hall: ['hall', 'elder'], manor: ['hall'], lighthouse: ['hall', 'water'],
};
const FEATURE_SITES: Record<string, string[]> = {
  statue: ['hall', 'bench'], grave: ['church'], shrine: ['church'], bench: ['bench'], pond: ['water', 'bench'], stage: ['tavern'], bandstand: ['tavern'], maypole: ['hall'],
  stall: ['market'], cart: ['market'], notice: ['market'], cage: ['market'], ruin: ['hall', 'books'], telescope: ['books'], 'crystal-ball': ['books'], cauldron: ['books'],
  'bounty-board': ['shop'], trophy: ['shop'], beehive: ['bench'], signpost: ['hall'], 'dock-crane': ['water'], 'gallows-tree': ['hall'],
};
const ROLE_SITES: Record<string, string> = {
  elder: 'elder', bard: 'tavern', beggar: 'villager', urchin: 'villager', pilgrim: 'church', farmer: 'villager', fisher: 'water', sailor: 'tavern', child: 'villager', watchman: 'shop', gravedigger: 'church',
};

/** Interesting places on this floor, by kind. */
function sites(f: Floor, kind: 'town' | 'castle') {
  const s: Record<string, Site[]> = { shop: [], bench: [], water: [], books: [], elder: [], tavern: [], church: [], villager: [], market: [], hall: [] };
  const tile = (x: number, y: number) => f.tiles[y * f.w + x];
  if (kind === 'town' && f.spots) {
    // Procedural towns: activities happen at the spots worth finding, and with the townsfolk.
    const as: Record<string, string[]> = {
      armory: ['shop'], shop: ['shop', 'market'], inn: ['tavern'], church: ['church'], library: ['books'],
      well: ['water'], fountain: ['water', 'bench'], bridge: ['water', 'hall'], docks: ['water', 'hall'], garden: ['bench', 'hall'],
      market: ['market'], farm: ['market', 'hall'], castle: ['hall'], stairs: ['hall'], rooftop: ['hall'], cellar: ['hall'], attic: ['hall'], secret: ['hall'], lane: ['hall'],
    };
    f.spots.forEach((sp, k) => { for (const a of as[sp.kind] ?? ['hall']) s[a].push({ at: sp.at, label: sp.name, spot: k }); });
    s.shop.sort((a, b) => (/forge|anvil|iron|blade|armory/i.test(b.label) ? 1 : 0) - (/forge|anvil|iron|blade|armory/i.test(a.label) ? 1 : 0));
    f.npcs.forEach((n, i) => {
      if (n.role === 'villager') (/^(Old|Goodwife|Goodman|Farmer|Captain)/.test(n.name) ? s.elder : s.villager).push({ at: n.at, label: `with ${n.name}`, npc: i });
      if (n.role === 'sage') s.elder.push({ at: n.at, label: `with ${n.name}`, npc: i });
    });
    if (!s.elder.length && s.villager.length) s.elder.push(s.villager[0]);
    // The bigger towns (2026-12-25): each kind of hero has places of their own among the venues and the things in
    // the streets: fighters at the weapon shop, the guild and the stables; mages among books, potions and curios;
    // rogues where there is drink, money or a show; healers at the herbalist, the baths and the graves.
    for (const st of f.stops) {
      if (st.kind !== 'venue' || st.building === undefined) continue;
      const b = f.buildings?.[st.building];
      if (b) for (const a of VENUE_SITES[b.kind as string] ?? ['hall']) s[a].push({ at: st.at, label: b.name ? `at ${b.name}` : `at the ${b.kind}`, npc: st.npc });
    }
    for (const x of f.features ?? []) for (const a of FEATURE_SITES[x.kind] ?? []) s[a].push({ at: x.stand ?? x.at, label: `by ${x.name ?? `the ${x.kind.replace(/-/g, ' ')}`}` });
    f.npcs.forEach((n, i) => { const a = ROLE_SITES[n.role as string]; if (a) s[a].push({ at: n.at, label: `with ${n.name}`, npc: i }); });
    if (!s.bench.length) for (let y = 1; y < f.h - 1; y++) for (let x = 1; x < f.w - 1; x++) if (f.tiles[y * f.w + x] === T.Tree && (x + y) % 3 === 0) s.bench.push({ at: { x, y }, label: 'on a bench under a tree' });
  } else if (kind === 'town') {
    for (const b of f.buildings ?? []) {
      if (b.kind === 'shop') s.shop.push({ at: b.door, label: 'at the weapon shop' });
      if (b.kind === 'inn') s.tavern.push({ at: b.door, label: 'at the tavern' });
      if (b.kind === 'church') s.church.push({ at: b.door, label: 'at the church' });
      if (b.kind === 'house') s.books.push({ at: b.door, label: 'at the old library' });
    }
    f.npcs.forEach((n, i) => {
      if (n.role !== 'villager') return;
      (/^(Old|Goodwife|Farmer|Captain)/.test(n.name) ? s.elder : s.villager).push({ at: n.at, label: `with ${n.name}`, npc: i });
    });
    if (!s.elder.length && s.villager.length) s.elder.push(s.villager[0]);
    for (let y = 1; y < f.h - 1; y++) for (let x = 1; x < f.w - 1; x++) {
      const t = tile(x, y);
      if (t === T.Tree && (x * 7 + y * 3) % 2 === 0) s.bench.push({ at: { x, y }, label: 'on a bench under a tree' });
      if (t === T.Hazard && passable(f, x, y + 1)) s.water.push({ at: { x, y }, label: f.w > 20 && x > f.w - 5 ? 'down by the pier' : 'by the well' });
      if (t === T.Road && [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dy]) => tile(x + dx, y + dy) === T.Road).length >= 3) s.market.push({ at: { x, y }, label: 'at the market' });
      if (t === T.Board) s.market.push({ at: { x, y }, label: 'by the notice board' });
    }
  } else {
    f.npcs.forEach((n, i) => {
      if (n.role === 'smith') s.shop.push({ at: n.at, label: `in the armory with ${n.name}`, npc: i });
      if (n.role === 'merchant') s.tavern.push({ at: n.at, label: `haggling with ${n.name}`, npc: i });
      if (n.role === 'sage') { s.books.push({ at: n.at, label: 'in the trial hall', npc: i }); s.elder.push({ at: n.at, label: `with ${n.name}`, npc: i }); }
      if (n.role === 'guard' && n.at.y > f.h / 2) s.villager.push({ at: n.at, label: `with ${n.name} at the gate`, npc: i });
    });
    for (let y = 1; y < f.h - 1; y++) for (let x = 1; x < f.w - 1; x++) {
      const t = tile(x, y);
      if (t === T.Pillar) s.bench.push({ at: { x, y }, label: 'by the great hall pillars' });
      if (t === T.Hazard) s.water.push({ at: { x, y }, label: 'by the courtyard fountain' });
      if (t === T.Altar) s.church.push({ at: { x, y }, label: 'in the chapel' });
      const room = roomAt(f, x, y);
      if (room) {
        // The grand castle (town-life.ts rooms): the yard, the banquet hall, the library and armory.
        if (t === T.Floor && room.kind === 'courtyard' && (x + y * 3) % 7 === 0) s.market.push({ at: { x, y }, label: 'in the courtyard' });
        if (t === T.Floor && room.kind === 'hall' && (x + y) % 5 === 0) s.hall.push({ at: { x, y }, label: 'at the banquet' });
        if (t === T.Floor && room.kind === 'library' && (x + y) % 3 === 0) s.books.push({ at: { x, y }, label: 'among the castle books' });
        if (t === T.Floor && room.kind === 'treasury' && (x + y) % 4 === 0) s.hall.push({ at: { x, y }, label: 'peeking at the treasury' });
        continue;
      }
      if (t === T.Floor && y > 18 && y < 25 && (x === 6 || x === 16)) s.market.push({ at: { x, y }, label: 'in the courtyard' });
      if (t === T.Floor && y >= 9 && y <= 16 && x >= 6 && x <= 16 && (x + y) % 5 === 0) s.hall.push({ at: { x, y }, label: 'in the great hall' });
    }
  }
  return s;
}

/** The agenda each kind of hero picks from (first match with a site wins per slot), then anyone's. */
const AGENDA: Record<Arche, [string, Pose, Emote | undefined][][]> = {
  fighter: [[['shop', 'look', '!']], [['bench', 'sit', 'zzz'], ['water', 'sit', '…']]],
  mage: [[['books', 'look', '?'], ['water', 'look', '…']], [['elder', 'nod', '…']]],
  rogue: [[['tavern', 'nod', '♪'], ['cat', 'pet', '♪']], [['market', 'look', '?']]],
  healer: [[['church', 'nod', '…'], ['villager', 'nod', '!']], [['water', 'stand', '♪']]],
};
const ANYONE: [string, Pose, Emote | undefined][] = [['market', 'look', '?'], ['water', 'stand', '♪'], ['idle', 'look', undefined], ['hall', 'look', '?'], ['bench', 'sit', 'zzz'], ['cat', 'pet', '♪']];

/**
 * Plan a visit: each companion (every hero but the leader) gets 3-5 activities. `seed` should
 * differ per visit (world seed, place, visit time) so visits vary but replay identically.
 */
export function planVisit(f: Floor, kind: 'town' | 'castle', seed: number, arches: Arche[], leader: number, explored: (spot: number) => boolean = () => false): Mate[] {
  const all = sites(f, kind);
  const taken = new Set<number>();
  const start = f.start;
  const out: Mate[] = [];
  const freeCells: Cell[] = [];
  /** Spots someone is already going to (so the companions spread over the districts). */
  const claimed = new Set<number>();
  // In a castle the throne room is the leader's (the audience); companions keep to the other halls.
  const throneRoom = f.rooms?.find(r => r.kind === 'throne');
  const throne = (c: Cell) => kind === 'castle' && (throneRoom ? roomHas(throneRoom, c) : c.x >= 7 && c.x <= 15 && c.y <= 8);
  for (let y = 1; y < f.h - 1; y++) for (let x = 1; x < f.w - 1; x++) if (passable(f, x, y) && f.tiles[y * f.w + x] !== T.Up && !throne({ x, y })) freeCells.push({ x, y });
  arches.forEach((a, i) => {
    if (i === leader) return;
    const r = rng(seed ^ Math.imul(i + 1, 0x9e3779b1));
    const acts: Act[] = [];
    const used = new Set<string>();
    const add = (kindName: string, pose: Pose, emote: Emote | undefined) => {
      let site: Site | undefined;
      if (kindName === 'cat' || kindName === 'idle') {
        if (!freeCells.length) return false;
        const c = freeCells[Math.floor(r() * freeCells.length)];
        site = { at: c, label: kindName === 'cat' ? 'petting a stray cat' : 'taking in the sights' };
      } else {
        let list = all[kindName]?.filter(x => !used.has(`${x.at.x},${x.at.y}`) && !throne(x.at) && (x.spot === undefined || !claimed.has(x.spot))) ?? [];
        // Somewhere new beats somewhere seen.
        const fresh = list.filter(x => x.spot !== undefined && !explored(x.spot));
        if (fresh.length) list = fresh;
        if (!list.length) return false;
        // A big town has many of each: one of the four nearest to where this hero was last, not one across the map.
        if (list.length > 4) {
          const from = acts[acts.length - 1]?.at ?? start, far = (x: Site) => Math.abs(x.at.x - from.x) + Math.abs(x.at.y - from.y);
          const first = list[0];
          list = list.slice().sort((p, q) => far(p) - far(q)).slice(0, 4);
          if (kindName === 'shop' && first.spot !== undefined && !list.includes(first)) list.unshift(first);
          else if (kindName === 'shop') list.sort((p, q) => (q === first ? 1 : 0) - (p === first ? 1 : 0));
        }
        site = kindName === 'shop' && list[0].spot !== undefined ? list[0] : list[Math.floor(r() * list.length)];
      }
      used.add(`${site.at.x},${site.at.y}`);
      const at = near(f, site.at, taken, start);
      taken.add(at.y * f.w + at.x);
      const roll = r();
      const find: FindKind | undefined = roll < 0.12 ? 'item' : roll < 0.2 ? 'gold' : roll < 0.34 && site.npc !== undefined ? 'rumour' : undefined;
      acts.push({ at, face: site.at, pose, emote, label: site.label, dur: 4 + r() * 6, find, npc: site.npc, spot: site.spot });
      if (site.spot !== undefined) claimed.add(site.spot);
      return true;
    };
    for (const slot of AGENDA[a]) {
      // Shuffle the alternatives so a mage is sometimes at the well and sometimes the library.
      const opts = slot.slice().sort(() => r() - 0.5);
      opts.some(o => add(...o));
    }
    // Then explore: up to three unfound spots nobody has claimed (each companion heads for other districts).
    if (f.spots) {
      const open = f.spots.map((sp, k) => ({ sp, k })).filter(o => !explored(o.k) && !claimed.has(o.k) && !throne(o.sp.at));
      const last = acts[acts.length - 1]?.at ?? start;
      open.sort((a, b) => (Math.abs(a.sp.at.x - last.x) + Math.abs(a.sp.at.y - last.y)) - (Math.abs(b.sp.at.x - last.x) + Math.abs(b.sp.at.y - last.y)));
      // Each companion starts its search from a different part of the list (spreads them out).
      const off = out.length * 2;
      for (let j = 0; j < 3 && j < open.length; j++) {
        const o = open[(j + off) % open.length];
        if (claimed.has(o.k)) continue;
        const at = near(f, o.sp.at, taken, start);
        taken.add(at.y * f.w + at.x);
        claimed.add(o.k);
        acts.push({ at, face: o.sp.at, pose: 'look', emote: r() < 0.5 ? '?' : '!', label: o.sp.name, dur: 2.5 + r() * 3, spot: o.k });
      }
    }
    for (let n = 0, tries = 0; acts.length < 3 + Math.floor(r() * 3) && tries < 12; tries++) n += add(...ANYONE[Math.floor(r() * ANYONE.length)]) ? 1 : 0;
    const st = { ...start };
    out.push({
      i, x: st.x, y: st.y, cell: st, route: [], acts, k: -1, t: 0.3 + i * 0.35 + r() * 0.4,
      pace: 2.3 + r() * 1.1, state: 'pause', pose: 'look', emote: null, emoteT: 0, dir: r() < 0.5 ? -1 : 1, r: Math.floor(r() * 2 ** 31),
    });
  });
  return out;
}

/** Where companions wait at the gate: beside and just inside of it (never on the gate tile itself). */
export function gateSpots(f: Floor, n: number): Cell[] {
  const g = f.up, out: Cell[] = [], taken = new Set<number>([g.y * f.w + g.x]);
  for (const [dx, dy] of [[-1, -1], [1, -1], [0, -1], [-1, -2], [1, -2], [0, -2], [-2, -1], [2, -1], [-1, 0], [1, 0]]) {
    const x = g.x + dx, y = g.y + dy;
    if (out.length >= n) break;
    if (passable(f, x, y) && !taken.has(y * f.w + x)) { out.push({ x, y }); taken.add(y * f.w + x); }
  }
  while (out.length < n) out.push({ ...f.start });
  return out;
}

/** Send everyone to the gate (the visit is over). */
export function regroup(f: Floor, mates: Mate[]) {
  const spots = gateSpots(f, mates.length);
  mates.forEach((m, j) => {
    m.acts = [{ at: spots[j], face: { x: f.up.x, y: f.up.y - 4 }, pose: 'stand', dur: 1e9, label: 'at the gate' }];
    m.k = -1; m.t = 0.15 * j; m.state = 'pause'; m.route = []; m.emote = null;
  });
}

/**
 * Towns (the bigger maps): one companion sets off for their gate spot, a little before the visit ends, so nobody
 * keeps the party waiting at the gate. Seconds they will need (a generous guess from the straight-line way).
 */
export function callHome(f: Floor, mates: Mate[], j: number) {
  const m = mates[j], spot = gateSpots(f, mates.length)[j];
  if (!m || !spot) return;
  m.acts = [{ at: spot, face: { x: f.up.x, y: f.up.y - 4 }, pose: 'stand', dur: 1e9, label: 'at the gate' }];
  m.k = -1; m.t = 0; m.state = 'pause'; m.route = []; m.emote = null;
}
/** Everyone comes to one place and sits down there (the night at the inn). */
export function gatherAt(f: Floor, mates: Mate[], at: Cell) {
  const taken = new Set([at.y * f.w + at.x]);
  for (const m of mates) {
    const spot = near(f, at, taken, f.start);
    taken.add(spot.y * f.w + spot.x);
    m.acts = [{ at: spot, face: at, pose: 'sit', emote: 'zzz', dur: 60, label: 'at the inn' }];
    m.k = -1; m.t = 0; m.state = 'pause'; m.route = []; m.emote = null;
  }
}
export const homeSecs = (f: Floor, m: Mate) => (Math.abs(m.x - f.up.x) + Math.abs(m.y - f.up.y)) * 1.35 / m.pace + 1;

/** True when everyone is standing at their gate spot. */
export const allHome = (mates: Mate[]) => mates.every(m => m.state === 'home');

/** Advance the companions by dt. Returns the finds that happened (at most one per companion). */
export function stepMates(f: Floor, mates: Mate[], dt: number, out: FindEvent[] = []): FindEvent[] {
  for (const m of mates) {
    if (m.emote && (m.emoteT -= dt) <= 0) m.emote = null;
    if (m.state === 'home') continue;
    if (m.state === 'act' || m.state === 'pause') {
      if ((m.t -= dt) > 0) {
        if (m.state === 'act' && m.pose === 'look' && Math.floor((m.t + dt) / 1.1) !== Math.floor(m.t / 1.1)) m.dir = -m.dir;
        // The emote comes back now and then while the activity lasts.
        const a = m.acts[m.k];
        if (m.state === 'act' && a?.emote && !m.emote && Math.floor((m.t + dt) / 3.5) !== Math.floor(m.t / 3.5)) { m.emote = a.emote; m.emoteT = 1.8; }
        continue;
      }
      if (m.state === 'act' || m.route.length === 0) {
        // On to the next activity (looping back to the first when the list runs out).
        if (!m.acts.length) { m.state = 'home'; continue; }
        m.k = (m.k + 1) % m.acts.length;
        const a = m.acts[m.k];
        m.route = a.at.x === m.cell.x && a.at.y === m.cell.y ? [] : pathTo(f, m.cell, a.at);
      }
      m.state = 'walk'; m.pose = 'stand';
    }
    // Walking: along the route at this hero's own pace, now and then pausing to look around.
    let step = m.pace * dt;
    while (step > 0 && m.route.length) {
      const n = m.route[0];
      const dx = n.x - m.x, dy = n.y - m.y, d = Math.hypot(dx, dy);
      if (Math.abs(dx) > 0.01) m.dir = dx < 0 ? -1 : 1;
      if (d <= step) {
        m.x = n.x; m.y = n.y; step -= d; m.cell = n; m.route.shift();
        m.r = (Math.imul(m.r ^ (m.r >>> 13), 0x5bd1e995) ^ 0x2545f491) >>> 0;
        if (m.route.length > 2 && m.r % 41 === 0) { m.state = 'pause'; m.t = 0.5 + (m.r % 7) / 10; m.pose = 'look'; break; }
      } else { m.x += dx / d * step; m.y += dy / d * step; step = 0; }
    }
    if (m.state === 'walk' && !m.route.length) {
      const a = m.acts[m.k];
      if (!a) { m.state = 'pause'; m.t = 1; continue; }
      m.x = a.at.x; m.y = a.at.y; m.cell = { ...a.at };
      m.state = a.dur > 1e8 ? 'home' : 'act';
      m.t = a.dur; m.pose = a.pose;
      if (a.face.x !== a.at.x) m.dir = a.face.x < a.at.x ? -1 : 1;
      if (a.emote) { m.emote = a.emote; m.emoteT = a.pose === 'sit' ? a.dur : 2.4; }
      if (a.find) {
        out.push({ mate: m.i, kind: a.find, label: a.label, npc: a.npc });
        a.find = undefined;   // once per visit
        m.emote = '!'; m.emoteT = 1.6;
      }
    }
  }
  return out;
}

/** The archetype for a job, from its armour class and weapon (jobs/data.ts). */
export function archeOf(job: { name: string; armorClass?: string; weapon?: string }): Arche {
  if (job.name === 'White Mage') return 'healer';
  if (job.armorClass === 'robe') return 'mage';
  if (job.armorClass === 'light' && job.weapon === 'dagger') return 'rogue';
  if (job.name === 'Monk' || job.name === 'Red Mage') return job.name === 'Monk' ? 'fighter' : 'mage';
  return job.armorClass === 'light' ? 'rogue' : 'fighter';
}
