// World rev 7 (design §11.8): the planet grew 100x and places come from a seeded catalog. A save from an
// older world keeps its seed (the same seed lays out the new world, deterministically), its heroes,
// gold, gear, renown, shards, quests and IAP ledger. Only the walk is re-laid: the party starts again
// at home knowing home and the three nearby places, and the old fog, journal and dungeon progress
// (which pointed at places that no longer exist) are cleared. A new game gets the same start.
import type { WorldSave } from './explore';
import { altitudeAt, BLOCKED, CHUNK, chunkKey, generateChunk, paletteBlend, planet, renameLandmarks, SLOPE_MAX, Tile, tileAt, WATER } from './gen';
import { REC } from './explore';
import { placesOf } from './places';
import { ensureCamps } from './camps';
import { cleanTownLife } from './town-life';
import { migrateApproach } from './exploremode';
import { angle, N, norm, RADIUS, tangent, tileCenter, tileOf, type V3 } from './sphere';

/** World gen 8 (2026-12-13): the planet re-shaped by its climate, rivers and lakes (gen.ts, climate.ts); see regen8. */
export const WORLD_GEN = 8;

/** The world a new game (or a re-laid one) starts with: at home, home visited, the starters rumoured. */
export function freshWorld(seed: number, keep?: Pick<WorldSave, 'shards' | 'tutorial'>): WorldSave {
  const pl = planet(seed), [home, ...rest] = placesOf(seed);
  const now = Date.now();
  const w: WorldSave = {
    p: pl.spawn, f: tangent(pl.spawn, [0, 0, 1]), gen: WORLD_GEN, lmNames: 1,
    journal: [{ id: home.id, kind: home.kind, name: home.name, region: home.region, p: home.p, at: now }],
    rumored: rest.slice(0, 3).map(q => q.id),
    ...(keep?.shards ? { shards: keep.shards } : {}),
    ...(keep?.tutorial != null ? { tutorial: keep.tutorial } : {}),
  };
  ensureCamps(seed, w);   // castle camps: Hearth Camp unlocked, the nearest camps heard of
  return w;
}

/** Bring a save's world to the current world gen. Returns true if it changed (the caller saves). Never throws. */
export function migrateWorld(g: { seed: number; world?: WorldSave }): boolean {
  const w = g.world;
  if (w && w.gen === WORLD_GEN) { renameJournal(g.seed, w); cleanTownLife(w); migrateApproach(w); return false; }
  // World gen 7 -> 8 keeps the walk (see regen8); only an older world is re-laid.
  if (w && w.gen === 7) {
    try { renameJournal(g.seed, w); regen8(g.seed, w); cleanTownLife(w); migrateApproach(w); return true; }
    catch (err) { console.error('world gen 8 migration failed; re-laying the world', err); }
  }
  try {
    g.world = freshWorld(g.seed, w);
    if (w) g.world.relaid = Date.now();   // main.ts tells the player once
  } catch (err) {
    console.error('world migration failed; keeping the old world', err);
    return false;
  }
  return true;
}

/**
 * Mountains pass 3 (and 4: trails regraded into the slopes): ground steeper than SLOPE_MAX became cliff, so a save may have the party standing
 * on a tile that is now impassable (or in a small pocket ringed by new cliffs). Move it to the nearest
 * walkable tile that opens onto a wide area, facing on. Returns true if it moved. Never throws.
 */
export function rescueParty(seed: number, w: WorldSave | undefined, keepDest = false): boolean {
  if (!w || !Array.isArray(w.p) || w.inside) return false;
  try {
    const p = norm(w.p as V3), t = tileOf(p);
    const here = tileAt(seed, t.face, t.i, t.j);
    if (!BLOCKED[here] && openArea(seed, t.face, t.i, t.j)) return false;
    if (!BLOCKED[here] && WATER[here]) return false;   // afloat: the boat is fine
    for (let r = 1; r <= 160; r++) {
      for (let k = 0; k < 8 * r; k++) {
        const a = k / (8 * r) * Math.PI * 2, i = Math.round(t.i + Math.cos(a) * r), j = Math.round(t.j + Math.sin(a) * r);
        if (i < 0 || j < 0 || i >= N || j >= N) continue;
        const u = tileAt(seed, t.face, i, j);
        if (BLOCKED[u] || WATER[u] || !openArea(seed, t.face, i, j)) continue;
        const q = tileCenter(t.face, i, j);
        w.p = q;
        w.f = tangent(q, [q[0] - p[0], q[1] - p[1], q[2] - p[2]]);
        w.pole = undefined;
        if (!keepDest) w.dest = undefined;
        return true;
      }
    }
  } catch (err) { console.error('could not rescue the party from a cliff', err); }
  return false;
}

