// Hi-res hand-held gear: the sprite forge's own design (its geometry, materials, tier parts and
// re-dye) re-rasterized on a finer grid, so a weapon or shield in a hero's hand draws one pixel per
// backing pixel instead of a resampled 24 px icon. The forge's 24 px icons are untouched.
//
// Each forge builder records its design parameters (sprite-forge.js `hd`): weapons live in the
// forge's diagonal space (s along the blade from bottom-left to top-right in half-pixel steps, v
// across it, negative on the lit upper-left side), shields in icon pixels. Here every hi-res pixel
// maps back to a continuous icon position, the same part tests decide material and part, and a
// continuous light value (across the blade, radial on gems and orbs, left-to-right on a shield
// face) is dithered into the 4-shade ramp, then bevelled, outlined, runed and glowed like the icon.
import { paintGearInlay } from './gear-inlay';
import { forgePalette, generate, type ForgeHD, type GearType } from './sprite-forge.js';

export interface GearKey { seed: string; type: GearType; level: number; tier: number; inlay?: string }

const N = 24, C = 23, CX = 11;
const OUTLINE: [number, number, number] = [0x14, 0x0e, 0x1e];
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

interface Hit { m: string; l: number; p: number }
type Sampler = (x: number, y: number) => Hit | null;

const hexRgb = (h: string): [number, number, number] => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const clamp = (v: number, a: number, b: number) => v < a ? a : v > b ? b : v;
const frac = (v: number) => v - Math.floor(v);
const d2p = (s: number, v: number): [number, number] => [Math.round((2 * s + v + C) / 2), Math.round((v + C - 2 * s) / 2)];

/** A cut gem: radial light from the upper left, a hard glint. Forge sizes: 1 dot, 2 (2x2), 3 (3x3). */
function gemAt(x: number, y: number, gx: number, gy: number, size: number, m: string, p: number): Hit | null {
  const cx = size === 2 ? gx + 0.5 : gx, cy = size === 2 ? gy + 0.5 : gy, r = size <= 1 ? 0.6 : size === 2 ? 1.05 : 1.55;
  const dx = x - cx, dy = y - cy;
  if (dx * dx + dy * dy > r * r) return null;
  const n = (dx + dy) / r;
  let l = 0.55 - n * 0.32;
  if (dx < -r * 0.15 && dy < -r * 0.15 && dx > -r * 0.75 && dy > -r * 0.75) l = 1.2;
  return { m, l, p };
}
const disc = (x: number, y: number, cx: number, cy: number, r: number) => (x - cx) * (x - cx) + (y - cy) * (y - cy) <= r * r;

// ---------------------------------------------------------------- weapons (diagonal space)

