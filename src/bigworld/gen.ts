// Deterministic procedural planet for Idle Fantasy 1.1 ("Big World", design rev 2).
// Everything is a pure function of (worldSeed, point on the sphere).
import { ADJECTIVES, REGIONS } from '../content';
import { isleLift, islePois } from '../monsters/isle';
import { campsInChunk, campsOf } from './camps';
import { springsInChunk } from './springs';
import { fbm3, ihash, ridge3, u01 } from './noise';
import { LAIR_SAFE } from './lookout';
import { angle, cross, dot, faceCoords, FACES, fromFace, N, norm, RADIUS, SCALE, tileCenter, tileOf, type V3 } from './sphere';
import { castleIn, placesInChunk, placesInRegion, placesOf } from './places';
import { inMoat, isleCentre, MOAT_OUT, nearMoat } from './ember-isle';
import { codeAt, MAX_EXT, peekStructure, stamp, structExt, STRUCT_KINDS, structureOf, type RawTerrain, type Structure } from './structures';
import { beltAt, climate, climBiome, CLIM, drainage, drainCell, drainNear, HG, LAPSE, linePoints, moistAt, nearWater, SNOW_T, tempGrid, type ClimateInput } from './climate';

export const CHUNK = 32;
export const CHUNKS_PER_FACE = N / CHUNK;
export const SAFE_RADIUS = 6;

/** Wall (huge landmarks, 2026-12-12): the stamped footprint of a town's or castle's walls, towers and buildings (structures.ts). */
export const Tile = { Ground: 0, Road: 1, Shallows: 2, Sea: 3, Mountain: 4, Forest: 5, Flowers: 6, Sand: 7, Cliff: 8, Snow: 9, Marsh: 10, River: 11, Ford: 12, Bridge: 13, Lava: 14, Wall: 15 } as const;
export type Tile = typeof Tile[keyof typeof Tile];
export const TILE_KINDS = 16;
/**
 * Impassable: mountains, cliffs, river water (cross at fords and bridges; design §2.5.2) and lava
 * (lava fields, 2026-12-12: pools, flows and the rivers of a lava region). Open water is crossed by boat.
 */