/**
 * A walkable tile from which at least `need` walkable tiles can be reached (not a pocket in cliffs).
 * Pass 4: a step higher than SLOPE_MAX (the wall between two tiers of a switchback trail) is no way
 * through either, as for the route planner (path.ts tooSteep).
 */
function openArea(seed: number, face: number, i0: number, j0: number, need = 160) {
  const seen = new Map<number, number>([[j0 * N + i0, altitudeAt(seed, face, i0, j0)]]), q = [[i0, j0]];
  const wall = SLOPE_MAX + 0.25;
  while (q.length && seen.size < need) {
    const [i, j] = q.shift()!, h = seen.get(j * N + i)!;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const a = i + di, b = j + dj, key = b * N + a;
      if (a < 0 || b < 0 || a >= N || b >= N || seen.has(key)) continue;
      const u = tileAt(seed, face, a, b);
      if (BLOCKED[u]) continue;
      const ha = altitudeAt(seed, face, a, b);
      if (Math.abs(ha - h) > wall) continue;
      seen.set(key, ha); q.push([a, b]);
    }
  }
  return seen.size >= need;
}

/** 2026-12-10: visited landmarks take their de-duplicated names (gen.ts landmarkName), once per save. */
export function renameJournal(seed: number, w: WorldSave) {
  if (w.lmNames === 1) return 0;
  w.lmNames = 1;
  try { return renameLandmarks(seed, w.journal ?? []); } catch (err) { console.error('landmark rename failed', err); return 0; }
}

/** Fog chunks (most recent first) whose seen cells are re-read from the new ground during the migration. */
export const REGEN_FOG_CHUNKS = 160;
const POI_ID = /^(\d+):(\d+):(\d+):(\d+)$/;

/**
 * World gen 7 -> 8, in place (2026-12-13). The layout is the same: every town, castle, dungeon, shrine,
 * camp, spring and lair was laid out on world gen 7's ground (gen.ts layoutTerrain) and keeps its id and
 * place, and the continents (land and sea) are the same, so the save keeps its journal, quests, fog,
 * destination and trip. What changed is the ground between them (climate biomes, ranges along plate
 * lines, rivers and lakes), so:
 *  - the party, if now on a river, peak or lake, steps to the nearest open ground (destination kept);
 *  - the camp it farms by, the parked airship, the airship's landing and a dungeon's way out likewise;
 *  - a destination, or a stop on the way, now on blocked ground moves to the nearest open ground;
 *  - landmarks, islands, wrecks and marvels (placed from each chunk's tiles) are found again in their
 *    chunk by id and the journal, destination and stops follow them; one that is no longer there keeps
 *    its entry, moved onto open ground nearby, so it stays reachable;
 *  - the fog keeps what was seen, but its water and rock marks came from the old ground: they are
 *    re-read from the new ground for the most recent chunks and cleared for the rest (they show as
 *    land until walked again), and each chunk's palette is the new biome's.
 * Never throws for bad data in a single entry (each step is guarded); the caller falls back to a re-lay.
 */
