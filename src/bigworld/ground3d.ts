// Overworld ground renderer for the chase camera (design §3.3): a per-column heightfield ray-march
// ("voxel space", Mode-7 on steroids) into a 180x320 pixel buffer that is blitted 1:1 and scaled up
// with nearest-neighbour, so everything stays pixel art.
//   near field: the 96x96 tile chart, with textured pixel tiles per biome, hillshade, water shimmer,
//               shorelines, rivers, fords, bridges and roads;
//   far field:  the low-res heightfield (skyline cells, design §3.2) out to the horizon, in haze.
// Each column also records an occlusion profile (the highest terrain nearer than each depth bin) so
// sprites behind a ridge are clipped, and a depth buffer for tap picking.
import { BIOMES } from '../palettes';
import { BLOCKED, TILE_KINDS, Tile, WATER } from './gen';
import type { Heightfield } from './skyline';
import { RADIUS, type V3 } from './sphere';
import { WIN, type Chart } from './stream';
import { CX, VH, VW, drop, depthOfRow, stepAt, type Cam } from './view3d';

// Ground colours per (palette, tile type).
const mix = (a: number[], b: number[], k: number) => a.map((v, i) => Math.round(v * (1 - k) + b[i] * k));
const COLORS: number[][] = [];
BIOMES.forEach(b => {
  const grey = [118, 116, 128];
  COLORS.push(
    b.turf,                                   // Ground
    b.path,                                   // Road
    mix(b.water, [236, 226, 180], 0.32),      // Shallows
    mix(b.water, [10, 20, 60], 0.28),         // Sea
    mix(b.path, grey, 0.62).map(v => v - 18), // Mountain
    b.turf.map(v => Math.round(v * 0.72)),    // Forest
    b.turf,                                   // Flowers
    mix(b.path, [250, 240, 200], 0.4),        // Sand
    mix(b.path, grey, 0.5).map(v => v - 34),  // Cliff
    mix([226, 236, 246], b.water, 0.08),      // Snow
    mix(b.turf, b.water, 0.42).map(v => Math.round(v * 0.82)), // Marsh
    mix(b.water, [40, 110, 170], 0.25),       // River
    mix(b.water, [236, 226, 180], 0.5),       // Ford
    [150, 104, 62],                           // Bridge
  );
});
export const COLOR_FLAT = Int16Array.from(COLORS.flat());

/** Occlusion depth bins (tiles): geometric, 4 .. ~1300. */
export const NB = 40;
const BD = Float32Array.from({ length: NB }, (_, k) => 4 * Math.pow(1.16, k));
/** Far-field view distance (tiles) at full quality. */
export const FAR_MAX = 700;

const hash3 = (s: number, x: number, y: number) => {
  let v = (s ^ Math.imul(x, 0x45d9f3b) ^ Math.imul(y, 0x27d4eb2d)) >>> 0;
  v = Math.imul(v ^ v >>> 16, 0x7feb352d);
  v = Math.imul(v ^ v >>> 15, 0x846ca68b);
  return (v ^ v >>> 16) >>> 0;
};
const c8 = (v: number) => v < 0 ? 0 : v > 255 ? 255 : v | 0;
const pack = (r: number, g: number, b: number) => (255 << 24 | c8(b) << 16 | c8(g) << 8 | c8(r)) >>> 0;

export interface GroundInput {
  cam: Cam;
  chart: Chart;
  hf: Heightfield;
  /** Party position and the camera's forward and right unit tangents there. */
  p: V3; fwd: V3; right: V3;
  /** Party ground altitude (tiles), smoothed. */
  h0: number;
  /** Sky gradient (top, middle, horizon) and the region-tinted haze. */
  sky: number[][]; haze: number[];
  /** Haze distance scale (tiles): smaller is foggier. */
  fog: number;
  clock: number;
  /** Columns per sample (1 full, 2 half) and the far-field distance. */
  step: number; far: number;
}

