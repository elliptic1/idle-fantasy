// 3D sea landmarks (Todd 2026-12-21: "make all of the landmarks in the ocean look interesting, different and
// unique, and 3D, instead of looking like these doors"). Every sea marvel, shipwreck and named isle, and the
// lair of a sea guardian, has a sculpture of its own, built from the solids of the towns and landmarks
// (structures.ts), picked by its name: a Drowned Bell is a bell in a sunken belfry, the Wreck of the Brass
// Dolphin a paddle steamer. The hash sets the turn, the proportions and the extras, so no two bells match.
//
// They are only drawn: nothing here is stamped into the tiles, so harbours, routes and saves are untouched.
// Local frame: tiles, origin at the place's spot, z up from the water. Wet ones stand on the water at one
// level; an isle's stands on its beach, clear of the spot itself (where the party walks to).
import { LmB, type LmKit } from './landmark3d';
import type { LandmarkSpec } from './landmarks';
import {
  C_BANNER, C_CRYSTAL, C_DOOR, C_FIG, C_GLOW, C_GOLD, C_LEAF, C_LIGHT, C_MOSS, C_PLASTER, C_PLASTER2, C_ROCK, C_ROOF, C_ROOF2, C_ROOF3, C_SLIT,
  C_STONE, C_STONE_TOP, C_TOWER_ROOF, C_WOOD, CONE, DOME, FLAT, GABLE, PYRAMID, RUIN, W_ASHLAR, W_BARK, W_BASALT, W_CORAL, W_CRYSTAL, W_GLOW,
  W_GLYPH, W_HOUSE, W_LEAF, W_LIGHT, W_PLANK, W_ROCK, W_SMOOTH, type Elem,
} from './structures';

type P3 = [number, number, number];
const TAU = Math.PI * 2, { sin, cos, max, min, hypot, atan2 } = Math;

/** The builder: LmB with a movable middle and one common ground. */
export class Sculptor extends LmB {
  ox = 0; oy = 0;
  constructor(k: LmKit, s: LandmarkSpec, readonly land: boolean) { super(k, s); }
  px(x: number, y: number) { return super.px(x + this.ox, y + this.oy); }
  py(x: number, y: number) { return super.py(x + this.ox, y + this.oy); }
  put(e: Elem, z0 = 0) {
    if (z0 > 0.02) this.lift(e, z0);
    if (this.land) this.k.join(e); else this.k.core(e);
    return e;
  }
  /** An upright cylinder from z0 to z1 (its top of rise rh on that). */
  c(x: number, y: number, r: number, z0: number, z1: number, wall: number, pat: number, roof = FLAT, rh = 0, roofc = wall) {
    return this.put(this.cyl(x, y, r, z1, roof, rh, wall, roofc, pat), z0);
  }
  /** A box from z0 to z1, its length along angle a. */
  b(x: number, y: number, a: number, hl: number, hw: number, z0: number, z1: number, wall: number, pat: number, roof = FLAT, rh = 0, roofc = wall, side = 0) {
    return this.put(this.box(x, y, a, hl, hw, z1, roof, rh, wall, roofc, pat, side), z0);
  }
  /** A round, bent limb along f (t 0..1) of radius r(t): a string of beads close enough to read as one. */
  tube(f: (t: number) => P3, r: (t: number) => number, wall: number, pat: number, gap = 1.05) {
    const P: P3[] = [];
    let len = 0;
    for (let i = 0; i <= 32; i++) { const p = f(i / 32); if (i) { const q = P[i - 1]; len += hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); } P.push(p); }
    for (let t = 0, n = 0; t <= 1.0001 && n < 60; t += r(t) * gap / max(len, 0.1), n++) {
      const [x, y, z] = f(t), q = r(t);
      if (z + q > 0.05) this.c(x, y, q, z - q, max(0.05, z + q * 0.25), wall, pat, DOME, q * 0.75);
    }
  }
  /** Rocks standing in the water between r0 and r1. */
  rocks(n: number, r0: number, r1: number, h: number, wall = C_ROCK, pat = W_ROCK) {
    const a0 = this.r() * TAU;
    for (let i = 0; i < n; i++) {
      const a = a0 + (i + this.ab(-0.3, 0.3)) / n * TAU, d = this.ab(r0, r1), q = this.ab(0.4, 1.0);
      this.c(cos(a) * d, sin(a) * d, q, 0, h * this.ab(0.2, 0.7), wall, pat, DOME, h * this.ab(0.2, 0.5));
    }
  }
  /** Flecks of foam where the swell breaks round it. */
  foam(n: number, rx: number, ry = rx) {
    for (let i = 0; i < n; i++) {
      const a = (i + this.ab(-0.3, 0.3)) / n * TAU, k = this.ab(0.94, 1.12);
      this.open(this.b(cos(a) * rx * k, sin(a) * ry * k, atan2(cos(a) * ry, -sin(a) * rx), this.ab(0.25, 0.6), this.ab(0.07, 0.14), 0, 0.05, C_LIGHT, W_SMOOTH));
    }
  }
  /** A head of coral: a knob, a fan or a clump of fingers. */
  coral(x: number, y: number, z: number, k: number, wall: number) {
    const kind = this.int(0, 2);
    if (kind === 0) this.c(x, y, 0.55 * k, z, z + 0.35 * k, wall, W_CORAL, DOME, 0.5 * k);
    else if (kind === 1) { const a = this.r() * TAU; this.b(x, y, a, 0.75 * k, 0.1, z, z + 0.9 * k, wall, W_CORAL); this.b(x, y, a, 0.45 * k, 0.1, z + 0.9 * k, z + 1.35 * k, wall, W_CORAL); }
    else for (let i = 0; i < 4; i++) this.c(x + this.ab(-0.4, 0.4) * k, y + this.ab(-0.4, 0.4) * k, 0.15 * k, z, z + this.ab(0.6, 1.6) * k, wall, W_CORAL, DOME, 0.15);
  }
  /** A palm: a bent trunk, drooping fronds, nuts. */
  palm(x: number, y: number, H: number, lean: number, a = this.r() * TAU) {
    const dx = cos(a) * lean, dy = sin(a) * lean, tx = x + dx, ty = y + dy;
    this.tube(t => [x + dx * t * t, y + dy * t * t, H * t], t => 0.26 - 0.1 * t, C_WOOD, W_BARK, 1.5);
    const n = 7, f0 = this.r() * TAU;
    for (let i = 0; i < n; i++) {
      const q = f0 + i / n * TAU, d = this.ab(-0.15, 0.15);
      this.b(tx + cos(q) * 0.65, ty + sin(q) * 0.65, q, 0.7, 0.24, H + 0.1 + d, H + 0.35 + d, C_LEAF, W_LEAF);
      this.b(tx + cos(q) * 1.6, ty + sin(q) * 1.6, q, 0.5, 0.3, H - 0.25 + d, H + 0.05 + d, C_LEAF, W_LEAF);
      this.b(tx + cos(q) * 2.15, ty + sin(q) * 2.15, q, 0.25, 0.2, H - 0.85 + d, H - 0.3 + d, C_LEAF, W_LEAF);
    }
    this.c(tx, ty, 0.32, H, H + 0.35, C_LEAF, W_LEAF, DOME, 0.25);
    for (const s of [0, 2]) this.c(tx + cos(f0 + s) * 0.3, ty + sin(f0 + s) * 0.3, 0.17, H - 0.35, H - 0.1, C_DOOR, W_SMOOTH, DOME, 0.1);
  }
  gull(x: number, y: number, z: number, a = this.r() * TAU) {
    this.b(x, y, a, 0.34, 0.17, z, z + 0.3, C_LIGHT, W_SMOOTH, GABLE, 0.1);
    this.c(x + cos(a) * 0.3, y + sin(a) * 0.3, 0.14, z + 0.25, z + 0.5, C_LIGHT, W_SMOOTH, DOME, 0.12);
    this.b(x + cos(a) * 0.48, y + sin(a) * 0.48, a, 0.09, 0.05, z + 0.36, z + 0.44, C_GOLD, W_SMOOTH);
    this.b(x - cos(a) * 0.32, y - sin(a) * 0.32, a, 0.18, 0.1, z + 0.12, z + 0.28, C_ROCK, W_SMOOTH);
  }
  lantern(x: number, y: number, z: number, k = 1) {
    this.b(x, y, 0, 0.3 * k, 0.3 * k, z, z + 0.62 * k, C_GLOW, W_GLOW, PYRAMID, 0.35 * k, C_DOOR);
  }

  // ---- ships (length along x, bow at +x) ----
  /**
   * A hull from t0 to t1 (-1 stern .. 1 bow): a deck between two planked sides, its height going from zs at
   * the stern to zb at the bow (below 0: under water), staved in here and there.
   */
  hull(L: number, W: number, zs: number, zb: number, o: { t0?: number; t1?: number; y?: number; side?: number; trim?: number; holes?: number; pat?: number } = {}) {
    const { t0 = -1, t1 = 1, y = 0, side = C_DOOR, trim = C_WOOD, holes = 0.12, pat = W_PLANK } = o, n = Math.ceil((t1 - t0) * L / 0.72), st = (t1 - t0) * L / n / 2 + 0.03;
    for (let i = 0; i < n; i++) {
      const t = t0 + (i + 0.5) * (t1 - t0) / n, x = t * L, w = W * (t > 0 ? Math.sqrt(max(0.02, 1 - t ** 2.6)) : 1 - 0.2 * t * t);
      const z = zs + (zb - zs) * (t + 1) / 2 + 0.55 * t * t;
      if (z > 0.08) this.b(x, y, 0, st, max(0.1, w - 0.16), 0, z, C_WOOD, pat === W_PLANK ? W_PLANK : W_SMOOTH);
      if (z + 0.55 > 0.1) for (const sd of [-1, 1]) {
        if (this.r() < holes) continue;
        this.b(x, y + sd * w, 0, st, 0.17, 0, z + 0.55, side, pat);
        if (z > 0) this.b(x, y + sd * w, 0, st, 0.24, z + 0.55, z + 0.72, trim, W_SMOOTH);
      }
    }
  }
  /** A leaning mast from (x, y, z) up H, its top (lx, ly) off its foot. Returns points on it. */
  mast(x: number, y: number, z: number, H: number, lx = 0, ly = 0, wall = C_WOOD) {
    const n = 9, at = (t: number): P3 => [x + lx * t, y + ly * t, z + H * t];
    for (let i = 0; i < n; i++) { const [mx, my] = at((i + 0.5) / n); this.c(mx, my, 0.2 - 0.008 * i, i ? z + H * i / n : 0, z + H * (i + 1) / n + 0.04, wall, W_SMOOTH); }
    return at;
  }
  /** A square sail on a mast between heights t0 and t1 of it: a yard and torn strips of canvas. */
  sail(at: (t: number) => P3, t0: number, t1: number, half: number, wall: number, torn: number, stripe = wall) {
    const [x1, y1, z1] = at(t1), z0 = at(t0)[2], n = 7, w = half / n;
    this.b(x1, y1, Math.PI / 2, half + 0.25, 0.11, z1, z1 + 0.2, C_WOOD, W_SMOOTH);
    for (let i = 0; i < n; i++) {
      const u = (i + 0.5) / n * 2 - 1, low = z0 + (z1 - z0) * min(0.85, this.r() * torn);
      if (this.r() < torn * 0.2) continue;
      this.b(x1 + 0.28 * (1 - u * u) + 0.14, y1 + u * half, Math.PI / 2, w + 0.02, 0.07, low, z1, i & 1 ? stripe : wall, W_SMOOTH);
    }
  }
  flag(p: P3, wall: number) { for (let i = 0; i < 3; i++) this.b(p[0] - 0.3 - i * 0.4, p[1] + (i & 1 ? 0.07 : -0.05), 0, 0.21, 0.05, p[2] - 0.6 + i * 0.09, p[2] - i * 0.09, wall, W_SMOOTH); }
}

