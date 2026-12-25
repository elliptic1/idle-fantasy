// The scenes of six land landmarks (Todd 2026-12-24: "make all the landmarks castles towns bigger and better
// with more interesting details"): the lighthouse, the drowned temple, the obelisk, the statue, the ice monolith
// and the smoking altar. Each is a great centre piece in several builds, with a seeded pick of extras round it (a
// keeper's cottage, a jetty, sphinxes, a fallen head, frozen warriors, lava basins ...), so two of a kind differ
// in what they have, not only in size. landmark3d.ts calls these from its BUILD table.
//
// Local frame: the landmark's own (LmB), its front toward -y, where the path leads in. In an import cycle with
// structures.ts: its constants are read inside functions only.
import type { LmB } from './landmark3d';
import type { LandmarkSpec } from './landmarks';
import {
  C_BARK, C_CRYSTAL, C_DEEP, C_DOOR, C_FIG, C_GLOW, C_GOLD, C_LEAF, C_LIGHT, C_PLASTER, C_ROCK, C_ROOF, C_ROOF2, C_SLIT, C_SNOW, C_STONE, C_STONE_TOP,
  C_TOWER_ROOF, C_WATER, C_WOOD, C_BANNER, CONE, CRENEL, CYL, DOME, FLAT, GABLE, PYRAMID, RUIN, W_ASHLAR, W_BASALT, W_CORAL, W_CRYSTAL, W_GLOW,
  W_GLYPH, W_HOUSE, W_LEAF, W_PLANK, W_RELIEF, W_ROCK, W_SMOOTH, W_WATER, type Elem,
} from './structures';

const TAU = Math.PI * 2, { sin, cos, min, max, hypot, atan2 } = Math;
/** True tiles per tile of ground altitude, as the renderers draw it (structures.ts structTop). */
const ALT_K = 0.42;

/**
 * A group of solids built round a middle of its own (x, y, turned by a). A core group always stands, on the
 * landmark's common ground. An outlying one (r > 0, its footprint) stands only where it keeps off the others
 * and its first solid finds open ground; the rest then share that solid's ground, so nothing comes apart on a slope.
 */
export class Group {
  /** False once an outlying group found no room: nothing more of it is built. */
  ok = true;
  private base = NaN;
  private readonly c: number; private readonly s: number;
  constructor(readonly b: LmB, readonly x = 0, readonly y = 0, readonly a = 0, readonly r = 0, readonly steep = 2) {
    this.c = cos(a); this.s = sin(a);
    if (r > 0 && !b.free(x, y, r, 0.3)) this.ok = false;
  }
  gx(x: number, y: number) { return this.x + x * this.c - y * this.s; }
  gy(x: number, y: number) { return this.y + x * this.s + y * this.c; }
  private put(e: Elem, z0: number) {
    if (z0 > 0) this.b.lift(e, z0); else if (e.h + e.rh <= 0.6) e.open = true;
    if (!this.r) { this.b.coreE(e); return e; }
    if (!this.ok) return e;
    const k = this.b.k;
    if (this.base !== this.base) {
      if (!(this.ok = k.decor(e, this.steep))) return e;
      this.base = e.base;
      this.b.foot.push(this.x, this.y, this.r);
    } else if (z0 > 0 && k.join) { k.join(e); e.base = this.base; }
    else if (k.decor(e, 9)) {
      // On lower ground than the first: its foot reaches down there, its top stays level with the rest.
      if (z0 <= 0 && e.base < this.base) e.h += (this.base - e.base) * ALT_K; else e.base = this.base;
    }
    return e;
  }
  /** A box from z0 to z1, its length along the group's angle a. */
  box(x: number, y: number, a: number, hl: number, hw: number, z0: number, z1: number, wall: number, pat: number, roof = FLAT, rh = 0, roofc = wall, side = 0) {
    return this.put(this.b.box(this.gx(x, y), this.gy(x, y), a + this.a, hl, hw, z1, roof, rh, wall, roofc, pat, side), z0);
  }
  /** An upright cylinder from z0 to z1. */
  cyl(x: number, y: number, r: number, z0: number, z1: number, wall: number, pat: number, roof = FLAT, rh = 0, roofc = wall) {
    return this.put(this.b.cyl(this.gx(x, y), this.gy(x, y), r, z1, roof, rh, wall, roofc, pat), z0);
  }
}

/** The centre piece's group; `r` its solid footprint, which everything outlying keeps off. */
const centre = (b: LmB, r: number) => { b.foot.push(0, 0, r); return new Group(b); };
/** n different extras of the list, in a seeded order. */
function extras(b: LmB, n: number, list: (() => void)[]) {
  const l = list.slice();
  for (let i = 0; i < n && l.length; i++) l.splice(b.int(0, l.length - 1), 1)[0]();
}
/** Try an outlying group at a few seeded spots between radius r0 and r1, clear of the path in; null if none fits. */
function spot(b: LmB, r: number, r0: number, r1: number, face = 0, steep = 2): Group | null {
  for (let t = 0; t < 8; t++) {
    // From a little right of the path round to a little left of it.
    const a = -Math.PI / 2 + b.ab(0.35, TAU - 0.35), d = b.ab(r0, r1), x = cos(a) * d, y = sin(a) * d;
    // Turned to face the middle (its front, -y, inward), or out over the path like the monument itself.
    const g = new Group(b, x, y, face ? b.ab(-0.5, 0.5) : a - Math.PI / 2, r, steep);
    const u = b.px(x, y), v = b.py(x, y);
    if (g.ok && b.k.walkable(u, v)) return g;
  }
  return null;
}
/** Flames of height h standing on z: nested, so that it is their upright faces, which glow at night (a cone's slope does not). */
function flames(g: Group, x: number, y: number, r: number, z: number, h: number) {
  g.cyl(x, y, r, 0, z + h * 0.38, C_GLOW, W_GLOW); g.cyl(x + r * 0.12, y, r * 0.68, 0, z + h * 0.68, C_GLOW, W_GLOW); g.cyl(x, y, r * 0.36, 0, z + h * 0.9, C_GLOW, W_GLOW, CONE, h * 0.2);
}
/** A fire on a pillar whose top is at z (it stands, the flame out of its middle: nothing hangs, so it is quick to draw). */
function fire(g: Group, x: number, y: number, z: number, r = 0.45) {
  g.cyl(x, y, r, 0, z, C_STONE, W_ASHLAR);
  flames(g, x, y, r * 0.78, z, r * 2.6);
}

