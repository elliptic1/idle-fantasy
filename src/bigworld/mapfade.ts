// The way out of the world and onto the map, with nothing jumping (Todd 2026-12-22: "I want it to fade
// into the world map smoothly, with the features in the right place").
//
// Past the high view the scout camera tips over until it looks straight down (scoutcam.ts, levels 4..5).
// While it does, the map's own terrain is laid flat on the ground under that same camera and fades in over
// the world: every hill, wood, river and town is drawn where the world has it, all the way. At level 5 the
// picture is the flat map, and main.ts opens the real Map on exactly that view: same centre, same scale,
// turned the way the party was looking (so not north up; the N button turns it back).
//
// The terrain comes from the Map's renderer in three square-on sheets round the party, each 4x wider and
// coarser than the last, so the ground out to the horizon is covered. Pure: no DOM.
import { mapEndPx } from './scoutcam';
import { angle, cross, dot, norm, RADIUS, tangent, type V3 } from './sphere';
import { viewH, viewK, viewW, type GlobeView } from './mapview';
import { CX, PARTY_Y, VH, VW, type Cam } from './view3d';

/** Where the world canvas lies in the window (CSS px). */
export interface CanvasBox { left: number; top: number; width: number; height: number }
/** The full-screen Map's buffer, its scale and where the party stands in it at the handoff. */
export interface MapShape { w: number; h: number; tpp: number; x: number; y: number }

/** Width of a canvas pixel over its height: the world canvas is stretched to the phone's shape. */
export const boxAspect = (b: CanvasBox) => (b.width / VW) / (b.height / VH);

/** The Map's shape at the handoff, for a window of `vw` x `vh` CSS px drawn at `px` CSS px a map pixel. */
export function mapShape(box: CanvasBox, vw: number, vh: number, px: number): MapShape {
  const w = Math.max(60, Math.round(vw / px)), h = Math.max(60, Math.round(vh / px));
  return {
    w, h, tpp: (vw / w) / (box.width / VW * mapEndPx),
    x: (box.left + box.width * CX / VW) * w / vw, y: (box.top + box.height * PARTY_Y / VH) * h / vh,
  };
}

/** A map view with the party `p` at the shape's spot, screen-up along `up`, at `scale` times its tiles a pixel. */
export function alignedView(p: V3, up: V3, s: MapShape, home?: V3, scale = 1): GlobeView {
  const u = tangent(p, up), r = norm(cross(u, p)), t = s.tpp * scale;
  const a = -(s.x - s.w / 2) * t / RADIUS, b = (s.y - s.h / 2) * t / RADIUS;
  const c = norm([p[0] + r[0] * a + u[0] * b, p[1] + r[1] * a + u[1] * b, p[2] + r[2] * a + u[2] * b]);
  return { c, u: tangent(c, u), zoom: RADIUS / t / (Math.min(s.w, s.h) / 2), w: s.w, h: s.h, home };
}

/** Camera depth of the flat ground on screen row `y`, on the planet's curve (view3d.ts drop); NaN: sky. */
export function groundDepth(c: Cam, y: number): number {
  const Y = y - c.hy, C = c.f * c.h - Y * c.dp;
  if (C <= 0) return Y > 0 ? c.f * c.h / Y : NaN;   // the party's row and nearer: no curve
  const D = Y * Y - 2 * c.f / c.rv * C;
  if (D < 0 || Y <= 0) return NaN;
  return c.dp + 2 * C / (Y + Math.sqrt(D));
}

/** One sheet of map terrain and the view it was drawn for. */
export interface Sheet { view: GlobeView; tpp: number; px: Uint32Array }

/**
 * Lay the sheets (finest first) on the ground under camera `c`, the party at `p` looking along `up`, into
 * an `ow` x `oh` picture of the whole screen. Sky and ground no sheet reaches stay clear.
 */