/** A sea landmark: its colours (by slot) and how it is built. */
interface Sea { tint?: (r: (n: number) => number) => Record<number, number[]>; build(b: Sculptor): void }

const MARVELS: Record<string, Sea> = {
  // A great bronze bell still hanging in the top of a drowned belfry.
  'Drowned Bell': {
    tint: r => ({ [C_GOLD]: [[196, 142, 62], [104, 164, 142]][r(2)], [C_ROOF]: [[52, 110, 124], [132, 72, 66], [82, 84, 132]][r(3)], [C_STONE]: [178, 176, 164], [C_STONE_TOP]: [196, 194, 180] }),
    build(b) {
      const p = b.ab(2.0, 2.3), H = b.ab(6.0, 7.0), broken = b.r() < 0.4, bad = b.int(0, 3);
      b.open(b.b(0, 0, 0, p + 0.9, p + 0.9, 0, 0.3, C_STONE, W_ASHLAR));
      [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([sx, sy], i) => {
        const stub = broken && i === bad;
        b.b(sx * p, sy * p, 0, 0.5, 0.5, 0, stub ? H * 0.5 : H, C_STONE, W_ASHLAR, stub ? RUIN : FLAT);
        b.b(sx * p, sy * p, 0, 0.68, 0.68, 0, 0.9, C_STONE, W_ASHLAR);
      });
      for (const s of [-1, 1]) { b.b(0, s * p, 0, p + 0.6, 0.42, H - 0.8, H, C_STONE, W_ASHLAR); b.b(s * p, 0, Math.PI / 2, p + 0.6, 0.42, H - 0.8, H, C_STONE, W_ASHLAR); }
      if (!broken) {
        b.b(0, 0, 0, p + 1.0, p + 1.0, H, H + 0.35, C_STONE, W_ASHLAR, PYRAMID, b.ab(3.0, 4.2), C_ROOF);
        b.c(0, 0, 0.14, H + 3, H + 5.0, C_GOLD, W_SMOOTH, DOME, 0.2);
      } else for (const s of [-1, 1]) b.b(s * p, -s * p, 0, 0.5, 0.5, H, H + b.ab(0.5, 1.4), C_STONE, W_ASHLAR);
      const z = 1.5, k = (H - 3.0) / 3.4;
      b.b(0, 0, 0, p, 0.22, H - 0.7, H - 0.3, C_DOOR, W_SMOOTH);
      b.c(0, 0, 0.24, z - 0.5, z + 0.6, C_DOOR, W_SMOOTH, DOME, 0.1);
      for (const [r, a, c] of [[1.62, 0, 0.35], [1.42, 0.35, 0.9], [1.26, 0.9, 1.6], [1.12, 1.6, 2.4]]) b.c(0, 0, r, z + a * k, z + c * k, C_GOLD, W_SMOOTH);
      b.c(0, 0, 1.0, z + 2.4 * k, z + 2.6 * k, C_GOLD, W_SMOOTH, DOME, 0.75);
      b.c(0, 0, 1.33, z + 0.95 * k, z + 1.2 * k, C_GLOW, W_GLOW);
      b.c(0, 0, 0.3, z + 2.6 * k, H - 0.6, C_DOOR, W_SMOOTH);
      b.rocks(6, p + 1.0, p + 2.2, 1.4); b.foam(14, p + 1.9);
    },
  },
  // A bridge of living coral over open water, branches and fans growing off it.
  'Coral Arch': {
    tint: r => [{ [C_ROOF]: [240, 112, 122], [C_ROOF2]: [250, 164, 84], [C_ROOF3]: [176, 104, 208] }, { [C_ROOF]: [246, 138, 84], [C_ROOF2]: [236, 92, 140], [C_ROOF3]: [84, 178, 190] }, { [C_ROOF]: [206, 96, 178], [C_ROOF2]: [104, 196, 186], [C_ROOF3]: [252, 190, 96] }][r(3)],
    build(b) {
      const w = b.ab(3.2, 4.0), H = b.ab(5.0, 6.4), sk = b.ab(-0.9, 0.9), cs = [C_ROOF, C_ROOF2, C_ROOF3];
      const f = (t: number): P3 => { const a = t * Math.PI; return [-cos(a) * w, sin(a * 2) * sk, sin(a) ** 0.8 * H]; };
      b.tube(f, t => 0.72 + 0.4 * Math.abs(t - 0.5) * 2 + 0.1 * sin(t * 23), C_ROOF, W_CORAL, 0.8);
      for (let i = 0; i < 11; i++) { const t = b.ab(0.1, 0.9), [x, y, z] = f(t); b.coral(x + b.ab(-0.3, 0.3), y + b.ab(-0.5, 0.5), z + 0.55, b.ab(0.7, 1.25), cs[i % 3]); }
      for (const s of [-1, 1]) for (let i = 0; i < 5; i++) b.coral(s * w + b.ab(-1.5, 1.5), b.ab(-1.7, 1.7), 0, b.ab(0.8, 1.7), cs[(i + 1) % 3]);
      for (let i = 0; i < 6; i++) { const [x, y, z] = f(b.ab(0.15, 0.85)); b.c(x, y - 0.7, 0.13, z - 0.2, z + 0.05, C_GLOW, W_GLOW, DOME, 0.1); }
      for (const s of [-1, 1]) { b.ox = s * w; b.foam(8, 1.7); } b.ox = 0;
    },
  },
  // The bones of something vast: a backbone on high ribs, and its horned skull.
  "Leviathan's Rib": {
    tint: r => ({ [C_LIGHT]: [[232, 224, 200], [214, 206, 190], [226, 214, 176]][r(3)], [C_SLIT]: [40, 30, 44] }),
    build(b) {
      const n = b.int(5, 6), H = b.ab(4.6, 5.8), W = b.ab(1.9, 2.4), miss = b.int(1, n * 2 - 1);
      let k = 0;
      for (let i = 0; i < n; i++) {
        const x = -4.2 + i * 1.25, pr = 0.55 + 0.45 * sin((i + 1) / (n + 0.5) * Math.PI);
        for (const s of [-1, 1]) {
          const cut = k++ === miss ? 0.55 : 1;
          b.tube(t => { const a = t * cut * 1.5; return [x + 0.35 * sin(a), s * W * pr * (0.75 * cos(a) + 0.38 * sin(a * 2)), H * pr * sin(a)]; }, t => 0.27 - 0.06 * t, C_LIGHT, W_SMOOTH, 1.5);
        }
        b.c(x + 0.35, 0, 0.42, H * pr - 0.3, H * pr + 0.2, C_LIGHT, W_SMOOTH, DOME, 0.25);
        b.b(x + 0.35, 0, 0, 0.14, 0.12, H * pr + 0.3, H * pr + 0.95, C_LIGHT, W_SMOOTH, PYRAMID, 0.3);
      }
      const X = 4.3;   // the skull
      b.c(X - 0.3, 0, 1.3, 0, 1.3, C_LIGHT, W_SMOOTH, DOME, 1.0);
      b.b(X + 1.2, 0, 0, 1.0, 0.78, 0.45, 1.25, C_LIGHT, W_SMOOTH, GABLE, 0.4);
      b.b(X + 1.1, 0, 0, 1.1, 0.7, 0, 0.18, C_LIGHT, W_SMOOTH);
      for (const s of [-1, 1]) {
        b.c(X + 0.55, s * 0.8, 0.34, 0.95, 1.5, C_SLIT, W_SMOOTH, DOME, 0.1);
        for (let i = 0; i < 3; i++) b.c(X + 0.8 + i * 0.5, s * 0.62, 0.12, 0, 0.25, C_LIGHT, W_SMOOTH, CONE, 0.35);
        b.tube(t => [X - 0.6 - 1.5 * t, s * (0.9 + 1.0 * sin(t * 2.4)), 1.7 + 2.3 * t], t => 0.3 - 0.22 * t, C_LIGHT, W_SMOOTH);
      }
      b.rocks(4, 3, 4.6, 0.8); b.foam(16, 5.4, 2.7);
    },
  },
  // A sea-worn light on a crag, its lamp still burning; a stair winds round it.
  'Old Lighthouse': {
    tint: r => ({ [C_BANNER]: [[186, 66, 58], [48, 86, 150], [50, 116, 104], [66, 62, 76]][r(4)], [C_TOWER_ROOF]: [[70, 76, 96], [150, 66, 54]][r(2)] }),
    build(b) {
      const H = b.ab(9.5, 12.5), r = b.ab(1.25, 1.5), a0 = b.r() * TAU;
      for (let i = 0; i < 5; i++) { const a = i / 5 * TAU + a0, d = b.ab(1.2, 2.2); b.c(cos(a) * d, sin(a) * d, b.ab(1.3, 1.9), 0, b.ab(0.5, 1.3), C_ROCK, W_ROCK, DOME, b.ab(0.5, 0.9)); }
      b.c(0, 0, r + 0.5, 0, 2.4, C_STONE, W_ASHLAR);
      b.c(0, 0, r, 0, H, C_LIGHT, W_LIGHT, CONE, 1.7, C_TOWER_ROOF);
      b.c(0, 0, r + 0.55, H - 1.75, H - 1.4, C_DOOR, W_SMOOTH);
      for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; b.c(cos(a) * (r + 0.45), sin(a) * (r + 0.45), 0.07, H - 1.4, H - 0.8, C_DOOR, W_SMOOTH); }
      const n = Math.floor((H - 4.4) / 0.42);
      for (let i = 0; i < n; i++) { const a = a0 + i * 0.36, d = r + 0.33; b.b(cos(a) * d, sin(a) * d, a, 0.36, 0.3, 2.3 + i * 0.42 - 0.12, 2.5 + i * 0.42, C_WOOD, W_SMOOTH); }
      const a = a0 + 2.4, x = cos(a) * 3.0, y = sin(a) * 3.0;   // the keeper's hut, half fallen in
      b.b(x, y, a + Math.PI / 2, 1.2, 0.95, 0, 1.9, C_PLASTER, W_HOUSE, b.r() < 0.5 ? GABLE : RUIN, 1.1, C_ROOF2, 1);
      for (let i = 0; i < 4; i++) { const q = a0 + 5, d = 2.6 + i * 0.7; b.b(cos(q) * d, sin(q) * d, q, 0.37, 0.5, 0.35, 0.5, C_WOOD, W_PLANK); b.c(cos(q) * d, sin(q) * d, 0.12, 0, 0.7, C_DOOR, W_SMOOTH); }
      b.rocks(6, 3.2, 4.4, 1.1); b.foam(16, 4.2);
    },
  },
  // Organ pipes of stone climbing in a spiral; the wind plays them.
  'Singing Reef': {
    tint: r => ({ [C_ROCK]: [[74, 128, 136], [112, 98, 146], [92, 104, 120]][r(3)], [C_ROOF]: [238, 126, 130], [C_ROOF2]: [244, 182, 96], [C_ROOF3]: [120, 206, 190], [C_SLIT]: [22, 26, 40] }),
    build(b) {
      const n = b.int(26, 32), H = b.ab(7.5, 9.5), tw = b.r() < 0.5 ? 1 : -1;
      for (let i = 0; i < n; i++) {
        const a = tw * i * 0.62, d = 0.35 + i * 0.118, h = H * (1 - i / n) ** 1.25 + b.ab(0.5, 1.0), q = b.ab(0.42, 0.52), x = cos(a) * d, y = sin(a) * d, lit = i % 4 === 1;
        b.c(x, y, q, 0, h, C_ROCK, W_SMOOTH);
        b.c(x, y, q + 0.07, h - 0.5, h - 0.28, C_ROCK, W_ROCK);
        b.c(x, y, q * 0.6, h - 0.1, h + 0.03, lit ? C_GLOW : C_SLIT, lit ? W_GLOW : W_SMOOTH);
      }
      for (let i = 0; i < 9; i++) { const a = b.r() * TAU, d = b.ab(3.4, 4.6); b.coral(cos(a) * d, sin(a) * d, 0, b.ab(0.6, 1.2), [C_ROOF, C_ROOF2, C_ROOF3][i % 3]); }
      b.foam(16, 4.5);
    },
  },
  // Where the whales go: a tail of grey stone rising from the sea among skulls and ribs.
  'Whale Graveyard': {
    tint: r => ({ [C_FIG]: [[78, 100, 130], [96, 104, 116], [64, 92, 108]][r(3)], [C_LIGHT]: [230, 222, 202], [C_SLIT]: [38, 34, 46] }),
    build(b) {
      const H = b.ab(4.6, 5.8), W = b.ab(2.4, 3.0), x0 = -1.4;
      b.tube(t => [x0 + 0.9 * sin(t * 1.6), 0, H * t], t => 1.0 - 0.62 * t, C_FIG, W_SMOOTH, 0.7);
      for (const s of [-1, 1]) for (const o of [0, 1]) b.tube(t => [x0 + 0.9 - 0.5 * t + o * 0.35 * (1 - t), s * W * t, H + 0.1 + 1.25 * sin(t * 2.2) - o * 0.3 * (1 - t)], t => 0.46 * (1 - t) ** 0.7 + 0.1, C_FIG, W_SMOOTH, 0.9);
      const skull = (x: number, y: number, k: number, s: number) => {
        b.c(x, y, 0.95 * k, 0, 0.8 * k, C_LIGHT, W_SMOOTH, DOME, 0.75 * k);
        for (let i = 0; i < 4; i++) b.b(x + s * (0.9 + i * 0.5) * k, y, 0, 0.27 * k, (0.62 - i * 0.12) * k, 0, (0.95 - i * 0.2) * k, C_LIGHT, W_SMOOTH);
        for (const q of [-1, 1]) b.c(x + s * 0.4 * k, y + q * 0.72 * k, 0.24 * k, 0.5 * k, 0.95 * k, C_SLIT, W_SMOOTH);
      };
      skull(2.0, -1.9, b.ab(1.1, 1.4), 1); skull(-2.6, 2.6, b.ab(0.7, 0.9), -1);
      for (let i = 0; i < 5; i++) for (const s of [-1, 1]) b.tube(t => [0.2 + i * 0.75, 2.1 + s * 1.15 * cos(t * 1.35), 2.3 * (1 - i * 0.11) * sin(t * 1.35)], () => 0.17, C_LIGHT, W_SMOOTH, 1.5);
      for (let i = 0; i < 7; i++) b.c(-3.6 + i * 0.62, -2.4 - 0.4 * sin(i), 0.3 - i * 0.02, 0, 0.35, C_LIGHT, W_SMOOTH, DOME, 0.15);
      b.rocks(5, 3.6, 4.6, 0.8); b.foam(12, 4.8, 4.2); b.ox = x0; b.foam(7, 1.5);
    },
  },
  // A drowned colossus: a crowned sea king to the chest in the water, his trident still raised.
  'Sunken Statue': {
    tint: r => ({ [C_FIG]: [[112, 158, 142], [172, 168, 156], [132, 140, 164]][r(3)], [C_LEAF]: [58, 116, 92] }),
    build(b) {
      const F = C_FIG, P = W_SMOOTH, s = b.r() < 0.5 ? 1 : -1, z = b.ab(0, 0.7);
      b.b(0, 0, 0, 2.2, 1.15, 0, z + 1.7, F, P);
      for (const q of [-1, 1]) b.c(q * 2.1, 0, 1.05, 0, z + 1.5, F, P, DOME, 0.8);
      b.c(0, 0, 0.8, z + 1.6, z + 2.6, F, P);
      b.c(0, -0.1, 1.2, z + 2.4, z + 4.6, F, P, DOME, 1.0);
      b.b(0, -1.28, 0, 0.2, 0.22, z + 3.1, z + 3.75, F, P, PYRAMID, 0.25);
      for (const q of [-1, 1]) { b.b(q * 0.5, -1.16, 0, 0.24, 0.12, z + 3.65, z + 3.9, C_GLOW, W_GLOW); b.b(q * 0.5, -1.2, 0, 0.36, 0.2, z + 3.95, z + 4.15, F, P); }
      for (let i = -3; i <= 3; i++) b.b(i * 0.3, -1.15 + Math.abs(i) * 0.1, 0, 0.16, 0.3, z + 1.1 + Math.abs(i) * 0.32 + b.ab(0, 0.2), z + 3.0, C_STONE_TOP, W_SMOOTH);
      b.c(0, -0.1, 1.3, z + 4.45, z + 4.85, C_GOLD, W_SMOOTH);
      for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; b.c(cos(a) * 1.15, -0.1 + sin(a) * 1.15, 0.2, z + 4.85, z + 5.0, C_GOLD, W_SMOOTH, CONE, i % 2 ? 0.7 : 1.2); }
      b.tube(t => [s * (2.2 + 1.3 * sin(t * 2)), -0.2 - 0.5 * t, z + 1.4 + 3.9 * t], t => 0.62 - 0.14 * t, F, P, 0.8);   // the raised arm
      const tx = s * 3.4, ty = -0.75, T = z + 8.2;
      b.c(tx, ty, 0.55, z + 5.0, z + 5.7, F, P, DOME, 0.3);
      b.c(tx, ty, 0.16, z + 2.6, T, C_GOLD, W_SMOOTH);
      b.b(tx, ty, 0, 0.95, 0.16, T, T + 0.28, C_GOLD, W_SMOOTH);
      for (const q of [-1, 0, 1]) b.b(tx + q * 0.8, ty, 0, 0.15, 0.15, T, T + (q ? 1.1 : 1.6), C_GOLD, W_SMOOTH, PYRAMID, 0.6);
      for (let i = 0; i < 6; i++) { const x = b.ab(-2.6, 2.6); b.b(x, -1.2, 0, 0.12, 0.08, z + 0.2, z + b.ab(0.9, 1.6), C_LEAF, W_SMOOTH); }
      b.rocks(5, 3.6, 4.4, 1.0); b.foam(16, 3.9, 2.1);
    },
  },
  // A waterspout turned to glass in mid turn.
  'Glass Whirl': {
    tint: r => ({ [C_CRYSTAL]: [[138, 216, 246], [150, 236, 206], [196, 176, 250]][r(3)], [C_GLOW]: [[210, 248, 255], [255, 240, 190]][r(2)] }),
    build(b) {
      const H = b.ab(7.5, 9.5), turns = b.ab(1.5, 1.9), R = b.ab(2.4, 3.0), tw = b.r() < 0.5 ? 1 : -1, m = b.int(2, 3);
      for (let k = 0; k < m; k++) b.tube(t => { const a = tw * t * turns * TAU + k / m * TAU, d = 0.45 + R * t ** 1.4; return [cos(a) * d, sin(a) * d, H * t]; }, t => 0.34 + 0.24 * t, C_CRYSTAL, W_CRYSTAL, 1.2);
      for (let i = 0; i < 5; i++) b.c(0, 0, 0.42 - i * 0.06, H * i * 0.15, H * (i + 1) * 0.15, C_GLOW, W_GLOW, CONE, 0.3);
      for (let i = 0; i < 8; i++) { const a = b.r() * TAU, d = R + b.ab(-0.6, 1.0); b.c(cos(a) * d, sin(a) * d, b.ab(0.12, 0.24), H + b.ab(-0.8, 0.8), H + b.ab(0.9, 1.3), C_CRYSTAL, W_CRYSTAL, CONE, 0.4); }
      // The swell round its foot, frozen into a ring of leaning shards.
      for (let i = 0; i < 12; i++) { const a = i / 12 * TAU, d = 2.4 + (i % 3) * 0.55; b.c(cos(a) * d, sin(a) * d, b.ab(0.28, 0.45), 0, b.ab(0.3, 1.0), C_CRYSTAL, W_CRYSTAL, CONE, b.ab(0.6, 1.2)); }
      b.foam(12, 2.0); b.foam(16, 4.0);
    },
  },
};