export const BLOCKED = new Uint8Array([0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 0, 0, 1, 1]);
export const WATER = new Uint8Array([0, 0, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
/** Walking speed factor per tile (design §2.5.2). */
export const TILE_SPEED = new Float32Array([1, 1, 1, 1, 1, 1, 1, 1, 1, 0.85, 0.75, 1, 0.45, 1, 1, 1]);

// Tuned with tools/planet-stats.ts: ~40% ocean, ~6% of land impassable, ~8% Dread.
export const OCEAN_SHARE = 0.4;
const SHALLOW = 0.022;
const BEACH = 0.009;
/** Smooth fields are sampled on a global lattice every LATTICE tiles of face coordinates and
 *  interpolated per tile. That is ~16x cheaper per chunk and still a pure function of the tile. */
const LATTICE = 4;

export type PoiKind = 'town' | 'port' | 'dungeon' | 'landmark' | 'shard' | 'lair' | 'island' | 'wreck' | 'marvel' | 'castle' | 'wonder'
  // World rev 7 (places.ts): the catalog's other landmarks.
  | 'cave' | 'tower' | 'shrine' | 'ruins' | 'volcano'
  // Castle camps (camps.ts): checkpoints graded by level.
  | 'camp'
  // Fairy springs and oases (springs.ts): revive and heal (2026-12-11).
  | 'spring';
export interface Poi { id: string; kind: PoiKind; p: V3; name: string; region: number }

// ---- fields ------------------------------------------------------------------------------
/** Raw elevation at unit vector p. */
export function elevation(seed: number, p: V3) {
  const x = p[0] * RADIUS, y = p[1] * RADIUS, z = p[2] * RADIUS;
  // Continents scale with the planet (a handful of landmasses and oceans); bays and peninsulas at
  // ~9,000 tiles; the coastline detail stays at the 1.1 tile scale so it looks the same up close.
  const C = 2600 * SCALE;
  const cont = fbm3(seed ^ 0x1234567, x / C, y / C, z / C, 5);
  const mid = fbm3(seed ^ 0x3c3c3c, x / 9000, y / 9000, z / 9000, 3);
  const detail = fbm3(seed ^ 0x7654321, x / 170, y / 170, z / 170, 2);
  // t416u: the secret Mistveil Isle rises out of the open sea here (monsters/isle.ts; a no-op elsewhere).
  return isleLift(seed, p, cont * 0.66 + mid * 0.18 + detail * 0.16);
}

/** Elevation without the tile-scale detail (its mean instead): cheap, for world-scale questions (land or sea, coasts). */
export function coarseElevation(seed: number, p: V3) {
  const x = p[0] * RADIUS, y = p[1] * RADIUS, z = p[2] * RADIUS, C = 2600 * SCALE;
  return fbm3(seed ^ 0x1234567, x / C, y / C, z / C, 5) * 0.66 + fbm3(seed ^ 0x3c3c3c, x / 9000, y / 9000, z / 9000, 3) * 0.18 + 0.5 * 0.16;
}

export function isSeaAt(seed: number, p: V3) { return elevation(seed, p) < planet(seed).seaLevel; }

// Fields per lattice point: elevation, ridge, pass (the range field), trail (roads), moisture, and
// (world gen 8) sea-level temperature.
const NF = 6;

// ---- elevation (design §2.5.2) -------------------------------------------------------------
/** Altitude scale: tiles above sea level of the highest peaks (normalised altitude = alt / ALT_MAX). */
export const ALT_MAX = 60;
/** Altitude in tiles above sea level from the lattice fields: plateaus from elevation, ranges from the ridge field. */
/** Ridge field value where a range's flank begins, and the height it adds at its crest (tiles). */
export const RANGE_R0 = 0.8, RANGE_H = 30;
/** Extra height (tiles) of a range's summit massif over its core (stored altitude caps at 63.75). */
export const SUMMIT_H = 20;
export function altitudeOf(e: number, ridge: number, pass: number, sea: number, keep = 1) {
  const lift = e - sea;
  if (lift <= 0) return 0;
  let h = Math.min(lift, 0.3) * 50;
  // Ranges (pass field) fade in over a band instead of switching on (mountains pass 3): the switch
  // stood whole ranges up as walkable walls 80 tiles tall at its edge. Pass 4: flanks ~10 tiles wide
  // rising RANGE_H (was ~120 tiles in ~8, clamped at 64 when stored): still cliff at 2-4 tiles per
  // tile, but with room for switchback trails (trailHeight) from the foothills to the crest.
  if (lift > 0.02 && pass > 0.42 && ridge > RANGE_R0) h += RANGE_H * band01((ridge - RANGE_R0) / 0.17) * band01((pass - 0.42) / 0.08) * band01((lift - 0.02) / 0.02);
  // Pass 5: the impassable core of a range (ridge > 0.9, pass > 0.5) rises into a summit massif above
  // the snow line, tallest where the pass field is high (peaks) and lower between (saddles), so a range
  // reads as one big mountain with its own snowcap rather than a carpet of peak sprites.
  // keep (summitKeep): 0 where a trail crosses the range, so it crosses at a saddle (pass 6).
  if (keep > 0 && lift > 0.025 && pass > 0.5 && ridge > 0.9) h += keep * SUMMIT_H * band01((ridge - 0.9) / 0.1) * band01((pass - 0.5) / 0.16);
  return h;
}
const band01 = (v: number) => { const t = v < 0 ? 0 : v > 1 ? 1 : v; return t * t * (3 - 2 * t); };

/**
 * Steepest walkable ground (tiles of rise per tile, mountains pass 3): climbs read as hills and
 * trails from the chase camera. Anything steeper is a cliff (impassable, drawn as sheer rock).
 */
export const SLOPE_MAX = 1.15;
const fs0 = new Float32Array(NF), fs1 = new Float32Array(NF);
/** Ground slope (tiles per tile) at fields f with per-tile field derivatives du, dv (central differences). */
export function slopeOf(f: ArrayLike<number>, du: ArrayLike<number>, dv: ArrayLike<number>, sea: number) {
  const at = (o: Float32Array, a: number, b: number) => {
    for (let k = 0; k < 3; k++) o[k] = f[k] + du[k] * a + dv[k] * b;
    return altitudeOf(o[0], o[1], o[2], sea);
  };
  const gx = at(fs1, 0.5, 0) - at(fs0, -0.5, 0), gy = at(fs1, 0, 0.5) - at(fs0, 0, -0.5);
  return Math.hypot(gx, gy);
}
// ---- mountain trails (mountains pass 4) ---------------------------------------------------
// Switchback trails cut into the ranges, a pure function of the seed and the place. The planet is
// cut into corridors TRAIL_SPACING tiles apart across a fixed 3D axis (two families of corridors at
// right angles; continuous over chunk and face edges). In a corridor, u is the offset across it from
// its centre line and v the distance along it. The trail's ground height is a zig-zag in u alone:
// leg n climbs TRAIL_R tiles while u crosses the corridor, even legs one way and odd legs back, joined
// by flat hairpin landings at the edges. A tile is on the trail where the mountainside's own height
// matches a leg's height at its u (within TRAIL_HALF tiles across the slope), and is regraded to that
// height. Where a corridor runs up a flank (the ridge's contours run along u) each leg is one line
// across the corridor and the legs stack into a switchback from the foothills to the crest; over the
// crest the top leg turns and the same legs lead down the far side. As the height depends on u alone
// and |grad u| <= 1, no walk along a trail is steeper than TRAIL_GRADE_MAX whatever the mountain does.
// Which family carries the trail is decided on each corridor's centre line, so it is the same right
// across the corridor (a family switching part way across a flank broke the trails).
// TRAIL_HALF (Todd 2026-12-12: the four heroes did not fit on the thin trail): 1.45 tiles of height
// either side of a leg (was 1.3), about three tiles across the slope, room for the party two by two
// (world.ts updateRoom folds it to 2x2 on a mountain trail). Wider regrades the band's edges into steps
// steeper than SLOPE_MAX (tests/mountains3, from 1.9) and reshapes the land the offline walk crosses
// (tests/explore-mode, from 1.5).
export const TRAIL_SPACING = 64, TRAIL_A = 10, TRAIL_R = 10, TRAIL_HALF = 1.45;
/** Each leg ends in a flat landing this long (tiles of u), where it meets the next leg at one height: the hairpin. */
export const TRAIL_LANDING = 2.5;
/** Steepest walk along a trail (tiles per tile). */
export const TRAIL_GRADE_MAX = TRAIL_R / (2 * (TRAIL_A - TRAIL_LANDING));
const trailAxes = new Map<number, V3[]>();
/** Two corridor families (3D axes at right angles): for each, the across axis and the along axis. */
export const TRAIL_FAMILIES = 2;
function trailAxis(seed: number): V3[] {
  let a = trailAxes.get(seed);
  if (!a) {
    const e1 = randomUnit(ihash(seed ^ 0x7a1a, 3, 1), ihash(seed ^ 0x7a1a, 4, 2));
    const r = randomUnit(ihash(seed ^ 0x7a1b, 5, 3), ihash(seed ^ 0x7a1b, 6, 4));
    const e2 = norm(cross(e1, r));
    a = [e1, e2, norm(cross(e1, e2))];
    trailAxes.set(seed, a);
  }
  return a;
}
/** Corridor index k, across offset u and along distance v (tiles) of unit vector p in corridor family `fam`. */
export function trailFrame(seed: number, p: V3, fam = 0) {
  const ax = trailAxis(seed), e = ax[fam], g = ax[1 - fam];
  const w = (p[0] * e[0] + p[1] * e[1] + p[2] * e[2]) * RADIUS;
  const k = Math.floor(w / TRAIL_SPACING);
  return { k, u: w - (k + 0.5) * TRAIL_SPACING, v: (p[0] * g[0] + p[1] * g[1] + p[2] * g[2]) * RADIUS };
}
/** True where the fields lie in a range's footprint (where altitudeOf lifts the ridge). */
export const inRange = (f: ArrayLike<number>, sea: number) => f[0] - sea > 0.02 && f[2] > 0.42 && f[1] > RANGE_R0;
/**
 * Direction (along i, along j) across the ridge at tile (face, i, j), from the ridge field itself: its
 * gradient one tile either side, or on the fold of the crest (where that gradient cancels out) its
 * sharpest downward bend.
 */
function crestAcross(seed: number, face: number, i: number, j: number): [number, number] {
  const r = (di: number, dj: number) => {
    const q = tileCenter(face, i + di, j + dj);
    return ridge3(seed ^ 0x2468ace, q[0] * RADIUS / 150, q[1] * RADIUS / 150, q[2] * RADIUS / 150);
  };
  const ri = r(1, 0), rI = r(-1, 0), rj = r(0, 1), rJ = r(0, -1);
  const gx = ri - rI, gy = rj - rJ;
  if (Math.hypot(gx, gy) > 0.012) return [gx, gy];
  const r0 = r(0, 0);
  const cii = ri + rI - 2 * r0, cjj = rj + rJ - 2 * r0;
  const cij = (r(1, 1) - r(1, -1) - r(-1, 1) + r(-1, -1)) / 4;
  // Eigenvector of the most negative eigenvalue of [[cii, cij], [cij, cjj]].
  const th = 0.5 * Math.atan2(2 * cij, cii - cjj);
  const c = Math.cos(th), s = Math.sin(th);
  const l1 = cii * c * c + 2 * cij * c * s + cjj * s * s, l2 = cii * s * s - 2 * cij * c * s + cjj * c * c;
  return l1 < l2 ? [c, s] : [-s, c];
}
/** Centre-line samples per (seed, family, corridor, whole v, hemisphere): see lineSample. */
const lineCache = new Map<string, number>();
/**
 * Whether the corridor's centre line at along-distance v (whole tiles), on hemisphere `hemi` (+1 / -1
 * along the frame's third axis; each centre line is a circle crossing both), runs across a range there
 * (1) or not (0: off the ranges, or along the ridge).
 */
function lineSample(seed: number, sea: number, fam: number, k: number, vi: number, hemi: number) {
  const key = `${seed}|${fam}|${k}|${vi}|${hemi}|${legacy}`;
  const got = lineCache.get(key);
  if (got !== undefined) return got;
  const ax = trailAxis(seed), e = ax[fam], g = ax[1 - fam], n = ax[2];
  const a = (k + 0.5) * TRAIL_SPACING / RADIUS, b = vi / RADIUS, c2 = 1 - a * a - b * b;
  let out = 0;
  if (c2 > 0) {
    const c = Math.sqrt(c2) * hemi;
    out = lineAt(seed, sea, fam, [a * e[0] + b * g[0] + c * n[0], a * e[1] + b * g[1] + c * n[1], a * e[2] + b * g[2] + c * n[2]]);
  }
  if (lineCache.size > 400_000) lineCache.clear();
  lineCache.set(key, out);
  return out;
}
/** Centre-line sample at p0 (see lineSample). */
function lineAt(seed: number, sea: number, fam: number, p0: V3) {
  const t = tileOf(p0);
  const f = tileFields(seed, t.face, t.i, t.j);
  if (!inRange(f, sea)) return 0;
  let gx = fdu[1], gy = fdv[1];
  if (f[1] > 0.9) { const d = crestAcross(seed, t.face, t.i, t.j); gx = d[0]; gy = d[1]; }
  const p = tileCenter(t.face, t.i, t.j), pi = tileCenter(t.face, t.i + 1, t.j), pj = tileCenter(t.face, t.i, t.j + 1);
  const e = trailAxis(seed)[fam];
  const ui = ((pi[0] - p[0]) * e[0] + (pi[1] - p[1]) * e[1] + (pi[2] - p[2]) * e[2]) * RADIUS;
  const uj = ((pj[0] - p[0]) * e[0] + (pj[1] - p[1]) * e[1] + (pj[2] - p[2]) * e[2]) * RADIUS;
  const um = Math.hypot(ui, uj), gm = Math.hypot(gx, gy);
  // The corridor crosses the range where u runs along the ridge's contours (its gradient across them).
  const cos = um < 0.3 || gm < 1e-9 ? 1 : Math.abs(ui * gx + uj * gy) / (um * gm);
  return cos < 0.45 ? 1 : 0;
}
/** Whether family `fam` carries the trail in corridor k at along-distance v (either neighbouring whole v crossing a range). */
const CARRY_REACH = 3;
function carries(seed: number, sea: number, fam: number, k: number, v: number, hemi: number) {
  // Pass 6: a few centre-line samples either way (the decision flickered off along a leg and cut it).
  const v0 = Math.floor(v);
  for (let d = -CARRY_REACH; d <= CARRY_REACH + 1; d++) if (lineSample(seed, sea, fam, k, v0 + d, hemi)) return true;
  return false;
}

/**
 * How much of the summit massif (altitudeOf keep) stands at p with fields f: 1 away from the trails;
 * inside a corridor whose trail crosses the range it falls to 0 within TRAIL_A + 1.5 of the corridor's
 * centre line (the trail's own width; over SADDLE_FADE tiles), so trails cross at a saddle between summits instead of being
 * walled into the core (pass 6: the summits of pass 5 cut many trails off from the low ground).
 */
const SADDLE_FADE = 5;
export function summitKeep(seed: number, sea: number, f: ArrayLike<number>, p: V3) {
  if (!(f[1] > 0.9 && f[2] > 0.5 && f[0] - sea > 0.025)) return 1;
  const ax = trailAxis(seed), hemi = p[0] * ax[2][0] + p[1] * ax[2][1] + p[2] * ax[2][2] < 0 ? -1 : 1;
  let keep = 1;
  for (let fam = 0; fam < TRAIL_FAMILIES; fam++) {
    const { k, u, v } = trailFrame(seed, p, fam);
    const au = Math.abs(u) - (TRAIL_A + 1.5);
    if (au >= SADDLE_FADE || !carries(seed, sea, fam, k, v, hemi)) continue;
    keep = Math.min(keep, au <= 0 ? 0 : band01(au / SADDLE_FADE));
  }
  return keep;
}
/**
 * True where p lies in a range inside a corridor that carries a switchback trail over it (the trail
 * itself winds about within it): for the long-range planner (route.ts), which walks such a cell as
 * passable, at the switchback's extra length.
 */
export function trailCorridor(seed: number, p: V3) {
  const t = tileOf(p), sea = planet(seed).seaLevel, f = tileFields(seed, t.face, t.i, t.j);
  if (!inRange(f, sea)) return false;
  const ax = trailAxis(seed), hemi = p[0] * ax[2][0] + p[1] * ax[2][1] + p[2] * ax[2][2] < 0 ? -1 : 1;
  for (let fam = 0; fam < TRAIL_FAMILIES; fam++) {
    const { k, u, v } = trailFrame(seed, p, fam);
    if (Math.abs(u) <= TRAIL_A && carries(seed, sea, fam, k, v, hemi)) return true;
  }
  return false;
}
/**
 * Height (tiles) of the trail at tile (face, i, j), for a mountainside of natural height h and slope
 * `grade` there; NaN off the trail.
 */
export function trailHeight(seed: number, sea: number, face: number, i: number, j: number, h: number, grade: number) {
  const p = tileCenter(face, i, j), ax = trailAxis(seed), hemi = p[0] * ax[2][0] + p[1] * ax[2][1] + p[2] * ax[2][2] < 0 ? -1 : 1;
  for (let fam = 0; fam < TRAIL_FAMILIES; fam++) {
    const { k, u, v } = trailFrame(seed, p, fam);
    if (Math.abs(u) > TRAIL_A + TRAIL_HALF || !carries(seed, sea, fam, k, v, hemi)) continue;
    const ua = TRAIL_A - TRAIL_LANDING, uc = u < -ua ? -ua : u > ua ? ua : u;
    const phi = TRAIL_R * (uc + ua) / (2 * ua);
    const off = (ihash(seed ^ (0x7a11 + fam), k, 7) % 1000) / 1000 * 2 * TRAIL_R;
    // Across the slope the band is TRAIL_HALF tiles each side; on near-flat ground (a rounded crest,
    // a saddle) at least ~3 tiles of u wide, so the top legs meet over it. Pass 5: on moderate slopes
    // the band no longer spreads into a wide blob (it was |dh| < 1.56 whatever the grade): about 2-4
    // tiles wide, so a trail reads as a path of even width.
    const g = grade < 0.2 ? 1.2 : Math.max(grade, 0.75);
    let best = Infinity, bh = NaN;
    const n0 = Math.floor((h - off) / TRAIL_R);
    for (let n = n0 - 2; n <= n0 + 1; n++) {
      const hc = off + n * TRAIL_R + (n & 1 ? TRAIL_R - phi : phi);
      const d = Math.abs(h - hc) / g;
      if (d < best) { best = d; bh = hc; }
    }
    // Each tile takes its nearest leg; the rise between two tiers close together is a step of rock no
    // walk climbs (the planners refuse steps over SLOPE_MAX: path.ts), not a tile of rock.
    if (best >= TRAIL_HALF || bh < 1) return NaN;
    return bh;
  }
  return NaN;
}
/** The ground height of a trail tile: regraded fully on steep rock, blending to the natural height on gentle ground. */
export const trailGround = (h: number, th: number, grade: number) => h + (th - h) * band01((grade - 0.5) / 0.5);

/** World gen 7's snow line (tiles) at planet z, nudged by moisture (kept for reference; gen 8 uses snowy / snowLineAt). */
export const snowLine = (z: number, moist: number) => 40 - 16 * z * z + (moist - 0.5) * 6;
/** World gen 8: ground at sea-level temperature t (the temperature field) and altitude alt (tiles) lies under snow. */
export const snowy = (t: number, alt: number) => t - LAPSE * alt < SNOW_T;
/** Snow line (tiles of altitude) at p for the planet last built (Infinity where it never snows: the ground3d snowcap fallback). */
export function snowLineAt(p: V3, seed = lastSeed) {
  if (!Number.isFinite(seed)) return Infinity;
  const t = tempGrid(climate(climateInput(seed)), p);
  return Math.max(0, (t - SNOW_T) / LAPSE);
}
let lastSeed = NaN;
function latticePoint(seed: number, face: number, li: number, lj: number, out: Float32Array, o: number) {
  fieldsAt(seed, fromFace(face, li * LATTICE, lj * LATTICE), out, o);
}
/**
 * The generator's fields at unit vector p (gen.ts lattice points, the Map's detail mode, the skyline).
 * World gen 8 (climate.ts): the range field rises only in the mountain belts along the plate lines
 * and fades where a river or lake of the drainage passes (valleys and gorges, so the water runs
 * through and the ranges open into passes); moisture and temperature come from the planet's climate.
 * In layout mode (layoutTerrain) the world gen 7 fields instead, where every place was laid out.
 */
export function fieldsAt(seed: number, p: V3, out: Float32Array, o: number) {
  const x = p[0] * RADIUS, y = p[1] * RADIUS, z = p[2] * RADIUS;
  out[o] = elevation(seed, p);
  out[o + 1] = ridge3(seed ^ 0x2468ace, x / 150, y / 150, z / 150);
  const pass0 = fbm3(seed ^ 0x13579b, x / 700, y / 700, z / 700, 2);
  out[o + 3] = fbm3(seed ^ 0x51ed27, x / 620, y / 620, z / 620, 2);
  const moist0 = fbm3(seed ^ 0x9e3779, x / 320, y / 320, z / 320, 2);
  if (legacy) { out[o + 2] = pass0; out[o + 4] = moist0; out[o + 5] = 12; return; }
  const ci = climateInput(seed), cl = climate(ci);
  const b = beltAt(seed, p);
  // Inside a belt the old range field still shapes peaks and saddles; outside it nothing rises.
  let pass = 0.3 + 0.42 * b + (pass0 - 0.5) * 0.36 * b;
  let m = moistAt(cl, p) + (moist0 - 0.5) * 0.6, t = tempGrid(cl, p);
  // Keep zones (KEEP_IN..KEEP_OUT round every town, castle, camp and lair: they were laid out on world
  // gen 7's ground and keep their places): the ranges open, so none sits on a peak or is walled into a
  // pocket; the land is cleared for fields (no wall-to-wall jungle or marsh: room to farm and to land
  // the airship); and in the frozen north it is a sheltered, thawed haven (tundra, not the ice cap).
  // The fields reach further out than the opening in the ranges: an airship sets down a few hundred
  // tiles from a dungeon (airship.ts WALK_IN) and needs open ground there.
  // Right round home (old 1) the pass and moisture are world gen 7's whatever the keep zones and
  // valleys would make them (below): only the haven's thaw is looked up there.
  const old = oldCountry(seed, p);
  if (old >= 1 ? t < HAVEN_T : pass > 0.4 || m > moist0 || t < HAVEN_T) {
    const kd = keepDistance(seed, p, FIELDS_OUT);
    if (kd < KEEP_OUT) {
      const w = 1 - band01((kd - KEEP_IN) / (KEEP_OUT - KEEP_IN));
      pass -= 0.5 * w;
      if (t < HAVEN_T) t += (HAVEN_T - t) * w;
    }
    // Fields: no wetter than world gen 7's ground there (its meadows and woods, never solid jungle).
    if (kd < FIELDS_OUT && m > moist0) m += (moist0 - m) * (1 - band01((kd - FIELDS_IN) / (FIELDS_OUT - FIELDS_IN)));
  }
  if (old < 1 && pass > 0.4) {
    const wd = nearWater(drainage(ci), p);
    if (wd < VALLEY) pass -= 0.45 * (1 - band01(wd / VALLEY));
  }
  // The old country: right round home (where every new and early save walks) and round the Starforge's
  // isle (its Molten Sea ring and landing were laid out on it), the ground is world gen 7's as it was
  // (its ranges, woods and meadows; no keep zones or valleys), blending into the climate planet beyond.
  if (old >= 1) { pass = pass0; m = moist0; }   // exactly (a blend by 1 is not bit-exact)
  else if (old > 0) { pass += (pass0 - pass) * old; m += (moist0 - m) * old; }
  out[o + 2] = pass;
  out[o + 4] = Math.max(0, Math.min(1, m));
  out[o + 5] = t;
}
/** The old country (fieldsAt): world gen 7's ground within OLD_IN tiles of home, blending out by OLD_OUT;
 *  round the Starforge's isle the same within OLD_ISLE_IN / OLD_ISLE_OUT tiles of its Molten Sea. */
export const OLD_IN = 1500, OLD_OUT = 3000, OLD_ISLE_IN = 300, OLD_ISLE_OUT = 2500;
/** The home part of the old country: 1 within OLD_IN tiles of home, 0 beyond OLD_OUT. */
export function homeOld(seed: number, p: V3) {
  return 1 - band01((angle(p, planet(seed).spawn) * RADIUS - OLD_IN) / (OLD_OUT - OLD_IN));
}
/** 1 in the old country, 0 beyond, smooth between. */
export function oldCountry(seed: number, p: V3) {
  let w = homeOld(seed, p);
  if (w < 1) {
    const c = isleCentre(seed);
    if (c) w = Math.max(w, 1 - band01((angle(p, c) * RADIUS - MOAT_OUT - OLD_ISLE_IN) / (OLD_ISLE_OUT - OLD_ISLE_IN)));
  }
  return w;
}
/** Fields round a kept place: cleared to FIELDS_IN tiles, back to the wild by FIELDS_OUT. */
const FIELDS_IN = 520, FIELDS_OUT = 900;
/** Sea-level temperature of a kept place's haven: above the snow line at the low ground round it. */
const HAVEN_T = 2;
/** Keep zones (world gen 8): no range within KEEP_IN tiles of a kept place, fading back in by KEEP_OUT. */
export const KEEP_IN = 150, KEEP_OUT = 380;
const keepIdx = new Map<number, Map<string, V3[]>>();
const KEEP_CELL = 1000;
/** Places, camps and castles of the layout, hashed into 1,000-tile cells of 3D space. */
function keepIndex(seed: number) {
  let m = keepIdx.get(seed);
  if (!m) {
    m = new Map();
    const add = (q: V3) => {
      const k = `${Math.floor(q[0] * RADIUS / KEEP_CELL)}:${Math.floor(q[1] * RADIUS / KEEP_CELL)}:${Math.floor(q[2] * RADIUS / KEEP_CELL)}`;
      const a = m!.get(k); if (a) a.push(q); else m!.set(k, [q]);
    };
    for (const q of placesOf(seed)) add(q.p);
    for (const c of campsOf(seed)) add(c.p);
    if (keepIdx.size > 4) keepIdx.clear();
    keepIdx.set(seed, m);
  }
  return m;
}
/**
 * Distance (tiles, capped at `cap`) from p to the nearest kept point: a place, a camp or a land region's
 * lair. All of them were placed on world gen 7's ground (layoutTerrain), so this never recurses.
 */
export function keepDistance(seed: number, p: V3, cap: number): number {
  const m = keepIndex(seed), X = p[0] * RADIUS / KEEP_CELL, Y = p[1] * RADIUS / KEEP_CELL, Z = p[2] * RADIUS / KEEP_CELL;
  let best = cap;
  const r = Math.ceil(cap / KEEP_CELL);
  for (let a = Math.floor(X) - r; a <= Math.floor(X) + r; a++) for (let b = Math.floor(Y) - r; b <= Math.floor(Y) + r; b++) for (let c = Math.floor(Z) - r; c <= Math.floor(Z) + r; c++) {
    const list = m.get(`${a}:${b}:${c}`);
    if (list) for (const q of list) { const d = angle(p, q) * RADIUS; if (d < best) best = d; }
  }
  const pl = planet(seed);
  for (const id of candidates(pl, p).slice(0, 4)) {
    const g = pl.regions[id];
    if (g.sea || angle(p, g.p) * RADIUS > cap + 450) continue;
    const d = angle(p, lairOf(seed, id)) * RADIUS;
    if (d < best) best = d;
  }
  return best;
}
/** Ranges fade out within this many tiles of a river's bank or a lake's shore (world gen 8). */
const VALLEY = 56;
/** Layout mode depth (layoutTerrain): while > 0 the fields are world gen 7's. */
let legacy = 0;
/** The climate inputs of a planet (climate.ts). */
const inputs = new Map<number, ClimateInput>();
export function climateInput(seed: number, spawn?: V3, sea?: number): ClimateInput {
  let ci = inputs.get(seed);
  if (!ci) {
    const pl = spawn && sea !== undefined ? { spawn, seaLevel: sea } : planet(seed);
    ci = { seed, sea: pl.seaLevel, axis: climateNorthFor(seed, pl.spawn), elev: (q: V3) => coarseElevation(seed, q) };
    if (inputs.size > 8) inputs.clear();
    inputs.set(seed, ci);
  }
  return ci;
}

function classify(seed: number, sea: number, f: ArrayLike<number>, ds: number, face: number, i: number, j: number, slope = 0, trail = false): Tile {
  let e = f[0];
  if (ds < 40) e += (40 - ds) / 40 * 0.08;
  if (e < sea) return e > sea - SHALLOW ? Tile.Shallows : Tile.Sea;
  const h = e - sea;
  if (h < BEACH) return Tile.Sand;
  // A mountain trail (pass 4) is walkable ground, even through the core of a range.
  if (trail) return Tile.Road;
  if (ds >= SAFE_RADIUS && h > 0.025 && f[1] > 0.9 && f[2] > 0.5) return f[1] > 0.935 ? Tile.Mountain : Tile.Cliff;
  if (ds >= SAFE_RADIUS && slope > SLOPE_MAX) return Tile.Cliff;
  if (Math.abs(f[3] - 0.5) < 0.0045) return Tile.Road;
  if (f[4] > 0.575) return Tile.Forest;
  // World gen 8: no flowers in the dry deserts or on frozen ground.
  // (Right round home, world gen 7's flowers: oldChunk.)
  if (f[4] < 0.43 && (legacy || (f[4] > 0.22 && f[5] > 3) || oldChunk(seed, face, Math.floor(i / CHUNK), Math.floor(j / CHUNK))) && (ihash(seed ^ 0xf10, i, j) & 15) === 0) return Tile.Flowers;
  return Tile.Ground;
}

const one = new Float32Array(4 * NF);
/** Terrain of tile (face, i, j). Identical to what generateChunk produces for that tile. */
export function tileAt(seed: number, face: number, i: number, j: number): Tile {
  const t = rawTileAt(seed, face, i, j);
  const list = structsOfChunk(seed, face, Math.floor(i / CHUNK), Math.floor(j / CHUNK));
  return list.length ? stampOne(list, face, i, j, t) : t;
}
/** Terrain of tile (face, i, j) before any town or castle is stamped on it (structures.ts lays them out on this). */
export function rawTileAt(seed: number, face: number, i: number, j: number): Tile {
  const pl = planet(seed);
  const f = tileFields(seed, face, i, j);
  const p = tileCenter(face, i, j), ds = angle(p, pl.spawn) * RADIUS, sl = slopeOf(f, fdu, fdv, pl.seaLevel);
  const base = classify(seed, pl.seaLevel, f, ds, face, i, j, sl, !Number.isNaN(trailAtFields(seed, pl.seaLevel, f, face, i, j, sl)));
  if (base === Tile.Sea || base === Tile.Shallows) return inMoat(seed, p) ? Tile.Lava : base; // skip the hydrology (and its face flood) at sea
  const cx = Math.floor(i / CHUNK), cy = Math.floor(j / CHUNK);
  const moist = f[4];
  const t = landform(seed, base, f, ds, face, i, j, waterOf(seed, face, cx, cy), chunkZ(face, cx, cy), keepClear(seed, face, i, j));
  return moltenSea(seed, p, LAVA_FORM[t] && lavaCore(seed, face, i, j) ? volcanic(seed, t, moist, face, i, j) : t);
}

/**
 * The Molten Sea round the Starforge's isle (ember-isle.ts): every tile of its ring is lava, land and
 * water alike (rock walls stay rock: they block too). Applied last, in tileAt and generateChunk.
 */
export function moltenSea(seed: number, p: V3, t: Tile): Tile {
  return t !== Tile.Mountain && t !== Tile.Cliff && t !== Tile.Lava && inMoat(seed, p) ? Tile.Lava : t;
}

/** Terrain before water and altitude biomes (used to place castles, wonders and lairs; design §2.5.2). */
export function baseTerrain(seed: number, p: V3): Tile {
  const t = tileOf(p), pl = planet(seed);
  return tileClass(seed, pl.seaLevel, t.face, t.i, t.j, angle(tileCenter(t.face, t.i, t.j), pl.spawn) * RADIUS);
}

/**
 * World gen 8: baseTerrain on world gen 7's fields (its range field, moisture and trails): the ground
 * the world's layout was made on and still is (home, the place catalog, castle camps, springs,
 * guardian lairs), so no save finds a town, camp or quest target moved or renumbered. The gen 8
 * terrain keeps them walkable and reachable (keepPoints: the ranges keep their gen 7 shape round
 * them, and water stays clear).
 */
export function layoutTerrain(seed: number, p: V3): Tile {
  legacy++;
  try { return baseTerrain(seed, p); } finally { legacy--; }
}

/** Altitude (tiles) of tile (face, i, j). */
export function altitudeAt(seed: number, face: number, i: number, j: number) {
  const f = tileFields(seed, face, i, j), sea = planet(seed).seaLevel;
  const h = altitudeOf(f[0], f[1], f[2], sea, summitKeep(seed, sea, f, tileCenter(face, i, j)));
  if (!inRange(f, sea)) return h;
  const sl = slopeOf(f, fdu, fdv, sea), th = trailAtFields(seed, sea, f, face, i, j, sl);
  return th === th ? trailGround(h, th, sl) : h;
}
/**
 * Tile class (before water and altitude biomes, as baseTerrain) and altitude (tiles, as altitudeAt)
 * of tile (face, i, j), in one pass over its fields: the long-range planner's tile-level check of a
 * crossing (route.ts) samples thousands of tiles this way, far cheaper than whole chunks.
 */
export function walkSample(seed: number, face: number, i: number, j: number, out: { tile: number; alt: number }) {
  const pl = planet(seed), sea = pl.seaLevel;
  const f = tileFields(seed, face, i, j), sl = slopeOf(f, fdu, fdv, sea), p = tileCenter(face, i, j);
  const h = altitudeOf(f[0], f[1], f[2], sea, summitKeep(seed, sea, f, p));
  const th = inRange(f, sea) ? trailHeight(seed, sea, face, i, j, h, sl) : NaN;
  out.tile = classify(seed, sea, f, angle(p, pl.spawn) * RADIUS, face, i, j, sl, th === th);
  out.alt = th === th ? trailGround(h, th, sl) : h;
  return out;
}
/** Trail height for a tile with fields f at p (slope sl), NaN off the trail or outside the ranges. */
function trailAtFields(seed: number, sea: number, f: ArrayLike<number>, face: number, i: number, j: number, sl: number) {
  if (!inRange(f, sea)) return NaN;
  return trailHeight(seed, sea, face, i, j, altitudeOf(f[0], f[1], f[2], sea, summitKeep(seed, sea, f, tileCenter(face, i, j))), sl);
}

/**
 * Lattice points recently sampled by tileFields (lava fields, 2026-12-12): a pool's check classifies a
 * few hundred tiles around it, four lattice points each, nearly all shared. Pure cache, same values.
 */
const latCacheN = new Map<number, Float32Array>(), latCacheL = new Map<number, Float32Array>();
let latSeed = NaN;
function latticeCached(seed: number, face: number, li: number, lj: number, out: Float32Array, o: number) {
  if (seed !== latSeed) { latCacheN.clear(); latCacheL.clear(); latSeed = seed; }
  const latCache = legacy ? latCacheL : latCacheN;
  const key = (face * 262144 + li) * 262144 + lj;
  let v = latCache.get(key);
  if (!v) {
    v = new Float32Array(NF);
    latticePoint(seed, face, li, lj, v, 0);
    if (latCache.size >= 16384) latCache.clear();
    latCache.set(key, v);
  }
  for (let k = 0; k < NF; k++) out[o + k] = v[k];
}
function tileFields(seed: number, face: number, i: number, j: number) {
  const li = Math.floor(i / LATTICE), lj = Math.floor(j / LATTICE);
  latticeCached(seed, face, li, lj, one, 0);
  latticeCached(seed, face, li + 1, lj, one, NF);
  latticeCached(seed, face, li, lj + 1, one, 2 * NF);
  latticeCached(seed, face, li + 1, lj + 1, one, 3 * NF);
  const u = ((i + 0.5) - li * LATTICE) / LATTICE, v = ((j + 0.5) - lj * LATTICE) / LATTICE;
  const f = new Float32Array(NF);
  for (let k = 0; k < NF; k++) {
    const a = one[k] + (one[NF + k] - one[k]) * u;
    const b = one[2 * NF + k] + (one[3 * NF + k] - one[2 * NF + k]) * u;
    f[k] = a + (b - a) * v;
    fdu[k] = ((one[NF + k] - one[k]) * (1 - v) + (one[3 * NF + k] - one[2 * NF + k]) * v) / LATTICE;
    fdv[k] = (b - a) / LATTICE;
  }
  return f;
}
/** Per-tile derivatives (along i and j) of the fields from the last tileFields call. */
const fdu = new Float32Array(NF), fdv = new Float32Array(NF);
/** Fields of a tile and their slope class input: tileFields then slopeOf. */
function tileClass(seed: number, sea: number, face: number, i: number, j: number, ds: number) {
  const f = tileFields(seed, face, i, j), sl = slopeOf(f, fdu, fdv, sea);
  const th = inRange(f, sea) ? trailAtFields(seed, sea, f, face, i, j, sl) : NaN;
  return classify(seed, sea, f, ds, face, i, j, sl, th === th);
}

/** Terrain under unit vector p. */
export function terrain(seed: number, p: V3): Tile {
  const t = tileOf(p);
  return tileAt(seed, t.face, t.i, t.j);
}
const tileTerrain = terrain;

/** Hero level at a power / danger value (piecewise linear; tools/progress.ts, FF pacing): [danger, level] points. */
const LEVEL_PTS = [[0, 1], [1, 3], [2.4, 8], [4, 18], [5.5, 27], [7.16, 37], [8.61, 55], [9.5, 65], [12, 70]];

/**
 * Monster level by distance (Todd, 2026-12-12: "cut up the globe in hemispheres and divide up the
 * levels from 1 to 60 in the latitude bars ... a function of the distance from the starting point.
 * The threat level and the level of the monsters can be the same number"). ONE formula for the whole
 * planet: the great-circle angle theta from home maps to level 1 at home and LEVEL_MAX at the
 * antipode, in rings of equal width. Everything that needs a level (encounters, regions, camps,
 * the map's threat labels, dungeon entrances) reads it through danger() / displayLevel(); there is
 * no second threat formula.
 */
export const LEVEL_MAX = 60;
/** The (continuous) ring level at angle theta from home: 1 at home, LEVEL_MAX at the antipode. */
export const ringLevelAt = (theta: number) => 1 + (LEVEL_MAX - 1) * Math.max(0, Math.min(1, theta / Math.PI));
/** The whole-number ring (monster level) at angle theta: clamp(1 + round(59 theta / pi), 1, 60). */
export const ringLevel = (theta: number) => Math.max(1, Math.min(LEVEL_MAX, 1 + Math.round((LEVEL_MAX - 1) * theta / Math.PI)));
/** Danger by distance alone: s = great-circle angle from home / pi (0 at home, 1 at the antipode). */
export const dangerAt = (s: number) => dangerForLevel(ringLevelAt(s * Math.PI));
/** Danger at the antipode (the Lv 60 ring). */
export const DANGER_MAX = dangerAt(1);

/**
 * Danger field D(p): a pure function of the distance from home (the ring level, as a danger value:
 * the danger whose hero level, levelAt, is the ring's). No noise and no Dread bonus: the number the
 * map shows IS the level of the monsters there (displayLevel(danger(p)) === ringLevel(angle)).
 */
export function danger(_seed: number, p: V3, spawn: V3) {
  return dangerAt(angle(p, spawn) / Math.PI);
}

/** 0..1 strength of a Dread zone / Maelstrom at p (a few hours of walking across). */
export function dread(seed: number, p: V3) {
  const x = p[0] * RADIUS, y = p[1] * RADIUS, z = p[2] * RADIUS;
  const r = ridge3(seed ^ 0xdead5, x / 19000, y / 19000, z / 19000);
  return Math.min(1, Math.max(0, (r - 0.945) / 0.03));
}

/**
 * The hero level a party typically has at a power / danger value (tools/progress.ts, FF pacing),
 * fine-grained: ~1-5 at home, ~65 at the antipode. The party's own level for threat labels.
 */
export const levelOf = (d: number) => Math.round(levelAt(d));
/** levelOf unrounded (economy.xpGap compares it with the party's average hero level). */
export function levelAt(d: number) {
  const pts = LEVEL_PTS;
  const x = Math.max(0, d);
  for (let k = 1; k < pts.length; k++) {
    const [x0, y0] = pts[k - 1], [x1, y1] = pts[k];
    if (x <= x1) return y0 + (y1 - y0) * (x - x0) / (x1 - x0);
  }
  return 70;
}
/** Inverse of levelAt: the danger / power value whose hero level is lv. */
export function dangerForLevel(lv: number) {
  const pts = LEVEL_PTS;
  for (let k = 1; k < pts.length; k++) {
    const [x0, y0] = pts[k - 1], [x1, y1] = pts[k];
    if (lv <= y1) return x0 + (x1 - x0) * Math.max(0, lv - y0) / (y1 - y0);
  }
  return 12;
}

/**
 * Monster level shown to the player for a danger value: the whole ring level, 1 at home to LEVEL_MAX
 * at the antipode (no bands: the map's threat number and the monsters' level are the same number).
 */
export const displayLevel = (d: number) => Math.max(1, Math.min(LEVEL_MAX, levelOf(d)));
/**
 * The shown monster level of a milestone (the save's `renown`: the toughest fight won, rounded;
 * economy.recordKill). Players never see the word (Todd, 2026-12-10: "I don't think I care about
 * it"): caps and unlocks say "beat a Lv N foe" with N on the same scale as monster levels.
 */
export const milestoneFoeLevel = (renown: number) => displayLevel(Math.max(0, renown - 0.5));

// ---- climate biomes (design §11.2) ----------------------------------------------------------
/** Palette ids by terrain biome (palettes.ts / content.ts REGIONS order). */
export const BIOME = { Plains: 0, Forest: 1, Desert: 2, Swamp: 3, Tundra: 4, Lava: 5, Coast: 6, Hills: 7, Mountains: 8, Veil: 9 } as const;
/** Walking speed by biome palette (deserts, swamps, snow and highlands are slow going). */
export const PALETTE_SPEED = [1, 0.92, 0.85, 0.8, 0.85, 0.88, 1, 0.92, 0.85, 0.9];
/** Planet axis for latitude (climate): fixed per seed. */
const axes = new Map<number, V3>();
/**
 * The seeded climate axis (the "poles" of the climate), tilted so home sits at a temperate latitude
 * (|dot| = 0.55): the start is never polar ice or desert.
 */
export function climateAxis(seed: number, spawn?: V3): V3 {
  if (!spawn) return randomUnit(ihash(seed ^ 0xc11a, 1, 1), ihash(seed ^ 0xc11a, 2, 2));
  let a = axes.get(seed);
  if (!a) {
    const r = randomUnit(ihash(seed ^ 0xc11a, 1, 1), ihash(seed ^ 0xc11a, 2, 2)), d = dot(r, spawn);
    let q: V3 = [r[0] - spawn[0] * d, r[1] - spawn[1] * d, r[2] - spawn[2] * d];
    if (Math.hypot(...q) < 1e-6) q = cross(spawn, [0, 0, 1]);
    q = norm(q);
    const c = 0.55, sn = Math.sqrt(1 - c * c);
    a = norm([spawn[0] * c + q[0] * sn, spawn[1] * c + q[1] * sn, spawn[2] * c + q[2] * sn]);
    if (axes.size > 8) axes.clear();
    axes.set(seed, a);
  }
  return a;
}

/** World gen 8: the planet's north (climate.ts), tilted so home lies at a mild northern latitude (~43 deg). */
export const climateNorth = (seed: number) => climateNorthFor(seed, planet(seed).spawn);
const norths = new Map<number, V3>();
function climateNorthFor(seed: number, spawn: V3): V3 {
  let a = norths.get(seed);
  if (!a) {
    const r = randomUnit(ihash(seed ^ 0xc11a, 1, 1), ihash(seed ^ 0xc11a, 2, 2)), d = dot(r, spawn);
    let q: V3 = [r[0] - spawn[0] * d, r[1] - spawn[1] * d, r[2] - spawn[2] * d];
    if (Math.hypot(...q) < 1e-6) q = cross(spawn, [0, 0, 1]);
    q = norm(q);
    const c = HOME_SIN_LAT, sn = Math.sqrt(1 - c * c);
    a = norm([spawn[0] * c + q[0] * sn, spawn[1] * c + q[1] * sn, spawn[2] * c + q[2] * sn]);
    if (norths.size > 8) norths.clear();
    norths.set(seed, a);
  }
  return a;
}
/** sin(latitude) of home about climateNorth. */
export const HOME_SIN_LAT = 0.68;

/**
 * World gen 8 biome palette at p (climate.ts): temperature from latitude and altitude, moisture from
 * the winds off the ocean and the rain shadows, mapped onto the game's palettes:
 *   polar ice, tundra (and cold ranges)  -> Tundra (Rimecrest)
 *   taiga, temperate forest, jungle      -> Forest (Briarwood)
 *   grassland                            -> Plains (Sunpetal)
 *   steppe, savanna, warm bare ranges    -> Hills (Skyspire Steppe)
 *   desert                               -> Desert (Amber Dunes)
 *   swamp                                -> Swamp (Moonfen)
 *   warm low coasts                      -> Coast (Glasscoral Shoals)
 * The lava fields stay where world gen 7 had them (its volcanoes were placed there), home is plains
 * and the lands round it lean mild, and the far side of the world is the Veil.
 */
export function biomeAt(seed: number, p: V3, spawn: V3, sea: number, elev?: number): number {
  const theta = angle(p, spawn), d = theta * RADIUS;
  if (d < 8000) return BIOME.Plains;
  if (theta / Math.PI > 0.94) return BIOME.Veil;
  const e = elev ?? elevation(seed, p);
  if (layoutBiome(seed, p, spawn, sea, e) === BIOME.Lava) return BIOME.Lava;
  const cl = climate(climateInput(seed, spawn, sea)), lift = e - sea;
  let t = tempGrid(cl, p), m = moistAt(cl, p);
  // Home's pull: mild and green near the start, blending out by ~30,000 tiles.
  const w = 1 - band01((d - 8000) / 22000);
  t += (13 - t) * w * 0.8; m += (0.5 - m) * w * 0.8;
  if (lift < 0) return t < -4 ? BIOME.Tundra : BIOME.Coast;
  const b = beltAt(seed, p);
  // The high ranges of a belt: cold ones snowbound, warm ones bare rock and scrub.
  const tAlt = t - LAPSE * Math.min(lift, 0.3) * 50;
  if (b > 0.55 && lift > 0.02) return tAlt - LAPSE * 30 < SNOW_T ? BIOME.Tundra : t > 16 ? BIOME.Hills : BIOME.Mountains;
  const c = climBiome(tAlt, m, lift);
  if (lift < 0.012 && t > 12 && c !== CLIM.Desert && c !== CLIM.Swamp) return BIOME.Coast;
  switch (c) {
    case CLIM.Ice: case CLIM.Tundra: return BIOME.Tundra;
    case CLIM.Taiga: case CLIM.Forest: case CLIM.Jungle: return BIOME.Forest;
    case CLIM.Grass: return BIOME.Plains;
    case CLIM.Steppe: case CLIM.Savanna: return BIOME.Hills;
    case CLIM.Desert: return BIOME.Desert;
    case CLIM.Swamp: return BIOME.Swamp;
  }
  return BIOME.Plains;
}

/**
 * World gen 7's biome at p (the layout: places.ts volcanoes, springs.ts oases were placed by it, and
 * world gen 8 keeps the lava fields where they were). Climate biome at p: latitude and altitude set the temperature, broad noise the moisture, a rare
 * ridged field the volcanic belts. Home is plains, and the lands around it lean mild and gentle
 * (blending out over ~40,000 tiles, with a noisy edge); the far side of the world is the Veil.
 */
export function layoutBiome(seed: number, p: V3, spawn: V3, sea: number, elev?: number): number {
  const theta = angle(p, spawn), d = theta * RADIUS;
  if (d < 8000) return BIOME.Plains;
  if (theta / Math.PI > 0.94) return BIOME.Veil;
  const x = p[0] * RADIUS, y = p[1] * RADIUS, z = p[2] * RADIUS, S = 40000;
  const e = elev ?? elevation(seed, p);
  // Home's pull: 1 near the start, 0 beyond ~48,000 tiles, the edge broken up by noise.
  const edge = fbm3(seed ^ 0x40e5, x / 9000, y / 9000, z / 9000, 2);
  const tt = Math.max(0, Math.min(1, (d - 8000) / (32000 + 16000 * edge)));
  const w = 1 - tt * tt * (3 - 2 * tt);
  const lift = (e - sea) * (e > sea ? 1 - 0.6 * w : 1);
  const lat = Math.abs(dot(p, climateAxis(seed, spawn)));
  let heat = 1.05 - 1.15 * Math.pow(lat, 1.6) + (fbm3(seed ^ 0x4ea7, x / S, y / S, z / S, 2) - 0.5) * 0.5 - Math.max(0, lift) * 2.2;
  let moist = fbm3(seed ^ 0x3015, x / (S * 0.8), y / (S * 0.8), z / (S * 0.8), 3);
  heat += (0.55 - heat) * w; moist += (0.42 - moist) * w * 0.8;
  if (lift < 0) return heat < 0.08 ? BIOME.Tundra : BIOME.Coast;
  // Volcanic fields: ridged noise inside a few broad volcanic zones (patches, not thin lines).
  if (w < 0.05 && heat > 0.35) {
    const zone = fbm3(seed ^ 0x701d, x / 150000, y / 150000, z / 150000, 2);
    if (zone > 0.64 && ridge3(seed ^ 0x701c, x / 30000, y / 30000, z / 30000) > 0.82 - (zone - 0.64) * 0.8) return BIOME.Lava;
  }
  if (heat < 0.1) return BIOME.Tundra;
  if (lift > 0.16) return BIOME.Mountains;
  if (lift > 0.1) return BIOME.Hills;
  if (lift < 0.012) return BIOME.Coast;
  if (heat > 0.72 && moist < 0.45) return BIOME.Desert;
  if (moist > 0.6 && lift < 0.05) return BIOME.Swamp;
  if (moist > 0.5) return BIOME.Forest;
  return BIOME.Plains;
}

// ---- planet: spawn + regions ------------------------------------------------------------
export interface Region {
  id: number; p: V3; level: number; sea: boolean; palette: number; name: string; guardian: string;
}
export interface Planet { seed: number; seaLevel: number; spawn: V3; regions: Region[]; buckets: Map<number, number[]>; lairs: Map<number, V3>; castles: Map<number, Castle | null>; wonders: Map<number, Wonder | null> }

/** Named regions (rev 7: ~40,000 tiles across, about half a day of walking). */
export const REGION_COUNT = 1600;
const BUCKETS = 16;
const planets = new Map<number, Planet>();

export function randomUnit(h1: number, h2: number): V3 {
  const z = u01(h1) * 2 - 1;
  const phi = u01(h2) * Math.PI * 2;
  const r = Math.sqrt(1 - z * z);
  return [r * Math.cos(phi), r * Math.sin(phi), z];
}

function findSpawn(seed: number, sea: number): V3 {
  for (let k = 0; k < 4000; k++) {
    const p = randomUnit(ihash(seed, k, 11), ihash(seed, k, 12));
    const e = elevation(seed, p);
    if (e < sea + 0.05) continue;
    // Inland: sea must be at least ~60 tiles away in every compass direction.
    let inland = true;
    for (let a = 0; a < 8 && inland; a++) {
      const q = offset(p, Math.cos(a * Math.PI / 4) * 60, Math.sin(a * Math.PI / 4) * 60);
      if (elevation(seed, q) < sea) inland = false;
    }
    if (inland && open(seed, sea, p)) return p;
  }
  return [0, 0, 1];
}

/**
 * The start must not sit in a pocket walled in by mountains (the start area itself is kept clear,
 * so a spawn inside a massif would be an enclosed clearing). Cast 16 rays from the clearing's edge
 * out to 90 tiles, ignoring the clearing, and require at least 6 to be free of mountains and cliffs.
 */
function open(seed: number, sea: number, p: V3) {
  let clear = 0;
  for (let a = 0; a < 16; a++) {
    let ok = true;
    for (let r = SAFE_RADIUS - 2; r <= 90 && ok; r += 1) {
      const q = offset(p, Math.cos(a * Math.PI / 8) * r, Math.sin(a * Math.PI / 8) * r);
      const t = tileOf(q);
      if (BLOCKED[rawTile(seed, sea, t.face, t.i, t.j)]) ok = false;
    }
    if (ok) clear++;
  }
  return clear >= 6;
}

/** Tile type ignoring the start clearing (usable while the planet is being built). */
function rawTile(seed: number, sea: number, face: number, i: number, j: number) {
  legacy++;
  try { return tileClass(seed, sea, face, i, j, 1e9); } finally { legacy--; }
}

/** Point `dx`, `dy` tiles from p in a local (arbitrary but fixed) tangent frame. */
export function offset(p: V3, dx: number, dy: number): V3 {
  const ref: V3 = Math.abs(p[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const ex = norm([ref[1] * p[2] - ref[2] * p[1], ref[2] * p[0] - ref[0] * p[2], ref[0] * p[1] - ref[1] * p[0]]);
  const ey: V3 = [p[1] * ex[2] - p[2] * ex[1], p[2] * ex[0] - p[0] * ex[2], p[0] * ex[1] - p[1] * ex[0]];
  return norm([
    p[0] + (ex[0] * dx + ey[0] * dy) / RADIUS,
    p[1] + (ex[1] * dx + ey[1] * dy) / RADIUS,
    p[2] + (ex[2] * dx + ey[2] * dy) / RADIUS,
  ]);
}

const NOUNS = [
  ['Downs', 'Meadows', 'Vale', 'Fields'], ['Wood', 'Weald', 'Thicket', 'Forest'],
  ['Dunes', 'Barrens', 'Sands', 'Waste'], ['Fen', 'Marsh', 'Mire', 'Bog'],
  ['Crest', 'Snowfield', 'Tundra', 'Peaks'], ['Ruins', 'Ashlands', 'Cinders', 'Scorch'],
  ['Shoals', 'Reefs', 'Strand', 'Tidelands'], ['Steppe', 'Spires', 'Heights', 'Plateau'],
  ['Crater', 'Starfield', 'Glimmer', 'Shardlands'], ['Rim', 'Veil', 'Hollows', 'Gloaming'],
];
const SYL = ['kesh', 'vor', 'lun', 'mar', 'tir', 'osk', 'hal', 'zen', 'rua', 'bel', 'dra', 'quen', 'ith', 'sol', 'ny', 'ar'];
const SEA_WORDS = ['Sea', 'Deeps', 'Gulf', 'Expanse', 'Waters', 'Main', 'Sound', 'Abyss'];
const SEA_ADJ = ['Glass', 'Grey', 'Singing', 'Drowned', 'Pearl', 'Storm', 'Silver', 'Moonlit', 'Sunken', 'Whale', 'Amber', 'Starless'];
const SEA_BOSSES = ['Kraken Matriarch', 'Hollow Galleon', 'Abyssal Leviathan', 'Tidecrown Crab', 'Storm Serpent', 'Drift Jelly Queen'];

const word = (h: number) => {
  const a = SYL[h % 16], b = SYL[(h % 16 + 1 + (h >>> 4) % 15) % 16];
  return a[0].toUpperCase() + a.slice(1) + b;
};

/** The planet for `seed` has been built (its sea level is known). */
export const planetReady = (seed: number) => planets.has(seed);

export function planet(seed: number): Planet {
  const hit = planets.get(seed);
  if (hit) return hit;
  const els: number[] = [];
  for (let k = 0; k < 3000; k++) els.push(elevation(seed, randomUnit(ihash(seed ^ 0x5ea, k, 1), ihash(seed ^ 0x5ea, k, 2))));
  els.sort((a, b) => a - b);
  const seaLevel = els[Math.floor(els.length * OCEAN_SHARE)];
  const spawn = findSpawn(seed, seaLevel);
  const golden = Math.PI * (3 - Math.sqrt(5));
  const rot = u01(ihash(seed, 5, 5)) * Math.PI * 2;
  const regions: Region[] = [];
  for (let i = 0; i < REGION_COUNT; i++) {
    const y = 1 - 2 * (i + 0.5) / REGION_COUNT;
    const r = Math.sqrt(1 - y * y);
    const h = ihash(seed ^ 0xa11ce, i, 1);
    const phi = i * golden + rot + (u01(h) - 0.5) * 0.25;
    const yy = y + (u01(h >>> 3 ^ 0x5bd1) - 0.5) * 0.02;
    const p = norm([r * Math.cos(phi), yy, r * Math.sin(phi)]);
    regions.push({ id: i, p, level: 0, sea: false, palette: 0, name: '', guardian: '' });
  }
  // The region nearest spawn is the starting region; snap its seed to the spawn.
  let first = 0;
  for (const g of regions) if (dot(g.p, spawn) > dot(regions[first].p, spawn)) first = g.id;
  regions[first].p = spawn;
  for (const g of regions) {
    const h = ihash(seed ^ 0xbeef, g.id, 2);
    g.level = g.id === first ? 0 : danger(seed, g.p, spawn);
    g.sea = g.id !== first && elevation(seed, g.p) < seaLevel;
    // Rev 7: the biome follows the climate, not the danger (design §11.2); danger only sets the level.
    g.palette = g.id === first ? 0 : biomeAt(seed, g.p, spawn, seaLevel);
    if (g.sea) {
      const sw = SEA_WORDS[(h >>> 6) % SEA_WORDS.length];
      g.name = (h >>> 9) % 3 === 0 ? `${word(h >>> 12)} ${sw}` : `The ${SEA_ADJ[(h >>> 12) % SEA_ADJ.length]} ${sw}`;
      g.guardian = SEA_BOSSES[(h >>> 16) % SEA_BOSSES.length];
    } else {
      const noun = NOUNS[g.palette][(h >>> 6) % 4];
      const lead = (h >>> 9) % 3;
      g.name = g.id === first ? REGIONS[0].name
        : lead === 0 ? `${word(h >>> 12)} ${noun}`
        : lead === 1 ? `The ${ADJECTIVES[g.palette][(h >>> 12) % 4]} ${noun}`
        : `${ADJECTIVES[g.palette][(h >>> 12) % 4]}${['wick', 'more', 'reach', 'mark'][(h >>> 15) % 4]} ${noun}`;
      g.guardian = REGIONS[g.palette].bossName;
    }
  }
  const pl: Planet = { seed, seaLevel, spawn, regions, buckets: new Map(), lairs: new Map(), castles: new Map(), wonders: new Map() };
  planets.set(seed, pl);
  lastSeed = seed;
  return pl;
}

function candidates(pl: Planet, p: V3) {
  const t = tileOf(p);
  const bi = Math.floor(t.i / (N / BUCKETS)), bj = Math.floor(t.j / (N / BUCKETS));
  const key = (t.face * BUCKETS + bi) * BUCKETS + bj;
  let list = pl.buckets.get(key);
  if (!list) {
    const c = fromFace(t.face, (bi + 0.5) * N / BUCKETS, (bj + 0.5) * N / BUCKETS);
    list = pl.regions.map(r => r.id).sort((a, b) => dot(pl.regions[b].p, c) - dot(pl.regions[a].p, c)).slice(0, 10);
    pl.buckets.set(key, list);
  }
  return list;
}

/** Width in tiles of the blend band centred on each region border (design §2.8 rev 4): ~2.7 min of walking. */
export const BLEND_BAND = 360;

/**
 * Weights of every region near p: 1 for the nearest, 1 - smoothstep(gap / half band) for the others,
 * where gap is the distance (tiles) to the bisector with the nearest. Continuous everywhere, also
 * where three regions meet.
 */
function regionWeights(seed: number, p: V3) {
  const pl = planet(seed);
  const q = warpRegion(seed, p);
  const ids = candidates(pl, q);
  const ang = ids.map(id => Math.acos(Math.max(-1, Math.min(1, dot(pl.regions[id].p, q)))));
  let near = 0;
  for (let k = 1; k < ids.length; k++) if (ang[k] < ang[near]) near = k;
  const out: { id: number; w: number }[] = [];
  for (let k = 0; k < ids.length; k++) {
    const s = Math.min(1, (ang[k] - ang[near]) / 2 * RADIUS / (BLEND_BAND / 2));
    const w = 1 - s * s * (3 - 2 * s);
    if (w > 0) out.push({ id: ids[k], w });
  }
  out.sort((x, y) => y.w - x.w || (x.id === ids[near] ? -1 : y.id === ids[near] ? 1 : x.id - y.id));
  return out;
}

/** Nearest region `a`, the next strongest `b` and the mix `t` toward b (0.5 on the border, 0 beyond half a band). */
export function regionBlend(seed: number, p: V3) {
  const ws = regionWeights(seed, p);
  const a = ws[0].id, b = ws.length > 1 ? ws[1].id : a, wb = ws.length > 1 ? ws[1].w : 0;
  return { a, b, t: wb / (ws[0].w + wb) };
}

/** Biome palette weights at p (regions summed per palette), strongest first, normalised to sum 1. */
export function paletteBlend(seed: number, p: V3) {
  const pl = planet(seed);
  const m = new Map<number, number>();
  let sum = 0;
  for (const { id, w } of regionWeights(seed, p)) { const pal = pl.regions[id].palette; m.set(pal, (m.get(pal) ?? 0) + w); sum += w; }
  return [...m].map(([pal, w]) => ({ pal, w: w / sum })).sort((x, y) => y.w - x.w || x.pal - y.pal);
}

function warpRegion(seed: number, p: V3): V3 {
  const x = p[0] * RADIUS, y = p[1] * RADIUS, z = p[2] * RADIUS;
  // Borders wander at two scales: big lobes (rev 7 regions are ~40,000 tiles across) and the 1.1 wiggle.
  const k = 70 / RADIUS, K = 9000 / RADIUS, B = 12000;
  return norm([
    p[0] + (fbm3(seed ^ 0x111, x / 400, y / 400, z / 400, 2) - 0.5) * k + (fbm3(seed ^ 0x444, x / B, y / B, z / B, 2) - 0.5) * K,
    p[1] + (fbm3(seed ^ 0x222, x / 400, y / 400, z / 400, 2) - 0.5) * k + (fbm3(seed ^ 0x555, x / B, y / B, z / B, 2) - 0.5) * K,
    p[2] + (fbm3(seed ^ 0x333, x / 400, y / 400, z / 400, 2) - 0.5) * k + (fbm3(seed ^ 0x666, x / B, y / B, z / B, 2) - 0.5) * K,
  ]);
}

/** Region id at p (noise-warped Voronoi). */
export function regionAt(seed: number, p: V3) {
  return regionBlend(seed, p).a;
}

/** Guardian lair of a region: the walkable tile nearest its seed (water for sea regions). */
export function lairOf(seed: number, id: number): V3 {
  const pl = planet(seed);
  const hit = pl.lairs.get(id);
  if (hit) return hit;
  const g = pl.regions[id];
  // Never on or beside the world start (lookout.ts LAIR_SAFE): the starting region's seed IS the
  // spawn, so its lair used to be where every new party set off (the Thornhide Boar fight at once).
  const clear = (q: V3) => angle(q, pl.spawn) * RADIUS >= LAIR_SAFE;
  let found = g.p, loose: V3 | null = null;
  search: for (let r = 1; r < 400; r += 3) {
    for (let a = 0; a < 12; a++) {
      const q = offset(g.p, Math.cos(a * Math.PI / 6) * r, Math.sin(a * Math.PI / 6) * r);
      const t = layoutTerrain(seed, q);
      if (BLOCKED[t] || !clear(q)) continue;
      if (g.sea ? t === Tile.Sea : !WATER[t] && regionAt(seed, q) === id) { found = q; break search; }
      if (!loose && !g.sea && !WATER[t]) loose = q;
    }
  }
  // A region lying wholly inside the safe ring: its lair stands just outside it.
  if (!clear(found) && loose) found = loose;
  const t = tileOf(found);
  found = tileCenter(t.face, t.i, t.j);
  pl.lairs.set(id, found);
  return found;
}

// ---- castles (design §2.10) ----------------------------------------------------------------
export interface Castle {
  region: number; p: V3; name: string; ruler: string; title: 'King' | 'Queen';
  /** Ruined castles are dungeons (3 floors, the fallen ruler as boss); haunted ones too, with ghosts. */
  ruined: boolean; haunted: boolean;
}
export const CASTLE_A = ['Amber', 'Thorn', 'Silver', 'Raven', 'Lion', 'Frost', 'Ember', 'Gull', 'Star', 'Iron', 'Rose', 'Moon', 'Oak', 'Storm', 'Briar', 'Gold'];
export const CASTLE_B = ['hold', 'keep', 'spire', 'crown', 'wall', 'gard', 'helm', 'tower'];
export const KINGS = ['Aldric', 'Bramwell', 'Corin', 'Davor', 'Edmund', 'Fenwick', 'Garrow', 'Hollis', 'Ivor', 'Jory', 'Kestrel', 'Leopold'];
export const QUEENS = ['Aveline', 'Brisa', 'Celestine', 'Dalia', 'Elowen', 'Fiora', 'Gwenna', 'Hester', 'Isolde', 'Juniper', 'Katrin', 'Liora'];

/** The castle (or ruined castle) of a region, from the place catalog (places.ts), or null. */
export function castleOf(seed: number, id: number): Castle | null {
  const pl = planet(seed);
  if (pl.castles.has(id)) return pl.castles.get(id)!;
  const out = castleIn(seed, id);
  pl.castles.set(id, out);
  return out;
}

// ---- wonders and the skyline (design §3.2) --------------------------------------------------
export type WonderKind = 'tree' | 'obelisk' | 'peak' | 'volcano' | 'tower' | 'crystal';
/** Wonder kind per biome palette (Sunpetal … Veilward). */
export const WONDER_BY_PAL: WonderKind[] = ['tree', 'tree', 'obelisk', 'tree', 'peak', 'volcano', 'obelisk', 'tower', 'crystal', 'tower'];
/** Skyline height in tiles (exaggerated for silhouette). */
export const WONDER_HEIGHT: Record<WonderKind | 'castle', number> = { tree: 48, obelisk: 44, peak: 72, volcano: 64, tower: 60, crystal: 42, castle: 30 };
export interface Wonder { region: number; p: V3; kind: WonderKind; name: string }
export const WONDER_NAMES: Record<WonderKind, string[]> = {
  tree: ['The Elder Tree', 'The Great Oak', 'The Hollow Willow', 'The Thousand-Year Ash', 'The Lantern Tree', 'The Sky Elm'],
  obelisk: ['The Sun Obelisk', 'The Coral Spire', 'The Needle of Dawn', 'The Tide Pillar', 'The Glass Needle', 'The Sand Clock'],
  peak: ['The Ice Fang', 'The White Throne', 'Frostspire Peak', 'The Rime Horn', 'Mount Hush', 'The Glacier Crown'],
  volcano: ['Mount Cinder', 'The Ash Crown', 'The Burning Hill', 'Mount Ember', 'The Red Maw', 'The Smoking Cone'],
  tower: ['The Wind Tower', 'The Sky Spire', 'The Veiled Tower', 'The Tower of Hours', 'The Last Lighthouse', 'The Grey Spire'],
  crystal: ['The Star Crystal', 'The Fallen Prism', 'The Shard Monolith', 'The Singing Crystal', 'The Moonstone', 'The Glimmer Spire'],
};

/** Rev 7: wonders are no longer one per region; the catalog's towers and volcanoes stand on the skyline instead. */
export function wonderOf(_seed: number, _id: number): Wonder | null { return null; }

export interface Landmark { id: string; kind: WonderKind | 'castle'; p: V3; name: string; region: number; height: number }
/** Skyline landmarks of a region (catalog places, places.ts): castles, towers, volcanoes and walled cities. */
export function landmarksOf(seed: number, id: number): Landmark[] {
  const out: Landmark[] = [];
  for (const q of placesInRegion(seed, id)) {
    const kind: WonderKind | 'castle' | null = q.kind === 'castle' || q.kind === 'ruins' ? 'castle' : q.kind === 'tower' ? 'tower' : q.kind === 'volcano' ? 'volcano' : q.tier === 'city' ? 'castle' : null;
    if (kind) out.push({ id: q.id, kind, p: q.p, name: q.name, region: id, height: WONDER_HEIGHT[kind] });
  }
  return out;
}

/** Every landmark on the planet (rev 7: castles, ruins, towers, volcanoes and walled cities of the catalog). */
const allLm = new Map<number, Landmark[]>();
export function allLandmarks(seed: number): Landmark[] {
  let out = allLm.get(seed);
  if (!out) {
    out = [];
    for (let id = 0; id < REGION_COUNT; id++) out.push(...landmarksOf(seed, id));
    allLm.clear(); allLm.set(seed, out);
  }
  return out;
}

/** Skyline heightfield cell size in tiles (design §3.2). */
export const SKY_CELL = 16;
export interface SkyCell {
  h: number; water: boolean; mountain: boolean; forest: boolean; snow: boolean; palA: number; palB: number; mix: number;
  /** Grove cover 0..1 (flora.ts zones x biome richness), set by the Heightfield: the far canopy (horizon.ts). */
  grove?: number;
}
const skyOne = new Float32Array(NF);
/** Low-res heightfield cell (face, ci, cj): sampled at its lattice corner from the same fields as the tiles. */
export function skyCell(seed: number, face: number, ci: number, cj: number): SkyCell {
  const pl = planet(seed);
  latticePoint(seed, face, ci * SKY_CELL / LATTICE, cj * SKY_CELL / LATTICE, skyOne, 0);
  const e = skyOne[0], ridge = skyOne[1], pass = skyOne[2], moist = skyOne[4];
  const p = fromFace(face, ci * SKY_CELL, cj * SKY_CELL);
  const pb = paletteBlend(seed, p);
  const palA = pb[0].pal, palB = pb.length > 1 ? pb[1].pal : palA;
  const mix = pb.length > 1 ? pb[1].w / (pb[0].w + pb[1].w) : 0;
  if (e < pl.seaLevel) return { h: 0, water: true, mountain: false, forest: false, snow: false, palA, palB, mix };
  const lift = e - pl.seaLevel;
  const mountain = lift > 0.025 && ridge > 0.9 && pass > 0.5;
  // The same altitude as the tiles (design §2.5.2), plus the forest canopy.
  let h = altitudeOf(e, ridge, pass, pl.seaLevel, summitKeep(seed, pl.seaLevel, skyOne, p));
  const snow = snowy(skyOne[5], h);
  const forest = !mountain && !snow && moist > 0.575;
  if (forest) h += 4;
  return { h, water: false, mountain, forest, snow, palA, palB, mix };
}

// ---- water: flow and drainage (design §2.5.2; world gen 8) -----------------------------------
// Two tiers. The planet's rivers and lakes come from its drainage (climate.ts): a priority flood of the
// whole sphere, so every river runs downhill from the belts and highlands to the sea and every lake
// spills into an outlet river. The land's own streams and ponds (this section) are flooded in blocks of
// 128x128 hydro cells of 64 tiles, as before, but now drain to the sea, the planet's rivers and lakes
// ("sinks") or the block edge, and only those that reach a sink are kept (no stream ends nowhere). A
// stream into a river ends ON the river's line, and everything is drawn through the same warp of the
// sample point, so the joins stay joined.
/** Hydro cell = 64 tiles (2x2 chunks), flooded in blocks of HBLOCK x HBLOCK cells (8,192 tiles, a few cached). */
export const HC = 64;
const CELLS = N / HC;
const HBLOCK = 128;
export const RIVER_ACC = 32, LAKE_ACC = 20;
/** Streams stay narrow (River tiles crossed at fords and bridges); the planet's rivers grow wide. */
const STREAM_W = 2.4;
interface HydroBlock {
  x0: number; y0: number; w: number; h: number; alt: Float32Array; level: Float32Array; down: Int32Array; acc: Float32Array;
  /** 1 where the cell's water reaches the sea or a planet river or lake (not just the block edge). */
  term: Uint8Array;
  /** Join point (face tile coords) of a sink cell on the planet river's line, NaN elsewhere. */
  jx: Float32Array; jy: Float32Array;
}
const hydroCache = new Map<string, HydroBlock>();
const hydroOne = new Float32Array(NF);

/** The planet's drainage (climate.ts), built once per seed. */
export const drainOf = (seed: number) => drainage(climateInput(seed));

/** A planet river sub-segment or lake in face tile coordinates (one face's frame). */
export interface PlanetWater {
  rivers: { ax: number; ay: number; bx: number; by: number; w: number; len: number; acc: number }[];
  lakes: { x: number; y: number; r: number }[];
}
/**
 * The planet rivers and lakes that can reach the box [x0, x1] x [y0, y1] (face tile coords of `face`),
 * from the drainage cells round its middle (reach: the box plus `pad` tiles).
 */
export function planetWater(seed: number, face: number, x0: number, y0: number, x1: number, y1: number, pad = 48): PlanetWater {
  const d = drainOf(seed), out: PlanetWater = { rivers: [], lakes: [] };
  const mid = fromFace(face, (x0 + x1) / 2, (y0 + y1) / 2);
  const span = Math.max(x1 - x0, y1 - y0) / 2 + pad, cellT = N / HG;
  const rings = Math.ceil(span / cellT) + 2;
  const seen = new Set<number>();
  // Cells within `rings` steps of the middle's cell (breadth first over the drainage neighbours).
  let front = [drainCell(mid)];
  seen.add(front[0]);
  for (let r = 0; r < rings; r++) {
    const next: number[] = [];
    for (const c of front) for (const n of drainNear(c)) if (!seen.has(n)) { seen.add(n); next.push(n); }
    front = next;
  }
  const fc = (x: number, y: number, z: number) => faceCoords([x, y, z], face);
  const bx0 = x0 - pad, bx1 = x1 + pad, by0 = y0 - pad, by1 = y1 + pad;
  for (const c of seen) {
    const px = d.pts[c * 3], py = d.pts[c * 3 + 1], pz = d.pts[c * 3 + 2];
    // Only cells on this face's side of the sphere project sensibly.
    const F = FACES[face];
    if (px * F.n[0] + py * F.n[1] + pz * F.n[2] < 0.35) continue;
    if (d.lake[c] && d.lakeR[c] > 0) {
      const q = fc(px, py, pz), r = d.lakeR[c];
      // A lake never drowns a kept place (its spill river still runs on): the same answer from every chunk.
      if (q.a + r > bx0 && q.a - r < bx1 && q.b + r > by0 && q.b - r < by1 && !lakeDrowns(seed, c, r)) out.lakes.push({ x: q.a, y: q.b, r });
    }
    const L = d.line[c];
    if (!L) continue;
    let prev = fc(L[0], L[1], L[2]);
    for (let s = 1; s < linePoints(L); s++) {
      const q = fc(L[s * 3], L[s * 3 + 1], L[s * 3 + 2]);
      const w = d.width[c];
      if (Math.max(prev.a, q.a) + w > bx0 && Math.min(prev.a, q.a) - w < bx1 && Math.max(prev.b, q.b) + w > by0 && Math.min(prev.b, q.b) - w < by1) {
        out.rivers.push({ ax: prev.a, ay: prev.b, bx: q.a, by: q.b, w, len: Math.hypot(q.a - prev.a, q.b - prev.b), acc: d.acc[c] });
      }
      prev = q;
    }
  }
  return out;
}

const drowns = new Map<string, boolean>();
/** Whether the planet lake of drainage cell c (radius r tiles) would cover a place, camp or lair. */
function lakeDrowns(seed: number, c: number, r: number) {
  const key = seed + ':' + c;
  let v = drowns.get(key);
  if (v === undefined) {
    const d = drainOf(seed);
    v = keepDistance(seed, [d.pts[c * 3], d.pts[c * 3 + 1], d.pts[c * 3 + 2]], r * 1.2 + 12) < r * 1.2 + 12;
    if (drowns.size > 4096) drowns.clear();
    drowns.set(key, v);
  }
  return v;
}

/**
 * Drainage block (bx, by) of a face. old: world gen 7's (its fields, its rain, no planet rivers or
 * lakes to join), for the streams of the old country round home (oldStreams).
 */
function hydroBlock(seed: number, face: number, bx: number, by: number, old = false): HydroBlock {
  const key = `${seed}:${face}:${bx}:${by}${old ? ':L' : ''}`;
  const hit = hydroCache.get(key);
  if (hit) { hydroCache.delete(key); hydroCache.set(key, hit); return hit; }
  const pl = planet(seed);
  const x0 = bx * HBLOCK, y0 = by * HBLOCK, x1 = Math.min(CELLS, x0 + HBLOCK), y1 = Math.min(CELLS, y0 + HBLOCK);
  const w = x1 - x0, h = y1 - y0, n = w * h;
  const alt = new Float32Array(n), rain = new Float32Array(n), down = new Int32Array(n), acc = new Float32Array(n);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    // Cell centre on the lattice (cell size 64 = 16 lattice steps).
    if (old) legacy++;
    try { latticePoint(seed, face, (x0 + x) * (HC / LATTICE) + HC / LATTICE / 2, (y0 + y) * (HC / LATTICE) + HC / LATTICE / 2, hydroOne, 0); }
    finally { if (old) legacy--; }
    const k = y * w + x;
    // Drainage surface: the terrain altitude plus a gentle uncapped tilt with elevation, so flat plateaus
    // still drain toward the coast instead of all becoming basins.
    alt[k] = hydroOne[0] < pl.seaLevel ? -1 : altitudeOf(hydroOne[0], hydroOne[1], hydroOne[2], pl.seaLevel) + (hydroOne[0] - pl.seaLevel) * 12;
    // World gen 8: the climate's rain (dry deserts send few streams), none off frozen ground.
    rain[k] = (old ? 0.5 + hydroOne[4] : 2 * hydroOne[4] ** 1.5 * band01((hydroOne[5] + 8) / 8)) * (HC / CHUNK) ** 2; // catchment in chunk-cell units
  }
  // Sinks: the cells a planet river's line crosses (joined at a point on the line) and a planet lake's middle.
  const sink = new Uint8Array(n), jx = new Float32Array(n).fill(NaN), jy = new Float32Array(n).fill(NaN);
  const pw: PlanetWater = old ? { rivers: [], lakes: [] } : planetWater(seed, face, x0 * HC, y0 * HC, x1 * HC, y1 * HC, 0);
  for (const rv of pw.rivers) {
    const steps = Math.max(1, Math.ceil(rv.len / 16));
    for (let s = 0; s <= steps; s++) {
      const px = rv.ax + (rv.bx - rv.ax) * s / steps, py = rv.ay + (rv.by - rv.ay) * s / steps;
      const ci = Math.floor(px / HC) - x0, cj = Math.floor(py / HC) - y0;
      if (ci < 0 || cj < 0 || ci >= w || cj >= h) continue;
      const k = cj * w + ci;
      if (sink[k]) continue;
      sink[k] = 1; jx[k] = px; jy[k] = py;
    }
  }
  for (const l of pw.lakes) {
    const r = l.r * 0.6;
    for (let cj = Math.max(0, Math.floor((l.y - r) / HC) - y0); cj <= Math.min(h - 1, Math.floor((l.y + r) / HC) - y0); cj++) {
      for (let ci = Math.max(0, Math.floor((l.x - r) / HC) - x0); ci <= Math.min(w - 1, Math.floor((l.x + r) / HC) - x0); ci++) {
        const mx = (x0 + ci) * HC + HC / 2, my = (y0 + cj) * HC + HC / 2;
        if ((mx - l.x) ** 2 + (my - l.y) ** 2 < r * r) { const k = cj * w + ci; sink[k] = 1; jx[k] = mx; jy[k] = my; }
      }
    }
  }
  // Priority flood (design §2.5.2): fill depressions from the outlets inward, so every land cell drains
  // to an outlet. down: -2 = sea, -3 = block edge, -4 = a planet river or lake; level = filled surface
  // (> alt in ponds). term: whether the water gets to the sea or a planet river or lake.
  const level = new Float32Array(n), closed = new Uint8Array(n), term = new Uint8Array(n);
  const heap: number[] = [];
  const less = (i: number, j: number) => level[heap[i]] < level[heap[j]] || (level[heap[i]] === level[heap[j]] && heap[i] < heap[j]);
  const push = (k: number) => {
    heap.push(k);
    for (let i = heap.length - 1; i > 0;) { const p = (i - 1) >> 1; if (!less(i, p)) break; [heap[i], heap[p]] = [heap[p], heap[i]]; i = p; }
  };
  const pop = () => {
    const top = heap[0], last = heap.pop()!;
    if (heap.length) {
      heap[0] = last;
      for (let i = 0; ;) {
        const l = 2 * i + 1, r = l + 1; let m = i;
        if (l < heap.length && less(l, m)) m = l;
        if (r < heap.length && less(r, m)) m = r;
        if (m === i) break;
        [heap[i], heap[m]] = [heap[m], heap[i]]; i = m;
      }
    }
    return top;
  };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const k = y * w + x;
    if (alt[k] < 0) { down[k] = -2; level[k] = -1; closed[k] = 1; term[k] = 1; push(k); }
    else if (sink[k]) { down[k] = -4; level[k] = alt[k]; closed[k] = 1; term[k] = 1; push(k); }
    else if (x === 0 || y === 0 || x === w - 1 || y === h - 1) { down[k] = -3; level[k] = alt[k]; closed[k] = 1; push(k); }
  }
  while (heap.length) {
    const c = pop(), cx = c % w, cy = (c - cx) / w;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const xx = cx + dx, yy = cy + dy;
      if ((!dx && !dy) || xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
      const kk = yy * w + xx;
      if (closed[kk]) continue;
      closed[kk] = 1;
      level[kk] = Math.max(alt[kk], level[c] + 1e-3);
      down[kk] = c;
      term[kk] = term[c];
      push(kk);
    }
  }
  // Drainage: high to low on the filled surface, each cell passes its catchment downstream.
  const order = Array.from({ length: n }, (_, k) => k).filter(k => alt[k] >= 0).sort((a, b) => level[b] - level[a] || a - b);
  for (const k of order) {
    acc[k] += rain[k];
    if (down[k] >= 0 && alt[down[k]] >= 0) acc[down[k]] += acc[k];
  }
  const blk = { x0, y0, w, h, alt, level, down, acc, term, jx, jy };
  hydroCache.set(key, blk);
  while (hydroCache.size > 8) hydroCache.delete(hydroCache.keys().next().value!);
  return blk;
}

/** Whether the hydrology block holding cell (face, ci, cj) is already computed (the Map draws rivers only from ready blocks, a few at a time). */
export const hydroReady = (seed: number, face: number, ci: number, cj: number) => hydroCache.has(seed + ':' + face + ':' + Math.floor(ci / HBLOCK) + ':' + Math.floor(cj / HBLOCK));

/** Lake depth threshold (tiles): filled surface this far above the ground floods. */
const LAKE_DEPTH = 0.75;
export interface HydroCell {
  /** Drainage altitude (terrain plus a gentle tilt) and the filled surface; level > alt in a lake. */
  alt: number; level: number; acc: number; sea: boolean;
  /** A filled depression: a lake that spills into its downstream cell. */
  basin: boolean;
  down: { ci: number; cj: number } | null;
  /** World gen 8: the water reaches the sea or a planet river or lake (else it is not drawn). */
  reaches: boolean;
  /** Where its stream joins a planet river or lake (face tile coords), for a cell that is such a sink. */
  join: { x: number; y: number } | null;
}
/** Hydrology of cell (face, ci, cj): altitude, catchment and the downstream cell (from its own block). */
export function hydroCell(seed: number, face: number, ci: number, cj: number, old = false): HydroCell {
  const b = hydroBlock(seed, face, Math.floor(ci / HBLOCK), Math.floor(cj / HBLOCK), old);
  const k = (cj - b.y0) * b.w + (ci - b.x0);
  const d = b.down[k];
  return {
    alt: b.alt[k], level: b.level[k], acc: b.acc[k], sea: d === -2, basin: d !== -2 && d !== -4 && b.level[k] - b.alt[k] > LAKE_DEPTH,
    down: d >= 0 ? { ci: b.x0 + d % b.w, cj: b.y0 + Math.floor(d / b.w) } : null,
    reaches: !!b.term[k], join: d === -4 ? { x: b.jx[k], y: b.jy[k] } : null,
  };
}

interface WaterFeatures {
  /** fords: planet rivers have a ford every `fordEvery` tiles of their length (0: streams, a ford mid-segment). */
  rivers: { ax: number; ay: number; bx: number; by: number; w: number; ford: boolean; len: number; fordEvery: number; old?: boolean }[];
  lakes: { x: number; y: number; r: number; old?: boolean }[];
  deltas: { x: number; y: number; r: number; old?: boolean }[];
  /** Any world gen 8 feature, any world gen 7 (old) one: which warps landform needs. */
  anyNew?: boolean; anyOld?: boolean;
}
/**
 * Hydro cell (face, ci, cj) is in the old country round home (oldCountry, home only): its streams
 * and ponds are world gen 7's, from world gen 7's own drainage, drawn as world gen 7 drew them
 * (old saves and every new game start there). Decided per cell, so a stream never breaks at a chunk edge.
 */
export function oldStreams(seed: number, face: number, ci: number, cj: number) {
  return homeOld(seed, fromFace(face, ci * HC + HC / 2, cj * HC + HC / 2)) >= 0.5;
}
/** A planet river has a ford this often (tiles along it) where it is narrow enough to be River tiles. */
const RIVER_FORD_EVERY = 240;
const waterCache = new Map<string, WaterFeatures>();
/** Rivers, lakes and deltas that can touch chunk (cx, cy): the planet's and the streams of the 3x3 hydro cells around it, in face tile coords. */
function waterOf(seed: number, face: number, cx: number, cy: number): WaterFeatures {
  const key = `${seed}:${face}:${cx}:${cy}`;
  const hit = waterCache.get(key);
  if (hit) return hit;
  const out: WaterFeatures = { rivers: [], lakes: [], deltas: [] };
  const pw = planetWater(seed, face, cx * CHUNK, cy * CHUNK, (cx + 1) * CHUNK, (cy + 1) * CHUNK, WARP + 8);
  for (const rv of pw.rivers) out.rivers.push({ ax: rv.ax, ay: rv.ay, bx: rv.bx, by: rv.by, w: rv.w, ford: rv.w < 3, len: rv.len, fordEvery: RIVER_FORD_EVERY });
  for (const l of pw.lakes) out.lakes.push({ x: l.x, y: l.y, r: l.r });
  const mid = (c: number) => c * HC + HC / 2;
  const hi = Math.floor((cx * CHUNK + CHUNK / 2) / HC), hj = Math.floor((cy * CHUNK + CHUNK / 2) / HC);
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    const ci = hi + dx, cj = hj + dy;
    if (ci < 0 || cj < 0 || ci >= CELLS || cj >= CELLS) continue;
    if (oldStreams(seed, face, ci, cj)) {
      // World gen 7's streams and ponds (its waterOf, as it was).
      const c = hydroCell(seed, face, ci, cj, true);
      if (c.sea || c.alt < 0) continue;
      if (c.basin && c.acc >= LAKE_ACC) out.lakes.push({ x: mid(ci), y: mid(cj), r: Math.min(14, 4 + 1.5 * Math.sqrt(c.acc - LAKE_ACC)), old: true });
      if (c.acc < RIVER_ACC || !c.down) continue;
      const w = Math.min(4, 1 + 0.9 * Math.log2(c.acc / RIVER_ACC));
      const down = hydroCell(seed, face, c.down.ci, c.down.cj, true);
      const bx = mid(c.down.ci), by = mid(c.down.cj);
      out.rivers.push({ ax: mid(ci), ay: mid(cj), bx, by, w, ford: w < 3, len: Math.hypot(bx - mid(ci), by - mid(cj)), fordEvery: 0, old: true });
      if (down.sea) out.deltas.push({ x: (mid(ci) + bx) / 2, y: (mid(cj) + by) / 2, r: 4 + w * 3, old: true });
      continue;
    }
    const c = hydroCell(seed, face, ci, cj);
    if (c.sea || c.alt < 0 || !c.reaches || c.join) continue;
    // Ponds fill depressions; their outflow continues as a stream below.
    if (c.basin && c.acc >= LAKE_ACC) out.lakes.push({ x: mid(ci), y: mid(cj), r: Math.min(14, 4 + 1.5 * Math.sqrt(c.acc - LAKE_ACC)) });
    if (c.acc < RIVER_ACC || !c.down) continue;
    const w = Math.min(STREAM_W, 1 + 0.9 * Math.log2(c.acc / RIVER_ACC));
    const down = hydroCell(seed, face, c.down.ci, c.down.cj);
    // Into a planet river or lake: the stream runs on to its join point on the river's line.
    const bx = down.join ? down.join.x : mid(c.down.ci), by = down.join ? down.join.y : mid(c.down.cj);
    out.rivers.push({ ax: mid(ci), ay: mid(cj), bx, by, w, ford: true, len: Math.hypot(bx - mid(ci), by - mid(cj)), fordEvery: 0 });
    if (down.sea) out.deltas.push({ x: (mid(ci) + bx) / 2, y: (mid(cj) + by) / 2, r: 4 + w * 3 });
  }
  for (const list of [out.rivers, out.lakes, out.deltas]) for (const x of list) { if (x.old) out.anyOld = true; else out.anyNew = true; }
  waterCache.set(key, out);
  while (waterCache.size > 512) waterCache.delete(waterCache.keys().next().value!);
  return out;
}

/** Planet latitude used for the snow line: the z of the chunk centre (constant per chunk, so tiles and chunks agree). */
const chunkZ = (face: number, cx: number, cy: number) => fromFace(face, cx * CHUNK + CHUNK / 2, cy * CHUNK + CHUNK / 2)[2];

/** Smooth 2D value noise on face tile coordinates (river meanders). */
function vn2(seed: number, x: number, y: number) {
  const xi = Math.floor(x), yi = Math.floor(y), u = x - xi, v = y - yi;
  const su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v);
  const a = u01(ihash(seed, xi, yi)), b = u01(ihash(seed, xi + 1, yi)), c = u01(ihash(seed, xi, yi + 1)), d = u01(ihash(seed, xi + 1, yi + 1));
  return (a + (b - a) * su) * (1 - sv) + (c + (d - c) * su) * sv;
}
/** How far (tiles) the shared warp of the water can move a sample point. */
const WARP = 7 + 26;
/**
 * The warped sample point of tile (i, j) for water (face tile coords): every river, stream, lake and
 * delta is tested at this point, so features that meet on their lines meet on the ground. Two scales:
 * the bends of a river (~26 tiles over ~190) and its wiggle (~7 over 28).
 */
