// Working farms by the towns (Todd 2026-12-13): tilled fields in rows of wheat, corn, cabbages and
// pumpkins, a wooden fence with a gate, a red barn, and a farmer at work (npcBehavior.ts). Towns and
// villages on the map are places (gen.ts Poi); inside, town-gen.ts already puts barns and fields on a
// town's outskirts. Out here a town gets one or two farms 8-13 tiles off on flat open ground, a port
// one; each is chosen from the world seed and the town's id, so it is the same farm on every visit.
//
// Pure (no DOM): the placement samples the ground through a `Sampler` (the chart's chunk cache in the
// game, generateChunk in the tests) and never overlaps roads, water, rock, steep ground, places (the
// town's own buildings included), or another farm. The renderer (ambient/layer.ts) clears trees and
// rocks off the farm and draws it.
import { ihash } from '../noise';
import { BIOME, CHUNK, structureAt, Tile, type Chunk, type PoiKind } from '../gen';
import { placeById } from '../places';
import { STRUCT_KINDS } from '../structures';
import { angle, cross, norm, RADIUS, tangent, tileOf, walk, type V3 } from '../sphere';
import { hashId } from '../roadfolk';

/** Farms by a place of each kind. */
export const FARMS_AT: Partial<Record<PoiKind, number>> = { town: 2, port: 1 };
/** How far out from the town (from its walls, for a walled town: farmRing) a farm's middle lies (tiles). */
export const FARM_NEAR = 8, FARM_FAR = 13;
/** Clear ground kept between a farm (fence, barn) and any place's middle (tiles). */
export const PLACE_CLEAR = 6;
/** The barn sits this far past the field's end (tiles, centre). */
export const BARN_OUT = 1.9;
/** Barn half-size (tiles) along and across the field, for the footprint and the clearing. */
export const BARN_HALF = 1.15;

export type Crop = 'wheat' | 'corn' | 'cabbage' | 'pumpkin' | 'carrot' | 'tilled';
export const CROPS: readonly Crop[] = ['wheat', 'corn', 'cabbage', 'pumpkin', 'carrot'];

export interface Farm {
  /** Stable id: `${place id}~farm${k}`. */
  id: string;
  place: string;
  /** Hash for its looks (crop picks, barn colour). */
  h: number;
  /** Middle of the field, and unit tangents there: `ax` along the rows, `ay` across them. */
  c: V3; ax: V3; ay: V3;
  /** Field size in tiles (along the rows, across them). */
  w: number; d: number;
  /** Crop of each plot (plots split the field across the rows, in order of `ay`). */
  plots: Crop[];
  /** Barn middle in field coordinates (tiles along ax, along ay). */
  barn: { a: number; b: number };
  /** The gate: which long side (-1 / +1 along ay) faces the town, and its middle along ax. */
  gate: { side: -1 | 1; a: number };
}

/** A ground sample under a point. */
export interface Ground { tile: number; alt: number; pal: number }
export type Sampler = (p: V3) => Ground | null;
/** A place to keep clear of. */
export interface FarmPlace { id: string; kind: PoiKind; p: V3 }

/**
 * Where a place's farms are measured from: its middle, or for a town laid out with walls
 * (structures.ts, huge landmarks) the middle of the walls and their radius, so farms lie in the
 * fields outside them.
 */
export function farmRing(seed: number, place: FarmPlace): { c: V3; r0: number } {
  const q = STRUCT_KINDS.has(place.kind) ? placeById(seed, place.id) : undefined;
  const s = q ? structureAt(seed, q) : null;
  return s ? { c: s.p, r0: s.R + 2 } : { c: place.p, r0: 0 };
}

const unit = (h: number) => (h >>> 0) / 4294967296;

/** A sampler over chunks (the chart's cache in the game, generateChunk in the tests). */
export function chunkSampler(chunk: (face: number, cx: number, cy: number) => Chunk): Sampler {
  const out: Ground = { tile: 0, alt: 0, pal: 0 };
  return (p: V3) => {
    const t = tileOf(p), c = chunk(t.face, Math.floor(t.i / CHUNK), Math.floor(t.j / CHUNK));
    const k = (t.j - c.cy * CHUNK) * CHUNK + (t.i - c.cx * CHUNK);
    out.tile = c.tiles[k]; out.alt = c.alt[k]; out.pal = c.palA[k];
    return out;
  };
}

