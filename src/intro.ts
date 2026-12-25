// Title screen and story prologue for Idle Fantasy.
// All art is procedural 16-bit style pixel work drawn into small canvases
// that the browser scales up with nearest-neighbour filtering.
import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { version as pkgVersion } from '../package.json';
import { SplashGate } from './splash';
import { bootArtShownAt, dropBootArt } from './bootArt';
import './intro.css';

type RGB = [number, number, number];
type Ctx = CanvasRenderingContext2D;

// ---------------------------------------------------------------------------
// Small utilities
// ---------------------------------------------------------------------------

const hex = (h: string): RGB => [
  parseInt(h.slice(1, 3), 16),
  parseInt(h.slice(3, 5), 16),
  parseInt(h.slice(5, 7), 16),
];
const css = (c: RGB, a = 1) => (a >= 1 ? `rgb(${c[0]},${c[1]},${c[2]})` : `rgba(${c[0]},${c[1]},${c[2]},${a})`);
const clamp = (v: number, lo = 0, hi = 1) => (v < lo ? lo : v > hi ? hi : v);
const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const mixRGB = (a: RGB, b: RGB, t: number): RGB => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);
const bayer = (x: number, y: number) => BAYER[((y & 3) << 2) | (x & 3)];

function makeCanvas(w: number, h: number): [HTMLCanvasElement, Ctx] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  return [c, ctx];
}

function mulberry(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function setPx(d: Uint8ClampedArray, w: number, x: number, y: number, c: RGB, a = 255) {
  const i = (y * w + x) * 4;
  d[i] = c[0];
  d[i + 1] = c[1];
  d[i + 2] = c[2];
  d[i + 3] = a;
}

/** Pick a palette colour for t in [0,1] with ordered dithering between neighbours. */
function ditherPick(pal: RGB[], t: number, x: number, y: number): RGB {
  const f = clamp(t) * (pal.length - 1);
  const i = Math.floor(f);
  if (i >= pal.length - 1) return pal[pal.length - 1];
  return f - i > bayer(x, y) ? pal[i + 1] : pal[i];
}

/** A vertical dithered gradient into a fresh canvas. */
function gradientCanvas(w: number, h: number, pal: RGB[], span = h, offset = 0): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(w, h);
  const img = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    const t = (y - offset) / span;
    for (let x = 0; x < w; x++) setPx(img.data, w, x, y, ditherPick(pal, t, x, y));
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

function prefersReducedMotion(): boolean {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Pixel font (5x7, original)
// ---------------------------------------------------------------------------

const GLYPHS: Record<string, string> = {
  A: '01110 10001 10001 11111 10001 10001 10001',
  B: '11110 10001 10001 11110 10001 10001 11110',
  C: '01110 10001 10000 10000 10000 10001 01110',
  D: '11110 10001 10001 10001 10001 10001 11110',
  E: '11111 10000 10000 11110 10000 10000 11111',
  F: '11111 10000 10000 11110 10000 10000 10000',
  G: '01110 10001 10000 10111 10001 10001 01111',
  H: '10001 10001 10001 11111 10001 10001 10001',
  I: '11111 00100 00100 00100 00100 00100 11111',
  J: '00111 00010 00010 00010 00010 10010 01100',
  K: '10001 10010 10100 11000 10100 10010 10001',
  L: '10000 10000 10000 10000 10000 10000 11111',
  M: '10001 11011 10101 10101 10001 10001 10001',
  N: '10001 11001 10101 10011 10001 10001 10001',
  O: '01110 10001 10001 10001 10001 10001 01110',
  P: '11110 10001 10001 11110 10000 10000 10000',
  Q: '01110 10001 10001 10001 10101 10010 01101',
  R: '11110 10001 10001 11110 10100 10010 10001',
  S: '01111 10000 10000 01110 00001 00001 11110',
  T: '11111 00100 00100 00100 00100 00100 00100',
  U: '10001 10001 10001 10001 10001 10001 01110',
  V: '10001 10001 10001 10001 10001 01010 00100',
  W: '10001 10001 10001 10101 10101 10101 01010',
  X: '10001 10001 01010 00100 01010 10001 10001',
  Y: '10001 10001 01010 00100 00100 00100 00100',
  Z: '11111 00001 00010 00100 01000 10000 11111',
  '0': '01110 10001 10011 10101 11001 10001 01110',
  '1': '00100 01100 00100 00100 00100 00100 01110',
  '2': '01110 10001 00001 00010 00100 01000 11111',
  '3': '11110 00001 00001 01110 00001 00001 11110',
  '4': '00010 00110 01010 10010 11111 00010 00010',
  '5': '11111 10000 11110 00001 00001 10001 01110',
  '6': '00110 01000 10000 11110 10001 10001 01110',
  '7': '11111 00001 00010 00100 01000 01000 01000',
  '8': '01110 10001 10001 01110 10001 10001 01110',
  '9': '01110 10001 10001 01111 00001 00010 01100',
  '.': '00000 00000 00000 00000 00000 01100 01100',
  '!': '00100 00100 00100 00100 00100 00000 00100',
  '-': '00000 00000 00000 01110 00000 00000 00000',
  "'": '00100 00100 01000 00000 00000 00000 00000',
  ':': '00000 01100 01100 00000 01100 01100 00000',
};
const GLYPH_ROWS: Record<string, number[][]> = {};
for (const [k, v] of Object.entries(GLYPHS)) GLYPH_ROWS[k] = v.split(' ').map((r) => [...r].map(Number));

interface TextArt {
  canvas: HTMLCanvasElement;
  /** Offset from the canvas origin to the glyph box origin. */
  pad: number;
  w: number;
  h: number;
  /** Fill pixels in canvas coordinates, for shimmer effects. */
  fill: [number, number][];
}

interface TextStyle {
  scale?: number;
  /** Fill palette from top to bottom of the glyph box. */
  fill: RGB[];
  outline?: RGB;
  shadow?: RGB;
  shadowOffset?: number;
  bevel?: boolean;
  /** Extra horizontal pixels between letters, in low-res pixels. */
  tracking?: number;
}

function renderText(text: string, style: TextStyle): TextArt {
  const s = style.scale ?? 1;
  const tracking = style.tracking ?? s;
  const chars = [...text.toUpperCase()];
  let gw = 0;
  for (const ch of chars) gw += (ch === ' ' ? 3 * s : 5 * s) + tracking;
  gw = Math.max(1, gw - tracking);
  const gh = 7 * s;
  const so = style.shadow ? style.shadowOffset ?? Math.max(1, s - 1) : 0;
  const pad = 1;
  const W = gw + pad * 2 + so;
  const H = gh + pad * 2 + so;
  const mask = new Uint8Array(W * H);
  let cx = pad;
  for (const ch of chars) {
    if (ch === ' ') {
      cx += 3 * s + tracking;
      continue;
    }
    const rows = GLYPH_ROWS[ch];
    if (rows) {
      for (let r = 0; r < 7; r++)
        for (let c = 0; c < 5; c++)
          if (rows[r][c])
            for (let yy = 0; yy < s; yy++) for (let xx = 0; xx < s; xx++) mask[(pad + r * s + yy) * W + cx + c * s + xx] = 1;
    }
    cx += 5 * s + tracking;
  }
  const at = (x: number, y: number) => (x >= 0 && y >= 0 && x < W && y < H ? mask[y * W + x] : 0);
  const near = (x: number, y: number) => {
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (at(x + dx, y + dy)) return true;
    return false;
  };
  const [canvas, ctx] = makeCanvas(W, H);
  const img = ctx.createImageData(W, H);
  const d = img.data;
  const fill: [number, number][] = [];
  // shadow (of the outlined shape)
  if (style.shadow)
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (near(x - so, y - so)) setPx(d, W, x, y, style.shadow);
  if (style.outline)
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (near(x, y)) setPx(d, W, x, y, style.outline);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      if (!at(x, y)) continue;
      let c = ditherPick(style.fill, (y - pad) / Math.max(1, gh - 1), x, y);
      if (style.bevel) {
        if (!at(x, y - 1)) c = mixRGB(c, [255, 255, 240], 0.7);
        else if (!at(x, y + 1)) c = mixRGB(c, [70, 20, 10], 0.55);
        else if (!at(x - 1, y)) c = mixRGB(c, [255, 250, 220], 0.25);
      }
      setPx(d, W, x, y, c);
      fill.push([x, y]);
    }
  ctx.putImageData(img, 0, 0);
  return { canvas, pad, w: W, h: H, fill };
}

const CREAM: RGB[] = [hex('#ffffff'), hex('#fff3d6'), hex('#f4dcae')];
const INK = hex('#170f28');

const textCache = new Map<string, TextArt>();
function smallText(text: string, fill: RGB[] = CREAM, outline: RGB = INK): TextArt {
  const key = `${text}|${fill.map(String).join()}|${outline}`;
  let t = textCache.get(key);
  if (!t) {
    t = renderText(text, { fill, outline, shadow: hex('#07040f'), shadowOffset: 1 });
    textCache.set(key, t);
  }
  return t;
}

// ---------------------------------------------------------------------------
// Heroes (original 8x12 side-view walkers with auto outline)
// ---------------------------------------------------------------------------

const BODY_TOP = [
  '..hhhh..',
  '.hhhhhh.',
  '.hhhsss.',
  '.hhsses.',
  '..hssss.',
  '.ccbbb..',
  'cccbbbs.',
  'cccbbb..',
  'cCCBBB..',
];
const LEGS_A = ['.cCl.l..', '..l...l.', '.kk...kk'];
const LEGS_B = ['.cCll...', '...ll...', '...kkk..'];

type Px = [number, number, string];
interface HeroDef {
  name: string;
  role: string;
  cape: string;
  capeDark: string;
  hair: string;
  tunic: string;
  tunicDark: string;
  extra: Px[];
  glow?: Px[];
}

const STEEL = '#e6edf8';
const HEROES: HeroDef[] = [
  {
    name: 'Mira',
    role: 'Warrior',
    cape: '#e04848',
    capeDark: '#93263a',
    hair: '#ff9d3a',
    tunic: '#c9874a',
    tunicDark: '#8a5432',
    extra: [
      [0, 3, '#ff9d3a'], [0, 4, '#ff9d3a'], [1, 4, '#ff9d3a'], [0, 5, '#ff9d3a'], [1, 5, '#ff9d3a'], [0, 6, '#ff9d3a'], [1, 6, '#ff9d3a'], [0, 7, '#ff9d3a'],   // long hair down the back
      [8, -2, '#ffd9a0'], [8, -1, '#e8a860'], [8, 0, '#e8a860'], [8, 1, '#e8a860'], [8, 2, '#e8a860'], [8, 3, '#e8a860'], [8, 4, '#e8a860'],
      [7, 5, '#f2c04a'], [8, 5, '#f2c04a'], [9, 5, '#f2c04a'], [8, 6, '#6b3a2a'], [7, 6, '#f6c79e'],
    ],
  },
  {
    name: 'Alden',
    role: 'Knight',
    cape: '#4a7fe6',
    capeDark: '#253f93',
    hair: '#b9c1d3',
    tunic: '#9aa4bb',
    tunicDark: '#5d6680',
    extra: [
      [2, -1, '#e85a5a'], [3, -1, '#e85a5a'], [1, 0, '#e85a5a'],
      [8, -4, STEEL], [8, -3, STEEL], [7, -2, '#b9c1d3'], [8, -2, STEEL], [9, -2, '#b9c1d3'], [8, -1, '#e85a5a'],
      [8, 0, '#8a5a3a'], [8, 1, '#8a5a3a'], [8, 2, '#8a5a3a'], [8, 3, '#8a5a3a'], [8, 4, '#8a5a3a'], [8, 5, '#8a5a3a'],
      [7, 6, '#f6c79e'], [8, 6, '#8a5a3a'], [8, 7, '#8a5a3a'], [8, 8, '#8a5a3a'], [8, 9, '#8a5a3a'], [8, 10, '#8a5a3a'],
    ],
  },
  {
    name: 'Tavi',
    role: 'Rogue',
    cape: '#48b862',
    capeDark: '#24703c',
    hair: '#2f6b45',
    tunic: '#7a6248',
    tunicDark: '#4e3c2c',
    extra: [
      [1, 0, '#2f6b45'], [0, 1, '#2f6b45'],
      [7, 6, '#6b3a2a'], [8, 6, STEEL], [9, 6, STEEL], [8, 5, '#f2c04a'],
    ],
  },
  {
    name: 'Iona',
    role: 'Arcanist',
    cape: '#a45ae0',
    capeDark: '#5e2e93',
    hair: '#efe6ff',
    tunic: '#7f4fb0',
    tunicDark: '#4e2d78',
    extra: [
      [0, 3, '#efe6ff'], [0, 4, '#efe6ff'], [1, 4, '#efe6ff'], [0, 5, '#efe6ff'], [1, 5, '#efe6ff'], [0, 6, '#efe6ff'], [1, 6, '#efe6ff'], [0, 7, '#efe6ff'],   // long hair down the back
      [0, 0, '#5a3399'], [1, 0, '#5a3399'], [2, 0, '#5a3399'], [3, 0, '#5a3399'],
      [4, 0, '#5a3399'], [5, 0, '#5a3399'], [6, 0, '#5a3399'], [7, 0, '#5a3399'],
      [2, -1, '#6c42b5'], [3, -1, '#6c42b5'], [4, -1, '#6c42b5'], [5, -1, '#6c42b5'],
      [2, -2, '#6c42b5'], [3, -2, '#6c42b5'], [4, -2, '#6c42b5'],
      [1, -3, '#6c42b5'], [2, -3, '#6c42b5'], [0, -4, '#f2c04a'],
      [7, 2, '#8a5a3a'], [7, 3, '#8a5a3a'], [7, 4, '#8a5a3a'], [7, 5, '#8a5a3a'], [7, 6, '#8a5a3a'],
      [7, 7, '#8a5a3a'], [7, 8, '#8a5a3a'], [7, 9, '#8a5a3a'], [7, 10, '#8a5a3a'], [7, 11, '#8a5a3a'],
    ],
    glow: [[7, 1, '#ffb4f4'], [6, 1, '#ff7ae6'], [8, 1, '#ff7ae6'], [7, 0, '#ff7ae6'], [7, 1, '#ffffff']],
  },
];

const HERO_W = 18;
const HERO_H = 18;
const HERO_OX = 5;
const HERO_OY = 5;
/** Feet sit on this row of the hero canvas. */
const HERO_FEET = HERO_OY + 12;

function buildHero(def: HeroDef, frame: 0 | 1, silhouette: boolean): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(HERO_W, HERO_H);
  const grid: (string | null)[] = new Array(HERO_W * HERO_H).fill(null);
  const isCape: boolean[] = new Array(HERO_W * HERO_H).fill(false);
  const isGlow: boolean[] = new Array(HERO_W * HERO_H).fill(false);
  const pal: Record<string, string> = {
    h: def.hair,
    s: '#f6c79e',
    e: '#2a1a2e',
    c: def.cape,
    C: def.capeDark,
    b: def.tunic,
    B: def.tunicDark,
    l: def.tunicDark,
    k: '#4a3022',
  };
  const rows = [...BODY_TOP, ...(frame ? LEGS_B : LEGS_A)];
  const put = (x: number, y: number, col: string, cape = false, glow = false) => {
    const gx = x + HERO_OX;
    const gy = y + HERO_OY;
    if (gx < 0 || gy < 0 || gx >= HERO_W || gy >= HERO_H) return;
    grid[gy * HERO_W + gx] = col;
    isCape[gy * HERO_W + gx] = cape;
    isGlow[gy * HERO_W + gx] = glow;
  };
  rows.forEach((row, y) =>
    [...row].forEach((ch, x) => {
      if (ch === '.') return;
      put(x, y, pal[ch], ch === 'c' || ch === 'C');
    }),
  );
  for (const [x, y, col] of def.extra) put(x, y, col);
  for (const [x, y, col] of def.glow ?? []) put(x, y, col, false, true);
  const outline = silhouette ? '#0a0716' : '#160f22';
  const img = ctx.createImageData(HERO_W, HERO_H);
  for (let y = 0; y < HERO_H; y++)
    for (let x = 0; x < HERO_W; x++) {
      const i = y * HERO_W + x;
      let col = grid[i];
      if (!col) {
        const n = (dx: number, dy: number) => {
          const xx = x + dx;
          const yy = y + dy;
          return xx >= 0 && yy >= 0 && xx < HERO_W && yy < HERO_H && grid[yy * HERO_W + xx] !== null;
        };
        if (n(1, 0) || n(-1, 0) || n(0, 1) || n(0, -1)) setPx(img.data, HERO_W, x, y, hex(outline));
        continue;
      }
      if (silhouette && !isCape[i] && !isGlow[i]) {
        const above = y > 0 && grid[i - HERO_W] !== null;
        col = above ? '#1c1532' : '#4a3a6c';
      }
      setPx(img.data, HERO_W, x, y, hex(col));
    }
  ctx.putImageData(img, 0, 0);
  return c;
}

