// The airship must not trivialise the game (Todd, 2026-12-11): "once you get the airship you can go
// wherever you want, but that makes the game too easy because you don't have to fight anybody and can
// get anywhere really fast. In Final Fantasy you had to have a clear spot to land the airship. It's an
// idle game so the computer plays, so it affects the pathfinding. They can fly it, but there need to be
// sections where you can't take the airship and you have to park it and walk sometimes."
//
// Pure helpers, no DOM (the live walk in world.ts and the offline walk in offline.ts both plan with
// them, so a trip is the same either way):
//   landing    the airship sets down only on a clear patch of open grass or plains: the tile and its
//              four neighbours Ground or Flowers, in a grassland biome (plains, coast, hills, tundra).
//              Never forest, mountain, water, desert dunes, swamp, lava or the Veil; never on a town,
//              castle or port itself (it lands beside it); never in a storm.
//   walk-only  dungeon, cave, tower, ruin, volcano and lair approaches (WALK_IN tiles), the Starforge's
//              last stretch (STORY_WALK), and whole biomes with no clear ground (deep forest, mountain
//              valleys, dunes, swamps): the party parks at the best clear spot and walks the rest, with
//              the random fights that brings.
//   storms     a few no-fly zones (STORMS): the flight bends round them.
//   the trip   walk to where the airship is parked, board, fly (no fights up there), land at the clear
//              spot that leaves the least walking, park it there and walk in. It stays parked until the
//              next long trip, and the trip is only taken when it beats walking.
import { baseTerrain, biomeAt, BIOME, coarseElevation, PALETTE_SPEED, planet, terrain, Tile } from './gen';
import { crossesMoat, onForgeIsle, inMoat, isleCentre, isleDistance, ISLE_R, MOAT_NAME, MOAT_OUT } from './ember-isle';
import { ihash } from './noise';
import { placesOf, STARFORGE_ID } from './places';
import { SHIFT_K, STRUCT_R } from './structures';
import { angle, cross, dot, norm, RADIUS, tangent, walk, type V3 } from './sphere';
import { AIR_SPEED, FLY_MIN, has, SHIP_SPEED, type Vehicles } from './water';

/** Ground the airship may set down on (and its four neighbours must be too): open grass and plains. */
export const LAND_TILES: ReadonlySet<number> = new Set([Tile.Ground, Tile.Flowers]);
/**
 * Grassland, where the airship looks for its landing first. Forest, desert, swamp and mountain country
 * is walk-only wherever there is grassland within LAND_FAR (a clearing there is used only when there is
 * none); the lava fields never take a landing (NEVER_BIOMES).
 */
export const LAND_BIOMES: ReadonlySet<number> = new Set([BIOME.Plains, BIOME.Coast, BIOME.Hills, BIOME.Tundra]);
/** Never landed in, even as a last resort: the lava fields. */
export const NEVER_BIOMES: ReadonlySet<number> = new Set([BIOME.Lava]);
/** Dungeons, caves, towers, ruins, volcanoes and lairs: approached on foot for this many tiles (about two
 *  minutes of walking at SPEED 2.25 tiles/s, with the fights that brings). */
export const WALK_IN = 300;
/** Towns, ports, castles and shrines: no landing right on them (it sets down beside them). */
export const TOWN_CLEAR = 5;
/** The Starforge (the final dungeon): its last stretch is walked. */
export const STORY_WALK = 3000;
/** How far round a destination to look for the landing (finer rings), then ever wider rings out to LAND_FAR. */
export const LAND_SEARCH = 120;
export const LAND_FAR = 60000;
/** Board within this many tiles of the parked airship. */
export const AT_SHIP = 3;
/** Walking is slowed by the fights on the way (the airship has none): its cost carries this factor. */
export const WALK_FIGHTS = 1.3;
/** Fly only when the trip costs at most this share of walking all the way (no dithering). */
export const PREFER_AIR = 0.85;
/** Boarding and setting down take a little time. */
export const BOARD_COST = 12;
/** Storms: no-fly zones, flown round with this margin (tiles). */
export const STORMS = 24;
export const STORM_MARGIN = 400;

