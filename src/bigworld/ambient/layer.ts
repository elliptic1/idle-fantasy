// The lively overworld's renderer and glue (Todd 2026-12-13): wildflowers (flowers.ts), farms by the
// towns (farms.ts) and the extra folk who live there (npcBehavior.ts via roadfolk.ts). The World
// (world.ts) makes one Ambient per seed and calls, each frame:
//   sync(chart)            when the chart was rebuilt: place the farms, clear trees and rocks off them,
//                          lay the flowers out (all once per rebuild, nothing per frame);
//   drawGround(view, pc)   flowers and the tilled soil, straight onto the ground (before the sprites);
//   queue(view, objs)      crop rows, fences, barns and scarecrows into the depth-sorted sprite list
//                          (pooled entries: no allocation per frame);
//   feet(pc, R, out)       barns as solid footprints for the heroes to walk round (sidestep.ts);
// and RoadFolk asks homes(place) for a farm's farmer and a town's pair of gossips. Only the cells and
// farms near the party are looked at; flowers on screen are capped.
import { CHUNK, generateChunk, type Chunk } from '../gen';
import { N, tileOf, walk, cross, tangent, type V3 } from '../sphere';
import { colAt, pxAt, rowAt, type Cam } from '../view3d';
import type { Chart } from '../stream';
import type { Ground3D } from '../ground3d';
import { hashId, type Home, type Place } from '../roadfolk';
import { ihash } from '../noise';
import { emptyLayout, layoutFlowers, type FlowerLayout } from './flowers';
import { chunkSampler, farmBox, farmPoint, farmsOf, FARMS_AT, inFarm, type Farm, type FarmPlace, type Sampler } from './farms';
import { barnSprite, CH, CROP_INDEX, CW, cropSprites, FH, flowerSprites, FW, scarecrowSprite } from './art';

/** Flowers drawn per frame at most (nearest first). */
export const MAX_DRAWN = 260;
/** Flowers are drawn within this many cells of the party. */
export const FLOWER_R = 18;
/** Farms are drawn within this many tiles of the party. */
export const FARM_DRAW = 60;
/** Trees and rocks are cleared this far round a farm (tiles): a yard, not a field in a thicket. */
export const CLEARING = 2.5;
/** Crops are drawn at this share of a prop's scale (they are low plants, half a tile apart). */
export const CROP_K = 0.72;
/** A barn's footprint radius (tiles). */
export const BARN_R = 1.2;

export interface View {
  ctx: CanvasRenderingContext2D; g3: Ground3D; cam: Cam; chart: Chart;
  /** Party altitude (the ground's reference height). */
  h0: number;
  W: number; H: number;
  /** Pixels per tile that scale sprites to 1 (world.ts PX_REF), and the props' extra scale (PROP_K). */
  pxRef: number; propK: number;
  clock: number;
}

interface Entry { d: number; draw: () => void }
/** Per farm, per chart: where it lies on the chart and its pooled sprite entries. */
interface FarmView {
  f: Farm;
  /** Chart coordinates of the field's middle, and of one tile along ax / ay. */
  ox: number; oy: number; ux: number; uy: number; vx: number; vy: number;
  rows: Entry[]; sides: Entry[]; barn: Entry; crow: Entry;
  /** Scarecrow spot (field coordinates). */
  ca: number; cb: number;
}

const POI_CLEAR: Partial<Record<string, number>> = { town: 6, port: 6, castle: 8 };

export class Ambient {
  private anchor: unknown = null;
  private flowers: FlowerLayout | null = null;
  private avoid: Uint8Array | null = null;
  private readonly farmsBy = new Map<string, Farm[]>();
  private readonly views = new Map<string, FarmView>();
  /** Farms on the current chart (with chart coordinates). */
  private shown: FarmView[] = [];
  private chart: Chart | null = null;
  private sampler: Sampler | null = null;
  private readonly placesNear = new Map<string, FarmPlace[]>();
  // Projection scratch (proj() writes here; no allocation).
  private sx = 0; private sy = 0; private sd = 0; private sk = 0;

  constructor(readonly seed: number) {}

  /** Chunks for placement: the chart's warm cache (generateChunk for any it does not have). */
  private chunk(face: number, cx: number, cy: number): Chunk {
    return this.chart ? this.chart.chunk(face, cx, cy) : generateChunk(this.seed, face, cx, cy);
  }

