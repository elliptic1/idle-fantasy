// Wayside folk who live somewhere (Todd, 2026-12-10: "NPCs vanish too fast... when I swiped to
// turn back the NPC was gone"). Every NPC belongs to a fixed home spot near a place in the world
// (towns and ports have two, shrines, towers, ruins and the like one), chosen from the world seed
// and the place id, so the same person always lives in the same spot. Within LOAD tiles of the
// party they are loaded and potter about within WANDER tiles of home (short walks, pauses, turning
// round, now and then an emote); leaving the screen does nothing to them. They unload only past
// UNLOAD tiles, and coming back loads the same person at the same home again.
//
// Pure (no DOM): the World passes in the party's position, the places nearby and a walkability test.
import { ihash } from './noise';
import { angle, bearingTo, cross, RADIUS, tangent, walk, type V3 } from './sphere';
import { npcOf, type NpcSpec } from './fieldtap';
import type { PoiKind } from './gen';

/** Load folk whose home is within this many tiles of the party. */
export const LOAD = 34;
/** Unload them only once the party is this far from their home (hysteresis: no flicker at the edge). */
export const UNLOAD = 60;
/** How far from home they wander (tiles). */
export const WANDER = 2.6;
/** Walking pace (tiles/s): an amble, slower than the party. */
export const AMBLE = 0.55;

/** How many folk live by a place of each kind (none by lairs, wrecks and the like). */
export const FOLK_AT: Partial<Record<PoiKind, number>> = { town: 2, port: 2, castle: 1, shrine: 1, tower: 1, ruins: 1, landmark: 1, wonder: 1, cave: 1 };

export interface Place { id: string; kind: PoiKind; p: V3 }
export type Emote = '!' | '?' | '♪' | '…' | '♥';
const EMOTES: Emote[] = ['!', '?', '♪', '…', '♥'];

export interface Folk {
  /** Stable id: `${place id}#${k}`. */
  id: string;
  /** Number used for name, kind and lines (stable per home). */
  n: number;
  spec: NpcSpec; name: string;
  home: V3; p: V3;
  /** Walking to (null: standing). */
  to: V3 | null;
  /** Seconds left standing still. */
  pause: number;
  /** -1 faces left, 1 right (screen-ish: east/west of home). */
  face: -1 | 1;
  emote: { e: Emote; t: number } | null;
  /** Times talked to this visit; steps taken (drives the seeded choices). */
  talked: number; step: number;
}

const unit = (k: number) => (k >>> 0) / 4294967296;

/** A point `d` tiles from `p` at compass angle `a` (radians, 0 = north). */
function offset(p: V3, a: number, d: number): V3 {
  const north = tangent(p, [0, 0, 1]), east = cross(north, p);
  const dir: V3 = [north[0] * Math.cos(a) + east[0] * Math.sin(a), north[1] * Math.cos(a) + east[1] * Math.sin(a), north[2] * Math.cos(a) + east[2] * Math.sin(a)];
  return walk(p, dir, d).p;
}

/**
 * The home spots by a place: deterministic in (seed, place id, k). Each tries a few seeded spots
 * 6-11 tiles out and takes the first walkable one (none walkable: that person is not at home).
 */
export function homesOf(seed: number, place: Place, blocked: (p: V3) => boolean): { id: string; n: number; home: V3 }[] {
  const out: { id: string; n: number; home: V3 }[] = [];
  const count = FOLK_AT[place.kind] ?? 0;
  const ph = hashId(place.id);
  for (let k = 0; k < count; k++) {
    for (let t = 0; t < 6; t++) {
      const h = ihash(seed ^ 0x6f1c, ph + k * 7919, t);
      const home = offset(place.p, unit(h) * Math.PI * 2, 6 + unit(ihash(h, 1, 2)) * 5);
      if (blocked(home)) continue;
      out.push({ id: `${place.id}#${k}`, n: (ph ^ Math.imul(k + 1, 0x9e3779b1)) >>> 0, home });
      break;
    }
  }
  return out;
}

export function hashId(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** The folk loaded around the party, keyed by id. */
export class RoadFolk {
  readonly folk = new Map<string, Folk>();
  /** Chats so far, by id, kept across unloads for the session (so a return visit says something new). */
  private readonly chats = new Map<string, number>();
  private scan = 0;
  constructor(private readonly seed: number) {}

  /**
   * Load the folk of places within LOAD tiles, unload those whose home is past UNLOAD tiles, and let
   * everyone loaded potter about. `places` may be any superset of the nearby places.
   */
  update(party: V3, places: readonly Place[], dt: number, blocked: (p: V3) => boolean) {
    for (const f of this.folk.values()) pot(this.seed, f, dt, blocked);
    // Loading and unloading twice a second is plenty (homes are 6-11 tiles out, LOAD is 34).
    if ((this.scan -= dt) > 0) return;
    this.scan = 0.5;
    for (const [id, f] of this.folk) if (angle(f.home, party) * RADIUS > UNLOAD) { this.chats.set(id, f.talked); this.folk.delete(id); }
    for (const q of places) {
      if (!FOLK_AT[q.kind] || angle(q.p, party) * RADIUS > LOAD + 11) continue;
      for (const h of homesOf(this.seed, q, blocked)) {
        if (this.folk.has(h.id) || angle(h.home, party) * RADIUS > LOAD) continue;
        const who = npcOf(this.seed, h.n);
        this.folk.set(h.id, { id: h.id, n: h.n, spec: who.spec, name: who.name, home: h.home, p: h.home, to: null, pause: 1 + unit(h.n) * 3, face: h.n & 1 ? 1 : -1, emote: null, talked: this.chats.get(h.id) ?? 0, step: 0 });
      }
    }
  }

  get(id: string) { return this.folk.get(id); }
  /** Drop everyone (fast travel, going inside): they load again at their homes when the party is near. */
  clear() { for (const [id, f] of this.folk) this.chats.set(id, f.talked); this.folk.clear(); this.scan = 0; }
}

/** One NPC's idle life for `dt` seconds: amble to a spot near home, stand a while, look about, emote. */
export function pot(seed: number, f: Folk, dt: number, blocked: (p: V3) => boolean) {
  if (f.emote && (f.emote.t -= dt) <= 0) f.emote = null;
  if (f.to) {
    const d = angle(f.p, f.to) * RADIUS, s = AMBLE * dt;
    if (d <= s) { f.p = f.to; f.to = null; f.pause = 1.5 + unit(ihash(seed, f.n, f.step * 3 + 1)) * 3.5; return; }
    const next = walk(f.p, bearingTo(f.p, f.to), s).p;
    if (blocked(next) || angle(next, f.home) * RADIUS > WANDER + 0.5) { f.to = null; f.pause = 1; return; }
    f.p = next;
    return;
  }
  if ((f.pause -= dt) > 0) return;
  const h = ihash(seed ^ 0x51a7, f.n, ++f.step);
  const r = unit(h);
  if (r < 0.25) {
    // Look the other way for a bit.
    f.face = f.face === 1 ? -1 : 1;
    f.pause = 1 + unit(ihash(h, 3, 4)) * 2;
  } else if (r < 0.37) {
    f.emote = { e: EMOTES[ihash(h, 5, 6) % EMOTES.length], t: 1.6 };
    f.pause = 2;
  } else {
    const a = unit(ihash(h, 7, 8)) * Math.PI * 2, d = 0.6 + unit(ihash(h, 9, 10)) * (WANDER - 0.6);
    const to = offset(f.home, a, d);
    if (blocked(to)) { f.pause = 1; return; }
    f.to = to;
    f.face = Math.sin(a) >= 0 ? 1 : -1;
  }
}
