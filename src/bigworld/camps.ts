// Castle camps (Todd, 2026-12-10): "checkpoints around the globe, like the armories that come in
// different levels ... When you die, you go to the closest checkpoint ... little castles / castle
// campsites where you heal, rest and get everything back. Each castle gives a free warp back to the
// next-easier castle."
//
// Camps sit on rings around home graded by monster level (RING_LEVELS, display levels), the way
// armories sit in their tiers' lands: each ring's camps are placed where the local danger
// matches the ring's level, several to a ring (more on the wide middle rings), the first one on
// the main story's way out. Ring 0 is Hearth Camp, a few steps from home, always unlocked: the
// fallback that always exists. The layout is a pure function of the world seed (cached); a save keeps
// only the unlocked camp ids (WorldSave.camps).
//
// Rules (shared by live play and the offline walk):
//  - Reaching a camp unlocks it (a checkpoint) and the party rests there to full HP.
//  - A wipe carries the party to the nearest camp, a field camp (field-camps.ts, one every couple of
//    thousand tiles) or an unlocked one of these. Beaten in lands too hard for it, or again and again, it
//    falls back to lands it can handle (camp danger at most economy.retreatLevel): wakeCamp.
//  - Standing at a camp, a free warp goes to the next-easier unlocked camp: the highest ring strictly
//    below this camp's ring (nearest within it), or Hearth Camp. Never sideways or up.
//  - Unlocked camps are ordinary warp targets (Purple Gems by distance, ui/travel.ts).
import { asLayout, layoutTerrain, CASTLE_A, CASTLE_B, chunkKey, WATER, CHUNK, danger, dangerAt, dangerForLevel, displayLevel, LEVEL_MAX, levelAt, dread, levelOf, offset, planet, regionAt } from './gen';
import { homeOf, snap, storyBearing } from './places';
import { straightRoute } from './story-route';
import { crossesMoat } from './ember-isle';
import { fieldCampById, fieldCampsNear } from './field-camps';
import { landOf } from './ports';
import type { WorldSave } from './explore';
import { ihash } from './noise';
import { angle, cross, norm, RADIUS, tileOf, type V3 } from './sphere';

export interface Camp {
  id: string; name: string; p: V3; region: number;
  /** Ring index (0 = Hearth Camp at home); higher rings are harder. */
  ring: number;
  /** Local danger at the camp (gen.danger), its level on the fine curve (rings) and the banded level shown. */
  danger: number; level: number; shown: number;
}

/** Monster level (display) of each ring; ring 0 is home. */
export const RING_LEVELS = [1, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60];
export const HEARTH_ID = 'camp:0';
/** Within this many tiles of a camp the party is "at" it (rest, free warp button). */
export const CAMP_REACH = 8;
/** Camps closer than this to the party are heard of (shown on the Map as rumours). */
export const CAMP_HEAR = 1500;
/**
 * A camp not yet reached this close to the party is worth the detour: live, the autopilot walks
 * over to it; offline, the party makes the same detour on its way (so it is unlocked).
 */
export const CAMP_DETOUR = 600;
/** The same for the many field camps: only one nearly on the way, or the party would zigzag between them. */
export const FIELD_DETOUR = 150;
/** Spacing of camps along a ring (tiles), and the bounds on camps per ring. */
const SPACING = 300_000, MIN_PER_RING = 3, MAX_PER_RING = 8;

const NAME_B = ['Camp', 'Bastion', 'Redoubt', 'Bivouac', 'Outpost', 'Watch'];

export { dangerForLevel };
/** Angle from home (radians) where the ring level reaches the danger d (the inverse of gen.dangerAt). */
const thetaFor = (d: number) => Math.PI * Math.min(1, Math.max(0, (levelAt(d) - 1) / (LEVEL_MAX - 1)));

interface Layout { list: Camp[]; byId: Map<string, Camp>; byChunk: Map<string, Camp[]> }
const cache = new Map<number, Layout>();

