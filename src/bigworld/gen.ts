// Deterministic procedural planet for Idle Fantasy 1.1 ("Big World", design rev 2).
// Everything is a pure function of (worldSeed, point on the sphere).
import { ADJECTIVES, REGIONS } from '../content';
import { familyOf } from '../palettes';
import { castleStyle } from './castle-gen';
import { isleLift, islePois } from '../monsters/isle';
import { campsInChunk } from './camps';
import { fieldCampInChunk } from './field-camps';
import { springsInChunk } from './springs';
import { coastline } from './coast';
import { isletAt, isletLift } from './islets';
import { fbm3, ihash, ridge3, u01 } from './noise';
import { LAIR_SAFE } from './lookout';
import { angle, cross, dot, FACES, fromFace, N, norm, RADIUS, SCALE, tileCenter, tileOf, type V3 } from './sphere';
import { castleIn, placesInChunk, placesInRegion, STARFORGE_ID } from './places';
import { inMoat, nearMoat } from './ember-isle';
import { ashShare, FORGE_OUT, FORGE_R, forgeGround, forgeTileOf, Ground, nearForge, type ForgeFrame } from './forge-ground';
import { forgePartsOf } from './starforge3d';
import { landmarkSpec } from './landmarks';
import { formationLook, FORM_R, pickFormation, SEA_FORM } from './formations';
import { seaKey, SEA_KINDS, seaLook, seaOnLand } from './sea3d';
import { codeAt, MAX_EXT, peekStructure, stamp, structExt, STRUCT_KINDS, STRUCT_REACH, structureOf, type RawTerrain, type Structure, type StructPlace } from './structures';

export const CHUNK = 32;
export const CHUNKS_PER_FACE = N / CHUNK;
export const SAFE_RADIUS = 6;

/** Wall (huge landmarks, 2026-12-12): the stamped footprint of a town's or castle's walls, towers and buildings (structures.ts). */
export const Tile = { Ground: 0, Road: 1, Shallows: 2, Sea: 3, Mountain: 4, Forest: 5, Flowers: 6, Sand: 7, Cliff: 8, Snow: 9, Marsh: 10, River: 11, Ford: 12, Bridge: 13, Lava: 14, Wall: 15, Quicksand: 16 } as const;
export type Tile = typeof Tile[keyof typeof Tile];
export const TILE_KINDS = 17;
/**
 * Impassable: mountains, cliffs, river water (cross at fords and bridges; design §2.5.2) and lava
 * (lava fields, 2026-12-12: pools, flows and the rivers of a lava region). Open water is crossed by boat.
 */