const heroCache = new Map<string, HTMLCanvasElement>();
function hero(i: number, frame: 0 | 1, silhouette: boolean): HTMLCanvasElement {
  const key = `${i}${frame}${silhouette ? 's' : 'c'}`;
  let c = heroCache.get(key);
  if (!c) {
    c = buildHero(HEROES[i], frame, silhouette);
    heroCache.set(key, c);
  }
  return c;
}

/** Draw a hero so its feet land at (x, feetY), x being the body centre. */
function drawHero(ctx: Ctx, i: number, frame: 0 | 1, silhouette: boolean, x: number, feetY: number, scale = 1) {
  const c = hero(i, frame, silhouette);
  const bob = frame ? -1 : 0;
  ctx.drawImage(
    c,
    Math.round(x - (HERO_OX + 4) * scale),
    Math.round(feetY - HERO_FEET * scale + bob * scale),
    HERO_W * scale,
    HERO_H * scale,
  );
}

// ---------------------------------------------------------------------------
// Procedural planets
// ---------------------------------------------------------------------------

const TEX_N = 128;
let planetTex: Float32Array | null = null;
function getPlanetTexture(): Float32Array {
  if (planetTex) return planetTex;
  const rnd = mulberry(7041);
  const out = new Float32Array(TEX_N * TEX_N);
  const octaves = [4, 8, 16, 32];
  const amps = [0.55, 0.27, 0.12, 0.06];
  octaves.forEach((cells, o) => {
    const lattice = Array.from({ length: cells * cells }, () => rnd());
    const L = (x: number, y: number) => lattice[((y + cells) % cells) * cells + ((x + cells) % cells)];
    for (let y = 0; y < TEX_N; y++)
      for (let x = 0; x < TEX_N; x++) {
        const fx = (x / TEX_N) * cells;
        const fy = (y / TEX_N) * cells;
        const ix = Math.floor(fx);
        const iy = Math.floor(fy);
        let tx = fx - ix;
        let ty = fy - iy;
        tx = tx * tx * (3 - 2 * tx);
        ty = ty * ty * (3 - 2 * ty);
        const v = lerp(lerp(L(ix, iy), L(ix + 1, iy), tx), lerp(L(ix, iy + 1), L(ix + 1, iy + 1), tx), ty);
        out[y * TEX_N + x] += v * amps[o];
      }
  });
  let lo = Infinity;
  let hi = -Infinity;
  for (const v of out) {
    lo = Math.min(lo, v);
    hi = Math.max(hi, v);
  }
  for (let i = 0; i < out.length; i++) out[i] = (out[i] - lo) / (hi - lo);
  planetTex = out;
  return out;
}

const TERRAIN: { max: number; pal: RGB[] }[] = [
  { max: 0.4, pal: ['#0f2150', '#163a78', '#1f5293', '#2d6aa8'].map(hex) },
  { max: 0.47, pal: ['#163f73', '#22629a', '#3482b8', '#56a6cf'].map(hex) },
  { max: 0.495, pal: ['#6e5f3c', '#a88f58', '#d8bd7c', '#f2dca0'].map(hex) },
  { max: 0.66, pal: ['#1f4a2a', '#327a38', '#56a447', '#8acb5c'].map(hex) },
  { max: 0.79, pal: ['#163a22', '#22542e', '#357238', '#4f8f42'].map(hex) },
  { max: 0.9, pal: ['#3b3442', '#5d5260', '#857a80', '#aea2a0'].map(hex) },
  { max: 2, pal: ['#8890aa', '#b4bcd2', '#dbe2f0', '#ffffff'].map(hex) },
];

interface SphereOpts {
  w: number;
  h: number;
  cx: number;
  cy: number;
  R: number;
  /** texels per pixel of arc length */
  k: number;
  light: (nx: number, ny: number, nz: number, edge: number) => number;
  atmo?: { colors: RGB[]; width: number; power?: number };
  rim?: RGB[];
}

class Sphere {
  canvas: HTMLCanvasElement;
  private ctx: Ctx;
  private img: ImageData;
  private pix: Int32Array;
  private u: Float32Array;
  private v: Float32Array;
  private l: Float32Array;
  private count = 0;

  constructor(o: SphereOpts) {
    [this.canvas, this.ctx] = makeCanvas(o.w, o.h);
    this.img = this.ctx.createImageData(o.w, o.h);
    const n = o.w * o.h;
    this.pix = new Int32Array(n);
    this.u = new Float32Array(n);
    this.v = new Float32Array(n);
    this.l = new Float32Array(n);
    const d = this.img.data;
    for (let y = 0; y < o.h; y++)
      for (let x = 0; x < o.w; x++) {
        const dx = x + 0.5 - o.cx;
        const dy = y + 0.5 - o.cy;
        const dist = Math.hypot(dx, dy);
        if (dist < o.R) {
          const nx = dx / o.R;
          const ny = dy / o.R;
          const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
          // rim highlight right on the edge
          const edge = o.R - dist;
          if (o.rim && edge < o.rim.length) {
            const col = o.rim[Math.floor(edge)];
            if (edge > 1 && bayer(x, y) < 0.5) {
              // fall through to terrain on half the pixels for a soft edge
            } else {
              setPx(d, o.w, x, y, col);
              continue;
            }
          }
          const lon = Math.atan2(nx, nz);
          const lat = Math.asin(clamp(ny, -1, 1));
          const i = this.count++;
          this.pix[i] = y * o.w + x;
          this.u[i] = lon * o.R * o.k;
          this.v[i] = lat * o.R * o.k;
          this.l[i] = clamp(o.light(nx, ny, nz, edge) * 3 + (bayer(x, y) - 0.5) * 0.95, 0, 3.49);
        } else if (o.atmo && dist < o.R + o.atmo.width) {
          const t = (dist - o.R) / o.atmo.width;
          const dens = Math.pow(1 - t, o.atmo.power ?? 1.6);
          if (dens > bayer(x, y)) {
            const cols = o.atmo.colors;
            setPx(d, o.w, x, y, cols[Math.min(cols.length - 1, Math.floor(t * cols.length))]);
          }
        }
      }
  }