function build(seed: number): Layout {
  const pl = planet(seed), home = pl.spawn, way = storyBearing(seed);
  const side = norm(cross(home, way));
  const list: Camp[] = [];
  const at = (t: number, a: number): V3 => {
    const f: V3 = [way[0] * Math.cos(a) + side[0] * Math.sin(a), way[1] * Math.cos(a) + side[1] * Math.sin(a), way[2] * Math.cos(a) + side[2] * Math.sin(a)];
    return norm([home[0] * Math.cos(t) + f[0] * Math.sin(t), home[1] * Math.cos(t) + f[1] * Math.sin(t), home[2] * Math.cos(t) + f[2] * Math.sin(t)]);
  };
  const push = (p: V3, ring: number, n: number) => {
    const h = ihash(seed ^ 0xca4b, ring, n), d = danger(seed, p, home);
    const name = ring === 0 ? 'Hearth Camp' : `${CASTLE_A[h % 16]}${CASTLE_B[(h >>> 4) % 8]} ${NAME_B[(h >>> 8) % NAME_B.length]}`;
    list.push({ id: `camp:${list.length}`, name, p, region: regionAt(seed, p), ring, danger: d, level: levelOf(d), shown: displayLevel(d) });
  };
  // The straight road out (home, then each leg's quest town and site before 2026-12-22): every ring gets
  // one camp on it, where the road first reaches the ring's level. Kept as it was: saves hold camps by number.
  const road: V3[] = [homeOf(seed).p];
  for (const leg of straightRoute(seed)) {
    if (angle(road[road.length - 1], leg.giver.p) > 1e-6) road.push(leg.giver.p);
    road.push(leg.site.p);
  }
  const onRoad = (want: number): V3 | null => {
    for (let i = 1; i < road.length; i++) {
      const a = road[i - 1], b = road[i], n = Math.max(4, Math.ceil(angle(a, b) * RADIUS / 1500));
      const lerp = (t: number) => norm([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
      let prev = 0;
      for (let k = 0; k <= n; k++) {
        const q = lerp(k / n);
        if (danger(seed, q, home) < want) { prev = k / n; continue; }
        // Bisect between the last point under the level and this one.
        let lo = prev, hi = k / n;
        for (let it = 0; it < 12; it++) { const m = (lo + hi) / 2; if (danger(seed, lerp(m), home) < want) lo = m; else hi = m; }
        return lerp(hi);
      }
    }
    return null;
  };
  // Ring 0: Hearth Camp, on the far side of the starting clearing from the home town (offset(spawn, 22, 6)).
  push(snap(seed, offset(home, -16, -12), false, 200) ?? home, 0, 0);
  for (let ring = 1; ring < RING_LEVELS.length; ring++) {
    const want = dangerForLevel(RING_LEVELS[ring]);
    const t0 = thetaFor(want);
    const last = ring === RING_LEVELS.length - 1;
    const around = 2 * Math.PI * RADIUS * Math.sin(Math.min(t0, Math.PI - 0.02));
    // Camps on a ring stay apart (20,000 tiles, less on the small inner rings).
    const apart = Math.min(20_000 / RADIUS, t0 * 0.5);
    const count = last ? MIN_PER_RING : Math.max(MIN_PER_RING, Math.min(MAX_PER_RING, Math.round(around / SPACING)));
    // The road's camp first (skipped if the road crosses here on water or in a Dread zone).
    const r = onRoad(want);
    if (r && dread(seed, r) <= 0.05) {
      const s = snap(seed, r, false, 300);
      if (s && Math.abs(danger(seed, s, home) - want) < 0.35 && !list.some(c => angle(c.p, s) < apart)) push(s, ring, 0);
    }
    for (let k = 0; k < count; k++) {
      const jitter = k ? ((ihash(seed ^ 0xca4c, ring, k) & 1023) / 1023 - 0.5) * 0.5 : 0;
      let best: { p: V3; err: number } | null = null;
      // A few bearings near the nominal one: the first that lands on open ground with the right danger.
      for (let tryN = 0; tryN < 12 && !(best && best.err < 0.12); tryN++) {
        const a = (k + jitter) / count * Math.PI * 2 + (tryN ? (tryN % 2 ? 1 : -1) * Math.ceil(tryN / 2) * 0.09 : 0);
        // Slide along the bearing until the local danger (noise included) matches the ring.
        let t = last ? Math.min(t0, Math.PI - 0.03) : t0;
        for (let it = 0; it < 4; it++) {
          const q = at(t, a), err = danger(seed, q, home) - want;
          if (Math.abs(err) < 0.05) break;
          const base = dangerAt(t / Math.PI);
          t = Math.min(Math.PI - 0.003, thetaFor(Math.max(0.05, base - err)));
        }
        const q = at(t, a);
        // Open water is skipped at once (a snap over the sea would scan hundreds of tiles for nothing).
        if (dread(seed, q) > 0.05 || WATER[layoutTerrain(seed, q)]) continue;
        const s = snap(seed, q, false, 150);
        if (!s || list.some(c => angle(c.p, s) < apart)) continue;
        const err = Math.abs(danger(seed, s, home) - want);
        if (!best || err < best.err) best = { p: s, err };
      }
      if (best && best.err < 0.35 && !list.some(c => angle(c.p, best!.p) < apart)) push(best.p, ring, k + 1);
    }
  }
  const byId = new Map(list.map(c => [c.id, c]));
  const byChunk = new Map<string, Camp[]>();
  for (const c of list) {
    const t = tileOf(c.p), key = chunkKey(t.face, Math.floor(t.i / CHUNK), Math.floor(t.j / CHUNK));
    const arr = byChunk.get(key);
    if (arr) arr.push(c); else byChunk.set(key, [c]);
  }
  return { list, byId, byChunk };
}

function layout(seed: number) {
  let l = cache.get(seed);
  if (!l) { l = asLayout(() => build(seed)); cache.set(seed, l); }
  return l;
}

/** Every camp of a world, Hearth Camp first, then ring by ring. */
export const campsOf = (seed: number) => layout(seed).list;
export const campById = (seed: number, id: string) => layout(seed).byId.get(id) ?? fieldCampById(seed, id);
export const hearthOf = (seed: number) => layout(seed).list[0];
export const isCampId = (id: string) => id.startsWith('camp:');
export const isFieldCampId = (id: string) => id.startsWith('camp:f:');
/** Chunk pois for the camps whose tile falls in this chunk (gen.ts). */
export const campsInChunk = (seed: number, face: number, cx: number, cy: number) => layout(seed).byChunk.get(chunkKey(face, cx, cy)) ?? [];

/** The unlocked camps of a save (Hearth Camp is always among them). */
export function unlockedCamps(seed: number, w: WorldSave): Camp[] {
  ensureCamps(seed, w);
  return w.camps!.map(id => campById(seed, id)).filter((c): c is Camp => !!c);
}
export const campUnlocked = (w: WorldSave, id: string) => !!w.camps?.includes(id);

/**
 * Give a save its camp block (new games and saves from before camps): Hearth Camp unlocked, and the
 * camps near where the party stands heard of so they show on the Map. Returns true if it changed.
 */
export function ensureCamps(seed: number, w: WorldSave): boolean {
  if (Array.isArray(w.camps) && w.camps.includes(HEARTH_ID)) return false;
  const was = Array.isArray(w.camps) ? w.camps.filter(x => typeof x === 'string' && isCampId(x)) : [];
  w.camps = [HEARTH_ID, ...was.filter(x => x !== HEARTH_ID)];
  // A save from before camps: the camps beside the road it has already walked (its Map trail and the
  // places in its journal) count as reached, so a party far from home is not sent all the way back.
  const been: V3[] = [...(w.trail ?? []), ...(w.journal ?? []).map(e => e.p)].filter(q => Array.isArray(q) && q.length === 3);
  if (been.length > 1) {
    for (const c of campsOf(seed)) if (c.ring > 0 && !w.camps.includes(c.id) && been.some(q => angle(q, c.p) * RADIUS < 2500)) w.camps.push(c.id);
  }
  if (Array.isArray(w.p) && w.p.length === 3) {
    const near = campsOf(seed).filter(c => c.ring > 0).sort((a, b) => angle(a.p, w.p) - angle(b.p, w.p)).slice(0, 2);
    const r = w.rumored ??= [];
    for (const c of near) if (!r.includes(c.id) && !w.camps.includes(c.id)) r.push(c.id);
  }
  return true;
}

/** Unlock a camp. Returns the camp heard of next (the nearest camp of the next ring up), or null; `fresh` if it was new. */
export function unlockCamp(seed: number, w: WorldSave, id: string): { fresh: boolean; next: Camp | null } {
  ensureCamps(seed, w);
  const c = campById(seed, id);
  if (!c) return { fresh: false, next: null };
  const fresh = !w.camps!.includes(id);
  if (fresh) w.camps!.push(id);
  const r = w.rumored ??= [];
  const next = isFieldCampId(id) ? null : campsOf(seed).filter(x => x.ring === c.ring + 1 && !w.camps!.includes(x.id)).sort((a, b) => angle(a.p, c.p) - angle(b.p, c.p))[0] ?? null;
  if (next && !r.includes(next.id)) r.push(next.id);
  return { fresh, next };
}

/**
 * Where a wiped party wakes up: the nearest unlocked camp whose danger is at most `limit`, else
 * Hearth Camp (always unlocked). Never the death spot. Callers pass economy.retreatLevel(power,
 * fellAt): two zones below the weaker of the party's power and the level it fell at, the same
 * fall-back the game used before camps, so the camp's own fights are comfortably winnable.
 */
export function respawnCamp(seed: number, w: WorldSave, from: V3, limit: number): Camp {
  let best: Camp | null = null, bd = Infinity;
  for (const c of unlockedCamps(seed, w)) {
    if (c.ring > 0 && c.danger > limit) continue;
    const d = angle(from, c.p);
    if (d < bd) { bd = d; best = c; }
  }
  return best ?? hearthOf(seed);
}

/** How far round a spot a field camp is looked for (near first: working out a camp's ground takes time), and how far homeward the next look is (tiles). */
const WAKE_REACH = [1500, 3000, 6000], WAKE_STEP = 6000;

/**
 * Where a wiped party wakes: the nearest camp whose danger is at most `limit` (Infinity: any), whether a
 * field camp, reached before or not, or an unlocked ring camp. When the lands round `from` are too hard
 * the look starts where the way home reaches `limit`. It stays on the landmass (and the side of the
 * Molten Sea) the party fell on, so it is never stranded across water; only overseas, where it must have
 * a way to travel, may it end up on another.
 */
export function wakeCamp(seed: number, w: WorldSave, from: V3, limit: number): Camp {
  const known = respawnCamp(seed, w, from, limit), home = planet(seed).spawn, land = landOf(seed, from);
  const whole = angle(from, home), near = danger(seed, from, home) <= limit;
  const start = near ? whole : Math.min(whole, thetaFor(limit) - 1 / RADIUS);
  const around = (q: V3) => [q, ...[0, 1, 2, 3, 4, 5].map(k => offset(q, Math.cos(k * Math.PI / 3) * 4000, Math.sin(k * Math.PI / 3) * 4000))];
  const search = (sameLand: boolean): Camp | null => {
    for (let t = start, step = WAKE_STEP / RADIUS; t > 0; t -= step, step *= 1.3) {
      const k = Math.sin(whole) || 1, a = Math.sin(whole - t) / k, b = Math.sin(t) / k;
      const q = t === whole ? from : norm([home[0] * a + from[0] * b, home[1] * a + from[1] * b, home[2] * a + from[2] * b]);
      // Homeward over a sea or another landmass: nothing to look for there.
      if (sameLand && t !== whole && land >= 0 && !around(q).some(x => landOf(seed, x) === land)) continue;
      for (const reach of WAKE_REACH) for (const c of fieldCampsNear(seed, q, reach)) {
        if (c.danger <= limit && (!sameLand || land < 0 || landOf(seed, c.p) === land) && !(near && crossesMoat(seed, from, c.p))) return c;
      }
    }
    return null;
  };
  const field = search(true) ?? (land !== landOf(seed, home) ? search(false) : null);
  return field && angle(field.p, from) < angle(known.p, from) ? field : known;
}

/** The camp the party stands at (within CAMP_REACH tiles), or null. Any camp, unlocked or not. */
export function campAt(seed: number, p: V3): Camp | null {
  for (const c of campsOf(seed)) if (angle(c.p, p) * RADIUS < CAMP_REACH) return c;
  return fieldCampsNear(seed, p, CAMP_REACH)[0] ?? null;
}

/**
 * The free warp from camp `fromId`: the next-easier unlocked camp (the highest ring strictly below
 * this camp's, nearest within it), else Hearth Camp. Null at Hearth Camp (nothing easier) or when
 * `fromId` is not an unlocked camp. Always strictly easier, so it can never carry the party up.
 */
export function fallbackCamp(seed: number, w: WorldSave, fromId: string): Camp | null {
  const here = campById(seed, fromId);
  if (!here || here.ring === 0 || !campUnlocked(w, fromId)) return null;
  let best: Camp | null = null;
  for (const c of unlockedCamps(seed, w)) {
    if (c.ring >= here.ring) continue;
    if (!best || c.ring > best.ring || (c.ring === best.ring && angle(c.p, here.p) < angle(best.p, here.p))) best = c;
  }
  return best ?? hearthOf(seed);
}

/** Camps the party walks over to when it passes: ring camps within CAMP_DETOUR, field camps within FIELD_DETOUR. */
export const campsBeside = (seed: number, p: V3) => [...campsNear(seed, p, CAMP_DETOUR), ...fieldCampsNear(seed, p, FIELD_DETOUR)];

/** Ring camps within `tiles` of p. */
export function campsNear(seed: number, p: V3, tiles: number) {
  return campsOf(seed).filter(c => angle(c.p, p) * RADIUS < tiles);
}