export function waterWarp(seed: number, i: number, j: number): [number, number] {
  return [
    i + 0.5 + (vn2(seed ^ 0x51, i / 28, j / 28) - 0.5) * 14 + (vn2(seed ^ 0x53, i / 190, j / 190) - 0.5) * 52,
    j + 0.5 + (vn2(seed ^ 0x52, i / 28, j / 28) - 0.5) * 14 + (vn2(seed ^ 0x54, i / 190, j / 190) - 0.5) * 52,
  ];
}

const keepCache = new Map<string, V3[]>();
/** Castles, wonders and lairs near tile (face, i, j): water never covers the 3 tiles around them. */
export function keepClear(seed: number, face: number, i: number, j: number): V3[] {
  const pl = planet(seed);
  const bk = `${seed}:${face}:${Math.floor(i / (N / BUCKETS))}:${Math.floor(j / (N / BUCKETS))}`;
  let list = keepCache.get(bk);
  if (!list) {
    list = [];
    for (const id of candidates(pl, tileCenter(face, i, j))) {
      list.push(lairOf(seed, id));
      for (const q of placesInRegion(seed, id)) list.push(q.p);
    }
    // World gen 8: the castle camps too (rivers now cross the old ground they were laid out on).
    const c = tileCenter(face, (Math.floor(i / (N / BUCKETS)) + 0.5) * N / BUCKETS, (Math.floor(j / (N / BUCKETS)) + 0.5) * N / BUCKETS);
    for (const cp of campsOf(seed)) if (angle(cp.p, c) * RADIUS < N / BUCKETS) list.push(cp.p);
    keepCache.set(bk, list);
  }
  return list;
}