export function regen8(seed: number, w: WorldSave) {
  const chunkPois = new Map<string, Map<string, V3>>();
  const poiAt = (id: string): V3 | null | undefined => {
    const m = POI_ID.exec(id);
    if (!m) return undefined;
    const key = chunkKey(+m[1], +m[2], +m[3]);
    let pois = chunkPois.get(key);
    if (!pois) {
      pois = new Map();
      for (const q of generateChunk(seed, +m[1], +m[2], +m[3]).pois) pois.set(q.id, q.p);
      chunkPois.set(key, pois);
    }
    return pois.get(id) ?? null;
  };
  /** The new place of journal/destination entry (id, p): its re-found chunk poi, or p on open ground. */
  const moved = new Map<string, V3>();
  const follow = (id: string, p: V3): V3 => {
    const hit = moved.get(id);
    if (hit) return hit;
    let q: V3 = p;
    try {
      const at = poiAt(id);
      q = at ?? openNear(seed, p);
    } catch (err) { console.error('world gen 8: could not move', id, err); }
    moved.set(id, q);
    return q;
  };
  for (const e of w.journal ?? []) if (e && Array.isArray(e.p)) e.p = follow(e.id, e.p);
  if (w.dest && Array.isArray(w.dest.p)) {
    w.dest.p = follow(w.dest.id, w.dest.p);
    for (const t of w.dest.then ?? []) if (Array.isArray(t.p)) t.p = follow(t.id, t.p);
  }
  // The party: off any new river, peak or lake, keeping where it is going.
  rescueParty(seed, w, true);
  const guard = (fn: () => void) => { try { fn(); } catch (err) { console.error('world gen 8 migration step', err); } };
  if (w.camp) guard(() => { w.camp = openNear(seed, w.camp!); });
  if (w.airship?.p) guard(() => { w.airship!.p = openNear(seed, w.airship!.p); });
  if (w.flight?.land) guard(() => { w.flight!.land = openNear(seed, w.flight!.land!); });
  if (w.inside?.entry?.p) guard(() => { w.inside!.entry.p = openNear(seed, w.inside!.entry.p); });
  guard(() => regenFog(seed, w));
  w.gen = WORLD_GEN;
}

/** p if its tile is open ground (walkable, not water), else the nearest such tile within 200 tiles (else p). */
export function openNear(seed: number, p: V3): V3 {
  const t = tileOf(norm(p));
  const ok = (u: number) => !BLOCKED[u] && !WATER[u];
  if (ok(tileAt(seed, t.face, t.i, t.j))) return p;
  for (let r = 1; r <= 200; r++) {
    for (let k = 0; k < 8 * r; k++) {
      const a = k / (8 * r) * Math.PI * 2, i = Math.round(t.i + Math.cos(a) * r), j = Math.round(t.j + Math.sin(a) * r);
      if (i < 0 || j < 0 || i >= N || j >= N) continue;
      if (ok(tileAt(seed, t.face, i, j))) return tileCenter(t.face, i, j);
    }
  }
  return p;
}

/** Fog of war for world gen 8: seen and dread kept; water and rock re-read (recent chunks) or cleared; palettes new. */
function regenFog(seed: number, w: WorldSave) {
  const fog = w.fog;
  if (!fog) return;
  const keys = Object.keys(fog);
  for (let n = 0; n < keys.length; n++) {
    const key = keys[n], m = /^(\d+):(\d+):(\d+)$/.exec(key);
    let r: Uint8Array;
    try { const bin = atob(fog[key]); if (bin.length !== REC || !m) continue; r = Uint8Array.from(bin, c => c.charCodeAt(0)); } catch { continue; }
    const face = +m![1], cx = +m![2], cy = +m![3];
    const recent = n >= keys.length - REGEN_FOG_CHUNKS;   // the fog keeps the most recent chunks last
    const tiles = recent ? generateChunk(seed, face, cx, cy).tiles : null;
    for (let b = 0; b < 8; b++) { r[8 + b] = 0; r[16 + b] = 0; }
    if (tiles) for (let bit = 0; bit < 64; bit++) {
      const byte = bit >> 3, mask = 1 << (bit & 7);
      if (!(r[byte] & mask)) continue;
      const u = tiles[((bit >> 3) * 4 + 2) * CHUNK + (bit & 7) * 4 + 2];
      if (WATER[u] || u === Tile.Lava) r[8 + byte] |= mask;
      if (BLOCKED[u]) r[16 + byte] |= mask;
    }
    try { r[32] = paletteBlend(seed, tileCenter(face, cx * CHUNK + CHUNK / 2, cy * CHUNK + CHUNK / 2))[0]?.pal ?? r[32]; } catch { /* keep */ }
    fog[key] = btoa(String.fromCharCode(...r));
  }
}