export const BLOCKED = new Uint8Array([0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 0, 0, 1, 1, 0]);
/** Terrain used for party navigation. The raw classes still describe what is drawn and built on. */
export function partyTile(t: number, altitude: number): number {
  if (t === Tile.River) return Tile.Ford;
  // Only the high, permanently snowy core of a range blocks a climb. Snow at lower elevations is walkable.
  if (t === Tile.Cliff || (t === Tile.Mountain && altitude < 43)) return Tile.Ground;
  return t;
}
export const WATER = new Uint8Array([0, 0, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
/** Walking speed factor per tile (design §2.5.2). */
export const TILE_SPEED = new Float32Array([1, 1, 1, 1, 1, 1, 1, 1, 1, 0.85, 0.75, 0.45, 0.45, 1, 1, 1, 0.45]);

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
/**
 * The world is laid out (home, places, camps, springs, lairs, the secret isle) on the raw elevation it
 * always had, so nothing a save knows ever moves; the ground itself has tidied coasts (coast.ts).
 * asLayout runs fn on the raw field; the planet itself is built on it too.
 */
let layoutDepth = 0;
export function asLayout<T>(fn: () => T): T { layoutDepth++; try { return fn(); } finally { layoutDepth--; } }
const rawField = (seed: number) => layoutDepth > 0 || !planets.has(seed);

/** Elevation at unit vector p. */
export function elevation(seed: number, p: V3) {
  const x = p[0] * RADIUS, y = p[1] * RADIUS, z = p[2] * RADIUS;
  // Continents scale with the planet (a handful of landmasses and oceans); bays and peninsulas at
  // ~9,000 tiles; the coastline detail stays at the 1.1 tile scale so it looks the same up close.
  const C = 2600 * SCALE;
  const cont = fbm3(seed ^ 0x1234567, x / C, y / C, z / C, 5);
  const mid = fbm3(seed ^ 0x3c3c3c, x / 9000, y / 9000, z / 9000, 3);
  const detail = fbm3(seed ^ 0x7654321, x / 170, y / 170, z / 170, 2);
  // t416u: the secret Mistveil Isle rises out of the open sea here (monsters/isle.ts; a no-op elsewhere).
  const raw = cont * 0.66 + mid * 0.18 + detail * 0.16;
  return isleLift(seed, p, rawField(seed) ? raw : isletLift(seed, p, coastline(seed, p, raw, cont, mid, true)));
}

/** Elevation without the tile-scale detail (its mean instead): cheap, for world-scale questions (land or sea, coasts). */
export function coarseElevation(seed: number, p: V3) {
  const x = p[0] * RADIUS, y = p[1] * RADIUS, z = p[2] * RADIUS, C = 2600 * SCALE;
  const cont = fbm3(seed ^ 0x1234567, x / C, y / C, z / C, 5), mid = fbm3(seed ^ 0x3c3c3c, x / 9000, y / 9000, z / 9000, 3);
  const raw = cont * 0.66 + mid * 0.18 + 0.5 * 0.16;
  return rawField(seed) ? raw : coastline(seed, p, raw, cont, mid, false);
}

export function isSeaAt(seed: number, p: V3) { return elevation(seed, p) < planet(seed).seaLevel; }

const NF = 5; // fields per lattice point: elevation, ridge, pass, trail, moisture

// ---- elevation (design §2.5.2) -------------------------------------------------------------
/** Altitude scale: tiles above sea level of the highest peaks (normalised altitude = alt / ALT_MAX). */
export const ALT_MAX = 60;
/** Altitude in tiles above sea level from the lattice fields: plateaus from elevation, ranges from the ridge field. */
/**
 * The shape of the mountain ranges and their switchback trails. Mountains-wide (Todd 2026-12-12: "make
 * the mountains bigger and the paths up the sides wider"): SHAPE, taller ranges whose flanks start
 * further out and wider trails. LAYOUT is the pass-6 shape the world's layout was made on: home (the
 * spawn), the places, the castle camps, the springs and the rivers and lakes are placed on it still, so
 * no save finds its home, its places or its camps moved or renumbered (camp ids are their order).
 */
export interface Shape {
  /** Ridge field value where a range's flank begins, its span to full height, and that height (tiles). */
  r0: number; span: number; h: number;
  /** Extra height (tiles) of a summit massif over the core; summits round off above `knee`. */
  summit: number; knee: number;
  /** Trails: corridor half-width (tiles of u), rise per leg (tiles), half-width of the band (tiles), hairpin landing (tiles of u). */
  a: number; r: number; half: number; landing: number;
  /** Extra half-width at a hairpin over its last `turnU` tiles of u, and whether the band is measured square to the leg. */
  turnW: number; turnU: number; square: boolean;
  /** Cache key. */
  key: number;
  /** Shape whose ranges decide which corridors carry a trail (keep zones: SHAPE's, so trails don't move). */
  lines?: Shape;
  /** Spurs to keep points up in a range (see Spur). */
  spurs?: Spur[];
}
/**
 * A spur (mountains-wide): a place, camp or spring that stands up in a range was reached by the LAYOUT
 * switchback in its corridor; SHAPE's legs in that corridor climb at other heights, so a level path at
 * the keep point's height h runs along the corridor (along u, on its contour) from it (u, v) to where a
 * SHAPE leg passes that height, as wide as the trail.
 */
interface Spur { fam: number; k: number; u: number; v: number; h: number }
const SPUR_V = 30, SPUR_PAD = 2.5;
/**
 * Near a spur the corridor carries its legs SPUR_CARRY tiles of v past where it would stop: a keep point
 * at the edge of a carried stretch had the stop line slice the leg beside it to one tile, a diagonal
 * stair past corners of rock no walk takes (seed 5: camp:21 shut in on its spur).
 */
const SPUR_CARRY = 8;
const nearSpur = (sh: Shape, fam: number, k: number, v: number) => !!sh.spurs && sh.spurs.some((sp) => sp.fam === fam && sp.k === k && Math.abs(v - sp.v) <= SPUR_CARRY);
export const SHAPE: Shape = { r0: 0.72, span: 0.25, h: 38, summit: 22, knee: 50, a: 16, r: 15, half: 2.5, landing: 4, turnW: 1, turnU: 5, square: true, key: 1 };
export const LAYOUT: Shape = { r0: 0.8, span: 0.17, h: 30, summit: 20, knee: Infinity, a: 10, r: 10, half: 1.45, landing: 2.5, turnW: 0, turnU: 5, square: false, key: 0 };
/** Ridge field value where a range's flank begins, and the height it adds at its crest (tiles). */
export const RANGE_R0 = SHAPE.r0, RANGE_H = SHAPE.h;
/** Ridge-field span of a range's flank, from RANGE_R0 up to where it reaches full height. */
export const RANGE_SPAN = SHAPE.span;
/** Extra height (tiles) of a range's summit massif over its core (stored altitude caps at 63.75). */
export const SUMMIT_H = SHAPE.summit;
export function altitudeOf(e: number, ridge: number, pass: number, sea: number, keep = 1, sh: Shape = SHAPE) {
  const lift = e - sea;
  if (lift <= 0) return 0;
  let h = Math.min(lift, 0.3) * 50;
  // Ranges (pass field) fade in over a band instead of switching on (mountains pass 3): the switch
  // stood whole ranges up as walkable walls 80 tiles tall at its edge. Pass 4: flanks ~10 tiles wide
  // rising RANGE_H (was ~120 tiles in ~8, clamped at 64 when stored): still cliff at 2-4 tiles per
  // tile, but with room for switchback trails (trailHeight) from the foothills to the crest.
  if (lift > 0.02 && pass > 0.42 && ridge > sh.r0) h += sh.h * band01((ridge - sh.r0) / sh.span) * band01((pass - 0.42) / 0.08) * band01((lift - 0.02) / 0.02);
  // Pass 5: the impassable core of a range (ridge > 0.9, pass > 0.5) rises into a summit massif above
  // the snow line, tallest where the pass field is high (peaks) and lower between (saddles), so a range
  // reads as one big mountain with its own snowcap rather than a carpet of peak sprites.
  // keep (summitKeep): 0 where a trail crosses the range, so it crosses at a saddle (pass 6).
  if (keep > 0 && lift > 0.025 && pass > 0.5 && ridge > 0.9) h += keep * sh.summit * band01((ridge - 0.9) / 0.1) * band01((pass - 0.5) / 0.16);
  // Mountains-wide: the tallest summits round off under the stored ceiling (63.75, quarter tiles in a
  // byte) instead of being cut flat there.
  return h > sh.knee ? sh.knee + PEAK_ROOM * Math.tanh((h - sh.knee) / PEAK_ROOM) : h;
}
const PEAK_ROOM = 13.5;
const band01 = (v: number) => { const t = v < 0 ? 0 : v > 1 ? 1 : v; return t * t * (3 - 2 * t); };

/**
 * Steepest walkable ground (tiles of rise per tile, mountains pass 3): climbs read as hills and
 * trails from the chase camera. Anything steeper is a cliff (impassable, drawn as sheer rock).
 */
export const SLOPE_MAX = 1.15;
const fs0 = new Float32Array(NF), fs1 = new Float32Array(NF);
/** Ground slope (tiles per tile) at fields f with per-tile field derivatives du, dv (central differences). */
export function slopeOf(f: ArrayLike<number>, du: ArrayLike<number>, dv: ArrayLike<number>, sea: number, sh: Shape = SHAPE) {
  const at = (o: Float32Array, a: number, b: number) => {
    for (let k = 0; k < 3; k++) o[k] = f[k] + du[k] * a + dv[k] * b;
    return altitudeOf(o[0], o[1], o[2], sea, 1, sh);
  };
  const gx = at(fs1, 0.5, 0) - at(fs0, -0.5, 0), gy = at(fs1, 0, 0.5) - at(fs0, 0, -0.5);
  slopeGi = gx; slopeGj = gy;
  return Math.hypot(gx, gy);
}
/** The gradient (along i, along j; tiles per tile) of the last slopeOf call: which way is uphill, for trailHeight. */
let slopeGi = 0, slopeGj = 0;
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
export const TRAIL_SPACING = 64, TRAIL_A = SHAPE.a, TRAIL_R = SHAPE.r, TRAIL_HALF = SHAPE.half;
/** Each leg ends in a flat landing this long (tiles of u), where it meets the next leg at one height: the hairpin. */
export const TRAIL_LANDING = SHAPE.landing;
/**
 * Mountains-wide: extra half-width at a hairpin. Near the landing the two legs of a turn run side by
 * side and share the ground between them (each tile takes its nearer leg), so each would be about
 * half as wide there; the band widens by TRAIL_TURN_W over the last TRAIL_TURN_U tiles of u before the
 * landing, and the landing itself is that wide too: room to turn.
 */
export const TRAIL_TURN_W = SHAPE.turnW, TRAIL_TURN_U = SHAPE.turnU;
const trailHalfAt = (au: number, sh: Shape) => sh.half + sh.turnW * band01((au - (sh.a - sh.landing - sh.turnU)) / sh.turnU);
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
export const inRange = (f: ArrayLike<number>, sea: number, sh: Shape = SHAPE) => f[0] - sea > 0.02 && f[2] > 0.42 && f[1] > sh.r0;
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
 * Keep zones (mountains-wide): round each place, camp, spring, lair and home the ranges keep their
 * LAYOUT shape within KEEP_IN tiles and grow to SHAPE by KEEP_OUT, so the bigger flanks never swallow
 * the ground a town or a camp stands on (they were placed on the LAYOUT ranges). Only the ranges'
 * footprint and height blend; the trails keep SHAPE's width and carry where SHAPE's do.
 */
const KEEP_IN = 10, KEEP_OUT = 36;
interface KeepNear { pts: V3[]; spurs: Spur[]; out: Shape }
const keepNear = new Map<string, KeepNear>();
const blendShape = (g: number, spurs: Spur[]): Shape => {
  const m = (a: number, b: number) => a + (b - a) * g;
  return { ...SHAPE, r0: m(LAYOUT.r0, SHAPE.r0), span: m(LAYOUT.span, SHAPE.span), h: m(LAYOUT.h, SHAPE.h), summit: m(LAYOUT.summit, SHAPE.summit), key: -1, lines: SHAPE, spurs: spurs.length ? spurs : undefined };
};
function keepPoints(seed: number, face: number, cx: number, cy: number): KeepNear {
  const key = `${seed}:${face}:${cx}:${cy}`;
  let got = keepNear.get(key);
  if (got) return got;
  const pc = tileCenter(face, cx * CHUNK + CHUNK / 2, cy * CHUNK + CHUNK / 2), reach = (KEEP_OUT + CHUNK * 0.75 + 8) / RADIUS;
  const all: V3[] = [planet(seed).spawn, ...keepClear(seed, face, cx * CHUNK, cy * CHUNK)];
  for (let y = cy - 1; y <= cy + 1; y++) for (let x = cx - 1; x <= cx + 1; x++) {
    if (x < 0 || y < 0 || x >= CHUNKS_PER_FACE || y >= CHUNKS_PER_FACE) continue;
    for (const q of placesInChunk(seed, face, x, y)) all.push(q.p);
    for (const q of campsInChunk(seed, face, x, y)) all.push(q.p);
    for (const q of springsInChunk(seed, face, x, y)) all.push(q.p);
  }
  const pts = all.filter((q) => angle(pc, q) < reach), sea = planet(seed).seaLevel, sh0 = blendShape(0, []), spurs: Spur[] = [];
  for (const q of pts) {
    const t = tileOf(q), f = tileFields(seed, t.face, t.i, t.j);
    if (!inRange(f, sea, LAYOUT)) continue;
    const h = altitudeOf(f[0], f[1], f[2], sea, summitKeep(seed, sea, f, q, sh0), sh0);
    const ax = trailAxis(seed), hemi = q[0] * ax[2][0] + q[1] * ax[2][1] + q[2] * ax[2][2] < 0 ? -1 : 1;
    for (let fam = 0; fam < TRAIL_FAMILIES; fam++) {
      const { k, u, v } = trailFrame(seed, q, fam);
      if (Math.abs(u) <= SHAPE.a - SHAPE.landing && carries(seed, sea, fam, k, v, hemi, SHAPE)) spurs.push({ fam, k, u, v, h });
    }
  }
  got = { pts, spurs, out: spurs.length ? blendShape(1, spurs) : SHAPE };
  if (keepNear.size > 20000) keepNear.clear();
  keepNear.set(key, got);
  return got;
}
/** The range shape at tile (face, i, j): SHAPE, blending back to LAYOUT near a keep point. */
export function shapeAt(seed: number, face: number, i: number, j: number): Shape {
  const kn = keepPoints(seed, face, Math.floor(i / CHUNK), Math.floor(j / CHUNK));
  if (!kn.pts.length) return SHAPE;
  const p = tileCenter(face, i, j);
  let d = Infinity;
  for (const q of kn.pts) d = Math.min(d, angle(p, q) * RADIUS);
  if (d >= KEEP_OUT) return kn.out;
  return blendShape(band01((d - KEEP_IN) / (KEEP_OUT - KEEP_IN)), kn.spurs);
}
/**
 * Whether the corridor's centre line at along-distance v (whole tiles), on hemisphere `hemi` (+1 / -1
 * along the frame's third axis; each centre line is a circle crossing both), runs across a range there
 * (1) or not (0: off the ranges, or along the ridge).
 */
function lineSample(seed: number, sea: number, fam: number, k: number, vi: number, hemi: number, sh: Shape) {
  const key = `${seed}|${fam}|${k}|${vi}|${hemi}|${sh.key}|${rawField(seed) ? 1 : 0}`;
  const got = lineCache.get(key);
  if (got !== undefined) return got;
  const ax = trailAxis(seed), e = ax[fam], g = ax[1 - fam], n = ax[2];
  const a = (k + 0.5) * TRAIL_SPACING / RADIUS, b = vi / RADIUS, c2 = 1 - a * a - b * b;
  let out = 0;
  if (c2 > 0) {
    const c = Math.sqrt(c2) * hemi;
    out = lineAt(seed, sea, fam, [a * e[0] + b * g[0] + c * n[0], a * e[1] + b * g[1] + c * n[1], a * e[2] + b * g[2] + c * n[2]], sh);
  }
  if (lineCache.size > 400_000) lineCache.clear();
  lineCache.set(key, out);
  return out;
}
/** Centre-line sample at p0 (see lineSample). */
function lineAt(seed: number, sea: number, fam: number, p0: V3, sh: Shape) {
  const t = tileOf(p0);
  const f = tileFields(seed, t.face, t.i, t.j);
  if (!inRange(f, sea, sh)) return 0;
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
function carries(seed: number, sea: number, fam: number, k: number, v: number, hemi: number, sh: Shape = SHAPE) {
  if (sh.lines) sh = sh.lines;
  // Pass 6: a few centre-line samples either way (the decision flickered off along a leg and cut it).
  const v0 = Math.floor(v);
  for (let d = -CARRY_REACH; d <= CARRY_REACH + 1; d++) if (lineSample(seed, sea, fam, k, v0 + d, hemi, sh)) return true;
  return false;
}

/**
 * How much of the summit massif (altitudeOf keep) stands at p with fields f: 1 away from the trails;
 * inside a corridor whose trail crosses the range it falls to 0 within TRAIL_A + 1.5 of the corridor's
 * centre line (the trail's own width; over SADDLE_FADE tiles), so trails cross at a saddle between summits instead of being
 * walled into the core (pass 6: the summits of pass 5 cut many trails off from the low ground).
 */
const SADDLE_FADE = 5;
export function summitKeep(seed: number, sea: number, f: ArrayLike<number>, p: V3, sh: Shape = SHAPE) {
  if (!(f[1] > 0.9 && f[2] > 0.5 && f[0] - sea > 0.025)) return 1;
  const ax = trailAxis(seed), hemi = p[0] * ax[2][0] + p[1] * ax[2][1] + p[2] * ax[2][2] < 0 ? -1 : 1;
  let keep = 1;
  for (let fam = 0; fam < TRAIL_FAMILIES; fam++) {
    const { k, u, v } = trailFrame(seed, p, fam);
    const au = Math.abs(u) - (sh.a + 1.5);
    if (au >= SADDLE_FADE || !carries(seed, sea, fam, k, v, hemi, sh)) continue;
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
export function trailHeight(seed: number, sea: number, face: number, i: number, j: number, h: number, grade: number, gi = NaN, gj = NaN, sh: Shape = SHAPE) {
  const p = tileCenter(face, i, j), ax = trailAxis(seed), hemi = p[0] * ax[2][0] + p[1] * ax[2][1] + p[2] * ax[2][2] < 0 ? -1 : 1;
  for (let fam = 0; fam < TRAIL_FAMILIES; fam++) {
    const { k, u, v } = trailFrame(seed, p, fam);
    if (Math.abs(u) > sh.a + sh.half + sh.turnW || !(carries(seed, sea, fam, k, v, hemi, sh) || nearSpur(sh, fam, k, v))) continue;
    const ua = sh.a - sh.landing, uc = u < -ua ? -ua : u > ua ? ua : u, R = sh.r;
    const phi = R * (uc + ua) / (2 * ua);
    const off = (ihash(seed ^ (0x7a11 + fam), k, 7) % 1000) / 1000 * 2 * R;
    // Across the slope the band is TRAIL_HALF tiles each side. Mountains-wide (Todd 2026-12-12: the
    // paths still need to be wider): the distance is measured square to the leg itself, |h - hc| over
    // the gradient of h - hc (the mountainside's own slope less the leg's climb along u), so a leg that
    // runs aslant the slope (a corridor oblique to the range) is as wide as one along the contours (it
    // was |h - hc| / grade: about 2.8 tiles square to a leg at 45 degrees). On near-flat ground (a
    // rounded crest, a saddle) the gradient floor keeps the band to a few tiles of u, so the top legs
    // meet over it without spreading into a blob.
    const sq = sh.square && gi === gi, rise = Math.abs(u) < ua ? R / (2 * ua) : 0;
    let ui = 0, uj = 0;
    if (sq && rise) {
      const e = ax[fam], pi = tileCenter(face, i + 1, j), pj = tileCenter(face, i, j + 1);
      ui = ((pi[0] - p[0]) * e[0] + (pi[1] - p[1]) * e[1] + (pi[2] - p[2]) * e[2]) * RADIUS;
      uj = ((pj[0] - p[0]) * e[0] + (pj[1] - p[1]) * e[1] + (pj[2] - p[2]) * e[2]) * RADIUS;
    }
    const g0 = grade < 0.2 ? 1.2 : Math.max(grade, 0.75);
    let best = Infinity, bh = NaN;
    if (sh.spurs) for (const sp of sh.spurs) {
      if (sp.fam !== fam || sp.k !== k || Math.abs(v - sp.v) > SPUR_V) continue;
      // Where a leg passes the spur's height (u along the corridor), and the level path to it.
      const x = sp.h - off, n = Math.floor(x / R), fr = x - n * R, us = (n & 1 ? R - fr : fr) * 2 * ua / R - ua;
      const pad = Math.hypot(u - sp.u, v - sp.v) < SPUR_PAD;
      if (!pad && (u < Math.min(sp.u, us) - 1 || u > Math.max(sp.u, us) + 1)) continue;
      const d = pad ? 0 : Math.abs(h - sp.h) / (sq ? Math.max(grade < 0.2 ? 0.5 : 0.75, Math.hypot(gi, gj)) : g0);
      if (d < best) { best = d; bh = sp.h; }
    }
    const n0 = Math.floor((h - off) / R);
    for (let n = n0 - 2; n <= n0 + 1; n++) {
      const hc = off + n * R + (n & 1 ? R - phi : phi);
      // Gradient of h - hc for this leg (odd legs come back down u).
      const s = n & 1 ? -rise : rise;
      const g = sq ? Math.max(grade < 0.2 ? 0.5 : 0.75, Math.hypot(gi - s * ui, gj - s * uj)) : g0;
      const d = Math.abs(h - hc) / g;
      if (d < best) { best = d; bh = hc; }
    }
    // Each tile takes its nearest leg; the rise between two tiers close together is a step of rock no
    // walk climbs (the planners refuse steps over SLOPE_MAX: path.ts), not a tile of rock.
    if (best >= trailHalfAt(Math.abs(u), sh) || bh < 1) return NaN;
    return bh;
  }
  return NaN;
}
/** The ground height of a trail tile: regraded fully on steep rock, blending to the natural height on gentle ground. */
export const trailGround = (h: number, th: number, grade: number) => h + (th - h) * band01((grade - 0.5) / 0.5);

/**
 * Snow line (tiles) at climate latitude z (-1..1 along the climate axis, climateLat), nudged by moisture:
 * above the plateaus (≤15) at most latitudes, so snow caps the ranges. Climates (Todd 2026-12-14: "the
 * Arctic tundra where everything is snow"): toward the poles it comes down to the ground, so the polar
 * lands lie under snow, with dark conifers only on the low ground at their edge.
 */
export const snowLine = (z: number, moist: number) => {
  const t = Math.max(0, Math.min(1, (Math.abs(z) - 0.8) / 0.13));
  return 40 - 16 * z * z + (moist - 0.5) * 6 - 46 * t * t * (3 - 2 * t);
};
function latticePoint(seed: number, face: number, li: number, lj: number, out: Float32Array, o: number) {
  const p = fromFace(face, li * LATTICE, lj * LATTICE);
  const x = p[0] * RADIUS, y = p[1] * RADIUS, z = p[2] * RADIUS;
  out[o] = elevation(seed, p);
  out[o + 1] = ridge3(seed ^ 0x2468ace, x / 150, y / 150, z / 150);
  out[o + 2] = fbm3(seed ^ 0x13579b, x / 700, y / 700, z / 700, 2);
  out[o + 3] = fbm3(seed ^ 0x51ed27, x / 620, y / 620, z / 620, 2);
  out[o + 4] = fbm3(seed ^ 0x9e3779, x / 320, y / 320, z / 320, 2);
}

function classify(seed: number, sea: number, f: ArrayLike<number>, ds: number, i: number, j: number, slope = 0, trail = false): Tile {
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
  if (f[4] < 0.43 && (ihash(seed ^ 0xf10, i, j) & 15) === 0) return Tile.Flowers;
  return Tile.Ground;
}

const one = new Float32Array(4 * NF);
/** Terrain of tile (face, i, j). Identical to what generateChunk produces for that tile. */
export function tileAt(seed: number, face: number, i: number, j: number): Tile {
  const t = rawTileAt(seed, face, i, j);
  const list = structsOfChunk(seed, face, Math.floor(i / CHUNK), Math.floor(j / CHUNK));
  return list.length ? stampOne(list, face, i, j, t) : t;
}
/** tileAt before the natural formations: field camps are placed on it, and the formations keep clear of them. */
export function placedTileAt(seed: number, face: number, i: number, j: number): Tile {
  const t = rawTileAt(seed, face, i, j);
  const list = placedStructsOfChunk(seed, face, Math.floor(i / CHUNK), Math.floor(j / CHUNK));
  return list.length ? stampOne(list, face, i, j, t) : t;
}
/** Terrain of tile (face, i, j) with the catalog's towns and castles stamped but not the landmarks (whose spots it decides). */
function catalogTileAt(seed: number, face: number, i: number, j: number): Tile {
  const t = rawTileAt(seed, face, i, j);
  const list = catalogStructsOfChunk(seed, face, Math.floor(i / CHUNK), Math.floor(j / CHUNK));
  return list.length ? stampOne(list, face, i, j, t) : t;
}
/** Terrain of tile (face, i, j) before any town or castle is stamped on it (structures.ts lays them out on this). */
export function rawTileAt(seed: number, face: number, i: number, j: number): Tile {
  const t = wildTileAt(seed, face, i, j);
  return onForge(seed, face, i, j) && forgeOver(seed, face, i, j, t, naturalAltitude(seed, face, i, j)) ? forgeT : t;
}
/** rawTileAt before the Starforge's own ground. */
function wildTileAt(seed: number, face: number, i: number, j: number): Tile {
  const pl = planet(seed);
  const sh = shapeAt(seed, face, i, j);   // before tileFields: a first look near a keep point samples other tiles
  const f = tileFields(seed, face, i, j);
  const p = tileCenter(face, i, j), ds = angle(p, pl.spawn) * RADIUS, sl = slopeOf(f, fdu, fdv, pl.seaLevel, sh), gi = slopeGi, gj = slopeGj;
  const base = classify(seed, pl.seaLevel, f, ds, i, j, sl, !Number.isNaN(trailAtFields(seed, pl.seaLevel, f, face, i, j, sl, gi, gj, sh)));
  if (base === Tile.Sea || base === Tile.Shallows) return inMoat(seed, p) ? Tile.Lava : base; // skip the hydrology (and its face flood) at sea
  const cx = Math.floor(i / CHUNK), cy = Math.floor(j / CHUNK);
  const moist = f[4];
  const t = landform(seed, base, f, ds, face, i, j, waterOf(seed, face, cx, cy), chunkZ(seed, face, cx, cy), keepClear(seed, face, i, j));
  let u = LAVA_FORM[t] && lavaCore(seed, face, i, j) ? volcanic(seed, t, moist, face, i, j) : t;
  if (!aridLow(aridAt(seed, face, i, j, relW))) {
    const fc = Float32Array.from(tileFields(seed, face, i, j)), d3u = fdu[3], d3v = fdv[3];
    const rng = inRange(fc, pl.seaLevel, sh), hh = altitudeOf(fc[0], fc[1], fc[2], pl.seaLevel, rng ? summitKeep(seed, pl.seaLevel, fc, p, sh) : 1, sh);
    const th = rng ? trailHeight(seed, pl.seaLevel, face, i, j, hh, sl, gi, gj, sh) : NaN;
    relief(seed, face, i, j, u, th === th ? trailGround(hh, th, sl) : hh, fc, d3u, d3v, pl.seaLevel, sh, true);
    u = relT; relRan = true;
  }
  if (QUICK_OK[u] && quickAt(seed, face, i, j)) u = Tile.Quicksand;
  return moltenSea(seed, p, u);
}

/**
 * The Molten Sea round the Starforge's isle (ember-isle.ts): every tile of its ring is lava, land and
 * water alike. Applied last, in tileAt and generateChunk.
 */
export function moltenSea(seed: number, p: V3, t: Tile): Tile {
  return inMoat(seed, p) ? Tile.Lava : t;
}

/** Terrain before water and altitude biomes (design §2.5.2): the long-range planner's coarse look at the land. */
export function baseTerrain(seed: number, p: V3): Tile {
  const t = tileOf(p), pl = planet(seed);
  return tileClass(seed, pl.seaLevel, t.face, t.i, t.j, angle(tileCenter(t.face, t.i, t.j), pl.spawn) * RADIUS, shapeAt(seed, t.face, t.i, t.j));
}
/**
 * baseTerrain on the LAYOUT ranges: where castles, wonders, lairs, places, camps and springs were placed
 * (and still are, so none moves with the mountains; mountains-wide keeps their ground walkable round
 * them: tests/mountain-wide).
 */
export function layoutTerrain(seed: number, p: V3): Tile {
  const t = tileOf(p), pl = planet(seed);
  return asLayout(() => tileClass(seed, pl.seaLevel, t.face, t.i, t.j, angle(tileCenter(t.face, t.i, t.j), pl.spawn) * RADIUS, LAYOUT));
}
/** Sea or shallows under p (as baseTerrain says, without the rest of its work). */
export function wetAt(seed: number, p: V3): boolean {
  const t = tileOf(p), pl = planet(seed), ds = angle(p, pl.spawn) * RADIUS;
  return tileFields(seed, t.face, t.i, t.j)[0] + (ds < 40 ? (40 - ds) / 40 * 0.08 : 0) < pl.seaLevel;
}

// ---- the Starforge's ground (forge-ground.ts) ----
/** Beaches this near are ash (tiles). */
const SAND_OUT = 200;
const forgeFrames = new Map<number, ForgeFrame | null>();
/** Where the Starforge stands, which way its great gate faces (the most open side) and how high its plateau lies. */
export function forgeFrame(seed: number): ForgeFrame | null {
  const hit = forgeFrames.get(seed);
  if (hit !== undefined) return hit;
  const t = forgeTileOf(seed);
  if (!t) return null;   // (the place catalog is still being made)
  const h = Math.round(Math.max(3, Math.min(12, naturalAltitude(seed, t.face, t.i, t.j))) * 4) / 4;
  let best = [1, 0], bs = -1e9;
  for (const [x, y] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
    let n = 0;
    for (let r = FORGE_OUT - 16; r <= FORGE_OUT + 80; r += 16) for (const side of [-24, 0, 24]) {
      const i = t.i + x * r - y * side, j = t.j + y * r + x * side;
      if (i < 1 || j < 1 || i >= N - 1 || j >= N - 1) continue;
      const a = naturalAltitude(seed, t.face, i, j);
      n += a > 0 ? 1 - Math.min(20, Math.abs(a - h)) / 12 : 0;
    }
    if (n > bs) { bs = n; best = [x, y]; }
  }
  const f = { face: t.face, i: t.i, j: t.j, gx: best[0], gy: best[1], h };
  if (forgeFrames.size > 8) forgeFrames.clear();
  forgeFrames.set(seed, f);
  return f;
}
const onForge = (seed: number, face: number, i: number, j: number) => {
  const f = forgeFrame(seed);
  return !!f && face === f.face && Math.abs(i - f.i) < SAND_OUT && Math.abs(j - f.j) < SAND_OUT;
};
let forgeT: Tile = Tile.Ground, forgeA = 0;
/** Lay the forge's ground over natural tile t of height h (tiles): sets forgeT and forgeA, or returns false off it. */
function forgeOver(seed: number, face: number, i: number, j: number, t: Tile, h: number): boolean {
  const f = forgeFrame(seed);
  if (!f || face !== f.face) return false;
  const u = i - f.i, v = j - f.j, g = forgeGround(u * f.gx + v * f.gy, -u * f.gy + v * f.gx), s = g.share;
  if (g.g === Ground.Natural) {
    // Its ash lies thick on the beaches round it, thinning out.
    if (t !== Tile.Sand || Math.hypot(u, v) + 22 * Math.sin(u * 0.07 + 1) * Math.sin(v * 0.09) > SAND_OUT - 24) return false;
    forgeT = Tile.Ground; forgeA = h;
    return true;
  }
  forgeA = (f.h + g.h) * s + h * (1 - s);
  forgeT = g.g === Ground.Lava ? Tile.Lava : g.g === Ground.Road ? Tile.Road : Tile.Ground;
  if (s >= 1) return true;
  // The rim: the plateau melts into the land; into a high range it is cut, and leaves a cliff.
  if (Math.abs(h - f.h) * 1.5 / (FORGE_OUT - FORGE_R) > SLOPE_MAX * 0.85) forgeT = Tile.Cliff;
  else if (g.g === Ground.Ash && t !== Tile.Sand && s < (BLOCKED[t] ? 0.7 : t === Tile.Shallows ? 0.04 : 0.35)) forgeT = t;
  return true;
}

/** Altitude (tiles) of tile (face, i, j). */
export function altitudeAt(seed: number, face: number, i: number, j: number) {
  const h = wildAltitudeAt(seed, face, i, j);
  return onForge(seed, face, i, j) && forgeOver(seed, face, i, j, Tile.Ground, h) ? forgeA : h;
}
function wildAltitudeAt(seed: number, face: number, i: number, j: number) {
  const h = naturalAltitude(seed, face, i, j);
  if (aridLow(aridAt(seed, face, i, j, relW))) return h + rollAt(seed, face, i, j);
  relRan = false;
  wildTileAt(seed, face, i, j);   // runs relief on the tile before it (sets relA) unless at sea
  return relRan ? relA + (relB ? rollAt(seed, face, Math.floor(relB.x), Math.floor(relB.y)) : rollAt(seed, face, i, j)) : h;
}
/** altitudeAt without the rolling ground: for the long-range planners, which look far past where the rivers are worked out. */
export function broadAltitudeAt(seed: number, face: number, i: number, j: number) {
  const h = wildBroadAltitudeAt(seed, face, i, j);
  return onForge(seed, face, i, j) && forgeOver(seed, face, i, j, Tile.Ground, h) ? forgeA : h;
}
function wildBroadAltitudeAt(seed: number, face: number, i: number, j: number) {
  const h = naturalAltitude(seed, face, i, j);
  if (aridLow(aridAt(seed, face, i, j, relW))) return h;
  relRan = false;
  wildTileAt(seed, face, i, j);
  return relRan ? relA : h;
}
/** altitudeAt before the canyons and buttes. */
function naturalAltitude(seed: number, face: number, i: number, j: number) {
  const sh = shapeAt(seed, face, i, j), f = tileFields(seed, face, i, j), sea = planet(seed).seaLevel;
  const h = altitudeOf(f[0], f[1], f[2], sea, summitKeep(seed, sea, f, tileCenter(face, i, j), sh), sh);
  if (!inRange(f, sea, sh)) return h;
  const sl = slopeOf(f, fdu, fdv, sea, sh), th = trailAtFields(seed, sea, f, face, i, j, sl, slopeGi, slopeGj, sh);
  return th === th ? trailGround(h, th, sl) : h;
}
/**
 * True where tile (face, i, j) is on a mountain trail (a switchback cut into a range), and the natural
 * mountainside there (grade, tiles per tile): world.ts holds the party to the path while it climbs.
 */
export function mountainTrailAt(seed: number, face: number, i: number, j: number) {
  if (onForge(seed, face, i, j) && forgeOver(seed, face, i, j, Tile.Ground, 0)) return { on: false, grade: 0 };
  const sh = shapeAt(seed, face, i, j), f = tileFields(seed, face, i, j), sea = planet(seed).seaLevel;
  if (!inRange(f, sea, sh)) return { on: false, grade: 0 };
  const sl = slopeOf(f, fdu, fdv, sea, sh), th = trailAtFields(seed, sea, f, face, i, j, sl, slopeGi, slopeGj, sh);
  return { on: th === th, grade: sl };
}
/** Natural mountainside at tile (face, i, j) before any trail regrade: height (tiles) and grade (tiles per tile), and whether it lies in a range. */
export function naturalAt(seed: number, face: number, i: number, j: number) {
  const sh = shapeAt(seed, face, i, j), f = tileFields(seed, face, i, j), sea = planet(seed).seaLevel;
  const grade = slopeOf(f, fdu, fdv, sea, sh);
  return { h: altitudeOf(f[0], f[1], f[2], sea, summitKeep(seed, sea, f, tileCenter(face, i, j), sh), sh), grade, range: inRange(f, sea, sh) };
}
/**
 * Tile class (before water and altitude biomes, as baseTerrain) and altitude (tiles, as altitudeAt)
 * of tile (face, i, j), in one pass over its fields: the long-range planner's tile-level check of a
 * crossing (route.ts) samples thousands of tiles this way, far cheaper than whole chunks.
 */
export function walkSample(seed: number, face: number, i: number, j: number, out: { tile: number; alt: number }) {
  const pl = planet(seed), sea = pl.seaLevel, sh = shapeAt(seed, face, i, j);
  const f = tileFields(seed, face, i, j), sl = slopeOf(f, fdu, fdv, sea, sh), gi = slopeGi, gj = slopeGj, p = tileCenter(face, i, j);
  const h = altitudeOf(f[0], f[1], f[2], sea, summitKeep(seed, sea, f, p, sh), sh);
  const th = inRange(f, sea, sh) ? trailHeight(seed, sea, face, i, j, h, sl, gi, gj, sh) : NaN;
  out.tile = classify(seed, sea, f, angle(p, pl.spawn) * RADIUS, i, j, sl, th === th);
  out.alt = th === th ? trailGround(h, th, sl) : h;
  if (onForge(seed, face, i, j) && forgeOver(seed, face, i, j, out.tile as Tile, out.alt)) { out.tile = forgeT; out.alt = forgeA; }
  // Towns' and castles' walls (structures.ts) as tileAt stamps them: the long route's tile-by-tile check
  // planned straight through them (seed 14: a held heading stalled at Copperwick's wall and let go).
  const list = structsOfChunk(seed, face, Math.floor(i / CHUNK), Math.floor(j / CHUNK));
  if (list.length) out.tile = stampOne(list, face, i, j, out.tile as Tile);
  return out;
}
/**
 * The ground the party really walks on at tile (face, i, j): its class and altitude (tiles) exactly as the
 * chunks have them, with the rivers, canyons, buttes, lava and structures walkSample leaves out (that one
 * must not change: places are laid out on it). A chunk at a time (~2 ms), then cached.
 */
export function groundSample(seed: number, face: number, i: number, j: number, out: { tile: number; alt: number }) {
  const cx = Math.floor(i / CHUNK), cy = Math.floor(j / CHUNK), c = chunkTerrain(seed, face, cx, cy);
  const k = (j - cy * CHUNK) * CHUNK + i - cx * CHUNK, list = structsOfChunk(seed, face, cx, cy);
  out.tile = list.length ? stampOne(list, face, i, j, c.tiles[k] as Tile) : c.tiles[k];
  out.alt = c.alt[k] / 4;
  return out;
}
/** A chunk of that ground at once: tiles, and altitudes in quarter tiles, CHUNK x CHUNK by rows of j (read only: may be the cache's own). */
export function groundChunk(seed: number, face: number, cx: number, cy: number): { tiles: Uint8Array; alt: Uint8Array } {
  const c = chunkTerrain(seed, face, cx, cy), list = structsOfChunk(seed, face, cx, cy);
  if (!list.length) return c;
  const tiles = c.tiles.slice();
  for (let k = 0; k < tiles.length; k++) tiles[k] = stampOne(list, face, cx * CHUNK + k % CHUNK, cy * CHUNK + Math.floor(k / CHUNK), tiles[k] as Tile);
  return { tiles, alt: c.alt };
}
/** Trail height for a tile with fields f at p (slope sl), NaN off the trail or outside the ranges. */
function trailAtFields(seed: number, sea: number, f: ArrayLike<number>, face: number, i: number, j: number, sl: number, gi: number, gj: number, sh: Shape = SHAPE) {
  if (!inRange(f, sea, sh)) return NaN;
  return trailHeight(seed, sea, face, i, j, altitudeOf(f[0], f[1], f[2], sea, summitKeep(seed, sea, f, tileCenter(face, i, j), sh), sh), sl, gi, gj, sh);
}

/**
 * Lattice points recently sampled by tileFields (lava fields, 2026-12-12): a pool's check classifies a
 * few hundred tiles around it, four lattice points each, nearly all shared. Pure cache, same values.
 */
const latTidy = new Map<number, Float32Array>(), latRaw = new Map<number, Float32Array>();
let latSeed = NaN;
function latticeCached(seed: number, face: number, li: number, lj: number, out: Float32Array, o: number) {
  const latCache = rawField(seed) ? latRaw : latTidy;
  if (seed !== latSeed) { latRaw.clear(); latTidy.clear(); latSeed = seed; }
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
function tileClass(seed: number, sea: number, face: number, i: number, j: number, ds: number, sh: Shape = SHAPE) {
  const f = tileFields(seed, face, i, j), sl = slopeOf(f, fdu, fdv, sea, sh), gi = slopeGi, gj = slopeGj;
  const th = inRange(f, sea, sh) ? trailAtFields(seed, sea, f, face, i, j, sl, gi, gj, sh) : NaN;
  return classify(seed, sea, f, ds, i, j, sl, th === th);
}

/** Terrain under unit vector p. */
export function terrain(seed: number, p: V3): Tile {
  const t = tileOf(p);
  return tileAt(seed, t.face, t.i, t.j);
}
const tileTerrain = terrain;

/** Hero level at a power / danger value (piecewise linear; tools/progress.ts, FF pacing): [danger, level] points. */
const LEVEL_PTS = [[0, 1], [1, 3], [2.4, 8], [4, 18], [5.5, 27], [6.85, 37], [8.61, 55], [9.5, 65], [12, 70]];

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
/**
 * Palette ids by terrain biome (palettes.ts / content.ts REGIONS order). Climates (Todd 2026-12-14:
 * "make sure we have all the climates of the Earth"): ids from Jungle on are looks of their own that
 * refine a 1.0 biome (lookAt), each keeping that biome's monster family (palettes.ts FAMILY).
 */
export const BIOME = { Plains: 0, Forest: 1, Desert: 2, Swamp: 3, Tundra: 4, Lava: 5, Coast: 6, Hills: 7, Mountains: 8, Veil: 9, Jungle: 10, RedRock: 11, Canyon: 12, Alpine: 13, ColdCoast: 14 } as const;
/** Walking speed by biome palette (deserts, swamps, snow, jungle and highlands are slow going). */
export const PALETTE_SPEED = [1, 0.92, 0.85, 0.8, 0.85, 0.88, 1, 0.92, 0.85, 0.9, 0.8, 0.9, 0.9, 0.85, 0.96];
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
/** Climate latitude at p: |sin| of the angle from the climate equator (0 equator .. 1 pole). */
export const climateLat = (seed: number, p: V3) => Math.abs(dot(p, climateAxis(seed, planet(seed).spawn)));

/** The climate at p (biomeAt and lookAt): heat, moisture and lift after home's pull (w). */
interface Climate { biome: number; heat: number; moist: number; lift: number; w: number }
function climateAt(seed: number, p: V3, spawn: V3, sea: number, elev?: number): Climate {
  const theta = angle(p, spawn), d = theta * RADIUS;
  if (d < 8000) return { biome: BIOME.Plains, heat: 0.55, moist: 0.42, lift: 0, w: 1 };
  if (theta / Math.PI > 0.94) return { biome: BIOME.Veil, heat: 0.5, moist: 0.5, lift: 0, w: 0 };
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
  const c = (biome: number): Climate => ({ biome, heat, moist, lift, w });
  if (lift < 0) return c(heat < 0.08 ? BIOME.Tundra : BIOME.Coast);
  // Volcanic fields: ridged noise inside a few broad volcanic zones (patches, not thin lines).
  if (w < 0.05 && heat > 0.35) {
    const zone = fbm3(seed ^ 0x701d, x / 150000, y / 150000, z / 150000, 2);
    if (zone > 0.64 && ridge3(seed ^ 0x701c, x / 30000, y / 30000, z / 30000) > 0.82 - (zone - 0.64) * 0.8) return c(BIOME.Lava);
  }
  if (heat < 0.1) return c(BIOME.Tundra);
  if (lift > 0.16) return c(BIOME.Mountains);
  if (lift > 0.1) return c(BIOME.Hills);
  if (lift < 0.012) return c(BIOME.Coast);
  if (heat > 0.72 && moist < 0.45) return c(BIOME.Desert);
  if (moist > 0.6 && lift < 0.05) return c(BIOME.Swamp);
  if (moist > 0.5) return c(BIOME.Forest);
  return c(BIOME.Plains);
}

/**
 * Climate biome at p: latitude and altitude set the temperature, broad noise the moisture, a rare
 * ridged field the volcanic belts. Home is plains, and the lands around it lean mild and gentle
 * (blending out over ~40,000 tiles, with a noisy edge); the far side of the world is the Veil.
 * The ten 1.0 biomes, which the place catalog, springs and landings are laid out on (lookAt refines it).
 */
export function biomeAt(seed: number, p: V3, spawn: V3, sea: number, elev?: number): number {
  return climateAt(seed, p, spawn, sea, elev).biome;
}

/**
 * The look (palette) at p (climates, Todd 2026-12-14): biomeAt, refined where the climate calls for an
 * Earth landscape of its own. Always a look of the same monster family as biomeAt (palettes.ts FAMILY),
 * so monsters, guardians, quests and the place catalog are unchanged:
 *   hot, wet forest -> tropical jungle; hot, wet swamp lowland -> jungle too;
 *   desert -> red rock buttes and mesas where a broad zone noise says so, else the dunes;
 *   hot, dry hills -> high plateau canyons; cold or temperate mountains -> snowy peaks and conifers;
 *   cool coasts and seas -> grey shingle and slate water (warm ones stay tropical turquoise).
 */
export function lookAt(seed: number, p: V3, spawn: V3, sea: number, elev?: number): number {
  return refine(seed, p, climateAt(seed, p, spawn, sea, elev));
}
const zoneNoise = (seed: number, salt: number, p: V3, scale: number) => fbm3(seed ^ salt, p[0] * RADIUS / scale, p[1] * RADIUS / scale, p[2] * RADIUS / scale, 2);
function refine(seed: number, p: V3, c: Climate): number {
  if (c.w > 0.5) return c.biome;   // the gentle lands round home keep the 1.0 looks
  switch (c.biome) {
    case BIOME.Forest: return c.heat > 0.72 ? BIOME.Jungle : BIOME.Forest;
    case BIOME.Swamp: return c.heat > 0.86 ? BIOME.Jungle : BIOME.Swamp;
    case BIOME.Desert: return c.lift > 0.055 || zoneNoise(seed, 0x2ed5, p, 60000) > 0.52 ? BIOME.RedRock : BIOME.Desert;
    case BIOME.Hills: return c.heat > CANYON_HEAT && c.moist < 0.52 ? BIOME.Canyon : BIOME.Hills;
    case BIOME.Mountains: return c.heat < 0.5 ? BIOME.Alpine : BIOME.Mountains;
    case BIOME.Coast: return c.heat < 0.42 ? BIOME.ColdCoast : BIOME.Coast;
    default: return c.biome;
  }
}
const CANYON_HEAT = 0.42;

/**
 * A second look of a region (always monotony, Todd 2026-12-14: "it's always interesting everywhere"):
 * patches some thousands of tiles across where the land turns to a neighbouring landscape of the same
 * climate (groves in the meadows, clearings in the woods, mesas in the dunes, canyons in the hills...).
 * -1: none (home, the lava fields, the Veil, the seas).
 */
function variantOf(seed: number, g: { id: number; p: V3; sea: boolean; palette: number }, c: Climate): number {
  if (g.sea || c.w > 0.35) return -1;
  const u = u01(ihash(seed ^ 0x5ab7, g.id, 3));
  switch (g.palette) {
    case BIOME.Plains: return c.heat > 0.7 && c.moist < 0.4 ? BIOME.Desert : BIOME.Forest;
    case BIOME.Forest: return c.moist > 0.56 ? BIOME.Swamp : u < 0.5 ? BIOME.Plains : BIOME.Hills;
    case BIOME.Desert: return u < 0.6 ? BIOME.RedRock : BIOME.Canyon;
    case BIOME.Swamp: return c.heat > 0.65 ? BIOME.Jungle : BIOME.Forest;
    case BIOME.Tundra: return u < 0.5 ? BIOME.Alpine : BIOME.ColdCoast;
    case BIOME.Coast: return c.heat > 0.72 && c.moist > 0.45 ? BIOME.Jungle : BIOME.Plains;
    case BIOME.Hills: return c.heat < 0.3 ? BIOME.Alpine : c.heat > 0.6 && c.moist < 0.5 ? BIOME.Canyon : u < 0.5 ? BIOME.Plains : BIOME.Forest;
    case BIOME.Mountains: return BIOME.Alpine;
    case BIOME.Jungle: return u < 0.5 ? BIOME.Swamp : BIOME.Coast;
    case BIOME.RedRock: return u < 0.5 ? BIOME.Canyon : BIOME.Desert;
    case BIOME.Canyon: return u < 0.6 ? BIOME.RedRock : BIOME.Desert;
    case BIOME.Alpine: return u < 0.5 ? BIOME.Tundra : BIOME.Forest;
    case BIOME.ColdCoast: return c.heat < 0.2 ? BIOME.Tundra : BIOME.Forest;
    default: return -1;
  }
}
/** The look at p for the Map (globe-terrain.ts): lookAt, or where a variant patch is strong the variant of the region there. */
export function mapLookAt(seed: number, p: V3, spawn: V3, sea: number, elev?: number): number {
  const look = lookAt(seed, p, spawn, sea, elev);
  if (look === BIOME.Lava || look === BIOME.Veil || (elev ?? 1) < sea || variantWeight(seed, p, spawn) < 0.5) return look;
  const v = planet(seed).regions[regionAt(seed, p)].variant ?? -1;
  return v >= 0 ? v : look;
}
/** Variant patches: noise scale (tiles), and the band of the noise that fades them in. */
const VARIANT_SCALE = 6500, VARIANT_LO = 0.5, VARIANT_HI = 0.57;
/** Share (0..1) of a region's variant look at p: noise patches, none within ~10,000 tiles of home. */
function variantWeight(seed: number, p: V3, spawn: V3) {
  const d = angle(p, spawn) * RADIUS;
  if (d < 9000) return 0;
  const v = zoneNoise(seed, 0x7a71, p, VARIANT_SCALE);
  const t = Math.max(0, Math.min(1, (v - VARIANT_LO) / (VARIANT_HI - VARIANT_LO))), near = Math.min(1, (d - 9000) / 5000);
  return t * t * (3 - 2 * t) * near * near * (3 - 2 * near);
}

// ---- planet: spawn + regions ------------------------------------------------------------
export interface Region {
  /** palette: the region's look (palettes.ts BIOMES; its monster family is familyOf(palette)). */
  id: number; p: V3; level: number; sea: boolean; palette: number; name: string; guardian: string;
  /** Climates: the look of its variant patches (variantWeight), -1 for none. */
  variant?: number;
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
  return tileClass(seed, sea, face, i, j, 1e9, LAYOUT);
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
  // Climates (2026-12-14): jungle, red rock, canyons, snowy peaks, cold coast.
  ['Jungle', 'Rainwood', 'Canopy', 'Junglewild'], ['Mesas', 'Buttes', 'Redlands', 'Monuments'],
  ['Canyons', 'Gorge', 'Chasms', 'Breaks'], ['Range', 'Rockies', 'Summits', 'Divide'],
  ['Shingle', 'Firths', 'Skerries', 'Greystrand'],
];
const SYL = ['kesh', 'vor', 'lun', 'mar', 'tir', 'osk', 'hal', 'zen', 'rua', 'bel', 'dra', 'quen', 'ith', 'sol', 'ny', 'ar'];
const SEA_WORDS = ['Sea', 'Deeps', 'Gulf', 'Expanse', 'Waters', 'Main', 'Sound', 'Abyss'];
const SEA_ADJ = ['Glass', 'Grey', 'Singing', 'Drowned', 'Pearl', 'Storm', 'Silver', 'Moonlit', 'Sunken', 'Whale', 'Amber', 'Starless'];
const SEA_BOSSES = ['Kraken Matriarch', 'Hollow Whale', 'Abyssal Leviathan', 'Tidecrown Crab', 'Storm Serpent', 'Drift Jelly Queen'];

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
    // Climates (2026-12-14): the look refines it (lookAt), the monster family stays biomeAt's.
    const cl = g.id === first ? null : climateAt(seed, g.p, spawn, seaLevel);
    g.palette = cl ? refine(seed, g.p, cl) : 0;
    g.variant = cl ? variantOf(seed, g, cl) : -1;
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
      g.guardian = REGIONS[familyOf(g.palette)].bossName;
    }
  }
  const pl: Planet = { seed, seaLevel, spawn, regions, buckets: new Map(), lairs: new Map(), castles: new Map(), wonders: new Map() };
  planets.set(seed, pl);
  return pl;
}

function candidates(pl: Planet, p: V3) {
  const t = tileOf(p);
  const bi = Math.floor(t.i / (N / BUCKETS)), bj = Math.floor(t.j / (N / BUCKETS));
  const key = (t.face * BUCKETS + bi) * BUCKETS + bj;
  let list = pl.buckets.get(key);
  if (!list) {
    const c = fromFace(t.face, (bi + 0.5) * N / BUCKETS, (bj + 0.5) * N / BUCKETS);
    // The ten nearest, nearest first (ties keep id order): one pass, not a sort of every region.
    list = [];
    const near: number[] = [];
    for (const r of pl.regions) {
      const d = dot(r.p, c);
      let k = near.length;
      while (k > 0 && near[k - 1] < d) k--;
      if (k >= 10) continue;
      near.splice(k, 0, d); list.splice(k, 0, r.id);
      if (near.length > 10) { near.pop(); list.pop(); }
    }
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

/**
 * Biome palette weights at p (regions summed per palette), strongest first, normalised to sum 1. A
 * region's variant patches (climates, variantWeight) take their share of its weight.
 */
export function paletteBlend(seed: number, p: V3) {
  const pl = planet(seed);
  const m = new Map<number, number>();
  let sum = 0, vw = -1;
  for (const { id, w } of regionWeights(seed, p)) {
    const g = pl.regions[id], pal = g.palette, alt = g.variant ?? -1;
    if (alt >= 0) {
      if (vw < 0) vw = variantWeight(seed, p, pl.spawn);
      if (vw > 0) m.set(alt, (m.get(alt) ?? 0) + w * vw);
      m.set(pal, (m.get(pal) ?? 0) + w * (1 - vw));
    } else m.set(pal, (m.get(pal) ?? 0) + w);
    sum += w;
  }
  // The Starforge has burnt the land round it to ash (forge-ground.ts), whatever the region's own look.
  const ash = nearForge(seed, p) ? ashShare(seed, p) * sum : 0;
  if (ash > 0) {
    for (const [k, w] of m) if (ash >= sum) m.delete(k); else m.set(k, w * (1 - ash / sum));
    m.set(BIOME.Lava, (m.get(BIOME.Lava) ?? 0) + ash);
  }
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
export const WONDER_BY_PAL: WonderKind[] = ['tree', 'tree', 'obelisk', 'tree', 'peak', 'volcano', 'obelisk', 'tower', 'crystal', 'tower', 'tree', 'obelisk', 'obelisk', 'peak', 'tower'];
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
  /** Heightfield frame the cell was computed on (far cells fade in from the sky, not pop in). */
  born?: number;
}
const skyOne = new Float32Array(NF);
/** Low-res heightfield cell (face, ci, cj): sampled at its lattice corner from the same fields as the tiles. */
export function skyCell(seed: number, face: number, ci: number, cj: number): SkyCell {
  const c = wildSkyCell(seed, face, ci, cj), i = ci * SKY_CELL, j = cj * SKY_CELL;
  if (onForge(seed, face, i, j) && forgeOver(seed, face, i, j, Tile.Ground, c.h)) return { ...c, h: forgeA, water: false, mountain: c.mountain && forgeT === Tile.Cliff, forest: false, snow: false };
  return c;
}
function wildSkyCell(seed: number, face: number, ci: number, cj: number): SkyCell {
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
  const cw = pb.find(b => b.pal === BIOME.Canyon)?.w ?? 0;
  if (cw >= PLATEAU_W) h += canyonFar(seed, face, ci * SKY_CELL, cj * SKY_CELL, h, cw);
  h += rollFar(seed, p, pb, skyOne, pl.seaLevel);
  const snow = h > snowLine(climateLat(seed, p), moist);
  const forest = !mountain && !snow && moist > (palA === BIOME.Lava ? 0.7 : 0.575);   // (volcanic() thins the ash fields' woods)
  if (forest) h += 4;
  return { h, water: false, mountain, forest, snow, palA, palB, mix };
}

// ---- water: flow and drainage (design §2.5.2) --------------------------------------------
/**
 * Hydro cell = 64 tiles (2x2 chunks). Rev 7: the planet is 100x larger, so drainage is flooded in blocks
 * of 128x128 cells (8,192 tiles, ~0.35 s each, a few cached): every river reaches the sea, a lake
 * outlet or the block edge.
 */
export const HC = 64;
const CELLS = N / HC;
const HBLOCK = 128;
export const RIVER_ACC = 32, LAKE_ACC = 20;
interface HydroBlock { x0: number; y0: number; w: number; h: number; alt: Float32Array; level: Float32Array; down: Int32Array; acc: Float32Array }
const hydroCache = new Map<string, HydroBlock>();
const hydroOne = new Float32Array(NF);

function hydroBlock(seed: number, face: number, bx: number, by: number): HydroBlock {
  const key = `${seed}:${face}:${bx}:${by}`;
  const hit = hydroCache.get(key);
  if (hit) { hydroCache.delete(key); hydroCache.set(key, hit); return hit; }
  const steps = hydroSteps(seed, face, bx, by);
  for (;;) { const s = steps.next(); if (s.done) return s.value; }
}
/** The making of a hydrology block in slices of a millisecond or so (the far lava asks for it frames ahead). */
function* hydroSteps(seed: number, face: number, bx: number, by: number): Generator<void, HydroBlock, void> {
  const key = `${seed}:${face}:${bx}:${by}`;
  const pl = planet(seed);
  const x0 = bx * HBLOCK, y0 = by * HBLOCK, x1 = Math.min(CELLS, x0 + HBLOCK), y1 = Math.min(CELLS, y0 + HBLOCK);
  const w = x1 - x0, h = y1 - y0, n = w * h;
  const alt = new Float32Array(n), rain = new Float32Array(n), down = new Int32Array(n), acc = new Float32Array(n);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if ((x & 31) === 0) yield;
    // Cell centre on the lattice (cell size 64 = 16 lattice steps).
    latticePoint(seed, face, (x0 + x) * (HC / LATTICE) + HC / LATTICE / 2, (y0 + y) * (HC / LATTICE) + HC / LATTICE / 2, hydroOne, 0);
    const k = y * w + x;
    // Drainage surface: the terrain altitude plus a gentle uncapped tilt with elevation, so flat plateaus
    // still drain toward the coast instead of all becoming basins.
    alt[k] = hydroOne[0] < pl.seaLevel ? -1 : altitudeOf(hydroOne[0], hydroOne[1], hydroOne[2], pl.seaLevel, 1, LAYOUT) + (hydroOne[0] - pl.seaLevel) * 12;   // rivers and lakes stay where they were (LAYOUT)
    rain[k] = (0.5 + hydroOne[4]) * (HC / CHUNK) ** 2; // catchment in chunk-cell units
  }
  // Priority flood (design §2.5.2): fill depressions from the outlets inward, so every land cell drains
  // to the sea or off the face edge. down: -2 = sea, -3 = face edge; level = filled surface (> alt in lakes).
  const level = new Float32Array(n), closed = new Uint8Array(n);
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
    if (alt[k] < 0) { down[k] = -2; level[k] = -1; closed[k] = 1; push(k); }
    else if (x === 0 || y === 0 || x === w - 1 || y === h - 1) { down[k] = -3; level[k] = alt[k]; closed[k] = 1; push(k); }
  }
  let popped = 0;
  while (heap.length) {
    if ((++popped & 1023) === 0) yield;
    const c = pop(), cx = c % w, cy = (c - cx) / w;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const xx = cx + dx, yy = cy + dy;
      if ((!dx && !dy) || xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
      const kk = yy * w + xx;
      if (closed[kk]) continue;
      closed[kk] = 1;
      level[kk] = Math.max(alt[kk], level[c] + 1e-3);
      down[kk] = c;
      push(kk);
    }
  }
  // Drainage: high to low on the filled surface, each cell passes its catchment downstream.
  yield;
  const order = Array.from({ length: n }, (_, k) => k).filter(k => alt[k] >= 0).sort((a, b) => level[b] - level[a] || a - b);
  for (const k of order) {
    acc[k] += rain[k];
    if (down[k] >= 0 && alt[down[k]] >= 0) acc[down[k]] += acc[k];
  }
  const blk = { x0, y0, w, h, alt, level, down, acc };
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
}
/** Hydrology of cell (face, ci, cj): altitude, catchment and the downstream cell (from its own block). */
export function hydroCell(seed: number, face: number, ci: number, cj: number): HydroCell {
  const b = hydroBlock(seed, face, Math.floor(ci / HBLOCK), Math.floor(cj / HBLOCK));
  const k = (cj - b.y0) * b.w + (ci - b.x0);
  const d = b.down[k];
  return {
    alt: b.alt[k], level: b.level[k], acc: b.acc[k], sea: d === -2, basin: d !== -2 && b.level[k] - b.alt[k] > LAKE_DEPTH,
    down: d >= 0 ? { ci: b.x0 + d % b.w, cj: b.y0 + Math.floor(d / b.w) } : null,
  };
}

interface WaterFeatures {
  rivers: { ax: number; ay: number; bx: number; by: number; w: number; ford: boolean }[];
  /** lv: the lake's flat water level (tiles), the lowest ground of its basin. */
  lakes: { x: number; y: number; r: number; lv: number }[];
  deltas: { x: number; y: number; r: number }[];
}
const waterCache = new Map<string, WaterFeatures>();
/** Rivers, lakes and deltas that can touch chunk (cx, cy): features of the 3x3 hydro cells around it, in face tile coords. */
function waterOf(seed: number, face: number, cx: number, cy: number): WaterFeatures {
  const key = `${seed}:${face}:${cx}:${cy}`;
  const hit = waterCache.get(key);
  if (hit) return hit;
  const out: WaterFeatures = { rivers: [], lakes: [], deltas: [] };
  const mid = (c: number) => c * HC + HC / 2;
  const hi = Math.floor((cx * CHUNK + CHUNK / 2) / HC), hj = Math.floor((cy * CHUNK + CHUNK / 2) / HC);
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    const ci = hi + dx, cj = hj + dy;
    if (ci < 0 || cj < 0 || ci >= CELLS || cj >= CELLS) continue;
    const c = hydroCell(seed, face, ci, cj);
    if (c.sea || c.alt < 0) continue;
    // Lakes fill depressions; their outflow continues as a river below.
    if (c.basin && c.acc >= LAKE_ACC) {
      const x = mid(ci), y = mid(cj), r = Math.min(14, 4 + 1.5 * Math.sqrt(c.acc - LAKE_ACC));
      let lv = layoutAlt(seed, face, x, y);
      for (let a = 0; a < 8; a++) lv = Math.min(lv, layoutAlt(seed, face, x + Math.cos(a * Math.PI / 4) * r * 0.8, y + Math.sin(a * Math.PI / 4) * r * 0.8));
      out.lakes.push({ x, y, r, lv });
    }
    if (c.acc < RIVER_ACC || !c.down) continue;
    const w = Math.min(4, 1 + 0.9 * Math.log2(c.acc / RIVER_ACC));
    const down = hydroCell(seed, face, c.down.ci, c.down.cj);
    out.rivers.push({ ax: mid(ci), ay: mid(cj), bx: mid(c.down.ci), by: mid(c.down.cj), w, ford: w < 3 });
    if (down.sea) out.deltas.push({ x: (mid(ci) + mid(c.down.ci)) / 2, y: (mid(cj) + mid(c.down.cj)) / 2, r: 4 + w * 3 });
  }
  waterCache.set(key, out);
  while (waterCache.size > 512) waterCache.delete(waterCache.keys().next().value!);
  return out;
}

/**
 * Todd 2026-12-13: "water on the side of a mountain". Lakes were drawn at each tile's own ground height,
 * so a lake sloped with the land and, where mountains-wide's bigger flanks reach out over a lake laid out on
 * the LAYOUT ranges (hydroBlock), it was drawn up the mountainside. A lake has a level now (the lowest
 * LAYOUT ground of its basin): it lies flat there (Chunk.wl, drawn by ground3d) and ends where the ground
 * rises more than LAKE_BANK above it. Rivers still follow the ground (rapids and falls down a flank). The
 * walk's altitudes (alt) are unchanged.
 */
const LAKE_BANK = 1.5;
function layoutAlt(seed: number, face: number, x: number, y: number) {
  const i = Math.max(0, Math.min(N - 1, Math.floor(x))), j = Math.max(0, Math.min(N - 1, Math.floor(y)));
  const f = tileFields(seed, face, i, j), sea = planet(seed).seaLevel;
  return f[0] < sea ? 0 : altitudeOf(f[0], f[1], f[2], sea, 1, LAYOUT);
}
/** The water level (tiles) of the lake tile landform() last returned, NaN for any other tile. */
let landWater = NaN;
/** Chunk.wl where a tile has no water level of its own. */
export const NO_LEVEL = 255;

/** Climate latitude used for the snow line: climateLat at the chunk centre (constant per chunk, so tiles and chunks agree). */
const chunkZ = (seed: number, face: number, cx: number, cy: number) => climateLat(seed, fromFace(face, cx * CHUNK + CHUNK / 2, cy * CHUNK + CHUNK / 2));

/** Smooth 2D value noise on face tile coordinates (river meanders). */
function vn2(seed: number, x: number, y: number) {
  const xi = Math.floor(x), yi = Math.floor(y), u = x - xi, v = y - yi;
  const su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v);
  const a = u01(ihash(seed, xi, yi)), b = u01(ihash(seed, xi + 1, yi)), c = u01(ihash(seed, xi, yi + 1)), d = u01(ihash(seed, xi + 1, yi + 1));
  return (a + (b - a) * su) * (1 - sv) + (c + (d - c) * su) * sv;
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
    keepCache.set(bk, list);
  }
  return list;
}