const WRECKS: Record<string, Sea> = {
  // A treasure galleon down by the stern, her gilded bird still at the bow and her gold in the open hold.
  'Gilded Gull': {
    tint: () => ({ [C_WOOD]: [156, 108, 62], [C_DOOR]: [112, 62, 40], [C_GOLD]: [246, 200, 80], [C_LIGHT]: [240, 230, 204] }),
    build(b) {
      const L = b.ab(4.4, 5.0);
      b.hull(L, 1.7, -0.7, 2.5, { trim: C_GOLD });
      b.sail(b.mast(-0.4, 0, 0.8, b.ab(6.4, 7.4), -0.7, b.ab(-0.5, 0.5)), 0.4, 0.88, 1.9, C_LIGHT, 0.7);
      b.mast(2.2, 0, 1.9, 2.6, 0.2, 0.2);
      for (let i = 0; i < 9; i++) b.c(b.ab(0.5, 1.9), b.ab(-0.9, 0.9), b.ab(0.25, 0.5), 1, 1.85 + b.ab(0, 0.3), C_GOLD, W_SMOOTH, DOME, 0.3);
      const x = L + 0.1, z = 3.2;   // the gull, wings spread
      b.tube(t => [x + 0.9 * t, 0, z + 0.5 * t], t => 0.36 - 0.1 * t, C_GOLD, W_SMOOTH);
      b.c(x + 1.05, 0, 0.4, z + 0.5, z + 1.1, C_LIGHT, W_SMOOTH, DOME, 0.35);
      b.b(x + 1.55, 0, 0, 0.28, 0.12, z + 0.75, z + 0.98, C_GOLD, W_SMOOTH);
      for (const s of [-1, 1]) b.tube(t => [x + 0.3 - 0.7 * t, s * (0.3 + 2.3 * t), z + 0.4 + 0.9 * sin(t * 2.7)], t => 0.36 - 0.24 * t, C_GOLD, W_SMOOTH);
      b.foam(18, L, 2.3);
    },
  },
  // A merry little trader run aground beside an anchor twice her height.
  'Merry Anchor': {
    tint: r => ({ [C_BANNER]: [[208, 62, 60], [52, 120, 190], [232, 150, 52]][r(3)], [C_WOOD]: [176, 130, 80], [C_DOOR]: [[66, 122, 130], [150, 60, 52]][r(2)], [C_ROCK]: [92, 98, 112] }),
    build(b) {
      const L = b.ab(3.5, 4.0), y0 = -1.0;
      b.hull(L, 1.5, 0.9, 0.7, { y: y0, trim: C_LIGHT, holes: 0.08 });
      const at = b.mast(0.2, y0, 1.0, b.ab(5.2, 6), 0.5, -0.5);
      b.sail(at, 0.3, 0.86, 1.7, C_LIGHT, 0.45, C_BANNER); b.flag(at(1), C_BANNER);
      const x = -0.6, y = 2.2, H = b.ab(6.2, 7.2);   // the anchor
      b.c(x, y, 0.36, 0.4, H, C_ROCK, W_SMOOTH);
      b.b(x, y, 0, 1.6, 0.24, H - 1.0, H - 0.55, C_WOOD, W_SMOOTH);
      b.tube(t => [x + 0.62 * cos(t * TAU), y, H + 0.5 + 0.62 * sin(t * TAU)], () => 0.18, C_ROCK, W_SMOOTH);
      b.tube(t => { const a = Math.PI * (1.08 + 0.84 * t); return [x + 2.3 * cos(a), y, 2.6 + 2.3 * sin(a)]; }, () => 0.34, C_ROCK, W_SMOOTH, 0.9);
      for (const s of [-1, 1]) { b.b(x + s * 2.15, y, 0, 0.5, 0.42, 1.7, 2.3, C_ROCK, W_SMOOTH, PYRAMID, 1.1); }
      b.tube(t => [x + 0.6 + 1.6 * t, y - 2.2 * t, H + 0.4 - (H - 1.6) * sin(t * 1.57)], () => 0.12, C_ROCK, W_SMOOTH, 2);
      b.ox = 0; b.oy = y0; b.foam(14, L, 2.0); b.ox = x; b.oy = y; b.foam(8, 2.2, 0.8);
    },
  },
  // Lamps still burn on every mast and rail of her, and no one lights them.
  'Sea Lantern': {
    tint: r => ({ [C_GLOW]: [[255, 206, 110], [140, 246, 206], [255, 156, 120]][r(3)], [C_WOOD]: [116, 98, 86], [C_DOOR]: [62, 74, 82], [C_LIGHT]: [198, 206, 196] }),
    build(b) {
      const L = b.ab(4.2, 4.7);
      b.hull(L, 1.65, 1.6, -0.6);
      b.b(-L * 0.78, 0, 0, L * 0.2, 1.35, 0, 3.8, C_WOOD, W_HOUSE, FLAT);
      for (const s of [-1, 1]) { b.b(-L * 0.78, s * 1.3, 0, L * 0.2, 0.12, 3.8, 4.3, C_DOOR, W_SMOOTH); b.lantern(-L * 0.95, s * 1.2, 4.3, 1.1); }
      b.lantern(-L * 1.0, 0, 4.0, 2.2);
      [[-1.1, 6.4, 0.3], [1.4, 4.8, 0.7]].forEach(([x, H, l]) => {
        const at = b.mast(x, 0, 0.5, H, l, b.ab(-0.5, 0.5)), [tx, ty, tz] = at(1);
        b.lantern(tx, ty, tz, 1.5);
        const [yx, yy, yz] = at(0.72);
        b.b(yx, yy, Math.PI / 2, 1.8, 0.11, yz, yz + 0.18, C_WOOD, W_SMOOTH);
        for (const q of [-1.6, -0.8, 0.8, 1.6]) { const d = b.ab(0.5, 1.1); b.c(yx, yy + q, 0.04, yz - d, yz, C_DOOR, W_SMOOTH); b.lantern(yx, yy + q, yz - d - 0.75, 0.85); }
      });
      b.foam(18, L, 2.3);
    },
  },
  // Broken in two: the bow reared up on a rock, the stern settling, one sail between them.
  'Last Promise': {
    tint: () => ({ [C_WOOD]: [148, 122, 98], [C_DOOR]: [92, 74, 66], [C_LIGHT]: [234, 230, 220], [C_BANNER]: [150, 60, 84] }),
    build(b) {
      const g = b.ab(0.9, 1.4);
      b.ox = -g; b.hull(4.3, 1.7, 1.3, 0.5, { t0: -1, t1: -0.08, holes: 0.2 });
      b.b(-3.5, 0, 0, 0.8, 1.35, 0, 3.2, C_DOOR, W_HOUSE, RUIN);
      b.sail(b.mast(-1.6, 0, 0.8, b.ab(5.4, 6.4), -1.2, 0.5), 0.35, 0.85, 1.7, C_LIGHT, 0.6);
      b.ox = g; b.hull(4.3, 1.6, -2.4, 3.9, { t0: 0.12, t1: 1, holes: 0.2, y: b.ab(-0.4, 0.4) });
      b.tube(t => [4.2 + 1.6 * t, 0, 4.3 + 1.5 * t], () => 0.15, C_WOOD, W_SMOOTH, 1.3);
      b.ox = 0;
      for (let i = 0; i < 5; i++) b.b(b.ab(-1.2, 1.4), b.ab(-2.2, 2.2), b.r() * 3, b.ab(0.5, 1.0), 0.14, 0, 0.16, C_WOOD, W_PLANK);
      for (let i = 0; i < 3; i++) b.c(b.ab(-1.5, 1.5), b.ab(-2.4, 2.4), 0.36, 0, 0.45, C_DOOR, W_PLANK, DOME, 0.12);
      b.c(g + 2.4, 0.9, 1.3, 0, 0.9, C_ROCK, W_ROCK, DOME, 0.8); b.c(g + 3.2, -0.9, 1.1, 0, 0.7, C_ROCK, W_ROCK, DOME, 0.8);
      b.foam(20, 4.9, 2.4);
    },
  },
  // A paddle steamer of brass and copper, a dolphin leaping from her bow.
  'Brass Dolphin': {
    tint: r => ({ [C_GOLD]: [214, 160, 70], [C_DOOR]: [[150, 92, 58], [84, 142, 126]][r(2)], [C_WOOD]: [146, 118, 92], [C_ROOF]: [188, 58, 50], [C_SLIT]: [44, 38, 40] }),
    build(b) {
      const L = b.ab(4.2, 4.6);
      b.hull(L, 1.45, 0.9, 0.2, { trim: C_GOLD, pat: W_SMOOTH, holes: 0.05 });
      b.b(-0.9, 0, 0, 1.5, 0.95, 0, 2.5, C_LIGHT, W_HOUSE); b.b(-0.9, 0, 0, 1.7, 1.15, 2.5, 2.7, C_GOLD, W_SMOOTH);
      for (const x of [-1.6, -0.3]) { b.c(x, 0, 0.42, 2.7, 5.4 + x * 0.3, C_SLIT, W_SMOOTH); b.c(x, 0, 0.47, 4.2, 4.8, C_ROOF, W_SMOOTH); b.c(x, 0, 0.55, 5.4 + x * 0.3, 5.7 + x * 0.3, C_GOLD, W_SMOOTH); }
      for (const s of [-1, 1]) {   // the wheels: a rim, eight blades, a hub
        const y = s * 1.95, X = 0.7, R = 1.6, Z = 1.0;
        b.tube(t => [X + R * cos(t * TAU), y, Z + R * sin(t * TAU)], () => 0.16, C_GOLD, W_SMOOTH, 1.1);
        for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; for (const d of [0.45, 0.85, 1.25]) { const z = Z + d * sin(a); if (z > 0) b.b(X + d * cos(a), y, 0, 0.21, 0.24, z - 0.21, z + 0.21, C_ROOF, W_SMOOTH); } }
        b.c(X, y, 0.3, Z - 0.3, Z + 0.3, C_GOLD, W_SMOOTH);
      }
      const j = (t: number): P3 => [L - 0.6 + 2.5 * t, 0, 1.2 + 2.6 * sin(0.35 + t * 2.3)];   // the dolphin
      b.tube(j, t => 0.16 + 0.5 * sin(0.25 + t * 2.5), C_GOLD, W_SMOOTH, 0.7);
      const [hx, , hz] = j(1), [fx, , fz] = j(0.5), [tx, , tz] = j(0);
      b.b(hx + 0.35, 0, 0, 0.35, 0.14, hz - 0.3, hz - 0.08, C_GOLD, W_SMOOTH);
      b.b(fx - 0.2, 0, 0, 0.3, 0.09, fz + 0.4, fz + 1.05, C_GOLD, W_SMOOTH, PYRAMID, 0.3);
      for (const s of [-1, 1]) { b.b(tx - 0.1, s * 0.45, 0, 0.2, 0.42, tz - 0.12, tz + 0.12, C_GOLD, W_SMOOTH); b.b(fx + 0.3, s * 0.75, 0.6 * s, 0.22, 0.38, fz - 0.35, fz - 0.15, C_GOLD, W_SMOOTH); }
      b.foam(18, L, 2.6);
    },
  },
  // A grey three-master in black rags, hung with weed: a widow still waiting.
  'Grey Widow': {
    tint: r => ({ [C_WOOD]: [128, 130, 138], [C_DOOR]: [84, 86, 98], [C_SLIT]: [44, 40, 56], [C_LIGHT]: [214, 220, 226], [C_GLOW]: [[150, 236, 220], [190, 160, 255]][r(2)], [C_LEAF]: [70, 104, 92] }),
    build(b) {
      const L = b.ab(4.8, 5.3), list = b.ab(-1.1, 1.1);
      b.hull(L, 1.6, 1.4, 0.9, { side: C_DOOR, trim: C_SLIT, holes: 0.2 });
      b.b(-L * 0.8, 0, 0, L * 0.17, 1.25, 0, 3.4, C_DOOR, W_HOUSE);
      for (const [x, H] of [[-2.5, 5.2], [-0.1, 7.4], [2.4, 6]]) {
        const at = b.mast(x, 0, 1, H, -0.3, list, C_DOOR);
        b.sail(at, 0.52, 0.9, 1.3, C_SLIT, 0.9); b.sail(at, 0.14, 0.5, 1.8, C_SLIT, 0.9);
      }
      const X = L + 0.35;   // the widow at the bow: a veiled figure with a cold lamp
      b.c(X, 0, 0.42, 1.2, 2.7, C_LIGHT, W_SMOOTH, CONE, 0.7); b.c(X, 0, 0.27, 3.0, 3.3, C_LIGHT, W_SMOOTH, DOME, 0.25);
      b.lantern(X + 0.55, 0, 2.1, 0.9);
      for (let i = 0; i < 8; i++) b.b(b.ab(-L * 0.8, L * 0.6), (i % 2 ? 1 : -1) * 1.72, 0, 0.12, 0.1, 0, b.ab(0.7, 1.7), C_LEAF, W_SMOOTH);
      b.foam(20, L + 0.3, 2.2);
    },
  },
};