export class Ground3D {
  readonly img: ImageData;
  readonly px: Uint32Array;
  private readonly q: V3 = [0, 0, 1];
  /** Per column: screen row of the highest terrain nearer than each depth bin. */
  readonly occ = new Float32Array(VW * NB);
  /** Camera ground point in chart coordinates and the chart axes (per tile forward / right). */
  camX = 0; camY = 0; fx = 0; fy = 1; rx = 1; ry = 0;
  private det = 1;
  private input: GroundInput | null = null;
  private skyRow = new Uint32Array(VH);
  /** Per column: first non-sky row, and the near-field-only top (for silhouette smoothing). */
  private top = new Int16Array(VW);
  private nearTop = new Int16Array(VW);
  private readonly q2: V3 = [0, 0, 1];
  private step = 1;
  // Per depth step, shared by every column: depth, projected row base and height scale, texture
  // resolution and occlusion bin. Rebuilt when the camera changes.
  private kD = new Float32Array(512);
  private kBase = new Float32Array(512);
  private kScale = new Float32Array(512);
  private kRes = new Uint8Array(512);
  private kBin = new Int8Array(512);
  private kFog = new Float32Array(512);
  private kFogS = NaN;
  private kN = 0;
  private kCam: Cam | null = null;
  private kH0 = NaN;

  private tables(c: Cam, h0: number, fogS: number) {
    if (this.kCam === c && this.kH0 === h0 && this.kFogS === fogS) return;
    this.kCam = c; this.kH0 = h0; this.kFogS = fogS;
    // Rows under the bottom bar (about row 296 down) are hidden: start the march just above it.
    let d = depthOfRow(c, VH - 20), n = 0, bin = 0;
    while (n < 512 && d < 90) {
      this.kD[n] = d;
      this.kBase[n] = c.hy + c.f * (c.h + drop(c, d) + h0 * c.vz) / d;
      this.kScale[n] = c.f * c.vz / d;
      this.kRes[n] = d < 22 ? 8 : d < 36 ? 4 : 2;
      this.kFog[n] = d > 16 ? 1 - Math.exp(-(d - 16) / fogS) : 0;
      while (bin < NB && BD[bin] <= d) bin++;
      this.kBin[n] = bin;   // bins below this index are complete once this step is reached
      n++;
      d += stepAt(c, d) * 1.15;
    }
    this.kN = n;
  }

  constructor(img?: ImageData) {
    this.img = img ?? new ImageData(VW, VH);
    this.px = new Uint32Array(this.img.data.buffer);
  }

  /** Camera depth and lateral offset (tiles) of a chart point. */
  toCam(cx: number, cy: number) {
    const dx = cx - this.camX, dy = cy - this.camY;
    return { d: (dx * this.ry - dy * this.rx) / this.det, lat: (this.fx * dy - this.fy * dx) / this.det };
  }

  /** Chart point at camera depth d and lateral offset lat. */
  toChart(d: number, lat: number) {
    return { x: this.camX + this.fx * d + this.rx * lat, y: this.camY + this.fy * d + this.ry * lat };
  }

  /** Bilinear ground altitude (tiles) at a chart point (clamped to the chart). */
  altAt(chart: Chart, x: number, y: number) {
    const alt = chart.alt;
    const hx = Math.min(WIN - 2, Math.max(0, Math.floor(x - 0.5))), hy = Math.min(WIN - 2, Math.max(0, Math.floor(y - 0.5)));
    const ux = Math.min(1, Math.max(0, x - 0.5 - hx)), uy = Math.min(1, Math.max(0, y - 0.5 - hy)), k = hy * WIN + hx;
    return ((alt[k] * (1 - ux) + alt[k + 1] * ux) * (1 - uy) + (alt[k + WIN] * (1 - ux) + alt[k + WIN + 1] * ux) * uy) / 4;
  }

  /** Screen row of the highest terrain nearer than camera depth d in the column at screen x. */
  occAt(x: number, d: number) {
    const s = this.step;
    const col = Math.min(VW - s, Math.max(0, Math.floor(x / s) * s));
    let k = 0;
    while (k < NB - 1 && BD[k + 1] <= d) k++;
    return BD[k] <= d ? this.occ[col * NB + k] : VH;
  }

