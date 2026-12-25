// 3D landmarks (Todd 2026-12-20: "I don't want to use the 2D icons anymore. I want each landmark to be 3D
// and to be generated somehow so that it's unique"). Every chunk landmark is built from the same solids as
// the towns and castles (structures.ts: boxes and cylinders with roofs, now also hanging over open ground),
// from its look (landmarks.ts: archetype, height, parts, variant, wear, moss, glow, colours, hash). The
// archetype sets what it is (a ruined tower, an arch, an ancient tree, a shrine, a crystal spire, a dwarven
// gate, a lighthouse, a drowned shrine, an obelisk, a statue, an ice monolith, a smoking altar); the hash
// sets everything else: its turn, its proportions, how many shards or pillars or roots, which extras stand
// round it (rubble, a curtain wall, a stair turret, a road, lanterns, standing stones, braziers, drifts),
// so no two are the same. Pure and deterministic like every layout.
//
// Local frame: tiles, origin at the landmark's spot. `core` pieces always stand on one ground level;
// `decor` pieces only where the ground is open and walkable. A piece with z0 > 0 hangs over open ground
// (an arch's span, a crown of leaves, a roof on pillars) and is walked under.
import { ihash, u01 } from './noise';
import type { LandmarkSpec } from './landmarks';
import {
  C_BARK, C_CRYSTAL, C_DOOR, C_FIG, C_GLOW, C_GOLD, C_LEAF, C_LIGHT, C_PLASTER, C_ROCK, C_ROOF, C_ROOF2, C_SNOW, C_STONE, C_STONE_TOP,
  C_TOWER_ROOF, C_WATER, C_WOOD, CONE, CRENEL, DOME, FLAT, GABLE, HIP, PYRAMID, RUIN, W_ASHLAR, W_BARK, W_BASALT, W_CRYSTAL, W_GATE,
  W_GLOW, W_GLYPH, W_HOUSE, W_LEAF, W_LIGHT, W_ROCK, W_STONE, W_WATER, type Elem,
} from './structures';

/** What structures.ts lends the builder (local tiles, before the landmark's turn is applied by the builder). */
export interface LmKit {
  box(cx: number, cy: number, ax: number, ay: number, hl: number, hw: number, h: number, roof: number, rh: number, wall: number, roofc: number, pat: number, side?: number): Elem;
  cyl(cx: number, cy: number, r: number, h: number, roof: number, rh: number, wall: number, roofc: number, pat: number): Elem;
  core(e: Elem): void;
  /** Placed only on open walkable ground (and its own ground level); false if it did not fit. */
  decor(e: Elem, steep?: number): boolean;
  street(x0: number, y0: number, x1: number, y1: number, hw: number): void;
  /** No trees within r of the spot (a glade round it). */
  clear(r: number): void;
  walkable(u: number, v: number): boolean;
  /** Set the ground `join`ed pieces share: the lowest within r of the spot. */
  ground(u: number, v: number, r: number): void;
  /** Placed as it is, on the ground last set. */
  join(e: Elem): void;
}

/** Builder state: the kit, the landmark's randoms and its turn. */
export class LmB {
  private n = 0;
  readonly cs: number; readonly sn: number;
  /** Footprints of the core (x, y, r), so outlying pieces keep off it. */
  readonly foot: number[] = [];
  /** Heights passed to lift are in the builder's own units: times this (LM_GROW for the land's landmarks). */
  g = 1;
  constructor(readonly k: LmKit, readonly s: LandmarkSpec) {
    const a = this.r() * Math.PI * 2;
    this.cs = Math.cos(a); this.sn = Math.sin(a);
  }
  /** The next deterministic random 0..1. */
  r() { return u01(ihash(this.s.hash, this.n++, 0x3d3d)); }
  /** Random in [a, b). */
  ab(a: number, b: number) { return a + (b - a) * this.r(); }
  /** Random integer in [a, b]. */
  int(a: number, b: number) { return a + Math.floor(this.r() * (b - a + 1)); }
  /** Local (x, y) turned into the structure's frame. */
  px(x: number, y: number) { return x * this.cs - y * this.sn; }
  py(x: number, y: number) { return x * this.sn + y * this.cs; }
  /** A box centred at local (x, y), its length along local angle a. */
  box(x: number, y: number, a: number, hl: number, hw: number, h: number, roof: number, rh: number, wall: number, roofc: number, pat: number, side = 0) {
    const ax = Math.cos(a), ay = Math.sin(a);
    return this.k.box(this.px(x, y), this.py(x, y), ax * this.cs - ay * this.sn, ax * this.sn + ay * this.cs, hl, hw, h, roof, rh, wall, roofc, pat, side);
  }
  cyl(x: number, y: number, r: number, h: number, roof: number, rh: number, wall: number, roofc: number, pat: number) {
    return this.k.cyl(this.px(x, y), this.py(x, y), r, h, roof, rh, wall, roofc, pat);
  }
  /** Hang e over open ground from z0 up. */
  lift(e: Elem, z0: number) { e.z0 = z0 * this.g; e.open = true; return e; }
  open(e: Elem) { e.open = true; return e; }
  core(e: Elem, x: number, y: number, r: number) { this.k.core(e); this.foot.push(x, y, r); return e; }
  coreE(e: Elem) { this.k.core(e); return e; }
  /** Clear of the core's footprints by `gap`. */
  free(x: number, y: number, r: number, gap = 0.6) {
    for (let i = 0; i < this.foot.length; i += 3) if (Math.hypot(x - this.foot[i], y - this.foot[i + 1]) < r + this.foot[i + 2] + gap) return false;
    return true;
  }
  decor(e: Elem, x: number, y: number, r: number, steep = 2.5) { return this.free(x, y, r) && this.k.decor(e, steep); }
  street(x0: number, y0: number, x1: number, y1: number, hw: number) { this.k.street(this.px(x0, y0), this.py(x0, y0), this.px(x1, y1), this.py(x1, y1), hw); }
  /** Scattered fallen blocks between radius r0 and r1. */
  rubble(n: number, r0: number, r1: number, wall = C_STONE, pat = W_STONE) {
    for (let i = 0; i < n; i++) {
      const a = this.r() * Math.PI * 2, d = this.ab(r0, r1), x = Math.cos(a) * d, y = Math.sin(a) * d;
      const hl = this.ab(0.3, 0.75), hw = this.ab(0.25, 0.55);
      this.decor(this.open(this.box(x, y, this.r() * Math.PI, hl, hw, this.ab(0.3, 0.9), this.r() < 0.5 ? RUIN : FLAT, 0, wall, C_STONE_TOP, pat)), x, y, hl, 3);
    }
  }
  /** A ring of n standing stones at radius rr (some fallen or missing with wear). */
  stones(n: number, rr: number, hgt: number, pat = W_ASHLAR, wall = C_STONE) {
    const a0 = this.r() * Math.PI * 2;
    for (let i = 0; i < n; i++) {
      if (this.r() < this.s.wear * 0.4) continue;
      const a = a0 + i / n * Math.PI * 2, x = Math.cos(a) * rr, y = Math.sin(a) * rr, fallen = this.r() < this.s.wear * 0.3;
      const e = fallen ? this.open(this.box(x, y, a + Math.PI / 2, this.ab(0.9, 1.3), 0.4, 0.55, FLAT, 0, wall, C_STONE_TOP, pat))
        : this.box(x, y, a + Math.PI / 2, this.ab(0.38, 0.55), this.ab(0.3, 0.42), hgt * this.ab(0.75, 1.15), this.r() < 0.4 ? RUIN : FLAT, 0, wall, C_STONE_TOP, pat);
      this.decor(e, x, y, 0.7, 3);
    }
  }
  /** A brazier: a stone bowl on a post with fire in it. */
  brazier(x: number, y: number, hgt = 1.1) {
    if (!this.decor(this.cyl(x, y, 0.45, hgt, FLAT, 0, C_STONE, C_STONE_TOP, W_ASHLAR), x, y, 0.5)) return;
    this.k.decor(this.lift(this.cyl(x, y, 0.32, hgt + 0.75, CONE, 0.6, C_GLOW, C_GLOW, W_GLOW), hgt), 9);
  }
}