const SAND = { [C_ROCK]: [150, 142, 130], [C_LEAF]: [74, 158, 74] };
const ISLES: Record<string, Sea> = {
  // Nests on a stack of rock, white with gulls.
  "Gull's Rest": {
    tint: () => ({ ...SAND, [C_ROCK]: [168, 164, 156], [C_GOLD]: [240, 170, 60] }),
    build(b) {
      const h = b.ab(3.2, 4.4);
      b.c(0, 0, 1.3, 0, h * 0.55, C_ROCK, W_ROCK); b.c(0.3, 0.1, 0.9, 0, h, C_ROCK, W_ROCK); b.c(-1.2, 0.6, 0.85, 0, h * 0.4, C_ROCK, W_ROCK); b.c(1.1, -1.0, 0.7, 0, h * 0.3, C_ROCK, W_ROCK);
      b.c(0.3, 0.1, 0.65, h, h + 0.3, C_WOOD, W_BARK); b.c(-1.2, 0.6, 0.55, h * 0.4, h * 0.4 + 0.25, C_WOOD, W_BARK);
      b.gull(0.3, 0.1, h + 0.25); b.gull(-1.2, 0.6, h * 0.4 + 0.2); b.gull(1.1, -1.0, h * 0.3); b.gull(-0.8, -0.6, h * 0.55); b.gull(-1.9, -1.2, 0); b.gull(0.6, -2.0, 0);
      b.c(1.9, 0.9, 0.13, 0, 2.2, C_WOOD, W_BARK); b.gull(1.9, 0.9, 2.2);
    },
  },
  // A stone turtle as big as a house, asleep with a garden on her back.
  'Turtle Isle': {
    tint: () => ({ ...SAND, [C_FIG]: [118, 160, 104], [C_ROOF]: [86, 112, 72], [C_ROOF2]: [128, 140, 84] }),
    build(b) {
      b.c(0, 0, 2.1, 0.2, 0.7, C_ROOF2, W_SMOOTH); b.c(0, 0, 1.9, 0, 0.8, C_ROOF, W_SMOOTH, DOME, 1.5);
      for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; b.c(cos(a) * 1.15, sin(a) * 1.15, 0.52, 1.0, 1.95, C_ROOF2, W_SMOOTH, DOME, 0.15); }
      b.c(0, 0, 0.6, 1.5, 2.35, C_ROOF2, W_SMOOTH, DOME, 0.15);
      b.tube(t => [1.8 + 1.1 * t, 0, 0.5 + 0.55 * t], t => 0.42 + 0.16 * t, C_FIG, W_SMOOTH);
      for (const s of [-1, 1]) {
        b.c(3.2, s * 0.36, 0.11, 1.2, 1.45, C_SLIT, W_SMOOTH);
        b.tube(t => [1.1 - 0.5 * t, s * (1.5 + 1.4 * t), 0.35 - 0.1 * t], t => 0.45 - 0.2 * t, C_FIG, W_SMOOTH);
        b.tube(t => [-1.3 - 0.8 * t, s * (1.2 + 0.7 * t), 0.3], t => 0.36 - 0.15 * t, C_FIG, W_SMOOTH);
      }
      b.c(-2.1, 0, 0.22, 0, 0.3, C_FIG, W_SMOOTH, CONE, 0.3);
      b.palm(-0.3, 0.2, 4.2, 0.8);
    },
  },
  // One palm, one hut, one castaway's fire.
  'Lonely Key': {
    tint: () => SAND,
    build(b) {
      b.palm(0, 1.1, b.ab(5.4, 6.6), 1.7);
      b.b(1.5, -0.4, 0.3, 0.95, 0.75, 0, 1.2, C_WOOD, W_PLANK, GABLE, 1.0, C_LEAF);
      for (let i = 0; i < 5; i++) { const a = i / 5 * TAU; b.c(-1.4 + cos(a) * 0.4, -0.9 + sin(a) * 0.4, 0.17, 0, 0.15, C_ROCK, W_ROCK, DOME, 0.1); }
      b.c(-1.4, -0.9, 0.24, 0, 0.35, C_GLOW, W_GLOW, CONE, 0.6);
      b.c(-0.3, -1.8, 0.09, 0, 2.6, C_WOOD, W_BARK); b.flag([-0.3, -1.8, 2.6], C_LIGHT);
    },
  },
  // A ring of palms round a glowing pool.
  'Palm Atoll': {
    tint: () => ({ ...SAND, [C_GLOW]: [120, 232, 226] }),
    build(b) {
      const n = b.int(5, 6), a0 = b.r() * TAU;
      for (let i = 0; i < n; i++) { const a = a0 + i / n * TAU; b.palm(cos(a) * 1.9, sin(a) * 1.9, b.ab(3.0, 5.0), 0.9, a); }
      b.open(b.c(0, 0, 1.05, 0, 0.12, C_LIGHT, W_SMOOTH)); b.open(b.c(0, 0, 0.85, 0, 0.16, C_GLOW, W_GLOW));
    },
  },
  // Kegs and crates under a black flag, a boat turned over them.
  "Smuggler's Cay": {
    tint: () => ({ ...SAND, [C_BANNER]: [36, 34, 44], [C_WOOD]: [150, 106, 64] }),
    build(b) {
      for (const [x, y, z] of [[0, 0, 0], [1.0, 0.2, 0], [0.4, 0.95, 0], [0.45, 0.35, 0.8]]) { b.b(x, y, 0.2, 0.43, 0.43, z, z + 0.8, C_WOOD, W_PLANK); b.b(x, y, 0.2, 0.47, 0.47, z + 0.33, z + 0.45, C_DOOR, W_SMOOTH); }
      for (const [x, y] of [[-0.9, 0.5], [-1.0, -0.4], [1.8, -0.5]]) { b.c(x, y, 0.38, 0, 0.9, C_DOOR, W_PLANK); b.c(x, y, 0.42, 0.25, 0.36, C_ROCK, W_SMOOTH); b.c(x, y, 0.42, 0.62, 0.73, C_ROCK, W_SMOOTH); }
      for (let i = 0; i < 7; i++) { const t = (i - 3) / 3.5; b.b(-0.2 + t * 1.7, -1.7, 0, 0.27, 0.75 * Math.sqrt(1 - t * t * 0.9), 0, 0.2, C_DOOR, W_PLANK, GABLE, 0.75 * Math.sqrt(1 - t * t * 0.8), C_DOOR); }
      b.c(1.4, 1.5, 0.12, 0, 4.4, C_WOOD, W_BARK); b.flag([1.4, 1.5, 4.4], C_BANNER); b.b(0.7, 1.5, 0, 0.16, 0.07, 3.95, 4.2, C_LIGHT, W_SMOOTH);
      b.b(-1.7, 1.6, 0.4, 0.5, 0.35, 0, 0.5, C_DOOR, W_PLANK, GABLE, 0.2, C_GOLD);
      b.lantern(0.45, 0.35, 1.6, 0.8);
    },
  },
  // A crag with a warning bell on a frame; the waves ring it.
  'Bell Rock': {
    tint: () => ({ ...SAND, [C_ROCK]: [108, 112, 126], [C_GOLD]: [208, 156, 68] }),
    build(b) {
      const h = b.ab(1.4, 2.2);
      b.c(0, 0, 1.8, 0, h, C_ROCK, W_ROCK); b.c(-1.5, 0.8, 1.0, 0, h * 0.6, C_ROCK, W_ROCK, DOME, 0.4); b.c(1.5, -0.9, 0.9, 0, h * 0.5, C_ROCK, W_ROCK, DOME, 0.5);
      for (const s of [-1, 1]) for (const q of [-1, 1]) for (let i = 0; i < 6; i++) b.b(s * (1.25 - i * 0.06), q * (0.75 - i * 0.12), 0, 0.12, 0.12, h + i * 0.5, h + i * 0.5 + 0.52, C_WOOD, W_SMOOTH);
      b.b(0, 0, 0, 1.35, 0.18, h + 2.9, h + 3.2, C_WOOD, W_SMOOTH, FLAT); b.b(0, 0, 0, 1.6, 0.75, h + 3.2, h + 3.3, C_DOOR, W_PLANK, GABLE, 0.8, C_DOOR);
      b.c(0, 0, 0.72, h + 1.0, h + 1.25, C_GOLD, W_SMOOTH); b.c(0, 0, 0.58, h + 1.25, h + 2.0, C_GOLD, W_SMOOTH); b.c(0, 0, 0.5, h + 2.0, h + 2.25, C_GOLD, W_SMOOTH, DOME, 0.35);
      b.c(0, 0, 0.13, h + 0.7, h + 1.1, C_DOOR, W_SMOOTH, DOME, 0.1); b.c(0, 0, 0.1, h + 2.5, h + 2.95, C_DOOR, W_SMOOTH);
    },
  },
  // A crescent moon of pale stone among standing stones.
  'Moon Isle': {
    tint: () => ({ ...SAND, [C_FIG]: [226, 230, 246], [C_GLOW]: [202, 220, 255], [C_STONE]: [148, 152, 176], [C_STONE_TOP]: [168, 172, 196] }),
    build(b) {
      const R = b.ab(1.7, 2.1), z = R + 1.1;
      b.c(0, 0, 0.95, 0, 0.6, C_STONE, W_ASHLAR); b.c(0, 0, 0.6, 0, 1.2, C_STONE, W_GLYPH);
      b.tube(t => { const a = -Math.PI / 2 - 0.35 + (t - 0.5) * 4.5; return [cos(a) * R, 0, z + sin(a) * R]; }, t => 0.12 + 0.52 * sin(t * Math.PI), C_FIG, W_SMOOTH, 0.7);
      b.c(0.3, 0, 0.32, z + 0.1, z + 0.5, C_GLOW, W_GLOW, DOME, 0.3);
      for (let i = 0; i < 6; i++) { const a = i / 6 * TAU + 0.5; b.b(cos(a) * 2.5, sin(a) * 2.5, a + 1.57, 0.36, 0.24, 0, b.ab(1.1, 2.0), C_STONE, i % 2 ? W_GLYPH : W_ASHLAR, b.r() < 0.3 ? RUIN : FLAT); }
    },
  },
  // A giant crab of red stone, claws up.
  'Crab Key': {
    tint: r => ({ ...SAND, [C_ROOF]: [[222, 88, 62], [82, 126, 190], [232, 142, 62]][r(3)] }),
    build(b) {
      b.c(0.5, 0, 1.25, 0.55, 1.2, C_ROOF, W_SMOOTH, DOME, 0.7); b.c(-0.5, 0, 1.25, 0.55, 1.2, C_ROOF, W_SMOOTH, DOME, 0.7); b.c(0, 0, 1.2, 0.35, 1.3, C_ROOF, W_SMOOTH, DOME, 0.75);
      for (const s of [-1, 1]) {
        for (let i = 0; i < 3; i++) b.tube(t => [s * (1.3 + 1.5 * t), 0.2 + i * 0.6 * (0.6 + t), 0.8 + 1.1 * sin(t * 2.6) - 0.7 * t], t => 0.22 - 0.08 * t, C_ROOF, W_SMOOTH, 1.2);
        b.tube(t => [s * (1.4 + 0.8 * sin(t * 2.4)), -0.7 - 1.0 * t, 0.9 + 1.3 * t], () => 0.27, C_ROOF, W_SMOOTH);
        const X = s * 1.9, Y = -1.8, k = s > 0 ? 1.25 : 0.95;
        b.c(X, Y, 0.55 * k, 2.0, 2.7, C_ROOF, W_SMOOTH, DOME, 0.3);
        b.tube(t => [X + s * (0.45 - 0.35 * t) * k, Y, 2.6 + 1.3 * k * t], t => (0.3 - 0.2 * t) * k, C_ROOF, W_SMOOTH);
        b.tube(t => [X - s * (0.4 - 0.2 * t) * k, Y, 2.6 + 0.95 * k * t], t => (0.24 - 0.16 * t) * k, C_ROOF, W_SMOOTH);
        b.c(s * 0.42, -1.0, 0.09, 1.3, 2.15, C_ROOF, W_SMOOTH); b.c(s * 0.42, -1.0, 0.2, 2.1, 2.3, C_SLIT, W_SMOOTH, DOME, 0.18);
      }
    },
  },
  // A stone pagoda lantern, and strings of lights.
  'Lantern Isle': {
    tint: r => ({ ...SAND, [C_GLOW]: [255, 204, 110], [C_ROOF]: [[182, 62, 56], [58, 116, 116], [98, 74, 148]][r(3)] }),
    build(b) {
      b.b(0, 0, 0, 1.1, 1.1, 0, 0.5, C_STONE, W_ASHLAR); b.c(0, 0, 0.5, 0, 1.7, C_STONE, W_ASHLAR);
      for (let i = 0; i < 3; i++) { const z = 1.7 + i * 1.55, k = 1 - i * 0.2; b.b(0, 0, 0, 0.62 * k, 0.62 * k, z, z + 0.95, C_GLOW, W_GLOW); for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) b.b(x * 0.66 * k, y * 0.66 * k, 0, 0.1, 0.1, z, z + 0.95, C_STONE, W_ASHLAR); b.b(0, 0, 0, 1.25 * k, 1.25 * k, z + 0.95, z + 1.05, C_ROOF, W_SMOOTH, PYRAMID, 0.75, C_ROOF); }
      b.c(0, 0, 0.12, 6.0, 7.0, C_GOLD, W_SMOOTH, DOME, 0.15);
      const n = 5;
      for (let i = 0; i < n; i++) {
        const a = i / n * TAU, x = cos(a) * 2.5, y = sin(a) * 2.5, H = 2.7;
        b.c(x, y, 0.11, 0, H, C_WOOD, W_BARK);
        for (const t of [0.25, 0.5, 0.75]) { const q = a + TAU / n * t, d = 2.5 * (1 - 0.18 * sin(t * Math.PI)), z = H - 0.35 - 0.6 * sin(t * Math.PI); b.c(cos(q) * d, sin(q) * d, 0.2, z - 0.35, z, i % 2 ? C_GLOW : C_ROOF, i % 2 ? W_GLOW : W_SMOOTH, DOME, 0.1); }
      }
    },
  },
  // A mermaid of stone on her rock, a comb of coral behind her.
  "Mermaid's Comb": {
    tint: r => ({ ...SAND, [C_FIG]: [232, 214, 198], [C_ROOF]: [[70, 168, 160], [112, 120, 206], [208, 104, 150]][r(3)], [C_ROOF2]: [[206, 88, 66], [236, 190, 96], [92, 66, 58]][r(3)], [C_PLASTER2]: [244, 150, 140] }),
    build(b) {
      b.c(0, 0, 1.3, 0, 1.0, C_ROCK, W_ROCK, DOME, 0.5); b.c(1.1, 0.5, 0.8, 0, 0.6, C_ROCK, W_ROCK, DOME, 0.4);
      b.tube(t => [0.2 + 1.9 * t, -0.3 - 0.7 * sin(t * 2.6), 1.75 - 1.1 * sin(t * 1.9) + 0.9 * t * t], t => 0.5 - 0.3 * t, C_ROOF, W_SMOOTH, 0.7);   // her tail
      for (const s of [-1, 1]) b.tube(t => [2.1 + 0.45 * t, -0.7 + s * 0.65 * t, 1.65 + 0.5 * t], t => 0.22 - 0.08 * t, C_ROOF, W_SMOOTH);
      b.tube(t => [0.1 - 0.15 * t, -0.25, 1.8 + 1.1 * t], t => 0.4 - 0.02 * t, C_FIG, W_SMOOTH, 0.7);
      b.c(-0.08, -0.25, 0.17, 3.0, 3.35, C_FIG, W_SMOOTH); b.c(-0.08, -0.28, 0.36, 3.3, 3.75, C_FIG, W_SMOOTH, DOME, 0.3);
      b.tube(t => [-0.15 - 0.15 * t, 0.12 + 0.2 * sin(t * 3), 3.95 - 2.1 * t], t => 0.4 - 0.12 * t, C_ROOF2, W_SMOOTH, 0.7);   // her hair
      b.tube(t => [-0.35 - 0.7 * sin(t * 3), -0.4 - 0.2 * t, 2.8 + 1.0 * t], () => 0.13, C_FIG, W_SMOOTH);
      b.tube(t => [0.25 + 0.6 * t, -0.35 + 0.3 * t, 2.75 - 1.2 * t], () => 0.13, C_FIG, W_SMOOTH);
      for (let i = 0; i < 9; i++) b.c(-2.0 + i * 0.5, 1.9, 0.16, 0, 1.6 + 1.6 * sin((i + 0.5) / 9 * Math.PI), C_PLASTER2, W_CORAL, CONE, 0.5);
      b.b(0, 1.9, 0, 2.25, 0.3, 0, 0.75, C_PLASTER2, W_CORAL);
    },
  },
};

