// Fog of war, journal and found-places bookkeeping (design §5). Pure data: no DOM.
import type { MappedPlace } from './area-map';
import type { ShipSave, VoyageSave } from './ports';
import type { TownDay, TownRec } from './town-life';
import { BLOCKED, CHUNK, chunkKey, dread, offset, REGION_COUNT, regionAt, Tile, WATER, type PoiKind } from './gen';
import { angle, fromFace, RADIUS, tileOf, type V3 } from './sphere';
import type { ExploreState } from './exploremode';
import type { VehicleId, Vehicles } from './water';

export interface JournalEntry { id: string; kind: PoiKind; name: string; region: number; p: V3; at: number }
export interface WorldSave {
  p: V3; f: V3; pole?: V3;
  /** [level-gap] When the "outgrown this area" nudge last showed (ms) and in which region (level-gap.ts hintDue). */
  gapHintAt?: number; gapHintZone?: number;
  /** chunkKey -> base64 of a 33-byte record: seen, water, blocked, dread masks (8 bytes each) + palette. */
  fog?: Record<string, string>;
  journal?: JournalEntry[];
  /** Rumours companions heard in towns and castles (newest last, at most 8). */
  rumours?: { text: string; who: string; place: string; at: number }[];
  /** World generation (rev 7 = the big planet and the place catalog); older worlds are re-laid on load. */
  gen?: number;
  /** 1 once journal landmark names follow gen.ts landmarkName (2026-12-10). */
  lmNames?: number;
  /** 1 once the save was settled on the tidied coasts (coast.ts, migrate.ts settleCoast). */
  coast?: 1;
  /** Set when an older world was re-laid as rev 7 (cleared once the player has been told). */
  relaid?: number;
  /** Catalog places heard of but not yet reached (place ids, places.ts), newest last. */
  rumored?: string[];
  /** Landmarks and springs named by the maps found inside landmarks (area-map.ts), newest last. */
  mapped?: MappedPlace[];
  /** Maps read inside landmarks while the app was away (offline.ts), their places still to be put on the Map: world.ts readAhead. */
  mapsDue?: { id: string; name: string; region: number; p: V3 }[];
  /** "Walk there": the place the party is travelling to (place id or journal id) and where it is. */
  /** `hold`: a boss door (main story): arriving parks the party there, safe, until the player comes. */
  /** `vehicle`: a maker's town (main story, vehicle-quests.ts): arriving there plays the talk and reveal. */
  /** A ground tap in flight pauses the route for a short walk after touchdown. */
  /** `stop`: a stop tapped in flight, `seconds` of exploring before flying `onward`; `walk`: seconds left to get to the tapped place on foot first (gone once there). */
  /** `back`: the walk a tapped place interrupted, taken up again after it (side-trip.ts); `exploring`: on such a walk, the area it was exploring. */
  dest?: { back?: NonNullable<WorldSave['dest']>; exploring?: WorldSave['explore']; stop?: { seconds: number; walk?: number; onward: NonNullable<WorldSave['dest']> }; id: string; name: string; p: V3; story?: boolean; hold?: boolean; armory?: number; vehicle?: VehicleId; then?: { id: string; name: string; p: V3; hold?: boolean; armory?: number; vehicle?: VehicleId }[] };
  /** Stops of a chained walk reached while away (place ids), credited by the quest engine on the next open. */
  reached?: string[];
  /** Sampled path of the party (every ~2,000 tiles, newest last), drawn on the Map. */
  trail?: V3[];
  /** POI id -> last resolved time (ms). */
  found?: Record<string, number>;
  shards?: number;
  tutorial?: number;
  /** Recent party wipes (ms, newest last, at most 6) and party power at the last one (design §4.5). */
  wipes?: number[];
  farmPower?: number;
  /** Farm mode: stay near the camp until the party gets stronger. */
  farm?: boolean;
  /** Where the party last regrouped after a wipe. */
  camp?: V3;
  /**
   * Globe fog of war (2026-12-10): the regions the party has set foot in, as a base64 bitset of
   * REGION_COUNT bits. The World Map clears the clouds over them. Older saves derive it on load
   * from the fog, journal and trail.
   */
  regions?: string;
  /** Castle camps unlocked as checkpoints (camps.ts ids; Hearth Camp always first). */
  camps?: string[];
  /** The castle camp the party last rested at or woke at (Emergency escape goes there). */
  lastCamp?: string;
  /** Fairy springs / oases (springs.ts): id -> when last used (ms), for their refill time. */
  springs?: Record<string, number>;
  /** Overworld chests at places and stashes (chestSites.ts): site id -> when its chest was opened (ms). */
  siteChests?: Record<string, number>;
  /** Explore mode (2026-12-10): the area the party is roaming (or resting in, once explored). */
  explore?: ExploreState;
  /** Interior progress by POI id (design §2.10): deepest floor, opened-chest bits per floor, mini-boss, cleared time, last offer day. */
  interiors?: Record<string, InteriorProgress>;
  /** Town life (town-life.ts): today's rewarded town activities and finds (all towns), and the inn's rest buff (epoch ms). */
  townDay?: TownDay; rested?: number;
  /** The title of the last quest step finished inside a place (town chatter and the crier mention it). */
  lastQuest?: string;
  /** Set while the party is inside a castle or dungeon, so a reload resumes there. */
  inside?: { id: string; kind: PoiKind; name: string; region: number; p: V3; floor: number; entry: { p: V3; f: V3 }; /** A town with a lot still to see (town-tour.ts): the party goes back in. */ stay?: 1 };
  /**
   * A landmark the party was inside of, its aim not reached yet, when the app went away (landmark-interior.ts):
   * time away finishes the visit (offline.ts), a short break and the party walks straight back in (world.ts).
   */
  hall?: { id: string; kind: PoiKind; name: string; region: number; p: V3; /** Finished while away: in the journal, its reward still to be paid. */ due?: 1 };
  /** A landmark claimed inside, its toast still to be shown: on the way out, or on return if the app went first. */
  hallTold?: { title: string; detail: string };
  /**
   * Seconds away (the app closed) spent inside a dungeon, not yet played: the offline walk adds them
   * (it never walks from inside), the next start plays them live (main.ts catchUpDungeon). Away
   * rewards for that time are paid as usual; the boss and the way out come on top.
   */
  insideAway?: number;
  /** [fieldtap] When a wayside traveller last gave the party a gift (ms). */
  npcGift?: number;
  /** Water traversal (2026-12-11, water.ts): the canoe, ship and airship the party has been given. */
  vehicles?: Vehicles;
  /** In the air (the airship): where it is flying to, the landing (clear ground, airship.ts) and the
   *  waypoints round the storms, so a reload flies on. */
  flight?: { to: V3; name: string; land?: V3; route?: V3[] };
  /** Where the airship is parked (airship.ts): it stays there until the party walks back and boards.
   *  Absent while it flies, and before it is given. */
  airship?: { p: V3 };
  /** Where the ship is docked (ports.ts, 2026-12-15): a harbour id (or 'anchor') and its dock spot. It stays
   *  there until the party walks back and boards. Absent while at sea, and before it is given (an old save
   *  that has it is docked at the harbour nearest the party on its first open). */
  ship?: ShipSave;
  /** At sea in the ship: the harbour it set out from, the one it sails to and the waypoints left, so a reload sails on. */
  voyage?: VoyageSave;
}
/** Town life (town-life.ts TownRec): reputation, activities, secrets, the tavern, castle titles and errands. */
export interface InteriorProgress extends TownRec { f: number; c: number[]; m?: 1; b?: number; o?: number; bought?: number; at: number; /** Town: day the hidden find was taken. */ h?: number;
  /** Town exploration: found spots (bitmask), how many there are, full-exploration reward taken. */ x?: number; xn?: number; xr?: 1;
  /** Spots past the 30th (spotFound): 30 bits per entry. The layout revision the finds belong to (interior.ts LAYOUT_REV). */ xw?: number[]; lv?: number;
  /** World rev 7: day a villager here last told of a new place. */ r?: number;
  /** Inside a landmark not claimed yet (landmark-interior.ts): the rooms looked into (bits). Dropped once it is claimed. */ hr?: number;
  /** The Starforge (starforge-interior.ts): captains beaten (a bit per hall), sights seen (bits per hall); once the Heart is beaten (`b`), the day of the latest round and whether its echo is beaten. */ mf?: number; lk?: number[]; rd?: number; rb?: 1 }