/**
 * Water and altitude biomes over the base tile (design §2.5.2): lakes, rivers (fords, bridges, wide
 * rivers as open water), deltas, snow above the snow line and marsh on wet lowland.
 */
function landform(seed: number, base: Tile, f: ArrayLike<number>, ds: number, face: number, i: number, j: number, wf: WaterFeatures, z: number, keep: V3[]): Tile {
  landWater = NaN;
  if (base === Tile.Sea || base === Tile.Shallows) return base;
  const alt = altitudeOf(f[0], f[1], f[2], planet(seed).seaLevel);
  let clear = ds < 12;
  if (!clear && (wf.rivers.length || wf.lakes.length || wf.deltas.length)) {
    const p = tileCenter(face, i, j);
    for (const q of keep) if (angle(p, q) * RADIUS < 3.5) { clear = true; break; }
  }
  if (!clear && base !== Tile.Mountain) {
    const x = i + 0.5 + (vn2(seed ^ 0x51, i / 28, j / 28) - 0.5) * 14, y = j + 0.5 + (vn2(seed ^ 0x52, i / 28, j / 28) - 0.5) * 14;
    for (const l of wf.lakes) {
      const r = l.r * (0.8 + 0.4 * vn2(seed ^ 0x1a, i / 6, j / 6));
      if ((x - l.x) ** 2 + (y - l.y) ** 2 < r * r) {
        // The shore: ground more than LAKE_BANK above the water is dry land (a flank of the wider ranges
        // rising out of the lake, Todd 2026-12-13), not water drawn up its side.
        if (altitudeOf(f[0], f[1], f[2], planet(seed).seaLevel, 1, shapeAt(seed, face, i, j)) - l.lv > LAKE_BANK) continue;
        landWater = l.lv; return Tile.Shallows;
      }
    }
    for (const rv of wf.rivers) {
      const vx = rv.bx - rv.ax, vy = rv.by - rv.ay, L2 = vx * vx + vy * vy;
      const t = Math.max(0, Math.min(1, ((x - rv.ax) * vx + (y - rv.ay) * vy) / L2));
      const dx = x - (rv.ax + vx * t), dy = y - (rv.ay + vy * t);
      // At least 0.75 wide each side so a thin diagonal river leaves no corner gaps to slip through.
      if (dx * dx + dy * dy < Math.max(0.75, rv.w / 2) ** 2) {
        if (rv.w >= 3) return Tile.Shallows;
        if (base === Tile.Road) return Tile.Bridge;
        if (rv.ford && t > 0.35 && t < 0.65) return Tile.Ford;
        return Tile.River;
      }
    }
    if (base !== Tile.Cliff && base !== Tile.Road) for (const d of wf.deltas) {
      if ((x - d.x) ** 2 + (y - d.y) ** 2 < d.r * d.r) return alt < 1 ? Tile.Sand : Tile.Marsh;
    }
  }
  if ((base === Tile.Ground || base === Tile.Flowers || base === Tile.Forest) && alt > snowLine(z, f[4])) return Tile.Snow;
  if ((base === Tile.Ground || base === Tile.Flowers) && alt < 3 && f[4] > 0.56 && !clear) return Tile.Marsh;
  return base;
}