// The hold of a sea guardian: a black crag with fire in its throat, held in the arms of something below.
const LAIR: Sea = {
  tint: r => ({ [C_ROCK]: [66, 58, 78], [C_FIG]: [[142, 72, 126], [60, 122, 118], [168, 72, 62]][r(3)], [C_GLOW]: [255, 96, 64], [C_MOSS]: [70, 96, 84] }),
  build(b) {
    const H = b.ab(5.5, 7.5);
    b.c(0, 0, 1.7, 0, H * 0.45, C_ROCK, W_BASALT); b.c(0.2, 0.2, 1.1, 0, H * 0.75, C_ROCK, W_BASALT, CONE, H * 0.4);
    for (let i = 0; i < 6; i++) { const a = i / 6 * TAU + 0.5; b.c(cos(a) * 1.6, sin(a) * 1.6, b.ab(0.45, 0.75), 0, H * b.ab(0.2, 0.5), C_ROCK, W_BASALT, CONE, b.ab(1.2, 2.4)); }
    b.b(0, -1.7, 0, 0.75, 0.3, 0.2, 2.2, C_GLOW, W_GLOW, PYRAMID, 0.8, C_GLOW);
    for (let i = -2; i <= 2; i++) b.c(i * 0.36, -2.05, 0.15, 0, 0.35, C_LIGHT, W_SMOOTH, CONE, 0.5);
    const n = b.int(5, 7), a0 = b.r() * TAU;
    for (let i = 0; i < n; i++) {
      const a = a0 + i / n * TAU, T = b.ab(3.2, 5.6), cu = (i % 2 ? 1 : -1) * b.ab(0.5, 0.9);
      b.tube(t => { const d = 3.6 + 0.8 * sin(t * 3) - 2.0 * t * t, q = a + cu * t * t; return [cos(q) * d, sin(q) * d, T * sin(t * 2.0)]; }, t => 0.55 - 0.4 * t, C_FIG, W_SMOOTH, 1.1);
    }
    b.rocks(5, 3.2, 4.4, 1.2, C_ROCK, W_BASALT); b.foam(16, 4.6);
  },
};