  render(rot: number, rotV = 0) {
    const tex = getPlanetTexture();
    const d = this.img.data;
    const N = TEX_N;
    for (let i = 0; i < this.count; i++) {
      let u = Math.floor(this.u[i] + rot) % N;
      if (u < 0) u += N;
      let v = Math.floor(this.v[i] + rotV) % N;
      if (v < 0) v += N;
      const h = tex[v * N + u];
      let pal = TERRAIN[TERRAIN.length - 1].pal;
      for (const t of TERRAIN)
        if (h < t.max) {
          pal = t.pal;
          break;
        }
      const c = pal[Math.round(this.l[i])];
      const p = this.pix[i] * 4;
      d[p] = c[0];
      d[p + 1] = c[1];
      d[p + 2] = c[2];
      d[p + 3] = 255;
    }
    this.ctx.putImageData(this.img, 0, 0);
    return this.canvas;
  }
}

// ---------------------------------------------------------------------------
// Sky helpers: stars, clouds, shooting stars
// ---------------------------------------------------------------------------

interface Star {
  x: number;
  y: number;
  phase: number;
  speed: number;
  big: boolean;
  b: number;
}

function makeStars(n: number, w: number, h: number, seed: number, bias = 1.6): Star[] {
  const rnd = mulberry(seed);
  return Array.from({ length: n }, () => ({
    x: Math.floor(rnd() * w),
    y: Math.floor(Math.pow(rnd(), bias) * h),
    phase: rnd() * Math.PI * 2,
    speed: 0.8 + rnd() * 2.4,
    big: rnd() < 0.09,
    b: 0.45 + rnd() * 0.55,
  }));
}

function drawStars(ctx: Ctx, stars: Star[], t: number, h: number, still: boolean) {
  for (const s of stars) {
    const tw = still ? 0.8 : 0.55 + 0.45 * Math.sin(t * s.speed + s.phase);
    const fade = 1 - s.y / h;
    const a = clamp(s.b * tw * (0.35 + fade));
    if (a < 0.08) continue;
    if (s.big && tw > 0.75) {
      ctx.fillStyle = `rgba(255,236,200,${a * 0.55})`;
      ctx.fillRect(s.x - 1, s.y, 3, 1);
      ctx.fillRect(s.x, s.y - 1, 1, 3);
    }
    ctx.fillStyle = s.big ? `rgba(255,248,230,${a})` : `rgba(220,226,255,${a})`;
    ctx.fillRect(s.x, s.y, 1, 1);
  }
}

function makeCloud(w: number, h: number, seed: number, pal: RGB[]): HTMLCanvasElement {
  const rnd = mulberry(seed);
  const [c, ctx] = makeCanvas(w, h);
  const nBlobs = 5 + Math.floor(rnd() * 3);
  const blobs = Array.from({ length: nBlobs }, (_, i) => {
    const f = (i + 0.5) / nBlobs;
    const r = h * (0.28 + rnd() * 0.3) * (1 - Math.abs(f - 0.5) * 0.9);
    return { x: w * (0.12 + f * 0.76), y: h - r * 0.7 - 1, r };
  });
  const img = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let best = -1;
      let top = 0;
      for (const b of blobs) {
        const dd = Math.hypot(x - b.x, (y - b.y) * 1.25) / b.r;
        if (dd < 1) {
          const v = 1 - dd;
          if (v > best) {
            best = v;
            top = (b.y - y) / b.r;
          }
        }
      }
      if (best < 0 || y > h - 2) continue;
      // light from above
      const tone = clamp(0.35 + top * 0.6 + (h - y < 3 ? -0.3 : 0));
      setPx(img.data, w, x, y, ditherPick(pal, tone, x, y));
    }
  ctx.putImageData(img, 0, 0);
  return c;
}

interface Shooter {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
}

function drawShooter(ctx: Ctx, s: Shooter) {
  const k = s.age / s.life;
  const a = k < 0.15 ? k / 0.15 : 1 - (k - 0.15) / 0.85;
  const len = 14;
  const sp = Math.hypot(s.vx, s.vy);
  for (let i = 0; i < len; i++) {
    const px = Math.round(s.x - (s.vx / sp) * i);
    const py = Math.round(s.y - (s.vy / sp) * i);
    const f = 1 - i / len;
    ctx.fillStyle = i === 0 ? `rgba(255,255,255,${a})` : `rgba(255,${200 + 40 * f},${170 + 60 * f},${a * f * 0.85})`;
    ctx.fillRect(px, py, 1, 1);
  }
}

// ---------------------------------------------------------------------------
// Title screen
// ---------------------------------------------------------------------------

const TW = 180;
const TH = 320;

const TITLE_LAYERS = {
  sky: './title/title-sky-180x320.png',
  sword: './title/title-sword-180x320.png',
  planet: './title/title-planet-180x320.png',
  party: './title/party-run-sheet.png',
  logo: './title/logo.png',
};

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => (img.naturalWidth ? resolve(img) : reject(new Error(src)));
    img.onerror = () => reject(new Error(src));
    img.src = src;
  });
}

async function loadAll<K extends string>(srcs: Record<K, string>): Promise<Record<K, HTMLImageElement>> {
  const keys = Object.keys(srcs) as K[];
  const imgs = await Promise.all(keys.map((k) => loadImage(srcs[k])));
  return Object.fromEntries(keys.map((k, i) => [k, imgs[i]])) as Record<K, HTMLImageElement>;
}

// The splash party (tools/hero-front-sheet.ts, the same front-facing renderer as the Heroes
// screens; style in docs/art-style.md): four heroes on the scene's own pixel grid, drawn on an
// overlay canvas. Rows Warrior, Knight, Rogue, Arcanist; columns 4 idle-breath frames, then the
// same 4 blinking. Sprite pixels; feet on row PARTY_FEET, centred on PARTY_CX.
const PARTY_SHEET = './title/splash-heroes.png';
const PARTY_FW = 56;
const PARTY_FH = 76;
const PARTY_CX = 28;
const PARTY_FEET = 75;
/** Overlay pixels per scene pixel. */
const PARTY_RES = 1;
/** Each hero's spot on the planet crest, in overlay pixels: centre x, feet y (scene x 38, 75, 107, 140). */
const PARTY_SPOTS: [number, number][] = [[38, 257], [75, 251], [107, 251], [140, 256]];
/** Where each hero's weapon catches the light (sprite pixels), and the Arcanist's crystal. */
const PARTY_GLINTS: [number, number][] = [[14, 49], [17, 30], [15, 58], [17, 31]];
const ORB: [number, number] = [17, 31];

const LOGO_GOLD: RGB[] = ['#fff8d2', '#ffe58a', '#ffc94d', '#f39f2e', '#d06f22', '#9a4419'].map(hex);

