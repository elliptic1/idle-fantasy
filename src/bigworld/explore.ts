// Fog of war, journal and found-places bookkeeping (design §5). Pure data: no DOM.
import { BLOCKED, CHUNK, chunkKey, dread, offset, WATER, type PoiKind } from './gen';
import { tileOf, type V3 } from './sphere';

export interface JournalEntry { id: string; kind: PoiKind; name: string; region: number; p: V3; at: number }
export interface WorldSave {
  p: V3; f: V3; pole?: V3;
  /** chunkKey -> base64 of a 33-byte record: seen, water, blocked, dread masks (8 bytes each) + palette. */
  fog?: Record<string, string>;
  journal?: JournalEntry[];
  /** Rumours companions heard in towns and castles (newest last, at most 8). */
  rumours?: { text: string; who: string; place: string; at: number }[];
  /** World generation (rev 7 = the big planet and the place catalog); older worlds are re-laid on load. */
  gen?: number;
  /** 1 once journal landmark names follow gen.ts landmarkName (2026-12-10). */
  lmNames?: number;
  /** Set when an older world was re-laid as rev 7 (cleared once the player has been told). */
  relaid?: number;
  /** Catalog places heard of but not yet reached (place ids, places.ts), newest last. */
  rumored?: string[];
  /** "Walk there": the place the party is travelling to (place id or journal id) and where it is. */
  /** `hold`: a boss door (main story): arriving parks the party there, safe, until the player comes. */
  dest?: { id: string; name: string; p: V3; story?: boolean; hold?: boolean; then?: { id: string; name: string; p: V3; hold?: boolean }[] };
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
  /** Interior progress by POI id (design §2.10): deepest floor, opened-chest bits per floor, mini-boss, cleared time, last offer day. */
  interiors?: Record<string, InteriorProgress>;
  /** Set while the party is inside a castle or dungeon, so a reload resumes there. */
  inside?: { id: string; kind: PoiKind; name: string; region: number; p: V3; floor: number; entry: { p: V3; f: V3 } };
}
export interface InteriorProgress { f: number; c: number[]; m?: 1; b?: number; o?: number; bought?: number; at: number; /** Town: day the hidden find was taken. */ h?: number;
  /** Town exploration: found spots (bitmask), how many there are, full-exploration reward taken. */ x?: number; xn?: number; xr?: 1;
  /** World rev 7: day a villager here last told of a new place. */ r?: number }
export const INTERIOR_CAP = 300;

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

export interface CellInfo { seen: boolean; water: boolean; blocked: boolean; dread: boolean; palette: number }
export interface TileSource { tileAt(p: V3): number; paletteAt(p: V3): number }

export class Explorer {
  private recs = new Map<string, Uint8Array>();
  cellsSeen = 0;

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
  }

  get journal() { return this.save.journal!; }
  get found() { return this.save.found!; }
  get shards() { return this.save.shards!; }

  /** Reveal cells within REVEAL_RADIUS of p. Returns the number of newly seen cells. */
  reveal(p: V3, src: TileSource) {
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
        if (WATER[tile]) r[8 + byte] |= mask;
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
    return { seen: true, water: !!(r[8 + byte] & mask), blocked: !!(r[16 + byte] & mask), dread: !!(r[24 + byte] & mask), palette: r[32] };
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
    if (this.save.rumored.length > 400) this.save.rumored.splice(0, this.save.rumored.length - 400);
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

function popcount(r: Uint8Array, from: number) {
  let n = 0;
  for (let k = from; k < from + 8; k++) { let v = r[k]; while (v) { n += v & 1; v >>= 1; } }
  return n;
}
