// A real, reachable horizon (design §3.2). Pure projection and sampling shared by the renderer,
// tap picking and tests: everything on the skyline comes from world data in that direction.
import { allLandmarks, BIOME, planet, SKY_CELL, skyCell, type Landmark, type SkyCell } from './gen';
import { angle, cross, dot, FACES, faceOf, N, norm, RADIUS, tangent, type V3 } from './sphere';
import { FLORA_DENSITY, zonesAt } from './flora';

const Q4 = 4 / Math.PI;

/** Screen row of the horizon line (logical 180x320 canvas). */
export const HORIZON = 116;
/** Half-width of the skyline fan around camera "up" (radians). */
export const FAN = 50 * Math.PI / 180;
export const FOCAL_X = 90 / Math.tan(FAN);
/** Terrain and landmark view distances (tiles). */
export const MAX_VIEW = 600;
export const LANDMARK_VIEW = 750;
/** Nearest terrain distance on the skyline (the map shows nearer ground). */
export const NEAR = 14;
/** Landmarks hand over to their map sprite only once that sprite is on the visible map (≈8.6 tiles ahead). */
export const LANDMARK_NEAR = 4;
const EYE = 10, S_K = 60, S_D0 = 60;

/** Screen scale at distance d: grows continuously as the party approaches. */
export const scaleAt = (d: number) => S_K / (d + S_D0);
/** Curvature drop (tiles) of a point d tiles away on the planet. */
export const dropAt = (d: number) => d * d / (2 * RADIUS);
/** Screen row of the ground at distance d (sinks below the horizon line with curvature). */
export const baseY = (d: number) => HORIZON + (EYE + dropAt(d)) * scaleAt(d);
export const screenX = (bearing: number) => 90 + Math.tan(bearing) * FOCAL_X;
export const bearingAtX = (x: number) => Math.atan((x - 90) / FOCAL_X);

/** Bearing (radians, positive to the right of camera up) and distance (tiles) of q seen from p. */
export function bearingOf(p: V3, up: V3, q: V3) {
  const right = norm(cross(up, p));
  const dir = tangent(p, [q[0] - p[0], q[1] - p[1], q[2] - p[2]]);
  return { bearing: Math.atan2(dot(dir, right), dot(dir, up)), d: angle(p, q) * RADIUS };
}

/** The point d tiles from p along bearing b (relative to camera up). */
export function pointAt(p: V3, up: V3, b: number, d: number): V3 {
  const right = norm(cross(up, p));
  const dir: V3 = [up[0] * Math.cos(b) + right[0] * Math.sin(b), up[1] * Math.cos(b) + right[1] * Math.sin(b), up[2] * Math.cos(b) + right[2] * Math.sin(b)];
  const t = d / RADIUS, c = Math.cos(t), s = Math.sin(t);
  return norm([p[0] * c + dir[0] * s, p[1] * c + dir[1] * s, p[2] * c + dir[2] * s]);
}

/** A heightfield sample: height, nearest cell, and the four surrounding cells with their weights. */
export interface SkySample { h: number; c: SkyCell; cells: SkyCell[]; wt: Float32Array; /** face grid position in tiles (world-anchored) */ x: number; y: number; face: number; /** newest of the four cells' frames */ born: number }

/**
 * Cached low-res heightfield (design §3.2): cells computed on demand within a per-frame budget.
 * `frame` counts rendered frames (Ground3D ticks it): a cell remembers the frame it was computed on, so
 * the far field fades new cells in from the sky. Cells computed before the first frame count as old.
 */
export class Heightfield {
  private cells = new Map<number, SkyCell>();
  budget = Infinity;
  frame = 0;
  // Draw distance (2026-12-14): a 2000-tile far field holds ~4-5k cells in view; room for turning round.
  constructor(readonly seed: number, readonly cap = 60000) {}