export function showTitle(root: HTMLElement, opts: { continuing: boolean; onStart: () => void }): () => void {
  const reduced = prefersReducedMotion();
  // The splash waits for a genuine tap, always (src/splash.ts): nothing time-based leaves it, and
  // a touch that began before it was armed (e.g. the one that reopened the app) never counts.
  // On a cold start the same picture has been up since src/start.ts, and that time counts.
  const born = performance.now();
  const gate = new SplashGate(bootArtShownAt() ?? born, !document.hidden, born);
  const layer = document.createElement('section');
  layer.className = 'intro-layer intro-title';
  layer.setAttribute('aria-label', 'Title screen');

  const [canvas, ctx] = makeCanvas(TW, TH);
  canvas.className = 'intro-canvas';
  canvas.setAttribute('aria-hidden', 'true');

  const heading = document.createElement('h1');
  heading.className = 'intro-sr';
  heading.textContent = 'Idle Fantasy: A Pixel Quest';

  const promptText = opts.continuing ? 'TAP TO CONTINUE' : 'TAP TO BEGIN';
  const hit = document.createElement('button');
  hit.type = 'button';
  hit.className = 'intro-hit';
  hit.setAttribute('aria-label', opts.continuing ? 'Continue your journey' : 'Begin');

  // The party gets its own canvas at 1.5x the scene's resolution, stacked on top (same aspect,
  // so object-fit lines the two up exactly).
  const [heroCanvas, hctx] = makeCanvas(TW * PARTY_RES, TH * PARTY_RES);
  heroCanvas.className = 'intro-canvas';
  heroCanvas.setAttribute('aria-hidden', 'true');

  layer.append(canvas, heroCanvas, heading, hit);
  root.append(layer);

  // ---- static assets -----------------------------------------------------
  const HORIZON_Y = 226; // planet crest
  const PR = 300; // planet radius
  const PCX = TW / 2;
  const PCY = HORIZON_Y + PR;
  const skyPal = ['#07071c', '#0e0d2c', '#18153f', '#271b55', '#3b2166', '#552770', '#7b3274', '#a64571', '#cf606a', '#ee8a62', '#ffbd73', '#ffe0a0'].map(hex);
  const sky = gradientCanvas(TW, TH, skyPal, HORIZON_Y + 30, -8);
  const stars = makeStars(110, TW, 200, 42);
  const planet = new Sphere({
    w: TW,
    h: TH - HORIZON_Y + 14,
    cx: PCX,
    cy: PR + 12,
    R: PR,
    k: 0.75,
    light: (nx, _ny, _nz, edge) => {
      const centre = 1 - Math.min(1, Math.abs(nx) * 2.4);
      return clamp(0.06 + Math.exp(-edge / 16) * (0.45 + 0.5 * centre) + Math.exp(-edge / 60) * 0.12);
    },
    rim: ['#ffe9b0', '#ffc27a', '#f28a6a'].map(hex),
    atmo: { colors: ['#ffd38f', '#ff9f7a', '#e2708a', '#9e5aa8'].map(hex), width: 9, power: 1.4 },
  });
  const cloudPalFar = ['#3a2462', '#5c3277', '#8a4a86', '#b8698e'].map(hex);
  const cloudPalNear = ['#4a2a66', '#7a3e7e', '#c0608a', '#f39a92', '#ffd0a8'].map(hex);
  const cloudsFar = [makeCloud(46, 12, 3, cloudPalFar), makeCloud(34, 10, 9, cloudPalFar), makeCloud(52, 13, 21, cloudPalFar)];
  const cloudsNear = [makeCloud(60, 16, 5, cloudPalNear), makeCloud(44, 14, 17, cloudPalNear)];
  const farLane = [
    { c: 0, x: 8, y: 148 },
    { c: 1, x: 96, y: 162 },
    { c: 2, x: 150, y: 140 },
  ];
  const nearLane = [
    { c: 0, x: -10, y: 182 },
    { c: 1, x: 110, y: 194 },
  ];

  const logoTop = renderText('IDLE', { scale: 3, fill: LOGO_GOLD, outline: hex('#2b0f2e'), shadow: hex('#0c0516'), shadowOffset: 2, bevel: true, tracking: 3 });
  const logoBot = renderText('FANTASY', { scale: 3, fill: LOGO_GOLD, outline: hex('#2b0f2e'), shadow: hex('#0c0516'), shadowOffset: 2, bevel: true, tracking: 2 });
  const subtitle = renderText('A PIXEL QUEST', { fill: ['#e9ddff', '#c7b3f2', '#a68be0'].map(hex), outline: hex('#1a0f30'), shadow: hex('#07040f'), shadowOffset: 1, tracking: 1 });
  const prompt = renderText(promptText, { fill: ['#ffffff', '#fff1cf', '#ffd98f'].map(hex), outline: hex('#1a0f28'), shadow: hex('#07040f'), shadowOffset: 1, tracking: 1 });
  // The installed app's real version (CI stamps it per release); package.json's floor on web.
  const versionArt = (v: string) => smallText('V' + v, ['#b6acd6', '#9a8fbd'].map(hex), hex('#120c22'));
  let version = versionArt(pkgVersion);
  if (Capacitor.isNativePlatform()) void App.getInfo().then(i => { if (disposed) return; version = versionArt(i.version); if (reduced && mode !== 'wait') draw(0); }).catch(() => {});

  const LOGO_Y = 44;
  const topX = Math.round((TW - logoTop.w) / 2);
  const botX = Math.round((TW - logoBot.w) / 2);
  const botY = LOGO_Y + logoTop.h + 2;
  const subY = botY + logoBot.h + 9;

  let disposed = false;
  // Hand-made art: animated layers first, then the flat composite, then the
  // procedural scene. Nothing is drawn until we know which one we have.
  let mode: 'wait' | 'layers' | 'art' | 'procedural' = 'wait';
  let layers: Record<keyof typeof TITLE_LAYERS, HTMLImageElement> | null = null;
  let art: HTMLImageElement | null = null;
  const settle = (m: typeof mode) => {
    if (disposed || mode !== 'wait') return;
    mode = m;
    if (reduced) draw(0);
  };
  const waitTimer = window.setTimeout(() => settle('procedural'), 2500);
  loadAll(TITLE_LAYERS)
    .then((l) => {
      layers = l;
      settle('layers');
    })
    .catch(() =>
      loadImage('./title-art.png').then(
        (img) => {
          art = img;
          settle('art');
        },
        () => settle('procedural'),
      ),
    );
  const twinkles = makeStars(26, TW, 170, 77, 1.3);
  // The front-facing party (tools/hero-front-sheet.ts); the old 22x24 run sheet stays the fallback.
  let partySheet: HTMLImageElement | null = null;
  let partySettled = false;
  loadImage(PARTY_SHEET).then((img) => { partySheet = img; }, () => {}).then(() => { partySettled = true; if (reduced && mode === 'layers') draw(0); });
  // Blinks: each hero on their own irregular clock.
  const blinkAt = [1.6, 2.9, 2.2, 3.6];
  let heroesDrawn = false;

  // visible area of the cover-fitted canvas, in low-res pixels
  let view = { x0: 0, y0: 0, x1: TW, y1: TH };
  const measure = () => {
    const w = layer.clientWidth || TW;
    const h = layer.clientHeight || TH;
    const s = Math.max(w / TW, h / TH);
    const vw = w / s;
    const vh = h / s;
    view = { x0: (TW - vw) / 2, y0: (TH - vh) / 2, x1: (TW + vw) / 2, y1: (TH + vh) / 2 };
  };
  measure();
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => { measure(); if (reduced) draw(0); }) : null;
  ro?.observe(layer);

  let started = false;
  let fadeTimer = 0;
  let shooter: Shooter | null = null;
  let nextShooter = 2.5;
  const rnd = mulberry(99);
  let raf = 0;
  let last = 0;
  let start = 0;

  const surfaceY = (x: number) => PCY - Math.sqrt(PR * PR - (x - PCX) * (x - PCX));

  function drawScene(t: number) {
    ctx.drawImage(sky, 0, 0);
    drawStars(ctx, stars, t, 200, reduced);
    // a small crescent moon
    const mx = 138;
    const my = 128;
    ctx.fillStyle = '#fff1c8';
    for (let y = -5; y <= 5; y++)
      for (let x = -5; x <= 5; x++) {
        const inMoon = x * x + y * y <= 25;
        const inBite = (x - 2) * (x - 2) + (y + 1) * (y + 1) <= 18;
        if (inMoon && !inBite) ctx.fillRect(mx + x, my + y, 1, 1);
      }

    for (const c of farLane) {
      const img = cloudsFar[c.c];
      const span = TW + img.width;
      const x = ((((c.x - t * 1.6) % span) + span) % span) - img.width;
      ctx.drawImage(img, Math.round(x), c.y);
    }
    if (shooter) drawShooter(ctx, shooter);
    ctx.drawImage(planet.render(reduced ? 0 : -t * 7), 0, HORIZON_Y - 12);
    for (const c of nearLane) {
      const img = cloudsNear[c.c];
      const span = TW + img.width;
      const x = ((((c.x - t * 4) % span) + span) % span) - img.width;
      ctx.drawImage(img, Math.round(x), c.y);
    }
    // the party walking along the crest
    const xs = [58, 79, 100, 121];
    xs.forEach((x, i) => {
      const frame = (reduced ? 0 : Math.floor(t * 3.5 + i * 0.5) % 2) as 0 | 1;
      drawHero(ctx, i, frame, true, x, Math.round(surfaceY(x)) + 1, 2);
    });
    // staff glow halo
    if (!reduced) {
      const gx = 121 + 6;
      const gy = Math.round(surfaceY(121)) + 1 - 30;
      ctx.fillStyle = `rgba(255,140,240,${0.18 + 0.12 * Math.sin(t * 5)})`;
      ctx.fillRect(gx - 2, gy - 1, 5, 3);
      ctx.fillRect(gx - 1, gy - 2, 3, 5);
    }
  }

  function drawLayers(t: number) {
    const L = layers!;
    ctx.drawImage(L.sky, 0, 0);
    drawStars(ctx, twinkles, t, 260, reduced);
    if (shooter) drawShooter(ctx, shooter);
    // sword: gentle bob and a pulsing glow
    const bob = reduced ? 0 : Math.round(Math.sin(t * 1.3) * 1.5);
    ctx.drawImage(L.sword, 0, bob);
    if (!reduced) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.12 + 0.12 * (0.5 + 0.5 * Math.sin(t * 2.2));
      ctx.drawImage(L.sword, 0, bob);
      ctx.restore();
      // a glint that climbs the blade
      const g = (t % 3.2) / 1.1;
      if (g < 1) {
        const gy = Math.round(lerp(112, 18, g)) + bob;
        ctx.fillStyle = 'rgba(255,255,255,0.9)';
        ctx.fillRect(89, gy, 2, 1);
        ctx.fillRect(90, gy - 1, 1, 3);
      }
    }
    ctx.drawImage(L.planet, 0, 0);
    // the party, standing together on the crest
    if (partySheet) drawParty(t);
    else {
      [60, 80, 100, 120].forEach((x, i) => {
        const f = reduced ? 0 : Math.floor(t * 6 + (i % 2) * 0.5) % 2;
        ctx.drawImage(L.party, f * 22, i * 24, 22, 24, x - 11, 252 - 23 - (f ? 1 : 0), 22, 24);
      });
    }
    ctx.drawImage(L.logo, Math.round(TW / 2 - L.logo.width / 2), Math.round(66 - L.logo.height / 2));
    // a small shimmer over the logo
    if (!reduced) {
      const k = Math.sin(t * 1.9);
      if (k > 0.86) {
        const r = k > 0.95 ? 2 : 1;
        const sx = Math.round(TW / 2 + L.logo.width / 2 - 8);
        const sy = Math.round(66 - L.logo.height / 2 + 6);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(sx - r, sy, r * 2 + 1, 1);
        ctx.fillRect(sx, sy - r, 1, r * 2 + 1);
      }
    }
  }

  /** The party on the overlay canvas: idle breathing, blinks, weapon glints, the crystal's glow. */
  function drawParty(t: number) {
    const sheet = partySheet!;
    hctx.clearRect(0, 0, heroCanvas.width, heroCanvas.height);
    heroesDrawn = true;
    PARTY_SPOTS.forEach(([cx, feet], i) => {
      const x = cx - PARTY_CX;
      const y = feet - PARTY_FEET;
      // a soft contact shadow on the grass
      hctx.fillStyle = 'rgba(20,10,40,0.32)';
      hctx.fillRect(cx - 8, feet - 1, 17, 3);
      hctx.fillRect(cx - 11, feet, 23, 1);
      let f = 0;
      let blink = false;
      if (!reduced) {
        // ~2.2 s breaths, each hero a little out of step with the others
        f = Math.floor(((t / 2.2 + i * 0.27) % 1) * 4);
        if (t >= blinkAt[i] + 0.14) blinkAt[i] = t + 2.4 + rnd() * 3;
        blink = t >= blinkAt[i];
      }
      hctx.drawImage(sheet, (f + (blink ? 4 : 0)) * PARTY_FW, i * PARTY_FH, PARTY_FW, PARTY_FH, x, y, PARTY_FW, PARTY_FH);
    });
    if (reduced) return;
    // the Arcanist's crystal pulses
    const [ox, oy] = ORB;
    const [acx, afeet] = PARTY_SPOTS[3];
    const lift = Math.floor(((t / 2.2 + 3 * 0.27) % 1) * 4) % 3 ? 1 : 0;
    const px = acx - PARTY_CX + ox;
    const py = afeet - PARTY_FEET + oy - lift;
    const pulse = 0.5 + 0.5 * Math.sin(t * 3);
    hctx.save();
    hctx.globalCompositeOperation = 'lighter';
    hctx.fillStyle = `rgba(120,200,255,${0.1 + 0.12 * pulse})`;
    hctx.fillRect(px - 6, py - 3, 13, 7);
    hctx.fillRect(px - 3, py - 6, 7, 13);
    hctx.fillStyle = `rgba(160,230,255,${0.12 + 0.18 * pulse})`;
    hctx.fillRect(px - 3, py - 1, 7, 3);
    hctx.fillRect(px - 1, py - 3, 3, 7);
    hctx.restore();
    // a glint runs along the heroes' weapons in turn
    const g = t % 5.6;
    const who = Math.floor(g / 1.4);
    const k = (g % 1.4) / 0.5;
    if (k < 1) {
      const [gx, gy] = PARTY_GLINTS[who];
      const [hcx, hfeet] = PARTY_SPOTS[who];
      const sx = hcx - PARTY_CX + gx;
      const sy = hfeet - PARTY_FEET + gy;
      const r = k < 0.3 || k > 0.7 ? 1 : 2;
      hctx.fillStyle = 'rgba(255,255,255,0.95)';
      hctx.fillRect(sx - r, sy, r * 2 + 1, 1);
      hctx.fillRect(sx, sy - r, 1, r * 2 + 1);
      if (r > 1) hctx.fillRect(sx - 1, sy - 1, 3, 3);
    }
  }

  function drawPrompt(t: number, y: number) {
    const on = gate.armed(performance.now()) && (reduced || started || t % 1 < 0.62);
    if (on) ctx.drawImage(prompt.canvas, Math.round((TW - prompt.w) / 2), Math.round(y - prompt.h / 2));
    ctx.drawImage(version.canvas, Math.floor(view.x1 - version.w - 3), Math.floor(view.y1 - version.h - 3));
  }

  function drawLogo(t: number) {
    ctx.drawImage(logoTop.canvas, topX, LOGO_Y);
    ctx.drawImage(logoBot.canvas, botX, botY);
    // shimmer sweep
    if (!reduced) {
      const period = 4.2;
      const p = (t % period) / 1.4;
      if (p < 1) {
        const band = lerp(-30, 170, p);
        const sweep = (art: TextArt, ox: number, oy: number) => {
          for (const [x, y] of art.fill) {
            const k = x + ox + (y + oy) * 0.55 - band;
            if (k > -4 && k < 4) {
              ctx.fillStyle = `rgba(255,255,255,${(1 - Math.abs(k) / 4) * 0.85})`;
              ctx.fillRect(x + ox, y + oy, 1, 1);
            }
          }
        };
        sweep(logoTop, topX, LOGO_Y);
        sweep(logoBot, botX, botY);
      }
      // a couple of sparkles that blink on the letters
      const sparks = [
        [topX + 3, LOGO_Y + 3, 0],
        [botX + logoBot.w - 6, botY + 4, 1.7],
        [botX + 30, botY + logoBot.h - 5, 3.1],
      ];
      for (const [sx, sy, ph] of sparks) {
        const k = Math.sin(t * 2.1 + ph);
        if (k > 0.82) {
          const r = k > 0.94 ? 2 : 1;
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(sx - r, sy, r * 2 + 1, 1);
          ctx.fillRect(sx, sy - r, 1, r * 2 + 1);
        }
      }
    }
    // ornament: line + diamond
    const oy = subY - 5;
    const half = 34;
    for (let x = -half; x <= half; x++) {
      if (Math.abs(x) < 4) continue;
      ctx.fillStyle = Math.abs(x) > half - 6 ? 'rgba(243,197,117,0.45)' : '#f3c575';
      ctx.fillRect(TW / 2 + x, oy, 1, 1);
    }
    ctx.fillStyle = '#2b0f2e';
    ctx.fillRect(TW / 2 - 3, oy - 3, 7, 7);
    ctx.fillStyle = '#ffe58a';
    ctx.fillRect(TW / 2 - 1, oy - 2, 3, 5);
    ctx.fillRect(TW / 2 - 2, oy - 1, 5, 3);
    ctx.fillStyle = '#fffbe6';
    ctx.fillRect(TW / 2, oy - 1, 1, 1);

    ctx.drawImage(subtitle.canvas, Math.round((TW - subtitle.w) / 2), subY + 1);
  }

  function draw(t: number) {
    if (heroesDrawn && !(mode === 'layers' && partySheet)) {
      hctx.clearRect(0, 0, heroCanvas.width, heroCanvas.height);
      heroesDrawn = false;
    }
    if (mode === 'wait') {
      ctx.fillStyle = '#0b0a1f';
      ctx.fillRect(0, 0, TW, TH);
    } else if (mode === 'layers') {
      drawLayers(t);
      drawPrompt(t, 176);
    } else if (mode === 'art') {
      ctx.drawImage(art!, 0, 0, TW, TH);
      drawPrompt(t, 176);
    } else {
      drawScene(t);
      drawLogo(t);
      drawPrompt(t, 266);
    }
    if (bootArtShownAt() !== null && mode !== 'wait' && (partySettled || mode !== 'layers')) dropBootArt();
  }

  function frame(now: number) {
    if (disposed) return;
    if (!start) {
      start = now;
      last = now;
    }
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    const t = (now - start) / 1000;
    if (shooter) {
      shooter.age += dt;
      shooter.x += shooter.vx * dt;
      shooter.y += shooter.vy * dt;
      if (shooter.age >= shooter.life) shooter = null;
    } else if (t > nextShooter) {
      shooter = { x: 60 + rnd() * 110, y: 8 + rnd() * 50, vx: -95 - rnd() * 40, vy: 38 + rnd() * 20, age: 0, life: 0.75 };
      nextShooter = t + 4 + rnd() * 5;
    }
    draw(t);
    raf = requestAnimationFrame(frame);
  }

  if (reduced) draw(0);
  else raf = requestAnimationFrame(frame);
  // Reduced motion draws once, so the prompt (hidden until the gate arms) is redrawn here. This
  // timer only redraws: it never leaves the splash.
  let promptShown = false;
  const tick = window.setInterval(() => {
    const on = gate.armed(performance.now());
    if (reduced && on !== promptShown) draw(0);
    promptShown = on;
  }, 100);

  // Only a tap the gate passes starts the game (or the prologue).
  const begin = () => {
    if (started || disposed) return;
    started = true;
    try {
      opts.onStart();
    } finally {
      layer.classList.add('intro-out');
      fadeTimer = window.setTimeout(dispose, 420);
    }
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') {
      e.preventDefault();
      if (gate.key(performance.now(), e.repeat)) begin();
    }
  };
  // A tap = pointerdown then pointerup of the same pointer on the splash, both after arming.
  layer.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    gate.pointerDown(e.pointerId, performance.now());
  });
  layer.addEventListener('pointerup', (e) => {
    if (gate.pointerUp(e.pointerId, performance.now())) begin();
  });
  const cancel = (e: PointerEvent) => gate.pointerCancel(e.pointerId);
  layer.addEventListener('pointercancel', cancel);
  layer.addEventListener('pointerleave', cancel);
  // Pointer taps are handled above; a click with no pointer behind it (detail 0: a screen reader
  // or switch activating the button) counts like a key press.
  hit.addEventListener('click', (e) => {
    if (e.detail === 0 && gate.key(performance.now())) begin();
  });
  // Going to the background disarms it; coming back re-arms SPLASH_ARM_MS later, so the touch
  // that brings the app back never counts.
  const onVisibility = () => {
    if (document.hidden) gate.hide();
    else gate.show(performance.now());
  };
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('keydown', onKey);
  requestAnimationFrame(() => {
    if (!disposed) hit.focus({ preventScroll: true });
  });

  function dispose() {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(raf);
    clearInterval(tick);
    clearTimeout(fadeTimer);
    clearTimeout(waitTimer);
    window.removeEventListener('keydown', onKey);
    document.removeEventListener('visibilitychange', onVisibility);
    ro?.disconnect();
    layer.remove();
  }
  return dispose;
}