/**
 * Water and altitude biomes over the base tile (design §2.5.2): lakes, rivers (fords, bridges, wide
 * rivers as open water), deltas, snow where it is below freezing and marsh on wet lowland. Next to a
 * place or lair a river is crossed by a bridge and lakes and deltas stay off.
 */
/** Chunk (face, cx, cy) lies wholly in the home old country (homeOld 1 at its middle): world gen 7's flowers and snow line there. */
const oldChunks = new Map<string, boolean>();
let ocSeed = NaN, ocFace = -1, ocX = -1, ocY = -1, ocV = false;
function oldChunk(seed: number, face: number, cx: number, cy: number) {
  // Called per tile: the last chunk asked about answers without a lookup.
  if (cx === ocX && cy === ocY && face === ocFace && seed === ocSeed) return ocV;
  ocSeed = seed; ocFace = face; ocX = cx; ocY = cy;
  return (ocV = oldChunkLookup(seed, face, cx, cy));
}
function oldChunkLookup(seed: number, face: number, cx: number, cy: number) {
  const key = `${seed}:${face}:${cx}:${cy}`;
  let v = oldChunks.get(key);
  if (v === undefined) {
    v = homeOld(seed, fromFace(face, cx * CHUNK + CHUNK / 2, cy * CHUNK + CHUNK / 2)) >= 1;
    if (oldChunks.size > 8192) oldChunks.clear();
    oldChunks.set(key, v);
  }
  return v;
}
function landform(seed: number, base: Tile, f: ArrayLike<number>, ds: number, face: number, i: number, j: number, wf: WaterFeatures, z: number, keep: V3[]): Tile {
  // Right round home the ground is world gen 7's as it was (its snow line; its flowers: classify).
  const old = oldChunk(seed, face, Math.floor(i / CHUNK), Math.floor(j / CHUNK));
  if (base === Tile.Sea || base === Tile.Shallows) return base;
  const alt = altitudeOf(f[0], f[1], f[2], planet(seed).seaLevel);
  let clear = ds < 12;
  if (!clear && (wf.rivers.length || wf.lakes.length || wf.deltas.length)) {
    const p = tileCenter(face, i, j);
    for (const q of keep) if (angle(p, q) * RADIUS < 3.5) { clear = true; break; }
  }
  if (base !== Tile.Mountain && (wf.rivers.length || wf.lakes.length || wf.deltas.length)) {
    // Each warp only where a feature of its kind is near (wf.anyNew / wf.anyOld: per chunk).
    let x = 0, y = 0, x7 = 0, y7 = 0;
    if (wf.anyNew) [x, y] = waterWarp(seed, i, j);
    // World gen 7's streams (oldStreams): its warp, and nothing of them beside a kept place.
    if (wf.anyOld) { x7 = i + 0.5 + (vn2(seed ^ 0x51, i / 28, j / 28) - 0.5) * 14; y7 = j + 0.5 + (vn2(seed ^ 0x52, i / 28, j / 28) - 0.5) * 14; }
    if (!clear) for (const l of wf.lakes) {
      const lx = l.old ? x7 : x, ly = l.old ? y7 : y;
      const r = l.r * (l.r > 40 ? 0.84 + 0.3 * vn2(seed ^ 0x1b, x / (l.r * 0.3), y / (l.r * 0.3)) : 0.8 + 0.4 * vn2(seed ^ 0x1a, i / 6, j / 6));
      if ((lx - l.x) ** 2 + (ly - l.y) ** 2 < r * r) return Tile.Shallows;
    }
    if (!clear) for (const rv of wf.rivers) {
      if (!rv.old) continue;
      const vx = rv.bx - rv.ax, vy = rv.by - rv.ay, L2 = vx * vx + vy * vy;
      const t = Math.max(0, Math.min(1, ((x7 - rv.ax) * vx + (y7 - rv.ay) * vy) / L2));
      const dx = x7 - (rv.ax + vx * t), dy = y7 - (rv.ay + vy * t);
      if (dx * dx + dy * dy < Math.max(0.75, rv.w / 2) ** 2) {
        if (rv.w >= 3) return Tile.Shallows;
        if (base === Tile.Road) return Tile.Bridge;
        if (rv.ford && t > 0.35 && t < 0.65) return Tile.Ford;
        return Tile.River;
      }
    }
    for (const rv of wf.rivers) {
      if (rv.old) continue;
      const vx = rv.bx - rv.ax, vy = rv.by - rv.ay, L2 = vx * vx + vy * vy;
      const t = L2 > 0 ? Math.max(0, Math.min(1, ((x - rv.ax) * vx + (y - rv.ay) * vy) / L2)) : 0;
      const dx = x - (rv.ax + vx * t), dy = y - (rv.ay + vy * t);
      // At least 0.75 wide each side so a thin diagonal river leaves no corner gaps to slip through.
      if (dx * dx + dy * dy < Math.max(0.75, rv.w / 2) ** 2) {
        // Beside a place or a lair the river passes under a bridge (it used to stop short there).
        if (clear || base === Tile.Road) return Tile.Bridge;
        if (rv.w >= 3) return Tile.Shallows;
        if (rv.fordEvery ? (t * rv.len) % rv.fordEvery < 4 : rv.ford && t > 0.35 && t < 0.65) return Tile.Ford;
        return Tile.River;
      }
    }
    if (!clear && base !== Tile.Cliff && base !== Tile.Road) for (const d of wf.deltas) {
      const dx = d.old ? x7 : x, dy = d.old ? y7 : y;
      if ((dx - d.x) ** 2 + (dy - d.y) ** 2 < d.r * d.r) return alt < 1 ? Tile.Sand : Tile.Marsh;
    }
  }
  // World gen 8: snow where the ground is below freezing, from the climate's temperature and the
  // altitude (the polar ice, the northern ranges; the ranges toward the equator stay bare).
  if ((base === Tile.Ground || base === Tile.Flowers || base === Tile.Forest) && (old ? alt > snowLine(z, f[4]) : snowy(f[5], alt))) return Tile.Snow;
  if ((base === Tile.Ground || base === Tile.Flowers) && alt < 3 && f[4] > 0.56 && !clear) return Tile.Marsh;
  // World gen 8: the swamps (the climate's wettest lowlands) are fen and mire among the trees.
  if (!old && base === Tile.Forest && alt < 3 && f[4] > 0.8 && !clear) return Tile.Marsh;
  return base;
}