  /** Places in the chunks round a place (the same set whatever the chart: placement stays deterministic). */
  private nearPlaces(q: FarmPlace): FarmPlace[] {
    let out = this.placesNear.get(q.id);
    if (out) return out;
    out = [];
    const t = tileOf(q.p), cx = Math.floor(t.i / CHUNK), cy = Math.floor(t.j / CHUNK), per = N / CHUNK;
    for (let y = cy - 1; y <= cy + 1; y++) for (let x = cx - 1; x <= cx + 1; x++) {
      if (x < 0 || y < 0 || x >= per || y >= per) continue;
      for (const o of this.chunk(t.face, x, y).pois) out.push({ id: o.id, kind: o.kind, p: o.p });
    }
    if (!out.some(o => o.id === q.id)) out.push(q);
    this.placesNear.set(q.id, out);
    if (this.placesNear.size > 256) this.placesNear.delete(this.placesNear.keys().next().value!);
    return out;
  }

  /**
   * The farms of a place, deterministic: they keep clear of the farms of neighbouring places with a
   * smaller id (worked out first, the same way), whatever order the places are met in.
   */
  farmsOf(q: FarmPlace, depth = 0): Farm[] {
    let fs = this.farmsBy.get(q.id);
    if (fs) return fs;
    if (!FARMS_AT[q.kind]) return [];
    this.sampler ??= chunkSampler((f, x, y) => this.chunk(f, x, y));
    const near = this.nearPlaces(q), others: Farm[] = [];
    if (depth < 6) for (const o of near) if (o.id < q.id && FARMS_AT[o.kind]) others.push(...this.farmsOf(o, depth + 1));
    fs = farmsOf(this.seed, q, this.sampler, near, others);
    this.farmsBy.set(q.id, fs);
    if (this.farmsBy.size > 512) this.farmsBy.delete(this.farmsBy.keys().next().value!);
    return fs;
  }

  /** Extra folk by a place for RoadFolk: each farm's farmer, and a pair of gossips by a town or port. */
  homes(q: Place, blocked: (p: V3) => boolean): Home[] {
    const out: Home[] = [];
    if (!FARMS_AT[q.kind]) return out;
    const farms = this.farmsOf(q);
    for (const f of farms) {
      const n = (hashId(f.id) ^ 0x5a17c3) >>> 0;
      out.push({ id: `${f.id}#farmer`, n, home: f.c, leash: Math.max(0.8, Math.min(f.w, f.d) / 2 - 0.4), role: 'farmer', kind: 'farmer' });
    }
    // The gossips: two neighbours a step apart on the town's edge, who meet for a chat now and then.
    const h = ihash(this.seed ^ 0x6055, hashId(q.id), 1);
    const north = tangent(q.p, [0, 0, 1]), east = cross(north, q.p);
    for (let t = 0; t < 6; t++) {
      const a = ((h >>> 3) % 360 + t * 61) * Math.PI / 180, d = 5.5 + (h % 7) / 6;
      const dir: V3 = [north[0] * Math.cos(a) + east[0] * Math.sin(a), north[1] * Math.cos(a) + east[1] * Math.sin(a), north[2] * Math.cos(a) + east[2] * Math.sin(a)];
      const a0 = walk(q.p, dir, d), b0 = walk(a0.p, cross(a0.p, a0.f), 1.4).p;
      if (blocked(a0.p) || blocked(b0) || farms.some(f => inFarm(f, a0.p, 1) || inFarm(f, b0, 1))) continue;
      const n0 = (hashId(q.id) ^ 0x60551) >>> 0;
      out.push({ id: `${q.id}#gossip0`, n: n0, home: a0.p, leash: 1.6, role: 'gossip' });
      out.push({ id: `${q.id}#gossip1`, n: (n0 ^ 0x9e3779b1) >>> 0, home: b0, leash: 1.6, role: 'gossip' });
      break;
    }
    return out;
  }