/** Build landmark `s` with the kit. */
export function buildLandmark(k0: LmKit, s: LandmarkSpec) {
  const G = LM_GROW;
  const k: LmKit = {
    ...k0,
    box: (cx, cy, ax, ay, hl, hw, h, roof, rh, wall, roofc, pat, side) => k0.box(cx * G, cy * G, ax, ay, hl * G, hw * G, h * G, roof, rh * G, wall, roofc, pat, side),
    cyl: (cx, cy, r, h, roof, rh, wall, roofc, pat) => k0.cyl(cx * G, cy * G, r * G, h * G, roof, rh * G, wall, roofc, pat),
    street: (x0, y0, x1, y1, hw) => k0.street(x0 * G, y0 * G, x1 * G, y1 * G, hw * G),
    clear: r => k0.clear(r * G),
    walkable: (u, v) => k0.walkable(u * G, v * G),
    ground: (u, v, r) => k0.ground(u * G, v * G, r * G),
  };
  const b = new LmB(k, s);
  b.g = G;
  BUILD[s.archetype](b, s);
  // Lights drift round every landmark: a few fireflies at a plain one, a ring of wisps at one with a glow of its own.
  for (let i = 0, n = s.glowK > 0 ? 4 + s.parts : 2; i < n; i++) {
    const a = b.r() * Math.PI * 2, d = b.ab(2.4, 7), z = b.ab(1.1, 5.2), x = Math.cos(a) * d, y = Math.sin(a) * d;
    if (b.free(x, y, 0.3)) k.decor(b.lift(b.cyl(x, y, 0.1, z + 0.2, DOME, 0.1, C_GLOW, C_GLOW, W_GLOW), z), 9);
  }
}

/**
 * Every land landmark is built this much bigger than its builder's own numbers (Todd 2026-12-25: "make them
 * bigger"): one rule for all of them, so each keeps its proportions.
 */
export const LM_GROW = 1.3;

/** Overall size: the look's height against its archetype's usual one (0.82 .. 1.18). */
const BASE_H: Record<string, number> = {
  'ruined-tower': 46, 'stone-arch': 34, 'ancient-tree': 50, 'forest-shrine': 30, 'crystal-spire': 46, 'dwarven-gate': 38,
  'lighthouse': 54, 'sunken-shrine': 30, 'obelisk': 48, 'statue': 42, 'ice-monolith': 44, 'smoking-altar': 30,
};
const scaleOf = (s: LandmarkSpec) => s.h / (BASE_H[s.archetype] ?? 40);
const TAU = Math.PI * 2;