export const INTERIOR_CAP = 300;

/** Bits per number in a save's wide bitmask (spots, a town's or castle's chests). */
export const WORD_BITS = 30;
const word = (i: number) => Math.floor(i / WORD_BITS), bit = (i: number) => 1 << (i % WORD_BITS);
/** Has spot i of this town or castle been found? (Any number of spots: `x` holds the first 30, `xw` the rest.) */
export const spotFound = (r: Pick<InteriorProgress, 'x' | 'xw'>, i: number) => i >= 0 && ((i < WORD_BITS ? r.x ?? 0 : r.xw?.[word(i) - 1] ?? 0) & bit(i)) !== 0;
export function markSpot(r: Pick<InteriorProgress, 'x' | 'xw'>, i: number) {
  if (i < 0) return;
  if (i < WORD_BITS) { r.x = (r.x ?? 0) | bit(i); return; }
  const w = r.xw ??= [], k = word(i) - 1;
  while (w.length <= k) w.push(0);
  w[k] |= bit(i);
}
/** How many spots are found. */
export const spotsFound = (r: Pick<InteriorProgress, 'x' | 'xw'>) => [r.x ?? 0, ...(r.xw ?? [])].reduce((n, v) => { for (v >>>= 0; v; v &= v - 1) n++; return n; }, 0);
/**
 * Chest i of a one-floor place (a town, a castle) taken? Such a place has no deeper floors, so `c[1]`, `c[2]`...
 * carry its chests past the 30th. (Dungeons keep one number per floor: c[floor].)
 */
