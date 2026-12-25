// 3D sea landmarks (Todd 2026-12-21: "make all of the landmarks in the ocean look interesting, different and
// unique, and 3D, instead of looking like these doors"). Every sea marvel, shipwreck and named isle, and the
// lair of a sea guardian, has a sculpture of its own, built from the solids of the towns and landmarks
// (structures.ts), picked by its name: a Drowned Bell is a bell in a sunken belfry, the Wreck of the Brass
// Dolphin a paddle steamer. The hash sets the turn, the proportions and the extras, so no two bells match.
//
// They are only drawn: nothing here is stamped into the tiles, so harbours, routes and saves are untouched.
// Local frame: tiles, origin at the place's spot, z up from the water. Wet ones stand on the water at one
// level; an isle's stands on its beach, clear of the spot itself (where the party walks to).
//
// Bigger, with stories in them (Todd 2026-12-24: "make all the landmarks castles towns bigger and better with
// more interesting details"): each is drawn at its own `size`, and a seeded choice of extras (`tale`) tells
// what happened there: a church drowned under its bell, a kraken's arms over a galleon, a toy ship in a stone
// king's hand. Two limits keep the sea as it was: the solid foot stays within SEA_FOOT, so the ship can go
// round (seaway.ts), and a wreck leaves the ring free where its crate floats (chestSites.ts WRECK_GAP).
import { LmB, type LmKit } from './landmark3d';
import type { LandmarkSpec } from './landmarks';
import {
  C_BANNER, C_CRYSTAL, C_DOOR, C_FIG, C_GLOW, C_GOLD, C_LEAF, C_LIGHT, C_MOSS, C_PLASTER, C_PLASTER2, C_ROCK, C_ROOF, C_ROOF2, C_ROOF3, C_SLIT,
  C_STONE, C_STONE_TOP, C_TOWER_ROOF, C_WOOD, CONE, DOME, FLAT, GABLE, PYRAMID, RUIN, W_ASHLAR, W_BARK, W_BASALT, W_CORAL, W_CRYSTAL, W_GLOW,
  W_GLYPH, W_HOUSE, W_LEAF, W_LIGHT, W_PLANK, W_ROCK, W_SMOOTH, CYL, elemTop, type Elem,
} from './structures';

type P3 = [number, number, number];
const TAU = Math.PI * 2, { sin, cos, max, min, hypot, atan2 } = Math;

/** The furthest a sea landmark's solid foot reaches from its spot (tiles). */
export const SEA_FOOT = 8;

/** The builder: LmB with a movable middle, a size (tiles per unit of the shapes below) and one common ground. */
export class Sculptor extends LmB {
  /** The middle being built round (units), the size, and where the whole stands (tiles from the spot). */
  ox = 0; oy = 0; sc = 1; atX = 0; atY = 0;
  constructor(k: LmKit, s: LandmarkSpec, readonly land: boolean) { super(k, s); }
  px(x: number, y: number) { return super.px((x + this.ox) * this.sc + this.atX, (y + this.oy) * this.sc + this.atY); }
  py(x: number, y: number) { return super.py((x + this.ox) * this.sc + this.atX, (y + this.oy) * this.sc + this.atY); }
  put(e: Elem, z0 = 0) {
    if (z0 > 0.02) { if (this.rests(e, z0)) this.open(e); else this.lift(e, z0); }
    if (e.z0 <= 0) this.stand.push(e);
    if (this.land) this.k.join(e); else this.k.core(e);
    return e;
  }
  /** What stands on the ground so far. */
  private readonly stand: Elem[] = [];
  /**
   * Does e, its underside at z0, sit wholly on what stands there already? Then it may as well reach the
   * ground: it looks the same, and a part that hangs costs the renderer several times one that stands.
   */
  private rests(e: Elem, z0: number) {
    const near = this.stand.filter(o => hypot(o.cx - e.cx, o.cy - e.cy) < o.bound + e.bound);
    for (let i = -1; i < 8; i++) {
      const a = i / 8 * TAU, k = i < 0 ? 0 : e.shape === CYL ? 0.97 * e.r : 1;
      let u = cos(a) * k, v = sin(a) * k;
      if (e.shape !== CYL) { const l = max(-1, min(1, u * 1.5)) * e.hl * 0.98, w = max(-1, min(1, v * 1.5)) * e.hw * 0.98; u = l * e.ax - w * e.ay; v = l * e.ay + w * e.ax; }
      if (!near.some(o => elemTop(o, e.cx + u, e.cy + v) >= z0 - 0.04)) return false;
    }
    return true;
  }
  /** An upright cylinder from z0 to z1 (its top of rise rh on that). */
  c(x: number, y: number, r: number, z0: number, z1: number, wall: number, pat: number, roof = FLAT, rh = 0, roofc = wall) {
    const k = this.sc; return this.put(this.cyl(x, y, r * k, z1 * k, roof, rh * k, wall, roofc, pat), z0 * k);
  }
  /** A box from z0 to z1, its length along angle a. */
  b(x: number, y: number, a: number, hl: number, hw: number, z0: number, z1: number, wall: number, pat: number, roof = FLAT, rh = 0, roofc = wall, side = 0) {
    const k = this.sc; return this.put(this.box(x, y, a, hl * k, hw * k, z1 * k, roof, rh * k, wall, roofc, pat, side), z0 * k);
  }
  /** A round, bent limb along f (t 0..1) of radius r(t): a string of beads close enough to read as one. */
  tube(f: (t: number) => P3, r: (t: number) => number, wall: number, pat: number, gap = 1.05) {
    const P: P3[] = [];
    let len = 0;
    for (let i = 0; i <= 32; i++) { const p = f(i / 32); if (i) { const q = P[i - 1]; len += hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); } P.push(p); }
    for (let t = 0, n = 0; t <= 1.0001 && n < 60; t += r(t) * gap / max(len, 0.1), n++) {
      const [x, y, z] = f(t), q = r(t);
      if (z + q > 0.05) this.c(x, y, q, z - q, max(0.05, z + q * 0.5), wall, pat, DOME, q * 0.45);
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

  // ---- what tells the stories ----
  /** A straight pole, taut rope or spear from p to q: n upright steps, each reaching the next. */
  spar(p: P3, q: P3, r: number, wall: number, n = 6, pat = W_SMOOTH) {
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n, a = p[2] + (q[2] - p[2]) * i / n, z = p[2] + (q[2] - p[2]) * (i + 1) / n;
      this.c(p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, r, max(0, min(a, z) - 0.03), max(a, z) + 0.05, wall, pat);
    }
  }
  /** A rowing boat, afloat or caught at height z. */
  skiff(x: number, y: number, a: number, z = 0, wall = C_WOOD) {
    const u = cos(a), v = sin(a), z0 = z;
    this.b(x, y, a, 0.8, 0.4, z0, z + 0.24, C_DOOR, W_PLANK);
    for (const s of [-1, 1]) {
      this.b(x - v * 0.42 * s, y + u * 0.42 * s, a, 0.8, 0.1, z0, z + 0.52, wall, W_SMOOTH);
      this.b(x + u * 1.02 * s, y + v * 1.02 * s, a, 0.26, 0.3, z0, z + 0.6, wall, W_SMOOTH);
    }
    this.b(x, y, a, 0.12, 0.4, z0, z + 0.44, wall, W_SMOOTH);
  }
  /** A little ship, whole: held, frozen or carried off at height z. */
  ship(x: number, y: number, z: number, a: number, k: number, sail = C_LIGHT) {
    const u = cos(a), v = sin(a);
    this.b(x, y, a, 0.85 * k, 0.34 * k, z, z + 0.42 * k, C_DOOR, W_PLANK);
    this.b(x + u * k, y + v * k, a, 0.3 * k, 0.2 * k, z + 0.14 * k, z + 0.66 * k, C_DOOR, W_PLANK);
    this.b(x - u * 0.72 * k, y - v * 0.72 * k, a, 0.28 * k, 0.36 * k, z + 0.42 * k, z + 0.82 * k, C_WOOD, W_SMOOTH);
    this.c(x, y, 0.09 * k, z + 0.42 * k, z + 2.3 * k, C_WOOD, W_SMOOTH);
    this.b(x + u * 0.12 * k, y + v * 0.12 * k, a, 0.07 * k, 0.62 * k, z + 0.85 * k, z + 1.55 * k, sail, W_SMOOTH);
    this.b(x + u * 0.12 * k, y + v * 0.12 * k, a, 0.07 * k, 0.42 * k, z + 1.62 * k, z + 2.1 * k, sail, W_SMOOTH);
  }
  barrel(x: number, y: number, z = 0) {
    this.c(x, y, 0.34, z, z + 0.62, C_WOOD, W_PLANK, DOME, 0.1);
    this.c(x, y, 0.39, z + 0.22, z + 0.38, C_ROCK, W_SMOOTH);
  }
  /** A robed or cloaked figure k units high or so. */
  figure(x: number, y: number, z: number, k: number, robe: number, face = C_FIG) {
    this.c(x, y, 0.36 * k, z, z + 0.35 * k, robe, W_SMOOTH, CONE, 1.15 * k);
    this.c(x, y, 0.25 * k, z + 0.4 * k, z + 0.85 * k, robe, W_SMOOTH, DOME, 0.12 * k);
    this.c(x, y, 0.19 * k, z + 0.95 * k, z + 1.2 * k, face, W_SMOOTH, DOME, 0.18 * k);
  }
  /** A mermaid sitting at (x, y, z), her tail along a. */
  siren(x: number, y: number, z: number, a: number, tail: number, hair: number) {
    const u = cos(a), v = sin(a);
    this.tube(t => [x + u * 1.25 * t, y + v * 1.25 * t, z + 0.28 - 0.55 * sin(t * 2.4) + 0.5 * t * t], t => 0.29 - 0.15 * t, tail, W_SMOOTH, 1);
    this.b(x + u * 1.42, y + v * 1.42, a + Math.PI / 2, 0.36, 0.12, z + 0.3, z + 0.55, tail, W_SMOOTH);
    this.c(x, y, 0.23, z + 0.25, z + 1.0, C_FIG, W_SMOOTH, DOME, 0.1);
    this.c(x, y, 0.2, z + 1.08, z + 1.34, C_FIG, W_SMOOTH, DOME, 0.12);
    this.c(x - u * 0.12, y - v * 0.12, 0.25, z + 0.55, z + 1.42, hair, W_SMOOTH, DOME, 0.14);
  }
  seal(x: number, y: number, z: number, a = this.r() * TAU) {
    const u = cos(a), v = sin(a);
    this.b(x - u * 0.5, y - v * 0.5, a, 0.35, 0.18, z, z + 0.18, C_DOOR, W_SMOOTH, GABLE, 0.1);
    this.c(x, y, 0.36, z, z + 0.3, C_DOOR, W_SMOOTH, DOME, 0.24);
    this.c(x + u * 0.34, y + v * 0.34, 0.2, z, z + 0.66, C_DOOR, W_SMOOTH, DOME, 0.16);
  }
  /** A fish in the air (or in glass), nose along a. */
  fish(x: number, y: number, z: number, a: number, k: number, wall: number) {
    this.b(x, y, a, 0.4 * k, 0.16 * k, z, z + 0.22 * k, wall, W_SMOOTH, GABLE, 0.2 * k);
    this.b(x - cos(a) * 0.52 * k, y - sin(a) * 0.52 * k, a, 0.16 * k, 0.09 * k, z - 0.1 * k, z + 0.5 * k, wall, W_SMOOTH);
  }
  /** A marker cross. */
  cross(x: number, y: number, h: number, wall = C_WOOD) {
    this.b(x, y, 0, 0.12, 0.12, 0, h, wall, W_SMOOTH);
    this.b(x, y, 0, 0.42, 0.11, h * 0.62, h * 0.62 + 0.24, wall, W_SMOOTH);
  }
  /** A great arm out of the deep: up from (x, y), over along a, its tip curled down. */
  arm(x: number, y: number, a: number, reach: number, H: number, r: number, wall = C_FIG) {
    const u = cos(a), v = sin(a), w = this.ab(-0.5, 0.5);
    this.tube(t => { const d = reach * (0.5 - 0.5 * cos(t * 3.1)), q = w * sin(t * 3); return [x + u * d - v * q, y + v * d + u * q, H * sin(0.1 + t * 2.35)]; }, t => r * (1 - 0.72 * t), wall, W_SMOOTH, 1.15);
  }
  /** Pennants on a line from p to q that sags by d. */
  bunting(p: P3, q: P3, d: number, cs: number[], n = 9) {
    const a = atan2(q[1] - p[1], q[0] - p[0]);
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n, z = p[2] + (q[2] - p[2]) * t - d * sin(t * Math.PI);
      this.b(p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, a, 0.2, 0.06, z - 0.42, z, cs[i % cs.length], W_SMOOTH);
    }
  }
  heap(x: number, y: number, z: number, k: number) {
    this.c(x, y, 0.6 * k, 0, z + 0.1 * k, C_GOLD, W_SMOOTH, DOME, 0.5 * k);
    this.c(x + 0.45 * k, y - 0.3 * k, 0.35 * k, 0, z + 0.05 * k, C_GOLD, W_SMOOTH, DOME, 0.3 * k);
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
    const [x1, y1, z1] = at(t1), z0 = at(t0)[2], n = 5, w = half / n;
    this.b(x1, y1, Math.PI / 2, half + 0.25, 0.11, z1, z1 + 0.2, C_WOOD, W_SMOOTH);
    for (let i = 0; i < n; i++) {
      const u = (i + 0.5) / n * 2 - 1, low = z0 + (z1 - z0) * min(0.85, this.r() * torn);
      if (this.r() < torn * 0.2) continue;
      this.b(x1 + 0.28 * (1 - u * u) + 0.14, y1 + u * half, Math.PI / 2, w + 0.02, 0.07, low, z1, i & 1 ? stripe : wall, W_SMOOTH);
    }
  }
  /** A lookout's tub at a mast's point. */
  nest(p: P3) { this.c(p[0], p[1], 0.52, p[2] - 0.1, p[2] + 0.42, C_DOOR, W_PLANK); this.c(p[0], p[1], 0.58, p[2] + 0.42, p[2] + 0.54, C_WOOD, W_SMOOTH); }
  /** Half the hull's beam at x (hull() with the same L and W). */
  beam(x: number, L: number, W: number) { const t = x / L; return W * (t > 0 ? Math.sqrt(max(0.02, 1 - t ** 2.6)) : 1 - 0.2 * t * t); }
  /** Gun ports with gilt frames, both sides. */
  ports(xs: number[], L: number, W: number, z: number, wall = C_GOLD) {
    for (const x of xs) for (const s of [-1, 1]) {
      const y = s * (this.beam(x, L, W) + 0.17);
      this.b(x, y, 0, 0.27, 0.1, z, z + 0.5, wall, W_SMOOTH); this.b(x, y, 0, 0.17, 0.15, z + 0.1, z + 0.4, C_SLIT, W_SMOOTH);
    }
  }
  flag(p: P3, wall: number) { for (let i = 0; i < 3; i++) this.b(p[0] - 0.3 - i * 0.4, p[1] + (i & 1 ? 0.07 : -0.05), 0, 0.21, 0.05, p[2] - 0.6 + i * 0.09, p[2] - i * 0.09, wall, W_SMOOTH); }
}