  render(inp: GroundInput) {
    this.input = inp;
    const c = inp.cam, chart = inp.chart, step = this.step = inp.step;
    const fd = chart.dir(inp.fwd), rd = chart.dir(inp.right);
    const pc = chart.toChart(inp.p) ?? { x: WIN / 2, y: WIN / 2 };
    this.fx = fd.x; this.fy = fd.y; this.rx = rd.x; this.ry = rd.y;
    this.det = fd.x * rd.y - fd.y * rd.x || 1;
    this.camX = pc.x - fd.x * c.dp; this.camY = pc.y - fd.y * c.dp;
    const camX = this.camX, camY = this.camY;
    const px = this.px, occ = this.occ, skyRow = this.skyRow;
    const tiles = chart.tiles, palA = chart.palA, palB = chart.palB, mixc = chart.mix, tid = chart.tid, alt = chart.alt, shade = chart.shade;
    const CF = COLOR_FLAT;
    const [st, sm, sh] = inp.sky, hz = inp.haze;
    const hr = hz[0], hg = hz[1], hb = hz[2];
    const fogS = inp.fog;
    const clock = inp.clock, ripple = Math.floor(clock * 3);
    const h0 = inp.h0, vz = c.vz, f = c.f, ch = c.h, hy = c.hy;
    const p = inp.p, fw = inp.fwd, rt = inp.right, hf = inp.hf;

    // Sky rows: top -> middle -> horizon colour, reaching the horizon a little below the flat line.
    const skyEnd = hy + 40;
    for (let y = 0; y < VH; y++) {
      const t = Math.min(1, y / skyEnd);
      let r: number, g: number, b: number;
      if (t < 0.6) { const k = t / 0.6; r = st[0] + (sm[0] - st[0]) * k; g = st[1] + (sm[1] - st[1]) * k; b = st[2] + (sm[2] - st[2]) * k; }
      else { const k = (t - 0.6) / 0.4; r = sm[0] + (sh[0] - sm[0]) * k; g = sm[1] + (sh[1] - sm[1]) * k; b = sm[2] + (sh[2] - sm[2]) * k; }
      skyRow[y] = pack(r, g, b);
    }

    this.tables(c, h0, fogS);
    const kFog = this.kFog;
    const kD = this.kD, kBase = this.kBase, kScale = this.kScale, kRes = this.kRes, kBin = this.kBin, kN = this.kN;
    for (let sx = 0; sx < VW; sx += step) {
      const lx = (sx + step * 0.5 - CX) / f;
      // Chart step per tile of depth along this column.
      const ax = fd.x + rd.x * lx, ay = fd.y + rd.y * lx;
      let ytop = VH, bin = 0, d = kD[0], k = 0;
      // ---- near field: the tile chart ----
      for (; k < kN; k++) {
        d = kD[k];
        const x = camX + ax * d, y = camY + ay * d;
        if (x < 1 || y < 1 || x >= WIN - 2 || y >= WIN - 2) break;
        const kb = kBin[k];
        while (bin < kb) { occ[sx * NB + bin] = ytop; bin++; }
        const hxi = (x - 0.5) | 0, hyi = (y - 0.5) | 0;
        const ux = x - 0.5 - hxi, uy = y - 0.5 - hyi, hk = hyi * WIN + hxi;
        const a0 = alt[hk], a1 = alt[hk + 1], a2 = alt[hk + WIN], a3 = alt[hk + WIN + 1];
        const cx = x | 0, cy = y | 0, idx = cy * WIN + cx, t = tiles[idx];
        // Water lies flat at its own level (no bilinear slope down to the bed).
        const hgt = WATER[t] || t === Tile.River ? alt[idx] * 0.25 : ((a0 + (a1 - a0) * ux) + ((a2 + (a3 - a2) * ux) - (a0 + (a1 - a0) * ux)) * uy) * 0.25;
        const ys = kBase[k] - hgt * kScale[k];
        const yi = ys < 0 ? 0 : (ys + 0.5) | 0;
        if (yi < ytop) {
          const av = hgt * 4;
          // ---- texel ----
          const ia = (palA[idx] * TILE_KINDS + t) * 3, ib = (palB[idx] * TILE_KINDS + t) * 3, m = mixc[idx];
          const c0 = CF[ia] + (((CF[ib] - CF[ia]) * m) >> 8);
          const c1 = CF[ia + 1] + (((CF[ib + 1] - CF[ia + 1]) * m) >> 8);
          const c2 = CF[ia + 2] + (((CF[ib + 2] - CF[ia + 2]) * m) >> 8);
          const fx = x - cx, fy = y - cy;
          // Texture resolution falls off with distance so far tiles don't sparkle.
          const res = kRes[k];
          const su = (fx * res) | 0, sv = (fy * res) | 0;
          const n = hash3(tid[idx], su, sv);
          const hs = res === 8 ? (shade[hk] * (1 - ux) + shade[hk + 1] * ux) * (1 - uy) + (shade[hk + WIN] * (1 - ux) + shade[hk + WIN + 1] * ux) * uy : shade[idx];
          let v = ((tid[idx] % 5) - 2) * 2 + (n % 7 - 3);
          let r = c0, g = c1, b = c2;
          if (WATER[t] || t === Tile.River || t === Tile.Ford) {
            // Shimmer: world-anchored wave bands drifting with time, plus sparkles.
            const wave = (y * 2.2 + Math.sin(x * 1.9 + clock * 1.3) * 0.35 + clock * (t === Tile.River ? 1.6 : 0.5)) % 1;
            v = (n % 5) - 2 + (wave < 0.14 ? 12 : wave > 0.6 && wave < 0.7 ? -6 : 0);
            if (d < 30 && hash3(tid[idx] ^ ripple, su, sv) % 31 === 0) v += 44;
            r += v; g += v; b += v;
            // Foam where water meets land.
            if (t === Tile.Shallows && ((fx < 0.2 && !WATER[tiles[idx - 1]]) || (fx > 0.8 && !WATER[tiles[idx + 1]])
              || (fy < 0.2 && !WATER[tiles[idx - WIN]]) || (fy > 0.8 && !WATER[tiles[idx + WIN]]))) {
              const foam = (Math.sin(clock * 2 + x + y) + 1) * 10;
              r += 30 + foam; g += 30 + foam; b += 26 + foam;
            }
            if (t === Tile.Ford && n % 6 === 0) { r += 46; g += 42; b += 30; }
          } else if (t === Tile.Bridge) {
            const rail = fx < 0.14 || fx > 0.86;
            v = rail ? -34 : (sv & 1 ? -10 : 4) + (n % 3);
            r += v; g += v; b += v;
          } else if (t === Tile.Marsh && n % 5 === 0) {
            const iw = (palA[idx] * TILE_KINDS + Tile.River) * 3;
            r = CF[iw] + 8; g = CF[iw + 1] + 8; b = CF[iw + 2] + 8;
          } else if (t === Tile.Flowers && n % 7 === 0) {
            const k = n % 3; r = [250, 255, 240][k]; g = [230, 150, 240][k]; b = [120, 190, 255][k];
          } else {
            if (BLOCKED[t]) v *= 2;
            if (t === Tile.Ground || t === Tile.Flowers) {
              // Grass blades: bright tips over dark roots.
              if (res === 8) { const bl = n % 11; if (bl === 0) v += 16; else if (bl === 1) v -= 12; else if (bl === 2) v += 7; }
            } else if (t === Tile.Road) {
              const edge = (fx < 0.18 && tiles[idx - 1] !== t) || (fx > 0.82 && tiles[idx + 1] !== t)
                || (fy < 0.18 && tiles[idx - WIN] !== t) || (fy > 0.82 && tiles[idx + WIN] !== t);
              if (edge) v -= 14;
              else if (n % 17 === 0) v += 14;   // pebbles
            } else if (t === Tile.Sand) {
              // Ripples across the dunes.
              const rip = (y * 3 + Math.sin(x * 1.7) * 0.4) % 1;
              if (rip < 0.18) v += 10; else if (rip < 0.3) v -= 6;
            } else if (t === Tile.Forest) {
              v -= 10;
              if (n % 5 === 0) v -= 10; else if (n % 7 === 0) v += 8;
            } else if (t === Tile.Snow) {
              if (n % 13 === 0) { b += 8; v -= 10; }
              else if (n % 53 === 0) v += 26;
            } else if (t === Tile.Mountain || t === Tile.Cliff) {
              // Rock strata by height, and cracks.
              if (Math.floor(av / 6) & 1) v -= 7;
              if (n % 11 === 0) v -= 18;
            }
            v += hs | 0;
            r += v; g += v; b += v;
          }
          // Haze with distance.
          const fk = kFog[k];
          if (fk > 0) { r += (hr - r) * fk; g += (hg - g) * fk; b += (hb - b) * fk; }
          const col = pack(r, g, b);
          // A tall span is a slope or cliff face rising toward us. The shade grows smoothly with the
          // span, and only a real cliff (a tall span) gets a lit lip: a lit band on every sample of a
          // steady slope striped it like a staircase (t298u).
          const span = ytop - yi;
          const fk2 = span <= 3 ? 1 : Math.max(0.8, 1 - (span - 3) * 0.025);
          const face = fk2 < 1 ? pack(r * fk2, g * fk2, b * (fk2 + 0.04)) : col;
          const lip = span >= 10 ? 1 : 0;
          if (step === 1) for (let row = yi, o = yi * VW + sx; row < ytop; row++, o += VW) px[o] = row - yi < lip ? col : face;
          else for (let row = yi, o = yi * VW + sx; row < ytop; row++, o += VW) { const cc = row - yi < lip ? col : face; for (let kk = 0; kk < step && sx + kk < VW; kk++) px[o + kk] = cc; }
          ytop = yi;
          if (ytop <= 0) break;
        }
      }
      if (k >= kN) d = kD[kN - 1];
      this.nearTop[sx] = ytop;
      // ---- far field: the low-res heightfield, out to the horizon ----
      // At half horizontal resolution: an odd column takes the far rows from the column to its left.
      if (ytop > 0 && step === 1 && (sx & 1)) {
        const lb = (sx - 1) * NB;
        while (bin < NB) { const o = occ[lb + bin]; occ[sx * NB + bin] = o < ytop ? o : ytop; bin++; }
        for (let row = 0, o = sx; row < ytop; row++, o += VW) px[o] = px[o - 1];
        this.top[sx] = Math.min(ytop, this.top[sx - 1]);
        continue;
      }
      if (ytop > 0) {
        const far = inp.far;
        let lastH = -1, stepPrev = 1;
        while (d < far) {
          while (bin < NB && BD[bin] <= d) { occ[sx * NB + bin] = ytop; bin++; }
          const u = d - c.dp, L = lx * d, dist = Math.hypot(u, L);
          const a = dist / RADIUS, cs = Math.cos(a), sn = Math.sin(a) / (dist || 1);
          const q = this.q;
          q[0] = p[0] * cs + (fw[0] * u + rt[0] * L) * sn;
          q[1] = p[1] * cs + (fw[1] * u + rt[1] * L) * sn;
          q[2] = p[2] * cs + (fw[2] * u + rt[2] * L) * sn;
          const s = hf.sample(q) ?? (lastH < 0 ? { h: h0, c: null } : null);
          const stepD = Math.max(1, d * 0.045);
          if (s && !s.c) {
            // Far cells still loading: a hazy plain to the horizon rather than a gap of sky.
            const ys = hy + f * (ch + drop(c, d)) / d, yi = ys < 0 ? 0 : Math.round(ys);
            if (yi < ytop) {
              const col = pack(hr, hg, hb);
              for (let row = yi; row < ytop; row++) { let o = row * VW + sx; for (let kk = 0; kk < step && sx + kk < VW; kk++, o++) px[o] = col; }
              ytop = yi;
            }
          } else if (s && s.c) {
            let ys = hy + f * (ch + drop(c, d) - (s.h - h0) * vz) / d;
            // A ridge's true crest usually falls between two samples: when this sample raises the
            // silhouette, probe two depths in the step before it so crests don't snap to the sample
            // grid (t298u: stair-stepped mountain edges and flat-topped "towers").
            if (ys < ytop - 0.5 && lastH >= 0) {
              for (let j = 1; j <= 2; j++) {
                const dj = d - stepPrev * j / 3;
                const uj = dj - c.dp, Lj = lx * dj, dist2 = Math.hypot(uj, Lj);
                const a2 = dist2 / RADIUS, c2 = Math.cos(a2), s2 = Math.sin(a2) / (dist2 || 1);
                const q2 = this.q2;
                q2[0] = p[0] * c2 + (fw[0] * uj + rt[0] * Lj) * s2;
                q2[1] = p[1] * c2 + (fw[1] * uj + rt[1] * Lj) * s2;
                q2[2] = p[2] * c2 + (fw[2] * uj + rt[2] * Lj) * s2;
                const sj = hf.sample(q2);
                if (sj) { const yj = hy + f * (ch + drop(c, dj) - (sj.h - h0) * vz) / dj; if (yj < ys) ys = yj; }
              }
            }
            const yi = ys < 0 ? 0 : Math.round(ys);
            if (yi < ytop) {
              const cell = s.c;
              const t = cell.water ? Tile.Sea : cell.snow ? Tile.Snow : cell.mountain ? Tile.Mountain : cell.forest ? Tile.Forest : Tile.Ground;
              const ia = (cell.palA * TILE_KINDS + t) * 3, ib = (cell.palB * TILE_KINDS + t) * 3, m = cell.mix;
              // Light from the slope toward the camera: rising ground is lit, the far side of a ridge never shows.
              const lit = lastH < 0 ? 0 : Math.max(-10, Math.min(12, (s.h - lastH) * 1.3));
              // World-anchored speckle (about 4 tiles), so faces don't stripe column by column.
              const n = hash3((q[0] * 1304) | 0, (q[1] * 1304) | 0, (q[2] * 1304) | 0) % 7 - 3;
              let r = CF[ia] + (CF[ib] - CF[ia]) * m + lit + n, g = CF[ia + 1] + (CF[ib + 1] - CF[ia + 1]) * m + lit + n, b = CF[ia + 2] + (CF[ib + 2] - CF[ia + 2]) * m + lit + n;
              const k = 1 - Math.exp(-Math.max(0, d - 16) / fogS);
              r += (hr - r) * k; g += (hg - g) * k; b += (hb - b) * k;
              const col = pack(r, g, b);
              for (let row = yi; row < ytop; row++) {
                let o = row * VW + sx;
                for (let kk = 0; kk < step && sx + kk < VW; kk++, o++) px[o] = col;
              }
              ytop = yi;
              if (ytop <= 0) break;
            }
            lastH = s.h;
          }
          d += stepD;
          stepPrev = stepD;
        }
      }
      while (bin < NB) { occ[sx * NB + bin] = ytop; bin++; }
      this.top[sx] = ytop;
      // ---- sky ----
      for (let row = 0; row < ytop; row++) {
        let o = row * VW + sx;
        const cc = skyRow[row];
        for (let kk = 0; kk < step && sx + kk < VW; kk++, o++) px[o] = cc;
      }
    }
    this.smoothSkyline(step);
  }