// ---- lava fields (Todd 2026-12-12: "I'm in the lava fields but there's no lava") ------------
// Inside a lava region (BIOME.Lava, away from its blend band) the land is volcanic:
//   - its rivers run with lava (Tile.Lava where Tile.River was: the same tiles, so exactly as
//     impassable as before; fords and bridges stay the crossings, fords drawn as cooled crust);
//   - lava pools and short flows lie on the open ground, one candidate per POOL_CELL tiles, each a
//     blob (a capsule with a noisy edge) that is kept only where it can never cut anything off:
//     every tile within POOL_MARGIN of it is open, flat, walkable ground (no road, water, river, ford,
//     cliff, mountain or range flank), no catalog place, lair, camp or spring is within
//     POOL_PLACE_CLEAR tiles, and no ground in its box is enclosed (flood-fill check). So any walk
//     that would have crossed a pool can go round it on the ring, and the long-range planner and the
//     offline walk (baseTerrain, which never has lava) stay right;
//   - the dead woods thin out into open ash (most Forest tiles become Ground) and nothing flowers.
// Like rivers, lava is applied after landform in tileAt and generateChunk, never in baseTerrain /
// walkSample (places, camps, springs and lairs are placed on those, and pools keep clear of them).
/** Tiles volcanic() may turn: open ground (pools) and rivers (lava rivers). */
const LAVA_FORM = new Uint8Array(TILE_KINDS);
for (const t of [Tile.Ground, Tile.Flowers, Tile.Forest, Tile.Marsh, Tile.River]) LAVA_FORM[t] = 1;
/** Tiles a pool's ring and box may hold: open walkable ground. */
const RING_OK = new Uint8Array(TILE_KINDS);
for (const t of [Tile.Ground, Tile.Flowers, Tile.Forest, Tile.Marsh, Tile.Snow]) RING_OK[t] = 1;
/** Pool candidates: one per POOL_CELL x POOL_CELL tiles of face coordinates. */
export const POOL_CELL = 26;
/** Open, flat, walkable ground kept all round a pool (tiles). */
export const POOL_MARGIN = 4;
/** No pool within this many tiles of a place, lair, camp or spring (castles are ~19 tiles across). */
export const POOL_PLACE_CLEAR = 34;
/** Steepest step between neighbouring tiles of a pool's box (tiles of height). */
const POOL_FLAT = 0.6;
/** Lava palette weight that counts as the core of a lava region. */
export const LAVA_CORE = 0.98;
/** The blend grid of generateChunk (every 8 tiles): lava weight sampled there and shared. */
const LAVA_G = 8;
const lavaW = new Map<number, number>();
const poolCache = new Map<number, Pool | null>();
let lavaSeed = NaN;
function lavaCaches(seed: number) {
  if (seed !== lavaSeed) { lavaW.clear(); poolCache.clear(); lavaSeed = seed; }
}
/** Lava palette weight at blend-grid point (gi, gj) of a face (generateChunk's grid: the same numbers). */
function lavaWeightAt(seed: number, face: number, gi: number, gj: number) {
  lavaCaches(seed);
  const key = (face * 131072 + gi) * 131072 + gj;
  let w = lavaW.get(key);
  if (w === undefined) {
    w = 0;
    for (const b of paletteBlend(seed, fromFace(face, gi * LAVA_G, gj * LAVA_G))) if (b.pal === BIOME.Lava) w = b.w;
    if (lavaW.size >= 65536) lavaW.clear();
    lavaW.set(key, w);
  }
  return w;
}
/** Is tile (face, i, j) in the core of a lava region (all four blend-grid corners around it)? */
export function lavaCore(seed: number, face: number, i: number, j: number) {
  const gi = Math.floor(i / LAVA_G), gj = Math.floor(j / LAVA_G);
  return lavaWeightAt(seed, face, gi, gj) >= LAVA_CORE && lavaWeightAt(seed, face, gi + 1, gj) >= LAVA_CORE
    && lavaWeightAt(seed, face, gi, gj + 1) >= LAVA_CORE && lavaWeightAt(seed, face, gi + 1, gj + 1) >= LAVA_CORE;
}