function sword(h: ForgeHD): Sampler {
  const H = h as ForgeHD & { s0: number; p1: number; g0: number; b0: number; b1: number; shape: string; baseW: number; fuller: boolean; serrate: boolean;
    gh: number; gs: string; guardT: number; pomLen: number; blade: string; pommel: [number, number]; guardGem: boolean; dagger: boolean };
  const t = h.tier, M = h.mats;
  const wAt = (rel: number) => H.shape === 'taper' ? (rel < 0.5 ? 2 : 1) : H.shape === 'leaf' ? (rel > 0.4 && rel < 0.85 ? 2 : 1) : H.shape === 'flame' ? 2 : H.baseW;
  const offAt = (rel: number) => H.shape === 'saber' ? -2.4 * rel * rel : H.shape === 'flame' ? Math.sin(rel * Math.PI * 4) * 0.9 * (rel < 0.85 ? 1 : 0) : 0;
  const [px, py] = H.pommel;
  const ggs = t >= 6 && !H.dagger ? 3 : 2;
  const [ggx, ggy0] = d2p(H.g0 + (H.guardT - 0.5) / 2, 0);
  const ggy = ggy0 - (t >= 6 && !H.dagger ? 0 : 1);
  const pr = t >= 4 ? 1.9 : 1.5;
  return (x, y) => {
    const s = (x - y) / 2, v = x + y - C;
    // gems (drawn last in the forge, so they win)
    if (t >= 4) { const g = gemAt(x, y, px, py - 1, 2, M.gem, 9); if (g) return g; }
    if (H.guardGem) { const g = gemAt(x, y, ggx, ggy, ggs, M.gem, 8); if (g) return g; }
    // guard
    const av = Math.abs(v);
    if (av <= H.gh + (H.gs === 'wing' ? 1 : 0) + 0.5) {
      let sh = 0;
      if (H.gs === 'up' && av >= H.gh - 1) sh = 0.5;
      if (H.gs === 'down' && av >= H.gh - 1) sh = -0.5;
      if (H.gs === 'wing') sh = Math.floor(av / 2) * 0.5;
      const on = s >= H.g0 + sh - 0.25 && s < H.g0 + H.guardT + sh - 0.25;
      const knob = H.gs === 'knob' && av >= H.gh - 1.5 && av <= H.gh + 0.5 && (Math.abs(s - (H.g0 - 0.5)) < 0.3 || Math.abs(s - (H.g0 + H.guardT)) < 0.3);
      if (on || knob) return { m: M.fit, l: 0.62 - v / (H.gh + 1) * 0.3 + (s - H.g0) * 0.1, p: 4 };
    }
    // pommel
    if (t < 2) { if (s >= H.s0 - 0.25 && s < H.p1 - 0.25 && av <= 1.5) return { m: M.fit, l: 0.6 - v * 0.15, p: 3 }; }
    else if (disc(x, y, px, py, pr + 0.1) || (t === 3 && disc(x, y, px - 2, py + 2, 0.6))) return { m: M.fit, l: 0.6 - ((x - px) + (y - py)) / pr * 0.3, p: 3 };
    // grip with a diagonal wrap
    if (s >= H.p1 - 0.25 && s < H.g0 - 0.25 && v >= -1.5 && v <= 0.5) {
      if (t === 0) return { m: 'wood', l: 0.55 - (v + 0.5) * 0.25, p: 2 };
      const band = frac(s + v * 0.25 + 0.1) < 0.5;
      return { m: M.wrap, l: (v < -0.5 ? 0.62 : 0.32) + (band ? 0.22 : -0.08), p: 2 };
    }
    // blade
    if (s >= H.b0 - 0.25 && s <= H.b1 + 0.1) {
      const rel = clamp((s - H.b0) / (H.b1 - H.b0), 0, 1), w = wAt(rel), vv = v - offAt(rel);
      const tipLen = w >= 2 ? 2 : 1.25;
      let allowed = w;
      if (s > H.b1 - tipLen) allowed = Math.min(w, (H.b1 - s) / tipLen * (w + 1) - 0.4);
      if (Math.abs(vv) > allowed + 0.5) return null;
      if (H.serrate && vv > w - 0.6 && rel < 0.8 && frac(s / 2 + 0.12) < 0.25) return null;
      const n = vv / (allowed + 0.5);
      let l = 0.6 - n * 0.4;
      if (n < -0.62) l = 0.96;                                    // bright lit edge
      else if (n > 0.7) l = 0.12;                                 // shadowed far edge
      if (H.fuller && w >= 2 && rel > 0.04 && rel < 0.7) {
        if (Math.abs(vv) < 0.45) l = 0.22;                       // the groove
        else if (vv > -1 && vv < -0.45) l = 0.85;
        if (t >= 7 && Math.abs(vv) < 0.45 && frac(s / 2) < 0.2) l = 1.1;
      }
      return { m: H.blade, l, p: 1 };
    }
    return null;
  };
}