export const chestTaken = (r: Pick<InteriorProgress, 'c'>, i: number) => i >= 0 && ((r.c[word(i)] ?? 0) & bit(i)) !== 0;
export function takeChest(r: Pick<InteriorProgress, 'c'>, i: number) {
  if (i < 0) return;
  const k = word(i);
  while (r.c.length <= k) r.c.push(0);
  r.c[k] = (r.c[k] ?? 0) | bit(i);
}
/**
 * A town or castle whose layout changed since the party's finds were saved (LAYOUT_REV): the finds are forgotten,
 * since their numbers now mean other places. Reputation, titles and the days things were last done stay.
 * Returns true when it reset.
 */
export function resetLayout(r: InteriorProgress, rev: number): boolean {
  if ((r.lv ?? 1) === rev) return false;
  r.lv = rev;
  delete r.x; delete r.xw; delete r.xn; delete r.xr; delete r.s; delete r.cx; delete r.cv;
  // Town venues seen (town-venues.ts): numbered by the old layout's buildings, features and people.
  delete r.vb; delete r.vf; delete r.vn;
  delete r.my; delete r.fw; delete r.ra;   // castle life: mystery steps, features seen and rooms toured index the old layout too
  r.c = [];
  return true;
}

/** Progress record for an interior, created on first use; the oldest records drop past INTERIOR_CAP. */
export function interiorProgress(w: WorldSave, id: string, now = Date.now()): InteriorProgress {
  const all = w.interiors ??= {};
  let r = all[id];
  if (!r) {
    r = all[id] = { f: 0, c: [], at: now };
    const ids = Object.keys(all);
    if (ids.length > INTERIOR_CAP) {
      ids.sort((a, b) => all[a].at - all[b].at);
      for (const k of ids.slice(0, ids.length - INTERIOR_CAP)) if (k !== id) delete all[k];
    }
  }
  r.at = now;
  return r;
}

export const REC = 33;
export const FOG_CAP = 8000;
export const JOURNAL_CAP = 500;
export const FOUND_CAP = 4000;
export const SHARD_CAP = 25;
export const REVEAL_RADIUS = 10;

const enc = (b: Uint8Array) => btoa(String.fromCharCode(...b));
const dec = (s: string) => {
  try {
    const bin = atob(s);
    if (bin.length !== REC) return null;
    return Uint8Array.from(bin, c => c.charCodeAt(0));
  } catch { return null; }
};

/** lava: a lava cell (recorded as water and blocked together, which no other tile is: older saves read the same). */
export interface CellInfo { seen: boolean; water: boolean; blocked: boolean; dread: boolean; palette: number; lava: boolean }
export interface TileSource { tileAt(p: V3): number; paletteAt(p: V3): number }

export class Explorer {
  private recs = new Map<string, Uint8Array>();
  cellsSeen = 0;

