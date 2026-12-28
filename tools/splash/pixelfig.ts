// A small cel-shading pixel rasterizer for the title splash heroes (tools/splash/heroes.ts).
// Every part is a mask (smooth polygon, tapered limb or ellipse) lit as if gently inflated, then
// quantized to its material's 6-tone ramp: hard pixel edges, no antialiasing, no dithering.
export type RGB = [number, number, number];
export const hex = (h: string): RGB => { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
/** 6 tones, dark to light: contour, deep shadow, shadow, base, light, highlight. */
export type Ramp = RGB[];
export const ramp = (s: string): Ramp => s.split(' ').map(hex);
export const mix = (a: RGB, b: RGB, t: number): RGB => [0, 1, 2].map(i => Math.round(a[i] + (b[i] - a[i]) * t)) as RGB;

/** [x, y] is a smooth point, [x, y, 1] a sharp corner. */
export type Pt = [number, number] | [number, number, number];
type Inside = (x: number, y: number) => boolean;
export interface PartOpt {
  /** How far in from the edge the surface still curves (px). */
  round?: number;
  /** Added to the light, for the whole part or per pixel (hero coordinates). */
  bias?: number | ((x: number, y: number) => number);
  /** Dark line where this part overlaps the ones behind it (default true). */
  contour?: boolean;
  /** Shadow this part casts on the ones behind it, px (default 2; 0 = none). */
  cast?: number;
}

export class Fig {
  readonly mat: (Ramp | null)[]; readonly tone: Int8Array; readonly part: Int16Array;
  /** Offset for everything drawn next (breathing, leaning). */
  dx = 0; dy = 0;
  private last = 0;
  constructor(readonly w: number, readonly h: number, readonly ox: number, readonly oy: number) {
    this.mat = new Array(w * h).fill(null); this.tone = new Int8Array(w * h); this.part = new Int16Array(w * h).fill(-1);
  }
  private idx(gx: number, gy: number) { return gx < 0 || gy < 0 || gx >= this.w || gy >= this.h ? -1 : gy * this.w + gx; }

  poly(r: Ramp, pts: Pt[], o: PartOpt = {}) {
    const q = smoothPath(pts);
    const xs = q.map(v => v[0]), ys = q.map(v => v[1]);
    this.fill(r, (x, y) => {
      let c = false;
      for (let i = 0, j = q.length - 1; i < q.length; j = i++) {
        if ((q[i][1] > y) !== (q[j][1] > y) && x < (q[j][0] - q[i][0]) * (y - q[i][1]) / (q[j][1] - q[i][1]) + q[i][0]) c = !c;
      }
      return c;
    }, o, [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]);
  }
  /** A tapered limb through [x, y, radius] joints. */
  limb(r: Ramp, js: [number, number, number][], o: PartOpt = {}) {
    this.fill(r, (x, y) => js.some(([ax, ay, ar], k) => {
      if (k === js.length - 1) return false;
      const [bx, by, br] = js[k + 1], dx = bx - ax, dy = by - ay;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
      return Math.hypot(x - ax - dx * t, y - ay - dy * t) <= ar + (br - ar) * t;
    }), o);
  }
  ell(r: Ramp, cx: number, cy: number, rx: number, ry: number, o: PartOpt = {}) {
    this.fill(r, (x, y) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1, o);
  }

  private fill(r: Ramp, inside: Inside, o: PartOpt, box = [-this.ox, -this.oy, this.w, this.h]) {
    const { w, h } = this, id = ++this.last, R = o.round ?? 5;
    const m = new Uint8Array(w * h), px: number[] = [];
    for (let y = Math.floor(box[1]); y <= box[3]; y++) for (let x = Math.floor(box[0]); x <= box[2]; x++) {
      const i = this.idx(x + this.ox + this.dx, y + this.oy + this.dy);
      if (i >= 0 && inside(x + 0.5, y + 0.5)) { m[i] = 1; px.push(i); }
    }
    const has = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && m[y * w + x] === 1;
    const lum = new Float32Array(w * h), n = Math.ceil(R);
    for (const i of px) {
      const x = i % w, y = Math.floor(i / w);
      // the surface leans away from the nearest edges
      let best = R, sx = 0, sy = 0;
      for (let dy = -n; dy <= n; dy++) for (let dx = -n; dx <= n; dx++) {
        if (dx * dx + dy * dy > (R + 0.5) ** 2 || has(x + dx, y + dy)) continue;
        const d = Math.hypot(dx, dy) - 0.5;
        if (d < best) best = d;
        if (d < R) { const k = (1 - d / R) ** 2 / (d + 0.5); sx += dx * k; sy += dy * k; }
      }
      const len = Math.hypot(sx, sy) || 1, s = Math.min(0.97, 1 - best / R) * Math.min(1, len / 2);
      lum[i] = (sx / len) * s * -0.5 + (sy / len) * s * -0.62 + Math.sqrt(1 - s * s) * 0.6;
    }
    for (let pass = 0; pass < 2; pass++) {
      const from = lum.slice();
      for (const i of px) {
        let sum = 0, k = 0;
        for (const [dx, dy] of N9) if (has(i % w + dx, Math.floor(i / w) + dy)) { sum += from[i + dy * w + dx]; k++; }
        lum[i] = sum / k;
      }
    }
    const tones = new Int8Array(w * h);
    for (const i of px) {
      const x = i % w, y = Math.floor(i / w);
      const b = typeof o.bias === 'function' ? o.bias(x - this.ox - this.dx, y - this.oy - this.dy) : o.bias ?? 0;
      const l = lum[i] + b;
      tones[i] = l < 0.05 ? 1 : l < 0.38 ? 2 : l < 0.7 ? 3 : l < 0.88 ? 4 : 5;
    }
    // no lone pixels: a tone none of the four neighbours shares takes the neighbours' most common one
    for (const i of px) {
      const t = N4.map(([dx, dy]) => has(i % w + dx, Math.floor(i / w) + dy) ? tones[i + dy * w + dx] : -1).filter(v => v >= 0);
      if (t.length > 2 && !t.includes(tones[i])) tones[i] = t.sort((a, b) => t.filter(v => v === b).length - t.filter(v => v === a).length)[0];
    }
    const cast = o.cast ?? 2, hit = new Set<number>();
    if (cast) for (const i of px) for (let k = 1; k <= cast; k++) {
      const j = this.idx(i % w + (k > 1 ? 1 : 0), Math.floor(i / w) + k);
      if (j >= 0 && !m[j] && this.mat[j]) hit.add(j);
    }
    for (const j of hit) this.tone[j] = Math.max(1, this.tone[j] - 1);
    for (const i of px) {
      const x = i % w, y = Math.floor(i / w);
      if (o.contour !== false) for (const [dx, dy] of N4) if (!has(x + dx, y + dy)) { const j = this.idx(x + dx, y + dy); if (j >= 0 && this.mat[j]) { tones[i] = 0; break; } }
    }
    for (const i of px) { this.mat[i] = r; this.tone[i] = tones[i]; this.part[i] = id; }
  }

  /** Folds, strands and engraving: shift the tone along a smooth line, only on the part just drawn (or `any`). */
  crease(by: number, pts: Pt[], any = false) {
    const seen = new Set<number>(), q = smoothPath(pts, false);
    for (let k = 0; k + 1 < q.length; k++) {
      const n = Math.ceil(Math.max(Math.abs(q[k + 1][0] - q[k][0]), Math.abs(q[k + 1][1] - q[k][1])) * 2) || 1;
      for (let s = 0; s <= n; s++) {
        const j = this.idx(Math.floor(q[k][0] + (q[k + 1][0] - q[k][0]) * s / n + this.dx) + this.ox, Math.floor(q[k][1] + (q[k + 1][1] - q[k][1]) * s / n + this.dy) + this.oy);
        if (j >= 0 && this.mat[j] && (any || this.part[j] === this.last)) seen.add(j);
      }
    }
    for (const j of seen) if (this.tone[j] > 0) this.tone[j] = Math.max(1, Math.min(5, this.tone[j] + by));
  }
  /** Pixel map, top-left at (x, y): each letter a [ramp, tone]; '.' leaves the pixel alone. */
  map(x: number, y: number, rows: string[], key: Record<string, [Ramp, number]>) {
    rows.forEach((row, ry) => [...row].forEach((c, rx) => { if (key[c]) this.px(key[c][0], key[c][1], x + rx, y + ry); }));
  }
  px(r: Ramp, t: number, x: number, y: number) {
    const j = this.idx(x + this.dx + this.ox, y + this.dy + this.oy);
    if (j >= 0) { this.mat[j] = r; this.tone[j] = t; this.part[j] = this.last; }
  }

  /** Dark coloured outline, and the horizon's warm light along the edges that face right. */
  finish(rim: RGB): Uint8ClampedArray {
    const { w, h } = this, out = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) {
      const x = i % w, y = Math.floor(i / w), r = this.mat[i];
      const solid = (dx: number, dy: number) => { const j = this.idx(x + dx, y + dy); return j >= 0 && !!this.mat[j]; };
      let c: RGB | null = null;
      if (r) {
        c = r[this.tone[i]];
        if (!solid(1, 0) && solid(-1, 0) && solid(-2, 0)) c = mix(c, rim, 0.62);
        else if (!solid(2, 0) && solid(-1, 0) && solid(-2, 0) && solid(-3, 0) && this.tone[i] > 0) c = mix(c, rim, 0.22);
      } else for (const [dx, dy] of N4) { const j = this.idx(x + dx, y + dy); if (j >= 0 && this.mat[j]) { c = mix(this.mat[j]![0], [18, 8, 30], 0.45); break; } }
      if (c) out.set([...c, 255], i * 4);
    }
    return out;
  }
}
const N4 = [[0, 1], [-1, 0], [1, 0], [0, -1]] as const;
const N9 = [[0, 0], [0, 0], [0, 1], [-1, 0], [1, 0], [0, -1]] as const;

/** Catmull-Rom through the smooth points; straight into and out of corners. */
function smoothPath(p: Pt[], closed = true): [number, number][] {
  const out: [number, number][] = [], n = p.length;
  const at = (i: number) => closed ? p[(i + n) % n] : p[Math.max(0, Math.min(n - 1, i))];
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const b = at(i), c = at(i + 1), a = b[2] ? b : at(i - 1), d = c[2] ? c : at(i + 2);
    for (let k = 0; k < 8; k++) {
      const t = k / 8, f = (j: 0 | 1) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t);
      out.push([f(0), f(1)]);
    }
  }
  if (!closed) out.push([p[n - 1][0], p[n - 1][1]]);
  return out;
}