const BUILD: Record<LandmarkSpec['archetype'], (b: LmB, s: LandmarkSpec) => void> = {
  // A broken watchtower: one or twin round towers, ruined tops (or still roofed), an annex, buttresses, a
  // stair turret, stretches of an old curtain wall and fallen stones round it.
  'ruined-tower': (b, s) => {
    const sc = scaleOf(s), H = b.ab(13, 18) * sc, rad = b.ab(2.0, 2.8) + (s.variant % 2) * 0.3, worn = s.wear > 0.35;
    const towers: [number, number, number][] = s.twin ? [[-(rad + 1.3), 0, 0.82], [rad + 1.3, 0, 1]] : [[0, 0, 1]];
    const roofed = !worn && s.variant === 3;
    for (const [x, y, k] of towers) {
      b.core(b.cyl(x, y, rad * (0.9 + 0.1 * k), H * k, worn ? RUIN : roofed ? CONE : CRENEL, roofed ? rad * 1.7 : 0, C_STONE, C_TOWER_ROOF, W_STONE), x, y, rad);
    }
    if (s.twin) b.core(b.box(0, 0, 0, rad + 0.6, 0.9, H * 0.42, worn ? RUIN : CRENEL, 0, C_STONE, C_STONE_TOP, W_STONE), 0, 0, 1);
    // Annex: a lower hall against the tower.
    if (s.variant !== 2) {
      const a = b.r() * TAU, d = rad + 1.9, hl = b.ab(2.0, 2.8);
      const x = Math.cos(a) * d, y = Math.sin(a) * d;
      b.core(b.box(x, y, a + Math.PI / 2, hl, b.ab(1.4, 1.8), b.ab(3.8, 5.5) * sc, worn ? RUIN : GABLE, 2, C_STONE, C_ROOF2, W_STONE), x, y, 1.6);
    }
    // A stair turret clinging to the side.
    if (s.parts >= 3 || s.variant === 2) {
      const a = b.r() * TAU, d = rad + 0.6, x = Math.cos(a) * d, y = Math.sin(a) * d;
      b.core(b.cyl(x, y, 0.95, H * b.ab(0.72, 1.08), worn ? RUIN : CONE, 1.8, C_STONE, C_TOWER_ROOF, W_STONE), x, y, 0.95);
    }
    // Buttresses.
    const nb = b.int(2, 4), a0 = b.r() * TAU;
    for (let i = 0; i < nb; i++) {
      const a = a0 + i / nb * TAU, d = rad + 0.35, x = Math.cos(a) * d, y = Math.sin(a) * d;
      b.coreE(b.box(x, y, a, 0.6, 0.38, H * b.ab(0.25, 0.4), PYRAMID, 0.5, C_STONE, C_STONE_TOP, W_STONE));
    }
    // What is left of a curtain wall.
    const nw = b.int(3, 6), wr = b.ab(6.2, 8.2), w0 = b.r() * TAU;
    for (let i = 0; i < nw; i++) {
      const a = w0 + i / nw * TAU + b.ab(-0.2, 0.2), x = Math.cos(a) * wr, y = Math.sin(a) * wr, hl = b.ab(0.8, 1.7);
      b.decor(b.box(x, y, a + Math.PI / 2, hl, 0.55, b.ab(1.4, 3.2), RUIN, 0, C_STONE, C_STONE_TOP, W_STONE), x, y, hl, 3);
    }
    b.rubble(6 + s.parts * 2, rad + 1.2, rad + 5);
    b.k.clear(rad + 2);
  },

  // A great stone arch over a forgotten road: two pillars with imposts, a ring of wedge stones (hanging
  // over the road, walked under), a keystone of runes; broken ones lose half the ring. Variants: side
  // arches, standing stones along the road.
  'stone-arch': (b, s) => {
    const sc = scaleOf(s), span = (b.ab(4.8, 6.4) + s.parts * 0.5) * sc, H = b.ab(8, 10.5) * sc;
    const pw = b.ab(0.8, 1.15), pd = b.ab(0.95, 1.35), broken = s.wear > 0.6;
    const spring = H * b.ab(0.5, 0.6), rise = H - 1.25 - spring, half = span / 2;
    const glyph = s.glowK > 0 ? W_GLYPH : W_ASHLAR;
    // Pillars, at the ends of the span (local x), the road running along local y.
    for (const sx of [-1, 1]) {
      const x = sx * (half + pw), stub = broken && sx > 0;
      b.core(b.box(x, 0, 0, pw, pd, stub ? H * 0.55 : H, stub ? RUIN : FLAT, 0, C_STONE, C_STONE_TOP, W_ASHLAR), x, 0, pw);
      if (!stub) b.coreE(b.lift(b.box(x, 0, 0, pw + 0.28, pd + 0.28, spring + 0.45, FLAT, 0, C_STONE, C_STONE_TOP, W_ASHLAR), spring - 0.2));
      // A plinth at the foot.
      b.coreE(b.open(b.box(x, 0, 0, pw + 0.35, pd + 0.35, 0.55, FLAT, 0, C_STONE, C_STONE_TOP, W_ASHLAR)));
    }
    // The ring: wedge stones whose undersides follow a half ellipse.
    const n = 9 + 2 * (s.variant % 2), w = span / n;
    for (let i = 0; i < n; i++) {
      if (broken && i > n * 0.58) break;
      const xm = -half + (i + 0.5) * w, z0 = spring + rise * Math.sqrt(Math.max(0, 1 - (xm / half) ** 2));
      const key = i === (n - 1) / 2;
      const e = b.box(xm, 0, 0, w / 2 + 0.03, pd * 0.94, H + (key ? 0.55 : 0), key ? PYRAMID : FLAT, key ? 0.4 : 0, key ? C_GOLD : C_STONE, C_STONE_TOP, key ? glyph : W_ASHLAR);
      b.coreE(b.lift(e, z0));
    }
    // Over the pillars: the ring's ends rest on them.
    if (!broken) for (const sx of [-1, 1]) b.coreE(b.lift(b.box(sx * (half + pw * 0.5), 0, 0, pw * 0.5 + 0.2, pd * 0.94, H, FLAT, 0, C_STONE, C_STONE_TOP, W_ASHLAR), spring + 0.4));
    // Side arches (a triumphal gate).
    if (s.variant === 2 && !broken) {
      const sp2 = span * 0.42, H2 = H * 0.62, sp2h = sp2 / 2;
      for (const sx of [-1, 1]) {
        const xo = sx * (half + 2 * pw + sp2h), xp = sx * (half + 2 * pw + sp2 + pw * 0.8);
        b.core(b.box(xp, 0, 0, pw * 0.8, pd * 0.9, H2, FLAT, 0, C_STONE, C_STONE_TOP, W_ASHLAR), xp, 0, pw);
        const m = 5;
        for (let i = 0; i < m; i++) {
          const xm = -sp2h + (i + 0.5) * sp2 / m, z0 = H2 * 0.55 + (H2 * 0.45 - 0.9) * Math.sqrt(Math.max(0, 1 - (xm / sp2h) ** 2));
          b.coreE(b.lift(b.box(xo + xm, 0, 0, sp2 / m / 2 + 0.03, pd * 0.88, H2, FLAT, 0, C_STONE, C_STONE_TOP, W_ASHLAR), z0));
        }
      }
    }
    // Fallen wedge stones under a broken arch.
    if (broken) for (let i = 0; i < 4; i++) {
      const x = half * b.ab(0.2, 1.4), y = b.ab(-2.5, 2.5);
      b.decor(b.open(b.box(x, y, b.r() * Math.PI, b.ab(0.45, 0.7), b.ab(0.4, 0.6), b.ab(0.5, 0.9), FLAT, 0, C_STONE, C_STONE_TOP, W_ASHLAR)), x, y, 0.6, 3);
    }
    // The old road through it, and (some) standing stones along it.
    b.street(0, -10, 0, 10, 1.1);
    if (s.variant === 3 || s.parts >= 4) for (const y of [-4.5, -7, 4.5, 7]) for (const sx of [-1, 1]) {
      const x = sx * 2.4;
      b.decor(b.box(x, y, 0, 0.4, 0.4, b.ab(1.4, 2.4), RUIN, 0, C_STONE, C_STONE_TOP, W_ASHLAR), x, y, 0.5, 3);
    }
    b.rubble(2 + s.parts, half + 2, half + 6, C_STONE, W_ASHLAR);
    b.k.clear(half + 2);
  },

  // An ancient tree: a gnarled trunk with buttress roots, great limbs and a crown of leaf clumps hanging
  // over a glade (walked under); weeping ones trail curtains of leaves; some bear glowing fruit.
  'ancient-tree': (b, s) => {
    const sc = scaleOf(s), weep = /weeping|willow/i.test(s.name), tr = b.ab(1.0, 1.45) * sc, th = b.ab(5.5, 7.5) * sc;
    const fruit = s.glowK > 0;
    b.core(b.cyl(0, 0, tr, th + 1.6, FLAT, 0, C_BARK, C_BARK, W_BARK), 0, 0, tr);
    // Gnarls: lobes round the foot of the trunk.
    const nl = b.int(2, 3);
    for (let i = 0; i < nl; i++) {
      const a = b.r() * TAU, d = tr * 0.55;
      b.coreE(b.cyl(Math.cos(a) * d, Math.sin(a) * d, tr * b.ab(0.55, 0.75), th * b.ab(0.35, 0.8), FLAT, 0, C_BARK, C_BARK, W_BARK));
    }
    // Buttress roots.
    const nr = b.int(5, 8), a0 = b.r() * TAU;
    for (let i = 0; i < nr; i++) {
      const a = a0 + (i + b.ab(-0.25, 0.25)) / nr * TAU, len = b.ab(1.1, 2.0), d = tr + len * 0.7;
      b.coreE(b.box(Math.cos(a) * d, Math.sin(a) * d, a, len, b.ab(0.3, 0.45), b.ab(0.45, 1.0), GABLE, 0.35, C_BARK, C_BARK, W_BARK));
    }
    // Limbs, hanging over the glade.
    const nlimb = s.parts + 2;
    for (let i = 0; i < nlimb; i++) {
      const a = a0 + (i + 0.5) / nlimb * TAU, len = b.ab(1.6, 2.4), d = tr + len - 0.3, z = th * b.ab(0.72, 1.0);
      b.coreE(b.lift(b.box(Math.cos(a) * d, Math.sin(a) * d, a, len, 0.36, z + 0.65, FLAT, 0, C_BARK, C_BARK, W_BARK), z));
    }
    // The crown: a big middle clump, a ring of clumps, a few on top.
    const leaf = (x: number, y: number, r: number, z0: number, tall: number, rh: number) => {
      const e = b.lift(b.cyl(x, y, r, z0 + tall, DOME, rh, C_LEAF, C_LEAF, W_LEAF), z0);
      if (fruit) e.side = 1;
      b.coreE(e);
    };
    leaf(0, 0, b.ab(3.0, 3.8) * sc, th + 0.5, 1.4, b.ab(2.2, 3.0));
    const nc = b.int(5, 8), c0 = b.r() * TAU;
    for (let i = 0; i < nc; i++) {
      const a = c0 + (i + b.ab(-0.2, 0.2)) / nc * TAU, d = b.ab(2.4, 3.8) * sc;
      leaf(Math.cos(a) * d, Math.sin(a) * d, b.ab(1.8, 2.6) * sc, th - b.ab(0.2, 1.4) - (weep ? 1 : 0), b.ab(1.0, 1.6), b.ab(1.3, 2.0));
    }
    for (let i = 0, nt = b.int(1, 3); i < nt; i++) {
      const a = b.r() * TAU, d = b.ab(0.6, 1.8);
      leaf(Math.cos(a) * d, Math.sin(a) * d, b.ab(1.6, 2.2), th + 2.2 + b.ab(0, 1.2), 1.0, b.ab(1.4, 2.0));
    }
    // Weeping curtains.
    if (weep) for (let i = 0, nw = b.int(8, 12); i < nw; i++) {
      const a = i / nw * TAU + b.ab(-0.15, 0.15), d = b.ab(3.6, 4.6) * sc;
      b.coreE(b.lift(b.cyl(Math.cos(a) * d, Math.sin(a) * d, b.ab(0.55, 0.85), th + 0.4, FLAT, 0, C_LEAF, C_LEAF, W_LEAF), b.ab(1.4, 2.6)));
    }
    // A fairy ring (mushrooms) or old stones round the glade.
    if (s.variant === 1) for (let i = 0, nm = b.int(9, 14), rr = b.ab(6, 7.5); i < nm; i++) {
      const a = i / nm * TAU, x = Math.cos(a) * rr, y = Math.sin(a) * rr;
      b.decor(b.open(b.cyl(x, y, b.ab(0.25, 0.4), b.ab(0.35, 0.6), DOME, 0.25, C_PLASTER, C_ROOF2, W_ASHLAR)), x, y, 0.4, 3);
    } else if (s.variant === 3) b.stones(b.int(5, 8), b.ab(6.5, 8), 1.6);
    b.k.clear(4);
  },

  // A forest shrine: a stone platform with steps, pillars (stone or lacquered), a roof hanging on them
  // (hipped or pyramid, sometimes two tiers), a glowing stone or a well inside, a lantern-lit path,
  // sometimes a gateway of two posts and beams.
  'forest-shrine': (b, s) => {
    const sc = scaleOf(s), well = s.variant === 3 || /well|spring/i.test(s.name);
    const pw = b.ab(2.3, 3.0) * sc, PH = b.ab(3.4, 4.4) * sc, rh = b.ab(1.6, 2.4), lacquer = b.r() < 0.5;
    b.coreE(b.open(b.box(0, 0, 0, pw + 0.7, pw + 0.7, 0.4, FLAT, 0, C_STONE, C_STONE_TOP, W_ASHLAR)));
    b.coreE(b.open(b.box(0, -(pw + 1.25), 0, 1.4, 0.45, 0.2, FLAT, 0, C_STONE, C_STONE_TOP, W_ASHLAR)));
    const six = s.parts >= 3 && !well;
    const pts: [number, number][] = [[-pw, -pw], [pw, -pw], [-pw, pw], [pw, pw]];
    if (six) pts.push([-pw, 0], [pw, 0]);
    for (const [x, y] of pts) b.core(b.cyl(x, y, 0.38, PH, FLAT, 0, lacquer ? C_ROOF : C_STONE, C_STONE_TOP, W_ASHLAR), x, y, 0.4);
    // Roof on the pillars, maybe a second tier.
    b.coreE(b.lift(b.box(0, 0, 0, pw + 1.2, pw + 1.2, PH + 0.45, s.variant % 2 ? HIP : PYRAMID, rh, C_WOOD, C_ROOF, W_ASHLAR), PH));
    if (b.r() < 0.5) {
      const z = PH + 0.45 + rh * 0.42;
      b.coreE(b.lift(b.box(0, 0, 0, (pw + 1.2) * 0.55, (pw + 1.2) * 0.55, z + 0.7, PYRAMID, rh * 0.85, C_WOOD, C_ROOF, W_ASHLAR), z));
    }
    if (well) {
      b.coreE(b.open(b.cyl(0, 0, 1.05, 0.85, FLAT, 0, C_STONE, C_STONE_TOP, W_ASHLAR)));
      b.coreE(b.open(b.cyl(0, 0, 0.75, 0.8, FLAT, 0, C_WATER, C_WATER, W_WATER)));
    } else {
      b.coreE(b.open(b.cyl(0, 0, 0.55, 0.7, FLAT, 0, C_STONE, C_STONE_TOP, W_ASHLAR)));
      b.coreE(b.open(b.cyl(0, 0, 0.42, 1.7, DOME, 0.3, C_STONE, C_GLOW, s.glowK > 0 ? W_GLYPH : W_ASHLAR)));
    }
    // A stone path out of the front, with lanterns.
    b.street(0, -(pw + 1.4), 0, -(pw + 9), 0.8);
    for (const y of [-(pw + 3.2), -(pw + 6)]) for (const sx of [-1, 1]) {
      const x = sx * 1.5;
      if (b.decor(b.cyl(x, y, 0.22, 1.3, FLAT, 0, C_STONE, C_STONE_TOP, W_ASHLAR), x, y, 0.3)) b.k.decor(b.lift(b.box(x, y, 0, 0.3, 0.3, 1.85, PYRAMID, 0.3, C_GLOW, C_ROOF, W_GLOW), 1.3), 9);
    }
    // A gateway of two posts and two beams at the path's start.
    if (s.variant === 1 || s.parts >= 4) {
      const y = -(pw + 8), post = lacquer ? C_ROOF : C_WOOD;
      for (const sx of [-1, 1]) b.decor(b.cyl(sx * 1.7, y, 0.3, 3.4, FLAT, 0, post, post, W_ASHLAR), sx * 1.7, y, 0.3, 3);
      b.k.decor(b.lift(b.box(0, y, 0, 2.6, 0.3, 3.55, FLAT, 0, post, post, W_ASHLAR), 3.05), 9);
      b.k.decor(b.lift(b.box(0, y, 0, 2.0, 0.22, 2.6, FLAT, 0, post, post, W_ASHLAR), 2.3), 9);
    }
    b.k.clear(pw + 3);
  },

  // A crystal spire: a great faceted shard rising from a rocky bed, lesser shards round it, outlying
  // clusters breaking through the ground; veins of light inside.
  'crystal-spire': (b, s) => {
    const sc = scaleOf(s), H = b.ab(10, 14.5) * sc, glass = /glass|prism|crystal/i.test(s.name);
    for (let i = 0, n = b.int(2, 4); i < n; i++) {
      const a = b.r() * TAU, d = b.ab(0.4, 1.6), x = Math.cos(a) * d, y = Math.sin(a) * d, r = b.ab(2.0, 3.0);
      b.core(b.cyl(x, y, r, b.ab(0.6, 1.5), DOME, b.ab(0.5, 1.0), C_ROCK, C_ROCK, W_ROCK), x, y, r);
    }
    const r0 = b.ab(1.1, 1.6);
    b.coreE(b.cyl(0, 0, r0, H - r0 * 2.2, CONE, r0 * 2.2, C_CRYSTAL, C_CRYSTAL, W_CRYSTAL));
    const ns = 3 + s.parts + (glass ? 2 : 0), a0 = b.r() * TAU;
    for (let i = 0; i < ns; i++) {
      const a = a0 + (i + b.ab(-0.3, 0.3)) / ns * TAU, d = b.ab(1.3, 2.9), r = b.ab(0.45, 0.9), h = b.ab(2.2, H * 0.6);
      b.coreE(b.cyl(Math.cos(a) * d, Math.sin(a) * d, r, h, CONE, r * b.ab(2.2, 3.2), C_CRYSTAL, C_CRYSTAL, W_CRYSTAL));
    }
    for (let c = 0, nc = b.int(2, 4); c < nc; c++) {
      const a = b.r() * TAU, d = b.ab(5.5, 9), cx = Math.cos(a) * d, cy = Math.sin(a) * d;
      for (let i = 0, m = b.int(2, 4); i < m; i++) {
        const x = cx + b.ab(-0.9, 0.9), y = cy + b.ab(-0.9, 0.9), r = b.ab(0.3, 0.6);
        b.decor(b.cyl(x, y, r, b.ab(0.8, 2.6), CONE, r * 2.4, C_CRYSTAL, C_CRYSTAL, W_CRYSTAL), x, y, r, 3);
      }
    }
    b.rubble(3 + s.parts, 3.5, 6, C_ROCK, W_ROCK);
    b.k.clear(4);
  },

  // A dwarven gate: a door cut into a rock face, a dressed-stone front with a great banded double door
  // and a lintel of runes, tall pillars, two dwarf statues, steps, braziers and the old road leading in.
  'dwarven-gate': (b, s) => {
    const sc = scaleOf(s), dw = b.ab(3.2, 4.2), dh = b.ab(4.6, 5.8) * sc, RH = b.ab(10, 14) * sc;
    // The rock face behind (local +y).
    b.core(b.box(0, 5.4, 0, b.ab(6.5, 7.8), 2.9, RH, RUIN, 0, C_ROCK, C_ROCK, W_ROCK), 0, 5.4, 3);
    for (const sx of [-1, 1]) {
      const x = sx * b.ab(6.0, 7.5), y = b.ab(4.0, 6.0);
      b.core(b.box(x, y, sx * b.ab(0.2, 0.5), b.ab(2.4, 3.4), 2.4, RH * b.ab(0.5, 0.75), RUIN, 0, C_ROCK, C_ROCK, W_ROCK), x, y, 2.4);
    }
    b.coreE(b.cyl(b.ab(-2, 2), 6.8, b.ab(2.6, 3.4), RH * 0.9, DOME, 2.2, C_ROCK, C_ROCK, W_ROCK));
    // The gate's front (its face toward -y holds the door).
    b.core(b.box(0, 2.1, 0, dw / 2 + 1.6, 0.75, dh + 2.4, FLAT, 0, C_STONE, C_STONE_TOP, W_GATE, -1), 0, 2.1, 1);
    for (const sx of [-1, 1]) {
      const x = sx * (dw / 2 + 2.1);
      b.core(b.box(x, 1.5, 0, 0.65, 0.65, dh + 3.4, PYRAMID, 0.9, C_STONE, C_STONE_TOP, s.glowK > 0 ? W_GLYPH : W_ASHLAR), x, 1.5, 0.7);
    }
    // Dwarf statues: a plinth, a broad robed body, a head, a great hammer or axe held upright.
    for (const sx of [-1, 1]) {
      const x = sx * (dw / 2 + 4.1), y = 0.6, PHt = 1.2, FH = b.ab(3.6, 4.6) * sc;
      if (!b.decor(b.box(x, y, 0, 0.95, 0.95, PHt, FLAT, 0, C_STONE, C_STONE_TOP, W_ASHLAR), x, y, 1, 3)) continue;
      b.k.decor(b.lift(b.cyl(x, y, 0.75, PHt + FH * 0.78, FLAT, 0, C_FIG, C_FIG, W_ASHLAR), PHt), 9);
      b.k.decor(b.lift(b.cyl(x, y, 0.5, PHt + FH, DOME, 0.45, C_FIG, C_FIG, W_ASHLAR), PHt + FH * 0.78), 9);
      b.k.decor(b.lift(b.box(x - sx * 0.85, y - 0.3, 0, 0.14, 0.14, PHt + FH * 1.05, FLAT, 0, C_WOOD, C_WOOD, W_ASHLAR), PHt), 9);
      b.k.decor(b.lift(b.box(x - sx * 0.85, y - 0.3, 0, 0.4, 0.3, PHt + FH * 1.2, FLAT, 0, C_FIG, C_FIG, W_ASHLAR), PHt + FH * 0.95), 9);
    }
    b.coreE(b.open(b.box(0, 0.75, 0, dw / 2 + 1.5, 0.6, 0.35, FLAT, 0, C_STONE, C_STONE_TOP, W_ASHLAR)));
    b.coreE(b.open(b.box(0, -0.2, 0, dw / 2 + 2.0, 0.5, 0.17, FLAT, 0, C_STONE, C_STONE_TOP, W_ASHLAR)));
    for (const sx of [-1, 1]) b.brazier(sx * (dw / 2 + 1.9), -1.4);
    b.street(0, -0.8, 0, -11, 1.2);
    b.rubble(3 + s.parts, 7, 10, C_ROCK, W_ROCK);
    b.k.clear(4);
  },

  // A lighthouse on its rocks: a banded (or plain white) tower, a gallery round the lamp room, a cap; a
  // keeper's cottage beside it.
  'lighthouse': (b, s) => {
    const sc = scaleOf(s), H = b.ab(14, 18) * sc, r = b.ab(1.5, 1.9);
    for (let i = 0, n = b.int(3, 5); i < n; i++) {
      const a = b.r() * TAU, d = b.ab(1.0, 2.6), x = Math.cos(a) * d, y = Math.sin(a) * d, rr = b.ab(1.8, 2.8);
      b.core(b.cyl(x, y, rr, b.ab(0.6, 1.6), DOME, b.ab(0.5, 1.0), C_ROCK, C_ROCK, W_ROCK), x, y, rr);
    }
    b.coreE(b.cyl(0, 0, r + 0.65, 1.9, FLAT, 0, C_STONE, C_STONE_TOP, W_ASHLAR));
    b.coreE(b.cyl(0, 0, r, H, CONE, b.ab(1.4, 2.0), s.variant === 3 ? C_LIGHT : C_LIGHT, C_TOWER_ROOF, s.variant === 3 ? W_ASHLAR : W_LIGHT));
    if (s.variant === 3) b.coreE(b.lift(b.cyl(0, 0, r * 0.98, H, CONE, 1.7, C_GLOW, C_TOWER_ROOF, W_GLOW), H - 1.2));
    b.coreE(b.lift(b.cyl(0, 0, r + 0.55, H - 1.45, FLAT, 0, C_DOOR, C_DOOR, W_ASHLAR), H - 1.85));
    // The keeper's cottage.
    const a = b.r() * TAU, d = r + b.ab(3.4, 4.6), x = Math.cos(a) * d, y = Math.sin(a) * d;
    b.decor(b.box(x, y, a + Math.PI / 2, b.ab(1.6, 2.1), b.ab(1.2, 1.5), 1.9, GABLE, 1.4, C_PLASTER, C_ROOF2, W_HOUSE, 1), x, y, 1.8, 2);
    b.rubble(2 + s.parts, r + 3, r + 6, C_ROCK, W_ROCK);
    b.k.clear(r + 2);
  },

  // A drowned shrine: a flooded floor, a ring of columns (broken with wear), a dome on them or what is
  // left of its lintels, an orb glowing over a pedestal, weed at the water's edge.
  'sunken-shrine': (b, s) => {
    const sc = scaleOf(s), rr = b.ab(2.5, 3.2) * sc, CH = b.ab(3.6, 4.8) * sc, n = b.int(6, 9), broken = s.wear > 0.6;
    b.coreE(b.open(b.cyl(0, 0, rr + b.ab(1.2, 2.0), 0.22, FLAT, 0, C_WATER, C_WATER, W_WATER)));
    const a0 = b.r() * TAU, tops: [number, number, number][] = [];
    for (let i = 0; i < n; i++) {
      const a = a0 + i / n * TAU, x = Math.cos(a) * rr, y = Math.sin(a) * rr;
      if (b.r() < s.wear * 0.35) continue;
      const h = CH * (b.r() < s.wear ? b.ab(0.45, 0.85) : 1);
      b.core(b.cyl(x, y, 0.42, h, h < CH ? RUIN : FLAT, 0, C_STONE, C_STONE_TOP, W_ASHLAR), x, y, 0.45);
      if (h >= CH) tops.push([x, y, a]);
    }
    if (!broken && tops.length >= n - 1) b.coreE(b.lift(b.cyl(0, 0, rr + 0.55, CH + 0.45, DOME, b.ab(1.6, 2.3), C_STONE, C_ROOF, W_ASHLAR), CH));
    else for (let i = 0; i + 1 < tops.length; i += 2) {
      const [x0, y0] = tops[i], [x1, y1] = tops[i + 1], len = Math.hypot(x1 - x0, y1 - y0);
      if (len > rr * 1.4) continue;
      b.coreE(b.lift(b.box((x0 + x1) / 2, (y0 + y1) / 2, Math.atan2(y1 - y0, x1 - x0), len / 2 + 0.4, 0.4, CH + 0.5, FLAT, 0, C_STONE, C_STONE_TOP, W_ASHLAR), CH));
    }
    b.coreE(b.open(b.cyl(0, 0, 0.45, 1.0, FLAT, 0, C_STONE, C_STONE_TOP, W_ASHLAR)));
    b.coreE(b.lift(b.cyl(0, 0, 0.45, 1.85, DOME, 0.4, C_GLOW, C_GLOW, W_GLOW), 1.2));
    for (let i = 0, m = 5 + s.parts * 2; i < m; i++) {
      const a = b.r() * TAU, d = rr + b.ab(0.8, 2.2), x = Math.cos(a) * d, y = Math.sin(a) * d;
      b.decor(b.open(b.cyl(x, y, b.ab(0.15, 0.3), b.ab(0.6, 1.4), FLAT, 0, C_LEAF, C_LEAF, W_LEAF)), x, y, 0.3, 4);
    }
    b.rubble(3 + s.parts, rr + 2, rr + 5, C_STONE, W_ASHLAR);
    b.k.clear(rr + 2);
  },

  // An obelisk (or two): a stepped plinth, a tapering shaft carved with runes, a gilded tip (bare when
  // worn); posts or standing stones round its court.
  'obelisk': (b, s) => {
    const sc = scaleOf(s), H = b.ab(11, 16) * sc, w = b.ab(0.85, 1.05);
    const pat = s.glowK > 0 ? W_GLYPH : W_ASHLAR, tip = s.wear > 0.7 ? C_STONE : C_GOLD;
    const one = (x: number, k: number) => {
      const h = H * k;
      b.core(b.box(x, 0, 0, w + 0.9, w + 0.9, 1.1, FLAT, 0, C_STONE, C_STONE_TOP, W_ASHLAR), x, 0, w + 0.9);
      b.coreE(b.open(b.box(x, 0, 0, w + 1.6, w + 1.6, 0.4, FLAT, 0, C_STONE, C_STONE_TOP, W_ASHLAR)));
      // The shaft tapers: three nested blocks, each taller and narrower.
      b.coreE(b.box(x, 0, 0, w, w, h * 0.42, FLAT, 0, C_STONE, C_STONE_TOP, pat));
      b.coreE(b.box(x, 0, 0, w * 0.84, w * 0.84, h * 0.76, FLAT, 0, C_STONE, C_STONE_TOP, pat));
      b.coreE(b.box(x, 0, 0, w * 0.68, w * 0.68, h, PYRAMID, w * 1.9, C_STONE, tip, pat));
    };
    if (s.twin) { one(-2.7, 0.86); one(2.7, 1); } else one(0, 1);
    const half = s.twin ? 4.6 : 3.6;
    if (s.variant % 2) for (const [x, y] of [[-half, -half], [half, -half], [-half, half], [half, half]]) {
      b.decor(b.cyl(x, y, 0.42, b.ab(1.1, 1.6), DOME, 0.4, C_STONE, C_STONE_TOP, W_ASHLAR), x, y, 0.5, 3);
    } else b.stones(b.int(6, 10), half + b.ab(1.5, 3), 1.8);
    if (s.variant >= 2) for (const sx of [-1, 1]) b.brazier(sx * (half - 1), -(half - 0.5));
    b.rubble(1 + s.parts, half + 2, half + 5, C_STONE, W_ASHLAR);
    b.k.clear(half + 2);
  },

  // A statue: a colossus on its plinth (arms raised, a sword, or a staff with a glowing orb), a king on a
  // throne, or a fallen one in pieces; braziers before it.
  'statue': (b, s) => {
    const sc = scaleOf(s) * (/colossus/i.test(s.name) ? 1.35 : 1), fallen = /fallen/i.test(s.name), throne = /chair|throne/i.test(s.name);
    const PH = b.ab(1.8, 2.5), FH = b.ab(7, 9.5) * sc;
    b.core(b.box(0, 0, 0, 2.0, 1.7, PH, FLAT, 0, C_STONE, C_STONE_TOP, W_ASHLAR), 0, 0, 1.8);
    b.coreE(b.open(b.box(0, -2.2, 0, 2.4, 0.55, 0.3, FLAT, 0, C_STONE, C_STONE_TOP, W_ASHLAR)));
    const F = C_FIG, P = W_ASHLAR;
    if (fallen) {
      for (const sx of [-1, 1]) b.coreE(b.cyl(sx * 0.5, 0.1, 0.45, PH + b.ab(0.8, 2.2), RUIN, 0, F, F, P));
      const a = b.ab(-0.5, 0.5), d = FH * 0.32 + 2.6;
      b.decor(b.open(b.box(Math.cos(a) * d, Math.sin(a) * d, a, FH * 0.32, 0.85, 1.4, GABLE, 0.3, F, F, P)), Math.cos(a) * d, Math.sin(a) * d, 1, 4);
      const dh = d + FH * 0.36 + 0.9;
      b.decor(b.open(b.cyl(Math.cos(a) * dh, Math.sin(a) * dh, 0.85, 1.0, DOME, 0.7, F, F, P)), Math.cos(a) * dh, Math.sin(a) * dh, 0.9, 4);
    } else if (throne) {
      b.coreE(b.box(0, 0.95, 0, 1.5, 0.35, PH + FH * 0.78, PYRAMID, 0.5, C_STONE, C_STONE_TOP, P));
      b.coreE(b.box(0, 0.1, 0, 1.4, 1.05, PH + FH * 0.3, FLAT, 0, C_STONE, C_STONE_TOP, P));
      for (const sx of [-1, 1]) b.coreE(b.box(sx * 1.25, 0.1, 0, 0.25, 1.0, PH + FH * 0.42, FLAT, 0, C_STONE, C_STONE_TOP, P));
      b.coreE(b.lift(b.box(0, 0.35, 0, 0.85, 0.55, PH + FH * 0.66, FLAT, 0, F, F, P), PH + FH * 0.3));
      b.coreE(b.lift(b.box(0, -0.55, 0, 0.75, 0.55, PH + FH * 0.38, FLAT, 0, F, F, P), PH + FH * 0.24));
      b.coreE(b.lift(b.cyl(0, 0.35, 0.5, PH + FH * 0.76, DOME, 0.45, F, F, P), PH + FH * 0.66));
      b.coreE(b.lift(b.cyl(0, 0.35, 0.45, PH + FH * 0.86, CRENEL, 0, C_GOLD, C_GOLD, P), PH + FH * 0.8));
    } else {
      const hip = PH + FH * 0.44, sh = PH + FH * 0.8, head = PH + FH * 0.97;
      for (const sx of [-1, 1]) b.coreE(b.box(sx * 0.38, 0, 0, 0.32, 0.34, hip + 0.2, FLAT, 0, F, F, P));
      b.coreE(b.lift(b.box(0, 0, 0, 0.85, 0.5, sh, FLAT, 0, F, F, P), hip));
      b.coreE(b.lift(b.cyl(0, 0, 0.48, head, DOME, 0.5, F, F, P), sh));
      const arm = (x: number, z0: number, z1: number) => b.coreE(b.lift(b.box(x, 0, 0, 0.24, 0.26, z1, FLAT, 0, F, F, P), z0));
      if (s.variant === 0) { arm(-1.08, sh - 0.4, sh + FH * 0.3); arm(1.08, sh - 0.4, sh + FH * 0.3); }
      else if (s.variant === 1) {
        arm(-1.08, sh - FH * 0.32, sh); arm(1.08, sh - FH * 0.25, sh);
        b.coreE(b.lift(b.box(1.1, -0.2, 0, 0.1, 0.32, sh + FH * 0.38, PYRAMID, 0.4, C_LIGHT, C_LIGHT, P), sh - FH * 0.26));
        b.coreE(b.lift(b.box(1.1, -0.2, Math.PI / 2, 0.12, 0.55, sh - FH * 0.2, FLAT, 0, C_GOLD, C_GOLD, P), sh - FH * 0.25));
      } else {
        arm(1.08, sh - FH * 0.32, sh); arm(-1.08, sh - FH * 0.22, sh);
        b.coreE(b.lift(b.box(-1.15, -0.25, 0, 0.12, 0.12, sh + FH * 0.28, FLAT, 0, C_WOOD, C_WOOD, P), PH));
        b.coreE(b.lift(b.cyl(-1.15, -0.25, 0.42, sh + FH * 0.38, DOME, 0.35, C_GLOW, C_GLOW, W_GLOW), sh + FH * 0.28));
      }
    }
    for (const sx of [-1, 1]) b.brazier(sx * 2.6, -2.9);
    if (s.parts >= 3) b.stones(b.int(6, 9), b.ab(5.5, 7), 1.4);
    b.street(0, -2.6, 0, -9, 1.0);
    b.k.clear(4);
  },

  // An ice monolith: a slab of ice (something dark frozen inside some), lesser slabs round it, drifts of
  // snow and broken shards.
  'ice-monolith': (b, s) => {
    const sc = scaleOf(s), H = b.ab(10, 14) * sc;
    const main = b.box(0, 0, 0, b.ab(1.2, 1.6), b.ab(0.8, 1.1), H, s.wear > 0.5 ? RUIN : PYRAMID, 1.6, C_CRYSTAL, C_CRYSTAL, W_CRYSTAL);
    if (s.variant === 0) main.side = 2;
    b.core(main, 0, 0, 1.4);
    for (let i = 0, n = Math.max(0, s.parts - 1); i < n; i++) {
      const a = b.r() * TAU, d = b.ab(3.2, 5), x = Math.cos(a) * d, y = Math.sin(a) * d;
      b.core(b.box(x, y, b.r() * Math.PI, b.ab(0.6, 1.0), b.ab(0.45, 0.7), H * b.ab(0.4, 0.65), b.r() < 0.5 ? RUIN : PYRAMID, 0.9, C_CRYSTAL, C_CRYSTAL, W_CRYSTAL), x, y, 1);
    }
    for (let i = 0, n = b.int(3, 6); i < n; i++) {
      const a = b.r() * TAU, d = b.ab(1.5, 5), x = Math.cos(a) * d, y = Math.sin(a) * d, r = b.ab(1.4, 2.8);
      b.k.decor(b.open(b.cyl(x, y, r, b.ab(0.2, 0.5), DOME, b.ab(0.3, 0.6), C_SNOW, C_SNOW, W_ROCK)), 4);
    }
    for (let i = 0, n = 4 + s.parts; i < n; i++) {
      const a = b.r() * TAU, d = b.ab(5.5, 9), x = Math.cos(a) * d, y = Math.sin(a) * d, r = b.ab(0.25, 0.5);
      b.decor(b.cyl(x, y, r, b.ab(0.6, 1.8), CONE, r * 2.2, C_CRYSTAL, C_CRYSTAL, W_CRYSTAL), x, y, r, 3);
    }
    b.k.clear(4);
  },

  // A smoking altar: a stepped pyramid of basalt with lava glowing in its cracks, horns or spikes at the
  // corners, a brazier of fire on top; obsidian spikes round it.
  'smoking-altar': (b, s) => {
    const sc = scaleOf(s), w0 = b.ab(3.2, 4.0) * sc, t = b.ab(1.0, 1.4);
    for (let k = 0; k < 3; k++) b.core(b.box(0, 0, 0, w0 - k * w0 * 0.27, w0 - k * w0 * 0.27, t * (k + 1), FLAT, 0, C_ROCK, C_ROCK, W_BASALT), 0, 0, w0 - k * w0 * 0.27);
    const top = t * 3;
    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const x = sx * (w0 - 0.45), y = sy * (w0 - 0.45);
      if (s.variant % 2) b.coreE(b.cyl(x, y, 0.5, t + 2.6, CONE, 1.8, C_ROCK, C_ROCK, W_BASALT));
      else b.coreE(b.box(x, y, 0, 0.42, 0.42, t + 3.2, PYRAMID, 1.2, C_ROCK, C_ROCK, W_BASALT));
    }
    b.coreE(b.cyl(0, 0, 0.95, top + 0.9, FLAT, 0, C_ROCK, C_ROCK, W_BASALT));
    b.coreE(b.lift(b.cyl(0, 0, 0.7, top + 1.9, CONE, b.ab(1.2, 1.8), C_GLOW, C_GLOW, W_GLOW), top + 0.9));
    for (let i = 0, n = 5 + s.parts * 2; i < n; i++) {
      const a = b.r() * TAU, d = b.ab(w0 + 2, w0 + 7), x = Math.cos(a) * d, y = Math.sin(a) * d, r = b.ab(0.25, 0.55);
      b.decor(b.cyl(x, y, r, b.ab(1.0, 3.0), CONE, r * 2.5, C_ROCK, C_ROCK, W_BASALT), x, y, r, 3);
    }
    b.k.clear(w0 + 2);
  },
};
