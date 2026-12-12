// Globe preloading (Todd, 2026-12-12): the hometown reveal and the first Map view used to draw the
// globe from a lazy level-of-detail cube-map that fills in 2500 cells a frame, so the globe showed
// chunky coarse cells and sharpened a few seconds later. These helpers compute exactly the cells a
// view will need ahead of time, in small time slices, so the first frame is already at full detail.
// Pure: no DOM.
import { BASE, levelFor, MAX_LEVEL, type GlobeTerrain } from './globe-terrain';
import { viewK, unprojectGlobe, type GlobeView } from './mapview';
import { cross, dot, faceCoords, faceOf, fromFace, N } from './sphere';

/** The reveal's globe: from this zoom (close on the party) back to this one (the whole world). */
export const REVEAL_ZOOM_FROM = 400;
export const REVEAL_ZOOM_TO = 1.1;

/** Buffer size of the hometown reveal for a screen aspect (about 150 pixels on the short side). */
export function revealSize(aspect: number) {
  return aspect >= 1 ? { w: Math.round(150 * aspect), h: 150 } : { w: 150, h: Math.round(150 / aspect) };
}

/** The reveal's zoom for k in 0..1 (log-linear from close up to the whole world). */
export const revealZoom = (k: number) => Math.exp(Math.log(REVEAL_ZOOM_FROM) + (Math.log(REVEAL_ZOOM_TO) - Math.log(REVEAL_ZOOM_FROM)) * k);

/** The lowest zoom that still uses terrain level lvl (levelFor rounds log2(4.4 zoom)). */
const zoomWhereLevelStarts = (lvl: number) => 2 ** (lvl - 0.5) / 4.4;

/**
 * Every terrain cell a view shows at level lvl, for any zoom in [zoomLo, ...) up to the level's top:
 * the cells under the widest window (zoomLo) cover every narrower one, since the views are nested
 * around the same centre. Found per cube face (a bounding box of the window in face cells, then the
 * cells whose centres project into the window) and computed in slices of about 'slice' cells.
 */
export function* warmLevel(terrain: GlobeTerrain, base: GlobeView, w: number, h: number, lvl: number, zoomLo: number, slice = 1500): Generator<void> {
  const n = BASE << lvl, s = N / n;
  const v: GlobeView = { c: base.c, u: base.u, w, h, zoom: zoomLo };
  const K = viewK(v), e = cross(v.u, v.c);
  // A cell's centre can sit a cell and a half outside the pixel that lands in it.
  const margin = K * (Math.PI / 2) / n * 1.6 + 1;
  const boxes = new Map<number, [number, number, number, number]>();
  const see = (x: number, y: number) => {
    const p = unprojectGlobe(v, x, y);
    if (!p) return;
    const f = faceOf(p), fc = faceCoords(p, f), b = boxes.get(f);
    if (!b) boxes.set(f, [fc.a, fc.a, fc.b, fc.b]);
    else { b[0] = Math.min(b[0], fc.a); b[1] = Math.max(b[1], fc.a); b[2] = Math.min(b[2], fc.b); b[3] = Math.max(b[3], fc.b); }
  };
  const G = 48;
  for (let iy = 0; iy <= G; iy++) for (let ix = 0; ix <= G; ix++) see(ix / G * w, iy / G * h);
  for (let x = 0; x <= w; x++) { see(x, 0); see(x, h); }
  for (let y = 0; y <= h; y++) { see(0, y); see(w, y); }
  const pxPerCell = K * (Math.PI / 2) / n, pad = Math.ceil(Math.max(w, h) / G / pxPerCell) + 6;
  let count = 0;
  for (const [f, b] of boxes) {
    const i0 = Math.max(0, Math.floor(b[0] / s) - pad), i1 = Math.min(n - 1, Math.floor(b[1] / s) + pad);
    const j0 = Math.max(0, Math.floor(b[2] / s) - pad), j1 = Math.min(n - 1, Math.floor(b[3] / s) + pad);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const a = (i + 0.5) * s, bb = (j + 0.5) * s, p = fromFace(f, a, bb);
      if (dot(p, v.c) < -0.15) continue;
      const x = w / 2 + dot(p, e) * K, y = h / 2 - dot(p, v.u) * K;
      if (x < -margin || x > w + margin || y < -margin || y > h + margin) continue;
      terrain.at(f, a, bb, lvl);
      if (++count % slice === 0) yield;
    }
  }
  // The limb: a pixel there spans many cells, so a pass at 4 samples a pixel over the outer ring.
  if (Math.hypot(w, h) / 2 / K > 0.8) {
    for (let y = 0; y < h * 4; y++) for (let x = 0; x < w * 4; x++) {
      const X = ((x + 0.5) / 4 - w / 2) / K, Y = (h / 2 - (y + 0.5) / 4) / K, r2 = X * X + Y * Y;
      if (r2 < 0.64 || r2 > 1) continue;
      const p = unprojectGlobe(v, (x + 0.5) / 4, (y + 0.5) / 4);
      if (!p) continue;
      const f = faceOf(p), fc = faceCoords(p, f);
      terrain.at(f, fc.a, fc.b, lvl);
      if (++count % slice === 0) yield;
    }
  }
}

/** All the levels of the reveal's pull-back, finest first. */
export function* warmReveal(terrain: GlobeTerrain, base: GlobeView, aspect: number): Generator<void> {
  const { w, h } = revealSize(aspect);
  const hi = levelFor(REVEAL_ZOOM_FROM), lo = levelFor(REVEAL_ZOOM_TO);
  for (let lvl = hi; lvl >= lo; lvl--) {
    const zoomLo = lvl === lo ? REVEAL_ZOOM_TO : Math.max(REVEAL_ZOOM_TO, zoomWhereLevelStarts(lvl));
    yield* warmLevel(terrain, base, w, h, lvl, zoomLo);
  }
}

/** The Map's first view (a short-side buffer of 180 or the full-screen shape) around a point. */
export function* warmMapView(terrain: GlobeTerrain, base: GlobeView, shapes: { w: number; h: number }[], zoom: number): Generator<void> {
  const lvl = levelFor(zoom);
  for (const s of shapes) yield* warmLevel(terrain, base, s.w, s.h, Math.min(MAX_LEVEL, lvl), zoom);
}

/** Runs a warm-up generator in time slices with the terrain's per-frame budget lifted. */
export class Warmer {
  private gen: Generator<void> | null = null;
  done = false;
  constructor(private terrain: GlobeTerrain, private make: () => Generator<void>) {}
  /** Work for about ms milliseconds; true once everything is computed. */
  step(ms: number, now: () => number = () => performance.now()): boolean {
    if (this.done) return true;
    this.gen ??= this.make();
    const t = this.terrain, old = t.budget;
    t.budget = Infinity;
    try {
      const end = now() + ms;
      do { if (this.gen.next().done) { this.done = true; break; } } while (now() < end);
    } finally { t.budget = old; }
    return this.done;
  }
  /** Start over (the view's shape changed). */
  restart() { this.gen = null; this.done = false; }
}