const ALL: Record<string, Sea> = { ...MARVELS, ...WRECKS, ...ISLES, lair: LAIR };
/** Every sea landmark there is (tools, tests). */
export const SEA_KEYS = Object.keys(ALL);
/** Place kinds that may have one (a lair only at sea). */
export const SEA_KINDS: ReadonlySet<string> = new Set(['marvel', 'wreck', 'island', 'lair']);

/** Which sculpture a place has, by its kind and name (gen.ts poiName), or null for none. */
export function seaKey(q: { kind: string; name: string }, sea: boolean): string | null {
  if (q.kind === 'lair') return sea ? 'lair' : null;
  if (!SEA_KINDS.has(q.kind)) return null;
  const k = q.name.replace(/^(The|Wreck of the) /, '');
  return ALL[k] ? k : null;
}
/** Stands on dry land (an isle's), not on the water. */
export const seaOnLand = (key: string) => !!ISLES[key];

/** A place's look: its base look (landmarks.ts) with its own colours. */
export function seaLook(base: LandmarkSpec, key: string): LandmarkSpec {
  const r = (n: number) => (base.hash >>> 7) % n;
  return { ...base, sea: key, moss: seaOnLand(key) ? 0 : 0.5, tint: ALL[key].tint?.(r), build: buildSea };
}

/** Build sea landmark `s` with the kit (structures.ts landmarkLayout). */
function buildSea(k: LmKit, s: LandmarkSpec) {
  const land = seaOnLand(s.sea!), b = new Sculptor(k, s, land);
  if (land) {
    // Beside the spot, on the beach: the nearest place round it with dry ground under most of it.
    let best = -1, at = [3.8, 0];
    for (let i = 0; i < 24; i++) {
      const a = i / 12 * TAU, d = i < 12 ? 3.8 : 5.2, x = cos(a) * d, y = sin(a) * d;
      let n = 0;
      for (let v = -2; v <= 2; v++) for (let u = -2; u <= 2; u++) if (k.walkable(b.px(x + u, y + v), b.py(x + u, y + v))) n++;
      if (n > best) { best = n; at = [x, y]; }
    }
    [b.ox, b.oy] = at;
    k.ground(b.px(0, 0), b.py(0, 0), 1.5);
  }
  ALL[s.sea!].build(b);
}
