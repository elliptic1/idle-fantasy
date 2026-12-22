// World rev 7 (design §11.8): the planet grew 100x and places come from a seeded catalog. A save from an
// older world keeps its seed (the same seed lays out the new world, deterministically), its heroes,
// gold, gear, renown, shards, quests and IAP ledger. Only the walk is re-laid: the party starts again
// at home knowing home and the three nearby places, and the old fog, journal and dungeon progress
// (which pointed at places that no longer exist) are cleared. A new game gets the same start.
import type { WorldSave } from './explore';
import { altitudeAt, baseTerrain, BLOCKED, layoutTerrain, naturalAt, planet, renameLandmarks, SLOPE_MAX, tileAt, WATER, wetAt } from './gen';
import { placesOf, snap } from './places';
import { settleShip } from './ports';
import { ensureCamps } from './camps';
import { cleanTownLife } from './town-life';
import { migrateApproach } from './exploremode';
import { crossesOcean, has, oceanAt } from './water';
import { crossesMoat, onForgeIsle } from './ember-isle';
import { inPlace, parkNear } from './airship';
import { refloatVoyage } from './pilot';
import { angle, bearingTo, turn, walk, N, norm, RADIUS, tangent, tileCenter, tileOf, type V3 } from './sphere';

export const WORLD_GEN = 7;

/** The world a new game (or a re-laid one) starts with: at home, home visited, the starters rumoured. */
export function freshWorld(seed: number, keep?: Pick<WorldSave, 'shards' | 'tutorial'>): WorldSave {
  const pl = planet(seed), [home, ...rest] = placesOf(seed);
  const now = Date.now();
  const w: WorldSave = {
    p: pl.spawn, f: tangent(pl.spawn, [0, 0, 1]), gen: WORLD_GEN, lmNames: 1, coast: 1,
    journal: [{ id: home.id, kind: home.kind, name: home.name, region: home.region, p: home.p, at: now }],
    rumored: rest.slice(0, 3).map(q => q.id),
    ...(keep?.shards ? { shards: keep.shards } : {}),
    ...(keep?.tutorial != null ? { tutorial: keep.tutorial } : {}),
  };
  ensureCamps(seed, w);   // castle camps: Hearth Camp unlocked, the nearest camps heard of
  return w;
}