interface Pool { x: number; y: number; ax: number; ay: number; half: number; r: number; ext: number; salt: number }
/** The candidate pool of cell (ci, cj): a round pool or an elongated flow, or null (no pool there). */
function poolShape(seed: number, face: number, ci: number, cj: number): Pool | null {
  const h = ihash(seed ^ 0x1a7a5, face * 40000 + ci, cj);
  if (u01(h) >= 0.85) return null;
  // Half round pools, half flows. Extent (ext) at most POOL_CELL / 2 - 4: with the centre's jitter of
  // 2, a pool's lava stays 2 tiles inside its cell, so no pool's ring ever holds another pool's lava.
  const flow = (ihash(h, 7, 3) & 3) < 2, a = u01(ihash(h, 11, 5)) * Math.PI;
  const half = flow ? 3 + u01(ihash(h, 13, 1)) * 2 : u01(ihash(h, 13, 1)) * 1.2;
  const r = flow ? 1.4 + u01(ihash(h, 17, 2)) * 0.8 : 3 + u01(ihash(h, 17, 2)) * 2.4;
  const x = ci * POOL_CELL + POOL_CELL / 2 + (u01(ihash(h, 19, 4)) - 0.5) * 4;
  const y = cj * POOL_CELL + POOL_CELL / 2 + (u01(ihash(h, 23, 6)) - 0.5) * 4;
  return { x, y, ax: Math.cos(a), ay: Math.sin(a), half, r, ext: half + r * 1.2 + 0.75, salt: h & 0xffffff };
}
/**
 * Is face point (px, py) inside pool pl? A capsule round a spine whose radius varies with the
 * direction from the spine only (never with the distance), so the blob has no holes: every point
 * outside it leaves along its own ray.
 */
function inPool(seed: number, pl: Pool, px: number, py: number) {
  const dx = px - pl.x, dy = py - pl.y;
  let t = dx * pl.ax + dy * pl.ay;
  t = t < -pl.half ? -pl.half : t > pl.half ? pl.half : t;
  const ex = dx - pl.ax * t, ey = dy - pl.ay * t, d2 = ex * ex + ey * ey;
  if (d2 > (pl.r * 1.2) ** 2) return false;
  const d = Math.sqrt(d2) || 1;
  const taper = pl.half > 0 ? 1 - 0.3 * (t / pl.half) ** 2 : 1;
  // Noise along the spine and around it (the unit direction), not out along the ray.
  const rr = pl.r * taper * (0.85 + 0.35 * vn2(seed ^ pl.salt, t / 2.2 + ex / d * 1.3 + 50, ey / d * 1.3 + 50));
  return d2 < rr * rr;
}
/**
 * The pool of cell (ci, cj) if it is kept (see the section comment): the ring and box checks, the
 * places, camps and springs around, and a flood fill that every non-lava tile of the box reaches
 * the box's edge. Cached per cell.
 */