function axe(h: ForgeHD): Sampler {
  const H = h as ForgeHD & { hb: number; ht: number; hc: number; L: number; H: number; p: number; curv: number; double: boolean; topSpike: boolean; head: string; haftMat: string };
  const t = h.tier, M = h.mats;
  const bit = (d: number, s: number, LL: number) => {
    if (d < 0.5 || d > LL + 0.5) return 0;
    const hs = 0.5 + (H.H - 0.5) * Math.pow(clamp(d / LL, 0, 1), H.p);
    const ds = s - H.hc, dmax = LL - H.curv * (ds / H.H) * (ds / H.H) + 0.3;
    if (Math.abs(ds) > hs + 0.25 || d > dmax + 0.5) return 0;
    return d > dmax - 0.6 ? 2 : 1;
  };
  const gemP = t >= 4 ? d2p(H.hc, -Math.round(H.L / 2) - 2) : null;
  return (x, y) => {
    const s = (x - y) / 2, v = x + y - C;
    if (gemP) { const g = gemAt(x, y, gemP[0], gemP[1], t >= 6 ? 3 : 2, M.gem, 9); if (g) return g; }
    if (H.topSpike && s > H.ht - 0.25 && s <= H.ht + 1.75 && (Math.abs(v) <= 0.5 || (v >= -1.5 && v < -0.5 && s <= H.ht + 1.25))) return { m: H.head, l: 0.7 - v * 0.2, p: 6 };
    // collar and back
    if (s >= H.hc - 0.75 && s <= H.hc + 0.75 && v >= -2.5 && v <= 1.5) return { m: t === 0 ? 'leather' : M.fit, l: 0.6 - v * 0.12, p: 5 };
    if (!H.double && t < 3 && v >= 0.5 && v <= 2.5 && Math.abs(s - H.hc) <= 0.75) return { m: M.fit, l: 0.4, p: 5 };
    if (!H.double && t >= 3 && v >= 0.5 && v <= 3.5 && Math.abs(s - H.hc) <= 0.95 - (v - 1) * 0.3) return { m: H.head, l: 0.35 - (v - 1) * 0.06, p: 7 };
    // the head (main bit up-left, the second bit of a double axe down-right)
    const a = v <= -1.5 ? bit(-v - 1, s, H.L) : 0, b = H.double && v >= 0.5 ? bit(v, s, H.L - 1) : 0;
    if (a) return { m: H.head, l: a === 2 ? 1.0 : 0.62 + (s - H.hc) * 0.08 - (-v - 1) / H.L * 0.12, p: 4 };
    if (b) return { m: H.head, l: b === 2 ? 0.5 : 0.28 + (s - H.hc) * 0.06, p: 4 };
    // haft: grip wrap, end cap
    if (v >= -1.5 && v <= 0.5) {
      if (t >= 2 && s >= H.hb - 0.25 && s < H.hb + 0.25) return { m: M.fit, l: 0.6, p: 3 };
      if (t >= 1 && s >= H.hb + 0.25 && s < H.hb + 2.75) { const band = frac(s + v * 0.25) < 0.5; return { m: M.wrap, l: (v < -0.5 ? 0.62 : 0.32) + (band ? 0.2 : -0.08), p: 2 }; }
      if (s >= H.hb - 0.25 && s <= H.ht + 0.25) return { m: H.haftMat, l: 0.58 - (v + 0.5) * 0.3 + (H.haftMat === 'wood' && frac(s * 0.7) < 0.15 ? -0.2 : 0), p: 1 };
    }
    if (t >= 2 && s >= H.hb - 0.25 && s < H.hb + 0.25 && Math.abs(v) <= 1.5) return { m: M.fit, l: 0.6, p: 3 };
    return null;
  };
}