// ---- figures -------------------------------------------------------------------------------------------
interface FigOpts { pose: number; head: number; robe?: boolean; wall?: number; pat?: number; metal?: number; eyes?: number; cape?: boolean }
/** Poses: a torch held high, a great sword planted, a staff, spear and shield, a globe on both hands; -1 arms down. */
const TORCH = 0, SWORD = 1, STAFF = 2, SPEAR = 3, GLOBE = 4;
/** A standing figure F tall with its feet at (x, y, z), looking toward -y. It stands on a solid plinth or slab wider than itself. */
function figure(g: Group, x: number, y: number, z: number, F: number, o: FigOpts) {
  const w = o.wall ?? C_FIG, p = o.pat ?? W_SMOOTH, m = o.metal ?? C_GOLD, k = (v: number) => v * F, Z = (v: number) => z + v * F;
  const bx = (dx: number, dy: number, hl: number, hw: number, z0: number, z1: number, wall = w, roof = FLAT, rh = 0, pat = p) =>
    g.box(x + k(dx), y + k(dy), 0, k(hl), k(hw), z0 ? Z(z0) : 0, Z(z1), wall, pat, roof, k(rh));
  // The body is one mass from the feet up, the limbs standing out of it (carved from the block, and quick to draw:
  // a wide part hanging over open ground costs far more than one that stands).
  if (F < 5) bx(0, 0, o.robe ? 0.16 : 0.13, 0.1, 0, 0.6);
  else if (o.robe) { bx(0, 0, 0.185, 0.13, 0, 0.12); bx(0, 0, 0.165, 0.115, 0, 0.55); bx(0, -0.105, 0.035, 0.025, 0, 0.52); }
  else for (const s of [-1, 1]) { bx(s * 0.088, -0.02, 0.066, 0.1, 0, 0.42); }
  bx(0, -0.01, 0.15, 0.09, 0, 0.82, w, PYRAMID, 0.03);
  if (F >= 5) {
    if (!o.robe) bx(0, 0, 0.17, 0.125, 0.36, 0.5);
    bx(0, 0, 0.176, 0.13, o.robe ? 0.55 : 0.5, o.robe ? 0.59 : 0.545, m);
  }
  if (o.cape) bx(0, 0.112, 0.225, 0.03, 0, 0.8, C_ROCK);
  // Head: a face with brow, nose and (some) beard, under a crown, a crested helm or a hood.
  const hr = 0.072;
  g.cyl(x, y, k(hr), 0, Z(0.94), w, p, DOME, k(0.055));
  if (F > 5) {
    for (const s of [-1, 1]) bx(s * 0.03, -0.066, 0.013, 0.014, 0.895, 0.915, o.eyes ?? C_SLIT, FLAT, 0, o.eyes ? W_GLOW : W_SMOOTH);
    bx(0, -0.075, 0.011, 0.014, 0.868, 0.905);
    if (o.head !== 1) bx(0, -0.06, 0.042, 0.03, 0, 0.862);
  }
  if (o.head === 0) {
    g.cyl(x, y, k(hr + 0.012), Z(0.93), Z(0.965), m, W_SMOOTH);
    for (let i = 0; i < 5; i++) { const a = i / 5 * TAU - Math.PI / 2; g.box(x + cos(a) * k(hr), y + sin(a) * k(hr), 0, k(0.014), k(0.014), 0, Z(1), m, W_SMOOTH, PYRAMID, k(0.035)); }
  } else if (o.head === 1) {
    g.cyl(x, y, k(hr + 0.014), Z(0.925), Z(0.95), w, p, DOME, k(0.06));
    bx(0, 0.005, 0.014, 0.092, 0, 1.07, m);
  } else bx(0, 0.03, 0.082, 0.062, 0, 0.98, w, PYRAMID, 0.06);
  // Arms: upper arms (the shoulder a cap on each) hang down or go up; forearms reach forward to what they hold.
  const X = 0.225, sh = (s: number, z0: number) => {
    if (F < 5) { bx(s * (X - 0.012), 0, 0.055, 0.062, z0, 0.8, w, PYRAMID, 0.045); return; }
    // The arm stands out in front of a darker cloak that falls from the shoulder to the ground.
    bx(s * (X - 0.02), 0.045, 0.045, 0.055, 0, 0.78, C_ROCK, PYRAMID, 0.045);
    bx(s * (X - 0.012), -0.045, 0.052, 0.045, z0, 0.79, w, PYRAMID, 0.03);
  }, down = (s: number) => sh(s, 0.42), up = (s: number, t = 1.1) => bx(s * X, 0, 0.043, 0.047, 0.78, t);
  const fore = (s: number, zz: number, len = 0.1) => { sh(s, zz); bx(s * X, -len, 0.04, len, zz, zz + 0.08); };
  switch (o.pose) {
    case TORCH:
      down(-1); up(1);
      g.cyl(x + k(X), y, k(0.032), Z(1.08), Z(1.2), m, W_SMOOTH); g.cyl(x + k(X), y, k(0.068), Z(1.2), Z(1.24), m, W_SMOOTH);
      g.cyl(x + k(X), y, k(0.05), Z(1.24), Z(1.29), C_GLOW, W_GLOW, CONE, k(0.12));
      bx(-X, -0.07, 0.022, 0.06, 0.44, 0.6, m);
      break;
    case SWORD:
      // Point down before it, both hands on the hilt.
      for (const s of [-1, 1]) { sh(s, 0.56); bx(s * 0.13, -0.155, 0.12, 0.034, 0.56, 0.63); bx(s * X, -0.09, 0.04, 0.1, 0.56, 0.63); }
      bx(0, -0.19, 0.038, 0.016, 0, 0.52, C_LIGHT); bx(0, -0.19, 0.12, 0.024, 0.5, 0.535, m); bx(0, -0.19, 0.02, 0.02, 0.535, 0.68, m);
      break;
    case STAFF:
      fore(1, 0.55); fore(-1, 0.6, 0.13);
      bx(X, -0.2, 0.018, 0.018, 0, 1.08, C_WOOD); g.cyl(x + k(X), y - k(0.2), k(0.05), Z(1.08), Z(1.11), m, W_SMOOTH);
      g.cyl(x + k(X), y - k(0.2), k(0.062), Z(1.11), Z(1.18), C_GLOW, W_GLOW, DOME, k(0.055));
      bx(-X, -0.24, 0.055, 0.04, 0.68, 0.72, C_LIGHT);   // an open book
      break;
    case SPEAR:
      fore(1, 0.55); fore(-1, 0.5, 0.05);
      bx(X, -0.2, 0.016, 0.016, 0, 1.12, C_WOOD); bx(X, -0.2, 0.045, 0.02, 1.12, 1.17, C_LIGHT, PYRAMID, 0.13);
      bx(-X, -0.13, 0.12, 0.022, 0.3, 0.68, w, GABLE, 0.02); bx(-X, -0.158, 0.085, 0.01, 0.36, 0.63, m); bx(-X, -0.17, 0.03, 0.015, 0.45, 0.54, w);
      break;
    case GLOBE:
      up(-1, 1.04); up(1, 1.04);
      g.cyl(x, y, k(0.22), Z(1.06), Z(1.18), w, p, DOME, k(0.17)); g.cyl(x, y, k(0.235), Z(1.11), Z(1.145), m, W_SMOOTH);
      break;
    default: down(-1); down(1);
  }
}
/** A great stone head sunk to its chin in the ground: brow, eyes, nose, mouth, a crown or a crest. */
function bigHead(g: Group, x: number, y: number, k: number, crest: boolean, eyes = C_SLIT) {
  g.cyl(x, y, k, 0, 1.35 * k, C_FIG, W_SMOOTH, DOME, 0.75 * k);
  g.box(x, y - 0.82 * k, 0, 0.62 * k, 0.24 * k, 1.12 * k, 1.36 * k, C_FIG, W_SMOOTH);
  for (const s of [-1, 1]) { g.box(x + s * 0.34 * k, y - 0.88 * k, 0, 0.17 * k, 0.1 * k, 0.86 * k, 1.05 * k, eyes, eyes === C_GLOW ? W_GLOW : W_SMOOTH); g.box(x + s * k, y, 0, 0.12 * k, 0.24 * k, 0.6 * k, 1.1 * k, C_FIG, W_SMOOTH); }
  g.box(x, y - 1.0 * k, 0, 0.13 * k, 0.2 * k, 0.55 * k, 1.12 * k, C_FIG, W_SMOOTH);
  g.box(x, y - 0.9 * k, 0, 0.34 * k, 0.12 * k, 0.26 * k, 0.4 * k, C_SLIT, W_SMOOTH);
  if (crest) g.box(x, y + 0.1 * k, 0, 0.14 * k, 0.9 * k, 0, 2.35 * k, C_GOLD, W_SMOOTH);
  else { g.cyl(x, y, 0.97 * k, 0, 1.75 * k, C_GOLD, W_ASHLAR); for (let i = 0; i < 5; i++) { const a = i / 5 * TAU - Math.PI / 2; g.box(x + cos(a) * 0.8 * k, y + sin(a) * 0.8 * k, a, 0.16 * k, 0.16 * k, 0, 1.95 * k, C_GOLD, W_SMOOTH, PYRAMID, 0.4 * k); } }
}
/** A lying guardian (a sphinx): paws and headdress toward -y. */
function sphinx(g: Group, k: number, gold: boolean) {
  g.box(0, 0.35 * k, Math.PI / 2, 1.75 * k, 0.72 * k, 0, 0.45 * k, C_STONE, W_RELIEF);
  g.box(0, 0.7 * k, Math.PI / 2, 1.15 * k, 0.5 * k, 0, 1.35 * k, C_FIG, W_SMOOTH, GABLE, 0.2 * k);
  for (const s of [-1, 1]) { g.box(s * 0.36 * k, -0.85 * k, Math.PI / 2, 0.62 * k, 0.17 * k, 0, 0.8 * k, C_FIG, W_SMOOTH); g.cyl(s * 0.42 * k, 1.4 * k, 0.42 * k, 0, 1.15 * k, C_FIG, W_SMOOTH, DOME, 0.25 * k); }
  g.box(0, -0.3 * k, 0, 0.46 * k, 0.36 * k, 0, 1.95 * k, C_FIG, W_SMOOTH);
  g.box(0, -0.3 * k, 0, 0.56 * k, 0.26 * k, 1.75 * k, 2.7 * k, gold ? C_GOLD : C_STONE, W_SMOOTH, PYRAMID, 0.25 * k);
  g.box(0, -0.5 * k, 0, 0.3 * k, 0.28 * k, 1.85 * k, 2.6 * k, C_FIG, W_SMOOTH);
  for (const s of [-1, 1]) g.box(s * 0.13 * k, -0.79 * k, 0, 0.07 * k, 0.04 * k, 2.25 * k, 2.38 * k, C_SLIT, W_SMOOTH);
}
/** A column on a square foot with a capital; broken off at h when `broken`. */
function column(g: Group, x: number, y: number, r: number, h: number, broken: boolean, z = 0, cap = !broken) {
  g.box(x, y, 0, r * 1.45, r * 1.45, 0, z + 0.4, C_STONE, W_ASHLAR);
  g.cyl(x, y, r, 0, h, C_STONE, W_ASHLAR, broken ? RUIN : FLAT);
  if (cap) g.box(x, y, 0, r * 1.4, r * 1.4, h - 0.4, h, C_STONE, W_ASHLAR);
}
/** A lantern post beside a path. */
function lamp(b: LmB, x: number, y: number, post = C_STONE) {
  const g = new Group(b, x, y, 0, 0.35, 3);
  g.cyl(0, 0, 0.17, 0, 1.6, post, W_SMOOTH); g.box(0, 0, 0, 0.32, 0.32, 1.6, 2.15, C_GLOW, W_GLOW, PYRAMID, 0.4);
}

// ---- lighthouse ------------------------------------------------------------------------------------------
/**
 * A lighthouse on its rocks, in three builds: a tapering banded tower, a white one with stone courses, or a
 * three-tiered beacon of the old empire; a gallery with a rail, a lamp room of glass and posts, a cap. Round
 * it the keeper's cottage, a jetty where there is water near, a boat, a fog bell, a signal mast, a garden wall.
 */