  /** Regions the party has been in (bitset, see WorldSave.regions); `regionsVersion` bumps on change. */
  private regionBits: Uint8Array = new Uint8Array(Math.ceil(REGION_COUNT / 8));
  regionsVersion = 0;
  private regionCheckedAt: V3 | null = null;

  constructor(readonly seed: number, readonly save: WorldSave) {
    save.fog ??= {};
    save.journal ??= [];
    save.found ??= {};
    save.shards ??= 0;
    save.tutorial ??= 0;
    for (const [k, v] of Object.entries(save.fog)) {
      const r = dec(v);
      if (r) { this.recs.set(k, r); this.cellsSeen += popcount(r, 0); } else delete save.fog[k];
    }
    this.loadRegions();
  }

  /** Read the visited-region bitset, or derive it for a save from before the globe fog. */
  private loadRegions() {
    const bits = this.save.regions ? decBits(this.save.regions, this.regionBits.length) : null;
    if (bits) { this.regionBits = bits; return; }
    // Derive: every journal place, every trail sample, every fog chunk, and where the party stands.
    const seen = new Set<number>();
    try {
      for (const j of this.save.journal ?? []) if (j.region >= 0 && j.region < REGION_COUNT) seen.add(j.region);
      const pts: V3[] = [...(this.save.trail ?? [])];
      if (Array.isArray(this.save.p)) pts.push(this.save.p);
      for (const k of this.recs.keys()) {
        const [f, cx, cy] = k.split(':').map(Number);
        if (f >= 0 && f < 6) pts.push(fromFace(f, (cx + 0.5) * CHUNK, (cy + 0.5) * CHUNK));
      }
      // Fog chunks crowd together: one lookup per ~1,000 tiles is plenty.
      const done: V3[] = [];
      for (const p of pts) {
        if (done.some(q => angle(p, q) * RADIUS < 1000)) continue;
        done.push(p);
        seen.add(regionAt(this.seed, p));
      }
    } catch { /* a broken save keeps whatever was found */ }
    for (const id of seen) this.regionBits[id >> 3] |= 1 << (id & 7);
    this.save.regions = encBits(this.regionBits);
    this.regionsVersion++;
  }

  /** Has the party been in region `id`? */
  regionSeen(id: number) { return id >= 0 && id < REGION_COUNT && !!(this.regionBits[id >> 3] & (1 << (id & 7))); }
  /** Mark region `id` as visited. Returns true if it is new. */
  markRegion(id: number) {
    if (id < 0 || id >= REGION_COUNT || this.regionSeen(id)) return false;
    this.regionBits[id >> 3] |= 1 << (id & 7);
    this.save.regions = encBits(this.regionBits);
    this.regionsVersion++;
    return true;
  }
  /** How many regions the party has been in. */
  get regionCount() { let n = 0; for (const b of this.regionBits) { let v = b; while (v) { n += v & 1; v >>= 1; } } return n; }

  get journal() { return this.save.journal!; }
  get found() { return this.save.found!; }
  get shards() { return this.save.shards!; }

  /** Reveal cells within REVEAL_RADIUS of p. Returns the number of newly seen cells. */
  reveal(p: V3, src: TileSource) {
    // The globe fog: note the region underfoot every few hundred tiles (regions are ~40,000 across).
    if (!this.regionCheckedAt || angle(this.regionCheckedAt, p) * RADIUS > 300) {
      this.regionCheckedAt = p;
      try { this.markRegion(regionAt(this.seed, p)); } catch { /* planet not ready: next time */ }
    }
    let fresh = 0;
    const touched = new Set<string>();
    for (let dy = -REVEAL_RADIUS; dy <= REVEAL_RADIUS; dy += 2) {
      for (let dx = -REVEAL_RADIUS; dx <= REVEAL_RADIUS; dx += 2) {
        if (dx * dx + dy * dy > REVEAL_RADIUS * REVEAL_RADIUS) continue;
        const q = offset(p, dx, dy);
        const t = tileOf(q);
        const key = chunkKey(t.face, Math.floor(t.i / CHUNK), Math.floor(t.j / CHUNK));
        const bit = ((t.j % CHUNK) >> 2) * 8 + ((t.i % CHUNK) >> 2);
        let r = this.recs.get(key);
        if (!r) { r = new Uint8Array(REC); r[32] = src.paletteAt(q); this.recs.set(key, r); }
        const byte = bit >> 3, mask = 1 << (bit & 7);
        if (r[byte] & mask) continue;
        const tile = src.tileAt(q);
        r[byte] |= mask;
        if (WATER[tile] || tile === Tile.Lava) r[8 + byte] |= mask;
        if (BLOCKED[tile]) r[16 + byte] |= mask;
        if (dread(this.seed, q) > 0.3) r[24 + byte] |= mask;
        fresh++;
        touched.add(key);
      }
    }
    for (const key of touched) {
      // Re-insert to keep the most recently touched chunks at the end (oldest dropped first).
      delete this.save.fog![key];
      this.save.fog![key] = enc(this.recs.get(key)!);
    }
    this.cellsSeen += fresh;
    const keys = Object.keys(this.save.fog!);
    for (let k = 0; k < keys.length - FOG_CAP; k++) {
      this.cellsSeen -= popcount(this.recs.get(keys[k])!, 0);
      this.recs.delete(keys[k]);
      delete this.save.fog![keys[k]];
    }
    return fresh;
  }