/** The point at field coordinates (a along ax, b along ay) tiles from the middle. */
export function farmPoint(f: Pick<Farm, 'c' | 'ax' | 'ay'>, a: number, b: number): V3 {
  const s = 1 / RADIUS;
  return norm([f.c[0] + (f.ax[0] * a + f.ay[0] * b) * s, f.c[1] + (f.ax[1] * a + f.ay[1] * b) * s, f.c[2] + (f.ax[2] * a + f.ay[2] * b) * s]);
}

/** Field-coordinate box of everything a farm covers: the fenced field, the barn, a margin round both. */
export function farmBox(f: Pick<Farm, 'w' | 'd' | 'barn'>, margin = 0) {
  const a0 = Math.min(-f.w / 2, f.barn.a - BARN_HALF), a1 = Math.max(f.w / 2, f.barn.a + BARN_HALF);
  const b0 = Math.min(-f.d / 2, f.barn.b - BARN_HALF), b1 = Math.max(f.d / 2, f.barn.b + BARN_HALF);
  return { a0: a0 - margin, a1: a1 + margin, b0: b0 - margin, b1: b1 + margin };
}

/** Ground a farm may stand on: open, walkable, not a road, a ford or a bridge. */
const FARMABLE = (t: number) => t === Tile.Ground || t === Tile.Flowers || t === Tile.Forest;
/** Palettes with farms: not the desert, the tundra, the lava fields, the high mountains or the Veil. */
export const FARM_PALETTES = new Set<number>([BIOME.Plains, BIOME.Forest, BIOME.Swamp, BIOME.Coast, BIOME.Hills]);

/**
 * Does a candidate fit: farmable, flat, clear of places and of the farms already placed? Returns the
 * share of it that is woodland (0..1; a farm in the woods is a clearing), or -1 when it does not fit.
 */
export function farmFits(f: Farm, sample: Sampler, places: readonly FarmPlace[], others: readonly Farm[]): number {
  const bx = farmBox(f, 1);
  // Clear of every place's middle (the town's houses, a shrine, a lair...).
  for (const q of places) {
    const r = PLACE_CLEAR + Math.hypot(bx.a1 - bx.a0, bx.b1 - bx.b0) / 2;
    if (angle(q.p, f.c) * RADIUS < r) return -1;
  }
  // Clear of the other farms (their boxes as circles, with a lane between).
  for (const o of others) {
    const ob = farmBox(o, 1);
    const r = (Math.hypot(bx.a1 - bx.a0, bx.b1 - bx.b0) + Math.hypot(ob.a1 - ob.a0, ob.b1 - ob.b0)) / 2 + 1;
    if (angle(o.c, f.c) * RADIUS < r) return -1;
  }
  // The ground, every half tile over the box: farmable, one palette family, near-flat.
  let lo = Infinity, hi = -Infinity, wood = 0, all = 0;
  for (let b = bx.b0; b <= bx.b1 + 1e-6; b += 0.5) for (let a = bx.a0; a <= bx.a1 + 1e-6; a += 0.5) {
    const g = sample(farmPoint(f, a, b));
    if (!g || !FARMABLE(g.tile) || !FARM_PALETTES.has(g.pal)) return -1;
    lo = Math.min(lo, g.alt); hi = Math.max(hi, g.alt);
    if (hi - lo > 6) return -1;   // more than 1.5 tiles of rise across the farm
    all++; if (g.tile === Tile.Forest) wood++;
  }
  return wood / all;
}

/** Woodland share under which a spot counts as open country (preferred over a clearing in the woods). */
export const OPEN = 0.25;

/**
 * The farms by a place: deterministic in (seed, place id). Each tries a few seeded spots and sizes and
 * takes the first that fits (none fits: that farm is not there). `places`: every place near it
 * (itself included), to keep clear of; `others`: farms of neighbouring places already placed.
 */