/** The walkable ground nearest p (rings out to 80,000 tiles: the sea may have come up far from any shore). */
function nearestShore(seed: number, p: V3): V3 | null {
  const f = tangent(p, Math.abs(p[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]);
  for (let r = 4; r < 80_000; r *= 1.12) for (let k = 0; k < 24; k++) {
    const q = walk(p, turn(p, f, k * Math.PI / 12), r).p;
    if (wetAt(seed, q)) continue;
    const at = snap(seed, q, false, 200, baseTerrain);
    if (at) return at;
  }
  return null;
}

/**
 * The tidied coasts (coast.ts, 2026-12-21), once per save: places stay where they were, but the sea may
 * now lie under the party, its airship, its ship's dock or where it was going. A party at sea with a ship
 * sails on; without one it stands on the nearest shore. Never throws.
 */
export function settleCoast(seed: number, w: WorldSave) {
  if (w.coast) return;
  w.coast = 1;
  if (!Array.isArray(w.p)) return;
  try {
    const wet = (p: unknown): p is V3 => Array.isArray(p) && wetAt(seed, norm(p as V3));
    const lost = (e: { kind: string; p: V3 }) => (e.kind === 'spring' || e.kind === 'landmark') && wet(e.p);
    if (w.journal) {
      const gone = new Set(w.journal.filter(lost).map(e => e.id));
      if (gone.size) { w.journal = w.journal.filter(e => !gone.has(e.id)); if (w.dest && gone.has(w.dest.id)) w.dest = undefined; }
    }
    if (w.dest && wet(w.dest.p) && !WATER[layoutTerrain(seed, norm(w.dest.p))]) w.dest.p = nearestShore(seed, norm(w.dest.p)) ?? w.dest.p;
    if (w.flight) { w.flight.land = undefined; w.flight.route = undefined; }
    if (w.airship && wet(w.airship.p)) w.airship = { p: parkNear(seed, norm(w.airship.p), w.vehicles) ?? nearestShore(seed, norm(w.airship.p)) ?? w.airship.p };
    const ship = has(w.vehicles, 'ship'), sailing = !!w.voyage;
    w.voyage = undefined; w.ship = undefined;   // the harbours are new: docked or under way afresh below
    if (w.flight || w.inside) return;
    const p = norm(w.p as V3);
    if (wet(p)) {
      const got = ship && oceanAt(seed, p) ? settleShip(seed, p, true, w.dest?.p) : null;
      if (got && 'voyage' in got) { w.voyage = got.voyage; return; }
      const at = nearestShore(seed, p);
      if (at) { w.p = at; w.f = tangent(at, w.f as V3); w.pole = undefined; w.camp = undefined; }
    } else if (sailing) w.pole = undefined;
    if (ship) { const got = settleShip(seed, norm(w.p as V3), false); if (got && 'ship' in got) w.ship = got.ship; }
  } catch (err) { console.error('could not settle the save on the new coasts', err); }
}

/** Bring a save's world to rev 7. Returns true if it changed (the caller saves). Never throws. */
export function migrateWorld(g: { seed: number; world?: WorldSave }): boolean {
  const w = g.world;
  if (w && w.gen === WORLD_GEN) { settleCoast(g.seed, w); renameJournal(g.seed, w); cleanTownLife(w); migrateApproach(w); return false; }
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
    if (w.voyage) return refloatVoyage(seed, w) > 0;   // under sail: back on the water, never to dry ground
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
 * A switchback or summit can have hundreds of connected tiles but no room to
 * resume a formation. Keep normal climbs intact. Only use this after a paid
 * skip or repeated stalls on a range. Search in world space across face seams.
 */
export function mountainLanding(seed: number, w: WorldSave): V3 | null {
  const p = w.p, t = tileOf(p);
  if (!w.dest || w.flight || w.voyage || w.inside || !naturalAt(seed, t.face, t.i, t.j).range) return p;
  const forward = bearingTo(p, w.dest.p);
  for (let r = 3; r <= 240; r += 3) {
    for (let k = 0; k < 16; k++) {
      const q = walk(p, turn(p, forward, Math.PI * k / 8), r).p;
      const { face, i, j } = tileOf(q);
      if (i < 2 || j < 2 || i >= N - 2 || j >= N - 2 || naturalAt(seed, face, i, j).range) continue;
      const h = altitudeAt(seed, face, i, j);
      let clear = true;
      for (let x = i - 2; clear && x <= i + 2; x++) for (let y = j - 2; y <= j + 2; y++) {
        const u = tileAt(seed, face, x, y);
        if (BLOCKED[u] || WATER[u] || Math.abs(altitudeAt(seed, face, x, y) - h) > SLOPE_MAX) {
          clear = false;
          break;
        }
      }
      const centre = tileCenter(face, i, j);
      if (clear && !crossesMoat(seed, p, centre) && !crossesOcean(seed, p, centre, 2) && openArea(seed, face, i, j, true)) return centre;
    }
  }
  return null;
}

/**
 * Stuck-party safety net (world.ts checkUnstuck): a dry, walkable tile minR..maxR tiles from `p` that
 * opens onto a wide walkable area (openArea, the same steps the route planner takes: no pocket in
 * cliffs, no ledge it cannot climb down from), so the walk and the planner carry on from there.
 * Prefers the half of the ring facing `prefer` (the way to the destination, or sideways), and the
 * nearest such tile; falls back to any direction. Null if there is none. Never throws.
 */
export function unstuckSpot(seed: number, p: V3, prefer: V3, minR: number, maxR: number): V3 | null {
  try {
    const t = tileOf(norm(p));
    for (const half of [true, false]) {
      // Rings are in tile indices, which run up to ~1.4x denser than surface tiles near a face's corners: measure each.
      for (let r = Math.floor(minR * 0.7); r <= Math.ceil(maxR * 1.45); r++) {
        const ring: { i: number; j: number; q: V3; s: number }[] = [];
        for (let k = 0; k < 8 * r; k++) {
          const a = k / (8 * r) * Math.PI * 2, i = Math.round(t.i + Math.cos(a) * r), j = Math.round(t.j + Math.sin(a) * r);
          if (i < 0 || j < 0 || i >= N || j >= N) continue;
          const q = tileCenter(t.face, i, j), d = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], far = angle(p, q) * RADIUS;
          if (far < minR || far > maxR) continue;
          const len = Math.hypot(d[0], d[1], d[2]) || 1;
          const s = (d[0] * prefer[0] + d[1] * prefer[1] + d[2] * prefer[2]) / len;
          if (half && s < 0) continue;
          ring.push({ i, j, q, s });
        }
        ring.sort((a, b) => b.s - a.s);
        for (const c of ring) {
          const u = tileAt(seed, t.face, c.i, c.j);
          if (BLOCKED[u] || WATER[u]) continue;
          // Never a short cut: not over the Molten Sea or a strait, onto the Forge isle, or into a place's walls.
          if (crossesMoat(seed, p, c.q) || crossesOcean(seed, p, c.q, 2) || onForgeIsle(seed, c.q) !== onForgeIsle(seed, p) || inPlace(seed, c.q)) continue;
          if (!openArea(seed, t.face, c.i, c.j, true, UNSTUCK_OPEN)) continue;
          return c.q;
        }
      }
    }
  } catch (err) { console.error('could not find a spot to unstick the party', err); }
  return null;
}
/** unstuckSpot: walkable tiles the landing must open onto (2.5x a cliff rescue's: room to walk on, not a ledge). */
const UNSTUCK_OPEN = 400;

/**
 * A walkable tile from which at least `need` walkable tiles can be reached (not a pocket in cliffs).
 * Pass 4: a step higher than SLOPE_MAX (the wall between two tiers of a switchback trail) is no way
 * through either, as for the route planner (path.ts tooSteep).
 */
function openArea(seed: number, face: number, i0: number, j0: number, dry = false, need = 160) {
  const seen = new Map<number, number>([[j0 * N + i0, altitudeAt(seed, face, i0, j0)]]), q = [[i0, j0]];
  const wall = SLOPE_MAX + 0.25;
  while (q.length && seen.size < need) {
    const [i, j] = q.shift()!, h = seen.get(j * N + i)!;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const a = i + di, b = j + dj, key = b * N + a;
      if (a < 0 || b < 0 || a >= N || b >= N || seen.has(key)) continue;
      const u = tileAt(seed, face, a, b);
      if (BLOCKED[u] || (dry && WATER[u])) continue;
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