/** A sea landmark: its colours (by slot) and how it is built. */
interface Sea {
  /** Tiles per unit of the shape. */
  size: number;
  tint?: (r: (n: number) => number) => Record<number, number[]>; 
  build(b: Sculptor): void;
}

const MARVELS: Record<string, Sea> = {
  // A great bronze bell still hanging in the belfry of a drowned church, the broken nave behind it.
  'Drowned Bell': {
    size: 1.4,
    tint: r => ({ [C_GOLD]: [[196, 142, 62], [104, 164, 142]][r(2)], [C_ROOF]: [[52, 110, 124], [132, 72, 66], [82, 84, 132]][r(3)], [C_STONE]: [178, 176, 164], [C_STONE_TOP]: [196, 194, 180] }),
    build(b) {
      const p = b.ab(2.0, 2.3), H = b.ab(6.4, 7.4), broken = b.r() < 0.35, bad = b.int(0, 3);
      b.ox = -0.8;
      b.open(b.b(0, 0, 0, p + 0.9, p + 0.9, 0, 0.3, C_STONE, W_ASHLAR));
      [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([sx, sy], i) => {
        const stub = broken && i === bad;
        b.b(sx * p, sy * p, 0, 0.5, 0.5, 0, stub ? H * 0.5 : H, C_STONE, W_ASHLAR, stub ? RUIN : FLAT);
        b.b(sx * p, sy * p, 0, 0.68, 0.68, 0, 0.9, C_STONE, W_ASHLAR);
        b.b(sx * (p + 0.85), sy * (p + 0.85), 0, 0.4, 0.4, 0, H * b.ab(0.32, 0.46), C_STONE, W_ASHLAR, PYRAMID, 0.8, C_STONE);   // buttresses
        if (!broken) b.b(sx * (p + 0.72), sy * (p + 0.72), 0, 0.24, 0.24, H + 0.35, H + 1.1, C_STONE, W_ASHLAR, PYRAMID, 0.9, C_ROOF);
      });
      for (const s of [-1, 1]) { b.b(0, s * p, 0, p + 0.6, 0.42, H - 0.8, H, C_STONE, W_ASHLAR); b.b(s * p, 0, Math.PI / 2, p + 0.6, 0.42, H - 0.8, H, C_STONE, W_ASHLAR); }
      if (!broken) {
        const T = b.ab(3.6, 4.8);
        b.b(0, 0, 0, p + 1.0, p + 1.0, H, H + 0.35, C_STONE, W_ASHLAR, PYRAMID, T, C_ROOF);
        b.c(0, 0, 0.14, H + T - 0.4, H + T + 1.6, C_GOLD, W_SMOOTH, DOME, 0.2); b.b(0, 0, 0, 0.55, 0.13, H + T + 0.75, H + T + 1.05, C_GOLD, W_SMOOTH);
      } else for (const s of [-1, 1]) b.b(s * p, -s * p, 0, 0.5, 0.5, H, H + b.ab(0.5, 1.4), C_STONE, W_ASHLAR);
      const z = 1.5, k = (H - 3.0) / 3.4;
      b.b(0, 0, 0, p, 0.22, H - 0.7, H - 0.3, C_DOOR, W_SMOOTH);
      b.c(0, 0, 0.24, z - 0.5, z + 0.6, C_DOOR, W_SMOOTH, DOME, 0.1);
      for (const [r, a, c] of [[1.62, 0, 0.35], [1.42, 0.35, 0.9], [1.26, 0.9, 1.6], [1.12, 1.6, 2.4]]) b.c(0, 0, r, z + a * k, z + c * k, C_GOLD, W_SMOOTH);
      b.c(0, 0, 1.0, z + 2.4 * k, z + 2.6 * k, C_GOLD, W_SMOOTH, DOME, 0.75);
      b.c(0, 0, 1.33, z + 0.95 * k, z + 1.2 * k, C_GLOW, W_GLOW);
      b.c(0, 0, 0.3, z + 2.6 * k, H - 0.6, C_DOOR, W_SMOOTH);
      // The nave: its roof just clear of the water, broken off, and the gable of the far end with a lit window.
      for (const s of [-1, 1]) b.b(p + 1.7, s * 1.35, 0, 1.0, 0.24, 0, 1.2, C_STONE, W_ASHLAR, RUIN);
      b.b(p + 1.35, 0, 0, 0.55, 1.75, 0, 1.0, C_STONE, W_ASHLAR, GABLE, 1.7, C_ROOF);
      b.b(p + 2.9, 0, Math.PI / 2, 1.4, 0.26, 0, 2.4, C_STONE, W_ASHLAR, GABLE, 0.6, C_STONE); b.b(p + 2.9, 0, Math.PI / 2, 0.42, 0.34, 0.9, 2.1, C_GLOW, W_GLOW);
      switch (b.int(0, 2)) {
        case 0: b.skiff(-p - 1.7, b.ab(-0.8, 0.8), 1.4); b.figure(-p - 0.2, 0, 0.3, 1, C_BANNER); break;   // someone still comes to ring it
        case 1: for (let i = 0; i < 4; i++) b.cross(-0.9 + i * 1.3, (i & 1 ? 1 : -1) * (p + 1.9), b.ab(0.8, 1.5), C_STONE); break;   // its churchyard
        default: b.seal(p + 0.2, -p - 1.5, 0.1); b.seal(-0.8, p + 1.5, 0.1); b.gull(-p - 0.8, -p - 0.8, 3.3);
      }
      b.rocks(6, p + 1.0, p + 1.7, 1.5); b.foam(14, p + 1.9); b.ox = p + 1.2; b.foam(8, 2.1);
    },
  },
  // A bridge of living coral over open water, branches and fans growing off it, a pearl in a giant's clam.
  'Coral Arch': {
    size: 1.38,
    tint: r => [{ [C_ROOF]: [240, 112, 122], [C_ROOF2]: [250, 164, 84], [C_ROOF3]: [176, 104, 208] }, { [C_ROOF]: [246, 138, 84], [C_ROOF2]: [236, 92, 140], [C_ROOF3]: [84, 178, 190] }, { [C_ROOF]: [206, 96, 178], [C_ROOF2]: [104, 196, 186], [C_ROOF3]: [252, 190, 96] }][r(3)],
    build(b) {
      const w = b.ab(3.0, 3.7), H = b.ab(5.4, 6.8), sk = b.ab(-0.9, 0.9), cs = [C_ROOF, C_ROOF2, C_ROOF3];
      const f = (t: number): P3 => { const a = t * Math.PI; return [-cos(a) * w, sin(a * 2) * sk, sin(a) ** 0.8 * H]; };
      b.tube(f, t => 0.78 + 0.5 * Math.abs(t - 0.5) * 2 + 0.1 * sin(t * 23), C_ROOF, W_CORAL, 1);
      // Lesser arches springing off its legs.
      const m = b.int(1, 2), s0 = b.r() < 0.5 ? 1 : -1;
      for (let i = 0; i < m; i++) { const s = i ? -s0 : s0, q = b.ab(1.7, 2.6) * (i ? -s : s), [x, y] = f(s < 0 ? 0.2 : 0.8), h = H * b.ab(0.5, 0.66); b.tube(t => [x - s * 0.9 * t, y + q * t * 1.1, h * cos(t * 1.57) ** 0.7], t => 0.62 - 0.1 * t, C_ROOF2, W_CORAL, 0.95); }
      for (let i = 0; i < 9; i++) { const t = b.ab(0.1, 0.9), [x, y, z] = f(t); b.coral(x + b.ab(-0.3, 0.3), y + b.ab(-0.5, 0.5), z + 0.6, b.ab(0.8, 1.45), cs[i % 3]); }
      for (const s of [-1, 1]) for (let i = 0; i < 4; i++) b.coral(s * w + b.ab(-1.5, 1.1) * s, b.ab(-1.7, 1.7), 0, b.ab(0.9, 1.8), cs[(i + 1) % 3]);
      for (let i = 0; i < 6; i++) { const [x, y, z] = f(b.ab(0.15, 0.85)); b.c(x, y - 0.8, 0.16, z - 0.2, z + 0.1, C_GLOW, W_GLOW, DOME, 0.1); }
      if (b.r() < 0.6) {   // the clam, open under the arch
        const y = b.ab(-0.6, 0.6);
        b.c(0, y, 1.0, 0, 0.3, C_LIGHT, W_CORAL); b.c(0, y, 0.8, 0, 0.36, C_ROOF3, W_SMOOTH);
        for (let i = -2; i <= 2; i++) b.b(i * 0.4, y + 0.95 - Math.abs(i) * 0.12, 0, 0.21, 0.16, 0, 1.6 - Math.abs(i) * 0.32, C_LIGHT, W_CORAL, PYRAMID, 0.25, C_LIGHT);
        b.c(0, y, 0.42, 0.3, 0.7, C_GLOW, W_GLOW, DOME, 0.4);
      } else for (let i = 0; i < 5; i++) { const t = i / 4 - 0.5; b.fish(t * 3, 0.3 * sin(i * 2), 2.3 - 5.5 * t * t, 0, 1.3, cs[i % 3]); }   // a school leaping through
      for (const s of [-1, 1]) { b.ox = s * w; b.foam(8, 1.7); } b.ox = 0;
    },
  },
  // The bones of something vast: a backbone on high ribs, its horned skull, and those who came too close.
  "Leviathan's Rib": {
    size: 1.35,
    tint: r => ({ [C_LIGHT]: [[232, 224, 200], [214, 206, 190], [226, 214, 176]][r(3)], [C_SLIT]: [40, 30, 44] }),
    build(b) {
      const n = b.int(5, 6), H = b.ab(4.9, 6.2), W = b.ab(1.9, 2.4), miss = b.int(1, n * 2 - 1), tale = b.int(0, 2);
      b.ox = -0.8;
      let k = 0;
      for (let i = 0; i < n; i++) {
        const x = -4.2 + i * 1.25, pr = 0.55 + 0.45 * sin((i + 1) / (n + 0.5) * Math.PI);
        for (const s of [-1, 1]) {
          const cut = k++ === miss ? 0.55 : 1;
          b.tube(t => { const a = t * cut * 1.5; return [x + 0.35 * sin(a), s * W * pr * (0.75 * cos(a) + 0.38 * sin(a * 2)), H * pr * sin(a)]; }, t => 0.29 - 0.06 * t, C_LIGHT, W_SMOOTH, 1.7);
        }
        b.c(x + 0.35, 0, 0.46, H * pr - 0.3, H * pr + 0.2, C_LIGHT, W_SMOOTH, DOME, 0.25);
        b.b(x + 0.35, 0, 0, 0.16, 0.13, H * pr + 0.3, H * pr + 1.1, C_LIGHT, W_SMOOTH, PYRAMID, 0.4);
        if (tale === 1 && i > 0 && i < n - 1) b.lantern(x + 0.35, 0, H * pr - 1.35, 1.1);   // pilgrims' lamps under the spine
      }
      const X = 4.3;   // the skull
      b.c(X - 0.3, 0, 1.35, 0, 1.4, C_LIGHT, W_SMOOTH, DOME, 1.1);
      b.b(X + 1.2, 0, 0, 1.0, 0.82, 0.5, 1.35, C_LIGHT, W_SMOOTH, GABLE, 0.45);
      b.b(X + 1.1, 0, 0, 1.1, 0.74, 0, 0.18, C_LIGHT, W_SMOOTH);
      for (const s of [-1, 1]) {
        b.c(X + 0.55, s * 0.84, 0.36, 1.0, 1.6, C_SLIT, W_SMOOTH, DOME, 0.1);
        for (let i = 0; i < 3; i++) b.c(X + 0.8 + i * 0.5, s * 0.66, 0.14, 0, 0.25, C_LIGHT, W_SMOOTH, CONE, 0.4);
        b.tube(t => [X - 0.6 - 1.6 * t, s * (0.9 + 1.1 * sin(t * 2.4)), 1.8 + 2.7 * t], t => 0.33 - 0.24 * t, C_LIGHT, W_SMOOTH);
      }
      if (tale === 0) {   // the whaler that hunted it: her boat lies in its ribs, her irons in its head
        b.skiff(-1.7, 0.2, 0.25, 0, C_BANNER);
        for (const [x, y, d] of [[X - 0.9, 0.4, -1.5], [X - 0.2, -0.6, -0.7], [X + 0.3, 0.2, 0.6]]) { b.spar([x, y, 1.9], [x + d, y * 2.2, 4.6], 0.1, C_WOOD, 5); b.b(x + d * 1.02, y * 2.2, 0, 0.26, 0.05, 4.0, 4.45, C_BANNER, W_SMOOTH); }
      } else if (tale === 1) { b.figure(X - 2.1, 0, 0, 1.1, C_BANNER); b.lantern(X - 2.1, 0.6, 0.1, 0.8); }
      else { b.gull(X - 0.3, 0, 2.45); b.gull(X + 1.2, 0, 1.7); b.seal(-0.4, -W * 0.5, 0); b.seal(-2.6, W * 0.4, 0); }
      b.rocks(4, 3, 4.4, 0.9); b.foam(16, 5.4, 2.7);
    },
  },
  // A sea-worn light on a crag, its lamp still burning; a stair winds round it, and a wreck shows why it is there.
  'Old Lighthouse': {
    size: 1.4,
    tint: r => ({ [C_BANNER]: [[186, 66, 58], [48, 86, 150], [50, 116, 104], [66, 62, 76]][r(4)], [C_TOWER_ROOF]: [[70, 76, 96], [150, 66, 54]][r(2)], [C_SLIT]: [44, 42, 52] }),
    build(b) {
      const H = b.ab(10, 13), r = b.ab(1.25, 1.5), a0 = b.ab(-1.0, -0.6);
      for (let i = 0; i < 5; i++) { const a = i / 5 * TAU + a0, d = b.ab(1.2, 2.2); b.c(cos(a) * d, sin(a) * d, b.ab(1.4, 2.0), 0, b.ab(0.6, 1.5), C_ROCK, W_ROCK, DOME, b.ab(0.5, 0.9)); }
      b.c(0, 0, r + 0.5, 0, 2.4, C_STONE, W_ASHLAR); b.c(0, 0, r + 0.62, 2.1, 2.4, C_STONE, W_ASHLAR);
      b.c(0, 0, r, 0, H, C_LIGHT, W_LIGHT, CONE, 1.7, C_TOWER_ROOF);
      b.c(0, 0, r + 0.55, H - 1.75, H - 1.4, C_DOOR, W_SMOOTH); b.c(0, 0, r + 0.3, H - 2.05, H - 1.75, C_STONE, W_ASHLAR);
      for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; b.c(cos(a) * (r + 0.45), sin(a) * (r + 0.45), 0.08, H - 1.4, H - 0.8, C_DOOR, W_SMOOTH); }
      b.c(0, 0, 0.1, H + 1.4, H + 2.7, C_DOOR, W_SMOOTH); b.b(0, 0, b.r() * TAU, 0.6, 0.08, H + 2.15, H + 2.45, C_GOLD, W_SMOOTH); b.c(0, 0, 0.2, H + 1.6, H + 1.9, C_GOLD, W_SMOOTH, DOME, 0.1);   // the weather vane
      const n = Math.floor((H - 4.6) / 0.55);
      for (let i = 0; i < n; i++) { const a = a0 + i * 0.44, d = r + 0.3; b.b(cos(a) * d, sin(a) * d, a, 0.36, 0.36, 2.3 + i * 0.55 - 0.15, 2.5 + i * 0.55, C_WOOD, W_SMOOTH); }
      const a = a0 + 2.4, x = cos(a) * 3.0, y = sin(a) * 3.0, sound = b.r() < 0.5;   // the keeper's house, lived in or half fallen in
      b.c(x, y, 1.7, 0, 0.5, C_ROCK, W_ROCK);
      b.b(x, y, a + Math.PI / 2, 1.3, 1.0, 0, 2.3, C_PLASTER, W_HOUSE, sound ? GABLE : RUIN, 1.3, C_ROOF2, 1);
      b.b(x + cos(a + 1.57) * 0.85, y + sin(a + 1.57) * 0.85, a, 0.24, 0.24, 0, sound ? 4.0 : 2.9, C_STONE, W_ASHLAR); 
      const q = a0 + 5;   // the landing stage and her boat
      for (let i = 0; i < 4; i++) { const d = 2.4 + i * 0.7; b.b(cos(q) * d, sin(q) * d, q, 0.37, 0.5, 0, 0.55, C_WOOD, W_PLANK); b.c(cos(q) * d - sin(q) * 0.45, sin(q) * d + cos(q) * 0.45, 0.12, 0, 0.95, C_DOOR, W_SMOOTH); }
      b.skiff(cos(q) * 4.0 + sin(q) * 1.05, sin(q) * 4.0 - cos(q) * 1.05, q); b.lantern(cos(q) * 4.5, sin(q) * 4.5, 0.55, 0.9);
      if (b.r() < 0.55) {   // a bow run up on the rocks one dark night
        b.ox = 2.1; b.hull(2.5, 0.9, -1.5, 2.0, { t0: 0, t1: 1, holes: 0.25 }); b.spar([0.9, 0, 0.6], [0.2, 1.5, 3.2], 0.13, C_WOOD, 5); b.ox = 0;
      } else {   // the old light, its lamp long dead
        const h = b.ab(3.2, 4.2);
        b.c(-0.1, -3.3, 1.3, 0, 0.6, C_ROCK, W_ROCK, DOME, 0.4); b.c(-0.1, -3.3, 0.85, 0, h, C_PLASTER2, W_ASHLAR, RUIN); b.c(-0.1, -3.3, 0.95, h * 0.62, h * 0.66, C_DOOR, W_SMOOTH);
        b.seal(3.0, 0.3, 0.4); b.c(3.0, 0.3, 0.9, 0, 0.35, C_ROCK, W_ROCK, DOME, 0.15); b.gull(-0.1, -3.3, h * 0.95);
      }
      b.rocks(6, 3.4, 4.4, 1.2); b.foam(18, 4.5);
    },
  },
  // Organ pipes of stone climbing in a spiral; the wind plays them, and the sirens sing to it.
  'Singing Reef': {
    size: 1.35,
    tint: r => ({ [C_ROCK]: [[74, 128, 136], [112, 98, 146], [92, 104, 120]][r(3)], [C_ROOF]: [238, 126, 130], [C_ROOF2]: [244, 182, 96], [C_ROOF3]: [120, 206, 190], [C_SLIT]: [22, 26, 40], [C_FIG]: [236, 206, 184], [C_PLASTER2]: [[196, 74, 58], [240, 200, 96], [86, 60, 96]][r(3)] }),
    build(b) {
      const n = b.int(26, 32), H = b.ab(8.5, 11), tw = b.r() < 0.5 ? 1 : -1;
      for (let i = 0; i < n; i++) {
        const a = tw * i * 0.62, d = 0.35 + i * 0.118, h = H * (1 - i / n) ** 1.25 + b.ab(0.5, 1.2), q = b.ab(0.44, 0.56), x = cos(a) * d, y = sin(a) * d, lit = i % 4 === 1;
        b.c(x, y, q, 0, h, C_ROCK, W_SMOOTH);
        b.c(x, y, q + 0.08, h - 0.55, h - 0.28, lit ? C_GOLD : C_ROCK, lit ? W_SMOOTH : W_ROCK);
        b.c(x, y, q * 0.6, h - 0.1, h + 0.04, lit ? C_GLOW : C_SLIT, lit ? W_GLOW : W_SMOOTH);
      }
      const m = b.int(1, 3), s0 = b.r() * TAU;
      for (let i = 0; i < m; i++) {
        const a = s0 + i * 1.5, x = cos(a) * 4.5, y = sin(a) * 4.5, h = b.ab(0.5, 1.2);
        b.c(x, y, 0.85, 0, h, C_ROCK, W_ROCK, DOME, 0.25); b.siren(x, y, h + 0.1, a, i & 1 ? C_ROOF : C_ROOF3, i & 1 ? C_ROOF2 : C_PLASTER2);
        if (!i) { const hx = x - sin(a) * 0.62, hy = y + cos(a) * 0.62; b.b(hx, hy, a, 0.1, 0.1, h, h + 1.7, C_GOLD, W_SMOOTH); b.b(hx + cos(a) * 0.35, hy + sin(a) * 0.35, a, 0.45, 0.1, h + 1.45, h + 1.7, C_GOLD, W_SMOOTH); b.b(hx + cos(a) * 0.7, hy + sin(a) * 0.7, a, 0.1, 0.1, h + 0.75, h + 1.5, C_GOLD, W_SMOOTH); b.b(hx + cos(a) * 0.35, hy + sin(a) * 0.35, a, 0.3, 0.04, h + 0.5, h + 1.45, C_GLOW, W_GLOW); }   // her harp
      }
      for (let i = 0; i < 7; i++) { const a = b.r() * TAU, d = b.ab(3.5, 4.8); b.coral(cos(a) * d, sin(a) * d, 0, b.ab(0.7, 1.4), [C_ROOF, C_ROOF2, C_ROOF3][i % 3]); }
      b.foam(16, 5);
    },
  },
  // Where the whales go: tails of grey stone rising from the sea among skulls and ribs.
  'Whale Graveyard': {
    size: 1.35,
    tint: r => ({ [C_FIG]: [[78, 100, 130], [96, 104, 116], [64, 92, 108]][r(3)], [C_LIGHT]: [230, 222, 202], [C_SLIT]: [38, 34, 46] }),
    build(b) {
      const x0 = -1.4, tale = b.int(0, 2);
      const tail = (x: number, y: number, k: number, H: number, W: number) => {
        b.tube(t => [x + 0.9 * k * sin(t * 1.6), y, H * t], t => (1.05 - 0.65 * t) * k, C_FIG, W_SMOOTH, 0.9);
        for (const s of [-1, 1]) for (const o of [0, 1]) b.tube(t => [x + (0.9 - 0.5 * t + o * 0.35 * (1 - t)) * k, y + s * W * t, H + (0.1 + 1.25 * sin(t * 2.2) - o * 0.3 * (1 - t)) * k], t => (0.48 * (1 - t) ** 0.7 + 0.1) * k, C_FIG, W_SMOOTH, 1.05);
      };
      tail(x0, 0, 1.1, b.ab(5.0, 6.2), b.ab(2.6, 3.2)); tail(-3.4, -0.5, 0.5, b.ab(1.6, 2.3), 1.2);   // and her calf beside her
      const skull = (x: number, y: number, k: number, s: number) => {
        b.c(x, y, 0.95 * k, 0, 0.8 * k, C_LIGHT, W_SMOOTH, DOME, 0.75 * k);
        for (let i = 0; i < 4; i++) b.b(x + s * (0.9 + i * 0.5) * k, y, 0, 0.27 * k, (0.62 - i * 0.12) * k, 0, (0.95 - i * 0.2) * k, C_LIGHT, W_SMOOTH);
        for (const q of [-1, 1]) b.c(x + s * 0.4 * k, y + q * 0.72 * k, 0.24 * k, 0.5 * k, 0.95 * k, C_SLIT, W_SMOOTH);
      };
      const K = b.ab(1.2, 1.5); skull(1.6, -1.9, K, 1); skull(-2.6, 2.4, b.ab(0.7, 0.9), -1);
      for (let i = 0; i < 5; i++) for (const s of [-1, 1]) b.tube(t => [0.2 + i * 0.75, 2.1 + s * 1.15 * cos(t * 1.35), 2.6 * (1 - i * 0.11) * sin(t * 1.35)], () => 0.18, C_LIGHT, W_SMOOTH, 1.7);
      for (let i = 0; i < 6; i++) b.c(-3.4 + i * 0.62, -2.5 - 0.4 * sin(i), 0.32 - i * 0.02, 0, 0.35, C_LIGHT, W_SMOOTH, DOME, 0.15);
      if (tale === 0) for (const [x, y, z] of [[1.6, -1.9, 1.5 * K], [1.25, -2.35, 1.3 * K], [1.2, -1.5, 1.32 * K], [-2.6, 2.4, 1.2]]) { b.c(x, y, 0.14, z - 0.1, z + 0.4, C_PLASTER, W_SMOOTH); b.c(x, y, 0.14, z + 0.4, z + 0.5, C_GLOW, W_GLOW, CONE, 0.4); }   // candles on the bones
      else if (tale === 1) { b.skiff(3.5, 0.2, 1.2, 0, C_BANNER); for (const y of [-1.7, -2.3]) { b.spar([1.4, y, 1.3], [0.4, y * 1.35, 4.4], 0.1, C_WOOD, 5); b.b(0.5, y * 1.33, 0, 0.3, 0.05, 3.6, 4.1, C_BANNER, W_SMOOTH); } }   // the last whaler
      else { b.figure(2.3, 2.1, 0, 1.2, C_GLOW, C_GLOW); b.gull(1.6, -1.9, 1.5 * K); b.fish(3.6, 0.3, 0.7, 2.2, 1.4, C_FIG); }   // the keeper of the place
      b.rocks(5, 3.1, 3.9, 0.9); b.foam(12, 4.7, 4.1); b.ox = x0; b.foam(7, 1.7);
    },
  },
  // A drowned colossus: a crowned sea king to the chest in the water, his trident still raised.
  'Sunken Statue': {
    size: 1.43,
    tint: r => ({ [C_FIG]: [[112, 158, 142], [172, 168, 156], [132, 140, 164]][r(3)], [C_LEAF]: [58, 116, 92], [C_STONE]: [186, 182, 168], [C_BANNER]: [[150, 58, 62], [58, 84, 140]][r(2)] }),
    build(b) {
      const F = C_FIG, P = W_SMOOTH, s = b.r() < 0.5 ? 1 : -1, z = b.ab(0, 0.7), tale = b.int(0, 2);
      b.ox = -s * 0.35;
      b.b(0, 0, 0, 2.2, 1.15, 0, z + 1.7, F, P);
      b.b(0, 1.05, 0, 1.9, 0.3, 0, z + 2.3, C_BANNER, P);   // his cloak
      for (const q of [-1, 1]) { b.c(q * 2.1, 0, 1.05, 0, z + 1.5, F, P, DOME, 0.8); b.c(q * 2.1, 0, 1.13, z + 1.15, z + 1.42, C_GOLD, P); }
      b.c(0, 0, 0.8, z + 1.6, z + 2.6, F, P); b.c(0, 0, 1.0, z + 1.6, z + 1.9, C_GOLD, P);
      b.c(0, -0.1, 1.2, z + 2.4, z + 4.6, F, P, DOME, 1.0);
      b.b(0, -1.28, 0, 0.2, 0.22, z + 3.1, z + 3.75, F, P, PYRAMID, 0.25);
      for (const q of [-1, 1]) { b.b(q * 0.5, -1.16, 0, 0.24, 0.12, z + 3.65, z + 3.9, C_GLOW, W_GLOW); b.b(q * 0.5, -1.2, 0, 0.36, 0.2, z + 3.95, z + 4.15, F, P); }
      for (let i = -3; i <= 3; i++) b.b(i * 0.3, -1.15 + Math.abs(i) * 0.1, 0, 0.16, 0.3, z + 1.1 + Math.abs(i) * 0.32 + b.ab(0, 0.2), z + 3.0, C_STONE_TOP, W_SMOOTH);
      b.c(0, -0.1, 1.3, z + 4.45, z + 4.85, C_GOLD, W_SMOOTH);
      for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; b.c(cos(a) * 1.15, -0.1 + sin(a) * 1.15, 0.2, z + 4.85, z + 5.0, C_GOLD, W_SMOOTH, CONE, i % 2 ? 0.7 : 1.3); }
      b.b(0, -1.32, 0, 0.18, 0.12, z + 4.5, z + 4.8, C_GLOW, W_GLOW);   // the jewel in his crown
      b.tube(t => [s * (2.2 + 1.3 * sin(t * 2)), -0.2 - 0.5 * t, z + 1.4 + 3.9 * t], t => 0.62 - 0.14 * t, F, P, 1);   // the raised arm
      const tx = s * 3.4, ty = -0.75, T = z + 8.2;
      b.c(tx, ty, 0.55, z + 5.0, z + 5.7, F, P, DOME, 0.3);
      b.c(tx, ty, 0.17, z + 2.6, T, C_GOLD, W_SMOOTH);
      b.b(tx, ty, 0, 0.95, 0.17, T, T + 0.28, C_GOLD, W_SMOOTH);
      for (const q of [-1, 0, 1]) b.b(tx + q * 0.8, ty, 0, 0.16, 0.16, T, T + (q ? 1.1 : 1.6), C_GOLD, W_SMOOTH, PYRAMID, 0.6);
      const hx = -s * 3.2, hy = -1.5;   // the other hand, out of the water
      if (tale === 2) { b.c(hx, hy, 0.5, 0, 1.7, F, P, RUIN); b.gull(hx, hy, 1.6); }   // broken off
      else {
        b.c(hx, hy, 0.5, 0, 1.6, F, P); b.c(hx, hy, 0.62, 0.5, 0.8, C_GOLD, P); b.c(hx, hy, 0.85, 1.5, 2.0, F, P);
        for (let i = 0; i < 4; i++) { const a = 0.4 + i * 0.75; b.c(hx + cos(a) * 0.75, hy + sin(a) * 0.75, 0.2, 1.7, 2.7, F, P, DOME, 0.2); }
        if (tale === 0) b.ship(hx, hy, 2.0, -0.4, 1.15);   // a ship that strayed
        else { b.c(hx, hy, 0.55, 2.0, 2.6, C_GLOW, W_GLOW, DOME, 0.55); b.c(hx, hy, 0.62, 2.0, 2.15, C_GOLD, P); }   // the pearl of the deep
      }
      // What stands of his hall.
      for (let i = 0; i < 4; i++) { const x = -2.4 + i * 1.6, h = b.ab(1.4, 3.6); b.c(x, 2.7, 0.36, 0, h, C_STONE, W_ASHLAR, i === 1 || i === 2 ? FLAT : RUIN); b.b(x, 2.7, 0, 0.5, 0.5, 0, 0.35, C_STONE, W_ASHLAR); if (i === 1 || i === 2) b.b(x, 2.7, 0, 0.5, 0.5, h, h + 0.3, C_STONE, W_ASHLAR); }
      for (let i = 0; i < 6; i++) { const x = b.ab(-2.0, 2.0); b.b(x, -1.2, 0, 0.13, 0.09, z + 0.2, z + b.ab(0.9, 1.6), C_LEAF, W_SMOOTH); }
      b.rocks(5, 3.0, 3.8, 1.0); b.foam(16, 4.0, 2.4);
    },
  },
  // A waterspout turned to glass in mid turn, with everything it had picked up still in it.
  'Glass Whirl': {
    size: 1.45,
    tint: r => ({ [C_CRYSTAL]: [[138, 216, 246], [150, 236, 206], [196, 176, 250]][r(3)], [C_GLOW]: [[210, 248, 255], [255, 240, 190]][r(2)], [C_GOLD]: [250, 176, 84] }),
    build(b) {
      const H = b.ab(8, 10.5), turns = b.ab(1.5, 1.9), R = b.ab(2.4, 3.0), tw = b.r() < 0.5 ? 1 : -1, m = b.int(2, 3);
      const coil = (k: number, t: number): P3 => { const a = tw * t * turns * TAU + k / m * TAU, d = 0.45 + R * t ** 1.4; return [cos(a) * d, sin(a) * d, H * t]; };
      for (let k = 0; k < m; k++) b.tube(t => coil(k, t), t => 0.36 + 0.28 * t, C_CRYSTAL, W_CRYSTAL, 1.25);
      for (let i = 0; i < 5; i++) { const e = b.c(0, 0, 0.45 - i * 0.06, H * i * 0.15, H * (i + 1) * 0.15, C_GLOW, W_GLOW, CONE, 0.3); if (i) b.lift(e, H * i * 0.15 * b.sc); }   // (hung, not stood: coils hidden behind a standing pillar are slow to draw)
      for (let i = 0; i < 9; i++) { const [x, y, z] = coil(i % m, 1 - Math.floor(i / m) * 0.055); b.c(x * b.ab(1, 1.2), y * b.ab(1, 1.2), b.ab(0.18, 0.32), z, z + b.ab(0.7, 1.5), C_CRYSTAL, W_CRYSTAL, CONE, 0.6); }   // the crest, thrown up
      // The ship it took, and the fish, fast in the glass.
      const h = b.ab(0.6, 0.72), [sx, sy, sz] = coil(0, h);
      const way = atan2(sy, sx) + tw * 1.57, took = b.int(0, 2);
      if (took === 0) b.ship(sx, sy, sz + 0.35, way, 1.3, C_BANNER);
      else if (took === 1) { b.tube(t => [sx + cos(way) * 2.6 * (t - 0.5), sy + sin(way) * 2.6 * (t - 0.5), sz + 0.7 + 0.5 * sin(t * 3)], t => 0.2 + 0.5 * sin(0.3 + t * 2.5), C_ROCK, W_SMOOTH, 0.75); b.b(sx - cos(way) * 1.5, sy - sin(way) * 1.5, way + 1.57, 0.7, 0.2, sz + 0.75, sz + 1.0, C_ROCK, W_SMOOTH); }   // or a whale
      else { b.skiff(sx, sy, way, sz + 0.45, C_BANNER); b.figure(sx, sy, sz + 0.7, 0.9, C_DOOR, C_LIGHT); const [x, y, z] = coil(0, h - 0.2); b.barrel(x * 1.1, y * 1.1, z + 0.3); }   // or a fisherman
      for (let i = 0; i < 5; i++) { const t = 0.34 + i * 0.12, [x, y, z] = coil(1 + i % (m - 1), t); b.fish(x * 1.12, y * 1.12, z, atan2(y, x) + tw * 1.57, 1.6, C_GOLD); }
      // The swell round its foot, frozen into a ring of leaning shards.
      for (let i = 0; i < 14; i++) { const q = i / 14 * TAU, e = 2.4 + (i % 3) * 0.6; b.c(cos(q) * e, sin(q) * e, b.ab(0.3, 0.5), 0, b.ab(0.3, 1.1), C_CRYSTAL, W_CRYSTAL, CONE, b.ab(0.6, 1.1)); }
      b.foam(12, 2.0); b.foam(16, 4.2);
    },
  },
};