function poolAt(seed: number, face: number, ci: number, cj: number): Pool | null {
  lavaCaches(seed);
  const key = (face * 40000 + ci) * 40000 + cj;
  const hit = poolCache.get(key);
  if (hit !== undefined) return hit;
  let pl = poolShape(seed, face, ci, cj);
  if (pl && !poolOk(seed, face, pl)) pl = null;
  if (poolCache.size >= 16384) poolCache.clear();
  poolCache.set(key, pl);
  return pl;
}
function poolOk(seed: number, face: number, pl: Pool) {
  const R = pl.ext + POOL_MARGIN;
  const i0 = Math.floor(pl.x - R), i1 = Math.floor(pl.x + R), j0 = Math.floor(pl.y - R), j1 = Math.floor(pl.y + R);
  if (i0 < 1 || j0 < 1 || i1 > N - 2 || j1 > N - 2) return false;
  const mi = Math.floor(pl.x), mj = Math.floor(pl.y);
  if (!lavaCore(seed, face, mi, mj)) return false;
  // Places (towns, castles, dungeons, landmarks...), camps, springs and lairs keep their ground.
  // A town, port, castle or ruin (structures.ts) keeps its whole raster clear: its walls and gate roads
  // reach up to structExt from a middle up to 16 tiles off the place (as structureStep), plus the margin.
  const pc = tileCenter(face, mi, mj), clear = (pl.ext + POOL_PLACE_CLEAR) / RADIUS;
  const reach = pl.ext + Math.max(POOL_PLACE_CLEAR, MAX_EXT + 16 + POOL_MARGIN) + 2;
  for (let cy = Math.floor((pl.y - reach) / CHUNK); cy <= Math.floor((pl.y + reach) / CHUNK); cy++) {
    for (let cx = Math.floor((pl.x - reach) / CHUNK); cx <= Math.floor((pl.x + reach) / CHUNK); cx++) {
      for (const q of placesInChunk(seed, face, cx, cy)) {
        if (angle(pc, q.p) < clear) return false;
        if (STRUCT_KINDS.has(q.kind) && angle(pc, q.p) * RADIUS < pl.ext + structExt(q) + 16 + POOL_MARGIN) return false;
      }
      for (const q of campsInChunk(seed, face, cx, cy)) if (angle(pc, q.p) < clear) return false;
      for (const q of springsInChunk(seed, face, cx, cy)) if (angle(pc, q.p) < clear) return false;
    }
  }
  for (const q of keepClear(seed, face, mi, mj)) if (angle(pc, q) < clear) return false;
  // The box: open, flat, walkable ground only, classified exactly as tileAt does (before lava). Only
  // the disc within R + 1 of the middle is classified (the corners are outside the ring); a few
  // probe tiles first, so most refused candidates stop early.
  const pln = planet(seed), sea = pln.seaLevel, w = i1 - i0 + 1, hgt = j1 - j0 + 1;
  const alt = new Float32Array(w * hgt), lava = new Uint8Array(w * hgt), done = new Uint8Array(w * hgt);
  const per = new Map<number, [WaterFeatures, number, V3[]]>();
  const R2 = (R + 1) * (R + 1);
  /** Classify tile (i, j) of the box: false if it may not be in a pool's box. */
  const look = (i: number, j: number) => {
    const k = (j - j0) * w + (i - i0);
    if (done[k]) return true;
    done[k] = 1;
    const f = tileFields(seed, face, i, j);
    if (f[0] - sea < BEACH + 0.004) return false;
    const sl = slopeOf(f, fdu, fdv, sea), rng = inRange(f, sea);
    const hh = rng ? altitudeOf(f[0], f[1], f[2], sea, summitKeep(seed, sea, f, tileCenter(face, i, j))) : altitudeOf(f[0], f[1], f[2], sea);
    const th = rng ? trailHeight(seed, sea, face, i, j, hh, sl) : NaN;
    const cx = Math.floor(i / CHUNK), cy = Math.floor(j / CHUNK), ck = cy * 65536 + cx;
    let c = per.get(ck);
    if (!c) { c = [waterOf(seed, face, cx, cy), chunkZ(face, cx, cy), keepClear(seed, face, cx * CHUNK, cy * CHUNK)]; per.set(ck, c); }
    const t = landform(seed, classify(seed, sea, f, 1e9, face, i, j, sl, th === th), f, 1e9, face, i, j, c[0], c[1], c[2]);
    if (!RING_OK[t]) return false;
    alt[k] = th === th ? trailGround(hh, th, sl) : hh;
    if (LAVA_FORM[t] && inPool(seed, pl, i + 0.5, j + 0.5) && lavaCore(seed, face, i, j)) lava[k] = 1;
    return true;
  };
  if (!look(mi, mj)) return false;
  for (let a = 0; a < 12; a++) {
    const i = Math.floor(pl.x + Math.cos(a * Math.PI / 6) * R), j = Math.floor(pl.y + Math.sin(a * Math.PI / 6) * R);
    if (!look(i, j)) return false;
  }
  let any = false;
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const k = (j - j0) * w + (i - i0), ddx = i + 0.5 - pl.x, ddy = j + 0.5 - pl.y;
    if (ddx * ddx + ddy * ddy > R2) continue;
    if (!look(i, j)) return false;
    if (lava[k]) any = true;
  }
  // Flat: no step steeper than POOL_FLAT between classified neighbours.
  for (let y = 0; y < hgt; y++) for (let x = 0; x < w; x++) {
    const k = y * w + x;
    if (!done[k]) continue;
    if (x > 0 && done[k - 1] && Math.abs(alt[k] - alt[k - 1]) > POOL_FLAT) return false;
    if (y > 0 && done[k - w] && Math.abs(alt[k] - alt[k - w]) > POOL_FLAT) return false;
  }
  if (!any) return false;
  // No pocket of ground walled in by the lava: every other tile reaches the box's edge (4-connected).
  const seen = new Uint8Array(w * hgt), q: number[] = [];
  for (let y = 0; y < hgt; y++) for (let x = 0; x < w; x++) {
    if ((x === 0 || y === 0 || x === w - 1 || y === hgt - 1) && !lava[y * w + x]) { seen[y * w + x] = 1; q.push(y * w + x); }
  }
  while (q.length) {
    const k = q.pop()!, x = k % w, y = (k - x) / w;
    if (x > 0 && !seen[k - 1] && !lava[k - 1]) { seen[k - 1] = 1; q.push(k - 1); }
    if (x < w - 1 && !seen[k + 1] && !lava[k + 1]) { seen[k + 1] = 1; q.push(k + 1); }
    if (y > 0 && !seen[k - w] && !lava[k - w]) { seen[k - w] = 1; q.push(k - w); }
    if (y < hgt - 1 && !seen[k + w] && !lava[k + w]) { seen[k + w] = 1; q.push(k + w); }
  }
  for (let k = 0; k < w * hgt; k++) if (!lava[k] && !seen[k]) return false;
  return true;
}
/**
 * Volcanic form of tile (face, i, j) of type t (after landform) in a lava region's core: rivers run
 * with lava, the dead woods thin into ash, and kept pools are lava. `moist` is the tile's moisture field.
 */
function volcanic(seed: number, t: Tile, moist: number, face: number, i: number, j: number): Tile {
  if (t === Tile.River) return Tile.Lava;
  const pl = poolAt(seed, face, Math.floor(i / POOL_CELL), Math.floor(j / POOL_CELL));
  if (pl && inPool(seed, pl, i + 0.5, j + 0.5)) return Tile.Lava;
  if ((t === Tile.Forest && moist < 0.7) || t === Tile.Flowers) return Tile.Ground;   // no flowers in the ash
  return t;
}
/** Is tile (face, i, j) lava from a pool or flow (not a lava river)? For tests and the Map. */
export function lavaPoolAt(seed: number, face: number, i: number, j: number) {
  if (!lavaCore(seed, face, i, j)) return false;
  const pl = poolAt(seed, face, Math.floor(i / POOL_CELL), Math.floor(j / POOL_CELL));
  return !!pl && inPool(seed, pl, i + 0.5, j + 0.5);
}

// ---- chunks ------------------------------------------------------------------------------
export interface Chunk {
  face: number; cx: number; cy: number; tiles: Uint8Array;
  /** Dithered palette per tile (props, tile identity). */
  biome: Uint8Array;
  /** Blend per tile: palette A, palette B, and mix toward B in 0..255 (ground colour lerp). */
  palA: Uint8Array; palB: Uint8Array; mix: Uint8Array;
  /** Altitude per tile in quarter tiles (design §2.5.2). */
  alt: Uint8Array;
  pois: Poi[];
}
export const chunkKey = (face: number, cx: number, cy: number) => `${face}:${cx}:${cy}`;

export const TOWN_A = ['Moss', 'Brindle', 'Amber', 'Lantern', 'Frost', 'Cinder', 'Coral', 'Wind', 'Star', 'Veil', 'Oak', 'Thistle', 'Copper', 'Willow', 'Raven', 'Hearth'];
export const TOWN_B = ['gate', 'ford', 'haven', 'brook', 'hollow', 'stead', 'mere', 'watch', 'cross', 'fall', 'wick', 'rest'];
export const PORT_B = ['harbor', 'quay', 'port', 'mouth', 'pier', 'bay'];
export const DUNGEON_A = ['Sunken', 'Whispering', 'Forgotten', 'Gloom', 'Crystal', 'Ember', 'Drowned', 'Hollow', 'Starless', 'Broken'];
export const DUNGEON_B = ['Vault', 'Barrow', 'Grotto', 'Catacomb', 'Mine', 'Crypt', 'Warren', 'Sanctum'];
const LANDMARKS = ['Weeping Stone', 'Old Waystone', 'Giant\'s Chair', 'Sky Arch', 'Singing Pillar', 'Moon Well', 'Fallen Colossus', 'Twin Spires', 'Hermit\'s Bell', 'Ember Shrine', 'Glass Tree', 'Wanderer\'s Cairn'];
const ISLANDS = ['Gull\'s Rest', 'Turtle Isle', 'Lonely Key', 'Palm Atoll', 'Smuggler\'s Cay', 'Bell Rock', 'Moon Isle', 'Crab Key', 'Lantern Isle', 'Mermaid\'s Comb'];
const MARVELS = ['Drowned Bell', 'Coral Arch', 'Leviathan\'s Rib', 'Old Lighthouse', 'Singing Reef', 'Whale Graveyard', 'Sunken Statue', 'Glass Whirl'];
const WRECKS = ['Wreck of the Gilded Gull', 'Wreck of the Merry Anchor', 'Wreck of the Sea Lantern', 'Wreck of the Last Promise', 'Wreck of the Brass Dolphin', 'Wreck of the Grey Widow'];

// ---- landmark names (Todd, 2026-12-10: "The Giant's Chair is listed twice") ---------------------
// With 12 names and a landmark in about one land chunk in five, two landmarks of the same name a
// couple of minutes apart were common. A landmark keeps its name unless an earlier chunk nearby
// (same face, within LM_NEAR chunks, earlier in row order) could hold a landmark of that name; then
// it takes a name none of its neighbours could have. Hash-only (no neighbour terrain), so it is cheap,
// deterministic, and the same rule renames already-visited landmarks in a save (renameLandmarks).
const LM_NEAR = 4;
/** Names only a renamed landmark takes (the 12 originals stay as they were everywhere else). */
const LANDMARKS_EXTRA = ['Broken Arch', 'Old Oak', 'Stone King', 'Sunken Gate', 'Mossy Shrine', 'Wishing Well', 'Cinder Altar', 'Lantern Rock',
  'Needle Rock', 'Crystal Column', 'Standing Stones', 'Queen\'s Throne', 'Silver Spring', 'Lone Willow', 'Pilgrim\'s Gate', 'Beacon Hill',
  'Prism Spire', 'Old Temple', 'Cloud Arch', 'Elder Elm'];
/** Name index of a landmark placed with hash `ph` (the pre-2026-12-10 name). */
export const landmarkBase = (ph: number) => (ph >>> 7) % LANDMARKS.length;
/** The landmark name a chunk could hold (first placement try, ignoring terrain), or -1. */
function landmarkCandidate(seed: number, face: number, cx: number, cy: number) {
  if (cx < 0 || cy < 0 || cx >= CHUNKS_PER_FACE || cy >= CHUNKS_PER_FACE) return -1;
  const h = ihash(seed ^ 0x707, face * CHUNKS_PER_FACE + cx, cy);
  if ((h >>> 20) % 1000 >= 200) return -1;
  const k = ihash(seed ^ 0x5a5d, face * CHUNKS_PER_FACE + cx, cy) % 1000 < 8 ? 1 : 0;
  return landmarkBase(ihash(seed ^ 0x9071, (face * CHUNKS_PER_FACE + cx) * 8 + k, cy * 16));
}
/**
 * Final name of the landmark in chunk (face, cx, cy), slot k, whose base name index is `base`: the
 * base, unless an earlier chunk nearby (row order) could hold a landmark of the same name. Then it
 * takes one of the extra names, coloured on a lattice (cx + 8 cy mod 20) so two renamed landmarks
 * never share a name within ~4.5 chunks, and never an original name.
 */
export function landmarkName(seed: number, face: number, cx: number, cy: number, _k: number, base: number) {
  let clash = false;
  for (let dy = -LM_NEAR; dy <= 0 && !clash; dy++) for (let dx = -LM_NEAR; dx <= LM_NEAR; dx++) {
    if (dy === 0 && dx >= 0) break;
    if (landmarkCandidate(seed, face, cx + dx, cy + dy) === base) { clash = true; break; }
  }
  if (!clash) return `The ${LANDMARKS[base]}`;
  const n = LANDMARKS_EXTRA.length, lattice = ((cx + 8 * cy + 3 * face) % n + n) % n;
  return `The ${LANDMARKS_EXTRA[lattice]}`;
}
/**
 * Bring the names of landmarks already in a journal in line with landmarkName (once per save: the
 * stored name is the old base name). Returns how many were renamed.
 */
export function renameLandmarks(seed: number, journal: { id: string; kind: string; name: string }[]) {
  let n = 0;
  for (const e of journal) {
    const m = e.kind === 'landmark' ? /^(\d+):(\d+):(\d+):(\d+)$/.exec(e.id) : null;
    if (!m) continue;
    const base = LANDMARKS.indexOf(e.name.replace(/^The /, ''));
    if (base < 0) continue;
    const name = landmarkName(seed, +m[1], +m[2], +m[3], +m[4], base);
    if (name !== e.name) { e.name = name; n++; }
  }
  return n;
}

export function poiName(kind: PoiKind, h: number, region: Region) {
  switch (kind) {
    case 'town': return TOWN_A[h % 16] + TOWN_B[(h >>> 5) % 12];
    case 'port': return TOWN_A[h % 16] + PORT_B[(h >>> 5) % 6];
    case 'dungeon': return `The ${DUNGEON_A[(h >>> 3) % 10]} ${DUNGEON_B[(h >>> 9) % 8]}`;
    case 'landmark': return `The ${LANDMARKS[(h >>> 4) % LANDMARKS.length]}`;
    case 'shard': return `${ADJECTIVES[region.palette][h % 4]} Star Shard`;
    case 'island': return ISLANDS[(h >>> 4) % ISLANDS.length];
    case 'wreck': return WRECKS[(h >>> 4) % WRECKS.length];
    case 'marvel': return `The ${MARVELS[(h >>> 4) % MARVELS.length]}`;
    case 'lair': return `${region.guardian}'s ${region.sea ? 'Maelstrom' : 'Lair'}`;
    case 'castle': return `Castle of ${region.name}`;
    case 'wonder': return `Wonder of ${region.name}`;
    default: return `${region.name} ${kind}`;
  }
}