export function lighthouse(b: LmB, s: LandmarkSpec, sc: number) {
  const H = b.ab(16.5, 19.5) * sc, r = b.ab(1.9, 2.3), g = centre(b, r + 2.2), old = s.variant === 1, white = s.variant === 3;
  for (let i = 0, n = b.int(4, 5), a0 = b.r() * TAU; i < n; i++) {
    const a = a0 + (i + b.ab(-0.3, 0.3)) / n * TAU;
    // The path side stays low, so the door shows.
    const front = sin(a) < -0.6, d = b.ab(r + 0.3, r + 1.3), q = b.ab(1.2, 2.0);
    g.cyl(cos(a) * d, sin(a) * d, q, 0, front ? 0.3 : b.ab(0.9, 2.2), C_ROCK, W_ROCK, DOME, front ? 0.3 : b.ab(0.5, 1.0));
  }
  let top = H, rt = r;
  if (old) {
    // Three tiers: a square foot with corner turrets, a round middle, a slim top.
    const w = r * 1.25, h1 = H * 0.46, h2 = H * 0.78;
    g.box(0, 0, 0, w + 0.45, w + 0.45, 0, 1.6, C_STONE, W_ASHLAR); g.box(0, 0, 0, w, w, 0, h1, C_STONE, W_ASHLAR);
    g.box(0, 0, 0, w + 0.35, w + 0.35, h1, h1 + 0.5, C_STONE, W_RELIEF, CRENEL);
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) g.cyl(sx * w, sy * w, 0.42, h1 + 0.5, h1 + 1.7, C_STONE, W_ASHLAR, DOME, 0.5, C_TOWER_ROOF);
    g.cyl(0, 0, r * 0.95, 0, h2, C_LIGHT, W_ASHLAR); g.cyl(0, 0, r * 0.95 + 0.3, h2, h2 + 0.4, C_STONE, W_ASHLAR);
    rt = r * 0.68; g.cyl(0, 0, rt, 0, H, C_LIGHT, W_ASHLAR);
  } else {
    // Bands nested in one another, each taller and narrower: a taper with no floating rings.
    g.cyl(0, 0, r + 0.7, 0, 1.9, C_STONE, W_ASHLAR);
    const n = white ? 3 : b.int(5, 6), odd = b.int(0, 1);
    for (let i = 0; i < n; i++) g.cyl(0, 0, r * (1.12 - 0.4 * i / (n - 1)), 0, 1.9 + (H - 1.9) * (i + 1) / n, white || (i & 1) === odd ? C_LIGHT : C_BANNER, white ? W_ASHLAR : W_SMOOTH);
    rt = r * 0.72; top = H;
    if (white) g.cyl(0, 0, r * 1.02, H * 0.5, H * 0.5 + 0.45, C_BANNER, W_SMOOTH);
  }
  // Windows winding up the tower, lit at night; the porch and its door.
  for (let i = 0, a = -Math.PI / 2; i < 5; i++, a += 0.9) {
    const z = 4.5 + (H - 7.5) * i / 4;
    const rr = old ? (z < H * 0.44 ? r * 1.25 / max(Math.abs(cos(a)), Math.abs(sin(a))) : z < H * 0.76 ? r * 0.95 : rt) : r * (1.12 - 0.4 * max(0, z - 2.3) / (H - 2.3));
    if (old && z < H * 0.44 && i) continue;
    g.box(cos(a) * (rr - 0.02), sin(a) * (rr - 0.02), a + Math.PI / 2, 0.24, 0.14, z, z + 0.95, C_GLOW, W_GLOW, GABLE, 0.25);
  }
  const py = -(old ? r * 1.25 + 0.45 : r + 0.75);
  g.box(0, py - 0.35, 0, 1.0, 0.9, 0, 2.3, C_PLASTER, W_HOUSE, GABLE, 1.0, C_ROOF, -1);
  g.box(0, py - 1.55, 0, 1.2, 0.4, 0, 0.25, C_STONE, W_ASHLAR);
  // Gallery on brackets, the lamp room, its cap, a gilt ball and a vane.
  const gr = rt + 1.05, two = s.variant === 2;
  g.cyl(0, 0, rt + 0.5, top - 0.9, top - 0.3, C_STONE, W_SMOOTH); g.cyl(0, 0, gr, top - 0.3, top + 0.1, C_DOOR, W_ASHLAR, CRENEL);
  if (two) { const z2 = H * 0.55; g.cyl(0, 0, r * 1.0 + 0.55, z2, z2 + 0.75, C_DOOR, W_SMOOTH); }
  const lh = b.ab(2.2, 2.8), lr = rt * 0.82;
  g.cyl(0, 0, lr, 0, top + lh, C_GLOW, W_GLOW);
  for (let i = 0; i < 5; i++) { const a = i / 5 * TAU; g.box(cos(a) * lr, sin(a) * lr, a, 0.08, 0.08, top, top + lh, C_DOOR, W_SMOOTH); }
  g.cyl(0, 0, lr + 0.4, top + lh, top + lh + 0.25, C_STONE, W_ASHLAR, s.variant === 2 || old ? DOME : CONE, rt * b.ab(1.1, 1.5), C_TOWER_ROOF);
  b.street(0, py - 2, 0, -14, 0.9);
  const tz = top + lh + 0.25 + rt * 1.0;
  g.cyl(0, 0, 0.13, tz, tz + 1.5, C_GOLD, W_SMOOTH); g.box(0, 0, 0.6, 0.6, 0.07, tz + 1.5, tz + 1.85, C_GOLD, W_SMOOTH);

  jettyOrBoat(b, r + 3);
  const cot = spot(b, 2.6, r + 5, r + 7);
  if (cot) cottage(cot, b.r() < 0.5);
  extras(b, 1 + min(2, s.parts - 1), [
    // A fog bell in its frame.
    () => { const q = spot(b, 1.2, r + 3.8, r + 7); if (!q) return; q.box(0, 0, 0, 1.15, 0.6, 0, 0.35, C_STONE, W_ASHLAR); for (const x of [-0.95, 0.95]) q.box(x, 0, 0, 0.15, 0.2, 0, 2.7, C_WOOD, W_SMOOTH); q.box(0, 0, 0, 1.35, 0.35, 2.7, 2.85, C_WOOD, W_ASHLAR, GABLE, 0.6, C_ROOF2); q.cyl(0, 0, 0.55, 1.1, 1.45, C_GOLD, W_SMOOTH); q.cyl(0, 0, 0.4, 1.4, 2.0, C_GOLD, W_SMOOTH, DOME, 0.4); },
    // A signal mast: a yard and flags.
    () => { const q = spot(b, 0.9, r + 4, r + 8); if (!q) return; q.cyl(0, 0, 0.8, 0, 0.5, C_STONE, W_ASHLAR); q.cyl(0, 0, 0.14, 0, 8, C_LIGHT, W_SMOOTH); q.box(0, 0, 0, 1.7, 0.09, 5.9, 6.1, C_LIGHT, W_SMOOTH); q.box(0.85, 0, 0, 0.7, 0.06, 6.9, 7.8, C_BANNER, W_SMOOTH); for (const [x, z, c] of [[-1.35, 4.9, C_GOLD], [-1.35, 3.9, C_DEEP], [1.35, 4.9, C_BANNER]]) q.box(x, 0, 0, 0.36, 0.05, z, z + 0.8, c, W_SMOOTH); },
    // Oil for the lamp: a store hut and barrels.
    () => { const q = spot(b, 1.6, r + 4, r + 7); if (!q) return; q.cyl(0, 0.2, 1.25, 0, 1.9, C_STONE, W_ASHLAR, CONE, 1.3, C_ROOF); q.box(0, -0.98, 0, 0.38, 0.14, 0, 1.3, C_DOOR, W_SMOOTH); for (const x of [-1.25, -0.75, 1.2]) q.cyl(x, -1.2, 0.32, 0, 0.8, C_WOOD, W_PLANK); },
    // A drystone wall round part of the rock.
    () => { const n = 9, a1 = b.r() * TAU, d = r + 8.5; for (let i = 0; i < n; i++) { const a = a1 + i * 0.27, q = new Group(b, cos(a) * d, sin(a) * d, a + Math.PI / 2, 0.5, 3); q.box(0, 0, 0, 1.15, 0.28, 0, b.ab(0.8, 1.05), C_LIGHT, W_ROCK); } },
  ]);
  for (const x of [-1.7, 1.7]) lamp(b, x, -(r + 6), C_WOOD);
  for (let i = 0; i < 2 + s.parts; i++) { const a = b.r() * TAU, d = b.ab(r + 3.4, r + 7), q = b.ab(0.35, 0.8), h = new Group(b, cos(a) * d, sin(a) * d, 0, q, 3); h.cyl(0, 0, q, 0, b.ab(0.2, 0.7), C_ROCK, W_ROCK, DOME, q * 0.7); }
  b.k.clear(r + 4);
}
function cottage(g: Group, big: boolean) {
  const L = big ? 2.3 : 1.9;
  g.box(0, 0, 0, L, 1.55, 0, 2.45, C_PLASTER, W_HOUSE, GABLE, 1.7, C_ROOF2, -1);
  g.box(L * 0.6, 0.4, 0, 0.34, 0.34, 0, 4.7, C_STONE, W_ASHLAR);
  if (big) g.box(-L * 0.4, 1.9, 0, 1.0, 0.7, 0, 1.9, C_PLASTER, W_HOUSE, GABLE, 0.9, C_ROOF2);   // a wing at the back
  g.box(L + 0.55, 0.2, 0, 0.5, 0.9, 0, 1.1, C_WOOD, W_PLANK, FLAT);   // a woodpile
}
/** A rowing boat drawn up on the ground, along the group's x. */
function boat(g: Group, x: number, y: number, k: number) {
  const n = 4;
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n * 2 - 1, w = 0.75 * k * Math.sqrt(1 - 0.75 * t * t), h = (0.55 + 0.35 * t * t) * k;
    g.box(x + t * 1.7 * k, y, 0, 1.7 * k / n + 0.02, w, 0, h, C_DEEP, W_SMOOTH);
    g.box(x + t * 1.7 * k, y, 0, 1.7 * k / n + 0.02, w - 0.14, 0, h + 0.02, C_WOOD, W_PLANK);
  }
  g.box(x - 0.3 * k, y, 0, 0.16, 0.62 * k, 0, 0.82 * k, C_LIGHT, W_SMOOTH);
}
/** A plank jetty out over the nearest water with a boat beside it, or the boat hauled out on the grass. */
function jettyOrBoat(b: LmB, r0: number) {
  let best = 99, ba = 0;
  if (typeof b.k.join === 'function') for (let i = 0; i < 24; i++) {
    const a = i / 24 * TAU;
    if (Math.abs(atan2(cos(a), -sin(a))) < 0.5) continue;   // not across the path
    for (let d = r0 + 1; d < 12 && d < best; d++) if (!b.k.walkable(b.px(cos(a) * d, sin(a) * d), b.py(cos(a) * d, sin(a) * d)) && !b.k.walkable(b.px(cos(a) * (d + 2), sin(a) * (d + 2)), b.py(cos(a) * (d + 2), sin(a) * (d + 2)))) { best = d; ba = a; break; }
  }
  if (best < 12) {
    const x = cos(ba) * (best - 1.5), y = sin(ba) * (best - 1.5), g = new Group(b, x, y, ba, 0.9, 3);
    g.box(0, 0, 0, 1.0, 0.85, 0, 0.55, C_WOOD, W_PLANK);
    if (g.ok) {
      const n = Math.floor((15.5 - best) / 2);
      for (let i = 0; i < n; i++) {
        g.box(1.9 + i * 2, 0, 0, 1.0, 0.75, 0.3, 0.55, C_WOOD, W_PLANK);
        for (const s of [-1, 1]) g.cyl(2.7 + i * 2, s * 0.8, 0.15, 0.01, 1.15, C_BARK, W_SMOOTH);
      }
      for (const s of [-1, 1]) g.cyl(0.2, s * 0.95, 0.17, 0, 1.3, C_BARK, W_SMOOTH);
      return;
    }
  }
  const g = spot(b, 1.7, r0 + 1.5, r0 + 4.5);
  if (g) boat(g, 0, 0, b.ab(1, 1.2));
}

// ---- drowned temple --------------------------------------------------------------------------------------
/**
 * A temple standing in its own flooded court: a domed round chamber ringed with columns, a gabled hall, an open canopy over an orb, or a
 * roofless one with its dome fallen in the water; colonnades that sink lower the farther out they run, stones
 * to step across on, a ring of light under the water, and what the water kept: a sunken colossus'
 * head and hand, lilies, coral, a giant clam, urns.
 */