const KRAKEN = [[168, 74, 84], [112, 74, 142], [66, 124, 116]];
const WRECKS: Record<string, Sea> = {
  // A treasure galleon down by the stern, her gilded bird still at the bow and her gold in the open hold.
  'Gilded Gull': {
    size: 1.25,
    tint: r => ({ [C_WOOD]: [156, 108, 62], [C_DOOR]: [112, 62, 40], [C_GOLD]: [246, 200, 80], [C_LIGHT]: [240, 230, 204], [C_SLIT]: [40, 28, 30], [C_FIG]: KRAKEN[r(3)] }),
    build(b) {
      const L = b.ab(4.0, 4.3), W = 1.9;
      b.hull(L, W, -0.6, 2.9, { trim: C_GOLD }); b.ports([0.9, 1.9, 2.8], L, W, 1.15);
      const at = b.mast(-0.4, 0, 0.8, b.ab(8.0, 9.0), -0.8, b.ab(-0.5, 0.5)), fore = b.mast(2.2, 0, 2.0, 5.4, 0.2, 0.3);
      b.sail(at, 0.32, 0.72, 2.1, C_LIGHT, 0.7); b.nest(at(0.8)); b.flag(at(1), C_GOLD); b.sail(fore, 0.4, 0.9, 1.5, C_LIGHT, 0.5);
      b.heap(1.1, 0.2, 2.0, 1.2); b.heap(0.3, -0.4, 1.6, 0.9); b.b(1.8, -0.7, 0.4, 0.42, 0.3, 1.6, 2.6, C_DOOR, W_PLANK, GABLE, 0.2, C_GOLD);
      const x = L + 0.1, z = 3.6;   // the gull, wings spread
      b.tube(t => [x + 0.9 * t, 0, z + 0.5 * t], t => 0.4 - 0.1 * t, C_GOLD, W_SMOOTH);
      b.c(x + 1.05, 0, 0.44, z + 0.5, z + 1.15, C_LIGHT, W_SMOOTH, DOME, 0.38);
      b.b(x + 1.6, 0, 0, 0.32, 0.13, z + 0.75, z + 1.0, C_GOLD, W_SMOOTH);
      for (const s of [-1, 1]) b.tube(t => [x + 0.3 - 0.8 * t, s * (0.3 + 2.8 * t), z + 0.4 + 1.2 * sin(t * 2.7)], t => 0.4 - 0.26 * t, C_GOLD, W_SMOOTH);
      switch (b.int(0, 2)) {
        case 0: b.arm(-1.6, 3.2, -1.5, 2.6, 3.4, 0.55); b.arm(1.0, -3.2, 1.7, 2.4, 4.2, 0.5); b.arm(-2.6, -2.9, 0.9, 1.8, 2.6, 0.45); break;   // what took her
        case 1: b.skiff(0.2, 3.1, 0.2); b.heap(0.2, 3.1, 0.5, 0.6); b.figure(-0.6, 3.0, 0.3, 0.9, C_BANNER); b.lantern(1.1, 3.35, 0.5, 0.7); break;   // salvagers
        default: b.c(-1.6, 3.1, 1.1, 0, 0.12, C_PLASTER2, W_ROCK, DOME, 0.25); b.heap(-1.7, 3.0, 0.25, 0.7); b.barrel(-0.7, 3.5); b.cross(-2.3, 3.4, 1.5); b.gull(1.1, 0.2, 2.75);   // a sandbar grave
      }
      b.foam(18, L, 2.5);
    },
  },
  // A merry little trader run aground beside an anchor three times her height.
  'Merry Anchor': {
    size: 1.3,
    tint: r => ({ [C_BANNER]: [[208, 62, 60], [52, 120, 190], [232, 150, 52]][r(3)], [C_WOOD]: [176, 130, 80], [C_DOOR]: [[66, 122, 130], [150, 60, 52]][r(2)], [C_ROCK]: [92, 98, 112], [C_FIG]: KRAKEN[r(3)] }),
    build(b) {
      const L = b.ab(3.3, 3.7), y0 = -1.1;
      b.hull(L, 1.6, 0.9, 0.8, { y: y0, trim: C_LIGHT, holes: 0.08 });
      b.b(-L * 0.72, y0, 0, L * 0.22, 1.2, 0, 2.5, C_LIGHT, W_HOUSE); b.b(-L * 0.72, y0, 0, L * 0.26, 1.4, 2.5, 2.7, C_DOOR, W_PLANK, GABLE, 0.7, C_DOOR);   // her cabin
      const at = b.mast(0.4, y0, 1.0, b.ab(6.4, 7.4), 0.5, -0.4), m = at(0.97);
      b.sail(at, 0.3, 0.8, 1.8, C_LIGHT, 0.45, C_BANNER); b.nest(at(0.86)); b.flag(at(1), C_BANNER);
      const x = -0.6, y = 2.2, H = b.ab(7.6, 8.8);   // the anchor
      b.c(x, y, 0.42, 0.4, H, C_ROCK, W_SMOOTH);
      b.b(x, y, 0, 1.8, 0.28, H - 1.1, H - 0.6, C_WOOD, W_SMOOTH);
      for (const s of [-1, 1]) b.b(x + s * 1.8, y, 0, 0.16, 0.36, H - 1.2, H - 0.5, C_ROCK, W_SMOOTH);
      b.tube(t => [x + 0.72 * cos(t * TAU), y, H + 0.6 + 0.72 * sin(t * TAU)], () => 0.21, C_ROCK, W_SMOOTH);
      b.tube(t => { const a = Math.PI * (1.08 + 0.84 * t); return [x + 2.5 * cos(a), y, 2.8 + 2.5 * sin(a)]; }, () => 0.4, C_ROCK, W_SMOOTH, 0.9);
      for (const s of [-1, 1]) b.b(x + s * 2.35, y, 0, 0.55, 0.46, 1.8, 2.5, C_ROCK, W_SMOOTH, PYRAMID, 1.3);
      b.tube(t => [x + 0.7 + 1.6 * t, y - 2.3 * t, H + 0.4 - (H - 1.8) * sin(t * 1.57)], () => 0.15, C_ROCK, W_SMOOTH, 1.9);
      b.bunting([x, y, H + 0.2], [m[0], m[1], m[2]], 0.9, [C_BANNER, C_LIGHT, C_GOLD], 9);   // still merry
      switch (b.int(0, 2)) {
        case 0: b.b(1.9, y0, 0, 0.7, 0.7, 1.0, 1.35, C_BANNER, W_SMOOTH, GABLE, 1.1, C_BANNER); b.lantern(2.8, y0, 1.4, 0.7); b.figure(1.0, y0 + 0.6, 1.0, 0.9, C_DOOR); break;   // the crew has moved back in
        case 1: b.barrel(1.6, 2.4); b.barrel(2.3, 1.9); b.barrel(-3.0, 1.6); b.gull(2.3, 1.9, 0.75); b.gull(x - 1.5, y, H - 0.6); b.gull(x + 1.2, y, H - 0.6); break;
        default: b.arm(1.5, 3.3, 3.7, 2.4, 4.6, 0.42); b.arm(-2.6, 3.2, -0.6, 2.2, 3.4, 0.4); b.barrel(2.6, 1.6);   // another would like the anchor
      }
      b.ox = 0; b.oy = y0; b.foam(14, L, 2.1); b.ox = x; b.oy = y; b.foam(8, 2.4, 0.9);
    },
  },
  // Lamps still burn on every mast and rail of her, and no one lights them.
  'Sea Lantern': {
    size: 1.25,
    tint: r => ({ [C_GLOW]: [[255, 206, 110], [140, 246, 206], [255, 156, 120]][r(3)], [C_WOOD]: [116, 98, 86], [C_DOOR]: [62, 74, 82], [C_LIGHT]: [198, 206, 196], [C_FIG]: [70, 84, 112] }),
    build(b) {
      const L = b.ab(4.0, 4.3), W = 1.85, tale = b.int(0, 2);
      b.hull(L, W, 1.9, -0.6);
      b.b(-L * 0.78, 0, 0, L * 0.2, 1.55, 0, 3.0, C_WOOD, W_HOUSE, FLAT); b.b(-L * 0.82, 0, 0, L * 0.16, 1.3, 3.0, 4.5, C_WOOD, W_HOUSE, FLAT);
      b.b(-L * 0.78, 0, 0, L * 0.22, 1.68, 3.0, 3.18, C_DOOR, W_SMOOTH);
      for (const s of [-1, 1]) { b.b(-L * 0.82, s * 1.25, 0, L * 0.17, 0.13, 4.5, 5.0, C_DOOR, W_SMOOTH); b.lantern(-L * 0.95, s * 1.15, 5.0, 1.15); }
      b.lantern(-L * 0.9, 0, 4.7, 2.7);
      [[-1.0, 7.9, 0.3], [1.5, 6.2, 0.7]].forEach(([x, H, l]) => {
        const at = b.mast(x, 0, 0.5, H, l, b.ab(-0.5, 0.5)), [tx, ty, tz] = at(1);
        b.lantern(tx, ty, tz, 1.7);
        const [yx, yy, yz] = at(0.74);
        b.b(yx, yy, Math.PI / 2, 2.1, 0.13, yz, yz + 0.2, C_WOOD, W_SMOOTH);
        for (const q of [-1.9, -0.95, 0.95, 1.9]) { const d = b.ab(0.5, 1.3); b.c(yx, yy + q, 0.06, yz - d, yz, C_DOOR, W_SMOOTH); b.lantern(yx, yy + q, yz - d - 0.85, 0.95); }
      });
      if (tale === 0) { b.figure(-1.9, 0, 1.8, 1.2, C_LIGHT, C_GLOW); b.tube(t => [-1.3, 0.55 * cos(t * TAU), 2.6 + 0.55 * sin(t * TAU)], () => 0.12, C_DOOR, W_SMOOTH, 1.4); }   // someone at the wheel
      if (tale === 1) {   // the great fish that follows her lights, with one of its own
        const x = -0.4, y = 3.2;
        b.c(x, y, 1.05, 0, 0.7, C_FIG, W_SMOOTH, DOME, 0.95); b.c(x - 0.9, y, 0.7, 0, 0.5, C_FIG, W_SMOOTH, DOME, 0.6); b.b(x - 1.75, y, 0, 0.35, 0.14, 0, 1.4, C_FIG, W_SMOOTH);
        b.b(x + 0.8, y, 0, 0.35, 0.8, 0, 0.3, C_FIG, W_SMOOTH); for (let i = -2; i <= 2; i++) b.c(x + 1.0, y + i * 0.3, 0.12, 0.25, 0.35, C_LIGHT, W_SMOOTH, CONE, 0.4);
        for (const s of [-1, 1]) b.c(x + 0.62, y + s * 0.62, 0.2, 0.9, 1.25, C_GLOW, W_GLOW, DOME, 0.1);
        b.tube(t => [x + 0.2 + 1.7 * t, y, 1.5 + 1.4 * sin(t * 2.3)], () => 0.11, C_FIG, W_SMOOTH, 1.8); b.c(x + 1.95, y, 0.26, 2.05, 2.4, C_GLOW, W_GLOW, DOME, 0.22);
      } else for (let i = 0; i < 6; i++) { const a = b.ab(0.5, 2.6) * (i & 1 ? 1 : -1), d = b.ab(3.0, 3.7), x = cos(a) * d * 1.1, y = sin(a) * d; if (Math.abs(y) < 2.4) continue; b.c(x, y, 0.38, 0, 0.14, C_WOOD, W_PLANK); b.lantern(x, y, 0.14, 0.8); }   // lamps set adrift
      b.foam(18, L, 2.5);
    },
  },
  // Broken in two: the bow reared up on a rock, the stern settling, and two who still reach for each other.
  'Last Promise': {
    size: 1.28,
    tint: () => ({ [C_WOOD]: [148, 122, 98], [C_DOOR]: [92, 74, 66], [C_LIGHT]: [234, 230, 220], [C_BANNER]: [150, 60, 84], [C_FIG]: [214, 200, 186], [C_ROOF3]: [60, 70, 100] }),
    build(b) {
      const g = b.ab(0.4, 0.65), L = 3.5;
      b.ox = -g; b.hull(L, 1.9, 1.6, 0.6, { t0: -1, t1: -0.08, holes: 0.2 });
      b.b(-2.8, 0, 0, 0.75, 1.5, 0, 3.9, C_DOOR, W_HOUSE, RUIN);
      const at = b.mast(-1.4, 0, 0.8, b.ab(7.0, 8.2), -1.1, 0.5);
      b.sail(at, 0.35, 0.78, 2.0, C_LIGHT, 0.6); b.flag(at(1), C_BANNER);
      b.figure(-0.6, 0, 1.0, 1.15, C_ROOF3); b.lantern(-0.35, 0.55, 1.1, 0.7);
      b.ox = g; b.hull(L, 1.8, -2.6, 4.7, { t0: 0.12, t1: 1, holes: 0.2 }); b.ports([1.6, 2.4], L, 1.8, 1.0, C_WOOD);
      b.tube(t => [3.5 + 1.8 * t, 0, 5.2 + 1.9 * t], () => 0.18, C_WOOD, W_SMOOTH, 1.3);
      b.mast(1.9, 0, 2.2, 3.4, 0.9, -0.3);
      b.figure(0.8, 0, 0.9, 1.1, C_LIGHT); b.b(0.8, 0, 0, 0.5, 0.5, 0, 0.95, C_WOOD, W_PLANK); b.lantern(0.6, -0.5, 1.0, 0.7);
      b.ox = 0;
      for (let i = 0; i < 5; i++) b.b(b.ab(-1.2, 1.4), b.ab(2.2, 3.0) * (i & 1 ? 1 : -1), b.r() * 3, b.ab(0.5, 1.0), 0.16, 0, 0.18, C_WOOD, W_PLANK);
      if (b.r() < 0.5) {   // the ring, risen out of the deep between them
        const y = 2.7; b.tube(t => [0.95 * cos(t * TAU), y, 1.05 + 0.95 * sin(t * TAU)], () => 0.17, C_GOLD, W_SMOOTH, 1.1); b.b(0, y, 0, 0.26, 0.26, 2.1, 2.45, C_GLOW, W_GLOW, PYRAMID, 0.35, C_GLOW);
      } else {   // a stone for them, wreathed and lit
        b.c(0, 2.9, 0.9, 0, 0.35, C_ROCK, W_ROCK, DOME, 0.15); b.b(0, 2.9, 0, 0.5, 0.22, 0, 1.7, C_STONE, W_GLYPH, GABLE, 0.3, C_STONE); b.c(0, 2.55, 0.34, 0.8, 1.05, C_BANNER, W_LEAF, DOME, 0.1);
        for (const s of [-1, 1]) { b.c(s * 0.7, 2.6, 0.13, 0.3, 0.7, C_PLASTER, W_SMOOTH); b.c(s * 0.7, 2.6, 0.13, 0.7, 0.8, C_GLOW, W_GLOW, CONE, 0.35); }
      }
      b.c(g + 2.0, 0.9, 1.3, 0, 1.1, C_ROCK, W_ROCK, DOME, 0.9); b.c(g + 2.5, -0.8, 1.1, 0, 0.9, C_ROCK, W_ROCK, DOME, 0.8);
      b.foam(20, 4.3, 2.5);
    },
  },
  // A paddle steamer of brass and copper, a dolphin leaping from her bow.
  'Brass Dolphin': {
    size: 1.28,
    tint: r => ({ [C_GOLD]: [214, 160, 70], [C_DOOR]: [[150, 92, 58], [84, 142, 126]][r(2)], [C_WOOD]: [146, 118, 92], [C_ROOF]: [188, 58, 50], [C_SLIT]: [44, 38, 40], [C_FIG]: [96, 132, 160] }),
    build(b) {
      const L = b.ab(3.9, 4.2), W = 1.55;
      b.hull(L, W, 1.0, 0.3, { trim: C_GOLD, pat: W_SMOOTH, holes: 0.05 });
      b.b(-0.9, 0, 0, 1.6, 1.05, 0, 2.5, C_LIGHT, W_HOUSE); b.b(-0.9, 0, 0, 1.85, 1.25, 2.5, 2.7, C_GOLD, W_SMOOTH);
      b.b(0.05, 0, 0, 0.6, 0.75, 2.7, 4.0, C_LIGHT, W_HOUSE, PYRAMID, 0.8, C_ROOF); b.c(0.05, 0, 0.13, 4.6, 5.3, C_GOLD, W_SMOOTH, DOME, 0.15);   // the pilot house
      for (const [x, h] of [[-2.1, 6.4], [-1.1, 7.0]]) { b.c(x, 0, 0.44, 2.7, h, C_SLIT, W_SMOOTH); b.c(x, 0, 0.5, h - 1.5, h - 0.8, C_ROOF, W_SMOOTH); b.c(x, 0, 0.62, h, h + 0.35, C_GOLD, W_SMOOTH); }
      for (const s of [-1, 1]) {   // the wheels: a rim, eight blades, a hub
        const y = s * 2.1, X = 0.7, R = 1.75, Z = 1.1;
        b.tube(t => [X + R * cos(t * TAU), y, Z + R * sin(t * TAU)], () => 0.18, C_GOLD, W_SMOOTH, 1.2);
        for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; for (const d of [0.62, 1.2]) { const z = Z + d * sin(a); if (z > 0) b.b(X + d * cos(a), y, 0, 0.27, 0.28, max(0, z - 0.27), z + 0.27, C_ROOF, W_SMOOTH); } }
        b.c(X, y, 0.36, Z - 0.36, Z + 0.36, C_GOLD, W_SMOOTH);
      }
      const leap = (x: number, y: number, z: number, k: number, wall: number) => {
        const j = (t: number): P3 => [x + 2.5 * k * t, y, z + 2.6 * k * sin(0.35 + t * 2.3)];
        b.tube(j, t => (0.16 + 0.5 * sin(0.25 + t * 2.5)) * k, wall, W_SMOOTH, 0.75);
        const [hx, , hz] = j(1), [fx, , fz] = j(0.5), [tx, , tz] = j(0);
        b.b(hx + 0.35 * k, y, 0, 0.35 * k, 0.14 * k, hz - 0.3 * k, hz - 0.08 * k, wall, W_SMOOTH);
        b.b(fx - 0.2 * k, y, 0, 0.3 * k, 0.1 * k, fz + 0.4 * k, fz + 1.05 * k, wall, W_SMOOTH, PYRAMID, 0.3 * k);
        for (const s of [-1, 1]) { b.b(tx - 0.1 * k, y + s * 0.45 * k, 0, 0.2 * k, 0.42 * k, tz - 0.12 * k, tz + 0.12 * k, wall, W_SMOOTH); if (k > 0.8) b.b(fx + 0.3 * k, y + s * 0.75 * k, 0.6 * s, 0.22 * k, 0.38 * k, fz - 0.35 * k, fz - 0.15 * k, wall, W_SMOOTH); }
      };
      leap(L - 0.6, 0, 0.7, 1.15, C_GOLD); b.c(L - 0.55, 0, 0.26, 0, 1.7, C_GOLD, W_SMOOTH);   // on its bracket
      switch (b.int(0, 2)) {
        case 0: leap(-3.0, 3.1, -0.5, 0.6, C_FIG); leap(-1.9, -3.2, -0.6, 0.6, C_FIG); break;   // the living ones keep her company
        case 1: b.c(-2.0, 2.8, 0.85, 0, 0.9, C_GOLD, W_SMOOTH, DOME, 0.8); b.c(-2.0, 2.8, 0.93, 0.15, 0.4, C_ROOF, W_SMOOTH); b.c(-1.3, 2.8, 0.3, 0.55, 1.1, C_GLOW, W_GLOW); b.spar([-2.0, 2.8, 1.6], [-1.5, 1.3, 2.6], 0.1, C_SLIT, 5); break;   // a diving bell at work
        default: for (const [x, y, k] of [[-2.0, 3.0, 1], [-0.9, -3.1, 0.75]]) { b.c(x, y, 0.8 * k, 0, 0.45 * k, C_GOLD, W_SMOOTH); b.c(x, y, 0.3 * k, 0, 0.6 * k, C_SLIT, W_SMOOTH); for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; b.b(x + cos(a) * 0.88 * k, y + sin(a) * 0.88 * k, a, 0.17 * k, 0.17 * k, 0, 0.45 * k, C_GOLD, W_SMOOTH); } }   // her gears
      }
      b.foam(18, L, 2.8);
    },
  },
  // A grey three-master in black rags, hung with weed: a widow still waiting.
  'Grey Widow': {
    size: 1.25,
    tint: r => ({ [C_WOOD]: [128, 130, 138], [C_DOOR]: [84, 86, 98], [C_SLIT]: [44, 40, 56], [C_LIGHT]: [214, 220, 226], [C_GLOW]: [[150, 236, 220], [190, 160, 255]][r(2)], [C_LEAF]: [70, 104, 92], [C_FIG]: [120, 116, 140] }),
    build(b) {
      const L = b.ab(4.0, 4.25), W = 1.8, list = b.ab(-1.1, 1.1), tale = b.int(0, 2);
      b.hull(L, W, 1.7, 1.0, { side: C_DOOR, trim: C_SLIT, holes: 0.2 }); b.ports([-1.6, -0.4, 0.8, 2.0], L, W, 0.7, C_SLIT);
      b.b(-L * 0.78, 0, 0, L * 0.18, 1.45, 0, 3.9, C_DOOR, W_HOUSE); b.b(-L * 0.78, 0, 0, L * 0.21, 1.6, 3.9, 4.1, C_SLIT, W_SMOOTH); b.lantern(-L * 0.93, 0, 4.1, 1.4);
      [[-2.1, 6.4], [-0.1, 9.2], [2.0, 7.4]].forEach(([x, H], i) => {
        const at = b.mast(x, 0, 1, H, -0.3, list, C_DOOR);
        b.sail(at, 0.52, 0.86, 1.4, C_SLIT, 0.9); b.sail(at, 0.16, 0.5, 2.0, C_SLIT, 0.9);
        if (i === 1) { b.nest(at(0.92)); b.flag(at(1.02), C_SLIT); }
      });
      const X = L + 0.35;   // the widow at the bow: a veiled figure with a cold lamp
      b.c(X, 0, 0.5, 1.4, 3.2, C_LIGHT, W_SMOOTH, CONE, 0.9); b.c(X, 0, 0.32, 3.5, 3.9, C_LIGHT, W_SMOOTH, DOME, 0.3); b.b(X - 0.25, 0, 0, 0.16, 0.36, 2.2, 3.9, C_SLIT, W_SMOOTH);
      b.lantern(X + 0.7, 0, 2.4, 1.1);
      for (let i = 0; i < 8; i++) { const x = b.ab(-L * 0.8, L * 0.5); b.b(x, (i % 2 ? 1 : -1) * (b.beam(x, L, W) + 0.22), 0, 0.14, 0.1, 0, b.ab(0.7, 1.9), C_LEAF, W_SMOOTH); }
      if (tale === 0) for (const [x, y] of [[-1.2, 0.8], [0.9, -0.7], [2.8, 0.3]]) { b.figure(x, y, 1.4, 1.0, C_LIGHT, C_GLOW); b.lantern(x + 0.45, y, 1.9, 0.6); }   // her crew
      else if (tale === 1) for (let i = 0; i < 6; i++) { const x = -2.3 + i * 0.85, y = (i & 1 ? 1 : -1) * b.ab(2.9, 3.4); b.cross(x, y, b.ab(1.1, 1.8), C_DOOR); if (i % 3 === 0) b.lantern(x + 0.55, y, 0, 0.6); }   // everyone she has buried
      else { b.arm(-1.7, 3.1, -1.4, 2.6, 4.0, 0.5); b.arm(1.4, 3.0, -1.9, 2.3, 3.2, 0.42); b.arm(0.3, -3.1, 1.3, 2.4, 4.6, 0.5); }   // what will not let her go
      b.foam(20, L + 0.3, 2.4);
    },
  },
};