// ---- lava fields (Todd 2026-12-12: "I'm in the lava fields but there's no lava") ------------
// Inside a lava region (BIOME.Lava, away from its blend band) the land is volcanic:
//   - its rivers run with lava (Tile.Lava where Tile.River was: the same tiles, so exactly as
//     impassable as before; fords and bridges stay the crossings, fords drawn as cooled crust);
//   - lava lakes, pools, winding flows and small vents lie on the open ground, crowded in eruptive zones
//     with bare ash between (poolShape: from the airship the old one-per-cell pools, all alike in the
//     middle of their cells, stood in rows and columns, Todd 2026-12-27). Each is a blob (a bent capsule
//     with a noisy edge) that is kept only where it can never cut anything off: every tile within
//     POOL_MARGIN of it is open, flat, walkable ground (no road, water, river, ford, cliff, mountain,
//     range flank or other pool), no catalog place, lair, camp or spring is within POOL_PLACE_CLEAR
//     tiles, and no ground in its box is enclosed (flood-fill check). So any walk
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
/** Pool candidates: at most one per POOL_CELL x POOL_CELL tiles of face coordinates, anywhere in its cell. */
export const POOL_CELL = 26;
/** Open, flat, walkable ground kept all round a pool (tiles). */
export const POOL_MARGIN = 4;
/** A pool's lava reaches at most this far from its middle (under a cell, and two pools' under two cells). */
const POOL_REACH = 22;
/** No pool within this many tiles of a place, lair, camp or spring (castles are ~19 tiles across). */
export const POOL_PLACE_CLEAR = 34;
/** Steepest step between neighbouring tiles of a pool and its ring (tiles of height). */
const POOL_FLAT = 0.6;
/** Lava palette weight that counts as the core of a lava region. */
export const LAVA_CORE = 0.98;
/** The blend grid of generateChunk (every 8 tiles): lava weight sampled there and shared. */
const LAVA_G = 8;
const lavaW = new Map<number, number>();
const poolCache = new Map<number, Pool | null>();
/** Candidates that won their ground from their neighbours (poolPick), and those only looked at from afar (poolLikely). */
const pickCache = new Map<number, Pool | null>(), likelyCache = new Map<number, boolean>();
let lavaSeed = NaN;
function lavaCaches(seed: number) {
  if (seed !== lavaSeed) { lavaW.clear(); poolCache.clear(); pickCache.clear(); likelyCache.clear(); lavaSeed = seed; }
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

interface Pool { x: number; y: number; ax: number; ay: number; half: number; r: number; /** sideways bend of a flow: tiles, per tile along it, phase */ bend: number; turn: number; ph: number; ext: number; salt: number; /** higher ground claim wins (poolPick) */ rank: number }
/** How volcanic the ground is here, 0..1: eruptive zones a hundred tiles or two across, bare ash between. */
const vigor = (seed: number, x: number, y: number) => vn2(seed ^ 0x1a7b1, x / 62, y / 62) * 0.55 + vn2(seed ^ 0x1a7b2, x / 170, y / 170) * 0.45;
/** The candidate pool of cell (ci, cj): a lake, a round pool, a winding flow or a small vent, or null (none there). */
function poolShape(seed: number, face: number, ci: number, cj: number): Pool | null {
  const h = ihash(seed ^ 0x1a7a5, face * 40000 + ci, cj), u = (a: number, b: number) => u01(ihash(h, a, b));
  // Anywhere in the cell, so no row or column of cells shows.
  const x = (ci + u(19, 4)) * POOL_CELL, y = (cj + u(23, 6)) * POOL_CELL, v = vigor(seed, x, y);
  if (u01(h) >= (v - 0.2) * 4) return null;
  const kind = u(7, 3), a = u(11, 5) * Math.PI, big = u(13, 1), wide = u(17, 2);
  let half: number, r: number, bend = 0, turn = 0;
  if (v < 0.38 || kind < 0.16) { half = big * 1.5; r = 1.5 + wide * 1.3; }                       // a vent
  else if (kind < 0.64) {                                                                          // a flow
    half = 6 + big * 9; r = 1.7 + wide * 1.5;
    turn = (1.4 + u(29, 7) * 1.8) / half; bend = Math.min(5, 1.1 / turn) * (0.5 + 0.5 * u(31, 8));
  } else if (kind < 0.84 || v < 0.46) { half = big * 3; r = 2.8 + wide * 2.4; }                    // a pool
  else { half = 2 + big * 5; r = 4.5 + wide * 4.5; turn = 1.6 / half; bend = Math.min(3, 0.8 / turn) * u(31, 8); }   // a lake
  const ext = Math.min(POOL_REACH, half + r * 1.2 + bend + 0.75);
  return { x, y, ax: Math.cos(a), ay: Math.sin(a), half, r, bend, turn, ph: u(37, 9) * Math.PI * 2, ext, salt: h & 0xffffff, rank: r + u(41, 2) };
}
/** Sideways offset of a flow's spine t tiles along it (0 at its middle). */
const spineOff = (pl: Pool, t: number) => pl.bend ? pl.bend * (Math.sin(t * pl.turn + pl.ph) - Math.sin(pl.ph)) * 0.5 : 0;
/**
 * Is face point (px, py) inside pool pl? A capsule round a spine whose radius varies with the
 * direction from the spine only (never with the distance), so the blob has no holes: every point
 * outside it leaves along its own ray. A flow's bend shears the capsule sideways, which opens none.
 */
function inPool(seed: number, pl: Pool, px: number, py: number) {
  const dx = px - pl.x, dy = py - pl.y;
  if (dx * dx + dy * dy > pl.ext * pl.ext) return false;
  const al = dx * pl.ax + dy * pl.ay, ac = dy * pl.ax - dx * pl.ay - spineOff(pl, al);
  const t = al < -pl.half ? -pl.half : al > pl.half ? pl.half : al, ea = al - t;
  const d2 = ea * ea + ac * ac;
  if (d2 > (pl.r * 1.2) ** 2) return false;
  const d = Math.sqrt(d2) || 1;
  const taper = pl.half > 0 ? 1 - 0.3 * (t / pl.half) ** 2 : 1;
  // Noise along the spine and around it (the unit direction), not out along the ray; broader on a lake.
  const g = 1.3 * Math.max(1, pl.r / 4);
  const rr = pl.r * taper * (0.8 + 0.4 * vn2(seed ^ pl.salt, t / 2.2 + ea / d * g + 50, ac / d * g + 50));
  return d2 < rr * rr;
}
/** Do two candidates come closer than the open ring each needs? Their spines, a point every few tiles. */
function poolsClash(a: Pool, b: Pool) {
  const gap = (a.r + b.r) * 1.2 + POOL_MARGIN + 3;
  if (Math.hypot(a.x - b.x, a.y - b.y) > a.ext + b.ext + POOL_MARGIN + 3) return false;
  const na = Math.ceil(a.half / 2), nb = Math.ceil(b.half / 2);
  for (let m = -na; m <= na; m++) {
    const t = na ? a.half * m / na : 0, s = spineOff(a, t), x = a.x + a.ax * t - a.ay * s, y = a.y + a.ay * t + a.ax * s;
    for (let k = -nb; k <= nb; k++) {
      const t2 = nb ? b.half * k / nb : 0, s2 = spineOff(b, t2), ex = b.x + b.ax * t2 - b.ay * s2 - x, ey = b.y + b.ay * t2 + b.ax * s2 - y;
      if (ex * ex + ey * ey < gap * gap) return true;
    }
  }
  return false;
}
const poolKey = (face: number, ci: number, cj: number) => (face * 40000 + ci) * 40000 + cj;
/** The candidate of cell (ci, cj) unless a bigger one near by claims its ground (so no pool's ring holds another's lava). */
function poolPick(seed: number, face: number, ci: number, cj: number): Pool | null {
  lavaCaches(seed);
  if (ci < 0 || cj < 0 || ci * POOL_CELL >= N || cj * POOL_CELL >= N) return null;
  const key = poolKey(face, ci, cj), hit = pickCache.get(key);
  if (hit !== undefined) return hit;
  let pl = poolShape(seed, face, ci, cj);
  for (let dy = -2; dy <= 2 && pl; dy++) for (let dx = -2; dx <= 2; dx++) {
    if (!dx && !dy) continue;
    const o = poolShape(seed, face, ci + dx, cj + dy);
    if (o && (o.rank > pl.rank || (o.rank === pl.rank && o.salt > pl.salt)) && poolsClash(pl, o)) { pl = null; break; }
  }
  if (pickCache.size >= 16384) pickCache.clear();
  pickCache.set(key, pl);
  return pl;
}
/**
 * The pool of cell (ci, cj) if it is kept (see the section comment): the ring check, the places,
 * camps and springs around, and a flood fill that every non-lava tile of the box reaches the box's
 * edge. Cached per cell.
 */
function poolAt(seed: number, face: number, ci: number, cj: number): Pool | null {
  let pl = poolPick(seed, face, ci, cj);
  if (!pl) return null;
  const key = poolKey(face, ci, cj), hit = poolCache.get(key);
  if (hit !== undefined) return hit;
  if (!poolOk(seed, face, pl)) pl = null;
  if (poolCache.size >= 16384) poolCache.clear();
  poolCache.set(key, pl);
  return pl;
}
/** Is the pool of this cell there, as far as a look from afar tells? The full check's answer once it is known. */
function poolLikely(seed: number, face: number, ci: number, cj: number, pl: Pool) {
  const key = poolKey(face, ci, cj), sure = poolCache.get(key);
  if (sure !== undefined) return !!sure;
  let ok = likelyCache.get(key);
  if (ok === undefined) {
    ok = poolOk(seed, face, pl, true);
    if (likelyCache.size >= 16384) likelyCache.clear();
    likelyCache.set(key, ok);
  }
  return ok;
}
/** The full check; `quick`: only the places round it and a few tiles of its ring (for the far view). */
function poolOk(seed: number, face: number, pl: Pool, quick = false) {
  const R = pl.ext + POOL_MARGIN + 1;
  const i0 = Math.floor(pl.x - R), i1 = Math.floor(pl.x + R), j0 = Math.floor(pl.y - R), j1 = Math.floor(pl.y + R);
  if (i0 < 1 || j0 < 1 || i1 > N - 2 || j1 > N - 2) return false;
  const mi = Math.floor(pl.x), mj = Math.floor(pl.y);
  if (!lavaCore(seed, face, mi, mj)) return false;
  // Places (towns, castles, dungeons, landmarks...), camps, springs and lairs keep their ground.
  // A walled place's streets run out past its walls (structures.ts): the pool and its ring stay clear of
  // all the ground its layout may cover (STRUCT_REACH), as they do of roads (seed 11, Thistlerest City).
  const pc = tileCenter(face, mi, mj), clear = (pl.ext + POOL_PLACE_CLEAR) / RADIUS, wall = Math.max(clear, (pl.ext + POOL_MARGIN + STRUCT_REACH) / RADIUS);
  const reach = Math.max(pl.ext + POOL_PLACE_CLEAR, pl.ext + POOL_MARGIN + STRUCT_REACH) + 2;
  for (let cy = Math.floor((pl.y - reach) / CHUNK); cy <= Math.floor((pl.y + reach) / CHUNK); cy++) {
    for (let cx = Math.floor((pl.x - reach) / CHUNK); cx <= Math.floor((pl.x + reach) / CHUNK); cx++) {
      for (const q of placesInChunk(seed, face, cx, cy)) if (angle(pc, q.p) < (STRUCT_KINDS.has(q.kind) ? wall : clear)) return false;
      for (const q of campsInChunk(seed, face, cx, cy)) if (angle(pc, q.p) < clear) return false;
      for (const q of springsInChunk(seed, face, cx, cy)) if (angle(pc, q.p) < clear) return false;
    }
  }
  for (const q of keepClear(seed, face, mi, mj)) if (angle(pc, q) < clear) return false;
  // The pool and its ring: open, flat, walkable ground only, classified exactly as tileAt does (before
  // lava); a few probe tiles first, so most refused candidates stop early.
  const pln = planet(seed), sea = pln.seaLevel, w = i1 - i0 + 1, hgt = j1 - j0 + 1;
  const alt = new Float32Array(w * hgt), lava = new Uint8Array(w * hgt), done = new Uint8Array(w * hgt);
  const blob = new Uint8Array(w * hgt), ring = new Uint8Array(w * hgt);
  const per = new Map<number, [WaterFeatures, number, V3[]]>();
  /** Classify tile (i, j) of the box: false if it may not be in a pool's box. */
  const look = (i: number, j: number) => {
    const k = (j - j0) * w + (i - i0);
    if (done[k]) return true;
    done[k] = 1;
    const sh = shapeAt(seed, face, i, j);
    const f = tileFields(seed, face, i, j);
    if (f[0] - sea < BEACH + 0.004) return false;
    const sl = slopeOf(f, fdu, fdv, sea, sh), gi = slopeGi, gj = slopeGj, rng = inRange(f, sea, sh);
    const hh = rng ? altitudeOf(f[0], f[1], f[2], sea, summitKeep(seed, sea, f, tileCenter(face, i, j), sh), sh) : altitudeOf(f[0], f[1], f[2], sea, 1, sh);
    const th = rng ? trailHeight(seed, sea, face, i, j, hh, sl, gi, gj, sh) : NaN;
    const cx = Math.floor(i / CHUNK), cy = Math.floor(j / CHUNK), ck = cy * 65536 + cx;
    let c = per.get(ck);
    if (!c) { c = [waterOf(seed, face, cx, cy), chunkZ(seed, face, cx, cy), keepClear(seed, face, cx * CHUNK, cy * CHUNK)]; per.set(ck, c); }
    const t = landform(seed, classify(seed, sea, f, 1e9, i, j, sl, th === th), f, 1e9, face, i, j, c[0], c[1], c[2]);
    if (!RING_OK[t]) return false;
    alt[k] = th === th ? trailGround(hh, th, sl) : hh;
    if (blob[k] && LAVA_FORM[t] && lavaCore(seed, face, i, j)) lava[k] = 1;
    return true;
  };
  if (!look(mi, mj)) return false;
  const nt = Math.ceil(pl.half / 5);
  for (let a = -nt; a <= nt; a++) for (let side = -1; side <= 1; side += 2) {
    // Along both banks, and round the two ends.
    const t = nt ? pl.half * a / nt : 0, o = side * (pl.r + POOL_MARGIN), s = spineOff(pl, t) + o;
    if (!look(Math.floor(pl.x + pl.ax * t - pl.ay * s), Math.floor(pl.y + pl.ay * t + pl.ax * s))) return false;
    if (a === 0) {
      const e = side * (pl.half + pl.r + POOL_MARGIN - 1), q = spineOff(pl, e);
      const ei = Math.floor(pl.x + pl.ax * e - pl.ay * q), ej = Math.floor(pl.y + pl.ay * e + pl.ax * q);
      if (ei >= i0 && ei <= i1 && ej >= j0 && ej <= j1 && !look(ei, ej)) return false;
    }
  }
  if (quick) return true;
  const M = POOL_MARGIN, M2 = (M + 0.5) ** 2;
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    if (!inPool(seed, pl, i + 0.5, j + 0.5)) continue;
    const k = (j - j0) * w + (i - i0);
    blob[k] = 1;
    for (let dy = -M; dy <= M; dy++) for (let dx = -M; dx <= M; dx++) if (dx * dx + dy * dy <= M2) ring[k + dy * w + dx] = 1;
  }
  done.fill(0);   // the probes were read before the blob was known
  let any = false;
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const k = (j - j0) * w + (i - i0);
    if (!ring[k]) continue;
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
/** Is tile (i, j) of a lava core in a kept pool? */
function inAnyPool(seed: number, face: number, i: number, j: number) {
  const ci = Math.floor(i / POOL_CELL), cj = Math.floor(j / POOL_CELL);
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    const pl = poolPick(seed, face, ci + dx, cj + dy);
    if (pl && inPool(seed, pl, i + 0.5, j + 0.5) && poolAt(seed, face, ci + dx, cj + dy)) return true;
  }
  return false;
}
/**
 * Volcanic form of tile (face, i, j) of type t (after landform) in a lava region's core: rivers run
 * with lava, the dead woods thin into ash, and kept pools are lava. `moist` is the tile's moisture field.
 */