export function sunkenShrine(b: LmB, s: LandmarkSpec, sc: number) {
  const open = s.variant === 2, rr = b.ab(3.5, 4.2) * sc * (open ? 0.78 : 1), CH = b.ab(5.6, 7) * sc, broken = s.wear > 0.6, hall = s.variant === 1 || s.variant === 3;
  const g = centre(b, rr + 0.8), pool = min(8.2, rr + b.ab(3.2, 3.8)), lit = s.glowK > 0;
  // The flooded court, a brighter ring of it round the temple when it glows.
  g.cyl(0, 0, pool, 0, 0.2, C_WATER, W_WATER);
  if (lit) g.cyl(0, 0, rr + 1.75, 0, 0.23, C_GLOW, W_GLOW);
  const step = (h: number, d: number) => hall ? g.box(0, 0, 0, rr * 0.78 + d, rr * 1.05 + d, 0, h, C_STONE, W_ASHLAR) : g.cyl(0, 0, rr + d, 0, h, C_STONE, W_ASHLAR);
  step(0.35, 1.25); step(0.6, 0.75);
  const Z = CH + 0.6, tops: [number, number][] = [];
  const cols: [number, number][] = [];
  if (hall) for (const y of [-1, -0.33, 0.33, 1]) for (const x of [-1, 1]) cols.push([x * rr * 0.72, y * rr]);
  else { const n = b.int(8, 10); for (let i = 0; i < n; i++) { const a = -Math.PI / 2 + (i + 0.5) / n * TAU; cols.push([cos(a) * rr, sin(a) * rr]); } }
  for (const [i, [x, y]] of cols.entries()) {
    const gone = broken && b.r() < 0.45 && i > 1;   // two always stand
    column(g, x, y, 0.46, gone ? Z * b.ab(0.3, 0.75) : Z, gone, 0.6, broken && !gone);
    if (!gone) tops.push([x, y]);
  }
  if (!broken) {
    if (hall) {
      // A walled hall, the columns standing out of its sides; a carved band under the gable, a lit doorway each end.
      const w = rr * 0.72 - 0.08, l = rr - 0.08;
      g.box(0, 0, Math.PI / 2, l, w, 0, Z, C_STONE, W_ASHLAR); g.box(0, 0, Math.PI / 2, l - 0.14, w - 0.14, 0, Z + 1.1, C_STONE, W_RELIEF, GABLE, rr * 0.62, C_ROOF);
      for (const y of [-1, 1]) { g.box(0, y * l, 0, 0.95, 0.3, 0, CH * 0.68, C_STONE, W_ASHLAR, GABLE, 0.9); g.box(0, y * (l + 0.14), 0, 0.62, 0.28, 0, CH * 0.62, C_GLOW, W_GLOW); g.box(0, y * (l - 0.1), 0, 0.5, 0.1, Z + 1.3, Z + 1.85, C_GOLD, W_SMOOTH, GABLE, 0.4); g.cyl(0, y * (l - 0.55), 0.3, Z + 0.95 + rr * 0.62, Z + 1.75 + rr * 0.62, C_GOLD, W_SMOOTH, DOME, 0.3); }
    } else {
      if (open) { g.cyl(0, 0, rr + 0.7, Z, Z + 0.95, C_STONE, W_RELIEF); g.cyl(0, 0, rr + 0.3, Z + 0.95, Z + 1.0, C_STONE, W_ASHLAR, DOME, rr * 0.6, C_ROOF); }
      else {
        // A round chamber behind the columns carries the dome, light in its doorways and in the lantern on top.
        const q = rr - 0.15, t = Z + 1.15 + rr * 0.66;
        g.cyl(0, 0, q, 0, Z, C_STONE, W_ASHLAR); g.cyl(0, 0, q - 0.12, 0, Z + 1.15, C_STONE, W_RELIEF, DOME, rr * 0.66, C_ROOF);
        for (const a of [-0.5, 0.5]) { g.box(0, sin(a * Math.PI) * q, 0, 0.85, 0.28, 0, CH * 0.66, C_STONE, W_ASHLAR, GABLE, 0.8); g.box(0, sin(a * Math.PI) * (q + 0.12), 0, 0.55, 0.26, 0, CH * 0.6, C_GLOW, W_GLOW); }
        g.cyl(0, 0, 0.6, t - 0.25, t + 0.9, C_GLOW, W_GLOW, DOME, 0.6);
      }
    }
  } else {
    // What is left of its lintels, from column to standing column.
    for (let i = 0; i + 1 < cols.length; i++) {
      const j = hall ? i + 2 : i + 1;
      if (j >= cols.length) break;
      const [x0, y0] = cols[i], [x1, y1] = cols[j];
      if (!tops.includes(cols[i]) || !tops.includes(cols[j]) || b.r() < 0.25) continue;
      g.box((x0 + x1) / 2, (y0 + y1) / 2, atan2(y1 - y0, x1 - x0), hypot(x1 - x0, y1 - y0) / 2 + 0.4, 0.5, Z, Z + 0.8, C_STONE, W_RELIEF);
    }
    // The dome, fallen in the water beside it.
    const a = b.ab(0.2, Math.PI - 0.2), d = rr + 3.4, q = new Group(b, cos(a) * d, sin(a) * d, 0, 1.9, 4);
    q.cyl(0, 0, 1.9, 0, 0.6, C_STONE, W_ASHLAR, DOME, 1.5, C_ROOF); q.cyl(0.4, 0.3, 0.45, 0, 2.3, C_STONE, W_ASHLAR, RUIN);
  }
  // The orb over its pedestal.
  if (open || broken) {
  const oz = 0.6 + CH * 0.36;
  g.cyl(0, 0, 0.55, 0, oz, C_STONE, lit ? W_GLYPH : W_ASHLAR); g.cyl(0, 0, 0.8, oz, oz + 0.25, C_GOLD, W_SMOOTH);
  g.cyl(0, 0, 0.6, oz + 0.55, oz + 1.05, C_GLOW, W_GLOW, DOME, 0.6);
  }
  // Stepping stones in, and the colonnades sinking on both sides of them.
  for (let y = -(rr + 2.0), i = 0; y > -(pool + 0.6); y -= 1.15, i++) g.cyl(i & 1 ? 0.25 : -0.25, y, 0.5, 0, 0.36, C_STONE, W_ASHLAR);
  b.street(0, -(pool + 1), 0, -16, 0.9);
  const cn = b.int(3, 4), cx = rr * 0.8;
  for (const sx of [-1, 1]) {
    let prev = NaN;
    for (let i = 0; i < cn; i++) {
      const y = -(rr + 2.2 + i * 2.1), h = CH * (0.8 - 0.19 * i) * b.ab(0.9, 1.1), q = new Group(b, sx * cx, y, 0, 0.6, 4), whole = b.r() > s.wear * 0.7;
      if (hypot(sx * cx, y) > 14) break;
      q.cyl(0, 0, 0.42, 0, h, C_STONE, W_ASHLAR, whole ? FLAT : RUIN);
      if (whole) q.box(0, 0, 0, 0.6, 0.6, h, h + 0.35, C_STONE, W_ASHLAR);
      if (q.ok && whole && prev === prev && i === 1) q.box(0, 1.05, Math.PI / 2, 1.5, 0.42, max(h, prev) + 0.35, max(h, prev) + 0.85, C_STONE, W_ASHLAR);
      prev = q.ok && whole ? h : NaN;
    }
  }
  extras(b, 1 + min(2, s.parts - 1), [
    () => { const q = spot(b, 1.5, rr + 2.8, pool, 1, 3); if (q) bigHead(q, 0, 0, b.ab(1.05, 1.35), b.r() < 0.5, lit ? C_GLOW : C_SLIT); },
    // A great stone hand reaching up out of the water.
    () => { const q = spot(b, 0.9, rr + 2.6, pool, 1, 3); if (!q) return; q.box(0, 0, 0, 0.42, 0.34, 0, 1.7, C_FIG, W_SMOOTH); q.box(0, 0, 0, 0.7, 0.3, 1.6, 2.4, C_FIG, W_SMOOTH); for (let i = 0; i < 4; i++) q.box(-0.54 + i * 0.36, 0, 0, 0.14, 0.17, 0, 3.1 + [0.1, 0.35, 0.3, 0][i], C_FIG, W_SMOOTH); q.box(0.85, 0, 0, 0.17, 0.17, 1.9, 2.75, C_FIG, W_SMOOTH); },
    // A giant clam with its pearl.
    () => { const q = spot(b, 1.1, rr + 2.4, pool, 1, 3); if (!q) return; q.cyl(0, 0, 1.0, 0, 0.45, C_LIGHT, W_CORAL); q.cyl(0, -0.15, 0.36, 0, 0.75, C_GLOW, W_GLOW, DOME, 0.32); for (let i = -2; i <= 2; i++) q.box(i * 0.38, 0.62 - 0.07 * i * i, 0, 0.21, 0.16, 0, 1.7 - 0.13 * i * i, C_LIGHT, W_CORAL); },
    // Coral grown over the court.
    () => { for (let i = 0; i < 4; i++) { const q = spot(b, 0.6, rr + 2.2, pool, 0, 3); if (!q) continue; const c = b.r() < 0.5 ? C_BANNER : C_ROOF2; for (let j = 0; j < 4; j++) q.cyl(b.ab(-0.4, 0.4), b.ab(-0.4, 0.4), b.ab(0.16, 0.3), 0, b.ab(0.7, 2.0), c, W_CORAL, DOME, 0.2); } },
    // Two stone urns pouring at the back of the court.
    () => { for (const sx of [-1, 1]) { const q = new Group(b, sx * (rr + 1.7), rr + 1.2, 0, 0.8, 3); q.box(0, 0, 0, 0.7, 0.7, 0, 1.8, C_STONE, W_RELIEF); q.cyl(0, 0, 0.66, 0, 2.9, C_FIG, W_SMOOTH); q.cyl(0, 0, 0.5, 0, 3.0, C_WATER, W_WATER); q.box(0, -0.78, 0, 0.24, 0.1, 0.1, 2.95, C_WATER, W_WATER); } },
  ]);
  // Lilies on the water, reeds and broken kerb at its edge.
  for (let i = 0; i < 3 + s.parts; i++) { const a = b.r() * TAU, d = b.ab(rr + 1.9, pool - 0.7), x = cos(a) * d, y = sin(a) * d; if (!b.free(x, y, 0.5, 0.1) || Math.abs(x) < 1) continue; const q = new Group(b, x, y, 0, 0.4, 4); q.cyl(0, 0, b.ab(0.4, 0.65), 0, 0.27, C_LEAF, W_LEAF); if (b.r() < 0.4) q.cyl(0.1, 0, 0.17, 0, 0.45, C_LIGHT, W_SMOOTH, DOME, 0.12); }
  for (let i = 0; i < 3 + s.parts; i++) { const a = b.r() * TAU, x = cos(a) * pool, y = sin(a) * pool; if (Math.abs(x) < 1.6 && y < 0) continue; const q = new Group(b, x, y, a + Math.PI / 2, 0.5, 4); if (i & 1) for (let j = 0; j < 3; j++) q.cyl(b.ab(-0.5, 0.5), b.ab(-0.3, 0.3), 0.12, 0, b.ab(0.8, 1.7), C_LEAF, W_LEAF); else q.box(0, 0, 0, b.ab(0.7, 1.2), 0.32, 0, b.ab(0.35, 0.6), C_STONE, W_ASHLAR); }
  b.k.clear(pool);
}