  /** The chart was rebuilt (or this is the first frame): farms, clearings and flowers for it. */
  sync(chart: Chart) {
    if (chart.anchor === this.anchor && this.chart === chart) return;
    this.anchor = chart.anchor; this.chart = chart;
    const n = chart.n;
    if (!this.avoid || this.avoid.length !== n * n) { this.avoid = new Uint8Array(n * n); this.flowers = emptyLayout(n); }
    const avoid = this.avoid;
    avoid.fill(0);
    // Towns and places keep their ground clear of flowers.
    for (const q of chart.pois) this.mark(avoid, n, q.cx, q.cy, POI_CLEAR[q.kind] ?? 3);
    // Farms of the towns on the chart: where they lie on it, trees and rocks cleared off them.
    this.shown = [];
    for (const q of chart.pois) {
      if (!FARMS_AT[q.kind]) continue;
      for (const f of this.farmsOf(q)) {
        const v = this.place(chart, f);
        if (!v) continue;
        this.shown.push(v);
        this.clear(chart, v, avoid);
      }
    }
    layoutFlowers({ seed: this.seed, n, tiles: chart.tiles, palA: chart.palA, tid: chart.tid, cI: chart.cI, cJ: chart.cJ, alt: chart.alt, path: chart.path, props: chart.props, avoid }, this.flowers!);
  }