// ---------------------------------------------------------------------------
// Prologue
// ---------------------------------------------------------------------------

const VW = 180;
const VH = 150;

interface Card {
  text: string;
  scene: (ctx: Ctx, t: number) => void;
  duration: number;
}

interface SceneKit {
  reduced: boolean;
}

function buildScenes(kit: SceneKit): Card[] {
  const { reduced } = kit;

  // --- 1. a tiny world spinning in space ---------------------------------
  const space = gradientCanvas(VW, VH, ['#03030f', '#080824', '#120f38', '#1c1446', '#241850'].map(hex));
  const spaceStars = makeStars(90, VW, VH, 5, 1);
  const L = (() => {
    const v = [-0.55, -0.5, 0.67];
    const m = Math.hypot(v[0], v[1], v[2]);
    return v.map((x) => x / m);
  })();
  const smallPlanet = new Sphere({
    w: 120,
    h: 120,
    cx: 60,
    cy: 60,
    R: 40,
    k: TEX_N / (2 * Math.PI * 40),
    light: (nx, ny, nz) => clamp((nx * L[0] + ny * L[1] + nz * L[2]) * 1.1 + 0.12),
    rim: undefined,
    atmo: { colors: ['#bdf2ff', '#6ec4f2', '#3a74c8', '#283c8a'].map(hex), width: 6, power: 1.5 },
  });
  const nebula = (() => {
    const [c, g] = makeCanvas(VW, VH);
    const img = g.createImageData(VW, VH);
    const pal = ['#2a1550', '#45206a', '#6a2c7a'].map(hex);
    for (let y = 0; y < VH; y++)
      for (let x = 0; x < VW; x++) {
        const v = Math.sin(x * 0.05 + y * 0.03) * 0.5 + Math.sin(x * 0.021 - y * 0.06 + 1.3) * 0.5;
        const band = 1 - Math.abs((y - 30 - x * 0.35) / 34);
        const dens = clamp(band * (0.45 + 0.35 * v));
        if (dens > 0.15 + bayer(x, y) * 0.8) setPx(img.data, VW, x, y, ditherPick(pal, dens, x, y));
      }
    g.putImageData(img, 0, 0);
    return c;
  })();
  const planetScene = (ctx: Ctx, t: number) => {
    ctx.drawImage(space, 0, 0);
    ctx.globalAlpha = 0.7;
    ctx.drawImage(nebula, 0, 0);
    ctx.globalAlpha = 1;
    drawStars(ctx, spaceStars, t, VH * 1.6, reduced);
    const a = (reduced ? 1 : t * 0.9) + 0.6;
    const mx = Math.round(90 + Math.cos(a) * 64);
    const my = Math.round(76 + Math.sin(a) * 13 - Math.cos(a) * 4);
    const moon = (alpha: number) => {
      ctx.fillStyle = `rgba(216,208,232,${alpha})`;
      ctx.fillRect(mx - 1, my - 2, 3, 5);
      ctx.fillRect(mx - 2, my - 1, 5, 3);
      ctx.fillStyle = `rgba(140,128,170,${alpha})`;
      ctx.fillRect(mx + 1, my, 1, 2);
    };
    if (Math.sin(a) < 0) moon(1);
    ctx.drawImage(smallPlanet.render(reduced ? 0 : t * 9), 30, 16);
    if (Math.sin(a) >= 0) moon(1);
    // a soft twinkle where the heroes walk
    const k = 0.5 + 0.5 * Math.sin(t * 3);
    ctx.fillStyle = `rgba(255,236,160,${0.5 + 0.5 * k})`;
    ctx.fillRect(81, 37, 1, 1);
  };

  // --- 2. the Starforge at the world's heart -----------------------------
  const coreScene = (ctx: Ctx, t: number) => {
    const T = reduced ? 2 : t;
    ctx.drawImage(space, 0, 0);
    ctx.globalAlpha = 0.6;
    ctx.drawImage(nebula, 0, 0);
    ctx.globalAlpha = 1;
    drawStars(ctx, spaceStars, t, VH * 1.6, reduced);
    const cx = 90;
    const cy = 76;
    const pulse = reduced ? 0.8 : 0.75 + 0.25 * Math.sin(t * 2.4);
    const bloom = smooth(0, 1.6, T);
    // rays reaching out past the planet
    for (let y = 0; y < VH; y++)
      for (let x = 0; x < VW; x++) {
        const dd = Math.hypot(x - cx, y - cy);
        if (dd < 40 || dd > 88) continue;
        const a = Math.atan2(y - cy, x - cx);
        const ray = Math.pow(Math.max(0, Math.cos(a * 6 + (reduced ? 0 : t * 0.25))), 6);
        if (ray * (1 - (dd - 40) / 48) * 0.7 * bloom > bayer(x, y)) {
          ctx.fillStyle = 'rgba(255,214,120,0.45)';
          ctx.fillRect(x, y, 1, 1);
        }
      }
    ctx.drawImage(smallPlanet.render(reduced ? 0 : t * 6), 30, 16);
    // the heart glows through the crust
    for (let y = cy - 40; y < cy + 40; y++)
      for (let x = cx - 40; x < cx + 40; x++) {
        const dd = Math.hypot(x - cx, y - cy) / 38;
        if (dd >= 1) continue;
        const k = Math.pow(1 - dd, 1.6) * bloom * pulse;
        if (k > bayer(x, y)) {
          ctx.fillStyle = dd < 0.22 ? '#fffbe0' : dd < 0.45 ? 'rgba(255,214,110,0.85)' : 'rgba(255,150,60,0.55)';
          ctx.fillRect(x, y, 1, 1);
        }
      }
    // glowing roads lit by the forge
    for (let i = 0; i < 3; i++) {
      const tilt = -0.5 + i * 0.5;
      for (let a = 0; a < Math.PI * 2; a += 0.025) {
        const px = Math.cos(a + (reduced ? 0 : t * 0.6)) * 39;
        const pz = Math.sin(a + (reduced ? 0 : t * 0.6));
        if (pz < 0) continue;
        const x = Math.round(cx + px);
        const y = Math.round(cy + px * tilt * 0.6 + (i - 1) * 14 * pz);
        if (((a * 40) | 0) % 3 === 0) continue;
        ctx.fillStyle = `rgba(255,226,140,${0.35 + 0.5 * pz * bloom})`;
        ctx.fillRect(x, y, 1, 1);
      }
    }
    // the star itself
    const r = Math.round(3 + 4 * pulse * bloom);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(cx - r, cy, r * 2 + 1, 1);
    ctx.fillRect(cx, cy - r, 1, r * 2 + 1);
    ctx.fillRect(cx - 1, cy - 1, 3, 3);
    ctx.fillStyle = 'rgba(255,240,180,0.8)';
    ctx.fillRect(cx - 2, cy - 2, 5, 5);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(cx - 1, cy - 1, 3, 3);
    // embers drifting outward
    if (!reduced)
      for (let i = 0; i < 14; i++) {
        const a = i * 2.39996;
        const life = (t * 0.45 + i * 0.137) % 1;
        const rr = 6 + life * 70;
        ctx.fillStyle = `rgba(255,${200 - life * 80},${110 - life * 60},${1 - life})`;
        ctx.fillRect(Math.round(cx + Math.cos(a) * rr), Math.round(cy + Math.sin(a) * rr * 0.9), 1, 1);
      }
  };

  // --- 3. the light dims and mist rolls in --------------------------------
  const nightSky = gradientCanvas(VW, VH, ['#05061a', '#0b0e2c', '#141a40', '#1f2752', '#2b3462'].map(hex), 120);
  const warmSky = gradientCanvas(VW, VH, ['#0e0b26', '#241a4a', '#4a2a5e', '#8a4a5e', '#d88a5a', '#ffc070'].map(hex), 112);
  const wsStars = makeStars(60, VW, 90, 11, 1.2);
  const [fogC, fogG] = makeCanvas(VW, VH);
  const fogImg = fogG.createImageData(VW, VH);
  const hill = (x: number) => 120 + ((x - 90) * (x - 90)) / 520;
  const beastArt = (rows: string[]) => {
    const w = rows[0].length;
    const h = rows.length;
    const [c, g] = makeCanvas(w, h);
    const eyes: [number, number][] = [];
    rows.forEach((row, y) =>
      [...row].forEach((ch, x) => {
        if (ch === '.') return;
        if (ch === 'e') eyes.push([x, y]);
        const lit = y === 0 || rows[y - 1][x] === '.';
        g.fillStyle = ch === 'e' ? '#0a0816' : lit ? '#2c2648' : '#0d0b1c';
        g.fillRect(x, y, 1, 1);
      }),
    );
    return { c, eyes, w, h };
  };
  const BEASTS = [
    beastArt([
      'x.........x',
      'xx.......xx',
      '.x.xxxxx.x.',
      '..xxxxxxx..',
      '..xexxxex..',
      '.xxxxxxxxx.',
      'xxxxxxxxxxx',
      'xxxxxxxxxxx',
      'x.xxxxxxx.x',
      'x.xxxxxxx.x',
      '..xxx.xxx..',
      '..xx...xx..',
      '.xxx...xxx.',
    ]),
    beastArt([
      '..x............',
      '.xxx...........',
      'xxexx..........',
      'xxxxxxxxxxxxx.x',
      '.xxxxxxxxxxxxx.',
      '..xxxxxxxxxxx..',
      '..xx.x....x.xx.',
      '..x..x....x..x.',
      '.xx.xx...xx.xx.',
    ]),
    beastArt(['...xxx...', '..xxxxx..', '.xxexexx.', 'xxxxxxxxx', 'xxxxxxxxx', '.xxxxxxx.']),
    beastArt(['x.......x', 'xx.xxx.xx', '.xxexexx.', '...x.x...']),
  ];
  const mistScene = (ctx: Ctx, t: number) => {
    const T = reduced ? 9 : t;
    const g = (1 - smooth(0.4, 3.8, T)) * (reduced ? 1 : 0.88 + 0.12 * Math.sin(t * 17) * Math.sin(t * 2.9));
    ctx.drawImage(nightSky, 0, 0);
    ctx.globalAlpha = clamp(g * 1.1);
    ctx.drawImage(warmSky, 0, 0);
    ctx.globalAlpha = 1;
    drawStars(ctx, wsStars, t, 110, reduced);
    // the far forge-light low over the hills, dimming
    const fx = 90;
    const fy = 92;
    const R = 6 + g * 26;
    for (let y = Math.floor(fy - R); y < fy + R; y++)
      for (let x = Math.floor(fx - R); x < fx + R; x++) {
        const dd = Math.hypot(x - fx, y - fy) / R;
        if (dd < 1 && Math.pow(1 - dd, 1.4) * (0.25 + g) > bayer(x, y)) {
          ctx.fillStyle = dd < 0.25 ? (g > 0.3 ? '#fff4c8' : '#c8a46a') : dd < 0.55 ? 'rgba(255,200,110,0.6)' : 'rgba(255,140,80,0.35)';
          ctx.fillRect(x, y, 1, 1);
        }
      }
    // distant hills
    for (let x = 0; x < VW; x++) {
      const hy = Math.round(98 + Math.sin(x * 0.06) * 5 + Math.sin(x * 0.023 + 2) * 6);
      ctx.fillStyle = css(mixRGB(hex('#141a36'), hex('#3a2a4e'), g));
      ctx.fillRect(x, hy, 1, VH - hy);
    }
    // near ground
    for (let x = 0; x < VW; x++) {
      const hy = Math.round(hill(x));
      ctx.fillStyle = css(mixRGB(hex('#1a2b34'), hex('#3a5a3a'), g));
      ctx.fillRect(x, hy, 1, 2);
      ctx.fillStyle = '#10182a';
      ctx.fillRect(x, hy + 2, 1, VH - hy);
      if ((x * 7) % 11 === 0) {
        ctx.fillStyle = '#2a4048';
        ctx.fillRect(x, hy - 1, 1, 1);
      }
    }
    // beasts walk out of the mist
    const placed = [
      { b: 0, x: 30, at: 2.2, base: 132 },
      { b: 1, x: 128, at: 2.9, base: 130 },
      { b: 2, x: 84, at: 3.6, base: 134 },
      { b: 3, x: 140, at: 4.2, base: 52 },
      { b: 3, x: 36, at: 4.8, base: 44 },
    ];
    const eyes: [number, number, number][] = [];
    for (const p of placed) {
      const k = smooth(p.at, p.at + 1.4, T);
      if (k <= 0) continue;
      const art = BEASTS[p.b];
      const fly = p.b === 3;
      const bob = reduced ? 0 : Math.round(Math.sin(t * (fly ? 6 : 2) + p.x) * (fly ? 2 : 0.6));
      const dx = Math.round(p.x + (fly ? (reduced ? 0 : Math.sin(t * 0.7 + p.x) * 8) : 0));
      const dy = Math.round(p.base - art.h + (fly ? 0 : (1 - k) * (art.h + 4)) + bob);
      ctx.globalAlpha = fly ? k : 1;
      ctx.drawImage(art.c, dx, dy);
      ctx.globalAlpha = 1;
      for (const [ex, ey] of art.eyes) eyes.push([dx + ex, dy + ey, k]);
    }
    // mist
    const level = lerp(150, 100, smooth(0.3, 5, T));
    const thick = 0.3 + smooth(0, 4.5, T) * 0.5;
    const d = fogImg.data;
    d.fill(0);
    const fogPal = ['#3a4370', '#5a6494', '#8c94bc', '#c2c8e2'].map(hex);
    const drift = reduced ? 0 : t;
    for (let y = Math.max(0, Math.floor(level - 26)); y < VH; y++)
      for (let x = 0; x < VW; x++) {
        const wave = Math.sin(x * 0.07 + drift * 0.9 + Math.sin(y * 0.15 + drift * 0.4) * 1.6) * 0.5 + 0.5;
        const wave2 = Math.sin(x * 0.031 - drift * 0.5 + y * 0.05) * 0.5 + 0.5;
        const body = clamp((y - level + 26) / 30);
        const dens = body * thick * (0.45 + 0.35 * wave + 0.2 * wave2);
        if (dens > bayer(x, y) * 0.9 + 0.05) setPx(d, VW, x, y, ditherPick(fogPal, clamp(dens * 1.1 - (y - level) / 120), x, y), 180);
      }
    fogG.putImageData(fogImg, 0, 0);
    ctx.drawImage(fogC, 0, 0);
    // eyes glow through the mist
    for (const [x, y, k] of eyes) {
      const blinkOff = !reduced && Math.sin(t * 1.3 + x * 0.7) > 0.97;
      if (blinkOff) continue;
      ctx.fillStyle = `rgba(255,70,70,${k})`;
      ctx.fillRect(x, y, 1, 1);
      ctx.fillStyle = `rgba(255,90,60,${k * 0.25})`;
      ctx.fillRect(x - 1, y - 1, 3, 3);
    }
  };

  // --- 3. four companions -------------------------------------------------
  const duskSky = gradientCanvas(VW, VH, ['#141238', '#2a1d55', '#4c2a6a', '#7a3a72', '#b85a72', '#ec8c6e'].map(hex), 118);
  const heroStars = makeStars(40, VW, 70, 23, 1.4);
  const nameArt = HEROES.map((h) => smallText(h.name.toUpperCase(), [hex('#ffffff'), hex(h.cape), mixRGB(hex(h.cape), [255, 255, 255], 0.2)], INK));
  const heroesScene = (ctx: Ctx, t: number) => {
    ctx.drawImage(duskSky, 0, 0);
    drawStars(ctx, heroStars, t, 90, reduced);
    // ground with planet curve
    for (let x = 0; x < VW; x++) {
      const gy = Math.round(110 + ((x - 90) * (x - 90)) / 700);
      ctx.fillStyle = '#ffcf8a';
      ctx.fillRect(x, gy - 1, 1, 1);
      ctx.fillStyle = '#3f7a3a';
      ctx.fillRect(x, gy, 1, 2);
      ctx.fillStyle = '#2a5530';
      ctx.fillRect(x, gy + 2, 1, 3);
      ctx.fillStyle = '#1c3a26';
      ctx.fillRect(x, gy + 5, 1, VH);
      if ((x * 5) % 13 === 0) {
        ctx.fillStyle = '#6cb44e';
        ctx.fillRect(x, gy, 1, 1);
      }
    }
    HEROES.forEach((h, i) => {
      const x = 27 + i * 42;
      const at = 0.4 + i * 1.05;
      const age = reduced ? 9 : t - at;
      if (age < 0) return;
      const gy = Math.round(110 + ((x - 90) * (x - 90)) / 700);
      // spotlight
      ctx.fillStyle = 'rgba(255,240,200,0.07)';
      ctx.fillRect(x - 14, gy - 40, 28, 42);
      if (age < 0.45 && !reduced) {
        // arrival sparkle burst
        const k = age / 0.45;
        const r = 4 + k * 16;
        for (let j = 0; j < 10; j++) {
          const a = (j / 10) * Math.PI * 2 + k;
          ctx.fillStyle = j % 2 ? h.cape : '#ffffff';
          ctx.fillRect(Math.round(x + Math.cos(a) * r), Math.round(gy - 14 + Math.sin(a) * r), 1, 1);
        }
        ctx.globalAlpha = k;
      }
      const frame = (reduced ? 0 : Math.floor(t * 1.6 + i * 0.7) % 2) as 0 | 1;
      // shadow
      ctx.fillStyle = 'rgba(10,14,30,0.45)';
      ctx.fillRect(x - 7, gy, 15, 2);
      drawHero(ctx, i, frame, false, x, gy, 2);
      ctx.globalAlpha = 1;
      if (age > 0.2) {
        const n = nameArt[i];
        ctx.drawImage(n.canvas, Math.round(x - n.w / 2), gy + 10);
      }
    });
  };

  // --- 4. gear reforging --------------------------------------------------
  const forgeBg = (() => {
    const c = gradientCanvas(VW, VH, ['#0c070e', '#1a0d14', '#2c1218', '#46191a', '#6a2a18'].map(hex));
    const g = c.getContext('2d')!;
    // brick wall
    for (let y = 4; y < 100; y += 8)
      for (let x = (y / 8) % 2 ? -8 : 0; x < VW; x += 16) {
        g.fillStyle = 'rgba(0,0,0,0.35)';
        g.fillRect(x, y, 16, 1);
        g.fillRect(x, y, 1, 8);
        g.fillStyle = 'rgba(255,150,90,0.05)';
        g.fillRect(x + 1, y + 1, 14, 1);
      }
    return c;
  })();
  interface SwordSpec {
    len: number;
    w: number;
    blade: RGB[];
    guard: RGB[];
    guardW: number;
    grip: string;
    gem: string;
    wave?: number;
    tipLen: number;
  }
  const SWORDS: SwordSpec[] = [
    { len: 30, w: 3, blade: ['#7a4a22', '#b07a3a', '#e8b070'].map(hex), guard: ['#4a4448', '#6a6266'].map(hex), guardW: 4, grip: '#4a2e22', gem: '#6a6266', tipLen: 3 },
    { len: 50, w: 5, blade: ['#3d6fc0', '#9fd6ff', '#f4fbff'].map(hex), guard: ['#b07a22', '#ffd35a'].map(hex), guardW: 8, grip: '#3a2a5a', gem: '#c46bff', tipLen: 6 },
    { len: 46, w: 7, blade: ['#9a2414', '#f05a22', '#ffd36a'].map(hex), guard: ['#2a2230', '#4a3e52'].map(hex), guardW: 10, grip: '#5a1a14', gem: '#ff5a3a', wave: 1, tipLen: 7 },
  ];
  const drawSword = (ctx: Ctx, cx: number, tipY: number, s: SwordSpec, t: number) => {
    for (let y = 0; y < s.len; y++) {
      const fromTip = y;
      let w = s.w;
      if (fromTip < s.tipLen) w = Math.max(1, Math.round((s.w * (fromTip + 1)) / (s.tipLen + 1)));
      const off = s.wave ? Math.round(Math.sin(y * 0.55 + t * 6) * s.wave) : 0;
      const x0 = cx - Math.floor(w / 2) + (s.wave && fromTip >= s.tipLen ? (y % 4 < 2 ? 0 : 0) : 0);
      for (let x = 0; x < w; x++) {
        let c = s.blade[1];
        if (x === 0) c = s.blade[0];
        else if (x === Math.floor(w / 2)) c = s.blade[2];
        if (s.wave && (x === 0 || x === w - 1)) {
          // flickering flame edge
          ctx.fillStyle = css(s.blade[(y + Math.floor(t * 12)) % 3]);
          ctx.fillRect(x0 + x + (x === 0 ? off - 1 : off + 1), tipY + y, 1, 1);
        }
        ctx.fillStyle = css(c);
        ctx.fillRect(x0 + x, tipY + y, 1, 1);
      }
    }
    const gy = tipY + s.len;
    const gw = s.guardW;
    ctx.fillStyle = css(s.guard[0]);
    ctx.fillRect(cx - gw, gy, gw * 2 + 1, 3);
    ctx.fillStyle = css(s.guard[1]);
    ctx.fillRect(cx - gw, gy, gw * 2 + 1, 1);
    if (gw > 5) {
      ctx.fillRect(cx - gw, gy - 2, 1, 2);
      ctx.fillRect(cx + gw, gy - 2, 1, 2);
    }
    ctx.fillStyle = s.grip;
    ctx.fillRect(cx - 1, gy + 3, 3, 9);
    ctx.fillStyle = 'rgba(255,255,255,0.15)';
    for (let y = gy + 4; y < gy + 12; y += 2) ctx.fillRect(cx - 1, y, 3, 1);
    ctx.fillStyle = css(s.guard[0]);
    ctx.fillRect(cx - 2, gy + 12, 5, 3);
    ctx.fillStyle = s.gem;
    ctx.fillRect(cx - 1, gy + 13, 3, 1);
    ctx.fillRect(cx, gy + 12, 1, 3);
  };
  const forgeScene = (ctx: Ctx, t: number) => {
    ctx.drawImage(forgeBg, 0, 0);
    const T = reduced ? 9 : t;
    const stage = T < 2.4 ? 0 : T < 5.4 ? 1 : 2;
    const since = stage === 0 ? T : stage === 1 ? T - 2.4 : T - 5.4;
    // fire glow behind the anvil
    const flick = reduced ? 0.6 : 0.6 + 0.2 * Math.sin(t * 13) * Math.sin(t * 5.3);
    for (let y = 92; y < VH; y++)
      for (let x = 30; x < 150; x++) {
        const dd = Math.hypot((x - 90) / 2.2, (y - 140) / 1.2) / 30;
        if ((1 - dd) * flick > bayer(x, y)) {
          ctx.fillStyle = dd < 0.5 ? 'rgba(255,200,100,0.5)' : 'rgba(255,110,50,0.35)';
          ctx.fillRect(x, y, 1, 1);
        }
      }
    // floor
    ctx.fillStyle = '#140c10';
    ctx.fillRect(0, 128, VW, VH);
    ctx.fillStyle = '#3a2420';
    ctx.fillRect(0, 128, VW, 1);
    for (let x = 6; x < VW; x += 23) {
      ctx.fillStyle = '#24161a';
      ctx.fillRect(x, 133 + (x % 3) * 4, 9, 1);
    }
    // anvil
    ctx.fillStyle = '#1c1a24';
    ctx.fillRect(66, 108, 54, 5);
    for (let j = 0; j < 4; j++) ctx.fillRect(52 + j * 3, 108 + j, 14 - j * 3, 1);
    ctx.fillRect(120, 108, 4, 3);
    ctx.fillRect(80, 113, 26, 9);
    ctx.fillRect(70, 122, 46, 6);
    ctx.fillStyle = '#5a5668';
    ctx.fillRect(53, 108, 70, 1);
    ctx.fillStyle = '#34323f';
    ctx.fillRect(66, 109, 57, 1);
    ctx.fillRect(81, 113, 1, 9);
    ctx.fillRect(70, 122, 46, 1);
    ctx.fillStyle = 'rgba(255,140,70,0.35)';
    ctx.fillRect(66, 112, 54, 1);
    ctx.fillRect(70, 127, 46, 1);
    // sword
    const s = SWORDS[stage];
    const bob = reduced ? 0 : Math.round(Math.sin(t * 2.2) * 1.5);
    const shake = stage === 0 && !reduced && since > 1.2 ? Math.round(Math.sin(t * 60) * 0.8) : 0;
    const tipY = 104 - s.len - 15 + bob;
    // glow halo for reforged blades
    if (stage > 0) {
      const col = stage === 1 ? '120,200,255' : '255,120,60';
      for (let y = tipY - 6; y < tipY + s.len + 20; y++)
        for (let x = 60; x < 120; x++) {
          const dd = Math.hypot((x - 90) / 1, (y - (tipY + s.len / 2)) / 2.4) / 26;
          if ((1 - dd) * 0.45 > bayer(x, y)) {
            ctx.fillStyle = `rgba(${col},0.22)`;
            ctx.fillRect(x, y, 1, 1);
          }
        }
    }
    drawSword(ctx, 90 + shake, tipY, s, t);
    // a glint travelling down the blade
    if (stage > 0 && !reduced) {
      const gp = ((t * 0.8) % 1.6) / 1.6;
      if (gp < 1) {
        const gy = Math.round(tipY + gp * s.len);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(90, gy, 1, 2);
        ctx.fillRect(89, gy + 1, 3, 1);
      }
    }
    // hammer sparks
    if (!reduced) {
      const beat = (T % 0.6) / 0.6;
      const strike = stage === 0 || since > 1.6;
      if (strike && beat < 0.5) {
        for (let j = 0; j < 9; j++) {
          const a = -Math.PI / 2 + (j - 4) * 0.32;
          const r = 3 + beat * 26 + (j % 3) * 2;
          ctx.fillStyle = j % 2 ? '#ffd35a' : '#ffffff';
          ctx.fillRect(Math.round(90 + Math.cos(a) * r), Math.round(108 + Math.sin(a) * r + beat * beat * 14), 1, 1);
        }
      }
      // orbiting sparkles around new gear
      if (stage > 0) {
        for (let j = 0; j < 4; j++) {
          const a = t * 1.6 + (j * Math.PI) / 2;
          const sx = Math.round(90 + Math.cos(a) * 22);
          const sy = Math.round(tipY + s.len / 2 + Math.sin(a) * 30);
          const k = Math.sin(t * 5 + j) > 0.2;
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(sx, sy, 1, 1);
          if (k) {
            ctx.fillRect(sx - 1, sy, 3, 1);
            ctx.fillRect(sx, sy - 1, 1, 3);
          }
        }
      }
      // reforge flash
      const flashAt = [2.4, 5.4];
      for (const f of flashAt) {
        const k = (T - f) / 0.5;
        if (k > -0.12 && k < 1) {
          const strength = k < 0 ? 1 + k / 0.12 : 1 - k;
          const r = 8 + Math.max(0, k) * 90;
          ctx.fillStyle = `rgba(255,255,240,${strength * 0.85})`;
          for (let y = 0; y < VH; y++)
            for (let x = 0; x < VW; x++) {
              const dd = Math.hypot(x - 90, y - 70);
              if (dd < r && strength * (1 - dd / r) * 1.6 > bayer(x, y)) ctx.fillRect(x, y, 1, 1);
            }
        }
      }
    }
  };

  // --- 6. sunrise over the curved world ----------------------------------
  const sunriseSky = gradientCanvas(VW, VH, ['#1e2462', '#3a3a86', '#6c4c9c', '#b0629a', '#ec8a7c', '#ffbe78', '#ffe6a8'].map(hex), 104, 0);
  const SR = 220;
  const sunrisePlanet = new Sphere({
    w: VW,
    h: 62,
    cx: VW / 2,
    cy: SR + 6,
    R: SR,
    k: 0.75,
    light: (nx, _ny, _nz, edge) => clamp(0.1 + Math.exp(-edge / 12) * (0.5 + 0.5 * (1 - Math.min(1, Math.abs(nx) * 2))) + Math.exp(-edge / 40) * 0.15),
    rim: ['#fff6c8', '#ffd27a', '#ff9f6a'].map(hex),
    atmo: { colors: ['#fff1b8', '#ffcf86', '#ff9f7a'].map(hex), width: 7, power: 1.3 },
  });
  const sunCloudPal = ['#7a4a8a', '#c06a8a', '#f6a08a', '#ffd6a8'].map(hex);
  const sunClouds = [makeCloud(50, 13, 31, sunCloudPal), makeCloud(38, 11, 37, sunCloudPal)];
  const sunriseScene = (ctx: Ctx, t: number) => {
    const T = reduced ? 6 : t;
    ctx.drawImage(sunriseSky, 0, 0);
    const horizon = 100;
    const rise = Math.min(34, 10 + T * 4);
    const sx = 62;
    const sy = horizon + 10 - rise;
    // rays
    if (!reduced) {
      for (let y = 0; y < horizon + 6; y++)
        for (let x = 0; x < VW; x++) {
          const a = Math.atan2(y - sy, x - sx);
          const ray = Math.sin(a * 9 + t * 0.35);
          const dd = Math.hypot(x - sx, y - sy);
          if (ray > 0.55 && dd < 120 && (1 - dd / 120) * 0.35 > bayer(x, y)) {
            ctx.fillStyle = 'rgba(255,240,190,0.35)';
            ctx.fillRect(x, y, 1, 1);
          }
        }
    }
    // sun disc
    for (let y = -26; y <= 26; y++)
      for (let x = -26; x <= 26; x++) {
        const dd = Math.hypot(x, y);
        if (dd < 15) {
          ctx.fillStyle = dd < 11 ? '#fffbe6' : dd < 13.5 ? '#fff0b0' : '#ffd77a';
          ctx.fillRect(sx + x, sy + y, 1, 1);
        } else if (dd < 26 && (1 - (dd - 15) / 11) * 0.6 > bayer(x + 64, y + 64)) {
          ctx.fillStyle = 'rgba(255,226,150,0.55)';
          ctx.fillRect(sx + x, sy + y, 1, 1);
        }
      }
    // clouds drifting
    sunClouds.forEach((c, i) => {
      const span = VW + c.width;
      const x = ((((i * 97 + 20 - T * (2 + i)) % span) + span) % span) - c.width;
      ctx.drawImage(c, Math.round(x), 46 + i * 22);
    });
    ctx.drawImage(sunrisePlanet.render(reduced ? 0 : -t * 9), 0, horizon - 6);
    const surf = (x: number) => horizon + SR - Math.sqrt(SR * SR - (x - 90) * (x - 90));
    const xs = [98, 117, 136, 155];
    xs.forEach((x, i) => {
      const frame = (reduced ? 0 : Math.floor(t * 4 + i * 0.5) % 2) as 0 | 1;
      drawHero(ctx, i, frame, true, x, Math.round(surf(x)) + 1, 2);
    });
    // early-morning birds
    if (!reduced) {
      for (let j = 0; j < 3; j++) {
        const bx = Math.round(((t * 9 + j * 18) % 220) - 20);
        const by = 28 + j * 6 + Math.round(Math.sin(t * 2 + j) * 2);
        const up = Math.floor(t * 5 + j) % 2;
        ctx.fillStyle = '#2a1e46';
        ctx.fillRect(bx, by, 1, 1);
        ctx.fillRect(bx - 1, by - up, 1, 1);
        ctx.fillRect(bx + 1, by - up, 1, 1);
      }
    }
  };

  return [
    { text: 'The world of Orrin is small. Walk far enough and you come home from the other side.', scene: planetScene, duration: 7500 },
    { text: 'For an age, the Starforge at its heart lit every road and warmed every blade.', scene: coreScene, duration: 7500 },
    { text: 'Then the forge-light dimmed. Mist rolled over the far regions, and strange beasts walked out of it.', scene: mistScene, duration: 7500 },
    { text: 'In Sunpetal Downs, four friends packed for the road. A boy knocked twice on the other side of a wall.', scene: heroesScene, duration: 7500 },
    { text: '“Still there?” It was a game he played with his big sister when the dark got too big.', scene: forgeScene, duration: 7500 },
    { text: 'Mira knocked back once. “Here.” The four set out at dawn. They’ll keep walking while you rest.', scene: sunriseScene, duration: 7500 },
  ];
}

