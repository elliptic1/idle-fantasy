// Mistveil Isle (t416u). Todd: "There was even a special island, and I think it was hidden off the map.
// When you went there, that was the only place in the world you could find these certain monsters."
//
// One per world, seeded: a small island raised out of the sea nearest home, a few hundred tiles
// offshore, so it is never seen from land (the party sees about 20 tiles ahead). Inside its mist
// (ISLE_MIST tiles) the idle boat drifts toward it (world.ts pickWander, isleDrift). It is real land: gen.ts elevation()
// lifts the sea floor inside ISLE_OUTER tiles (isleLift), so the chart, the 3D ground, rivers and the
// boat all treat it like any other island. The globe map's coarse terrain (coarseElevation) never
// shows it, and its places are not in the place catalog, so nothing marks it on the Map until the
// party has been there (then the journal does). Villagers in port towns hint at it (islandRumour).
// Its waters and shore spawn only its own four monsters (species.ts HOME.Isle), and its boss waits
// at a lair on the hilltop. Pure: no DOM.
import { asLayout, coarseElevation, planet, planetReady, regionAt, type Poi } from '../bigworld/gen';
import { fbm3, ihash, u01 } from '../bigworld/noise';
import { angle, bearingTo, cross, dot, norm, RADIUS, tileOf, tileCenter, walk, tangent, type V3 } from '../bigworld/sphere';

/** Island radius of the lift (tiles); land reaches about 70% of it. */
export const ISLE_OUTER = 44;
export const ISLE_ID = 'isle:mistveil';
export const ISLE_LAIR_ID = 'isle:mistveil:lair';
export const ISLE_NAME = 'Mistveil Isle';
/** Mist zone (tiles from the centre): its waters spawn the isle's monsters, and the idle boat drifts toward it. */
export const ISLE_MIST = 400;
/** How far off the nearest coast it lies (tiles): far beyond the ~20 tiles the party sees ahead. */
const OFFSHORE = 350;

export interface Isle { p: V3; lair: V3; region: number }
const isles = new Map<number, Isle | null>();
let searching = 0;

/**
 * The seed's secret isle: out in the sea nearest home, OFFSHORE tiles past where it turns properly
 * deep, with open water all round. Null only if no sea is found at all (tests rule it out).
 */
export function isleOf(seed: number): Isle | null {
  if (isles.has(seed)) return isles.get(seed)!;
  const pl = planet(seed);
  // While searching, elevation() sees no isle (regionAt and friends may sample it).
  isles.set(seed, null);
  searching++;
  try { return asLayout(() => findIsle(seed, pl)); } finally { searching--; }
}

function findIsle(seed: number, pl: ReturnType<typeof planet>): Isle | null {
  const sea = (q: V3, margin: number) => coarseElevation(seed, q) < pl.seaLevel - margin;
  const rot = u01(ihash(seed ^ 0x15e, 1, 1)) * Math.PI * 2;
  let best: V3 | null = null, bestD = Infinity;
  for (let k = 0; k < 24; k++) {
    const a = rot + k * Math.PI / 12;
    const f = tangent(pl.spawn, norm([Math.cos(a), Math.sin(a), Math.cos(a * 3) * 0.4]));
    for (let d = 2000; d < Math.min(bestD, 500_000); d += 1000) {
      if (!sea(walk(pl.spawn, f, d).p, 0.03)) continue;
      const q = walk(pl.spawn, f, d + OFFSHORE).p;
      let open = sea(q, 0.04);
      for (let j = 0; j < 8 && open; j++) open = sea(walk(q, tangent(q, norm([Math.cos(j * 0.785), Math.sin(j * 0.785), 0.31])), 300).p, 0.02);
      if (open) { best = q; bestD = d + OFFSHORE; break; }
    }
  }
  if (!best) return null;
  const t = tileOf(best);
  const p = tileCenter(t.face, t.i, t.j);
  // The lair stands a little off the centre (the island POI marks the middle).
  const lair = walk(p, tangent(p, [0, 0, 1]), 9).p;
  const isle: Isle = { p, lair, region: regionAt(seed, p) };
  isles.set(seed, isle);
  return isle;
}