export function farmsOf(seed: number, place: FarmPlace, sample: Sampler, places: readonly FarmPlace[], others: readonly Farm[] = []): Farm[] {
  const out: Farm[] = [];
  const count = FARMS_AT[place.kind] ?? 0;
  const ph = hashId(place.id);
  const ring = farmRing(seed, place), o = ring.c;
  const north = tangent(o, [0, 0, 1]), east = cross(north, o);
  for (let k = 0; k < count; k++) {
    // The first open spot of the seeded tries; else the first that fits at all (a clearing in the woods).
    let best: Farm | null = null;
    for (let t = 0; t < 10; t++) {
      const h = ihash(seed ^ 0x2fa3, ph + k * 104729, t);
      const az = unit(h) * Math.PI * 2, dist = ring.r0 + FARM_NEAR + unit(ihash(h, 1, 2)) * (FARM_FAR - FARM_NEAR);
      const dir: V3 = [north[0] * Math.cos(az) + east[0] * Math.sin(az), north[1] * Math.cos(az) + east[1] * Math.sin(az), north[2] * Math.cos(az) + east[2] * Math.sin(az)];
      const c = walk(o, dir, dist).p;
      // Rows run across the way out from the town or along it.
      const out0 = tangent(c, [c[0] - o[0], c[1] - o[1], c[2] - o[2]]);
      const along = (ihash(h, 3, 4) & 1) === 0;
      const ax = along ? out0 : norm(cross(c, out0)), ay = norm(cross(c, ax));
      const w = 5 + (ihash(h, 5, 6) % 3), d = 4 + (ihash(h, 7, 8) % 2);
      const nPlots = d >= 5 ? 3 : 2;
      const plots: Crop[] = [];
      for (let q = 0; q < nPlots; q++) plots.push(CROPS[ihash(h, 9 + q, 10) % CROPS.length]);
      if (ihash(h, 13, 14) % 4 === 0) plots[ihash(h, 15, 16) % nPlots] = 'tilled';   // a plot freshly hoed
      // The town lies toward -out0: the gate faces it; the barn stands off one end of the field.
      const townSide = (out0[0] * ay[0] + out0[1] * ay[1] + out0[2] * ay[2]) > 0 ? -1 : 1;
      const end = ihash(h, 17, 18) & 1 ? 1 : -1;
      const f: Farm = {
        id: `${place.id}~farm${k}`, place: place.id, h, c, ax, ay, w, d, plots,
        barn: { a: end * (w / 2 + BARN_OUT), b: -townSide * (d / 2 - BARN_HALF) },
        gate: { side: townSide as -1 | 1, a: (unit(ihash(h, 19, 20)) - 0.5) * (w - 2.5) },
      };
      const wood = farmFits(f, sample, places, [...others, ...out]);
      if (wood < 0) continue;
      if (!best) best = f;
      if (wood <= OPEN) { best = f; break; }
    }
    if (best) out.push(best);
  }
  return out;
}

/** Inverse of farmPoint near the farm: field coordinates of a point (tangent-plane approximation). */
export function farmLocal(f: Pick<Farm, 'c' | 'ax' | 'ay'>, p: V3) {
  const d: V3 = [(p[0] - f.c[0]) * RADIUS, (p[1] - f.c[1]) * RADIUS, (p[2] - f.c[2]) * RADIUS];
  return { a: d[0] * f.ax[0] + d[1] * f.ax[1] + d[2] * f.ax[2], b: d[0] * f.ay[0] + d[1] * f.ay[1] + d[2] * f.ay[2] };
}

/** Is a point inside a farm's box (field, barn) grown by `margin` tiles? */
export function inFarm(f: Farm, p: V3, margin = 0) {
  if (angle(p, f.c) * RADIUS > f.w + f.d + 6) return false;
  const l = farmLocal(f, p), b = farmBox(f, margin);
  return l.a >= b.a0 && l.a <= b.a1 && l.b >= b.b0 && l.b <= b.b1;
}