// ---- obelisk ---------------------------------------------------------------------------------------------
/**
 * An obelisk (or two) on a stepped base and a carved pedestal, its shaft tapering to a gilt tip, in a court of
 * its own: a pillared screen behind it, sphinxes along the way in, a fallen twin, or lesser needles at the
 * corners; then hour stones where its shadow falls, an offering table, fires, leaning steles.
 */
export function obelisk(b: LmB, s: LandmarkSpec, sc: number) {
  const H = b.ab(17.5, 23) * sc, w = b.ab(1.3, 1.6), worn = s.wear > 0.7, tip = worn ? C_STONE : C_GOLD, lit = s.glowK > 0;
  const g = centre(b, s.twin ? 6.4 : w + 2.6), bands = b.int(0, 2);
  const needle = (q: Group, x: number, y: number, h: number, w: number, ped: number) => {
    const n = 5;
    for (let i = 0; i < n; i++) q.box(x, y, 0, w * (1 - 0.1 * i), w * (1 - 0.1 * i), 0, ped + (h - ped) * (i + 1) / n, C_STONE, lit ? W_GLYPH : W_ASHLAR, i < n - 1 ? FLAT : PYRAMID, i < n - 1 ? 0 : w * 1.25, tip);
  };
  const one = (x: number, k: number) => {
    for (let i = 0; i < 2; i++) g.box(x, 0, 0, w + 2.1 - i * 0.75, w + 2.1 - i * 0.75, 0, 0.5 * (i + 1), C_STONE, W_ASHLAR);
    g.box(x, 0, 0, w + 0.6, w + 0.6, 0, 3.5, C_STONE, W_RELIEF); g.box(x, 0, 0, w + 0.3, w + 0.3, 0, 3.95, C_STONE, W_ASHLAR);
    needle(g, x, 0, H * k, w, 4);
    for (let i = 0; i < bands; i++) { const t = 0.3 + 0.35 * i, ww = w * (1 - 0.1 * Math.floor(t * 5)) + 0.1; g.box(x, 0, 0, ww, ww, 4 + (H * k - 4) * t, 4 + (H * k - 4) * t + 0.45, worn ? C_STONE : C_GOLD, W_SMOOTH); }
  };
  if (s.twin) {
    one(-3.5, b.ab(0.72, 0.8)); one(3.5, 0.9);
    // A gate of two leaves of stone between them, or a span with a hanging disc.
    g.box(0, 0, 0, 1.3, 0.45, 3.1, 3.9, C_STONE, W_RELIEF); g.cyl(0, 0, 0.55, 3.9, 4.5, lit ? C_GLOW : C_GOLD, lit ? W_GLOW : W_SMOOTH, DOME, 0.5);
  } else one(0, 1);
  const half = s.twin ? 6.6 : w + 2.6;
  b.street(0, -(w + 2.6), 0, -16, 1.0);
  const guardians = (n: number) => { for (let i = 0; i < n; i++) for (const sx of [-1, 1]) { const q = new Group(b, sx * 2.6, -(w + 5.1 + i * 4.0), -sx * Math.PI / 2, 1.5, 3); sphinx(q, 0.95, !worn); } };
  const screen = () => {
    // Pillars on an arc behind it, joined by lintels while they stand.
    const n = b.int(4, 6), rd = half + 3.2; let prev = false;
    const at = (i: number): [number, number] => { const a = Math.PI / 2 + (i - (n - 1) / 2) * 0.36; return [cos(a) * rd, sin(a) * rd]; };
    const L = 2 * rd * sin(0.18);
    for (let i = 0; i < n; i++) {
      const [x, y] = at(i), a = atan2(y, x) + Math.PI / 2, q = new Group(b, x, y, a, 0.7, 2.5), gone = b.r() < 0.15 + s.wear * 0.35, h = 5.2;
      column(q, 0, 0, 0.46, gone ? b.ab(1.4, 3.4) : h, gone);
      const up = q.ok && !gone;
      if (up && prev) { const [x0, y0] = at(i - 1), lx = (x0 - x) / 2, ly = (y0 - y) / 2; q.box(lx * cos(a) + ly * sin(a), -lx * sin(a) + ly * cos(a), atan2(y0 - y, x0 - x) - a, L / 2 + 0.45, 0.36, h, h + 0.7, C_STONE, W_RELIEF); }
      prev = up;
    }
  };
  const fallenTwin = () => {
    // Its stump, the shaft in three lengths on the ground, the tip beyond.
    const sx = b.r() < 0.5 ? -1 : 1, x = sx * (half + 2.7), a = sx > 0 ? b.ab(0.5, 1.1) : Math.PI - b.ab(0.5, 1.1);
    const q = new Group(b, x, -1.5, a, 1.5, 3), k = w * 0.92;
    q.box(0, 0, 0, k + 0.5, k + 0.5, 0, 0.9, C_STONE, W_ASHLAR); q.box(0, 0, 0, k, k, 0, 3.4, C_STONE, lit ? W_GLYPH : W_ASHLAR, RUIN);
    let d = k + 1.6;
    for (let i = 0; i < 3; i++) { const l = 1.15 - 0.1 * i, kk = k * (0.8 - 0.1 * i), p = new Group(b, x + cos(a) * (d + l), -1.5 + sin(a) * (d + l), a + b.ab(-0.16, 0.16), 1, 3); if (hypot(p.x, p.y) > 14) break; p.box(0, 0, 0, l, kk, 0, kk * 1.7, C_STONE, i < 2 ? W_ASHLAR : W_GLYPH, i < 2 ? FLAT : FLAT); d += 2 * l + 0.45; }
  };
  const corners = () => { const c = half + 1.9; for (const sx of [-1, 1]) for (const sy of [-1, 1]) { const q = new Group(b, sx * c, sy * c, 0, 1, 3); q.box(0, 0, 0, 0.9, 0.9, 0, 0.7, C_STONE, W_ASHLAR); needle(q, 0, 0, b.ab(4.6, 5.6), 0.5, 0.7); } };
  const main = [screen, () => guardians(2), fallenTwin, corners];
  main[s.variant]();
  extras(b, 1 + min(2, s.parts - 1), [
    main[(s.variant + 1 + b.int(0, 2)) % 4],
    // Hour stones where its shadow goes round.
    () => { const d = half + 5.6, a1 = b.ab(0, 1); for (let i = 0; i < 7; i++) { const a = a1 + i * 0.4, q = new Group(b, cos(a) * d, sin(a) * d, a + Math.PI / 2, 0.5, 3); q.box(0, 0, 0, 0.45, 0.28, 0, i % 3 ? 1.1 : 1.9, C_STONE, lit ? W_GLYPH : W_ASHLAR, PYRAMID, 0.3, tip); } },
    // Leaning steles, one with a gilt disc.
    () => { for (let i = 0; i < 3; i++) { const q = spot(b, 0.9, half + 2.5, half + 6, 1, 3); if (!q) continue; const h = b.ab(2.4, 3.6); q.box(0, 0, 0, 0.95, 0.5, 0, 0.4, C_STONE, W_ASHLAR); q.box(0, 0, 0, 0.72, 0.26, 0, h, C_STONE, W_RELIEF, i ? GABLE : RUIN, 0.3, C_STONE_TOP); if (!i) q.cyl(0, 0, 0.24, 0, h + 0.35, C_GOLD, W_SMOOTH, DOME, 0.2); } },
    // An offering table with urns.
    () => { const q = spot(b, 1.5, half + 2, half + 5, 1, 3); if (!q) return; q.box(0, 0, 0, 1.4, 0.8, 0, 0.35, C_STONE, W_ASHLAR); q.box(0, 0, 0, 1.15, 0.58, 0, 1.25, C_STONE, W_RELIEF); for (const [x, c] of [[-0.8, C_GOLD], [-0.1, C_DEEP], [0.6, C_GOLD]]) q.cyl(x, 0, 0.24, 0, 1.7, c, W_SMOOTH, DOME, 0.15); },
  ]);
  for (const sx of [-1, 1]) { const q = new Group(b, sx * 1.9, -(w + 2.9), 0, 0.5, 3); q.box(0, 0, 0, 0.62, 0.62, 0, 0.5, C_STONE, W_ASHLAR); fire(q, 0, 0, 1.5); }
  b.rubble(2 + s.parts, half + 2, half + 6, C_STONE, W_ASHLAR);
  b.k.clear(half + 3);
}

// ---- statue ----------------------------------------------------------------------------------------------
/**
 * A true colossus on a carved plinth: holding a torch high, leaning on a great sword, with staff and book, with
 * spear and shield, or bearing a globe; robed or in armour, crowned, crested or hooded. A Chair is a king on
 * his throne (or the empty throne and the crown he left); a Fallen one is feet on a plinth and the rest of
 * him in the grass. Round it braziers, the head of an older statue, kneeling pilgrims, broken columns.
 */