  /** A cell, computed now if the budget has more than `reserve` left (null while it waits). */
  cell(face: number, ci: number, cj: number, reserve = 0): SkyCell | null {
    const max = N / SKY_CELL;
    ci = Math.max(0, Math.min(max, ci)); cj = Math.max(0, Math.min(max, cj));
    const key = (face * 1024 + ci) * 1024 + cj;
    const hit = this.cells.get(key);
    if (hit) return hit;
    if (this.budget <= reserve) return null;
    this.budget--;
    const c = skyCell(this.seed, face, ci, cj);
    c.grove = groveOf(this.seed, face, ci, cj, c);
    c.born = this.frame > 0 ? this.frame : -1e9;
    this.cells.set(key, c);
    if (this.cells.size > this.cap) this.cells.delete(this.cells.keys().next().value!);
    return c;
  }

  /**
   * Bilinear height and the nearest cell's attributes at p (null while cells are still pending).
   * `reserve`: compute missing cells only while the frame's budget has more than this left (the far
   * field keeps part of the budget for nearer cells).
   */
  sample(p: V3, reserve = 0): SkySample | null {
    const face = faceOf(p), F = FACES[face];
    const dn = p[0] * F.n[0] + p[1] * F.n[1] + p[2] * F.n[2];
    const fx = (Math.atan((p[0] * F.u[0] + p[1] * F.u[1] + p[2] * F.u[2]) / dn) * Q4 + 1) / 2 * N / SKY_CELL;
    const fy = (Math.atan((p[0] * F.v[0] + p[1] * F.v[1] + p[2] * F.v[2]) / dn) * Q4 + 1) / 2 * N / SKY_CELL;
    const ci = Math.floor(fx), cj = Math.floor(fy), u = fx - ci, v = fy - cj;
    const a = this.cell(face, ci, cj, reserve), b = this.cell(face, ci + 1, cj, reserve), c = this.cell(face, ci, cj + 1, reserve), d = this.cell(face, ci + 1, cj + 1, reserve);
    if (!a || !b || !c || !d) return null;
    const out = this.out;
    out.face = face; out.x = fx * SKY_CELL; out.y = fy * SKY_CELL;
    // Smoothstep weights, not plain bilinear: a lone high cell rises as a rounded summit instead of
    // a four-sided pyramid, so far ridges read as hills rather than saw teeth (t382u). Heights at the
    // cell centres are unchanged.
    const su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v);
    out.h = (a.h * (1 - su) + b.h * su) * (1 - sv) + (c.h * (1 - su) + d.h * su) * sv;
    out.c = u < 0.5 ? (v < 0.5 ? a : c) : (v < 0.5 ? b : d);
    // The four cells and their weights, for colours that blend across cells instead of switching
    // at the nearest one (a hard switch painted ridges in vertical blocks, t382u).
    out.cells[0] = a; out.cells[1] = b; out.cells[2] = c; out.cells[3] = d;
    out.born = Math.max(a.born ?? -1e9, b.born ?? -1e9, c.born ?? -1e9, d.born ?? -1e9);
    out.wt[0] = (1 - su) * (1 - sv); out.wt[1] = su * (1 - sv); out.wt[2] = (1 - su) * sv; out.wt[3] = su * sv;
    return out;
  }
  private out: SkySample = { h: 0, c: null as unknown as SkyCell, cells: [], wt: new Float32Array(4), x: 0, y: 0, face: 0, born: -1e9 };

  get size() { return this.cells.size; }
}

/**
 * Grove cover of a heightfield cell (0 clearing .. 1 deep forest): the same grove zones and biome
 * richness that lay out the trees near by (flora.ts), so the far canopy stands where groves grow.
 */
export function groveOf(seed: number, face: number, ci: number, cj: number, c: SkyCell) {
  if (c.water || c.mountain || c.snow) return 0;
  const z = zonesAt(seed, face, ci * SKY_CELL, cj * SKY_CELL);
  const dens = FLORA_DENSITY[c.palA] + (FLORA_DENSITY[c.palB] - FLORA_DENSITY[c.palA]) * c.mix;
  const g = z.grove * Math.min(1.2, dens);
  return Math.min(1, c.forest && c.palA !== BIOME.Lava ? Math.max(g, 0.8) : g);   // (the ash fields' dead woods stand thin)
}