function spear(h: ForgeHD): Sampler {
  const H = h as ForgeHD & { tip: number; hl: number; sh: number; wmax: number; style: string; head: string };
  const t = h.tier, M = h.mats;
  const gemP = t >= 4 ? d2p(H.sh - 0.75, 0) : null;
  const [qx, qy] = d2p(H.sh - 1, 0);
  const tassel: [number, number][] = [[1, 1], [1, 2], [2, 2], [1, 3], [2, 3], [2, 4]];
  const wl = 2 + (t >= 5 ? 1 : 0);
  return (x, y) => {
    const s = (x - y) / 2, v = x + y - C;
    if (gemP) { const g = gemAt(x, y, gemP[0], gemP[1], 2, M.gem, 9); if (g) return g; }
    if (t >= 4 && s >= -10.25 && s < -9.25 && Math.abs(v) <= 0.5) return { m: M.fit, l: 0.6, p: 6 };
    if (t >= 2) for (const [dx, dy] of tassel) if (disc(x, y, qx + dx, qy + dy, 0.62)) return { m: M.cloth, l: 0.75 - dy * 0.12 - (x - qx - dx) * 0.2, p: 5 };
    if (t >= 3 && s >= H.sh - 1.75 && s < H.sh - 1.25 + (Math.abs(v) >= wl ? 0.5 : 0) && Math.abs(v) <= wl + 0.5) return { m: M.fit, l: 0.62 - v * 0.1, p: 4 };
    if (s >= H.sh - 1.25 && s < H.sh - 0.25 && Math.abs(v) <= 1.5) return { m: M.fit, l: 0.6 - v * 0.15, p: 3 };
    if (s >= H.sh - 0.25 && s <= H.tip + 0.25) {
      const rel = clamp((s - H.sh) / H.hl, 0, 1);
      let hw = H.style === 'blade' ? (rel < 0.7 ? H.wmax : H.wmax * (1 - rel) / 0.3) : H.wmax * 1.4 * (rel < 0.35 ? rel / 0.35 : (1 - rel) / 0.65);
      if (H.style === 'barb' && rel < 0.25) hw = H.wmax + 1 - rel * 4;
      if (Math.abs(v) <= hw + 0.45) {
        const n = v / (hw + 0.5);
        return { m: H.head, l: Math.abs(v) < 0.35 ? 0.82 : n < -0.55 ? 0.95 : 0.6 - n * 0.42, p: 2 };
      }
    }
    if (s >= -9.75 && s < H.sh - 0.25 && v >= -1.5 && v <= 0.5) {
      const m = t >= 5 ? 'obsidian' : 'wood';
      return { m, l: 0.58 - (v + 0.5) * 0.3 + (m === 'wood' && frac(s * 0.6) < 0.12 ? -0.18 : 0), p: 1 };
    }
    return null;
  };
}

function staff(h: ForgeHD): Sampler {
  const H = h as ForgeHD & { st: number; sb: number; shaft: string; kind: string; orbMat: string; f: number };
  const t = h.tier, M = h.mats, f = H.f, st = H.st;
  const r = 1.6 + f * 1.4;
  const orbC = d2p(st + r + 0.75, 0);
  const knobC = d2p(st + 1, 0);
  const rodG = d2p(st + 1.5, 0);
  const ringC = d2p(st + 2.8, 0);
  const len = 2.5 + f * 2.5, cw = t >= 5 ? 3 : 2, mid = st + 0.5 + len / 2;
  const tw1 = d2p(-3, 1), tw2 = d2p(1.5, -2);
  return (x, y) => {
    const s = (x - y) / 2, v = x + y - C;
    if (H.kind === 'knob') {
      const [hx, hy] = knobC;
      for (const [lx, ly] of [[hx + 2, hy - 1], [hx + 3, hy - 2], [hx + 2, hy - 2]]) if (disc(x, y, lx, ly, 0.62)) return { m: 'leaf', l: 0.5 + (hy - y) * 0.15, p: 6 };
      if (disc(x, y, hx, hy, 1.7)) return { m: 'wood', l: 0.6 - ((x - hx) + (y - hy)) * 0.18, p: 5 };
    } else if (H.kind === 'rod') {
      const g = gemAt(x, y, rodG[0] - 1, rodG[1], 2, H.orbMat, 7); if (g) return g;
      if (s >= st - 0.75 && s <= st + 0.75 && Math.abs(v) <= 1.5) return { m: M.fit, l: 0.6 - v * 0.15, p: 5 };
    } else if (H.kind === 'orb') {
      const [hx, hy] = orbC, dx = x - hx, dy = y - hy, d = Math.hypot(dx, dy);
      if (d <= r + 0.1) {
        let l = 0.62 - (dx + dy) / r * 0.3 - d / r * 0.12;
        if (Math.hypot(dx + r * 0.42, dy + r * 0.42) < r * 0.28) l = 1.2;
        return { m: H.orbMat, l, p: 7 };
      }
      if (d > r + 0.4 && d <= r + 1.4 && (dy - dx) >= -r * (t >= 5 ? 1.2 : 0.4)) return { m: M.fit, l: 0.6 - (dx + dy) / (r + 1) * 0.3, p: 6 };
    } else if (H.kind === 'crystal') {
      if (s > st + 0.5 && s <= st + 0.5 + len && Math.abs(v) <= cw * (1 - Math.abs(s - mid) / (len / 2 + 0.3)) + 0.45) {
        const l = v < 0 ? (s > mid ? 1.0 : 0.78) : s > mid ? 0.45 : 0.25;
        return { m: H.orbMat, l, p: 7 };
      }
      if (s >= st - 0.75 && s <= st + 0.75 && Math.abs(v) <= 2.5) return { m: M.fit, l: 0.6 - v * 0.12, p: 6 };
    } else {
      const [hx, hy] = ringC;
      const g = gemAt(x, y, hx, hy, 3, H.orbMat, 8); if (g) return g;
      const d = Math.hypot(x - hx, y - hy);
      if (d >= 2.1 && d <= 3.5) return { m: M.fit, l: 0.62 - ((x - hx) + (y - hy)) / 3.4 * 0.32, p: 6 };
      if (t >= 5) for (const [sx, sy] of [[-4, -4], [4, 4]]) if (disc(x, y, hx + Math.sign(sx) * 4, hy + Math.sign(sy) * 4, 0.6)) return { m: M.fit, l: 0.8, p: 6 };
    }
    if (t >= 2 && (Math.abs(s + 3) < 0.6 || (s >= H.sb - 0.25 && s <= H.sb + 0.5)) && Math.abs(v) <= 1.5) return { m: M.fit, l: 0.62 - v * 0.12, p: 3 };
    if (s >= H.sb - 0.25 && s <= st + 0.25 && v >= -1.5 && v <= 0.5) {
      const m = h.dye(H.shaft);
      return { m, l: 0.58 - (v + 0.5) * 0.3 + (H.shaft === 'wood' && frac(s * 0.55) < 0.12 ? -0.18 : 0), p: 1 };
    }
    if (t === 0 && (disc(x, y, tw1[0], tw1[1], 0.6) || disc(x, y, tw2[0], tw2[1], 0.6))) return { m: 'wood', l: 0.5, p: 1 };
    return null;
  };
}