function volcanic(seed: number, t: Tile, moist: number, face: number, i: number, j: number): Tile {
  if (t === Tile.River) return Tile.Lava;
  if (inAnyPool(seed, face, i, j)) return Tile.Lava;
  if ((t === Tile.Forest && moist < 0.7) || t === Tile.Flowers) return Tile.Ground;   // no flowers in the ash
  return t;
}
/** Is tile (face, i, j) lava from a pool or flow (not a lava river)? For tests and the Map. */
export function lavaPoolAt(seed: number, face: number, i: number, j: number) {
  return lavaCore(seed, face, i, j) && inAnyPool(seed, face, i, j);
}

/** Side of a far lava block (tiles): one hydro cell, so one waterOf serves it. */
export const LAVA_BLOCK = HC;
/** Lava of a block of ground as seen from afar: 1 per lava tile. `guess`: pools in it not fully checked yet. */
export interface LavaBlock { mask: Uint8Array; any: boolean; guess: number[] }
/**
 * Where the lava of block (bx, by) of a face lies, without generating its chunks (Todd 2026-12-27: from the
 * airship the lava stopped at the chart's edge): the same pools, lava rivers and Molten Sea as the tiles.
 * Pools no chunk has checked are looked at quickly (poolLikely) and listed in `guess`.
 */
export function lavaBlock(seed: number, face: number, bx: number, by: number): LavaBlock {
  const steps = lavaBlockSteps(seed, face, bx, by);
  for (;;) { const s = steps.next(); if (s.done) return s.value; }
}
/** lavaBlock in slices (a pool, a few rows of river each), to spread over frames. */
export function* lavaBlockSteps(seed: number, face: number, bx: number, by: number): Generator<void, LavaBlock, void> {
  lavaCaches(seed);
  const B = LAVA_BLOCK, x0 = bx * B, y0 = by * B, mask = new Uint8Array(B * B), out: LavaBlock = { mask, any: false, guess: [] };
  const set = (i: number, j: number) => { mask[(j - y0) * B + i - x0] = 1; out.any = true; };
  const mid = tileCenter(face, x0 + B / 2, y0 + B / 2);
  if (nearMoat(seed, mid, B)) for (let j = y0; j < y0 + B; j++) for (let i = x0; i < x0 + B; i++) if (inMoat(seed, tileCenter(face, i, j))) set(i, j);
  if (nearForge(seed, mid)) for (let j = y0; j < y0 + B; j++) for (let i = x0; i < x0 + B; i++) if (onForge(seed, face, i, j) && forgeOver(seed, face, i, j, Tile.Ground, forgeFrame(seed)!.h) && forgeT === Tile.Lava) set(i, j);
  let core = false;
  for (let gj = 0; gj <= B && !core; gj += LAVA_G * 2) for (let gi = 0; gi <= B; gi += LAVA_G * 2) if (lavaWeightAt(seed, face, (x0 + gi) / LAVA_G, (y0 + gj) / LAVA_G) >= LAVA_CORE) { core = true; break; }
  if (!core) return out;
  // The hydrology everything below reads (rivers, and the ground under the pools) first, a slice at a time:
  // a block of it takes a third of a second. The pools' rings reach a cell past the block, waterOf one more.
  for (const cj of [by - 2, by + 2]) for (const ci of [bx - 2, bx + 2]) {
    const i = Math.max(0, Math.min(CELLS - 1, ci)), j = Math.max(0, Math.min(CELLS - 1, cj));
    if (!hydroReady(seed, face, i, j)) yield* hydroSteps(seed, face, Math.floor(i / HBLOCK), Math.floor(j / HBLOCK));
  }
  const c0 = Math.floor((x0 - POOL_REACH) / POOL_CELL), c1 = Math.floor((x0 + B + POOL_REACH) / POOL_CELL), d0 = Math.floor((y0 - POOL_REACH) / POOL_CELL), d1 = Math.floor((y0 + B + POOL_REACH) / POOL_CELL);
  for (let cj = d0; cj <= d1; cj++) for (let ci = c0; ci <= c1; ci++) {
    yield;
    const pl = poolPick(seed, face, ci, cj);
    if (!pl || pl.x + pl.ext < x0 || pl.x - pl.ext > x0 + B || pl.y + pl.ext < y0 || pl.y - pl.ext > y0 + B || !poolLikely(seed, face, ci, cj, pl)) continue;
    const key = poolKey(face, ci, cj);
    if (!poolCache.has(key)) out.guess.push(key);
    for (let j = Math.max(y0, Math.floor(pl.y - pl.ext)); j < Math.min(y0 + B, pl.y + pl.ext); j++) for (let i = Math.max(x0, Math.floor(pl.x - pl.ext)); i < Math.min(x0 + B, pl.x + pl.ext); i++) {
      if (inPool(seed, pl, i + 0.5, j + 0.5) && lavaCore(seed, face, i, j)) set(i, j);
    }
  }
  // Lava rivers, as landform draws them: wandering, open water where they are wide or run through a lake, cold at the fords.
  const wf = waterOf(seed, face, Math.floor(x0 / CHUNK), Math.floor(y0 / CHUNK));
  if (wf.rivers.some(r => r.w < 3)) for (let j = y0; j < y0 + B; j++) for (let i = x0; i < x0 + B; i++) {
    if (i === x0 && (j & 7) === 0) yield;
    const x = i + 0.5 + (vn2(seed ^ 0x51, i / 28, j / 28) - 0.5) * 14, y = j + 0.5 + (vn2(seed ^ 0x52, i / 28, j / 28) - 0.5) * 14;
    if (wf.lakes.some(l => (x - l.x) ** 2 + (y - l.y) ** 2 < (l.r * (0.8 + 0.4 * vn2(seed ^ 0x1a, i / 6, j / 6))) ** 2)) continue;
    for (const rv of wf.rivers) {
      const vx = rv.bx - rv.ax, vy = rv.by - rv.ay, t = Math.max(0, Math.min(1, ((x - rv.ax) * vx + (y - rv.ay) * vy) / (vx * vx + vy * vy)));
      if ((x - rv.ax - vx * t) ** 2 + (y - rv.ay - vy * t) ** 2 >= Math.max(0.75, rv.w / 2) ** 2) continue;
      if (rv.w < 3 && !(rv.ford && t > 0.35 && t < 0.65) && lavaCore(seed, face, i, j)) set(i, j);
      break;
    }
  }
  return out;
}
/** Has a chunk's full check refused a pool this block guessed at? Then it is to be made again. */
export function lavaBlockStale(seed: number, b: LavaBlock) {
  if (!b.guess.length || seed !== lavaSeed) return false;
  let left = 0;
  for (const key of b.guess) { const v = poolCache.get(key); if (v === null) return true; if (v === undefined) b.guess[left++] = key; }
  b.guess.length = left;
  return false;
}

// ---- climates: canyons and red rock (Todd 2026-12-14: "the Grand Canyon, the tall red rocks in Arizona") ----
// Two landforms laid over the tiles after landform (like rivers and lava pools: in tileAt, altitudeAt and
// generateChunk, never in baseTerrain / walkSample, which places, camps and springs are laid out on):
//   canyons (the Sunscar Canyons look): the land is lifted into a plateau and cut by canyons along the
//     contour lines of a slow noise, CANYON_H tiles each side of the middle line: stepped walls of banded
//     rock (cliff where a step is steeper than SLOPE_MAX) between flat terraces, a sandy floor and a river.
//     Crossings: along the lines of a second noise (every ~CROSS_SCALE tiles along a canyon) and wherever
//     a road crosses, the walls give way to a smooth ramp down to a ford and up the far side (no steeper
//     than RAMP_GRADE), so a walk is never cut off for long (as a river's fords). No canyon is cut into the
//     ranges, lakes, or within reach of a place, camp, spring, lair or home (canyonKeeps).
//   buttes (the Redstone Mesas look, a few in the canyons and dunes): towers of rock rising sheer from the
//     flats, one candidate per BUTTE_CELL tiles: spires, buttes and broad flat-topped mesas. As lava pools,
//     a butte is kept only where it can never cut anything off: its footprint is star-shaped (no pocket in
//     it) and all ground within BUTTE_MARGIN of it is open, near-flat and walkable (no road, water or
//     rock), away from every place. So any walk that met one goes round it.
/** Grid (tiles) of the arid look weights (generateChunk's blend grid, as LAVA_G). */
const ARID_G = 8;
const aridW = new Map<number, Float32Array>();
let aridSeed = NaN;
function aridCaches(seed: number) {
  if (seed !== aridSeed) { aridW.clear(); canyonLat.clear(); canyonKeepCache.clear(); butteCache.clear(); rollCache.clear(); quickCache.clear(); aridSeed = seed; }
}
/** Canyon, red rock and desert weights of a palette blend, then (LOOK_N long) its hill and dune heights and quicksand weight (rolling ground, below). */
function aridOf(bl: Iterable<{ pal: number; w: number }>, out: Float32Array) {
  out.fill(0);
  for (const b of bl) {
    if (b.pal === BIOME.Canyon) out[0] = b.w; else if (b.pal === BIOME.RedRock) out[1] = b.w; else if (b.pal === BIOME.Desert) out[2] = b.w;
    if (out.length > 3) { out[3] += b.w * ROLL_HILL[b.pal]; out[4] += b.w * ROLL_DUNE[b.pal]; if (b.pal === BIOME.Desert || b.pal === BIOME.Swamp) out[5] += b.w; }
  }
  return out;
}
function aridGrid(seed: number, face: number, gi: number, gj: number) {
  aridCaches(seed);
  const key = (face * 131072 + gi) * 131072 + gj;
  let v = aridW.get(key);
  if (!v) {
    v = aridOf(paletteBlend(seed, fromFace(face, gi * ARID_G, gj * ARID_G)), new Float32Array(LOOK_N));
    if (aridW.size >= 65536) aridW.clear();
    aridW.set(key, v);
  }
  return v;
}
/** Canyon, red rock and desert look weights (0..1) at tile (face, i, j): bilinear over the grid. */
export function aridAt(seed: number, face: number, i: number, j: number, out = new Float32Array(3)) {
  const x = (i + 0.5) / ARID_G, y = (j + 0.5) / ARID_G, gi = Math.floor(x), gj = Math.floor(y), u = x - gi, v = y - gj;
  const a = aridGrid(seed, face, gi, gj), b = aridGrid(seed, face, gi + 1, gj), c = aridGrid(seed, face, gi, gj + 1), d = aridGrid(seed, face, gi + 1, gj + 1);
  for (let k = 0; k < 3; k++) out[k] = (a[k] * (1 - u) + b[k] * u) * (1 - v) + (c[k] * (1 - u) + d[k] * u) * v;
  return out;
}
/** Canyon look weight that starts the plateau's lift, and that starts the canyons. */
const PLATEAU_W = 0.2, CANYON_W = 0.5;
/** Butte chance per cell by look weight: red rock, canyons, dunes. */
const BUTTE_DENS = [0.18, 0.72, 0.1];
const aridLow = (w: ArrayLike<number>) => w[0] < PLATEAU_W && w[0] * BUTTE_DENS[0] + w[1] * BUTTE_DENS[1] + w[2] * BUTTE_DENS[2] < 0.01;

/** Canyon lines: noise scale of the canyons' middle lines and of the crossing lines (tiles). */
const CANYON_SCALE = 460, CROSS_SCALE = 80;
/** Half-width (tiles) of a canyon, its greatest depth and the lift of its plateau (tiles). */
export const CANYON_H = 15, CANYON_D = 17, CANYON_UP = 12;
/** A crossing's ramp: fully ramped within CROSS_CORE tiles of its line, back to the walls over CROSS_BLEND more. */
const CROSS_CORE = 7, CROSS_BLEND = 7;
/** The ramp runs from the floor (s = RAMP_S0) to past the rim (s = RAMP_S1): no steeper than CANYON_D / ((RAMP_S1 - RAMP_S0) CANYON_H). */
const RAMP_S0 = 0.1, RAMP_S1 = 1.6;
export const RAMP_GRADE = CANYON_D / ((RAMP_S1 - RAMP_S0) * CANYON_H);
/** The stepped wall: depth share P at s (0 middle .. 1 rim): floor, a wall, a terrace, a wall, a terrace, a wall. */
const STEP_S = [0, 0.26, 0.34, 0.58, 0.65, 0.86, 0.94], STEP_P = [1, 1, 0.64, 0.58, 0.3, 0.25, 0];
function stepProfile(s: number) {
  if (s >= STEP_S[STEP_S.length - 1]) return 0;
  for (let k = 1; k < STEP_S.length; k++) if (s < STEP_S[k]) return STEP_P[k - 1] + (STEP_P[k] - STEP_P[k - 1]) * (s - STEP_S[k - 1]) / (STEP_S[k] - STEP_S[k - 1]);
  return 0;
}
const rampProfile = (s: number) => Math.max(0, Math.min(1, (RAMP_S1 - s) / (RAMP_S1 - RAMP_S0)));
const canyonLat = new Map<number, Float32Array>();
/** Canyon and crossing noise at lattice point (li, lj) of a face (cached). */
function canyonLattice(seed: number, face: number, li: number, lj: number) {
  const key = (face * 262144 + li) * 262144 + lj;
  let v = canyonLat.get(key);
  if (!v) {
    const p = fromFace(face, li * LATTICE, lj * LATTICE), x = p[0] * RADIUS, y = p[1] * RADIUS, z = p[2] * RADIUS;
    v = Float32Array.of(fbm3(seed ^ 0xca70, x / CANYON_SCALE, y / CANYON_SCALE, z / CANYON_SCALE, 2), fbm3(seed ^ 0xca71, x / CROSS_SCALE, y / CROSS_SCALE, z / CROSS_SCALE, 2));
    if (canyonLat.size >= 32768) canyonLat.clear();
    canyonLat.set(key, v);
  }
  return v;
}
/** The last canyonDepth: s (0 middle .. 1 rim) and the crossing share (0 walls .. 1 ramp). */
let cyS = 0, cyK = 0;
/**
 * Depth (tiles) of the canyon cut at tile (face, i, j), at most `dmax` deep; roadK (0..1) forces a ramp
 * where a road crosses. Distances from the lines are the noise's offset from 0.5 over its gradient (tiles).
 */