export function paintSheets(out: Uint32Array, ow: number, oh: number, c: Cam, p: V3, up: V3, sheets: readonly Sheet[]) {
  const u = tangent(p, up), r = norm(cross(u, p));
  // Sheet pixel of the ground `lat` right and `fwd` ahead of the party: straight lines, this near.
  const S = sheets.map(s => {
    const v = s.view, e = cross(v.u, v.c), k = viewK(v), kt = k / RADIUS;
    return { px: s.px, tpp: s.tpp, w: viewW(v), h: viewH(v),
      x0: viewW(v) / 2 + dot(p, e) * k, xl: dot(r, e) * kt, xf: dot(u, e) * kt,
      y0: viewH(v) / 2 - dot(p, v.u) * k, yl: -dot(r, v.u) * kt, yf: -dot(u, v.u) * kt };
  });
  for (let oy = 0, o = 0; oy < oh; oy++) {
    const d = groundDepth(c, (oy + 0.5) * VH / oh);
    if (!(d > 0)) { out.fill(0, o, o += ow); continue; }
    const fwd = d - c.dp, dl = VW / ow * d / c.f, l0 = (0.5 - CX * ow / VW) * dl;
    // Far off, a coarser sheet: many fine pixels under one of the screen's would only sparkle.
    let first = 0;
    while (first < S.length - 1 && S[first].tpp * 2.5 < dl) first++;
    for (let ox = 0, lat = l0; ox < ow; ox++, lat += dl, o++) {
      let q = 0;
      for (let i = first; i < S.length; i++) {
        const s = S[i], x = Math.floor(s.x0 + s.xl * lat + s.xf * fwd), y = Math.floor(s.y0 + s.yl * lat + s.yf * fwd);
        if (x >= 0 && y >= 0 && x < s.w && y < s.h) { q = s.px[y * s.w + x]; break; }
      }
      out[o] = q;
    }
  }
}

/** Sheets, finest first: how much coarser than the Map each is. */
const SCALES = [1, 4, 16];
/** Drawn ahead of time, in this order. */
const ORDER = [1, 0, 2];
/** Scout level from which the sheets are got ready, and past which a missing one is drawn at once. */
const READY_FROM = 3.4, URGENT = 4.05;

export interface SheetSource {
  /** Draw the map terrain for a view; `missing`: rivers or cells still to come, worth another go later. */
  render(v: GlobeView): { px: Uint32Array; missing: boolean };
  /** The same a few ms a call, on a terrain got ready first; null until it is drawn. */
  start(v: GlobeView): () => { px: Uint32Array; missing: boolean } | null;
}

/** Keeps the sheets round the party while the camera is high: a little work a frame, never two sheets at once. */
export class MapSheets {
  private slots: ({ sheet: Sheet; p: V3; at: number; tries: number; missing: boolean; w: number } | null)[] = SCALES.map(() => null);
  private work: { i: number; view: GlobeView; p: V3; step: ReturnType<SheetSource['start']> } | null = null;
  private last = -Infinity;
  constructor(private readonly src: SheetSource) {}

  /** The sheets that are ready, finest first. */
  get sheets(): Sheet[] { return this.slots.flatMap(s => s ? [s.sheet] : []); }
  get ready() { return this.slots.every(Boolean); }

  /** `now` in ms. */
  step(level: number, p: V3, up: V3, shape: MapShape, home: V3, now: number) {
    if (level < READY_FROM) { this.work = null; return; }
    const gone = (i: number) => { const s = this.slots[i]; return !s || s.w !== shape.w || Math.abs(s.sheet.tpp / (shape.tpp * SCALES[i]) - 1) > 0.01 || angle(s.p, p) * RADIUS > shape.h * 0.4 * s.sheet.tpp; };
    if (level >= URGENT) {
      // On the way over: only what is missing altogether, so the picture never changes under the fade.
      this.work = null;
      const i = SCALES.findIndex((_, k) => gone(k));
      if (i >= 0) { const view = alignedView(p, up, shape, home, SCALES[i]); this.keep(i, view, this.src.render(view), p, now); }
      return;
    }
    if (this.work) {
      const w = this.work, got = w.step();
      if (got) { this.work = null; this.keep(w.i, w.view, got, w.p, now); }
      return;
    }
    if (now - this.last < 250) return;
    const old = (i: number) => {
      const s = this.slots[i]!;
      return angle(s.p, p) * RADIUS > shape.h * 0.12 * s.sheet.tpp || (s.missing && s.tries < 4 && now - s.at > 1500);
    };
    const i = ORDER.find(gone) ?? ORDER.find(old);
    if (i === undefined) return;
    const view = alignedView(p, up, shape, home, SCALES[i]);
    this.work = { i, view, p, step: this.src.start(view) };
  }

  private keep(i: number, view: GlobeView, { px, missing }: { px: Uint32Array; missing: boolean }, p: V3, now: number) {
    const was = this.slots[i];
    const same = was && angle(was.p, p) * RADIUS < viewH(view) * 0.12 * was.sheet.tpp;
    this.slots[i] = { sheet: { view, tpp: RADIUS / viewK(view), px }, p, at: now, tries: same ? was.tries + 1 : 0, missing, w: viewW(view) };
    this.last = now;
  }
}