  /**
   * Smooth the skyline between columns that were not marched on their own (adaptive quality draws
   * every 2nd or 3rd column; at full quality odd columns borrow the far field from the left): the
   * silhouette top is interpolated between the marched neighbours instead of repeating as blocks.
   */
  private smoothSkyline(step: number) {
    const px = this.px, top = this.top, nearTop = this.nearTop, sky = this.skyRow;
    const fill = (x: number, from: number, tgt: number, src: number, ceil: number) => {
      if (tgt < from) for (let row = Math.max(0, tgt); row < from; row++) px[row * VW + x] = px[row * VW + src];
      else for (let row = from, end = Math.min(tgt, ceil); row < end; row++) px[row * VW + x] = sky[row];
    };
    if (step === 1) {
      for (let x = 1; x < VW - 1; x += 2) {
        const a = top[x - 1], b = top[x + 1];
        if (a >= nearTop[x]) continue;             // the near field already sets this column's top
        const tgt = Math.round((a + b) / 2);
        fill(x, a, tgt, x + 1, nearTop[x]);
        top[x] = Math.min(nearTop[x], tgt);
      }
      return;
    }
    for (let x0 = 0; x0 + step < VW; x0 += step) {
      const a = top[x0], b = top[x0 + step];
      if (a === b) continue;
      for (let kk = 1; kk < step; kk++) {
        const x = x0 + kk, tgt = Math.round(a + (b - a) * kk / step);
        fill(x, a, tgt, x0 + step, VH);
      }
    }
  }

  /**
   * The ground point under a screen pixel (camera depth, lateral offset, chart coordinates), or null
   * for sky. Uses the flat-ground row inversion, which is close enough for steering taps.
   */
  pick(x: number, y: number) {
    const inp = this.input;
    if (!inp) return null;
    const c = inp.cam;
    let d = depthOfRow(c, y);
    if (!Number.isFinite(d) || d > inp.far) return null;
    // Refine for curvature: walk out until the curved ground reaches this row.
    for (let i = 0; i < 24; i++) {
      const yy = c.hy + c.f * (c.h + drop(c, d)) / d;
      if (Math.abs(yy - y) < 0.5) break;
      d *= yy > y ? 1.04 : 0.98;
    }
    const lat = (x - CX) / c.f * d;
    return { d, lat, ...this.toChart(d, lat) };
  }
}