function canyonDepth(seed: number, face: number, i: number, j: number, dmax: number, roadK: number) {
  const li = Math.floor(i / LATTICE), lj = Math.floor(j / LATTICE);
  const A = canyonLattice(seed, face, li, lj), B = canyonLattice(seed, face, li + 1, lj), C = canyonLattice(seed, face, li, lj + 1), D = canyonLattice(seed, face, li + 1, lj + 1);
  const u = (i + 0.5 - li * LATTICE) / LATTICE, v = (j + 0.5 - lj * LATTICE) / LATTICE;
  const dist = (k: number) => {
    const val = (A[k] * (1 - u) + B[k] * u) * (1 - v) + (C[k] * (1 - u) + D[k] * u) * v;
    const gu = ((B[k] - A[k]) * (1 - v) + (D[k] - C[k]) * v) / LATTICE, gv = ((C[k] - A[k]) * (1 - u) + (D[k] - B[k]) * u) / LATTICE;
    return Math.abs(val - 0.5) / Math.max(1e-5, Math.hypot(gu, gv));
  };
  const s = dist(0) / CANYON_H;
  cyS = s; cyK = 0;
  if (s >= RAMP_S1) return 0;
  const kx = Math.max(roadK, 1 - band01((dist(1) - CROSS_CORE) / CROSS_BLEND)), ps = stepProfile(s);
  cyK = kx;
  return dmax * (ps + (rampProfile(s) - ps) * kx);
}
/** Places, camps, springs, lairs and home near a chunk, with the radius (tiles) a canyon keeps from each. */
const canyonKeepCache = new Map<number, [V3, number][]>();
const KEEP_FADE = 16;
function canyonKeeps(seed: number, face: number, cx: number, cy: number) {
  aridCaches(seed);
  const key = (face * CHUNKS_PER_FACE + cx) * CHUNKS_PER_FACE + cy;
  let out = canyonKeepCache.get(key);
  if (out) return out;
  out = [];
  const pc = tileCenter(face, cx * CHUNK + CHUNK / 2, cy * CHUNK + CHUNK / 2), list = out;
  const add = (q: V3, r: number) => { if (angle(pc, q) * RADIUS < r + KEEP_FADE + CHUNK) list.push([q, r]); };
  add(planet(seed).spawn, 40);
  for (const q of keepClear(seed, face, cx * CHUNK, cy * CHUNK)) add(q, 24);
  for (let y = cy - 3; y <= cy + 3; y++) for (let x = cx - 3; x <= cx + 3; x++) {
    if (x < 0 || y < 0 || x >= CHUNKS_PER_FACE || y >= CHUNKS_PER_FACE) continue;
    // A walled place's layout reaches past its walls (structures.ts): its whole raster stays uncut.
    for (const q of placesInChunk(seed, face, x, y)) add(q.p, STRUCT_KINDS.has(q.kind) ? structExt(q) + 32 : 24);
    if (Math.abs(x - cx) > 2 || Math.abs(y - cy) > 2) continue;
    for (const q of campsInChunk(seed, face, x, y)) add(q.p, 24);
    for (const q of springsInChunk(seed, face, x, y)) add(q.p, 24);
  }
  if (canyonKeepCache.size >= 4096) canyonKeepCache.clear();
  canyonKeepCache.set(key, out);
  return out;
}
/** 0 within a keep radius of a place (canyonKeeps), 1 from KEEP_FADE tiles beyond it. */
function keepFade(seed: number, face: number, i: number, j: number) {
  const ks = canyonKeeps(seed, face, Math.floor(i / CHUNK), Math.floor(j / CHUNK));
  if (!ks.length) return 1;
  const p = tileCenter(face, i, j);
  let d = Infinity;
  for (const [q, r] of ks) d = Math.min(d, angle(p, q) * RADIUS - r);
  return band01(d / KEEP_FADE);
}

/** relief()'s result: the tile, its altitude (tiles) and the plateau's lift there (lakes lie that much higher). */
let relT: Tile = Tile.Ground, relA = 0, relUp = 0, relRan = false;
/** The butte the last relief() tile belongs to: its flat top is lifted by the rolling ground at its middle. */
let relB: Butte | null = null;
const relW = new Float32Array(3);
/**
 * Canyons and buttes over tile (face, i, j) of type t (after landform) and altitude h (trails regraded),
 * fields f (d3u, d3v: the road field's per-tile derivatives), range shape sh. `buttes`: also stand the
 * buttes (false while a butte checks its own ground). Sets relT, relA, relUp.
 */
function relief(seed: number, face: number, i: number, j: number, t: Tile, h: number, f: ArrayLike<number>, d3u: number, d3v: number, sea: number, sh: Shape, buttes: boolean) {
  const w = aridAt(seed, face, i, j, relW), w0 = w[0], w1 = w[1], w2 = w[2], f3 = f[3], ranged = inRange(f, sea, sh);
  let rt = t, ra = h, up = 0;
  relB = null;
  // Red rock and canyon country is dry: no closed forest (its few trees are flora.ts props).
  if (rt === Tile.Forest && w0 + w1 > 0.45) rt = Tile.Ground;
  if (w0 >= PLATEAU_W) {
    // The high plateau: lifted with the canyon look's weight (less on the high ranges, under the ceiling).
    up = CANYON_UP * band01((w0 - PLATEAU_W) / 0.5) * (1 - band01((h - 30) / 25));
    ra = h + up;
    const strength = w0 > CANYON_W && !WATER[t] && !ranged ? band01((w0 - CANYON_W) / 0.3) * (1 - band01((h - 11) / 5)) : 0;
    const dmax = strength > 0 ? Math.min(CANYON_D, h + up - 1.5) * strength * keepFade(seed, face, i, j) : 0;
    if (dmax > 0.5) {
      const roadK = 1 - band01((Math.abs(f3 - 0.5) / Math.max(1e-5, Math.hypot(d3u, d3v)) - 3) / 4);
      const ex = canyonDepth(seed, face, i + 1, j, dmax, roadK) - canyonDepth(seed, face, i - 1, j, dmax, roadK);
      const ey = canyonDepth(seed, face, i, j + 1, dmax, roadK) - canyonDepth(seed, face, i, j - 1, dmax, roadK);
      const dc = canyonDepth(seed, face, i, j, dmax, roadK), s = cyS, kx = cyK;
      if (dc > 0) {
        ra = h + up - dc;
        if (t === Tile.River || t === Tile.Ford || t === Tile.Bridge) { /* a river runs on down the walls */ }
        else if (Math.hypot(ex, ey) / 2 > SLOPE_MAX) rt = Tile.Cliff;
        else if (s < 0.05 && dmax > 4) rt = t === Tile.Road ? Tile.Bridge : kx > 0.5 ? Tile.Ford : Tile.River;
        else if (t !== Tile.Road && dc > 2) rt = s < STEP_S[1] ? Tile.Sand : Tile.Ground;
      }
    }
  }
  if (buttes && !aridLow(w) && !BLOCKED[rt] && !WATER[rt]) {
    const b = butteAt(seed, face, i, j, w0 * BUTTE_DENS[0] + w1 * BUTTE_DENS[1] + w2 * BUTTE_DENS[2]);
    if (b && inButte(seed, b, i + 0.5, j + 0.5)) { rt = Tile.Cliff; ra = b.top; relB = b; }
  }
  relT = rt; relA = ra; relUp = up;
}

/** Butte candidates: one per BUTTE_CELL x BUTTE_CELL tiles of face coordinates. */
export const BUTTE_CELL = 36;
/** Open, near-flat, walkable ground kept all round a butte (tiles), and its steepest step there. */
export const BUTTE_MARGIN = 3;
const BUTTE_FLAT = 0.9;
/** No butte within this many tiles of a place, camp, spring or lair. */
const BUTTE_PLACE_CLEAR = 30;
/** Ground a butte's ring may hold: open walkable land (sand too: the desert flats). */
const BUTTE_RING = new Uint8Array(TILE_KINDS);
for (const t of [Tile.Ground, Tile.Flowers, Tile.Forest, Tile.Marsh, Tile.Snow, Tile.Sand]) BUTTE_RING[t] = 1;
interface Butte { x: number; y: number; r: number; ext: number; h: number; salt: number; top: number }
const butteCache = new Map<number, Butte | null>();
/** The kept butte of tile (face, i, j)'s cell, or null; `dens` the chance a cell holds one (its look). */
function butteAt(seed: number, face: number, i: number, j: number, dens: number): Butte | null {
  aridCaches(seed);
  const ci = Math.floor(i / BUTTE_CELL), cj = Math.floor(j / BUTTE_CELL), key = (face * 40000 + ci) * 40000 + cj;
  const hit = butteCache.get(key);
  if (hit !== undefined) return hit;
  // The chance is the look's at the cell's middle (not at this tile), so every tile of a cell agrees.
  const mid = aridAt(seed, face, ci * BUTTE_CELL + BUTTE_CELL / 2, cj * BUTTE_CELL + BUTTE_CELL / 2, new Float32Array(3));
  void dens;
  const d = mid[0] * BUTTE_DENS[0] + mid[1] * BUTTE_DENS[1] + mid[2] * BUTTE_DENS[2];
  let b = butteShape(seed, face, ci, cj, d);
  if (b) { const top = butteTop(seed, face, b); b = top === top ? { ...b, top } : null; }
  if (butteCache.size >= 16384) butteCache.clear();
  butteCache.set(key, b);
  return b;
}
/** Cell (ci, cj)'s candidate: a spire, a butte or a mesa, or null. */
function butteShape(seed: number, face: number, ci: number, cj: number, dens: number): Butte | null {
  const h = ihash(seed ^ 0xb077e, face * 40000 + ci, cj);
  if (u01(h) >= dens) return null;
  const kind = u01(ihash(h, 3, 9)), a = u01(ihash(h, 5, 1)), b = u01(ihash(h, 7, 2));
  // Spires and hoodoos: thin and tall; buttes; mesas: broad, flat-topped and lower.
  const r = kind < 0.3 ? 1.1 + a * 0.9 : kind < 0.72 ? 2.6 + a * 2 : 5 + a * 4;
  const ht = kind < 0.3 ? 11 + b * 11 : kind < 0.72 ? 10 + b * 10 : 7 + b * 7;
  // Extent at most BUTTE_CELL / 2 - 6: with the middle's jitter of 3 a butte stays 3 tiles inside its cell.
  const x = ci * BUTTE_CELL + BUTTE_CELL / 2 + (u01(ihash(h, 11, 4)) - 0.5) * 6, y = cj * BUTTE_CELL + BUTTE_CELL / 2 + (u01(ihash(h, 13, 6)) - 0.5) * 6;
  return { x, y, r, ext: r * 1.15 + 0.75, h: ht, salt: h & 0xffffff, top: 0 };
}
/** Is face point (px, py) inside butte b? Star-shaped: the radius varies with the direction only, so no pocket. */
function inButte(seed: number, b: Butte, px: number, py: number) {
  const dx = px - b.x, dy = py - b.y, d2 = dx * dx + dy * dy;
  if (d2 > b.ext * b.ext) return false;
  const d = Math.sqrt(d2) || 1;
  const rr = b.r * (0.85 + 0.3 * vn2(seed ^ b.salt, dx / d * 1.4 + 50, dy / d * 1.4 + 50));
  return d2 < rr * rr;
}
/** Tile and altitude of a tile before any butte (relief without buttes), for a butte's checks. */
let ptT: Tile = Tile.Ground, ptA = 0;
function preTile(seed: number, face: number, i: number, j: number, per: Map<number, [WaterFeatures, number, V3[]]>) {
  const pl = planet(seed), sea = pl.seaLevel;
  const sh = shapeAt(seed, face, i, j);
  const f = tileFields(seed, face, i, j), d3u = fdu[3], d3v = fdv[3];
  const sl = slopeOf(f, fdu, fdv, sea, sh), gi = slopeGi, gj = slopeGj, rng = inRange(f, sea, sh), p = tileCenter(face, i, j);
  const hh = altitudeOf(f[0], f[1], f[2], sea, rng ? summitKeep(seed, sea, f, p, sh) : 1, sh);
  const th = rng ? trailHeight(seed, sea, face, i, j, hh, sl, gi, gj, sh) : NaN;
  const cx = Math.floor(i / CHUNK), cy = Math.floor(j / CHUNK), ck = cy * 65536 + cx;
  let c = per.get(ck);
  if (!c) { c = [waterOf(seed, face, cx, cy), chunkZ(seed, face, cx, cy), keepClear(seed, face, cx * CHUNK, cy * CHUNK)]; per.set(ck, c); }
  const ds = angle(p, pl.spawn) * RADIUS;
  const t = landform(seed, classify(seed, sea, f, ds, i, j, sl, th === th), f, ds, face, i, j, c[0], c[1], c[2]);
  relief(seed, face, i, j, t, th === th ? trailGround(hh, th, sl) : hh, f, d3u, d3v, sea, sh, false);
  ptT = relT; ptA = relA;
}
/**
 * The flat top (tiles) of butte b if it is kept (see the section comment), else NaN: no place, camp,
 * spring or lair near, and every tile of its box within its extent plus BUTTE_MARGIN open, walkable and
 * near-flat ground.
 */
function butteTop(seed: number, face: number, b: Butte) {
  const R = b.ext + BUTTE_MARGIN;
  const i0 = Math.floor(b.x - R), i1 = Math.floor(b.x + R), j0 = Math.floor(b.y - R), j1 = Math.floor(b.y + R);
  if (i0 < 1 || j0 < 1 || i1 > N - 2 || j1 > N - 2) return NaN;
  const mi = Math.floor(b.x), mj = Math.floor(b.y), pc = tileCenter(face, mi, mj);
  const clear = (b.ext + BUTTE_PLACE_CLEAR) / RADIUS, wall = Math.max(clear, (b.ext + BUTTE_MARGIN + STRUCT_REACH) / RADIUS);
  const reach = Math.max(b.ext + BUTTE_PLACE_CLEAR, b.ext + BUTTE_MARGIN + STRUCT_REACH) + 2;
  for (let cy = Math.floor((b.y - reach) / CHUNK); cy <= Math.floor((b.y + reach) / CHUNK); cy++) {
    for (let cx = Math.floor((b.x - reach) / CHUNK); cx <= Math.floor((b.x + reach) / CHUNK); cx++) {
      for (const q of placesInChunk(seed, face, cx, cy)) if (angle(pc, q.p) < (STRUCT_KINDS.has(q.kind) ? wall : clear)) return NaN;
      for (const q of campsInChunk(seed, face, cx, cy)) if (angle(pc, q.p) < clear) return NaN;
      for (const q of springsInChunk(seed, face, cx, cy)) if (angle(pc, q.p) < clear) return NaN;
    }
  }
  for (const q of keepClear(seed, face, mi, mj)) if (angle(pc, q) < clear) return NaN;
  if (angle(pc, planet(seed).spawn) * RADIUS < 60) return NaN;
  const w = i1 - i0 + 1, hgt = j1 - j0 + 1, alt = new Float32Array(w * hgt), done = new Uint8Array(w * hgt);
  const per = new Map<number, [WaterFeatures, number, V3[]]>(), R2 = (R + 1) * (R + 1);
  let top = 0;
  const look = (i: number, j: number) => {
    const k = (j - j0) * w + (i - i0);
    if (done[k]) return true;
    done[k] = 1;
    preTile(seed, face, i, j, per);
    if (!BUTTE_RING[ptT]) return false;
    alt[k] = ptA;
    if (inButte(seed, b, i + 0.5, j + 0.5)) top = Math.max(top, ptA);
    return true;
  };
  // A few probe tiles first, so most refused candidates stop early.
  if (!look(mi, mj)) return NaN;
  for (let a = 0; a < 12; a++) if (!look(Math.floor(b.x + Math.cos(a * Math.PI / 6) * R), Math.floor(b.y + Math.sin(a * Math.PI / 6) * R))) return NaN;
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const dx = i + 0.5 - b.x, dy = j + 0.5 - b.y;
    if (dx * dx + dy * dy <= R2 && !look(i, j)) return NaN;
  }
  for (let y = 0; y < hgt; y++) for (let x = 0; x < w; x++) {
    const k = y * w + x;
    if (!done[k]) continue;
    if (x > 0 && done[k - 1] && Math.abs(alt[k] - alt[k - 1]) > BUTTE_FLAT) return NaN;
    if (y > 0 && done[k - w] && Math.abs(alt[k] - alt[k - w]) > BUTTE_FLAT) return NaN;
  }
  return Math.min(63, top + b.h);
}
/** Is tile (face, i, j) part of a butte (red rock), for tests and tools? */
export function butteTileAt(seed: number, face: number, i: number, j: number) {
  const w = aridAt(seed, face, i, j);
  if (aridLow(w)) return false;
  const b = butteAt(seed, face, i, j, 0);
  return !!b && inButte(seed, b, i + 0.5, j + 0.5);
}
/** Canyon cut (tiles) of the stepped walls at p: the far field (skyCell), without crossings or keep zones. */
function canyonFar(seed: number, face: number, i: number, j: number, h: number, w0: number) {
  const up = w0 >= PLATEAU_W ? CANYON_UP * band01((w0 - PLATEAU_W) / 0.5) * (1 - band01((h - 30) / 25)) : 0;
  if (w0 <= CANYON_W || h > 16) return up;
  const dmax = Math.min(CANYON_D, h + up - 1.5) * band01((w0 - CANYON_W) / 0.3) * (1 - band01((h - 11) / 5));
  return dmax > 0.5 ? up - canyonDepth(seed, face, i, j, dmax, 0) : up;
}