  /** True if the party has seen any of the 32x32-tile chunk holding tile (i, j). */
  chunkSeen(face: number, i: number, j: number) { return this.recs.has(chunkKey(face, Math.floor(i / CHUNK), Math.floor(j / CHUNK))); }

  cell(face: number, i: number, j: number): CellInfo | null {
    const r = this.recs.get(chunkKey(face, Math.floor(i / CHUNK), Math.floor(j / CHUNK)));
    if (!r) return null;
    const b = ((j % CHUNK) >> 2) * 8 + ((i % CHUNK) >> 2);
    const byte = b >> 3, mask = 1 << (b & 7);
    if (!(r[byte] & mask)) return null;
    const wet = !!(r[8 + byte] & mask), rock = !!(r[16 + byte] & mask);
    return { seen: true, water: wet && !rock, blocked: rock, dread: !!(r[24 + byte] & mask), palette: r[32], lava: wet && rock };
  }

  /** Record a place in the journal (once). Returns true if it is new. */
  record(e: JournalEntry) {
    const j = this.journal;
    if (j.some(x => x.id === e.id)) return false;
    j.unshift({ ...e, p: e.p.map(v => Math.round(v * 1e7) / 1e7) as V3 });
    if (j.length > JOURNAL_CAP) j.length = JOURNAL_CAP;
    return true;
  }

  known(id: string) { return this.journal.some(x => x.id === id); }

  /** Heard of (rumoured) but not reached. */
  rumored(id: string) { return (this.save.rumored ?? []).includes(id); }
  /** Known at all: reached, or heard of. */
  knows(id: string) { return this.known(id) || this.rumored(id); }
  /** Note a rumoured place. Returns true if it was news. */
  addRumour(id: string) {
    if (this.knows(id)) return false;
    (this.save.rumored ??= []).push(id);
    // Full: places since reached go first, then the oldest gossip about chart places (`face:cx:cy:k`, not on the Map).
    const r = this.save.rumored;
    while (r.length > 400) {
      let k = r.findIndex(x => this.known(x));
      if (k < 0) k = r.findIndex(x => /^\d+:/.test(x));
      r.splice(Math.max(0, k), 1);
    }
    return true;
  }

  mark(id: string, now: number) {
    const f = this.found;
    delete f[id];
    f[id] = now;
    const keys = Object.keys(f);
    for (let k = 0; k < keys.length - FOUND_CAP; k++) delete f[keys[k]];
  }

  addShard() {
    if (this.save.shards! >= SHARD_CAP) return false;
    this.save.shards!++;
    return true;
  }
}

const encBits = (b: Uint8Array) => btoa(String.fromCharCode(...b));
function decBits(s: string, len: number): Uint8Array | null {
  try {
    const bin = atob(s);
    const out = new Uint8Array(len);
    for (let k = 0; k < Math.min(len, bin.length); k++) out[k] = bin.charCodeAt(k);
    return out;
  } catch { return null; }
}

function popcount(r: Uint8Array, from: number) {
  let n = 0;
  for (let k = from; k < from + 8; k++) { let v = r[k]; while (v) { n += v & 1; v >>= 1; } }
  return n;
}