export function playPrologue(root: HTMLElement, opts: { onDone: (skipped: boolean) => void; overTown?: boolean; /** [analytics] card i of n shown */ onCard?: (i: number, n: number) => void }): () => void {
  const reduced = prefersReducedMotion();
  const cards = buildScenes({ reduced });

  const layer = document.createElement('section');
  // overTown (a new game): the hometown is the backdrop behind the story (hometown/scene.ts).
  layer.className = 'intro-layer intro-prologue' + (opts.overTown ? ' intro-over-town' : '');
  layer.setAttribute('role', 'dialog');
  layer.setAttribute('aria-label', 'Prologue');

  const top = document.createElement('div');
  top.className = 'intro-topbar';
  const chapter = document.createElement('div');
  chapter.className = 'intro-chapter';
  const chapterLabel = document.createElement('span');
  chapterLabel.textContent = 'Prologue';
  const dots = document.createElement('ol');
  dots.className = 'intro-dots';
  dots.setAttribute('aria-hidden', 'true');
  const dotEls = cards.map(() => {
    const li = document.createElement('li');
    dots.append(li);
    return li;
  });
  chapter.append(chapterLabel, dots);
  const skip = document.createElement('button');
  skip.type = 'button';
  skip.className = 'intro-skip';
  skip.textContent = 'Skip ›';
  skip.setAttribute('aria-label', 'Skip prologue');
  top.append(chapter, skip);

  const stage = document.createElement('div');
  stage.className = 'intro-stage';
  const frameEl = document.createElement('div');
  frameEl.className = 'intro-frame';
  const [canvas, ctx] = makeCanvas(VW, VH);
  canvas.className = 'intro-vignette';
  canvas.setAttribute('aria-hidden', 'true');
  frameEl.append(canvas);

  const win = document.createElement('button');
  win.type = 'button';
  win.className = 'intro-window';
  win.setAttribute('aria-label', 'Next');
  const textEl = document.createElement('span');
  textEl.setAttribute('aria-hidden', 'true');
  const typed = document.createElement('span');
  const rest = document.createElement('span');
  rest.className = 'intro-rest';
  textEl.append(typed, rest);
  const caret = document.createElement('span');
  caret.className = 'intro-caret';
  caret.setAttribute('aria-hidden', 'true');
  caret.textContent = '▼';
  win.append(textEl, caret);

  const live = document.createElement('p');
  live.className = 'intro-sr';
  live.setAttribute('aria-live', 'polite');

  stage.append(frameEl, win);
  layer.append(top, stage, live);
  root.append(layer);

  const CPS = 40;
  let index = -1;
  let cardStart = 0;
  let typedCount = 0;
  let typedDoneAt = 0;
  let disposed = false;
  let finished = false;
  let raf = 0;
  const openedAt = performance.now();

  const setTyped = (n: number) => {
    const text = cards[index].text;
    typedCount = n;
    typed.textContent = text.slice(0, n);
    rest.textContent = text.slice(n);
    const done = n >= text.length;
    win.classList.toggle('is-done', done);
    if (done && !typedDoneAt) typedDoneAt = performance.now();
  };

  const show = (i: number) => {
    index = i;
    try { opts.onCard?.(i, cards.length); } catch { /* analytics only */ }
    cardStart = performance.now();
    typedDoneAt = 0;
    dotEls.forEach((d, j) => {
      d.className = j < i ? 'is-done' : j === i ? 'is-on' : '';
    });
    live.textContent = cards[i].text;
    win.setAttribute('aria-label', i === cards.length - 1 ? 'Start the journey' : 'Next');
    setTyped(reduced ? cards[i].text.length : 0);
    frameEl.classList.remove('intro-card-in');
    void frameEl.offsetWidth;
    frameEl.classList.add('intro-card-in');
  };

  const finish = (skipped: boolean) => {
    if (finished || disposed) return;
    finished = true;
    try {
      opts.onDone(skipped);
    } finally {
      layer.classList.add('intro-out');
      fadeTimer = window.setTimeout(dispose, 420);
    }
  };
  let fadeTimer = 0;

  const advance = () => {
    if (finished || disposed) return;
    if (performance.now() - openedAt < 300) return;
    const text = cards[index].text;
    if (typedCount < text.length) {
      setTyped(text.length);
      return;
    }
    if (index >= cards.length - 1) finish(false);
    else show(index + 1);
  };

  const loop = (now: number) => {
    if (disposed) return;
    const card = cards[index];
    const elapsed = now - cardStart;
    if (!finished) {
      const want = Math.min(card.text.length, Math.floor((elapsed / 1000) * CPS));
      if (want > typedCount) setTyped(want);
      if (typedDoneAt && elapsed >= card.duration && now - typedDoneAt >= 2200) {
        if (index >= cards.length - 1) finish(false);
        else show(index + 1);
      }
    }
    card.scene(ctx, Math.max(0, (now - cardStart) / 1000));
    raf = requestAnimationFrame(loop);
  };

  skip.addEventListener('click', (e) => {
    e.stopPropagation();
    finish(true);
  });
  win.addEventListener('click', (e) => {
    e.stopPropagation();
    advance();
  });
  layer.addEventListener('click', (e) => {
    if (e.target instanceof Element && e.target.closest('.intro-skip')) return;
    advance();
  });
  const onKey = (e: KeyboardEvent) => {
    if (finished) return;
    if (e.key === 'Escape' || e.key === 'Esc') {
      e.preventDefault();
      finish(true);
      return;
    }
    const onButton = e.target instanceof HTMLButtonElement && layer.contains(e.target);
    if (!onButton && (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowRight')) {
      e.preventDefault();
      advance();
    } else if (e.key === 'ArrowRight') {
      advance();
    }
  };
  window.addEventListener('keydown', onKey);

  show(0);
  raf = requestAnimationFrame(loop);
  requestAnimationFrame(() => {
    if (!disposed) win.focus({ preventScroll: true });
  });

  function dispose() {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(raf);
    clearTimeout(fadeTimer);
    window.removeEventListener('keydown', onKey);
    layer.remove();
  }
  return dispose;
}