// ---- chunks ------------------------------------------------------------------------------
// ---- rolling ground (Todd 2026-12-24: "Make the landscape more interesting ... valleys, quicksand, hills, deserts") ----
// Between the ranges the land was nearly flat. A gentle relief is added to the altitude only, never to the
// tile classes, so no place, camp, road, river or saved spot moves:
//   hills: rounded, tens of tiles across, highest in the steppe and the high country;
//   valleys: the hills fall away toward every river and lake, so the water runs along valley floors;
//   dunes: long crests across the desert with a gentle windward and a steeper lee side.
// It fades to nothing at the coast, on the ranges (their trails keep their heights), and round every
// place, camp, spring, formation and home. It only ever adds height, and its slopes stay walkable
// (tests/landscape.test.ts). Worked out on the terrain lattice, so a tile and its chunk agree.
/** Hill and dune heights (tiles) per biome palette (BIOME order). */
const ROLL_HILL = [10, 9, 0, 0, 8, 0, 4, 15, 13, 9, 9, 0, 0, 13, 8];
const ROLL_DUNE = [0, 0, 8, 0, 1.5, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
/** Look weights kept per blend-grid point (aridOf). */
const LOOK_N = 6;
/** Distance (tiles) over which the hills rise from a place's or a formation's level ground. */
const ROLL_FADE = 26;
const rollCache = new Map<number, number>();
const HILL_SCALE = 95, DUNE_LEN = 46;
/** Hill and dune shape (0..1 each) at p. */
const hillShape = (seed: number, p: V3) => band01((fbm3(seed ^ 0x4111, p[0] * RADIUS / HILL_SCALE, p[1] * RADIUS / HILL_SCALE, p[2] * RADIUS / HILL_SCALE, 2) - 0.36) / 0.26);
function duneShape(seed: number, p: V3) {
  const x = p[0] * RADIUS, y = p[1] * RADIUS, z = p[2] * RADIUS;
  // The wind blows along a fixed slanted axis; the noise bends the crests and breaks them up.
  const s = (x * 0.62 + y * 0.48 + z * 0.62) / DUNE_LEN + 3 * fbm3(seed ^ 0xd00e, x / 150, y / 150, z / 150, 2), t = s - Math.floor(s);
  const w = t < 0.62 ? band01(t / 0.62) : 1 - band01((t - 0.62) / 0.38);
  return w * (0.35 + 0.65 * band01((fbm3(seed ^ 0xd00f, x / 90, y / 90, z / 90, 2) - 0.32) / 0.3));
}
/** How much of the relief the land carries by its fields: none at the coast or on a range. */
const rollLand = (f: ArrayLike<number>, sea: number) => band01((f[0] - sea - 0.012) / 0.035) * (1 - band01((f[1] - 0.5) / 0.2) * band01((f[2] - 0.34) / 0.07));
const rollF = new Float32Array(NF);
function rollPoint(seed: number, face: number, li: number, lj: number) {
  aridCaches(seed);
  const key = (face * 262144 + li) * 262144 + lj, hit = rollCache.get(key);
  if (hit !== undefined) return hit;
  let h = 0;
  const i = li * LATTICE, j = lj * LATTICE, gi = Math.floor(i / ARID_G), gj = Math.floor(j / ARID_G), u = i / ARID_G - gi, v = j / ARID_G - gj;
  const a = aridGrid(seed, face, gi, gj), b = u ? aridGrid(seed, face, gi + 1, gj) : a, c = v ? aridGrid(seed, face, gi, gj + 1) : a, d = u && v ? aridGrid(seed, face, gi + 1, gj + 1) : u ? b : c;
  const look = (k: number) => (a[k] * (1 - u) + b[k] * u) * (1 - v) + (c[k] * (1 - u) + d[k] * u) * v;
  const hill = look(3), dune = look(4);
  if (hill + dune > 0.05) {
    latticeCached(seed, face, li, lj, rollF, 0);
    let k = rollLand(rollF, planet(seed).seaLevel);
    if (k > 0) k *= rollOpen(seed, face, i, j);
    if (k > 0) {
      const p = fromFace(face, i, j);
      h = k * ((hill > 0.05 ? hill * hillShape(seed, p) : 0) + (dune > 0.05 ? dune * duneShape(seed, p) : 0));
    }
  }
  if (rollCache.size >= 65536) rollCache.clear();
  rollCache.set(key, h);
  return h;
}
/** Tiles from face point (i, j) to the nearest kept ground of a place, camp, spring, lair or home (canyonKeeps), less its radius. */
function keepDist(seed: number, face: number, i: number, j: number) {
  const a = Math.min(N - 1, i), b = Math.min(N - 1, j), p = tileCenter(face, a, b);
  let d = Infinity;
  for (const [q, r] of canyonKeeps(seed, face, Math.floor(a / CHUNK), Math.floor(b / CHUNK))) d = Math.min(d, angle(p, q) * RADIUS - r);
  return d;
}
/** 0 at places, water, formations and quicksand, 1 out in the open. */
function rollOpen(seed: number, face: number, i: number, j: number) {
  let k = band01(keepDist(seed, face, i, j) / ROLL_FADE);
  if (!k) return 0;
  const cx = Math.min(CHUNKS_PER_FACE - 1, Math.floor(i / CHUNK)), cy = Math.min(CHUNKS_PER_FACE - 1, Math.floor(j / CHUNK));
  for (let y = cy - 1; y <= cy + 1; y++) for (let x = cx - 1; x <= cx + 1; x++) {
    const s = formSpot(seed, face, x, y);
    if (s) k *= band01((Math.hypot(i - s.i, j - s.j) - FORM_R + 4) / ROLL_FADE);
  }
  const qi = Math.floor(i / QUICK_CELL), qj = Math.floor(j / QUICK_CELL);
  for (let y = qj - 1; y <= qj + 1; y++) for (let x = qi - 1; x <= qi + 1; x++) {
    const q = quickPool(seed, face, x, y);
    if (q) k *= band01((Math.hypot(i - q.x, j - q.y) - q.ext - 1) / 14);
  }
  // The valleys: as landform() lays the water, its meanders included.
  const wf = waterOf(seed, face, cx, cy);
  const x = i + (vn2(seed ^ 0x51, i / 28, j / 28) - 0.5) * 14, y = j + (vn2(seed ^ 0x52, i / 28, j / 28) - 0.5) * 14;
  let d = Infinity;
  for (const l of wf.lakes) d = Math.min(d, Math.hypot(x - l.x, y - l.y) - l.r * 1.2);
  for (const rv of wf.rivers) {
    const vx = rv.bx - rv.ax, vy = rv.by - rv.ay, t = Math.max(0, Math.min(1, ((x - rv.ax) * vx + (y - rv.ay) * vy) / (vx * vx + vy * vy || 1)));
    d = Math.min(d, Math.hypot(x - rv.ax - vx * t, y - rv.ay - vy * t) - rv.w / 2);
  }
  return k * band01((d - 2) / 24);
}
/** Height (tiles) the rolling ground adds at tile (face, i, j). */
export function rollAt(seed: number, face: number, i: number, j: number) {
  const x = (i + 0.5) / LATTICE, y = (j + 0.5) / LATTICE, li = Math.floor(x), lj = Math.floor(y), u = x - li, v = y - lj;
  return (rollPoint(seed, face, li, lj) * (1 - u) + rollPoint(seed, face, li + 1, lj) * u) * (1 - v)
    + (rollPoint(seed, face, li, lj + 1) * (1 - u) + rollPoint(seed, face, li + 1, lj + 1) * u) * v;
}
/** The rolling ground of the far field (skyCell): the hills, and the dunes' mean height; no valleys or places looked up. */
function rollFar(seed: number, p: V3, pb: { pal: number; w: number }[], f: ArrayLike<number>, sea: number) {
  let hill = 0, dune = 0;
  for (const b of pb) { hill += b.w * ROLL_HILL[b.pal]; dune += b.w * ROLL_DUNE[b.pal]; }
  if (hill + dune < 0.05) return 0;
  return rollLand(f, sea) * ((hill > 0.05 ? hill * hillShape(seed, p) : 0) + dune * 0.35);
}

// Quicksand: now and then a patch of it in the deserts and the fens. Walkable but slow (TILE_SPEED), the
// party sinks to the waist (water.ts), and the planners would rather go round (path.ts TILE_COST). It never
// takes a road, and keeps off places as the rolling ground does.
const QUICK_CELL = 56, QUICK_W = 0.8;
const QUICK_OK = new Uint8Array(TILE_KINDS);
for (const t of [Tile.Ground, Tile.Flowers, Tile.Sand, Tile.Marsh]) QUICK_OK[t] = 1;
interface Patch { x: number; y: number; ax: number; ay: number; half: number; r: number; ext: number; salt: number }
const quickCache = new Map<number, Patch | null>();
/** Is face point (px, py) inside a patch: a capsule whose radius varies with the direction from its spine. */
function inPatch(seed: number, pl: Patch, px: number, py: number) {
  const dx = px - pl.x, dy = py - pl.y;
  let t = dx * pl.ax + dy * pl.ay;
  t = t < -pl.half ? -pl.half : t > pl.half ? pl.half : t;
  const ex = dx - pl.ax * t, ey = dy - pl.ay * t, d2 = ex * ex + ey * ey;
  if (d2 > (pl.r * 1.2) ** 2) return false;
  const d = Math.sqrt(d2) || 1, taper = pl.half > 0 ? 1 - 0.3 * (t / pl.half) ** 2 : 1;
  const rr = pl.r * taper * (0.85 + 0.35 * vn2(seed ^ pl.salt, t / 2.2 + ex / d * 1.3 + 50, ey / d * 1.3 + 50));
  return d2 < rr * rr;
}
function quickPool(seed: number, face: number, ci: number, cj: number): Patch | null {
  if (ci < 0 || cj < 0) return null;
  aridCaches(seed);
  const key = (face * 40000 + ci) * 40000 + cj, hit = quickCache.get(key);
  if (hit !== undefined) return hit;
  const h = ihash(seed ^ 0x9c5a, face * 40000 + ci, cj), r01 = (k: number) => u01(ihash(h, k, 0x9c));
  let q: Patch | null = null;
  if (r01(1) < 0.8) {
    const x = (ci + 0.5) * QUICK_CELL + (r01(2) - 0.5) * 24, y = (cj + 0.5) * QUICK_CELL + (r01(3) - 0.5) * 24, a = r01(4) * Math.PI;
    const half = r01(5) * 2.5, r = 2.6 + r01(6) * 2.2, i = Math.floor(x), j = Math.floor(y);
    if (i < N && j < N && aridGrid(seed, face, Math.floor(i / ARID_G), Math.floor(j / ARID_G))[5] >= QUICK_W && keepDist(seed, face, i, j) > 10) {
      q = { x, y, ax: Math.cos(a), ay: Math.sin(a), half, r, ext: half + r * 1.2 + 0.75, salt: h & 0xffffff };
    }
  }
  if (quickCache.size >= 16384) quickCache.clear();
  quickCache.set(key, q);
  return q;
}
/** Is tile (face, i, j) in a patch of quicksand (where its ground allows)? */
function quickAt(seed: number, face: number, i: number, j: number) {
  const q = quickPool(seed, face, Math.floor(i / QUICK_CELL), Math.floor(j / QUICK_CELL));
  return !!q && inPatch(seed, q, i + 0.5, j + 0.5);
}

export interface Chunk {
  face: number; cx: number; cy: number; tiles: Uint8Array;
  /** Dithered palette per tile (props, tile identity). */
  biome: Uint8Array;
  /** Blend per tile: palette A, palette B, and mix toward B in 0..255 (ground colour lerp). */
  palA: Uint8Array; palB: Uint8Array; mix: Uint8Array;
  /** Altitude per tile in quarter tiles (design §2.5.2). */
  alt: Uint8Array;
  /** Water level of a lake tile in quarter tiles (never above alt), NO_LEVEL elsewhere: where ground3d draws the water. */
  wl: Uint8Array;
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
const lmMemo = new Map<string, number>();
function landmarkCandidate(seed: number, face: number, cx: number, cy: number) {
  if (cx < 0 || cy < 0 || cx >= CHUNKS_PER_FACE || cy >= CHUNKS_PER_FACE) return -1;
  const h = ihash(seed ^ 0x707, face * CHUNKS_PER_FACE + cx, cy);
  if ((h >>> 20) % 1000 >= 200) return -1;
  const k = ihash(seed ^ 0x5a5d, face * CHUNKS_PER_FACE + cx, cy) % 1000 < 8 ? 1 : 0;
  // [mountain-wide] The base of the attempt that places it (generateChunk tries up to 10 spots, skipping
  // rock and water): with the bigger ranges the first spot was often on rock, its name came from a
  // later attempt, and two neighbours could share it.
  const key = `${seed}|${face}|${cx}|${cy}`, known = lmMemo.get(key);
  if (known !== undefined) return known;
  const spawn = planet(seed).spawn;
  let base = landmarkBase(ihash(seed ^ 0x9071, (face * CHUNKS_PER_FACE + cx) * 8 + k, cy * 16));
  for (let attempt = 0; attempt < 10; attempt++) {
    const ph = ihash(seed ^ 0x9071, (face * CHUNKS_PER_FACE + cx) * 8 + k, cy * 16 + attempt);
    const i = cx * CHUNK + 3 + ph % 26, j = cy * CHUNK + 3 + (ph >>> 8) % 26, t = catalogTileAt(seed, face, i, j);
    if (BLOCKED[t] || WATER[t] === 1 || angle(tileCenter(face, i, j), spawn) * RADIUS < 14) continue;
    base = landmarkBase(ph); break;
  }
  if (lmMemo.size > 4096) lmMemo.clear();
  lmMemo.set(key, base);
  return base;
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
interface ChunkTerrain { tiles: Uint8Array; alt: Uint8Array; wl: Uint8Array; gw: Map<number, number>[]; gn: Float32Array; water: number }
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
  const forge = nearForge(seed, tileCenter(face, i0 + CHUNK / 2, j0 + CHUNK / 2));
  const wf = waterOf(seed, face, cx, cy), z = chunkZ(seed, face, cx, cy), keep = keepClear(seed, face, i0, j0);
  const keeps = keepPoints(seed, face, cx, cy).pts.length > 0;
  // Biome blend grid (used below for the colour mix), sampled first: its lava weights say whether
  // this chunk has any lava-region core (lavaCore reads the same grid points, shared through lavaW).
  const G = 5, STEP = CHUNK / (G - 1);
  const gw: Map<number, number>[] = [];
  const gn = new Float32Array(G * G);
  let lavaHere = false, aridHere = false, rolls = false, quick = false;
  lavaCaches(seed);
  for (let gj = 0; gj < G; gj++) for (let gi = 0; gi < G; gi++) {
    const q = fromFace(face, i0 + gi * STEP, j0 + gj * STEP);
    const m = new Map<number, number>();
    for (const { pal, w } of paletteBlend(seed, q)) m.set(pal, w);
    gw.push(m);
    gn[gj * G + gi] = fbm3(seed ^ 0xb1e4d, q[0] * RADIUS / 40, q[1] * RADIUS / 40, q[2] * RADIUS / 40, 2);
    const lw = m.get(BIOME.Lava) ?? 0;
    if ((i0 + gi * STEP) % ARID_G === 0 && (j0 + gj * STEP) % ARID_G === 0) {
      aridCaches(seed);
      const av = aridOf(paletteBlend(seed, q), new Float32Array(LOOK_N));
      if (!aridLow(av)) aridHere = true;
      if (av[3] + av[4] > 0) rolls = true;
      if (av[5] >= QUICK_W) quick = true;
      if (aridW.size >= 65536) aridW.clear();
      aridW.set((face * 131072 + (i0 + gi * STEP) / ARID_G) * 131072 + (j0 + gj * STEP) / ARID_G, av);
    }
    if (lavaW.size >= 65536) lavaW.clear();
    lavaW.set((face * 131072 + (i0 + gi * STEP) / LAVA_G) * 131072 + (j0 + gj * STEP) / LAVA_G, lw);
    if (lw >= LAVA_CORE) lavaHere = true;
  }
  const alt = new Uint8Array(CHUNK * CHUNK), wl = new Uint8Array(CHUNK * CHUNK).fill(NO_LEVEL);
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
      const sh = keeps ? shapeAt(seed, face, i0 + i, j0 + j) : SHAPE;
      const sl = slopeOf(f, du, dv, pl.seaLevel, sh), gi = slopeGi, gj = slopeGj;
      const h = altitudeOf(f[0], f[1], f[2], pl.seaLevel, f[1] > 0.9 ? summitKeep(seed, pl.seaLevel, f, tileCenter(face, i0 + i, j0 + j), sh) : 1, sh);
      const th = inRange(f, pl.seaLevel, sh) ? trailHeight(seed, pl.seaLevel, face, i0 + i, j0 + j, h, sl, gi, gj, sh) : NaN;
      let t = landform(seed, classify(seed, pl.seaLevel, f, ds, i0 + i, j0 + j, sl, th === th), f, ds, face, i0 + i, j0 + j, wf, z, keep);
      let lw = landWater;
      if (lavaHere && LAVA_FORM[t] && lavaCore(seed, face, i0 + i, j0 + j)) t = volcanic(seed, t, f[4], face, i0 + i, j0 + j);
      let ground = th === th ? trailGround(h, th, sl) : h, butte: Butte | null = null;
      if (aridHere && !aridLow(aridAt(seed, face, i0 + i, j0 + j, relW))) {
        relief(seed, face, i0 + i, j0 + j, t, ground, f, du[3], dv[3], pl.seaLevel, sh, true);
        t = relT; ground = relA; if (lw === lw) lw += relUp;
        butte = relB;
      }
      if (rolls) ground += butte ? rollAt(seed, face, Math.floor(butte.x), Math.floor(butte.y)) : rollAt(seed, face, i0 + i, j0 + j);
      if (quick && QUICK_OK[t] && quickAt(seed, face, i0 + i, j0 + j)) t = Tile.Quicksand;
      if (moat) t = moltenSea(seed, tileCenter(face, i0 + i, j0 + j), t);
      if (forge && onForge(seed, face, i0 + i, j0 + j) && forgeOver(seed, face, i0 + i, j0 + j, t, ground)) { t = forgeT; ground = forgeA; }
      const a4 = Math.max(0, Math.min(255, Math.round(ground * 4)));
      alt[j * CHUNK + i] = a4;
      if (lw === lw && t === Tile.Shallows) wl[j * CHUNK + i] = Math.min(a4, Math.max(0, Math.round(lw * 4)), NO_LEVEL - 1);
      tiles[j * CHUNK + i] = t;
      water += WATER[t];
    }
  }
  const out: ChunkTerrain = { tiles, alt, wl, gw, gn, water };
  if (terrainCache.size >= 256) terrainCache.delete(terrainCache.keys().next().value!);
  terrainCache.set(key, out);
  return out;
}

/**
 * The chunk's own places, picked from its tiles (`tile`: local i, j, with the towns and castles stamped,
 * not the landmarks) and its raw water count: shared by generateChunk and landmarkOfChunk, so a landmark
 * is built exactly where the chunk puts it.
 */
function chunkPicks(seed: number, face: number, cx: number, cy: number, tile: (i: number, j: number) => number, water: number): Poi[] {
  const pois: Poi[] = [];
  const sea = water > CHUNK * CHUNK / 2;
  const pl = planet(seed), i0 = cx * CHUNK, j0 = cy * CHUNK;
  const h = ihash(seed ^ 0x707, face * CHUNKS_PER_FACE + cx, cy);
  const want: PoiKind[] = [];
  if (sea) {
    if (h % 1000 < 83 || isletAt(seed, face, cx, cy)) want.push('island');
    if ((h >>> 10) % 1000 < 100) want.push('wreck');
    if ((h >>> 20) % 1000 < 125) want.push('marvel');
  } else {
    // Rev 7: towns, dungeons and castles come from the place catalog (places.ts), not every chunk.
    if ((h >>> 20) % 1000 < 200 && landmarkKept(seed, face, cx, cy) && !forgeChunk(seed, face, cx, cy)) want.push('landmark');
  }
  if (ihash(seed ^ 0x5a5d, face * CHUNKS_PER_FACE + cx, cy) % 1000 < 8) want.unshift('shard');
  const placed: { i: number; j: number }[] = [];
  want.slice(0, 2).forEach((kind, k) => {
    for (let attempt = 0; attempt < 10; attempt++) {
      const ph = ihash(seed ^ 0x9071, (face * CHUNKS_PER_FACE + cx) * 8 + k, cy * 16 + attempt);
      const mid = kind === 'island' && !attempt && isletAt(seed, face, cx, cy);   // an islet's place is its middle
      const i = mid ? CHUNK / 2 : 3 + ph % 26, j = mid ? CHUNK / 2 : 3 + (ph >>> 8) % 26;
      const t = tile(i, j);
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
          if (ii >= 0 && jj >= 0 && ii < CHUNK && jj < CHUNK && WATER[tile(ii, jj)]) { real = 'port'; break; }
        }
      }
      const region = regionAt(seed, p);
      placed.push({ i, j });
      const name = real === 'landmark' ? landmarkName(seed, face, cx, cy, k, landmarkBase(ph)) : poiName(real, ph >>> 3, pl.regions[region]);
      pois.push({ id: `${face}:${cx}:${cy}:${k}`, kind: real, p, name, region });
      break;
    }
  });
  return pois;
}

export function generateChunk(seed: number, face: number, cx: number, cy: number): Chunk {
  const pl = planet(seed);
  const raw = chunkTerrain(seed, face, cx, cy);
  const tiles = raw.tiles.slice(), alt = raw.alt, wl = raw.wl, gw = raw.gw, gn = raw.gn, water = raw.water;
  const biome = new Uint8Array(CHUNK * CHUNK);
  const i0 = cx * CHUNK, j0 = cy * CHUNK;
  const G = 5, STEP = CHUNK / (G - 1);
  // Towns and castles standing on this chunk (structures.ts): walls and buildings, streets, cleared ground.
  const structs = catalogStructsOfChunk(seed, face, cx, cy);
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

  // The chunk's own places (a landmark, a shard; at sea an island, a wreck, a marvel), picked from its
  // tiles with the towns and castles stamped but not the landmarks (whose spots are these picks).
  const pois: Poi[] = chunkPicks(seed, face, cx, cy, (i, j) => tiles[j * CHUNK + i], water);
  // The landmarks standing on this chunk (3D, landmark3d.ts), stamped over the rest.
  let lms = landmarkStructsOfChunk(seed, face, cx, cy);
  const fo = formationOfChunk(seed, face, cx, cy);
  if (fo) lms = [...lms, fo];
  if (lms.length) for (let j = 0; j < CHUNK; j++) for (let i = 0; i < CHUNK; i++) tiles[j * CHUNK + i] = stampOne(lms, face, i0 + i, j0 + j, tiles[j * CHUNK + i]);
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
  const fc = fieldCampInChunk(seed, face, cx, cy);
  if (fc) pois.push({ id: fc.id, kind: 'camp', p: fc.p, name: fc.name, region: fc.region });
  // Fairy springs and oases (springs.ts): revive and heal the party.
  for (const s of springsInChunk(seed, face, cx, cy)) pois.push({ id: s.id, kind: 'spring', p: s.p, name: s.name, region: s.region });
  // t416u: the secret isle and its guardian's lair (kept out of the place catalog: not on the Map until found).
  pois.push(...islePois(seed, face, cx, cy, CHUNK));
  return { face, cx, cy, tiles, biome, palA, palB, mix: mixArr, alt, wl, pois };
}