export interface SkyLandmark { lm: Landmark; bearing: number; d: number; x: number; scale: number }

/** Landmarks (castles, wonders) inside the fan and view distance, farthest first. */
export function visibleLandmarks(seed: number, p: V3, up: V3): SkyLandmark[] {
  const out: SkyLandmark[] = [];
  // Rev 7: regions are ~40,000 tiles across, so look landmarks up directly (a few hundred on the planet).
  const reach = (LANDMARK_VIEW + 1) / RADIUS;
  for (const lm of allLandmarks(seed)) {
    if (angle(lm.p, p) > reach) continue;
    const { bearing, d } = bearingOf(p, up, lm.p);
    if (d < LANDMARK_NEAR || d > LANDMARK_VIEW || Math.abs(bearing) > FAN) continue;
    out.push({ lm, bearing, d, x: screenX(bearing), scale: scaleAt(d) });
  }
  return out.sort((a, b) => b.d - a.d);
}

/** Sample distances for the terrain ray march: dense near, sparse far. */
export const MARCH: number[] = (() => {
  const out: number[] = [];
  for (let d = NEAR + 6; d <= MAX_VIEW; d += 3 + d * 0.05) out.push(d);
  return out;
})();
const MARCH_COS = MARCH.map(d => Math.cos(d / RADIUS)), MARCH_SIN = MARCH.map(d => Math.sin(d / RADIUS));

export interface Segment { y0: number; y1: number; d: number; p: V3; c: SkyCell; h: number }
export interface Column { x: number; bearing: number; segs: Segment[]; /** distance and the highest top so far, near to far */ occ: { d: number; y: number }[] }

/**
 * Voxel-space ray march of one skyline column: walk outward along the bearing and keep only the parts
 * of each sample that rise above everything nearer. Returns null while heightfield cells are pending.
 */
export function marchColumn(hf: Heightfield, p: V3, up: V3, x: number, bottom: number): Column {
  const bearing = bearingAtX(x);
  const col: Column = { x, bearing, segs: [], occ: [] };
  let top = bottom;
  const right = norm(cross(up, p)), cb = Math.cos(bearing), sb = Math.sin(bearing);
  const dir = [up[0] * cb + right[0] * sb, up[1] * cb + right[1] * sb, up[2] * cb + right[2] * sb];
  for (let i = 0; i < MARCH.length; i++) {
    const d = MARCH[i], c = MARCH_COS[i], sn = MARCH_SIN[i];
    const q: V3 = [p[0] * c + dir[0] * sn, p[1] * c + dir[1] * sn, p[2] * c + dir[2] * sn];
    const s = hf.sample(q);
    if (!s) continue;
    const yt = baseY(d) - s.h * scaleAt(d);
    if (yt < top) {
      col.segs.push({ y0: yt, y1: top, d, p: q, c: s.c, h: s.h });
      top = yt;
      col.occ.push({ d, y: top });
    }
  }
  return col;
}

/** Highest terrain top (smallest y) among samples nearer than d in a column. */
export function occlusionAt(col: Column, d: number, bottom: number) {
  let y = bottom;
  for (const o of col.occ) { if (o.d >= d) break; y = o.y; }
  return y;
}

/** Screen box of a landmark on the skyline (its base stands on the terrain height there). */
export function landmarkBox(s: SkyLandmark, groundH: number) {
  const yb = baseY(s.d) - groundH * s.scale;
  const h = Math.max(3, s.lm.height * s.scale);
  const w = Math.max(3, h * (s.lm.kind === 'volcano' ? 1.4 : s.lm.kind === 'castle' ? 1.1 : s.lm.kind === 'peak' ? 1.0 : 0.6));
  return { x: s.x - w / 2, y: yb - h, w, h, yb };
}