export function statue(b: LmB, s: LandmarkSpec, sc: number) {
  const big = /colossus/i.test(s.name) ? 1.28 : 1, fallen = /fallen/i.test(s.name), throne = /chair|throne/i.test(s.name), lit = s.glowK > 0;
  const F = b.ab(12, 15) * sc * big, P = b.ab(2.8, 3.6), W = max(2.7, F * 0.235), D = max(2.4, F * 0.22), eyes = lit ? C_GLOW : C_SLIT;
  const g = centre(b, W + 1.3);
  g.box(0, -0.2, 0, W + 0.9, D + 1.0, 0, 0.6, C_STONE, W_ASHLAR);
  g.box(0, 0, 0, W, D, 0, P, C_STONE, W_RELIEF); g.box(0, 0, 0, W - 0.25, D - 0.25, 0, P + 0.4, C_STONE, W_ASHLAR);
  const z = P + 0.4, k = (v: number) => v * F;
  const older = (r0: number) => { const q = spot(b, 2.0, r0, r0 + 3, 1, 3); if (q) bigHead(q, 0, 0, b.ab(1.3, 1.7), b.r() < 0.5, eyes); };
  if (fallen) {
    // The feet and shins still stand; the torso, an arm, a hand and the head lie where they fell.
    for (const sx of [-1, 1]) { const x = sx * F * 0.1; g.box(x, -k(0.05), 0, k(0.075), k(0.11), z, z + k(0.06), C_FIG, W_SMOOTH); const h = z + (sx > 0 ? k(b.ab(0.3, 0.42)) : k(b.ab(0.16, 0.24))); g.box(x, 0, 0, k(0.068), k(0.075), 0, h, C_FIG, W_SMOOTH, RUIN); }
    const side = b.r() < 0.5 ? -1 : 1, a = side > 0 ? b.ab(-0.45, 0.1) : Math.PI - b.ab(-0.45, 0.1), at = (d: number, o = 0): [number, number] => [cos(a) * d - sin(a) * o, sin(a) * d + cos(a) * o];
    const d0 = W + 1.6 + k(0.13), [tx, ty] = at(d0), t = new Group(b, tx, ty, a, k(0.13), 4);
    t.box(0, 0, 0, k(0.13), k(0.14), 0, k(0.17), C_FIG, W_SMOOTH, GABLE, k(0.03)); t.box(-k(0.1), 0, 0, k(0.03), k(0.15), 0, k(0.185), C_GOLD, W_SMOOTH, GABLE, k(0.03));
    const [cx, cy] = at(d0 + k(0.26)), c = new Group(b, cx, cy, a + b.ab(-0.2, 0.2), k(0.12), 4);
    c.box(0, 0, 0, k(0.12), k(0.17), 0, k(0.2), C_FIG, W_SMOOTH, GABLE, k(0.03));
    const [hx, hy] = at(d0 + k(0.26) + k(0.12) + 2.2, side * -1.6), hd = new Group(b, hx, hy, b.ab(-0.5, 0.5), 1.6, 4);
    bigHead(hd, 0, 0, max(1.35, k(0.1)), b.r() < 0.5, eyes);
    const [ax, ay] = at(d0 + k(0.12), side * 3.2), ar = new Group(b, ax, ay, a + b.ab(-0.5, 0.5), 1.2, 4);
    ar.box(0, 0, 0, k(0.12), k(0.045), 0, k(0.09), C_FIG, W_SMOOTH); ar.box(k(0.16), 0, 0, k(0.045), k(0.055), 0, k(0.085), C_FIG, W_SMOOTH);
    // His sword, standing where it dropped.
    const sw = spot(b, 1.1, W + 3.5, W + 7, 1, 3);
    if (sw) { sw.cyl(0, 0, 1.0, 0, 0.3, C_ROCK, W_ROCK, DOME, 0.4); sw.box(0, 0, 0, 0.42, 0.14, 0, 5.2, C_LIGHT, W_SMOOTH); sw.box(0, 0, 0, 1.3, 0.16, 5.2, 5.6, C_GOLD, W_SMOOTH); sw.box(0, 0, 0, 0.2, 0.2, 5.6, 7.1, C_DEEP, W_SMOOTH); sw.cyl(0, 0, 0.36, 7.1, 7.4, C_GOLD, W_SMOOTH, DOME, 0.3); }
  } else if (throne) {
    const T = F * 1.02, u = (v: number) => v * T, empty = b.r() < 0.35, seat = z + u(0.3);
    // The chair: a high carved back with horned posts, arms ending in beasts' heads.
    g.box(0, u(0.13), 0, u(0.19), u(0.035), 0, z + u(0.86), C_STONE, W_RELIEF, GABLE, u(0.1), C_STONE_TOP);
    for (const sx of [-1, 1]) {
      g.box(sx * u(0.185), u(0.13), 0, u(0.03), u(0.045), 0, z + u(0.9), C_STONE, lit ? W_GLYPH : W_ASHLAR, PYRAMID, u(0.09), C_GOLD);
      g.box(sx * u(0.17), -u(0.01), 0, u(0.034), u(0.125), 0, z + u(0.45), C_STONE, W_ASHLAR); g.cyl(sx * u(0.178), -u(0.125), u(0.043), 0, z + u(0.47), C_STONE, W_RELIEF, DOME, u(0.035), C_GOLD);
    }
    g.box(0, 0, 0, u(0.14), u(0.11), 0, seat, C_STONE, W_ASHLAR); g.box(0, -u(0.125), 0, u(0.13), u(0.04), 0, seat - u(0.03), C_STONE, W_RELIEF);
    g.cyl(0, u(0.09), u(0.07), z + u(0.72), z + u(0.73), C_GOLD, W_SMOOTH);
    if (empty) { g.cyl(0, 0, u(0.055), 0, seat + u(0.05), C_GOLD, W_SMOOTH); for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; g.box(cos(a) * u(0.045), sin(a) * u(0.045), 0, u(0.012), u(0.012), 0, seat + u(0.075), C_GOLD, W_SMOOTH, PYRAMID, u(0.03)); } }
    else {
      const f = C_FIG, p = W_SMOOTH;
      for (const sx of [-1, 1]) {
        g.box(sx * u(0.065), -u(0.075), 0, u(0.05), u(0.085), 0, seat + u(0.085), f, p); g.box(sx * u(0.07), -u(0.17), 0, u(0.04), u(0.035), 0, seat + u(0.075), f, p); g.box(sx * u(0.07), -u(0.2), 0, u(0.043), u(0.05), 0, z + u(0.05), C_GOLD, p); g.box(sx * u(0.07), -u(0.2), 0, u(0.03), u(0.012), seat - u(0.02), seat + u(0.06), C_GOLD, p);
        g.cyl(sx * u(0.145), u(0.03), u(0.055), 0, seat + u(0.3), f, p, DOME, u(0.035)); g.box(sx * u(0.165), -u(0.03), 0, u(0.03), u(0.1), 0, z + u(0.51), f, p); g.box(sx * u(0.16), u(0.03), 0, u(0.032), u(0.04), 0, seat + u(0.25), f, p);
      }
      g.box(0, u(0.035), 0, u(0.12), u(0.065), 0, seat + u(0.31), f, p); g.box(0, -u(0.025), 0, u(0.04), u(0.012), 0, seat + u(0.3), C_GOLD, p);
      const hz = seat + u(0.31), hy = u(0.02);
      g.cyl(0, hy, u(0.06), 0, hz + u(0.1), f, p, DOME, u(0.045)); g.box(0, hy - u(0.05), 0, u(0.036), u(0.022), 0, hz + u(0.035), f, p);
      for (const sx of [-1, 1]) g.box(sx * u(0.025), hy - u(0.056), 0, u(0.011), u(0.012), hz + u(0.06), hz + u(0.078), eyes, lit ? W_GLOW : p);
      g.cyl(0, hy, u(0.07), hz + u(0.09), hz + u(0.12), C_GOLD, p);
      for (let i = 0; i < 5; i++) { const a = i / 5 * TAU - Math.PI / 2; g.box(cos(a) * u(0.06), hy + sin(a) * u(0.06), 0, u(0.012), u(0.012), hz + u(0.12), hz + u(0.15), C_GOLD, p, PYRAMID, u(0.035)); }
      // A sceptre in his right hand.
      g.box(-u(0.17), -u(0.14), 0, u(0.013), u(0.013), 0, z + u(0.78), C_GOLD, p); g.cyl(-u(0.17), -u(0.14), u(0.035), z + u(0.78), z + u(0.82), lit ? C_GLOW : C_GOLD, lit ? W_GLOW : p, DOME, u(0.03));
    }
  } else {
    const pose = b.r() < 0.22 ? GLOBE : s.variant;
    figure(g, 0, 0, z, F, { pose, head: b.int(0, 2), robe: pose === STAFF || (pose === TORCH && b.r() < 0.6), eyes: lit ? C_GLOW : undefined, cape: pose !== GLOBE });
  }
  b.street(0, -(D + 1.6), 0, -16, 1.1);
  for (const sx of [-1, 1]) { const q = new Group(b, sx * (W + 0.4), -(D + 2.6), 0, 0.6, 3); q.box(0, 0, 0, 0.6, 0.6, 0, 1.1, C_STONE, W_ASHLAR); fire(q, 0, 0, 1.9, 0.5); }
  extras(b, 1 + min(2, s.parts - 1), [
    () => older(W + 4),
    // An avenue of plinths, each with a lesser figure or an urn.
    () => { for (let i = 0; i < 2; i++) for (const sx of [-1, 1]) { const q = new Group(b, sx * 2.6, -(D + 5.4 + i * 3.4), 0, 0.8, 3); q.box(0, 0, 0, 0.72, 0.72, 0, 1.2, C_STONE, W_RELIEF); if (b.r() < s.wear * 0.5) continue; if (i) { q.cyl(0, 0, 0.34, 1.2, 1.5, C_FIG, W_SMOOTH); q.cyl(0, 0, 0.5, 1.5, 2.1, C_FIG, W_SMOOTH, DOME, 0.3); } else figure(q, 0, 0, 1.2, 2.8, { pose: -1, head: 1, robe: true, metal: C_FIG }); } },
    // Pilgrims of stone, kneeling round it.
    () => { for (let i = 0; i < 4; i++) { const q = spot(b, 0.7, W + 2.8, W + 5.5, 0, 3); if (!q) continue; q.box(0, 0.1, 0, 0.42, 0.55, 0, 0.6, C_FIG, W_SMOOTH); q.box(0, 0.05, 0, 0.36, 0.3, 0, 1.3, C_FIG, W_SMOOTH); q.cyl(0, -0.08, 0.24, 1.3, 1.6, C_FIG, W_SMOOTH, DOME, 0.2); q.box(0, -0.45, 0, 0.2, 0.2, 0, 0.95, C_FIG, W_SMOOTH); } },
    // What is left of a temple's columns behind it.
    () => { for (let i = -2; i <= 2; i++) { const q = new Group(b, i * 2.5, D + 4.6, 0, 0.7, 3), h = b.ab(1.5, 5.5); column(q, 0, 0, 0.5, h, h < 4.2); } },
  ]);
  b.rubble(2 + s.parts, W + 2.5, W + 6.5, C_STONE, W_ASHLAR);
  b.k.clear(W + 3);
}