/**
 * Landmarks thinned (Todd 2026-12-16: "we could do with less of them ... if we did less of them but
 * made them more elaborate, that would be a better experience"; quiet walks are part of the game): of
 * the chunks whose roll gives a landmark (a fifth of them), one per LM_BLOCK x LM_BLOCK block of chunks
 * keeps it, about one every 128 tiles instead of every 70. The survivors keep their ids and names.
 * A landmark an accepted quest still points at stays (pinLandmarks).
 */
export const LM_BLOCK = 4;
const lmRoll = (seed: number, face: number, cx: number, cy: number) => (ihash(seed ^ 0x707, face * CHUNKS_PER_FACE + cx, cy) >>> 20) % 1000 < 200;
const lmPinned = new Set<string>();
/** Bumped when pins change: cached chunks made before then are stale (stream.ts). */
export const lmPins = { n: 0 };
/** Keep the landmarks with these poi ids (face:cx:cy:k) whatever the thinning says. */
export function pinLandmarks(ids: Iterable<string>) {
  let added = false;
  for (const id of ids) {
    const m = /^(\d+):(\d+):(\d+):\d+$/.exec(id);
    if (m && !lmPinned.has(`${m[1]}:${m[2]}:${m[3]}`)) { lmPinned.add(`${m[1]}:${m[2]}:${m[3]}`); added = true; }
  }
  if (added) lmPins.n++;
}
/** Whether chunk (face, cx, cy) keeps its landmark roll: the lowest of its block's rolled chunks, or pinned. */
export function landmarkKept(seed: number, face: number, cx: number, cy: number) {
  if (lmPinned.size && lmPinned.has(`${face}:${cx}:${cy}`)) return true;
  const bx = cx - cx % LM_BLOCK, by = cy - cy % LM_BLOCK;
  let best = Infinity, bi = -1, bj = -1;
  for (let j = by; j < by + LM_BLOCK && j < CHUNKS_PER_FACE; j++) for (let i = bx; i < bx + LM_BLOCK && i < CHUNKS_PER_FACE; i++) {
    if (!lmRoll(seed, face, i, j)) continue;
    const v = ihash(seed ^ 0x1a4d, face * CHUNKS_PER_FACE + i, j) >>> 0;
    if (v < best) { best = v; bi = i; bj = j; }
  }
  return bi === cx && bj === cy;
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
/**
 * Mountains-wide: where a mountain trail comes down to level ground (its foot: a trail tile beside
 * open ground within a step of it), within `tiles` of tile (face, i, j), one spot per foot (5 tiles
 * apart). A walled place built over the foot of a trail keeps these open, as it does camps and
 * springs: its wall leaves a gap there, so the place and the trail stay joined over open ground.
 */
function trailFeet(seed: number, face: number, i: number, j: number, tiles: number): V3[] {
  const n = (CHUNKS_PER_FACE * CHUNK) | 0, R = Math.ceil(tiles), out: V3[] = [], got: [number, number][] = [];
  const tile = (a: number, b: number) => chunkTerrain(seed, face, Math.floor(a / CHUNK), Math.floor(b / CHUNK)).tiles[(b % CHUNK) * CHUNK + a % CHUNK];
  const alt = (a: number, b: number) => chunkTerrain(seed, face, Math.floor(a / CHUNK), Math.floor(b / CHUNK)).alt[(b % CHUNK) * CHUNK + a % CHUNK] / 4;
  const trail = (a: number, b: number) => tile(a, b) === Tile.Road && mountainTrailAt(seed, face, a, b).on;
  for (let b = Math.max(1, j - R); b <= Math.min(n - 2, j + R); b++) for (let a = Math.max(1, i - R); a <= Math.min(n - 2, i + R); a++) {
    if ((a - i) * (a - i) + (b - j) * (b - j) > tiles * tiles || tile(a, b) !== Tile.Road) continue;
    if (got.some(([x, y]) => Math.abs(x - a) < 5 && Math.abs(y - b) < 5) || !trail(a, b)) continue;
    const h = alt(a, b);
    for (const [da, db] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = a + da, y = b + db, u = tile(x, y);
      if (BLOCKED[u] || WATER[u] || Math.abs(alt(x, y) - h) > 1 || trail(x, y)) continue;
      got.push([a, b]); out.push(tileCenter(face, a, b)); break;
    }
  }
  return out;
}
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
        out.push(...r!.spots!(p, tiles));
        for (const q of trailFeet(seed, t.face, t.i, t.j, tiles)) out.push(q);
        return out;
      },
      spots: (p, tiles) => {
        const t = tileOf(p), out: V3[] = [], r2 = Math.ceil(tiles / CHUNK);
        for (let dj = -r2; dj <= r2; dj++) for (let di = -r2; di <= r2; di++) {
          const cx = Math.floor(t.i / CHUNK) + di, cy = Math.floor(t.j / CHUNK) + dj;
          if (cx < 0 || cy < 0 || cx >= CHUNKS_PER_FACE || cy >= CHUNKS_PER_FACE) continue;
          for (const c of campsInChunk(seed, t.face, cx, cy)) if (angle(c.p, p) * RADIUS < tiles) out.push(c.p);
          for (const s of springsInChunk(seed, t.face, cx, cy)) if (angle(s.p, p) * RADIUS < tiles) out.push(s.p);
        }
        return out;
      },
      palette: p => familyOf(planet(seed).regions[regionAt(seed, p)]?.palette ?? 0),   // climates: towns keep their family's colours and layout
      forge: () => forgeFrame(seed),
      castle: q => {   // a castle grows with its region's level and shows its style outside as well as in (structures.ts CASTLE_TIERS)
        const reg = planet(seed).regions[regionAt(seed, q.p)];
        return { level: reg ? levelOf(reg.level) : 0, style: castleStyle(seed, q.id, familyOf(reg?.palette ?? 0)) };
      },
    };
    if (rawHooks.size > 8) rawHooks.clear();
    rawHooks.set(seed, r);
  }
  return r;
}
const chunkStructs = new Map<number, Structure[]>(), catStructs = new Map<number, Structure[]>(), lmStructs = new Map<number, Structure[]>();
const lmOfChunk = new Map<number, Poi | null>();
let chunkStructSeed = NaN, chunkStructPins = -1;
/** Drop the cached lists when the seed or the landmark pins change (a pin can bring a landmark back). */
function structCaches(seed: number) {
  if (seed !== chunkStructSeed || lmPins.n !== chunkStructPins) {
    chunkStructs.clear(); catStructs.clear(); lmStructs.clear(); lmOfChunk.clear(); formCache.clear();
    chunkStructSeed = seed; chunkStructPins = lmPins.n;
  }
}
/** Structures of the places (the catalog's and the landmarks) on a chunk, without the natural formations. */
function placedStructsOfChunk(seed: number, face: number, cx: number, cy: number): Structure[] {
  const cat = catalogStructsOfChunk(seed, face, cx, cy), lm = landmarkStructsOfChunk(seed, face, cx, cy);
  return lm.length ? [...cat, ...lm] : cat;
}
/** Structures whose raster reaches chunk (face, cx, cy): the catalog's towns, ports, castles and ruins, the landmarks, and the natural formations. */
export function structsOfChunk(seed: number, face: number, cx: number, cy: number): Structure[] {
  structCaches(seed);
  const key = (face * CHUNKS_PER_FACE + cx) * CHUNKS_PER_FACE + cy;
  let list = chunkStructs.get(key);
  if (list) return list;
  const lm = placedStructsOfChunk(seed, face, cx, cy), fo = formationOfChunk(seed, face, cx, cy);
  list = fo ? [...lm, fo] : lm;
  if (chunkStructs.size > 4096) chunkStructs.clear();
  chunkStructs.set(key, list);
  return list;
}
// ---- natural formations (formations.ts, Todd 2026-12-24) ----------------------------------------------
// Waterfalls, crags, boulder fields, caves, rock arches, ice and icebergs: built from the landmarks' solids
// but no places, so they have no name, id in the journal or quest. One candidate chunk per FORM_BLOCK x
// FORM_BLOCK block, standing at its middle, so it lies wholly inside that chunk. On land it is kept only on
// open, level, dry ground with a walkable rim all round, clear of places, camps and landmarks: it never cuts
// anything off. At sea (cold water) it is an iceberg: drawn, no tile knows of it, and ships steer round it (world.ts seaHazards).
const FORM_BLOCK = 3;
/** The formation's spot in chunk (cx, cy), if its block's pick is that chunk (from the hash alone). */
function formSpot(seed: number, face: number, cx: number, cy: number): { i: number; j: number; h: number } | null {
  if (cx < 0 || cy < 0 || cx >= CHUNKS_PER_FACE || cy >= CHUNKS_PER_FACE) return null;
  const h = ihash(seed ^ 0xf02a, face * 40000 + Math.floor(cx / FORM_BLOCK), Math.floor(cy / FORM_BLOCK));
  if (h % FORM_BLOCK !== cx % FORM_BLOCK || (h >>> 5) % FORM_BLOCK !== cy % FORM_BLOCK) return null;
  return { i: cx * CHUNK + 15 + (h >>> 9) % 4, j: cy * CHUNK + 15 + (h >>> 12) % 4, h };
}
const formCache = new Map<number, Structure | null>();
/** The natural formation standing on chunk (face, cx, cy), or null. */
export function formationOfChunk(seed: number, face: number, cx: number, cy: number): Structure | null {
  const s = formSpot(seed, face, cx, cy);
  if (!s) return null;
  structCaches(seed);
  const key = (face * CHUNKS_PER_FACE + cx) * CHUNKS_PER_FACE + cy, hit = formCache.get(key);
  if (hit !== undefined) return hit;
  const out = formationAt(seed, face, cx, cy, s);
  if (formCache.size > 4096) formCache.clear();
  formCache.set(key, out);
  return out;
}
function formationAt(seed: number, face: number, cx: number, cy: number, s: { i: number; j: number; h: number }): Structure | null {
  if (forgeChunk(seed, face, cx, cy)) return null;
  const c = chunkTerrain(seed, face, cx, cy), i0 = cx * CHUNK, j0 = cy * CHUNK, mid = (s.j - j0) * CHUNK + s.i - i0;
  const p = tileCenter(face, s.i, s.j), pl = planet(seed);
  const pal = paletteBlend(seed, p)[0].pal, atSea = c.tiles[mid] === Tile.Sea;
  if (atSea ? !SEA_FORM.has(pal) : BLOCKED[c.tiles[mid]] || WATER[c.tiles[mid]]) return null;
  let lo = Infinity, hi = -Infinity;
  for (let j = 0; j < CHUNK; j++) for (let i = 0; i < CHUNK; i++) {
    const di = i + i0 - s.i, dj = j + j0 - s.j, k = j * CHUNK + i, t = c.tiles[k];
    if (di * di + dj * dj > FORM_R * FORM_R) continue;
    if (atSea) { if (t !== Tile.Sea) return null; continue; }
    if (BLOCKED[t] || WATER[t] || t === Tile.Road || t === Tile.Bridge || t === Tile.Ford || t === Tile.Quicksand) return null;
    if (c.alt[k] < lo) lo = c.alt[k];
    if (c.alt[k] > hi) hi = c.alt[k];
  }
  if (hi - lo > 14) return null;   // quarter tiles
  if (keepDist(seed, face, s.i, s.j) < 4 || angle(p, pl.spawn) * RADIUS < 60 || inMoat(seed, p)) return null;
  const id = `form:${face}:${cx}:${cy}`, reg = pl.regions[regionAt(seed, p)];
  if (!atSea) for (let y = cy - 1; y <= cy + 1; y++) for (let x = cx - 1; x <= cx + 1; x++) {
    if (x < 0 || y < 0 || x >= CHUNKS_PER_FACE || y >= CHUNKS_PER_FACE) continue;
    const q = landmarkOfChunk(seed, face, x, y)?.p, fc = fieldCampInChunk(seed, face, x, y)?.p;
    if ((q && angle(p, q) * RADIUS < FORM_R + 14) || (fc && angle(p, fc) * RADIUS < FORM_R + 8)) return null;
  } else if (chunkPicks(seed, face, cx, cy, (i, j) => c.tiles[j * CHUNK + i], c.water).length) return null;   // a wreck's or a marvel's water
  const kind = atSea ? 'iceberg' : pickFormation(pal, s.h >>> 16);
  const look = formationLook(landmarkSpec(seed, id, '', pal, reg?.name ?? ''), kind, c.tiles[mid] === Tile.Snow);
  const raw: RawTerrain = { ...rawTerrain(seed), keep: () => [], spots: undefined, spawn: undefined };
  if (atSea) { raw.tile = () => Tile.Sea; raw.alt = () => c.alt[mid] / 4; }
  return structureOf(seed, { id, kind: 'landmark', name: kind, p, look }, raw);
}
/**
 * The landmark chunk (face, cx, cy) holds (its spot picked as generateChunk does, from the tiles with the
 * catalog's structures stamped), or null.
 */
export function landmarkOfChunk(seed: number, face: number, cx: number, cy: number): Poi | null {
  structCaches(seed);
  const key = (face * CHUNKS_PER_FACE + cx) * CHUNKS_PER_FACE + cy;
  const hit = lmOfChunk.get(key);
  if (hit !== undefined) return hit;
  let out: Poi | null = null;
  // Most chunks have none: the roll and the thinning first, before any terrain.
  if ((ihash(seed ^ 0x707, face * CHUNKS_PER_FACE + cx, cy) >>> 20) % 1000 < 200 && landmarkKept(seed, face, cx, cy) && !forgeChunk(seed, face, cx, cy)) {
    const raw = chunkTerrain(seed, face, cx, cy), cat = catalogStructsOfChunk(seed, face, cx, cy), i0 = cx * CHUNK, j0 = cy * CHUNK;
    const tile = (i: number, j: number) => { const t = raw.tiles[j * CHUNK + i]; return cat.length ? stampOne(cat, face, i0 + i, j0 + j, t) : t; };
    out = chunkPicks(seed, face, cx, cy, tile, raw.water).find(q => q.kind === 'landmark') ?? null;
  }
  if (lmOfChunk.size > 8192) lmOfChunk.clear();
  lmOfChunk.set(key, out);
  return out;
}
/** The 3D landmarks (structures.ts, landmark3d.ts) whose raster reaches chunk (face, cx, cy). */
export function landmarkStructsOfChunk(seed: number, face: number, cx: number, cy: number): Structure[] {
  structCaches(seed);
  const key = (face * CHUNKS_PER_FACE + cx) * CHUNKS_PER_FACE + cy;
  let list = lmStructs.get(key);
  if (list) return list;
  list = [];
  const pl = planet(seed), i0 = cx * CHUNK, j0 = cy * CHUNK;
  for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
    const x = cx + di, y = cy + dj;
    if (x < 0 || y < 0 || x >= CHUNKS_PER_FACE || y >= CHUNKS_PER_FACE) continue;
    const q = landmarkOfChunk(seed, face, x, y);
    if (!q) continue;
    const reg = pl.regions[q.region];
    const s = structureOf(seed, { id: q.id, kind: 'landmark', name: q.name, p: q.p, look: landmarkSpec(seed, q.id, q.name, reg?.palette ?? 0, reg?.name ?? '') }, lmTerrain(seed));
    if (!s) continue;
    if (s.i + s.ext < i0 || s.i - s.ext >= i0 + CHUNK || s.j + s.ext < j0 || s.j - s.ext >= j0 + CHUNK) continue;
    list.push(s);
  }
  if (lmStructs.size > 4096) lmStructs.clear();
  lmStructs.set(key, list);
  return list;
}
/**
 * The 3D sculpture of a sea landmark (sea3d.ts: a marvel, a wreck, a named isle, a sea guardian's lair), or
 * null for a place without one. Drawn only (stream.ts, world.ts): never stamped into the tiles, so harbours,
 * routes and saves do not know of it.
 */
export function seaStructure(seed: number, q: Pick<Poi, 'id' | 'kind' | 'name' | 'region' | 'p'>): Structure | null {
  if (!SEA_KINDS.has(q.kind)) return null;
  const have = peekStructure(seed, q.id);
  if (have !== undefined) return have;
  const reg = planet(seed).regions[q.region], key = seaKey(q, !!reg?.sea);
  if (!key) return null;
  const raw: RawTerrain = { ...rawTerrain(seed), keep: () => [], spots: undefined, spawn: undefined };
  if (!seaOnLand(key)) {
    // On the water: one level (the sea's, or its lake's), no ground to read.
    const t = tileOf(q.p), c = chunkTerrain(seed, t.face, Math.floor(t.i / CHUNK), Math.floor(t.j / CHUNK)), k = (t.j % CHUNK) * CHUNK + t.i % CHUNK;
    const level = (c.wl[k] !== NO_LEVEL ? c.wl[k] : c.alt[k]) / 4;
    raw.tile = () => Tile.Sea; raw.alt = () => level;
  }
  return structureOf(seed, { id: q.id, kind: 'landmark', name: q.name, p: q.p, look: seaLook(landmarkSpec(seed, q.id, q.name, reg?.palette ?? 0, reg?.name ?? ''), key) }, raw);
}
const lmHooks = new Map<number, RawTerrain>();
/**
 * The raw terrain a landmark is laid out on: as the towns', but the ground of the catalog's towns and
 * castles (their walls, streets and yards) and the rims of lava pools (kept open: pools never cut a walk
 * off) are taken.
 */
function lmTerrain(seed: number): RawTerrain {
  let r = lmHooks.get(seed);
  if (!r) {
    const m = POOL_MARGIN - 0.5;
    r = {
      ...rawTerrain(seed),
      taken: (face, i, j) => {
        for (const s of catalogStructsOfChunk(seed, face, Math.floor(i / CHUNK), Math.floor(j / CHUNK))) if (codeAt(s, face, i, j)) return true;
        for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) if (dx * dx + dy * dy <= m * m && lavaPoolAt(seed, face, i + dx, j + dy)) return true;
        return false;
      },
    };
    if (lmHooks.size > 8) lmHooks.clear();
    lmHooks.set(seed, r);
  }
  return r;
}
/** Structures of the catalog (towns, ports, castles and ruins) whose raster reaches chunk (face, cx, cy). */
function catalogStructsOfChunk(seed: number, face: number, cx: number, cy: number): Structure[] {
  structCaches(seed);
  const chunkStructs = catStructs;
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
  if (forgeChunk(seed, face, cx, cy)) {
    const i0 = cx * CHUNK, j0 = cy * CHUNK;
    for (const q of forgeParts(seed)) {
      const s = structureOf(seed, q, rawTerrain(seed));
      if (s && !(s.i + s.ext < i0 || s.i - s.ext >= i0 + CHUNK || s.j + s.ext < j0 || s.j - s.ext >= j0 + CHUNK)) list.push(s);
    }
  }
  if (chunkStructs.size > 4096) chunkStructs.clear();
  chunkStructs.set(key, list);
  return list;
}
const forgeList = new Map<number, StructPlace[]>();
/** The Starforge's buildings (starforge3d.ts): the citadel, under the place's own id, and the works round it. */
export function forgeParts(seed: number): StructPlace[] {
  let l = forgeList.get(seed);
  if (l) return l;
  const f = forgeFrame(seed);
  if (!f) return [];
  if (forgeList.size > 8) forgeList.clear();
  forgeList.set(seed, l = forgePartsOf(f));
  return l;
}
/** Does chunk (cx, cy) reach the forge's ground? */
function forgeChunk(seed: number, face: number, cx: number, cy: number) {
  const f = forgeFrame(seed);
  if (!f || f.face !== face) return false;
  const du = Math.max(cx * CHUNK - f.i, f.i - cx * CHUNK - CHUNK + 1, 0), dv = Math.max(cy * CHUNK - f.j, f.j - cy * CHUNK - CHUNK + 1, 0);
  return du * du + dv * dv < FORGE_OUT * FORGE_OUT;
}
/**
 * A far place's structure a step at a time, so seeing a castle on the horizon never stalls a frame:
 * generates at most `chunks` chunks of the raw terrain it is laid out on per call, then lays it out.
 * The structure (or null for a kind with none) once ready, undefined while still preparing.
 */
export function structureStep(seed: number, q0: { id: string; kind: string; tier?: string; name: string; p: V3; n?: number }, chunks = 1): Structure | null | undefined {
  const q = asForge(seed, q0);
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
  return structureOf(seed, asForge(seed, q), rawTerrain(seed));
}
/** The Starforge is a dungeon of the catalog; as a structure it is the citadel of its works (forgeParts). */
const asForge = <T extends { id: string }>(seed: number, q: T): T | StructPlace => q.id === STARFORGE_ID ? forgeParts(seed)[0] ?? q : q;
