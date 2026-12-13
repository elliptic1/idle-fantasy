// The planet: an equi-angular cube-sphere (design §2). A surface point is a unit vector.
import { PLANET_SCALE } from './pacing';

export type V3 = [number, number, number];

/**
 * Planet scale (design §11, world rev 7): 100x the 1.1 prototype (8,192 tiles a face edge), so the
 * antipode is about 1.64 million tiles away: three to four weeks of idle travel at IDLE_PACE.
 */
export const SCALE = PLANET_SCALE;
/** Tiles along one cube-face edge; the circumference is 4N tiles. */
export const N = 8192 * SCALE;
export const CIRCUMFERENCE = 4 * N;
/** Planet radius in tiles. */
export const RADIUS = CIRCUMFERENCE / (2 * Math.PI);

export interface Face { n: V3; u: V3; v: V3 }
export const FACES: Face[] = [
  { n: [1, 0, 0], u: [0, 0, -1], v: [0, 1, 0] },
  { n: [-1, 0, 0], u: [0, 0, 1], v: [0, 1, 0] },
  { n: [0, 1, 0], u: [1, 0, 0], v: [0, 0, -1] },
  { n: [0, -1, 0], u: [1, 0, 0], v: [0, 0, 1] },
  { n: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0] },
  { n: [0, 0, -1], u: [-1, 0, 0], v: [0, 1, 0] },
];

export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const scale = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export function norm(a: V3): V3 {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
}
/** Great-circle angle between two unit vectors. */
export const angle = (a: V3, b: V3) => Math.atan2(Math.hypot(...cross(a, b)), dot(a, b));

export function faceOf(p: V3) {
  const ax = Math.abs(p[0]), ay = Math.abs(p[1]), az = Math.abs(p[2]);
  if (ax >= ay && ax >= az) return p[0] >= 0 ? 0 : 1;
  if (ay >= az) return p[1] >= 0 ? 2 : 3;
  return p[2] >= 0 ? 4 : 5;
}

const Q = 4 / Math.PI;
/** Continuous face coordinates (0..N) of p on a given face. */
export function faceCoords(p: V3, face: number) {
  const F = FACES[face];
  const d = dot(p, F.n);
  const a = (Math.atan(dot(p, F.u) / d) * Q + 1) / 2 * N;
  const b = (Math.atan(dot(p, F.v) / d) * Q + 1) / 2 * N;
  return { a, b };
}

/** Tile under p: face and integer (i, j). */
export function tileOf(p: V3) {
  const face = faceOf(p);
  const { a, b } = faceCoords(p, face);
  return { face, i: Math.min(N - 1, Math.max(0, Math.floor(a))), j: Math.min(N - 1, Math.max(0, Math.floor(b))) };
}

/** Unit vector at continuous face coordinates (a, b). */
export function fromFace(face: number, a: number, b: number): V3 {
  const F = FACES[face];
  const tu = Math.tan((a / N * 2 - 1) / Q);
  const tv = Math.tan((b / N * 2 - 1) / Q);
  return norm([
    F.n[0] + F.u[0] * tu + F.v[0] * tv,
    F.n[1] + F.u[1] * tu + F.v[1] * tv,
    F.n[2] + F.u[2] * tu + F.v[2] * tv,
  ]);
}

export const tileCenter = (face: number, i: number, j: number) => fromFace(face, i + 0.5, j + 0.5);

/** Walk `tiles` along the great circle through p with heading f; returns the new p and f. */
export function walk(p: V3, f: V3, tiles: number): { p: V3; f: V3 } {
  const t = tiles / RADIUS;
  const c = Math.cos(t), s = Math.sin(t);
  const np = norm(add(scale(p, c), scale(f, s)));
  const nf = add(scale(f, c), scale(p, -s));
  return { p: np, f: tangent(np, nf) };
}

/** Right-hand side vector for heading f at p (screen right). */
export const rightOf = (p: V3, f: V3) => norm(cross(f, p));

/** Rotate heading f about p by `a` radians (positive turns right). */
export function turn(p: V3, f: V3, a: number): V3 {
  const r = rightOf(p, f);
  return tangent(p, add(scale(f, Math.cos(a)), scale(r, Math.sin(a))));
}

/** Project v onto the tangent plane at p and normalise. */
export function tangent(p: V3, v: V3): V3 {
  const t = sub(v, scale(p, dot(v, p)));
  const l = Math.hypot(t[0], t[1], t[2]);
  if (l < 1e-9) {
    const alt: V3 = Math.abs(p[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
    return tangent(p, alt);
  }
  return [t[0] / l, t[1] / l, t[2] / l];
}

/** Initial great-circle heading at `from` toward `to`. */
export function bearingTo(from: V3, to: V3): V3 {
  return tangent(from, sub(to, scale(from, dot(to, from))));
}