const SAND = { [C_ROCK]: [150, 142, 130], [C_LEAF]: [74, 158, 74] };
const ISLES: Record<string, Sea> = {
  // Nests on stacks of rock, white with gulls, a bridge of stone between them.
  "Gull's Rest": {
    size: 1.35,
    tint: () => ({ ...SAND, [C_ROCK]: [168, 164, 156], [C_GOLD]: [240, 170, 60] }),
    build(b) {
      const h = b.ab(4.6, 6.0), k = b.ab(2.6, 3.4);
      b.c(0, 0, 1.35, 0, h * 0.5, C_ROCK, W_ROCK); b.c(0.3, 0.1, 0.98, 0, h, C_ROCK, W_ROCK); b.c(0.1, -0.1, 1.15, 0, h * 0.75, C_ROCK, W_ROCK);
      b.c(-1.9, 0.9, 0.85, 0, k, C_ROCK, W_ROCK); b.c(1.1, -1.2, 0.75, 0, h * 0.3, C_ROCK, W_ROCK); b.c(-1.9, 0.9, 1.05, 0, k * 0.5, C_ROCK, W_ROCK);
      b.b(-1.1, 0.5, -0.44, 0.9, 0.42, k - 0.55, k - 0.05, C_ROCK, W_ROCK);   // the bridge
      const nest = (x: number, y: number, z: number, q: number) => { b.c(x, y, q, z, z + 0.3, C_WOOD, W_BARK); b.c(x, y, q * 0.7, z + 0.2, z + 0.34, C_DOOR, W_BARK); for (const s of [-1, 1]) b.c(x + s * q * 0.32, y - q * 0.25, 0.17, z + 0.3, z + 0.5, C_LIGHT, W_SMOOTH, DOME, 0.18); };
      nest(0.3, 0.1, h, 0.85); nest(-1.9, 0.9, k, 0.7); nest(1.1, -1.2, h * 0.3, 0.6);
      // The mother of them all, as big as a horse.
      const z = h + 0.35, a = b.r() * TAU, u = cos(a), v = sin(a);
      b.b(0.3, 0.1, a, 0.62, 0.36, z, z + 0.65, C_LIGHT, W_SMOOTH, GABLE, 0.25); b.c(0.3 + u * 0.55, 0.1 + v * 0.55, 0.3, z + 0.4, z + 1.15, C_LIGHT, W_SMOOTH, DOME, 0.28); b.b(0.3 + u * 0.98, 0.1 + v * 0.98, a, 0.22, 0.11, z + 0.82, z + 1.02, C_GOLD, W_SMOOTH);
      for (const s of [-1, 1]) b.b(0.3 - v * 0.42 * s - u * 0.15, 0.1 + u * 0.42 * s - v * 0.15, a, 0.6, 0.1, z + 0.2, z + 0.62, C_ROCK, W_SMOOTH);
      for (const [x, y, q] of [[-1.9, 0.4, k], [-0.9, -0.7, h * 0.5], [-1.9, -1.2, 0], [0.6, -2.2, 0], [1.9, 1.2, 2.6]]) b.gull(x, y, q);
      b.c(1.9, 1.2, 0.16, 0, 2.6, C_WOOD, W_BARK);
      if (b.r() < 0.5) { b.heap(-0.4, -1.9, 0.1, 0.55); b.b(-1.0, -2.1, 0.5, 0.36, 0.26, 0, 0.4, C_DOOR, W_PLANK, GABLE, 0.18, C_GOLD); }   // shiny things they have picked up
      else { b.skiff(0.4, 2.2, 0.4); b.gull(0.4, 2.2, 0.44); }
    },
  },
  // A stone turtle as big as a hall, asleep with a garden and a shrine on her back, her young round her.
  'Turtle Isle': {
    size: 1.35,
    tint: () => ({ ...SAND, [C_FIG]: [118, 160, 104], [C_ROOF]: [86, 112, 72], [C_ROOF2]: [128, 140, 84], [C_ROOF3]: [190, 72, 60] }),
    build(b) {
      b.c(0, 0, 2.1, 0, 0.7, C_ROOF2, W_SMOOTH); b.c(0, 0, 1.9, 0, 0.8, C_ROOF, W_SMOOTH, DOME, 1.6);
      for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; b.c(cos(a) * 1.15, sin(a) * 1.15, 0.55, 0, 2.1, C_ROOF2, W_SMOOTH, DOME, 0.15); }
      b.c(0, 0, 0.72, 0, 2.5, C_ROOF2, W_SMOOTH, DOME, 0.15);
      b.tube(t => [1.8 + 1.0 * t, 0, 0.5 + 0.65 * t], t => 0.45 + 0.18 * t, C_FIG, W_SMOOTH);
      for (const s of [-1, 1]) {
        b.b(3.1, s * 0.46, 0, 0.16, 0.12, 1.3, 1.44, C_SLIT, W_SMOOTH);   // eyes shut
        b.tube(t => [1.1 - 0.5 * t, s * (1.5 + 1.3 * t), 0.35 - 0.1 * t], t => 0.48 - 0.2 * t, C_FIG, W_SMOOTH);
        b.tube(t => [-1.3 - 0.8 * t, s * (1.2 + 0.7 * t), 0.3], t => 0.38 - 0.15 * t, C_FIG, W_SMOOTH);
      }
      b.c(-2.1, 0, 0.24, 0, 0.3, C_FIG, W_SMOOTH, CONE, 0.35);
      if (b.r() < 0.5) {   // a shrine at the top of the shell
        for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) b.b(x * 0.42, y * 0.42, 0, 0.09, 0.09, 2.5, 3.7, C_ROOF3, W_SMOOTH);
        b.b(0, 0, 0, 0.75, 0.75, 3.7, 3.85, C_ROOF3, W_SMOOTH, PYRAMID, 0.8, C_ROOF3); b.b(0, 0, 0, 0.24, 0.24, 2.6, 3.2, C_GLOW, W_GLOW);
        b.palm(-1.2, 0.8, 4.0, 0.9, 2.5);
      } else { b.palm(-0.3, 0.2, 4.6, 0.8); b.palm(0.7, -0.6, 3.6, 0.8, -0.8); }
      const n = b.int(2, 4);
      for (let i = 0; i < n; i++) {   // hatchlings
        const x = 1.6 + i * 0.35, y = (i & 1 ? 1 : -1) * (2.3 - i * 0.05), a = i & 1 ? 0.6 : -0.6;
        b.c(x, y, 0.32, 0, 0.18, C_ROOF, W_SMOOTH, DOME, 0.24); b.c(x + cos(a) * 0.38, y + sin(a) * 0.38, 0.13, 0, 0.26, C_FIG, W_SMOOTH, DOME, 0.1);
      }
    },
  },
  // Two palms, one hut, one castaway's fire, and the raft that is nearly ready.
  'Lonely Key': {
    size: 1.3,
    tint: () => ({ ...SAND, [C_BANNER]: [204, 84, 66] }),
    build(b) {
      b.palm(0, 1.1, b.ab(6.0, 7.4), 1.7); b.palm(-1.7, 1.5, b.ab(3.8, 4.8), 1.0, 2.6);
      b.b(1.5, -0.4, 0.3, 1.05, 0.85, 0, 1.4, C_WOOD, W_PLANK, GABLE, 1.2, C_LEAF); b.b(1.5, -0.4, 0.3, 0.26, 0.92, 0, 1.0, C_DOOR, W_SMOOTH);
      for (let i = 0; i < 5; i++) { const a = i / 5 * TAU; b.c(-1.4 + cos(a) * 0.45, -0.9 + sin(a) * 0.45, 0.19, 0, 0.17, C_ROCK, W_ROCK, DOME, 0.1); }
      b.c(-1.4, -0.9, 0.28, 0, 0.4, C_GLOW, W_GLOW, CONE, 0.75); b.figure(-0.55, -0.75, 0, 0.8, C_BANNER);
      b.c(-0.3, -2.0, 0.12, 0, 3.4, C_WOOD, W_BARK); b.flag([-0.3, -2.0, 3.4], C_LIGHT);
      for (let i = 0; i < 6; i++) b.c(2.6, 0.8 + i * 0.24, 0.09, 0, 0.8, C_WOOD, W_BARK);   // the days he has counted
      if (b.r() < 0.5) {   // the raft
        for (let i = -2; i <= 2; i++) b.b(1.4, -2.3 + i * 0.27, 0, 0.95, 0.12, 0, 0.26, C_WOOD, W_BARK);
        b.c(1.4, -2.3, 0.1, 0.2, 2.6, C_WOOD, W_BARK); b.b(1.48, -2.3, Math.PI / 2, 0.6, 0.06, 1.0, 2.3, C_LIGHT, W_SMOOTH); b.barrel(0.8, -2.2, 0.26);
      } else {   // the lookout he keeps
        for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) b.c(1.7 + x * 0.42, -2.1 + y * 0.42, 0.1, 0, 2.6, C_WOOD, W_BARK);
        b.b(1.7, -2.1, 0, 0.7, 0.7, 2.6, 2.78, C_WOOD, W_PLANK); b.b(1.7, -2.1, 0, 0.75, 0.75, 3.7, 3.8, C_LEAF, W_LEAF, PYRAMID, 0.6, C_LEAF); for (const s of [-1, 1]) b.c(1.7 + s * 0.55, -2.1 + s * 0.55, 0.08, 2.78, 3.7, C_WOOD, W_BARK);
      }
    },
  },
  // A ring of palms round a glowing pool, and what it was dug for.
  'Palm Atoll': {
    size: 1.3,
    tint: () => ({ ...SAND, [C_GLOW]: [120, 232, 226], [C_STONE]: [134, 132, 124], [C_STONE_TOP]: [150, 148, 138] }),
    build(b) {
      const n = b.int(4, 6), a0 = b.r() * TAU;
      for (let i = 0; i < n; i++) { const a = a0 + i / n * TAU; b.palm(cos(a) * 2.0, sin(a) * 2.0, b.ab(3.8, 6.2), 0.9, a); }
      b.open(b.c(0, 0, 1.2, 0, 0.12, C_LIGHT, W_SMOOTH)); b.open(b.c(0, 0, 0.98, 0, 0.16, C_GLOW, W_GLOW));
      if (b.r() < 0.5) {   // a long-faced idol looking into the water
        b.b(0, 1.35, 0, 0.62, 0.42, 0, 2.9, C_STONE, W_ROCK); b.b(0, 1.3, 0, 0.72, 0.5, 2.1, 2.45, C_STONE, W_ROCK); b.b(0, 0.9, 0, 0.17, 0.2, 1.2, 2.1, C_STONE, W_SMOOTH);
        for (const s of [-1, 1]) b.b(s * 0.34, 0.92, 0, 0.17, 0.07, 1.8, 2.06, C_GLOW, W_GLOW);
        b.b(0, 0.92, 0, 0.36, 0.08, 0.7, 0.88, C_SLIT, W_SMOOTH); b.c(0, 1.35, 0.62, 2.9, 3.3, C_ROOF2, W_ROCK);
      } else {   // a clam with a pearl of light
        b.c(0, 0, 0.62, 0.1, 0.36, C_LIGHT, W_CORAL); for (let i = -2; i <= 2; i++) b.b(i * 0.27, 0.62 - Math.abs(i) * 0.08, 0, 0.15, 0.12, 0.1, 1.35 - Math.abs(i) * 0.24, C_LIGHT, W_CORAL); b.c(0, 0, 0.28, 0.36, 0.6, C_PLASTER, W_SMOOTH, DOME, 0.28);
      }
      for (let i = 0; i < 3; i++) { const a = a0 + (i + 0.5) / 3 * TAU; b.c(cos(a) * 1.55, sin(a) * 1.55, 0.09, 0, 1.3, C_WOOD, W_BARK); b.c(cos(a) * 1.55, sin(a) * 1.55, 0.2, 1.3, 1.45, C_GLOW, W_GLOW, CONE, 0.45); }
    },
  },
  // Kegs and crates under a black flag, a lookout on stilts, a boat turned over the best of it.
  "Smuggler's Cay": {
    size: 1.3,
    tint: () => ({ ...SAND, [C_BANNER]: [36, 34, 44], [C_WOOD]: [150, 106, 64] }),
    build(b) {
      for (const [x, y, z] of [[0, 0, 0], [1.0, 0.2, 0], [0.4, 0.95, 0], [0.45, 0.35, 0.8]]) { b.b(x, y, 0.2, 0.43, 0.43, z, z + 0.8, C_WOOD, W_PLANK); b.b(x, y, 0.2, 0.47, 0.47, z + 0.33, z + 0.45, C_DOOR, W_SMOOTH); }
      for (const [x, y] of [[-0.9, 0.5], [-1.0, -0.4], [1.9, -0.5]]) { b.c(x, y, 0.38, 0, 0.9, C_DOOR, W_PLANK); b.c(x, y, 0.42, 0.25, 0.36, C_ROCK, W_SMOOTH); b.c(x, y, 0.42, 0.62, 0.73, C_ROCK, W_SMOOTH); }
      for (let i = 0; i < 7; i++) { const t = (i - 3) / 3.5; b.b(-0.2 + t * 1.7, -1.8, 0, 0.27, 0.75 * Math.sqrt(1 - t * t * 0.9), 0, 0.2, C_DOOR, W_PLANK, GABLE, 0.75 * Math.sqrt(1 - t * t * 0.8), C_DOOR); }
      // The lookout: four legs, a floor, a thatch, the flag over it.
      const X = 1.5, Y = 1.9, F = b.ab(3.2, 4.2);
      for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) b.b(X + x * 0.62, Y + y * 0.62, 0, 0.1, 0.1, 0, F + 1.5, C_WOOD, W_BARK);
      b.b(X, Y, 0, 0.9, 0.9, F, F + 0.2, C_WOOD, W_PLANK); for (const s of [-1, 1]) { b.b(X + s * 0.82, Y, Math.PI / 2, 0.85, 0.07, F + 0.2, F + 0.6, C_DOOR, W_PLANK); }
      b.b(X, Y, 0, 1.0, 1.0, F + 1.5, F + 1.62, C_LEAF, W_LEAF, PYRAMID, 0.9, C_LEAF); b.lantern(X, Y, F + 0.2, 0.9);
      b.c(X, Y, 0.1, F + 2.2, F + 4.0, C_WOOD, W_BARK); b.flag([X, Y, F + 4.0], C_BANNER); b.b(X - 0.7, Y, 0, 0.18, 0.09, F + 3.55, F + 3.8, C_LIGHT, W_SMOOTH);
      for (let i = 0; i < 6; i++) b.b(X - 0.72, Y, Math.PI / 2, 0.3, 0.05, 0.4 + i * F / 6.5, 0.52 + i * F / 6.5, C_WOOD, W_SMOOTH);
      b.b(-1.7, 1.6, 0.4, 0.55, 0.4, 0, 0.55, C_DOOR, W_PLANK, GABLE, 0.25, C_GOLD); b.heap(-1.2, 2.2, 0, 0.55);
      b.lantern(0.45, 0.35, 1.6, 0.8);
      if (b.r() < 0.5) { b.b(-2.2, -0.9, 2.6, 0.75, 0.24, 0.4, 0.82, C_SLIT, W_SMOOTH); for (const s of [-1, 1]) b.c(-2.2 + s * 0.14, -0.9 + s * 0.26, 0.28, 0, 0.5, C_WOOD, W_PLANK); for (let i = 0; i < 3; i++) b.c(-1.5 + i * 0.3, -1.1, 0.16, 0, 0.12, C_SLIT, W_SMOOTH, DOME, 0.15); }   // a gun for the excisemen
      else { b.c(-2.0, -0.6, 0.95, 0, 1.7, C_ROCK, W_ROCK, DOME, 0.7); b.c(-1.5, -1.0, 0.7, 0, 0.9, C_ROCK, W_ROCK, DOME, 0.5); b.b(-1.98, -0.0, 0, 0.4, 0.42, 0, 1.25, C_SLIT, W_SMOOTH); b.figure(-2.2, 0.75, 0, 0.85, C_BANNER); }   // the hole they keep it in
    },
  },
  // A crag with a warning bell on a frame; the waves ring it, too late for one.
  'Bell Rock': {
    size: 1.35,
    tint: () => ({ ...SAND, [C_ROCK]: [108, 112, 126], [C_STONE]: [122, 126, 140], [C_STONE_TOP]: [140, 144, 158], [C_GOLD]: [208, 156, 68] }),
    build(b) {
      const h = b.ab(1.9, 2.8);
      b.c(0, 0, 1.75, 0, h, C_ROCK, W_ROCK); b.c(-1.5, 0.8, 1.0, 0, h * 0.65, C_ROCK, W_ROCK, DOME, 0.4); b.c(1.5, -0.9, 0.9, 0, h * 0.5, C_ROCK, W_ROCK, DOME, 0.5); b.c(0.9, 1.3, 0.8, 0, h * 0.75, C_ROCK, W_ROCK, DOME, 0.3);
      for (const s of [-1, 1]) for (const q of [-1, 1]) for (let i = 0; i < 6; i++) b.b(s * (1.25 - i * 0.06), q * (0.75 - i * 0.12), 0, 0.14, 0.14, h + i * 0.6, h + i * 0.6 + 0.62, C_WOOD, W_SMOOTH);
      const T = h + 3.55;
      b.b(0, 0, 0, 1.4, 0.2, T - 0.3, T, C_WOOD, W_SMOOTH, FLAT); b.b(0, 0, 0, 1.75, 0.9, T, T + 0.12, C_DOOR, W_PLANK, GABLE, 1.0, C_DOOR); b.c(0, 0, 0.1, T + 0.8, T + 1.9, C_GOLD, W_SMOOTH); b.b(0.1, 0, 0, 0.42, 0.08, T + 1.4, T + 1.65, C_GOLD, W_SMOOTH);
      b.c(0, 0, 0.88, h + 1.05, h + 1.35, C_GOLD, W_SMOOTH); b.c(0, 0, 0.72, h + 1.35, h + 2.3, C_GOLD, W_SMOOTH); b.c(0, 0, 0.6, h + 2.3, h + 2.6, C_GOLD, W_SMOOTH, DOME, 0.4);
      b.c(0, 0, 0.17, h + 0.65, h + 1.15, C_DOOR, W_SMOOTH, DOME, 0.1); b.c(0, 0, 0.13, h + 2.9, T - 0.2, C_DOOR, W_SMOOTH); b.c(0, 0, 0.77, h + 1.75, h + 1.95, C_DOOR, W_SMOOTH);
      const n = Math.ceil(h / 0.4);   // steps cut in the crag
      for (let i = 0; i < n; i++) b.b(0, -1.75 - (n - 1 - i) * 0.3, Math.PI / 2, 0.17, 0.5, 0, (i + 1) * h / n, C_STONE, W_ASHLAR);
      if (b.r() < 0.5) { b.ox = -2.0; b.oy = -1.6; b.hull(1.6, 0.6, -1.0, 1.7, { t0: 0.05, t1: 1, holes: 0.2 }); b.spar([0.6, 0, 0.5], [0, 0.7, 2.6], 0.12, C_WOOD, 5); b.ox = b.oy = 0; b.barrel(-1.8, -0.6); }   // the one that heard it too late
      else { b.seal(-1.5, 0.8, h * 0.65 + 0.35, 2.4); b.seal(-2.2, -0.9, 0, 3.4); b.seal(1.5, -0.9, h * 0.5 + 0.45, -0.5); b.gull(0.9, 1.3, h * 0.75 + 0.25); }
    },
  },
  // A crescent moon of pale stone above a stair, in a ring of standing stones.
  'Moon Isle': {
    size: 1.35,
    tint: () => ({ ...SAND, [C_FIG]: [226, 230, 246], [C_GLOW]: [202, 220, 255], [C_STONE]: [148, 152, 176], [C_STONE_TOP]: [168, 172, 196] }),
    build(b) {
      const R = b.ab(1.9, 2.3), z = R + 1.8, full = b.r() < 0.5;
      b.c(0, 0, 1.5, 0, 0.4, C_STONE, W_ASHLAR); b.c(0, 0, 1.1, 0, 0.8, C_STONE, W_ASHLAR); b.c(0, 0, 0.65, 0, 1.75, C_STONE, W_GLYPH);
      b.tube(t => { const a = -Math.PI / 2 - 0.35 + (t - 0.5) * 4.5; return [cos(a) * R, 0, z + sin(a) * R]; }, t => 0.14 + 0.6 * sin(t * Math.PI), C_FIG, W_SMOOTH, 0.9);
      b.c(0.35, 0, 0.42, z + 0.0, z + 0.55, C_GLOW, W_GLOW, DOME, 0.4); b.b(0.35, 0, 0, 0.72, 0.09, z + 0.18, z + 0.36, C_GLOW, W_GLOW); b.b(0.35, 0, 0, 0.09, 0.09, z - 0.45, z + 1.35, C_GLOW, W_GLOW);   // the star in its arms
      const n = 6, at = (i: number) => i / n * TAU + 0.5, H = b.ab(2.0, 2.5);
      for (let i = 0; i < n; i++) {
        const a = at(i), x = cos(a) * 2.45, y = sin(a) * 2.45, lintel = i % 2 === 0 && (full || i < 2);
        for (const s of [-1, 1]) { if (!lintel && s > 0) continue; const o = lintel ? s * 0.55 : 0; b.b(x - sin(a) * o, y + cos(a) * o, a + 1.57, lintel ? 0.25 : 0.42, 0.26, 0, lintel ? H : b.ab(1.1, 2.4), C_STONE, i % 2 ? W_GLYPH : W_ASHLAR, !lintel && b.r() < 0.4 ? RUIN : FLAT); }
        if (lintel) b.b(x, y, a + 1.57, 0.95, 0.3, H, H + 0.42, C_STONE, W_ASHLAR);
        else { b.c(x * 0.76, y * 0.76, 0.2, 0, 0.5, C_STONE, W_ASHLAR); b.c(x * 0.76, y * 0.76, 0.18, 0.5, 0.6, C_GLOW, W_GLOW, CONE, 0.4); }
      }
      if (b.r() < 0.5) { b.figure(0.9, -1.35, 0.4, 0.9, C_FIG); b.figure(-0.9, -1.35, 0.4, 0.9, C_FIG); }   // those who keep the nights
      else for (let i = 0; i < 5; i++) b.c(-1.0 + i * 0.5, -1.75, 0.2, 0, 0.12, i < 3 ? C_FIG : C_GLOW, i < 3 ? W_SMOOTH : W_GLOW, DOME, 0.12 * (i + 1) / 2);   // the phases, in stones
    },
  },
  // A giant crab of red stone, claws up, and what it is guarding.
  'Crab Key': {
    size: 1.35,
    tint: r => ({ ...SAND, [C_ROOF]: [[222, 88, 62], [82, 126, 190], [232, 142, 62]][r(3)], [C_ROOF3]: [[250, 156, 110], [140, 190, 236], [250, 200, 120]][r(3)] }),
    build(b) {
      b.c(0.5, 0, 1.3, 0.55, 1.25, C_ROOF, W_SMOOTH, DOME, 0.8); b.c(-0.5, 0, 1.3, 0.55, 1.25, C_ROOF, W_SMOOTH, DOME, 0.8); b.c(0, 0, 1.25, 0.35, 1.35, C_ROOF, W_SMOOTH, DOME, 0.85);
      for (const [x, y] of [[-0.75, 0.2], [0, 0.45], [0.75, 0.2], [0.4, -0.35], [-0.4, -0.35]]) b.c(x, y, 0.2, 1.7, 2.1, C_ROOF3, W_SMOOTH, DOME, 0.16);   // barnacled
      const big = b.r() < 0.5 ? 1 : -1, tale = b.int(0, 2);
      for (const s of [-1, 1]) {
        for (let i = 0; i < 3; i++) b.tube(t => [s * (1.3 + 1.4 * t), 0.2 + i * 0.6 * (0.6 + t), 0.8 + 1.2 * sin(t * 2.6) - 0.7 * t], t => 0.25 - 0.09 * t, C_ROOF, W_SMOOTH, 1.25);
        b.tube(t => [s * (1.4 + 0.6 * sin(t * 2.4)), -0.7 - 0.8 * t, 0.9 + 1.6 * t], () => 0.3, C_ROOF, W_SMOOTH);
        const k = s === big ? 1.45 : 1.0, X = s * 1.8, Y = -1.6;
        b.c(X, Y, 0.58 * k, 2.3, 3.1, C_ROOF, W_SMOOTH, DOME, 0.3);
        b.tube(t => [X + s * (0.45 - 0.35 * t) * k, Y, 3.0 + 1.4 * k * t], t => (0.32 - 0.2 * t) * k, C_ROOF, W_SMOOTH);
        b.tube(t => [X - s * (0.42 - 0.2 * t) * k, Y, 3.0 + 1.0 * k * t], t => (0.26 - 0.16 * t) * k, C_ROOF3, W_SMOOTH);
        b.c(s * 0.45, -1.0, 0.11, 1.4, 2.4, C_ROOF, W_SMOOTH); b.c(s * 0.45, -1.0, 0.24, 2.35, 2.55, C_LIGHT, W_SMOOTH, DOME, 0.2); b.c(s * 0.45, -1.13, 0.14, 2.42, 2.6, C_SLIT, W_SMOOTH, DOME, 0.1);
      }
      if (tale === 0) { b.b(0, -1.9, 0, 0.6, 0.42, 0, 0.6, C_DOOR, W_PLANK, GABLE, 0.3, C_GOLD); b.heap(0.8, -2.0, 0, 0.5); b.heap(-0.8, -1.9, 0, 0.45); }   // its hoard
      else if (tale === 1) b.ship(-big * 1.8, -1.6, 3.55, 0.3, 0.8);   // a boat it has picked up
      else for (let i = 0; i < 4; i++) { const x = -1.2 + i * 0.8, y = -2.2 + 0.3 * (i & 1); b.c(x, y, 0.27, 0.08, 0.24, C_ROOF, W_SMOOTH, DOME, 0.14); for (const s of [-1, 1]) b.c(x + s * 0.3, y - 0.16, 0.12, 0, 0.36, C_ROOF, W_SMOOTH, DOME, 0.1); }   // its young
    },
  },
  // A pagoda of lanterns behind a red gate, and strings of lights.
  'Lantern Isle': {
    size: 1.4,
    tint: r => ({ ...SAND, [C_GLOW]: [255, 204, 110], [C_ROOF]: [[182, 62, 56], [58, 116, 116], [98, 74, 148]][r(3)], [C_ROOF3]: [206, 70, 54] }),
    build(b) {
      b.b(0, 0, 0, 1.35, 1.35, 0, 0.35, C_STONE, W_ASHLAR); b.b(0, 0, 0, 1.05, 1.05, 0, 0.7, C_STONE, W_ASHLAR); b.c(0, 0, 0.55, 0, 1.9, C_STONE, W_ASHLAR);
      const m = b.int(3, 4), top = 1.9 + m * 1.55;
      for (let i = 0; i < m; i++) { const z = 1.9 + i * 1.55, k = 1.1 - i * 0.17; b.b(0, 0, 0, 0.62 * k, 0.62 * k, z, z + 0.95, C_GLOW, W_GLOW); for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { b.b(x * 0.66 * k, y * 0.66 * k, 0, 0.1, 0.1, z, z + 0.95, C_STONE, W_ASHLAR); if (i === 0) b.c(x * 1.2 * k, y * 1.2 * k, 0.14, z + 0.5, z + 0.8, C_GLOW, W_GLOW, DOME, 0.1); } b.b(0, 0, 0, 1.35 * k, 1.35 * k, z + 0.95, z + 1.07, C_ROOF, W_SMOOTH, PYRAMID, 0.78, C_ROOF); }
      b.c(0, 0, 0.13, top - 0.4, top + 1.0, C_GOLD, W_SMOOTH, DOME, 0.15); b.c(0, 0, 0.25, top + 0.2, top + 0.45, C_GOLD, W_SMOOTH, DOME, 0.12);
      const n = 5, off = Math.PI / 2;
      for (let i = 0; i < n; i++) {
        const a = off + i / n * TAU, x = cos(a) * 2.5, y = sin(a) * 2.5, H = 3.0;
        b.c(x, y, 0.13, 0, H, C_WOOD, W_BARK); b.lantern(x, y, H, 0.7);
        for (const t of [0.25, 0.5, 0.75]) { const q = a + TAU / n * t, d = 2.5 * (1 - 0.18 * sin(t * Math.PI)), z = H - 0.35 - 0.6 * sin(t * Math.PI); b.c(cos(q) * d, sin(q) * d, 0.23, z - 0.4, z, i % 2 ? C_GLOW : C_ROOF, i % 2 ? W_GLOW : W_SMOOTH, DOME, 0.1); }
      }
      for (const s of [-1, 1]) { b.c(s * 0.85, -2.55, 0.15, 0, 2.6, C_ROOF3, W_SMOOTH); b.c(s * 0.85, -2.55, 0.22, 0, 0.3, C_STONE, W_ASHLAR); }   // the gate
      b.b(0, -2.55, 0, 1.05, 0.11, 1.95, 2.15, C_ROOF3, W_SMOOTH); b.b(0, -2.55, 0, 1.4, 0.2, 2.6, 2.85, C_ROOF3, W_SMOOTH); b.b(0, -2.55, 0, 1.55, 0.26, 2.85, 2.98, C_SLIT, W_SMOOTH);
      if (b.r() < 0.5) for (let i = 0; i < 4; i++) { const a = -0.6 + i * 0.55, x = cos(a) * 1.9, y = sin(a) * 1.9; b.b(x, y, a, 0.32, 0.2, 0, 0.16, C_WOOD, W_PLANK); b.c(x, y, 0.15, 0.16, 0.4, C_GLOW, W_GLOW, CONE, 0.2); }   // little boats of light, for the lost
      else for (const s of [-1, 1]) { b.b(s * 1.5, -1.75, 0, 0.3, 0.34, 0, 0.45, C_STONE, W_ASHLAR); b.c(s * 1.5, -1.75, 0.26, 0.4, 0.95, C_STONE, W_SMOOTH, DOME, 0.1); b.c(s * 1.5, -1.95, 0.22, 0.9, 1.2, C_STONE, W_SMOOTH, DOME, 0.15); for (const q of [-1, 1]) b.c(s * 1.5 + q * 0.14, -1.9, 0.08, 1.2, 1.35, C_STONE, W_SMOOTH, CONE, 0.15); }   // a pair of stone cats
    },
  },
  // A mermaid of stone on her rock, a great comb of coral behind her, and what the sea gives her.
  "Mermaid's Comb": {
    size: 1.35,
    tint: r => ({ ...SAND, [C_FIG]: [232, 214, 198], [C_ROOF]: [[70, 168, 160], [112, 120, 206], [208, 104, 150]][r(3)], [C_ROOF2]: [[206, 88, 66], [236, 190, 96], [92, 66, 58]][r(3)], [C_PLASTER2]: [244, 150, 140] }),
    build(b) {
      b.c(0, 0, 1.4, 0, 1.0, C_ROCK, W_ROCK, DOME, 0.5); b.c(1.1, 0.5, 0.9, 0, 0.7, C_ROCK, W_ROCK, DOME, 0.4); b.c(-1.0, -0.6, 0.8, 0, 0.5, C_ROCK, W_ROCK, DOME, 0.3);
      b.tube(t => [0.2 + 1.9 * t, -0.3 - 0.7 * sin(t * 2.6), 1.75 - 1.1 * sin(t * 1.9) + 0.9 * t * t], t => 0.52 - 0.3 * t, C_ROOF, W_SMOOTH, 0.7);   // her tail
      for (const s of [-1, 1]) b.tube(t => [2.1 + 0.5 * t, -0.7 + s * 0.75 * t, 1.65 + 0.6 * t], t => 0.25 - 0.08 * t, C_ROOF, W_SMOOTH);
      b.tube(t => [0.1 - 0.15 * t, -0.25, 1.8 + 1.1 * t], t => 0.4 - 0.02 * t, C_FIG, W_SMOOTH, 0.7);
      b.c(-0.05, -0.25, 0.44, 2.35, 2.62, C_PLASTER2, W_CORAL);
      b.c(-0.08, -0.25, 0.17, 3.0, 3.35, C_FIG, W_SMOOTH); b.c(-0.08, -0.28, 0.36, 3.3, 3.75, C_FIG, W_SMOOTH, DOME, 0.3);
      b.tube(t => [-0.15 - 0.15 * t, 0.12 + 0.2 * sin(t * 3), 3.95 - 2.1 * t], t => 0.42 - 0.12 * t, C_ROOF2, W_SMOOTH, 0.7);   // her hair
      b.c(-0.08, -0.22, 0.4, 3.85, 4.0, C_GOLD, W_SMOOTH); for (let i = 0; i < 5; i++) { const a = i / 5 * TAU; b.c(-0.08 + cos(a) * 0.32, -0.22 + sin(a) * 0.32, 0.09, 4.0, 4.05, C_GOLD, W_SMOOTH, CONE, 0.35); }   // her crown
      b.tube(t => [-0.35 - 0.7 * sin(t * 3), -0.4 - 0.2 * t, 2.8 + 1.0 * t], () => 0.14, C_FIG, W_SMOOTH);
      b.tube(t => [0.25 + 0.6 * t, -0.35 - 0.2 * t, 2.75 + 0.3 * t], () => 0.14, C_FIG, W_SMOOTH);
      b.c(0.95, -0.6, 0.08, 2.8, 3.4, C_GOLD, W_SMOOTH); b.b(0.95, -0.6, 0, 0.34, 0.08, 3.3, 4.0, C_GOLD, W_SMOOTH); b.b(0.95, -0.6, 0, 0.24, 0.12, 3.4, 3.9, C_GLOW, W_GLOW);   // her glass
      for (let i = 0; i < 9; i++) b.c(-2.0 + i * 0.5, 1.9, 0.19, 0, 2.3 + 2.4 * sin((i + 0.5) / 9 * Math.PI), C_PLASTER2, W_CORAL, CONE, 0.6);
      b.b(0, 1.9, 0, 2.3, 0.34, 0, 1.0, C_PLASTER2, W_CORAL); for (let i = -2; i <= 2; i++) b.c(i * 0.85, 1.55, 0.17, 0.55, 0.8, C_LIGHT, W_SMOOTH, DOME, 0.1);
      switch (b.int(0, 2)) {
        case 0: b.c(-1.7, -1.6, 0.6, 0, 0.3, C_ROCK, W_ROCK, DOME, 0.2); b.siren(-1.7, -1.6, 0.45, -1.2, C_PLASTER2, C_ROOF2); break;   // her sister
        case 1: b.b(-1.7, -1.4, 0.5, 0.42, 0.3, 0, 0.45, C_DOOR, W_PLANK, GABLE, 0.2, C_GOLD); b.heap(-1.1, -2.0, 0, 0.5); b.c(0.5, -2.0, 0.24, 0, 0.2, C_LIGHT, W_SMOOTH, DOME, 0.22); break;   // drowned men's gifts
        default: b.seal(-1.7, -1.5, 0, 0.6); b.seal(0.2, -2.1, 0, 1.6); b.coral(2.0, 1.0, 0, 1, C_PLASTER2);
      }
    },
  },
};