export interface Storm { c: V3; r: number; name: string }
const STORM_NAMES = ['Thunderhead', 'Stormwall', 'Galeveil', 'Squall', 'Tempest', 'Cyclone', 'Thunder Crown', 'Gloomgale'];

const storms$ = new Map<number, Storm[]>();
/**
 * The storms of a world: STORMS discs of 2,500..6,000 tiles, never over home or any place (so every
 * destination can be reached, flown to the storm's edge or round it).
 */
export function storms(seed: number): Storm[] {
  const hit = storms$.get(seed);
  if (hit) return hit;
  const pl = planet(seed), places = placesOf(seed), out: Storm[] = [];
  for (let k = 0; out.length < STORMS && k < STORMS * 12; k++) {
    const c = unitOf(ihash(seed ^ 0x5707, k, 1), ihash(seed ^ 0x5707, k, 2));
    const r = 2500 + (ihash(seed ^ 0x5708, k, 3) % 3500);
    if (angle(c, pl.spawn) * RADIUS < r + 20000) continue;
    if (places.some(q => angle(q.p, c) * RADIUS < r + 300)) continue;
    if (out.some(s => angle(s.c, c) * RADIUS < s.r + r + 2 * STORM_MARGIN)) continue;
    out.push({ c, r, name: `the ${STORM_NAMES[ihash(seed ^ 0x5709, k, 4) % STORM_NAMES.length]}` });
  }
  storms$.set(seed, out);
  return out;
}
function unitOf(h1: number, h2: number): V3 {
  const z = (h1 / 0xffffffff) * 2 - 1, a = (h2 / 0xffffffff) * Math.PI * 2, s = Math.sqrt(Math.max(0, 1 - z * z));
  return [s * Math.cos(a), s * Math.sin(a), z];
}
/** The storm over p, if any. */
export const stormAt = (seed: number, p: V3) => storms(seed).find(s => angle(s.c, p) * RADIUS < s.r) ?? null;

/** Places that make the ground round them walk-only (approach radius) or unlandable (towns). */
export interface Keepout { p: V3; r: number; why: string; town?: true }
const keep$ = new Map<number, Keepout[]>();
function keepouts(seed: number): Keepout[] {
  const hit = keep$.get(seed);
  if (hit) return hit;
  const out: Keepout[] = [];
  for (const q of placesOf(seed)) {
    if (q.id === STARFORGE_ID) out.push({ p: q.p, r: STORY_WALK, why: `the last stretch to ${q.name} is walked` });
    // Towns and castles: nowhere inside their walls (huge landmarks: tens of tiles across, the layout up to SHIFT_K R off the place).
    else if (q.kind === 'town' || q.kind === 'port' || q.kind === 'castle' || q.kind === 'shrine') {
      const R = q.kind === 'shrine' ? 0 : STRUCT_R[q.kind === 'castle' ? 'castle' : q.tier ?? 'town'] ?? 0;
      out.push({ p: q.p, r: Math.max(TOWN_CLEAR, R * (1 + SHIFT_K) + 3), why: `no landing in ${q.name} itself`, town: true });
    }
    else out.push({ p: q.p, r: WALK_IN, why: `the approach to ${q.name} is on foot` });
  }
  for (const p of planet(seed).lairs.values()) if (p) out.push({ p: p as V3, r: WALK_IN, why: 'the approach to the lair is on foot' });
  keep$.set(seed, out);
  return out;
}

/** The walk-only approaches (dungeons, caves, towers, ruins, volcanoes, lairs: WALK_IN; the Starforge:
 *  STORY_WALK), without the towns' small no-landing discs. Gem travel (gemtravel.ts) lands outside them. */
export const walkOnlyZones = (seed: number): Keepout[] => keepouts(seed).filter(k => !k.town);
/** The place p stands in (inside a town's, port's, castle's or shrine's walls), if any. */
export const inPlace = (seed: number, p: V3) => keepouts(seed).find(k => k.town && angle(k.p, p) * RADIUS < k.r) ?? null;