// ---- ice monolith ----------------------------------------------------------------------------------------
/** A figure frozen in the ice: a dark shape behind the face of a slab whose front stands at y = yf. */
function frozen(g: Group, x: number, yf: number, z: number, F: number, arms: number) {
  const bx = (dx: number, hl: number, z0: number, z1: number, d = 0.05, roof = FLAT, rh = 0) => g.box(x + dx * F, yf, 0, hl * F, d, z + z0 * F, z + z1 * F, C_DEEP, W_SMOOTH, roof, rh * F);
  for (const s of [-1, 1]) { bx(s * 0.09, 0.055, 0.01, 0.46); bx(s * 0.24, 0.045, arms && s > 0 ? 0.74 : 0.42, arms && s > 0 ? 1.08 : 0.78); }
  bx(0, 0.18, 0.45, 0.8, 0.06); bx(0, 0.08, 0.83, 1.0, 0.06);
  if (arms) bx(0.24, 0.025, 1.08, 1.45, 0.04); else for (const s of [-1, 1]) bx(s * 0.1, 0.022, 0.98, 1.1, 0.05);   // a raised blade, or horns
  for (const s of [-1, 1]) g.box(x + s * 0.035 * F, yf - 0.03, 0, 0.018 * F, 0.05, z + 0.9 * F, z + 0.93 * F, C_GLOW, W_GLOW);
}
/** Icicles hanging from height z along a line. */
function icicles(g: Group, b: LmB, x0: number, x1: number, y: number, z: number, n: number, len: number) {
  for (let i = 0; i < n; i++) {
    const x = x0 + (x1 - x0) * (i + b.ab(0.2, 0.8)) / n, l = len * b.ab(0.5, 1.1);
    g.cyl(x, y, 0.2, z - l * 0.5, z + 0.05, C_SNOW, W_CRYSTAL); g.cyl(x, y, 0.1, z - l, z - l * 0.45, C_SNOW, W_CRYSTAL);
  }
}
/**
 * A monolith of old ice in four builds: a slab with something huge frozen in its face, a ring of slabs with
 * lintels, a great arch hung with icicles, a crown of leaning shards; warriors frozen where they stood, a
 * giant's axe, drifts of snow, a frozen fire that still glows.
 */
export function iceMonolith(b: LmB, s: LandmarkSpec, sc: number) {
  const H = b.ab(15.5, 20) * sc, hl = b.ab(2.0, 2.5), hw = b.ab(1.4, 1.7), g = centre(b, 3.6), I = C_CRYSTAL, P = W_CRYSTAL, worn = s.wear > 0.5;
  // The monolith: slabs nested in one another, each narrower and taller, snow on the ledges.
  const slab = (q: Group, x: number, y: number, a: number, l: number, w: number, h: number) => {
    q.box(x, y, a, l, w, 0, h * 0.62, I, P); q.box(x + l * 0.04, y, a, l * 0.82, w * 0.82, 0, h * 0.82, I, P); q.box(x + l * 0.08, y, a, l * 0.6, w * 0.62, 0, h, I, P, worn ? RUIN : PYRAMID, l * 1.1);
  };
  slab(g, 0, 0, 0, hl, hw, H);
  g.box(0, 0, 0, hl + 0.7, hw + 0.7, 0, 0.9, I, P, PYRAMID, 0.6); g.box(hl * 0.7, 0.3, 0.5, 1.2, 1.0, 0, H * 0.34, I, P, PYRAMID, 1.2);
  frozen(g, 0, -hw, 1.7, min(H * 0.42, 7.2), s.variant === 0 || b.r() < 0.4 ? 1 : 0);
  const arch = () => {
    // From the monolith's side to a lesser one: a ring of blocks on a half ellipse, icicles under it.
    const sx = b.r() < 0.5 ? -1 : 1, span = 4.6, x0 = sx * (hl - 0.2), n = 6, spring = H * 0.22, rise = H * 0.22;
    slab(g, x0 + sx * (span + 1.0), 0, 0.1, 1.15, 1.05, H * 0.72);
    for (let i = 0; i < n; i++) { const t = (i + 0.5) / n, u = t * 2 - 1, zz = spring + rise * Math.sqrt(1 - u * u); g.box(x0 + sx * span * t, 0, 0, span / n / 2 + 0.04, 0.6, zz, spring + rise + 1.3, I, P, GABLE, 0.4); }
    icicles(g, b, x0 + sx * 0.9, x0 + sx * (span - 0.9), -0.3, spring + rise * 0.86, 5, 1.9);
    b.foot.push(x0 + sx * (span + 1), 0, 1.6);
  };
  const ring = () => {
    const n = b.int(6, 8), rd = b.ab(7.6, 8.6), at = (i: number): [number, number] => { const a = -Math.PI / 2 + (i + 0.5) / n * TAU; return [cos(a) * rd, sin(a) * rd]; };
    let prev = false;
    for (let i = 0; i < n; i++) {
      const [x, y] = at(i), a = atan2(y, x) + Math.PI / 2, q = new Group(b, x, y, a, 1, 3), h = 4.8;
      q.box(0, 0, 0, 0.85, 0.5, 0, h, I, P); 
      if (q.ok && prev && i % 2 && y < 1) {
        const [x0, y0] = at(i - 1), dx = (x0 - x) / 2, dy = (y0 - y) / 2, L = hypot(dx, dy);
        q.box(dx * cos(a) + dy * sin(a), -dx * sin(a) + dy * cos(a), atan2(dy, dx) - a, L + 0.6, 0.55, h, h + 0.8, I, P, GABLE, 0.3);
        for (let j = 1; j < 4; j++) { const t = j / 2; q.cyl((dx * cos(a) + dy * sin(a)) * t, (-dx * sin(a) + dy * cos(a)) * t, 0.15, h - b.ab(0.7, 1.5), h, C_SNOW, P); }
      }
      prev = q.ok;
    }
  };
  const crown = () => { const n = b.int(7, 9); for (let i = 0; i < n; i++) { const a = Math.PI * (-0.12 + 1.24 * i / (n - 1)), d = b.ab(3.4, 4.4), h = H * b.ab(0.3, 0.62), q = b.ab(0.5, 0.85); g.cyl(cos(a) * d, sin(a) * d, q, 0, h, I, P, CONE, q * 3); g.cyl(cos(a) * (d + 0.7), sin(a) * (d + 0.7), q * 0.8, 0, h * 0.5, I, P, CONE, q * 2.2); } };
  // Warriors frozen in mid-step, each in a rime of ice.
  const warriors = () => { for (let i = 0, n = b.int(3, 5); i < n; i++) { const q = spot(b, 0.8, 5, 9, 0, 3); if (!q) continue; q.cyl(0, 0, 0.75, 0, 0.35, I, P); figure(q, 0, 0, 0.35, b.ab(2.0, 2.4), { pose: [-1, SWORD, SPEAR][b.int(0, 2)], head: 1, wall: C_CRYSTAL, metal: C_DEEP }); } };
  const main = [warriors, ring, arch, crown];
  main[s.variant]();
  extras(b, 1 + min(2, s.parts - 1), [
    main[(s.variant + 1 + b.int(0, 1)) % 4 === 1 ? 0 : (s.variant + 2) % 4 === 1 ? 3 : (s.variant + 2) % 4],
    // A frost giant's axe, sunk in the ground.
    () => { const q = spot(b, 1.2, 5.5, 9, 1, 3); if (!q) return; q.cyl(0, 0, 1.2, 0, 0.3, C_SNOW, W_SMOOTH, DOME, 0.5); q.box(0, 0, 0, 0.16, 0.16, 0, 6.2, C_BARK, W_SMOOTH); q.box(0, 0, 0, 0.26, 0.24, 4.3, 5.8, C_DEEP, W_SMOOTH); for (const sx of [-1, 1]) { q.box(sx * 0.6, 0, 0, 0.42, 0.13, 4.5, 5.6, C_DEEP, W_SMOOTH); q.box(sx * 1.15, 0, 0, 0.18, 0.1, 4.1, 6.0, I, P); } },
    // A camp's fire, frozen as it burned.
    () => { const q = spot(b, 1.4, 5.5, 8.5, 0, 3); if (!q) return; q.cyl(0, 0, 0.7, 0, 0.3, C_ROCK, W_ROCK); q.cyl(0, 0, 0.4, 0, 1.1, C_GLOW, W_GLOW, CONE, 1.0); for (let i = 0; i < 5; i++) { const a = i / 5 * TAU; q.cyl(cos(a) * 0.55, sin(a) * 0.55, 0.22, 0, b.ab(0.5, 1.2), I, P, CONE, 0.6); } },
    // A longship's prow caught in the ice.
    () => { const q = spot(b, 1.8, 6, 9, 0, 3); if (!q) return; for (let i = 0; i < 5; i++) { const w = 0.95 - 0.17 * i; q.box(0, 0.9 - i * 0.62, 0, w, 0.33, 0, 1.0 + 0.13 * i * i, C_BARK, W_PLANK); } q.box(0, -2.0, 0, 0.17, 0.2, 0, 4.4, C_BARK, W_SMOOTH); q.box(0, -2.05, 0, 0.17, 0.35, 4.4, 5.0, C_GOLD, W_SMOOTH); q.box(0, 1.1, 0.3, 1.5, 0.7, 0, 0.8, I, P, PYRAMID, 0.7); },
  ]);
  for (let i = 0, n = b.int(5, 8); i < n; i++) { const a = b.r() * TAU, d = b.ab(4, 9), r = b.ab(1.0, 2.0), q = new Group(b, cos(a) * d, sin(a) * d, 0, r * 0.4, 3); q.cyl(0, 0, r, 0, 0.12, C_SNOW, W_SMOOTH, DOME, b.ab(0.25, 0.45)); }
  for (let i = 0, n = 3 + s.parts; i < n; i++) { const a = b.r() * TAU, d = b.ab(5.5, 12), r = b.ab(0.3, 0.6), q = new Group(b, cos(a) * d, sin(a) * d, 0, r, 3); q.cyl(0, 0, r, 0, b.ab(0.7, 2.2), I, P, CONE, r * 2.4); if (i & 1) q.cyl(r, r * 0.6, r * 0.6, 0, b.ab(0.3, 0.8), I, P, CONE, r * 1.4); }
  b.k.clear(6);
}