/** Tiles from p to the isle's centre (Infinity when there is no isle). */
export function isleDistance(seed: number, p: V3) {
  const i = isleOf(seed);
  return i ? angle(p, i.p) * RADIUS : Infinity;
}
/** In the isle's mist (its waters, shore and land): only the isle's monsters spawn here. */
export const inIsle = (seed: number, p: V3) => isleDistance(seed, p) < ISLE_MIST;

const COS_OUTER = Math.cos(ISLE_OUTER / RADIUS);
/**
 * gen.ts elevation() hook: raise the sea floor into the isle. `e` is the raw elevation at p. A no-op
 * while the planet is still being built (its sea level comes from raw elevations) and everywhere
 * outside the isle (one dot product).
 */
let liftSeed = NaN, liftIsle: Isle | null = null;
export function isleLift(seed: number, p: V3, e: number) {
  if (seed !== liftSeed) {
    if (searching || !planetReady(seed)) return e;
    liftIsle = isleOf(seed); liftSeed = seed;
  }
  const i = liftIsle;
  if (!i || p[0] * i.p[0] + p[1] * i.p[1] + p[2] * i.p[2] < COS_OUTER) return e;
  const t = 1 - angle(p, i.p) * RADIUS / ISLE_OUTER;
  const x = p[0] * RADIUS, y = p[1] * RADIUS, z = p[2] * RADIUS;
  const wob = fbm3(seed ^ 0x1515, x / 14, y / 14, z / 14, 2) - 0.5;
  const sea = planet(seed).seaLevel;
  // Capped low (gen.ts classify: cliffs and mountains need 0.025 above the sea): a gentle green isle, never a peak.
  return Math.max(e, Math.min(sea + 0.022, sea - 0.03 + 0.1 * t + wob * 0.05));
}

/** The isle's places in chunk (face, cx, cy): the island itself and its guardian's lair. */
export function islePois(seed: number, face: number, cx: number, cy: number, chunk: number): Poi[] {
  const i = isleOf(seed);
  if (!i) return [];
  const out: Poi[] = [];
  for (const [id, kind, p, name] of [[ISLE_ID, 'island', i.p, ISLE_NAME], [ISLE_LAIR_ID, 'lair', i.lair, 'The Sovereign\'s Hollow']] as const) {
    const t = tileOf(p);
    if (t.face === face && Math.floor(t.i / chunk) === cx && Math.floor(t.j / chunk) === cy) out.push({ id, kind, p, name, region: i.region });
  }
  return out;
}

/** A bearing word from `from` toward the isle and how far, for a port-town rumour. */
export function isleHint(seed: number, from: V3): { bearing: number; tiles: number } | null {
  const i = isleOf(seed);
  if (!i) return null;
  // Bearing as world.ts talkContext measures it for town-talk's compass(): 0 = north, clockwise.
  const north = tangent(from, [0, 0, 1]), east = cross(north, from);
  const t = tangent(from, [i.p[0] - from[0], i.p[1] - from[1], i.p[2] - from[2]]);
  return { bearing: Math.atan2(dot(t, east), dot(t, north)), tiles: angle(from, i.p) * RADIUS };
}

/** While the isle is unfound and the boat is in its mist: a waypoint up to 40 tiles toward it. */
export function isleDrift(seed: number, p: V3, found: boolean): V3 | null {
  const i = isleOf(seed);
  if (!i || found) return null;
  const d = angle(p, i.p) * RADIUS;
  if (d > ISLE_MIST || d < 20) return null;
  return walk(p, bearingTo(p, i.p), Math.min(40, d - 15)).p;
}