/** Why the airship may not land at p (null: it may). `near` limits the place checks (a planner's list). */
export function landingVeto(seed: number, p: V3, near?: Keepout[]): string | null {
  for (const k of near ?? keepouts(seed)) if (angle(k.p, p) * RADIUS < k.r) return k.why;
  const s = stormAt(seed, p);
  if (s) return `${s.name} rages here`;
  if (moatShore(seed, p)) return `${MOAT_NAME} burns here`;
  const pl = planet(seed);
  if (NEVER_BIOMES.has(biomeAt(seed, p, pl.spawn, pl.seaLevel))) return 'no clear ground in this country';
  if (!clearGround(seed, p)) return 'no clear spot to set down';
  return null;
}
export const canLand = (seed: number, p: V3) => landingVeto(seed, p) === null;

/** The Molten Sea (ember-isle.ts) and SHORE_CLEAR tiles of ground either side of it: no landing there. */
export const SHORE_CLEAR = 30;
function moatShore(seed: number, p: V3) {
  if (inMoat(seed, p)) return true;
  const d = isleDistance(seed, p);
  return d > ISLE_R - SHORE_CLEAR && d < MOAT_OUT + SHORE_CLEAR;
}

/** The tile under p and its four neighbours are open grass or plains. */
function clearGround(seed: number, p: V3, tile: (seed: number, p: V3) => number = terrain) {
  if (!LAND_TILES.has(tile(seed, p))) return false;
  const f = tangent(p, Math.abs(p[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]), r = norm(cross(p, f));
  for (const d of [f, r, [-f[0], -f[1], -f[2]] as V3, [-r[0], -r[1], -r[2]] as V3]) if (!LAND_TILES.has(tile(seed, walk(p, d, 1).p))) return false;
  return true;
}

/**
 * Estimated cost (tile-equivalents of walking time) of walking from a to b: the country's pace along
 * the straight line, the open sea a wall without the ship, the fights on the way. Coarse (biome and
 * world-scale sea), so it is cheap enough to compare many landings.
 */
export function walkCost(seed: number, a: V3, b: V3, v?: Vehicles): number {
  const d = angle(a, b) * RADIUS;
  if (d < 0.5) return 0;
  // No walk crosses the Molten Sea (ember-isle.ts): only the airship does.
  if (crossesMoat(seed, a, b)) return d * MOAT_WALL;
  const pl = planet(seed), n = Math.max(1, Math.min(48, Math.ceil(d / 8)));
  const f = tangent(a, [b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
  let sum = 0;
  for (let k = 0; k < n; k++) {
    const q = walk(a, f, d * (k + 0.5) / n).p;
    const e = coarseElevation(seed, q);
    sum += e < pl.seaLevel ? (v?.ship ? 1 / SHIP_SPEED : 40) : 1 / (PALETTE_SPEED[biomeAt(seed, q, pl.spawn, pl.seaLevel, e)] ?? 1);
  }
  return sum / n * d * WALK_FIGHTS;
}

/** walkCost's factor for a way across the Molten Sea: no walk does it, so it is never the cheaper way. */
export const MOAT_WALL = 1e4;

export interface Landing { p: V3; walk: number; tiles: number }
export interface LandingOpts {
  /** Leave this much of the approach for the party to walk. */
  minWalk?: number;
  /** Check the pick on the full terrain (rivers and all): the offline walk and tests. The live walk
   *  checks it on its own chart as it comes in (cheaper: the chart is built there anyway). */
  exact?: boolean;
  /** Spots that get the ground check (inner rings, then the far ones). */
  budget?: number;
}
/**
 * The landing for a trip to `to`: of the clear spots nearest it, the one that leaves the least walking
 * (walkCost). Rings out to LAND_SEARCH, then ever wider out to LAND_FAR. Grassland first; only when
 * there is none at all within LAND_FAR (a forest or desert continent) a clear patch in any country.
 * Cheap checks (places, storms, the sea, the country) come first, then the ground: the base terrain,
 * and with `exact` the full terrain too (rivers turn ground into marsh). Null when there is nowhere at
 * all: the party walks.
 */
export function bestLanding(seed: number, to: V3, v?: Vehicles, o: LandingOpts = {}): Landing | null {
  // The Starforge's isle (ember-isle.ts): a trip there lands inside the Molten Sea, a trip elsewhere outside it.
  if (onForgeIsle(seed, to)) return isleLanding(seed, to, v, o);
  return searchLanding(seed, to, v, o, true) ?? searchLanding(seed, to, v, o, false);
}
/** Rings of the isle searched for a landing (tiles apart, and spots per ring). */
const ISLE_RING = 80, ISLE_SPOTS = 48;
/**
 * The landing for a trip to `to` on the Starforge's isle: clear ground inside the Molten Sea, outside
 * every walk-only approach (the Starforge's STORY_WALK above all, so its last stretch is walked), the
 * spots nearest `to` first; of the first few found, the one that leaves the least walking.
 */
function isleLanding(seed: number, to: V3, v: Vehicles | undefined, o: LandingOpts): Landing | null {
  const c = isleCentre(seed);
  if (!c) return null;
  const budget = (o.budget ?? 60) * 2;
  const near = keepouts(seed).filter(k => angle(k.p, c) * RADIUS < ISLE_R + k.r + 10);
  const f = tangent(c, Math.abs(c[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]), pl = planet(seed);
  const spots: { p: V3; d: number }[] = [];
  for (let r = ISLE_R - SHORE_CLEAR - 10; r >= ISLE_RING; r -= ISLE_RING) {
    for (let k = 0; k < ISLE_SPOTS; k++) {
      const p = walk(c, rot(c, f, (k + (r / ISLE_RING) * 0.37) * 2 * Math.PI / ISLE_SPOTS), r).p;
      spots.push({ p, d: angle(p, to) });
    }
  }
  spots.sort((a, b) => a.d - b.d);
  const found: Landing[] = [];
  let tried = 0;
  for (const { p } of spots) {
    if (near.some(z => angle(z.p, p) * RADIUS < z.r) || stormAt(seed, p) || moatShore(seed, p)) continue;
    const e = coarseElevation(seed, p);
    if (e < pl.seaLevel || NEVER_BIOMES.has(biomeAt(seed, p, pl.spawn, pl.seaLevel, e))) continue;
    if (++tried > budget) break;
    if (!clearGround(seed, p, baseTerrain) || (o.exact !== false && !clearGround(seed, p, terrain))) continue;
    found.push({ p, walk: walkCost(seed, p, to, v), tiles: angle(p, to) * RADIUS });
    if (found.length >= 4) break;
  }
  found.sort((a, b) => a.walk - b.walk);
  return found[0] ?? null;
}
function searchLanding(seed: number, to: V3, v: Vehicles | undefined, o: LandingOpts, grass: boolean): Landing | null {
  const budget = o.budget ?? 60;
  const near = keepouts(seed).filter(k => angle(k.p, to) * RADIUS < LAND_FAR + k.r + 10);
  const f = tangent(to, Math.abs(to[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]);
  const rings: { r: number; n: number }[] = [{ r: 0, n: 1 }];
  for (let r = 6; r <= LAND_SEARCH; r += 6) rings.push({ r, n: Math.max(6, Math.round(2 * Math.PI * r / 8)) });
  for (let r = LAND_SEARCH * 1.5; r <= LAND_FAR; r *= 1.3) rings.push({ r: Math.round(r), n: Math.min(64, Math.max(12, Math.round(2 * Math.PI * r / 60))) });
  const pl = planet(seed), found: Landing[] = [];
  let inner = 0, outer = 0;
  for (const { r, n } of rings) {
    if (r < (o.minWalk ?? 0)) continue;
    // Nothing further out can leave less walking than the best so far (walkCost >= 0.75 x tiles).
    if (found.length && r * 0.75 > Math.min(...found.map(x => x.walk))) break;
    for (let k = 0; k < n; k++) {
      if (r <= LAND_SEARCH ? inner >= budget : outer >= budget) break;
      const p = r ? walk(to, rot(to, f, (k + (r / 6) * 0.37) * 2 * Math.PI / n), r).p : to;
      if (near.some(z => angle(z.p, p) * RADIUS < z.r) || stormAt(seed, p)) continue;
      // Never on the isle or by the Molten Sea for a trip outside it (ember-isle.ts).
      if (isleDistance(seed, p) < MOAT_OUT + SHORE_CLEAR) continue;
      const e = coarseElevation(seed, p);
      if (e < pl.seaLevel) continue;
      const bio = biomeAt(seed, p, pl.spawn, pl.seaLevel, e);
      if (grass ? !LAND_BIOMES.has(bio) : NEVER_BIOMES.has(bio)) continue;
      if (r <= LAND_SEARCH) inner++; else outer++;
      if (!clearGround(seed, p, baseTerrain) || (o.exact !== false && !clearGround(seed, p, terrain))) continue;
      found.push({ p, walk: walkCost(seed, p, to, v), tiles: r });
    }
    if (found.length >= 4) break;
  }
  found.sort((a, b) => a.walk - b.walk);
  return found[0] ?? null;
}
/** A stop the player taps for in flight lands within this many tiles of the tap (past a WALK_IN approach), or not at all. */
export const STOP_RANGE = 340;
/**
 * The landing for a stop tapped in flight: the clear spot nearest the tap, in any country (a forest
 * clearing will do: the party gets off right there), or null when there is none within STOP_RANGE.
 * `clear`: keep this many tiles off the spot itself (a landmark stands there).
 * bestLanding is for trips: it holds out for grassland up to LAND_FAR away, hours of flying.
 */
export function stopLanding(seed: number, to: V3, clear = 0): V3 | null {
  const f = tangent(to, Math.abs(to[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]), sea = planet(seed).seaLevel;
  const near = keepouts(seed).filter(k => angle(k.p, to) * RADIUS < STOP_RANGE + k.r + 10);
  for (let r = clear; r <= STOP_RANGE; r += r < LAND_SEARCH ? 6 : 12) {
    const n = r ? Math.max(6, Math.round(2 * Math.PI * r / (r < LAND_SEARCH ? 8 : 20))) : 1;
    for (let k = 0; k < n; k++) {
      const p = r ? walk(to, rot(to, f, (k + (r / 6) * 0.37) * 2 * Math.PI / n), r).p : to;
      if (coarseElevation(seed, p) >= sea && landingVeto(seed, p, near) === null) return p;
    }
  }
  return null;
}
/** Rotate tangent f about the normal p by `a` radians. */
function rot(p: V3, f: V3, a: number): V3 {
  const c = Math.cos(a), s = Math.sin(a), r = cross(p, f);
  return [f[0] * c + r[0] * s, f[1] * c + r[1] * s, f[2] * c + r[2] * s];
}

/**
 * The flight from a to b: waypoints (ending at b) that bend round every storm on the way, passing
 * STORM_MARGIN outside it.
 */
export function flightPath(seed: number, a: V3, b: V3, depth = 0): V3[] {
  if (depth > 6) return [b];
  const d = angle(a, b);
  if (d < 1e-9) return [b];
  const n = norm(cross(a, b));
  for (const s of storms(seed)) {
    if (angle(s.c, a) * RADIUS < s.r || angle(s.c, b) * RADIUS < s.r) continue;   // starts or ends inside: leave it
    // Closest point of the arc a..b to the storm's centre.
    const sn = dot(s.c, n), on = norm([s.c[0] - sn * n[0], s.c[1] - sn * n[1], s.c[2] - sn * n[2]]);
    const within = angle(a, on) <= d && angle(on, b) <= d;
    const close = within ? Math.asin(Math.min(1, Math.abs(sn))) * RADIUS : Math.min(angle(s.c, a), angle(s.c, b)) * RADIUS;
    if (close >= s.r + STORM_MARGIN * 0.5) continue;
    // Round it on the side the arc already leans to.
    const side = sn >= 0 ? -1 : 1, phi = (s.r + STORM_MARGIN) / RADIUS;
    const w = norm([s.c[0] * Math.cos(phi) + side * n[0] * Math.sin(phi), s.c[1] * Math.cos(phi) + side * n[1] * Math.sin(phi), s.c[2] * Math.cos(phi) + side * n[2] * Math.sin(phi)]);
    return [...flightPath(seed, a, w, depth + 1), ...flightPath(seed, w, b, depth + 1)];
  }
  return [b];
}
/** Length (tiles) of a flight from a along waypoints. */
export function pathTiles(a: V3, route: V3[]) {
  let t = 0, p = a;
  for (const q of route) { t += angle(p, q) * RADIUS; p = q; }
  return t;
}

export type LegMode = 'walk' | 'fly';
export interface Leg { mode: LegMode; from: V3; to: V3; tiles: number }
export interface Trip {
  /** Take the airship (else walk all the way). */
  fly: boolean;
  legs: Leg[];
  /** Where the airship is parked now (the first walk leads there), the landing, the flight's waypoints. */
  ship?: V3;
  land?: V3;
  route?: V3[];
  cost: number;
  footCost: number;
  /** Why it walks (for the journal and tests). */
  why?: string;
}

/**
 * Plan a trip from `from` to `to` (Final Fantasy rules): walk all the way, or walk to the parked
 * airship, fly (round the storms) to the clear spot near `to` that leaves the least walking, and walk
 * in. Flies only with the airship, only a flight of at least FLY_MIN tiles, and only when it beats
 * walking by PREFER_AIR. Never lands where landingVeto says no.
 */
export function planTrip(seed: number, from: V3, to: V3, parked: V3 | null | undefined, v?: Vehicles, exact = true): Trip {
  const foot = (why: string): Trip => ({ fly: false, legs: [{ mode: 'walk', from, to, tiles: angle(from, to) * RADIUS }], cost: footCost, footCost, why });
  const footCost = walkCost(seed, from, to, v);
  if (!has(v, 'airship')) return foot('no airship');
  const ship = parked ?? from;
  if (angle(from, to) * RADIUS <= FLY_MIN) return foot('a short walk');
  const land = bestLanding(seed, to, v, { exact });
  if (!land) return foot('no clear ground to land on near there');
  const route = flightPath(seed, ship, land.p), flyTiles = pathTiles(ship, route);
  if (flyTiles < FLY_MIN) return foot('the airship is parked too close to be worth it');
  const toShip = angle(from, ship) * RADIUS;
  const cost = (toShip > AT_SHIP ? walkCost(seed, from, ship, v) : 0) + flyTiles / AIR_SPEED + BOARD_COST + land.walk;
  if (cost > footCost * PREFER_AIR) return foot('walking is as quick');
  const legs: Leg[] = [];
  if (toShip > AT_SHIP) legs.push({ mode: 'walk', from, to: ship, tiles: toShip });
  legs.push({ mode: 'fly', from: ship, to: land.p, tiles: flyTiles });
  if (land.tiles > 0.5) legs.push({ mode: 'walk', from: land.p, to, tiles: angle(land.p, to) * RADIUS });
  return { fly: true, legs, ship, land: land.p, route, cost, footCost };
}

/** Where to park a newly given (or an old save's) airship: the best clear spot near p (null: none). */
export function parkNear(seed: number, p: V3, v?: Vehicles, exact = true): V3 | null {
  return bestLanding(seed, p, v, { exact })?.p ?? null;
}

/** Saved airship state (WorldSave.airship): where it is parked (absent while flying, or not yet given). */
export interface AirshipSave { p: V3 }