// ---------------------------------------------------------------- shields (icon space)

function shield(h: ForgeHD): Sampler {
  const H = h as ForgeHD & { shape: string; hw: number; top: number; bot: number; rimW: number; field: string; rim: string; cy: number; emblem: string; prof: (y: number) => number };
  const t = h.tier, M = h.mats, hw = H.hw, top = H.top, bot = H.bot, cy = H.cy;
  const inside = (x: number, y: number) => y >= top - 0.45 && y <= bot + 0.45 && Math.abs(x - CX) <= H.prof(clamp(Math.round(y * 2) / 2, top, bot)) + 0.4;
  const rimAt = (x: number, y: number) => {
    const d = H.rimW;
    return !inside(x - d, y) || !inside(x + d, y) || !inside(x, y - d) || !inside(x, y + d);
  };
  const em = M.fit === 'gold' || t >= 5 ? 'gold' : 'silver';
  return (x, y) => {
    if (!inside(x, y)) return null;
    // boss
    if (t >= 4) {
      const g = gemAt(x, y, CX, cy, 3, M.gem, 9); if (g) return g;
      if (disc(x, y, CX, cy, 2.4)) return { m: M.fit, l: 0.65 - ((x - CX) + (y - cy)) / 2.4 * 0.3, p: 8 };
    } else if (t <= 2 || H.emblem === 'pale') {
      if (disc(x, y, CX, cy, 1.6)) return { m: H.rim, l: 0.66 - ((x - CX) + (y - cy)) / 1.6 * 0.32, p: 8 };
    }
    if (rimAt(x, y)) {
      // studs along the rim from tier 5
      const stud = t >= 5 && Math.abs(x - CX) > 1 && frac((x + y) / 3 + 0.15) < 0.3;
      return { m: H.rim, l: stud ? 1.05 : 0.6 - (x - CX) / hw * 0.25 - (y - (top + bot) / 2) / (bot - top) * 0.2, p: 2 };
    }
    const ax = Math.abs(x - CX), dy = y - cy;
    if (H.emblem !== 'none' && y >= top + H.rimW + 0.5 && y <= bot - H.rimW - 0.5) {
      let on = false;
      const e = H.emblem;
      if (e === 'cross') on = ax < 0.55 || (Math.abs(dy + 2) < 0.55 && ax <= hw - 2);
      if (e === 'pale') on = ax <= 1.5;
      if (e === 'chevron') on = dy + ax >= 0.5 && dy + ax <= 2.5 && ax <= hw - 1.5;
      if (e === 'roundel') on = ax * ax + dy * dy <= 8.5;
      if (e === 'bend') on = Math.abs((x - CX) - dy) <= 1.5;
      if (e === 'saltire') on = Math.abs(ax - Math.abs(dy)) < 0.55 && ax <= 4.5;
      if (on) return { m: em, l: x < CX ? 0.82 : 0.55, p: 3 };
    }
    const lx = (x - CX) / hw;
    let l = 0.72 - lx * 0.42 - (y > bot - 3 ? 0.12 : 0);
    if (H.field === 'wood') {
      l = 0.55 - lx * 0.2 + (frac((ax + 0.5) / 3) > 0.8 ? -0.45 : 0) + Math.sin(y * 1.7 + ax) * 0.05;
    }
    if (t >= 6 && (h.mats.el === 'el_holy' || h.mats.el === 'el_storm' || h.mats.el === 'el_ice')) l -= 0.2;
    return { m: H.field, l, p: 1 };
  };
}