// ---- smoking altar ---------------------------------------------------------------------------------------
/** A horn sweeping out and up from (x, y, z), out along angle a. */
function horn(g: Group, x: number, y: number, z: number, a: number, k: number, wall: number) {
  const n = k < 1 ? 4 : 5, s = 3.1 / n;
  for (let i = 0; i < n; i++) { const t = i / (n - 1), o = k * 0.75 * sin(t * 2.1), r = k * (0.38 - 0.22 * t); g.cyl(x + cos(a) * o, y + sin(a) * o, r, z + k * s * i, z + k * s * (i + 1) + 0.05, wall, W_SMOOTH, i < n - 1 ? FLAT : CONE, i < n - 1 ? 0 : k * 0.7); }
}
/**
 * An altar on a terraced pyramid of basalt: a stair up the front, lava running down channels in its sides into
 * basins, a fire on top under its smoke; great horns, fire bowls, a ring of spikes or an idol watching over it;
 * horned pillars, cages, bone piles and obsidian round it.
 */
export function smokingAltar(b: LmB, s: LandmarkSpec, sc: number) {
  const n = 4, w0 = b.ab(5.0, 5.9) * sc, t = b.ab(1.35, 1.65), wk = (k: number) => w0 * (1 - 0.2 * k), g = centre(b, w0 + 1.2), R = C_ROCK, B = W_BASALT, top = n * t;
  for (let k = 0; k < n; k++) { g.box(0, 0, 0, wk(k), wk(k), 0, t * (k + 1), R, k === 1 ? W_RELIEF : B); }
  // The stair, between low walls.
  const st = 6, y1 = -wk(n - 1), y0 = -(w0 + 1.9);
  for (let i = 0; i < st; i++) { const y = y0 + (y1 - y0) * (i + 0.5) / st; g.box(0, y, 0, 1.05, (y1 - y0) / st / 2 + 0.03, 0, top * (i + 1) / st, C_STONE, W_ASHLAR); }
  for (const sx of [-1, 1]) for (let i = 0; i < 3; i++) { const y = y0 + (y1 - y0) * (i + 0.5) / 3; g.box(sx * 1.32, y, 0, 0.27, (y1 - y0) / 6 + 0.02, 0, top * (i + 1) / 3 + 0.5, R, W_SMOOTH); }
  // Lava down the sides (not the stair's), terrace by terrace, into a basin at the foot.
  const sides = s.variant % 2 ? [0, 1] : [0, 1, 2];
  for (const q of sides) {
    const a = q * Math.PI / 2 , ca = cos(a), sa = sin(a);
    for (let k = 0; k < n; k++) { const e = wk(k) + 0.24, i = k < n - 1 ? wk(k + 1) : 0.9; g.box(ca * (e + i) / 2, sa * (e + i) / 2, a, (e - i) / 2, 0.42, 0, t * (k + 1) + 0.1, C_GLOW, W_GLOW); }
    const d = w0 + 1.35; g.cyl(ca * d, sa * d, 1.3, 0, 0.62, R, W_ROCK); g.cyl(ca * d, sa * d, 1.0, 0, 0.68, C_GLOW, W_GLOW);
  }
  // The altar and its fire, and the smoke.
  g.cyl(0, 0, 1.25, 0, top + 0.4, R, W_SMOOTH); g.cyl(0, 0, 0.85, 0, top + 1.2, R, B); g.cyl(0, 0, 1.2, top + 1.2, top + 1.6, C_STONE, W_ASHLAR);
  flames(g, 0, 0, 0.84, top + 1.6, b.ab(2.8, 3.5));
  for (const [dx, dy, r] of [[0.7, 0.2, 0.3], [-0.6, 0.35, 0.26]]) g.cyl(dx, dy, r, top + 1.6, top + 2.2, C_GLOW, W_GLOW, CONE, 1.3);
  const sa = b.r() * TAU;
  for (let i = 0; i < 5; i++) { const d = 0.1 + 0.16 * i * i, r = [0.5, 0.75, 0.95, 1.1, 0.8][i]; g.cyl(cos(sa) * d, sin(sa) * d, r, top + 4.7 + i * 0.95, top + 5.5 + i * 0.95, C_DEEP, W_SMOOTH, DOME, r * 0.8); }
  const w3 = wk(n - 1) - 0.55, w1 = wk(0) - 0.6;
  switch (s.variant) {
    case 0: for (const sx of [-1, 1]) horn(g, sx * (w3 - 0.3), 0.6, top, sx > 0 ? 0 : Math.PI, b.ab(1.5, 1.8), C_LIGHT); break;
    case 1: for (const sx of [-1, 1]) for (const sy of [-1, 1]) { g.box(sx * w3, sy * w3, 0, 0.36, 0.36, 0, top + 3.4, R, B); g.cyl(sx * w3, sy * w3, 0.62, top + 3.4, top + 3.8, C_STONE, W_ASHLAR); flames(g, sx * w3, sy * w3, 0.34, top + 3.8, 1.5); } break;
    case 2: for (let i = 0; i < 9; i++) { const a = -0.35 + i / 8 * (Math.PI + 0.7); g.cyl(cos(a) * (w3 + 0.1), sin(a) * (w3 + 0.1), 0.32, 0, top + 1.4 + 2.6 * sin(max(0, a)), R, B, CONE, 1.5); } break;
    default: {
      // An idol behind the fire: a horned head with burning eyes and mouth.
      const y = w3 - 0.25; g.box(0, y, 0, 1.5, 0.75, 0, top + 4.6, R, W_SMOOTH, GABLE, 0.8); g.box(0, y - 0.7, 0, 1.2, 0.2, top + 3.5, top + 3.95, R, B);
      for (const sx of [-1, 1]) { g.box(sx * 0.6, y - 0.74, 0, 0.32, 0.12, top + 2.95, top + 3.35, C_GLOW, W_GLOW); horn(g, sx * 1.45, y, top + 3.4, sx > 0 ? 0 : Math.PI, 1.15, C_LIGHT); }
      g.box(0, y - 0.74, 0, 0.75, 0.12, top + 1.3, top + 2.0, C_GLOW, W_GLOW); for (const x of [-0.45, 0, 0.45]) g.box(x, y - 0.84, 0, 0.1, 0.08, top + 1.65, top + 2.0, C_LIGHT, W_SMOOTH);
    }
  }
  // Spikes at the corners of the lowest terrace.
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) g.cyl(sx * w1, sy * w1, 0.45, 0, t + b.ab(1.2, 2.2), R, B, CONE, 1.7);
  b.street(0, y0 - 0.4, 0, -16, 1.1);
  const f = w0 + 1.4;
  extras(b, 1 + min(2, s.parts - 1), [
    // Horned pillars along the way in.
    () => { for (const sx of [-1, 1]) { const q = new Group(b, sx * 2.5, y0 - 1.8, 0, 0.8, 3); q.box(0, 0, 0, 0.62, 0.62, 0, 0.6, R, W_SMOOTH); q.box(0, 0, 0, 0.42, 0.42, 0, 4.2, R, B); q.box(0, 0, 0, 0.6, 0.6, 4.2, 4.6, R, W_SMOOTH); for (const h of [-1, 1]) horn(q, h * 0.35, 0, 4.4, h > 0 ? 0 : Math.PI, 0.72, C_LIGHT); } },
    // Bones: a great beast's ribs and skull.
    () => { const q = spot(b, 2.0, f + 2.2, f + 4.2, 0, 3); if (!q) return; q.box(0, 0, 0, 1.9, 0.2, 0, 0.35, C_LIGHT, W_SMOOTH); for (let i = 0; i < 4; i++) for (const sy of [-1, 1]) { const x = -1.5 + i * 0.85, h = 2.1 - 0.25 * Math.abs(i - 1); q.box(x, sy * 0.95, 0, 0.11, 0.12, 0, h, C_LIGHT, W_SMOOTH); q.box(x, sy * 0.6, 0, 0.11, 0.4, h - 0.1, h + 0.12, C_LIGHT, W_SMOOTH); } q.box(2.4, 0, 0, 0.55, 0.45, 0, 0.9, C_LIGHT, W_SMOOTH, DOME, 0); q.box(3.05, 0, 0, 0.3, 0.3, 0, 0.55, C_LIGHT, W_SMOOTH); for (const sy of [-1, 1]) q.box(2.65, sy * 0.4, 0, 0.13, 0.08, 0.5, 0.72, C_SLIT, W_SMOOTH); },
    // Fire bowls on tall stands.
    () => { for (let i = 0; i < 3; i++) { const q = spot(b, 0.9, f + 1.4, f + 4, 0, 3); if (!q) continue; q.cyl(0, 0, 0.8, 0, 0.5, R, W_SMOOTH); fire(q, 0, 0, 3.0, 0.52); } },
    // A cracked vent with lava in it, and slabs heaved up round it.
    () => { const q = spot(b, 1.9, f + 2, f + 4.5, 0, 3); if (!q) return; q.cyl(0, 0, 1.6, 0, 0.7, R, W_ROCK, DOME, 0.5); q.cyl(0, 0, 0.62, 0, 1.45, R, B); q.cyl(0, 0, 0.46, 0, 1.5, C_GLOW, W_GLOW); for (let i = 0; i < 5; i++) { const a = i / 5 * TAU; q.box(cos(a) * 1.35, sin(a) * 1.35, a + Math.PI / 2, 0.42, 0.2, 0, b.ab(0.9, 1.9), R, B, RUIN); } },
    // Kneeling worshippers in stone, facing the fire.
    () => { for (let i = 0; i < 5; i++) { const q = spot(b, 0.65, f + 1.2, f + 3.4, 0, 3); if (!q) continue; q.box(0, 0.1, 0, 0.4, 0.55, 0, 0.6, C_STONE, W_SMOOTH); q.box(0, 0.1, 0, 0.32, 0.27, 0, 1.25, C_STONE, W_SMOOTH); q.cyl(0, 0, 0.24, 1.25, 1.5, C_STONE, W_SMOOTH, CONE, 0.45); } },
  ]);
  for (let i = 0; i < 3 + s.parts; i++) { const a = b.r() * TAU, d = b.ab(f + 0.8, 14), r = b.ab(0.3, 0.65), q = new Group(b, cos(a) * d, sin(a) * d, 0, r, 3); q.cyl(0, 0, r, 0, b.ab(0.8, 3.0), R, B, CONE, r * 2.6); if (i & 1) q.cyl(-r, r * 0.5, r * 0.6, 0, b.ab(0.3, 1.1), R, B, CONE, r * 1.5); }
  b.k.clear(f + 1);
}