  private mark(avoid: Uint8Array, n: number, cx: number, cy: number, r: number) {
    for (let y = Math.max(0, Math.floor(cy - r)); y <= Math.min(n - 1, Math.ceil(cy + r)); y++)
      for (let x = Math.max(0, Math.floor(cx - r)); x <= Math.min(n - 1, Math.ceil(cx + r)); x++)
        if ((x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 <= r * r) avoid[y * n + x] = 1;
  }

  /** A farm on this chart: its chart coordinates, its pooled entries (made once per farm). */
  private place(chart: Chart, f: Farm): FarmView | null {
    const o = chart.toChart(f.c), a = chart.toChart(farmPoint(f, 1, 0)), b = chart.toChart(farmPoint(f, 0, 1));
    if (!o || !a || !b) return null;
    const m = 8, n = chart.n;
    if (o.x < m || o.y < m || o.x > n - m || o.y > n - m) return null;
    let v = this.views.get(f.id);
    if (!v) {
      const rows: Entry[] = [], sides: Entry[] = [];
      v = { f, ox: 0, oy: 0, ux: 0, uy: 0, vx: 0, vy: 0, rows, sides, barn: { d: 0, draw: () => {} }, crow: { d: 0, draw: () => {} }, ca: 0, cb: 0 };
      const fv = v;
      for (let r = 0; r < f.d * 2; r++) rows.push({ d: 0, draw: () => this.drawRow(fv, r) });
      for (let s = 0; s < 4; s++) sides.push({ d: 0, draw: () => this.drawSide(fv, s) });
      v.barn.draw = () => this.drawBill(fv, fv.f.barn.a, fv.f.barn.b, barnSprite(fv.f.h >>> 5), 1);
      // The scarecrow stands in the middle of a plot, between two rows.
      const plot = f.h % f.plots.length, pd = f.d / f.plots.length;
      v.ca = ((f.h >>> 7) % 3 - 1) * (f.w / 4); v.cb = -f.d / 2 + pd * (plot + 0.5);
      v.crow.draw = () => this.drawBill(fv, fv.ca, fv.cb, scarecrowSprite(), 0.9);
      this.views.set(f.id, v);
      if (this.views.size > 256) this.views.delete(this.views.keys().next().value!);
    }
    v.ox = o.x; v.oy = o.y; v.ux = a.x - o.x; v.uy = a.y - o.y; v.vx = b.x - o.x; v.vy = b.y - o.y;
    return v;
  }

  /** Clear trees, rocks and reeds off a farm and a yard round it (CLEARING), and keep flowers off the farm. */
  private clear(chart: Chart, v: FarmView, avoid: Uint8Array) {
    // Flowers stand anywhere in their cell: keep them off every cell that reaches the farm (+0.75 tiles).
    const n = chart.n, bx = farmBox(v.f, CLEARING), fb = farmBox(v.f, Math.min(CLEARING, 1.75));
    const det = v.ux * v.vy - v.uy * v.vx;
    if (Math.abs(det) < 1e-9) return;
    const r = Math.hypot(bx.a1 - bx.a0, bx.b1 - bx.b0) / 2 + 1;
    const mx = v.ox + (bx.a0 + bx.a1) / 2 * v.ux + (bx.b0 + bx.b1) / 2 * v.vx, my = v.oy + (bx.a0 + bx.a1) / 2 * v.uy + (bx.b0 + bx.b1) / 2 * v.vy;
    for (let y = Math.max(0, Math.floor(my - r)); y <= Math.min(n - 1, Math.ceil(my + r)); y++)
      for (let x = Math.max(0, Math.floor(mx - r)); x <= Math.min(n - 1, Math.ceil(mx + r)); x++) {
        const dx = x + 0.5 - v.ox, dy = y + 0.5 - v.oy;
        const a = (dx * v.vy - dy * v.vx) / det, b = (v.ux * dy - v.uy * dx) / det;
        if (a < bx.a0 || a > bx.a1 || b < bx.b0 || b > bx.b1) continue;
        const k = y * n + x;
        chart.props[k] = 0;
        if (a >= fb.a0 && a <= fb.a1 && b >= fb.b0 && b <= fb.b1) avoid[k] = 1;
      }
  }

  /** Project chart point (cx, cy) on the ground: sets sx, sy, sd, sk; false behind the camera. */
  private proj(v: View, cx: number, cy: number, lift = 0) {
    const g = v.g3, dx = cx - g.camX, dy = cy - g.camY, det = g.fx * g.ry - g.fy * g.rx || 1;
    const d = (dx * g.ry - dy * g.rx) / det;
    if (d < 2) return false;
    const lat = (g.fx * dy - g.fy * dx) / det;
    this.sd = d; this.sx = colAt(v.cam, d, lat);
    this.sy = rowAt(v.cam, d, g.altAt(v.chart, cx, cy) - v.h0 + lift);
    this.sk = pxAt(v.cam, d) / v.pxRef;
    return true;
  }

  /** Is the ground at the last projected spot hidden behind nearer terrain? */
  private hidden(v: View, top = 0) {
    return v.g3.occAt(this.sx, this.sd - 0.6) < this.sy - top || this.sd > v.g3.nearReach(this.sx) - 0.8;
  }

  /** Flowers near the party (nearest first, capped) and the farms' tilled soil: straight onto the ground. */
  drawGround(v: View, pc: { x: number; y: number } | null) {
    if (!pc || !this.flowers || this.chart !== v.chart) return;
    this.drawSoil(v, pc);
    const lay = this.flowers, ctx = v.ctx, n = v.chart.n, atlas = flowerSprites();
    const px = Math.floor(pc.x), py = Math.floor(pc.y);
    let drawn = 0;
    for (let r = 0; r <= FLOWER_R && drawn < MAX_DRAWN; r++) {
      for (let y = py - r; y <= py + r && drawn < MAX_DRAWN; y++) {
        if (y < 1 || y >= n - 1) continue;
        const ring = y === py - r || y === py + r;
        for (let x = px - r; x <= px + r; x += ring ? 1 : 2 * r || 1) {
          if (x < 1 || x >= n - 1) continue;
          const k = y * n + x;
          for (let q = lay.start[k], e = lay.start[k + 1]; q < e; q++) {
            if (!this.proj(v, lay.x[q], lay.y[q])) continue;
            const s = this.sk * v.propK, w = FW * s;
            if (w < 2.5 || this.sx < -8 || this.sx > v.W + 8 || this.sy < 0 || this.sy > v.H + 8) continue;
            if (this.hidden(v, 1)) continue;
            const sway = s > 0.9 ? Math.round(Math.sin(v.clock * 1.8 + lay.ph[q] * 0.0245) * 0.6 * s) : 0;
            const dw = Math.max(1, Math.round(w)), dh = Math.max(1, Math.round(FH * s));
            ctx.drawImage(atlas, lay.spr[q] * FW, 0, FW, FH, Math.round(this.sx - dw / 2) + sway, Math.round(this.sy - dh + s), dw, dh);
            if (++drawn >= MAX_DRAWN) break;
          }
        }
      }
    }
  }

  /** Field point (a, b) of a farm to chart coordinates, then projected (sx, sy...). */
  private projF(v: View, fv: FarmView, a: number, b: number, lift = 0) {
    return this.proj(v, fv.ox + a * fv.ux + b * fv.vx, fv.oy + a * fv.uy + b * fv.vy, lift);
  }

  /** The tilled soil: strips across the field, furrow and ridge in turn (a fresh plot darker). */
  private drawSoil(v: View, pc: { x: number; y: number }) {
    const ctx = v.ctx;
    for (const fv of this.shown) {
      if (Math.hypot(fv.ox - pc.x, fv.oy - pc.y) > FARM_DRAW) continue;
      const f = fv.f, rows = f.d * 2, pd = f.d / f.plots.length;
      for (let r = 0; r < rows; r++) {
        const b0 = -f.d / 2 + r * 0.5, b1 = b0 + 0.5;
        const fresh = f.plots[Math.min(f.plots.length - 1, Math.floor((b0 + 0.25 + f.d / 2) / pd))] === 'tilled';
        // Furrow (lower half) and ridge (upper half) of the row.
        for (let h = 0; h < 2; h++) {
          const s0 = b0 + h * 0.25, s1 = h ? b1 : b0 + 0.25;
          if (!this.projF(v, fv, -f.w / 2, s0)) continue; const x0 = this.sx, y0 = this.sy;
          if (!this.projF(v, fv, f.w / 2, s0)) continue; const x1 = this.sx, y1 = this.sy;
          if (!this.projF(v, fv, f.w / 2, s1)) continue; const x2 = this.sx, y2 = this.sy;
          if (!this.projF(v, fv, -f.w / 2, s1)) continue; const x3 = this.sx, y3 = this.sy;
          if (!this.projF(v, fv, 0, (s0 + s1) / 2) || this.hidden(v)) continue;
          if (Math.max(y0, y1, y2, y3) < 0 || Math.min(y0, y1, y2, y3) > v.H || Math.max(x0, x1, x2, x3) < 0 || Math.min(x0, x1, x2, x3) > v.W) continue;
          ctx.fillStyle = h === 0 ? (fresh ? '#4e3220' : '#5e3e26') : (fresh ? '#6a4628' : '#7a5432');
          ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.lineTo(x2, y2); ctx.lineTo(x3, y3); ctx.closePath(); ctx.fill();
        }
      }
    }
  }

  /** Crop rows, fences, barns and scarecrows into the sorted sprite list (pooled entries). */
  queue(v: View, objs: Entry[], pc: { x: number; y: number } | null) {
    if (!pc || this.chart !== v.chart) return;
    for (const fv of this.shown) {
      if (Math.hypot(fv.ox - pc.x, fv.oy - pc.y) > FARM_DRAW) continue;
      const f = fv.f;
      if (!this.projF(v, fv, 0, 0) || this.sd > 70) continue;
      for (let r = 0; r < fv.rows.length; r++) if (this.projF(v, fv, 0, -f.d / 2 + r * 0.5 + 0.25)) { fv.rows[r].d = this.sd; objs.push(fv.rows[r]); }
      for (let s = 0; s < 4; s++) {
        const a = s === 1 ? f.w / 2 : s === 3 ? -f.w / 2 : 0, b = s === 0 ? -f.d / 2 : s === 2 ? f.d / 2 : 0;
        if (this.projF(v, fv, a, b)) { fv.sides[s].d = this.sd; objs.push(fv.sides[s]); }
      }
      if (this.projF(v, fv, f.barn.a, f.barn.b)) { fv.barn.d = this.sd; objs.push(fv.barn); }
      if (this.projF(v, fv, fv.ca, fv.cb)) { fv.crow.d = this.sd - 0.05; objs.push(fv.crow); }
    }
  }

  /** One row of plants (every half tile), the crop of its plot. */
  private drawRow(fv: FarmView, r: number) {
    const v = this.view;
    if (!v) return;
    const f = fv.f, b = -f.d / 2 + r * 0.5 + 0.25, pd = f.d / f.plots.length;
    const crop = f.plots[Math.min(f.plots.length - 1, Math.floor((b + f.d / 2) / pd))];
    if (crop === 'tilled') return;
    const atlas = cropSprites(), sx0 = CROP_INDEX[crop] * CW, ctx = v.ctx;
    const step = 0.5;
    for (let a = -f.w / 2 + 0.25; a < f.w / 2; a += step) {
      if (Math.abs(a - fv.ca) < 0.3 && Math.abs(b - fv.cb) < 0.3) continue;   // the scarecrow's spot
      if (!this.projF(v, fv, a, b)) continue;
      const s = this.sk * v.propK * CROP_K, w = CW * s;
      if (w < 2 || this.sx < -10 || this.sx > v.W + 10 || this.sy < -4 || this.sy > v.H + 16) continue;
      if (this.hidden(v, 2)) continue;
      const dw = Math.max(1, Math.round(w)), dh = Math.max(1, Math.round(CH * s));
      const sway = crop === 'wheat' || crop === 'corn' ? Math.round(Math.sin(v.clock * 1.4 + a * 1.7 + b) * 0.5 * s) : 0;
      ctx.drawImage(atlas, sx0, 0, CW, CH, Math.round(this.sx - dw / 2) + sway, Math.round(this.sy - dh + s), dw, dh);
    }
  }

  /** One side of the fence: posts every tile, two rails; a gate gap on the side facing the town. */
  private drawSide(fv: FarmView, side: number) {
    const v = this.view;
    if (!v) return;
    const f = fv.f, ctx = v.ctx;
    const along = side === 0 || side === 2, len = along ? f.w : f.d;
    const sb = side === 0 ? -1 : side === 2 ? 1 : 0, sa = side === 1 ? 1 : side === 3 ? -1 : 0;
    const gateSide = along && sb === f.gate.side;
    const pts = Math.round(len) + 1;
    let lx = 0, ly = 0, lt = 0, have = false;
    for (let i = 0; i < pts; i++) {
      const t = -len / 2 + len * i / (pts - 1);
      const a = along ? t : sa * f.w / 2, b = along ? sb * f.d / 2 : t;
      const inGate = gateSide && Math.abs(a - f.gate.a) < 0.9;
      if (!this.projF(v, fv, a, b)) { have = false; continue; }
      const s = this.sk * v.propK;
      if (this.hidden(v, 9 * s)) { have = false; continue; }
      const x = Math.round(this.sx), y = Math.round(this.sy), ph = Math.max(2, Math.round(9 * s)), pw = Math.max(1, Math.round(1.6 * s));
      if (have && !inGate) {
        // Rails from the last post to this one.
        ctx.strokeStyle = '#8a6238'; ctx.lineWidth = Math.max(1, s * 1.1);
        ctx.beginPath();
        ctx.moveTo(lx, ly - lt * 0.75); ctx.lineTo(x, y - ph * 0.75);
        ctx.moveTo(lx, ly - lt * 0.4); ctx.lineTo(x, y - ph * 0.4);
        ctx.stroke();
      }
      if (!inGate || Math.abs(a - f.gate.a) > 0.6) {
        ctx.fillStyle = '#4a321c'; ctx.fillRect(x - pw / 2 - 0.5, y - ph - 0.5, pw + 1, ph + 1);
        ctx.fillStyle = '#9a7044'; ctx.fillRect(x - pw / 2, y - ph, pw, ph);
      }
      lx = x; ly = y; lt = ph; have = !inGate;
    }
  }

  /** A billboard at field point (a, b), scaled like the props. */
  private drawBill(fv: FarmView, a: number, b: number, spr: { c: HTMLCanvasElement; ox: number; oy: number }, scale: number) {
    const v = this.view;
    if (!v || !this.projF(v, fv, a, b)) return;
    const s = this.sk * v.propK * scale;
    if (s * spr.c.height < 3) return;
    const occ = v.g3.occAt(this.sx, this.sd - 0.6);
    if (occ < this.sy - spr.oy * s) return;
    const dx = Math.round(this.sx - spr.ox * s), dy = Math.round(this.sy - spr.oy * s), w = Math.max(1, Math.round(spr.c.width * s)), h = Math.max(1, Math.round(spr.c.height * s));
    if (occ < this.sy) {
      v.ctx.save(); v.ctx.beginPath(); v.ctx.rect(0, 0, v.W, Math.ceil(occ)); v.ctx.clip();
      v.ctx.drawImage(spr.c, dx, dy, w, h);
      v.ctx.restore();
    } else v.ctx.drawImage(spr.c, dx, dy, w, h);
  }

  /** The view of this frame, for the pooled entries' draw calls (set by begin()). */
  private view: View | null = null;
  /** Start a frame: remember the view for the sprite entries drawn later in the frame. */
  begin(v: View) { this.view = v; }

  /** Barns near chart point pc as solid footprints (chart coordinates, radius in tiles). */
  feet(pc: { x: number; y: number }, R: number, out: { x: number; y: number; r: number }[]) {
    for (const fv of this.shown) {
      const x = fv.ox + fv.f.barn.a * fv.ux + fv.f.barn.b * fv.vx, y = fv.oy + fv.f.barn.a * fv.uy + fv.f.barn.b * fv.vy;
      if (Math.abs(x - pc.x) <= R + 2 && Math.abs(y - pc.y) <= R + 2) out.push({ x, y, r: BARN_R });
    }
  }

  /** The flowers laid out on the current chart (for QA and the tests). */
  get flowerLayout(): FlowerLayout | null { return this.flowers; }
  /** Farms on the current chart (for QA and the screenshot tool). */
  get farms(): readonly Farm[] { return this.shown.map(v => v.f); }
}