const SAMPLERS: Partial<Record<GearType, (h: ForgeHD) => Sampler>> = { sword, dagger: sword, axe, spear, staff, shield };

function rng(seed: number) {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function strHash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/**
 * Re-raster forge item `key` as a size x size canvas (the 24 px icon's frame, scaled), or null
 * for pieces the hand never holds (helmets, armour, rings, cloaks).
 */
export function buildGearHD(key: GearKey, size: number): HTMLCanvasElement | null {
  const make = SAMPLERS[key.type];
  if (!make) return null;
  const it = generate(key.seed, key.type, key.level, key.tier);
  const h = it.hd;
  if (!h) return null;
  const sample = make(h);
  const q = size / N, [sx, sy] = h.shift;
  const n = size * size;
  const mat: string[] = new Array(n);
  const tone = new Int8Array(n).fill(-1);
  const part = new Int8Array(n);
  const lum = new Float32Array(n);
  for (let Y = 0; Y < size; Y++) for (let X = 0; X < size; X++) {
    const x = (X + 0.5) / q - 0.5 - sx, y = (Y + 0.5) / q - 0.5 - sy;
    const hit = sample(x, y);
    if (!hit) continue;
    const i = Y * size + X;
    mat[i] = h.dye(hit.m) ?? hit.m; part[i] = hit.p; lum[i] = hit.l; tone[i] = 0;
  }
  // light -> 4 tones (dithered), then a one-pixel bevel where parts meet: lit on the upper-left
  // edges, shaded on the lower-right, as the forge's auto-shade does at icon size.
  const out = new Int8Array(n).fill(-1);
  const same = (i: number, X: number, Y: number) => X >= 0 && Y >= 0 && X < size && Y < size && tone[Y * size + X] >= 0 && part[Y * size + X] === part[i];
  for (let Y = 0; Y < size; Y++) for (let X = 0; X < size; X++) {
    const i = Y * size + X;
    if (tone[i] < 0) continue;
    const l = lum[i] + (BAYER[(Y & 3) * 4 + (X & 3)] / 16 - 0.47) * 0.16;
    let tn = l > 0.86 ? 3 : l > 0.5 ? 2 : l > 0.2 ? 1 : 0;
    if (lum[i] < 1.05) {
      if (!same(i, X - 1, Y) || !same(i, X, Y - 1)) tn = Math.min(3, tn + 1);
      else if (!same(i, X + 1, Y) || !same(i, X, Y + 1)) tn = Math.max(0, tn - 1);
    }
    out[i] = tn;
  }
  const px = new Uint8ClampedArray(n * 4);
  const kind = new Uint8Array(n);
  const put = (i: number, c: readonly number[], a = 255) => { px[i * 4] = c[0]; px[i * 4 + 1] = c[1]; px[i * 4 + 2] = c[2]; px[i * 4 + 3] = a; };
  const ramps = new Map<string, [number, number, number][]>();
  const rampOf = (m: string) => {
    let r = ramps.get(m);
    if (!r) { r = (forgePalette(m) ?? forgePalette('iron')!).map(hexRgb); ramps.set(m, r); }
    return r;
  };
  for (let i = 0; i < n; i++) if (out[i] >= 0) { put(i, lum[i] >= 1.15 ? [255, 255, 255] : rampOf(mat[i])[out[i]]); kind[i] = 1; }
  // tier 5+: a couple of metal glints
  if (h.tier >= 5) {
    let c = 0;
    for (let i = 0; i < n && c < 2; i++) if (kind[i] === 1 && out[i] === 3 && (i * 7 + key.level) % 37 === 0) { put(i, [255, 255, 255]); c++; }
  }
  // outline
  for (let Y = 0; Y < size; Y++) for (let X = 0; X < size; X++) {
    const i = Y * size + X;
    if (kind[i]) continue;
    if ((X > 0 && kind[i - 1] === 1) || (X < size - 1 && kind[i + 1] === 1) || (Y > 0 && kind[i - size] === 1) || (Y < size - 1 && kind[i + size] === 1)) { put(i, OUTLINE); kind[i] = 2; }
  }
  // engraved runes: bright marks that multiply with level (the icon's count), a hi-res pixel pair each
  const runes = key.level >= 10 ? Math.min(8, Math.floor(Math.log2(key.level / 5))) : 0;
  if (runes) {
    const R = rng(strHash(`${key.seed}|${key.type}|rune|${key.level}`));
    const rc = hexRgb((forgePalette(h.dye(h.mats.gem)) ?? ['#fff', '#fff', '#fff', '#ffffff'])[3]);
    for (let k = 0, tries = 0; k < runes && tries < 400; tries++) {
      const i = Math.floor(R() * n);
      if (kind[i] !== 1 || out[i] < 1 || i % size >= size - 1 || kind[i + 1] !== 1) continue;
      put(i, rc); put(i + 1, rc); k++;
    }
  }
  // elemental glow and sparkles
  if (h.glow) {
    const g = hexRgb(h.glow);
    const ring = (from: number, alpha: number, dither: boolean) => {
      const add: number[] = [];
      for (let Y = 0; Y < size; Y++) for (let X = 0; X < size; X++) {
        const i = Y * size + X;
        if (kind[i] || (dither && (X + Y) % 2)) continue;
        let near = false;
        for (let b = -1; b <= 1 && !near; b++) for (let a = -1; a <= 1; a++) {
          const xx = X + a, yy = Y + b;
          if (xx >= 0 && yy >= 0 && xx < size && yy < size && kind[yy * size + xx] === from) { near = true; break; }
        }
        if (near) add.push(i);
      }
      for (const i of add) { put(i, g, alpha); kind[i] = 3; }
    };
    ring(2, 150, false);
    ring(3, 80, true);
    const S = rng(strHash(`${key.seed}|${key.type}|spark|${key.level}`));
    const count = (h.tier >= 7 ? 3 : 2) + (key.level >= 1000 ? Math.min(3, Math.floor(Math.log10(key.level / 1000)) + 1) : 0);
    for (let k = 0, tries = 0; k < count && tries < 300; tries++) {
      const X = 1 + Math.floor(S() * (size - 2)), Y = 1 + Math.floor(S() * (size - 2));
      let free = true;
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const kd = kind[(Y + b) * size + X + a]; if (kd === 1 || kd === 2) free = false; }
      if (!free) continue;
      const i = Y * size + X;
      put(i, [255, 255, 255]);
      for (const j of [i - 1, i + 1, i - size, i + size]) put(j, g, 255);
      k++;
    }
  }
  if (key.inlay) paintGearInlay(px, kind, size, key.type !== 'shield', key.inlay);
  const c = document.createElement('canvas');
  c.width = c.height = size;
  c.getContext('2d')!.putImageData(new ImageData(px, size, size), 0, 0);
  return c;
}