/** A chunk's raw terrain (tiles before any town or castle is stamped, altitude, the biome blend grid), cached. */
interface ChunkTerrain { tiles: Uint8Array; alt: Uint8Array; gw: Map<number, number>[]; gn: Float32Array; water: number }
const terrainCache = new Map<number, ChunkTerrain>();
let terrainSeed = NaN;
export function chunkTerrain(seed: number, face: number, cx: number, cy: number): ChunkTerrain {
  if (seed !== terrainSeed) { terrainCache.clear(); terrainSeed = seed; }
  const key = (face * CHUNKS_PER_FACE + cx) * CHUNKS_PER_FACE + cy;
  const hitc = terrainCache.get(key);
  if (hitc) return hitc;
  const pl = planet(seed);
  const tiles = new Uint8Array(CHUNK * CHUNK);
  const i0 = cx * CHUNK, j0 = cy * CHUNK;
  const L = CHUNK / LATTICE + 1;
  const lat = new Float32Array(L * L * NF);
  for (let lj = 0; lj < L; lj++) for (let li = 0; li < L; li++) {
    latticePoint(seed, face, i0 / LATTICE + li, j0 / LATTICE + lj, lat, (lj * L + li) * NF);
  }
  const nearSpawn = angle(tileCenter(face, i0 + CHUNK / 2, j0 + CHUNK / 2), pl.spawn) * RADIUS < 90;
  // The Molten Sea (ember-isle.ts): only chunks it can reach look at it tile by tile.
  const moat = nearMoat(seed, tileCenter(face, i0 + CHUNK / 2, j0 + CHUNK / 2), CHUNK);
  const wf = waterOf(seed, face, cx, cy), z = chunkZ(face, cx, cy), keep = keepClear(seed, face, i0, j0);
  // Biome blend grid (used below for the colour mix), sampled first: its lava weights say whether
  // this chunk has any lava-region core (lavaCore reads the same grid points, shared through lavaW).
  const G = 5, STEP = CHUNK / (G - 1);
  const gw: Map<number, number>[] = [];
  const gn = new Float32Array(G * G);
  let lavaHere = false;
  lavaCaches(seed);
  for (let gj = 0; gj < G; gj++) for (let gi = 0; gi < G; gi++) {
    const q = fromFace(face, i0 + gi * STEP, j0 + gj * STEP);
    const m = new Map<number, number>();
    for (const { pal, w } of paletteBlend(seed, q)) m.set(pal, w);
    gw.push(m);
    gn[gj * G + gi] = fbm3(seed ^ 0xb1e4d, q[0] * RADIUS / 40, q[1] * RADIUS / 40, q[2] * RADIUS / 40, 2);
    const lw = m.get(BIOME.Lava) ?? 0;
    if (lavaW.size >= 65536) lavaW.clear();
    lavaW.set((face * 131072 + (i0 + gi * STEP) / LAVA_G) * 131072 + (j0 + gj * STEP) / LAVA_G, lw);
    if (lw >= LAVA_CORE) lavaHere = true;
  }
  const alt = new Uint8Array(CHUNK * CHUNK);
  const f = new Float32Array(NF), du = new Float32Array(NF), dv = new Float32Array(NF);
  let water = 0;
  for (let j = 0; j < CHUNK; j++) {
    const lj = Math.floor(j / LATTICE), v = (j + 0.5 - lj * LATTICE) / LATTICE;
    for (let i = 0; i < CHUNK; i++) {
      const li = Math.floor(i / LATTICE), u = (i + 0.5 - li * LATTICE) / LATTICE;
      const o00 = (lj * L + li) * NF, o10 = o00 + NF, o01 = o00 + L * NF, o11 = o01 + NF;
      for (let k = 0; k < NF; k++) {
        const a = lat[o00 + k] + (lat[o10 + k] - lat[o00 + k]) * u;
        const b = lat[o01 + k] + (lat[o11 + k] - lat[o01 + k]) * u;
        f[k] = a + (b - a) * v;
        du[k] = ((lat[o10 + k] - lat[o00 + k]) * (1 - v) + (lat[o11 + k] - lat[o01 + k]) * v) / LATTICE;
        dv[k] = (b - a) / LATTICE;
      }
      const ds = nearSpawn ? angle(tileCenter(face, i0 + i, j0 + j), pl.spawn) * RADIUS : 1e9;
      const sl = slopeOf(f, du, dv, pl.seaLevel);
      const h = altitudeOf(f[0], f[1], f[2], pl.seaLevel, f[1] > 0.9 ? summitKeep(seed, pl.seaLevel, f, tileCenter(face, i0 + i, j0 + j)) : 1);
      const th = inRange(f, pl.seaLevel) ? trailHeight(seed, pl.seaLevel, face, i0 + i, j0 + j, h, sl) : NaN;
      let t = landform(seed, classify(seed, pl.seaLevel, f, ds, face, i0 + i, j0 + j, sl, th === th), f, ds, face, i0 + i, j0 + j, wf, z, keep);
      if (lavaHere && LAVA_FORM[t] && lavaCore(seed, face, i0 + i, j0 + j)) t = volcanic(seed, t, f[4], face, i0 + i, j0 + j);
      if (moat) t = moltenSea(seed, tileCenter(face, i0 + i, j0 + j), t);
      alt[j * CHUNK + i] = Math.min(255, Math.round((th === th ? trailGround(h, th, sl) : h) * 4));
      tiles[j * CHUNK + i] = t;
      water += WATER[t];
    }
  }
  const out: ChunkTerrain = { tiles, alt, gw, gn, water };
  if (terrainCache.size >= 160) terrainCache.delete(terrainCache.keys().next().value!);
  terrainCache.set(key, out);
  return out;
}

export function generateChunk(seed: number, face: number, cx: number, cy: number): Chunk {
  const pl = planet(seed);
  const raw = chunkTerrain(seed, face, cx, cy);
  const tiles = raw.tiles.slice(), alt = raw.alt, gw = raw.gw, gn = raw.gn, water = raw.water;
  const biome = new Uint8Array(CHUNK * CHUNK);
  const i0 = cx * CHUNK, j0 = cy * CHUNK;
  const G = 5, STEP = CHUNK / (G - 1);
  // Towns and castles standing on this chunk (structures.ts): walls and buildings, streets, cleared ground.
  const structs = structsOfChunk(seed, face, cx, cy);
  if (structs.length) for (let j = 0; j < CHUNK; j++) for (let i = 0; i < CHUNK; i++) tiles[j * CHUNK + i] = stampOne(structs, face, i0 + i, j0 + j, tiles[j * CHUNK + i]);
  // Biome blend (design §2.8 rev 4): palette weights and a 40-tile noise field sampled every 8 tiles
  // on the global lattice and interpolated per tile. The two strongest palettes give the colour mix,
  // pushed by the noise mid-band so the next biome arrives in organic fingers, not a straight ramp.
  const palA = new Uint8Array(CHUNK * CHUNK), palB = new Uint8Array(CHUNK * CHUNK), mixArr = new Uint8Array(CHUNK * CHUNK);
  const acc = new Map<number, number>();
  for (let j = 0; j < CHUNK; j++) for (let i = 0; i < CHUNK; i++) {
    const fx = i / STEP, fy = j / STEP;
    const gi = Math.min(G - 2, Math.floor(fx)), gj = Math.min(G - 2, Math.floor(fy));
    const u = fx - gi, v = fy - gj;
    acc.clear();
    const add = (m: Map<number, number>, w: number) => { if (w > 0) for (const [k, x] of m) acc.set(k, (acc.get(k) ?? 0) + x * w); };
    const w00 = (1 - u) * (1 - v), w10 = u * (1 - v), w01 = (1 - u) * v, w11 = u * v;
    add(gw[gj * G + gi], w00);
    add(gw[gj * G + gi + 1], w10);
    add(gw[(gj + 1) * G + gi], w01);
    add(gw[(gj + 1) * G + gi + 1], w11);
    let a = 0, wa = -1, b = 0, wb = -1, wc = 0;
    for (const [k, w] of acc) {
      if (w > wa || (w === wa && k < a)) { wc = Math.max(wc, wb); b = a; wb = wa; a = k; wa = w; }
      else if (w > wb || (w === wb && k < b)) { wc = Math.max(wc, wb); b = k; wb = w; }
      else wc = Math.max(wc, w);
    }
    if (wb < 0) { b = a; wb = 0; }
    // Mix toward b, measured above a third palette's weight so it is 0 where b and a third tie
    // (no jump where three biomes meet) and 0.5 where a and b tie.
    const den = wa + wb - 2 * wc;
    const t = den > 1e-6 ? (wb - wc) / den : 0;
    // The noise pushes toward the higher palette id, so both sides of the 50% line agree (no seam there).
    const n = gn[gj * G + gi] * w00 + gn[gj * G + gi + 1] * w10 + gn[(gj + 1) * G + gi] * w01 + gn[(gj + 1) * G + gi + 1] * w11;
    const up = b > a ? 1 : -1;
    const tn = Math.max(0, Math.min(1, t + up * (n - 0.5) * 0.7 * Math.min(1, t / 0.2)));
    const k = j * CHUNK + i;
    palA[k] = a; palB[k] = b; mixArr[k] = Math.round(tn * 255);
    // The tile itself joins the neighbouring biome when the noisy mix beats 0.5 ± a per-tile jitter.
    const jitter = (ihash(seed ^ 0xb10e, i0 + i, j0 + j) & 255) / 255;
    // Decided toward the higher palette id too, so ownership agrees on both sides of the 50% line.
    const hi = b > a ? b : a, lo = b > a ? a : b, tHi = b > a ? tn : 1 - tn;
    biome[k] = tHi > 0.35 + jitter * 0.3 ? hi : lo;
  }

  const pois: Poi[] = [];
  const sea = water > CHUNK * CHUNK / 2;
  const h = ihash(seed ^ 0x707, face * CHUNKS_PER_FACE + cx, cy);
  const want: PoiKind[] = [];
  if (sea) {
    if (h % 1000 < 83) want.push('island');
    if ((h >>> 10) % 1000 < 100) want.push('wreck');
    if ((h >>> 20) % 1000 < 125) want.push('marvel');
  } else {
    // Rev 7: towns, dungeons and castles come from the place catalog (places.ts), not every chunk.
    if ((h >>> 20) % 1000 < 200) want.push('landmark');
  }
  if (ihash(seed ^ 0x5a5d, face * CHUNKS_PER_FACE + cx, cy) % 1000 < 8) want.unshift('shard');
  const placed: { i: number; j: number }[] = [];
  want.slice(0, 2).forEach((kind, k) => {
    for (let attempt = 0; attempt < 10; attempt++) {
      const ph = ihash(seed ^ 0x9071, (face * CHUNKS_PER_FACE + cx) * 8 + k, cy * 16 + attempt);
      const i = 3 + ph % 26, j = 3 + (ph >>> 8) % 26;
      const t = tiles[j * CHUNK + i];
      if (BLOCKED[t]) continue;
      const wet = WATER[t] === 1;
      if ((kind === 'wreck' || kind === 'marvel') !== wet && kind !== 'shard') continue;
      if (kind === 'island' && wet) continue;
      if (placed.some(q => Math.abs(q.i - i) + Math.abs(q.j - j) < 10)) continue;
      const p = tileCenter(face, i0 + i, j0 + j);
      if (angle(p, pl.spawn) * RADIUS < 14) continue;
      let real = kind;
      if (kind === 'town') {
        // Coastal towns are ports.
        for (let a = 0; a < 8; a++) {
          const ii = i + Math.round(Math.cos(a * Math.PI / 4) * 3), jj = j + Math.round(Math.sin(a * Math.PI / 4) * 3);
          if (ii >= 0 && jj >= 0 && ii < CHUNK && jj < CHUNK && WATER[tiles[jj * CHUNK + ii]]) { real = 'port'; break; }
        }
      }
      const region = regionAt(seed, p);
      placed.push({ i, j });
      const name = real === 'landmark' ? landmarkName(seed, face, cx, cy, k, landmarkBase(ph)) : poiName(real, ph >>> 3, pl.regions[region]);
      pois.push({ id: `${face}:${cx}:${cy}:${k}`, kind: real, p, name, region });
      break;
    }
  });
  // Guardian lairs whose tile falls in this chunk.
  for (const id of candidates(pl, tileCenter(face, i0 + CHUNK / 2, j0 + CHUNK / 2))) {
    const l = lairOf(seed, id);
    const t = tileOf(l);
    if (t.face === face && Math.floor(t.i / CHUNK) === cx && Math.floor(t.j / CHUNK) === cy) {
      pois.push({ id: `lair:${id}`, kind: 'lair', p: l, name: poiName('lair', 0, pl.regions[id]), region: id });
    }
  }
  // Catalog places (towns, castles, dungeons, shrines, ...) whose tile falls in this chunk.
  for (const q of placesInChunk(seed, face, cx, cy)) pois.push({ id: q.id, kind: q.kind, p: q.p, name: q.name, region: q.region });
  // Castle camps (camps.ts): graded checkpoints whose tile falls in this chunk.
  for (const c of campsInChunk(seed, face, cx, cy)) pois.push({ id: c.id, kind: 'camp', p: c.p, name: c.name, region: c.region });
  // Fairy springs and oases (springs.ts): revive and heal the party.
  // World gen 8: a spring the new rivers or ranges have covered is not there.
  for (const s of springsInChunk(seed, face, cx, cy)) {
    const t = tileOf(s.p), u = t.face === face ? tiles[(t.j - cy * CHUNK) * CHUNK + (t.i - cx * CHUNK)] : undefined;
    if (u !== undefined && (BLOCKED[u] || WATER[u])) continue;
    pois.push({ id: s.id, kind: 'spring', p: s.p, name: s.name, region: s.region });
  }
  // t416u: the secret isle and its guardian's lair (kept out of the place catalog: not on the Map until found).
  pois.push(...islePois(seed, face, cx, cy, CHUNK));
  return { face, cx, cy, tiles, biome, palA, palB, mix: mixArr, alt, pois };
}

/** Nearest walkable land tile to p, searched in rings (used for spawns and placement). */
export function nearestLand(seed: number, p: V3, maxR = 300, coarse = false): V3 {
  // coarse: ignore rivers (no drainage block to build; the offline walk's long strides use it).
  const terrain = coarse ? baseTerrain : tileTerrain;
  for (let r = 0; r <= maxR; r += 2) {
    const steps = Math.max(1, Math.round(r * 1.5));
    for (let a = 0; a < steps; a++) {
      const q = r ? offset(p, Math.cos(a / steps * Math.PI * 2) * r, Math.sin(a / steps * Math.PI * 2) * r) : p;
      const t = terrain(seed, q);
      if (!BLOCKED[t] && !WATER[t]) {
        const tt = tileOf(q);
        return tileCenter(tt.face, tt.i, tt.j);
      }
    }
  }
  return p;
}

export { FACES };

// ---- towns and castles on the land (structures.ts, huge landmarks 2026-12-12) ----------------------
const STAMP_T = { Wall: Tile.Wall, Road: Tile.Road, Bridge: Tile.Bridge, Ground: Tile.Ground, River: Tile.River, Forest: Tile.Forest, walkable: (t: number) => !BLOCKED[t] && !WATER[t] };
function stampOne(list: Structure[], face: number, i: number, j: number, t: number): Tile {
  for (const s of list) {
    const code = codeAt(s, face, i, j);
    if (code) return stamp(code, t, STAMP_T) as Tile;
  }
  return t as Tile;
}
const rawHooks = new Map<number, RawTerrain>();
/** The raw terrain a structure is laid out on (before any stamping), for structures.ts. */
export function rawTerrain(seed: number): RawTerrain {
  let r = rawHooks.get(seed);
  if (!r) {
    r = {
      tile: (face, i, j) => chunkTerrain(seed, face, Math.floor(i / CHUNK), Math.floor(j / CHUNK)).tiles[(j % CHUNK) * CHUNK + i % CHUNK],
      alt: (face, i, j) => chunkTerrain(seed, face, Math.floor(i / CHUNK), Math.floor(j / CHUNK)).alt[(j % CHUNK) * CHUNK + i % CHUNK] / 4,
      walkable: t => !BLOCKED[t] && !WATER[t],
      river: Tile.River,
      spawn: planet(seed).spawn,
      keep: (p, tiles) => {
        const t = tileOf(p), out: V3[] = [];
        for (const q of keepClear(seed, t.face, t.i, t.j)) if (angle(q, p) * RADIUS < tiles) out.push(q);
        const r2 = Math.ceil(tiles / CHUNK);
        for (let dj = -r2; dj <= r2; dj++) for (let di = -r2; di <= r2; di++) {
          const cx = Math.floor(t.i / CHUNK) + di, cy = Math.floor(t.j / CHUNK) + dj;
          if (cx < 0 || cy < 0 || cx >= CHUNKS_PER_FACE || cy >= CHUNKS_PER_FACE) continue;
          for (const c of campsInChunk(seed, t.face, cx, cy)) if (angle(c.p, p) * RADIUS < tiles) out.push(c.p);
          for (const s of springsInChunk(seed, t.face, cx, cy)) if (angle(s.p, p) * RADIUS < tiles) out.push(s.p);
        }
        return out;
      },
      palette: p => planet(seed).regions[regionAt(seed, p)]?.palette ?? 0,
    };
    if (rawHooks.size > 8) rawHooks.clear();
    rawHooks.set(seed, r);
  }
  return r;
}
const chunkStructs = new Map<number, Structure[]>();
let chunkStructSeed = NaN;
/** Structures whose raster reaches chunk (face, cx, cy): towns, ports, castles and ruins of the catalog. */
export function structsOfChunk(seed: number, face: number, cx: number, cy: number): Structure[] {
  if (seed !== chunkStructSeed) { chunkStructs.clear(); chunkStructSeed = seed; }
  const key = (face * CHUNKS_PER_FACE + cx) * CHUNKS_PER_FACE + cy;
  let list = chunkStructs.get(key);
  if (list) return list;
  list = [];
  const reach = Math.ceil((MAX_EXT + 13) / CHUNK);   // a layout may sit up to SHIFT_K R off its place
  for (let dj = -reach; dj <= reach; dj++) for (let di = -reach; di <= reach; di++) {
    const x = cx + di, y = cy + dj;
    if (x < 0 || y < 0 || x >= CHUNKS_PER_FACE || y >= CHUNKS_PER_FACE) continue;
    for (const q of placesInChunk(seed, face, x, y)) {
      if (!STRUCT_KINDS.has(q.kind)) continue;
      const s = structureOf(seed, q, rawTerrain(seed));
      if (!s) continue;
      const i0 = cx * CHUNK, j0 = cy * CHUNK;
      if (s.i + s.ext < i0 || s.i - s.ext >= i0 + CHUNK || s.j + s.ext < j0 || s.j - s.ext >= j0 + CHUNK) continue;
      list.push(s);
    }
  }
  if (chunkStructs.size > 4096) chunkStructs.clear();
  chunkStructs.set(key, list);
  return list;
}
/**
 * A far place's structure a step at a time, so seeing a castle on the horizon never stalls a frame:
 * generates at most `chunks` chunks of the raw terrain it is laid out on per call, then lays it out.
 * The structure (or null for a kind with none) once ready, undefined while still preparing.
 */
export function structureStep(seed: number, q: { id: string; kind: string; tier?: string; name: string; p: V3; n?: number }, chunks = 1): Structure | null | undefined {
  if (!STRUCT_KINDS.has(q.kind)) return null;
  const have = peekStructure(seed, q.id);
  if (have !== undefined) return have;
  if (seed !== terrainSeed) { terrainCache.clear(); terrainSeed = seed; }
  // Its raster, round a middle up to SHIFT_K R off the place (structures.ts openShift), and the ring it scores.
  const t = tileOf(q.p), e = structExt(q) + 16;
  const cx0 = Math.max(0, Math.floor((t.i - e) / CHUNK)), cx1 = Math.min(CHUNKS_PER_FACE - 1, Math.floor((t.i + e) / CHUNK));
  const cy0 = Math.max(0, Math.floor((t.j - e) / CHUNK)), cy1 = Math.min(CHUNKS_PER_FACE - 1, Math.floor((t.j + e) / CHUNK));
  for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) {
    if (terrainCache.has((t.face * CHUNKS_PER_FACE + cx) * CHUNKS_PER_FACE + cy)) continue;
    if (chunks-- <= 0) return undefined;
    chunkTerrain(seed, t.face, cx, cy);
  }
  return structureOf(seed, q, rawTerrain(seed));
}
/** The structure of a catalog place (or null for a kind with none). */
export function structureAt(seed: number, q: { id: string; kind: string; tier?: string; name: string; p: V3; n?: number }) {
  return structureOf(seed, q, rawTerrain(seed));
}
