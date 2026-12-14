// The lit-pixel rasterizer behind every sprite (moved out of art.ts so the hi-res hero and gear
// builders can share it): 4-shade hue-shifted ramps, Bayer dithering, rim lines between parts and
// a selective dark outline. Coordinates are sprite units relative to the origin, scaled by k.
export type Context = CanvasRenderingContext2D;
export type RGB = [number, number, number];

// ---------------------------------------------------------------- colour

export const clamp = (v: number, a: number, b: number) => v < a ? a : v > b ? b : v;
export const quant = (v: number) => clamp(Math.round(v / 8) * 8, 0, 255);

export function hsl(h: number, s: number, l: number): RGB {
  h = ((h % 360) + 360) % 360;
  s = clamp(s, 0, 1);
  l = clamp(l, 0, 1);
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs((h / 60) % 2 - 1));
  const m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return [quant((r + m) * 255), quant((g + m) * 255), quant((b + m) * 255)];
}

export function hexRgb(hex: string): RGB {
  const n = parseInt(hex.slice(1), 16);
  return [n >> 16 & 255, n >> 8 & 255, n & 255];
}

export function rgbHsl([r, g, b]: RGB): [number, number, number] {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? ((g - b) / d + (g < b ? 6 : 0)) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}

export function toward(h: number, target: number, amount: number) {
  const d = ((target - h + 540) % 360) - 180;
  return h + Math.sign(d) * Math.min(Math.abs(d), amount);
}

/** A 4-shade hue-shifted ramp (dark, mid, light, highlight): shadows cool, highlights warm. */
export function ramp(h: number, s: number, l = 0.5): RGB[] {
  return [
    hsl(toward(h, 250, 22), s * 0.9, l - 0.25),
    hsl(toward(h, 250, 8), s, l - 0.1),
    hsl(toward(h, 55, 6), s * 0.95, l + 0.07),
    hsl(toward(h, 55, 18), s * 0.75, l + 0.26),
  ];
}

export const rampHex = (...c: string[]): RGB[] => c.map(hexRgb);

export function rampFrom(hex: string, dl = 0) {
  const [h, s, l] = rgbHsl(hexRgb(hex));
  return ramp(h, Math.max(0.35, s), clamp(l - 0.08 + dl, 0.3, 0.7));
}

export function lineOf(r: RGB[]): RGB {
  const [h, s, l] = rgbHsl(r[0]);
  return hsl(toward(h, 255, 18), s * 0.7, Math.max(0.05, l * 0.42));
}

export const css = (c: RGB) => `rgb(${c[0]},${c[1]},${c[2]})`;