// The hold of a sea guardian: a black crag with fire in its throat, held in the arms of something below.
const LAIR: Sea = {
  size: 1.4,
  tint: r => ({ [C_ROCK]: [66, 58, 78], [C_FIG]: [[142, 72, 126], [60, 122, 118], [168, 72, 62]][r(3)], [C_GLOW]: [255, 96, 64], [C_MOSS]: [70, 96, 84], [C_DOOR]: [84, 62, 50] }),
  build(b) {
    const H = b.ab(6.5, 8.5);
    b.c(0, 0, 1.75, 0, H * 0.45, C_ROCK, W_BASALT); b.c(0.2, 0.2, 1.2, 0, H * 0.72, C_ROCK, W_BASALT, CONE, 0.4); b.c(0.2, 0.2, 0.85, 0, H * 0.87, C_ROCK, W_BASALT, CONE, 0.35); b.c(0.2, 0.2, 0.5, 0, H, C_ROCK, W_BASALT, CONE, H * 0.16);
    for (let i = 0; i < 6; i++) { const a = i / 6 * TAU + 0.5; const x = cos(a) * 1.6, y = sin(a) * 1.6, q = b.ab(0.55, 0.85), h = H * b.ab(0.25, 0.55), t = b.ab(1.4, 2.6); b.c(x, y, q, 0, h, C_ROCK, W_BASALT, CONE, 0.35); b.c(x, y, q * 0.68, 0, h + t * 0.45, C_ROCK, W_BASALT, CONE, 0.3); b.c(x, y, q * 0.38, 0, h + t * 0.75, C_ROCK, W_BASALT, CONE, t * 0.3); }
    // The mouth: fire between two rows of teeth, two eyes over it, horns over those.
    b.b(0, -1.95, 0, 0.9, 0.34, 0, 2.3, C_GLOW, W_GLOW);
    for (let i = -2; i <= 2; i++) { b.c(i * 0.42, -2.4, 0.18, 0, 0.4, C_LIGHT, W_SMOOTH, CONE, 0.65); if (i & 1) b.c(i * 0.42, -2.25, 0.15, 1.75, 2.45, C_LIGHT, W_SMOOTH); }
    b.b(0, -1.7, 0, 1.2, 0.36, 0, 2.9, C_ROCK, W_BASALT);
    for (const s of [-1, 1]) { b.b(s * 0.6, -1.7, 0, 0.28, 0.26, 2.9, 3.25, C_GLOW, W_GLOW); b.tube(t => [s * (1.0 + 1.1 * sin(t * 2.2)), -1.1 - 0.5 * t, 3.0 + 2.6 * t], t => 0.36 - 0.27 * t, C_LIGHT, W_SMOOTH); }
    const n = b.int(4, 5), a0 = b.r() * TAU, held = b.int(0, n - 1);
    for (let i = 0; i < n; i++) {
      const a = a0 + i / n * TAU, T = i === held ? 5.6 : b.ab(3.6, 6.2), cu = (i % 2 ? 1 : -1) * b.ab(0.5, 0.9);
      const f = (t: number): P3 => { const d = 3.7 + 0.8 * sin(t * 3) - 2.0 * t * t, q = a + cu * t * t; return [cos(q) * d, sin(q) * d, T * sin(t * 2.0)]; };
      b.tube(f, t => 0.66 - 0.48 * t, C_FIG, W_SMOOTH, 1.3);
      if (i === held) { const [x, y, z] = f(0.82); b.ship(x, y, z + 0.1, a + 1.2, 1.25, C_BANNER); }   // the last ship that came
    }
    // Masts of the ones before her.
    for (let i = 0; i < 3; i++) { const a = a0 + 0.45 + i * 2.1, x = cos(a) * 3.2, y = sin(a) * 3.2, h = b.ab(2.4, 3.8); b.spar([x, y, 0], [x + b.ab(-0.6, 0.6), y + b.ab(-0.6, 0.6), h], 0.15, C_DOOR, 5); b.b(x, y, a, 0.7, 0.09, h * 0.62, h * 0.62 + 0.2, C_DOOR, W_SMOOTH); }
    for (let i = 0; i < 3; i++) { const x = -1.3 + i * 1.3; b.c(x, -2.9, 0.3, 0, 0.3, C_LIGHT, W_SMOOTH, DOME, 0.25); b.b(x, -3.15, 0, 0.17, 0.1, 0.1, 0.3, C_ROCK, W_SMOOTH); }   // skulls on the sill
    b.rocks(5, 3.2, 4.4, 1.3, C_ROCK, W_BASALT); b.foam(16, 4.8);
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

/** An isle's sculpture stands this far from the isle's spot (tiles): its own reach and room to walk between. */
const ISLE_OFF = 5.4;
/** Build sea landmark `s` with the kit (structures.ts landmarkLayout). */
function buildSea(k: LmKit, s: LandmarkSpec) {
  const land = seaOnLand(s.sea!), b = new Sculptor(k, s, land);
  if (land) {
    // Beside the spot, on the beach: the nearest place round it with dry ground under most of it.
    let best = -1, at = [ISLE_OFF, 0];
    for (let i = 0; i < 24; i++) {
      const a = i / 12 * TAU, d = i < 12 ? ISLE_OFF : ISLE_OFF + 1.4, x = cos(a) * d, y = sin(a) * d;
      let n = 0;
      for (let v = -3; v <= 3; v++) for (let u = -3; u <= 3; u++) if (k.walkable(b.px(x + u, y + v), b.py(x + u, y + v))) n++;
      if (n > best) { best = n; at = [x, y]; }
    }
    k.ground(b.px(at[0], at[1]), b.py(at[0], at[1]), 2);
    [b.atX, b.atY] = at;
  }
  b.sc = ALL[s.sea!].size;
  ALL[s.sea!].build(b);
}