export function rng(seed: number) {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------- pixel builder

export const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
export const LX = -0.48, LY = -0.62, LZ = 0.62;
export interface Opt { rim?: boolean; bias?: number; spec?: boolean }
export type Lum = number | ((x: number, y: number) => number);

/** A small paletted grid. Coordinates are in sprite units relative to the origin, scaled by k. */
export class Pix {
  data: Int16Array;
  pal: RGB[] = [];
  constructor(public w: number, public h: number, public ox: number, public oy: number, public k = 1) {
    this.data = new Int16Array(w * h).fill(-1);
  }

  /**
   * Yaw for 3/4 views (hero-hd.ts): every x drawn is mapped to x * yc + z * ys, z being how far the
   * part sits toward the figure's front (units; the builder sets it per part, `at` per point). Flat
   * widths (rect, tex) narrow by yc; round things (ell, cyl, limb radii) keep their size. The
   * default (1, 0) leaves every drawing exactly as it was.
   */
  yc = 1; ys = 0; z = 0;
  private X(x: number) { return this.yc === 1 && this.ys === 0 ? x : x * this.yc + this.z * this.ys; }
  /** x of a point at depth z (instead of the current part depth): for limbs whose ends sit at different depths. */
  at(x: number, z: number) { return this.yc === 1 && this.ys === 0 ? x : x + (z - this.z) * this.ys / this.yc; }

  mat(r: RGB[]) {
    const i = this.pal.length / 5;
    this.pal.push(lineOf(r), r[0], r[1], r[2], r[3]);
    return i;
  }

  private get(gx: number, gy: number) {
    return gx < 0 || gy < 0 || gx >= this.w || gy >= this.h ? -1 : this.data[gy * this.w + gx];
  }

  private put(gx: number, gy: number, v: number) {
    if (gx >= 0 && gy >= 0 && gx < this.w && gy < this.h) this.data[gy * this.w + gx] = v;
  }

  /** Fill a region in scaled pixel space; lumAt returns lighting (null = outside the shape). */
  private fill(x0: number, y0: number, x1: number, y1: number, lumAt: (x: number, y: number) => number | null, m: number, o: Opt) {
    const xs = Math.floor(x0), ys = Math.floor(y0), xe = Math.ceil(x1), ye = Math.ceil(y1);
    const bw = xe - xs + 1, bh = ye - ys + 1;
    if (bw <= 0 || bh <= 0) return;
    const mask = new Int8Array(bw * bh).fill(-1);
    const spec = o.spec !== false;
    for (let y = 0; y < bh; y++) {
      for (let x = 0; x < bw; x++) {
        const px = xs + x, py = ys + y;
        const l = lumAt(px + 0.5, py + 0.5);
        if (l === null) continue;
        const gx = px + this.ox, gy = py + this.oy;
        const v = l + (o.bias ?? 0) + (BAYER[(gy & 3) * 4 + (gx & 3)] / 16 - 0.47) * 0.2;
        mask[y * bw + x] = v > 0.86 && spec ? 4 : v > 0.5 ? 3 : v > 0.14 ? 2 : 1;
      }
    }
    const rim = o.rim !== false;
    const writes: number[] = [];
    for (let y = 0; y < bh; y++) {
      for (let x = 0; x < bw; x++) {
        let s = mask[y * bw + x];
        if (s < 0) continue;
        const gx = xs + x + this.ox, gy = ys + y + this.oy;
        if (rim) {
          for (const [dx, dy] of N4) {
            const nx = x + dx, ny = y + dy;
            const inside = nx >= 0 && ny >= 0 && nx < bw && ny < bh && mask[ny * bw + nx] >= 0;
            if (inside) continue;
            const prev = this.get(gx + dx, gy + dy);
            if (prev >= 0 && Math.floor(prev / 5) !== m) { s = 0; break; }
          }
        }
        writes.push(gx, gy, m * 5 + s);
      }
    }
    for (let i = 0; i < writes.length; i += 3) this.put(writes[i], writes[i + 1], writes[i + 2]);
  }

  ell(cx: number, cy: number, rx: number, ry: number, m: number, o: Opt = {}) {
    const k = this.k, X = this.X(cx) * k, Y = cy * k, RX = Math.max(0.6, rx * k), RY = Math.max(0.6, ry * k);
    this.fill(X - RX, Y - RY, X + RX, Y + RY, (x, y) => {
      const nx = (x - X) / RX, ny = (y - Y) / RY, d = nx * nx + ny * ny;
      if (d > 1) return null;
      return nx * LX + ny * LY + Math.sqrt(1 - d) * LZ;
    }, m, o);
  }

  cyl(x: number, y: number, w: number, h: number, m: number, o: Opt = {}) {
    if (this.yc !== 1 || this.ys !== 0) x = this.X(x + w / 2) - w / 2;
    const k = this.k, X0 = Math.round(x * k), Y0 = Math.round(y * k);
    const W = Math.max(1, Math.round(w * k)), H = Math.max(1, Math.round(h * k));
    this.fill(X0, Y0, X0 + W - 1, Y0 + H - 1, (px, py) => {
      if (px < X0 || px > X0 + W || py < Y0 || py > Y0 + H) return null;
      const nx = clamp((px - X0 - W / 2) / (W / 2), -1, 1);
      return nx * LX + Math.sqrt(1 - nx * nx) * LZ + (0.5 - (py - Y0) / H) * 0.32 - 0.04;
    }, m, o);
  }

  poly(pts: number[], m: number, lum: Lum = 0.4, o: Opt = {}) {
    const k = this.k, p = pts.map((v, i) => (i & 1 ? v : this.X(v)) * k);
    const yawed = this.yc !== 1 || this.ys !== 0, zs = this.z * this.ys, yc = this.yc;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < p.length; i += 2) {
      x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]);
      y0 = Math.min(y0, p[i + 1]); y1 = Math.max(y1, p[i + 1]);
    }
    this.fill(x0, y0, x1, y1, (x, y) => {
      let inside = false;
      for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
        const xi = p[i], yi = p[i + 1], xj = p[j], yj = p[j + 1];
        if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
      }
      if (!inside) return null;
      return typeof lum === 'number' ? lum : lum(yawed ? (x / k - zs) / yc : x / k, y / k);
    }, m, o);
  }

  rect(x: number, y: number, w: number, h: number, m: number, s: number) {
    const k = this.k, X0 = Math.round(this.X(x) * k), Y0 = Math.round(y * k);
    const W = Math.max(1, Math.round(w * this.yc * k)), H = Math.max(1, Math.round(h * k));
    for (let yy = 0; yy < H; yy++) for (let xx = 0; xx < W; xx++) this.put(X0 + xx + this.ox, Y0 + yy + this.oy, m * 5 + s);
  }

  /** Explicit dot sizes (px) are multiplied by this (hi-res re-rasters of 1x designs). */
  ds = 1;

  dot(x: number, y: number, m: number, s: number, size = 0) {
    const n = size ? Math.max(1, Math.round(size * this.ds)) : Math.max(1, Math.round(this.k * 0.8));
    const X = Math.round(this.X(x) * this.k), Y = Math.round(y * this.k);
    for (let yy = 0; yy < n; yy++) for (let xx = 0; xx < n; xx++) this.put(X + xx + this.ox, Y + yy + this.oy, m * 5 + s);
  }

  line(x0: number, y0: number, x1: number, y1: number, m: number, s: number, t = 1) {
    x0 = this.X(x0); x1 = this.X(x1);
    const k = this.k, T = Math.max(1, Math.round(t * k));
    const steps = Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) * k) + 1;
    const off = Math.floor(T / 2);
    for (let i = 0; i <= steps; i++) {
      const X = Math.round((x0 + (x1 - x0) * i / steps) * k) - off;
      const Y = Math.round((y0 + (y1 - y0) * i / steps) * k) - off;
      for (let yy = 0; yy < T; yy++) for (let xx = 0; xx < T; xx++) {
        const edge = T > 1 && (xx === 0 || yy === 0);
        this.put(X + xx + this.ox, Y + yy + this.oy, m * 5 + (edge ? Math.min(4, s + 1) : s));
      }
    }
  }

  /**
   * Texture pass: re-shade the pixels of material `only` inside a unit rect. fn gets the pixel's
   * grid position (relative to the origin) and current shade (0 line, 1-4 ramp) and returns the
   * new shade, or -1 to leave it.
   */
  tex(x: number, y: number, w: number, h: number, only: number, fn: (px: number, py: number, s: number) => number) {
    const k = this.k, X0 = Math.floor(this.X(x) * k), Y0 = Math.floor(y * k), X1 = Math.ceil((this.X(x) + w * this.yc) * k), Y1 = Math.ceil((y + h) * k);
    for (let py = Y0; py < Y1; py++) for (let px = X0; px < X1; px++) {
      const v = this.get(px + this.ox, py + this.oy);
      if (v < 0 || Math.floor(v / 5) !== only) continue;
      const ns = fn(px, py, v % 5);
      if (ns >= 0) this.put(px + this.ox, py + this.oy, only * 5 + ns);
    }
  }

  /** Material index at a unit position (-1 empty). */
  matAt(x: number, y: number) {
    const v = this.get(Math.floor(this.X(x) * this.k) + this.ox, Math.floor(y * this.k) + this.oy);
    return v < 0 ? -1 : Math.floor(v / 5);
  }

  /** A thick shaded limb from a to b (round-ish capsule). */
  limb(x0: number, y0: number, x1: number, y1: number, r: number, m: number, o: Opt = {}) {
    const k = this.k, ax = this.X(x0) * k, ay = y0 * k, bx = this.X(x1) * k, by = y1 * k, R = Math.max(0.7, r * k);
    const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy || 1;
    this.fill(Math.min(ax, bx) - R, Math.min(ay, by) - R, Math.max(ax, bx) + R, Math.max(ay, by) + R, (x, y) => {
      const t = clamp(((x - ax) * dx + (y - ay) * dy) / len2, 0, 1);
      const nx = (x - ax - dx * t) / R, ny = (y - ay - dy * t) / R, d = nx * nx + ny * ny;
      if (d > 1) return null;
      return nx * LX + ny * LY + Math.sqrt(1 - d) * LZ;
    }, m, o);
  }

  outline() {
    const src = this.data.slice();
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        if (src[y * this.w + x] >= 0) continue;
        let best = -1;
        for (const [dx, dy] of N4) {
          const nx = x + dx, ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= this.w || ny >= this.h) continue;
          const v = src[ny * this.w + nx];
          if (v >= 0) { best = v; if (dy === -1) break; }
        }
        if (best >= 0) this.data[y * this.w + x] = Math.floor(best / 5) * 5;
      }
    }
  }

  canvas() {
    const c = document.createElement('canvas');
    c.width = this.w;
    c.height = this.h;
    const ctx = c.getContext('2d')!;
    const img = ctx.createImageData(this.w, this.h);
    for (let i = 0; i < this.data.length; i++) {
      const v = this.data[i];
      if (v < 0) continue;
      const col = this.pal[v];
      img.data[i * 4] = col[0];
      img.data[i * 4 + 1] = col[1];
      img.data[i * 4 + 2] = col[2];
      img.data[i * 4 + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    return c;
  }
}
export const N4 = [[0, -1], [-1, 0], [1, 0], [0, 1]] as const;

export interface Sprite { c: HTMLCanvasElement; ox: number; oy: number }

export function remember<T>(map: Map<string, T>, key: string, cap: number, make: () => T): T {
  let v = map.get(key);
  if (v === undefined) {
    v = make();
    if (map.size >= cap) map.delete(map.keys().next().value!);
    map.set(key, v);
  }
  return v;
}

export function sprite(p: Pix): Sprite {
  p.outline();
  return { c: p.canvas(), ox: p.ox, oy: p.oy };
}

export function blit(ctx: Context, s: Sprite) {
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(s.c, -s.ox, -s.oy);
}

/** Blit a sprite rasterized at r pixels per unit: one sprite pixel per backing pixel when the
 * transform maps a unit to r backing pixels (same on-screen size as the 1x sprite). */
export function blitAt(ctx: Context, s: Sprite, r: number) {
  if (r === 1) { blit(ctx, s); return; }
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(s.c, -s.ox / r, -s.oy / r, s.c.width / r, s.c.height / r);
}

/**
 * Backing pixels per sprite unit under the context's current transform, rounded to a whole
 * raster resolution (1..3). 1 means the classic 1x sprites; 2 is the map at hero scale 1 on the
 * 2x world canvas; 3 the battle stage at hero scale 1.5.
 */
export function resOf(ctx: Context) {
  const m = ctx.getTransform();
  const s = Math.max(Math.hypot(m.a, m.b), Math.hypot(m.c, m.d));
  return s < 1.5 ? 1 : s < 2.5 ? 2 : 3;
}

// Fixed material ramps
export const BONE = rampHex('#7c5c4c', '#c4a07c', '#ecd4a8', '#fff8e0');
export const METAL = rampHex('#3a4460', '#6a7896', '#a8b6cc', '#eef4fa');
export const WHITE = rampHex('#7c809c', '#bcc2d6', '#e8ecf4', '#ffffff');
export const GOLD = rampHex('#6a4214', '#b07a28', '#e8b848', '#fff0a0');
export const LEATHER = rampHex('#3c2228', '#64382e', '#8c5838', '#b8804c');
export const BARK = rampHex('#2e1e22', '#553630', '#7c5038', '#a8784c');
export const SKIN = rampHex('#7c4434', '#c27c5c', '#ecaa80', '#ffd8b0');
export const CRIMSON = rampHex('#4c0c1c', '#a01830', '#e03848', '#ff9c9c');
export const EYES = [
  rampHex('#7c3c00', '#e09000', '#ffd040', '#fff8c0'),
  rampHex('#600c18', '#c81830', '#ff5050', '#ffc0c0'),
  rampHex('#0c4c5c', '#18a0b8', '#58e8f0', '#e0ffff'),
  rampHex('#304808', '#78b018', '#c0f040', '#f0ffc0'),
  rampHex('#481870', '#9040d0', '#d088ff', '#f8e0ff'),
];
