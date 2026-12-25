// The outside of hamlets, towns, cities and ports: walls, streets and buildings (laid out for structures.ts).
// structures.ts imports this file, so its exports may only be used inside functions, never at module load.
//
// A place is laid out from the middle out: streets and plaza, walls and gatehouses, the church, the guild
// hall and the inn on the plaza's corners, a square with its centrepiece (fountain, statue, well, oak,
// market cross) and stalls, the harbour of a port, the place's own specialities (SPECIAL: a windmill, a
// mage's tower, baths, an orchard...; each place draws a few, so two of a tier differ in what they have),
// then the houses, and last the lamps, carts and haystacks.
//
// Buildings of several solids stand on one ground level (Town.stand). Small things (chimneys, awnings,
// banners, lamps) are `open`: drawn, never stamped as walls. What hangs over open ground (z0 > 0) is kept to thin
// things and the gate arches: the ray march (ground3d.ts) goes through a hanging part that is hidden behind
// something in its smallest steps, so deep ones (tree crowns, wide canopies) cost far more than they show.
import { ihash } from './noise';
import {
  C_ARCANE, C_ARCROOF, C_BANNER, C_CLOTH, C_CLOTH2, C_CRYSTAL, C_FIG, C_GLOW, C_GOLD, C_HAY, C_LEAF, C_LIGHT, C_PLASTER, C_PLASTER2, C_PLASTER3, C_ROOF,
  C_ROOF2, C_ROOF3, C_SLIT, C_STONE, C_STONE_TOP, C_TIMBER, C_TOWER_ROOF, C_WATER, C_WOOD, CODE_SOLID, CODE_STREET, CODE_YARD, CONE, CRENEL,
  DIRS, DOME, FLAT, GABLE, HIP, PYRAMID, WALLTOP, W_ASHLAR, W_CANVAS, W_CHAPEL, W_CRYSTAL, W_GLOW, W_GLYPH, W_HOUSE, W_LAMP, W_LEAF,
  W_LIGHT, W_PLANK, W_SMOOTH, W_STONE, W_WATER, W_WOOD, altAt, box, covers, cyl, disc, gateScore, overlap, place, rawTile, ringWall, rnd, street,
  walkable, type Ctx, type Elem, type Gate,
} from './structures';

type Tier = 'hamlet' | 'town' | 'city';
/** What a place of each tier may be known for: it draws `n` of them (a port two fewer, it has its harbour). */
export const SPECIAL: Record<Tier, { n: number; of: string[] }> = {
  hamlet: { n: 3, of: ['mill', 'barn', 'orchard', 'stable', 'willow', 'smithy'] },
  town: { n: 4, of: ['mill', 'barn', 'orchard', 'willow', 'smithy', 'belfry', 'mage', 'baths', 'market'] },
  city: { n: 6, of: ['mill', 'orchard', 'willow', 'smithy', 'belfry', 'mage', 'baths', 'market'] },
};
export const CENTREPIECES = ['fountain', 'statue', 'well', 'cross'];

/** A building's own frame: x toward its front, y along its front. */
class Frame {
  readonly parts: Elem[] = [];
  constructor(readonly cx: number, readonly cy: number, readonly fx: number, readonly fy: number, private hs: number) {}
  private seed() { return this.hs = ihash(this.hs, this.parts.length, 0x3f1); }
  px(x: number, y: number) { return this.cx + this.fx * x - this.fy * y; }
  py(x: number, y: number) { return this.cy + this.fy * x + this.fx * y; }
  /** A box hx deep (front to back) and hy wide each way, its ridge along the longer side (or as `ridge` says); front: its door faces the front. */
  box(x: number, y: number, hx: number, hy: number, h: number, roof: number, rh: number, wall: number, roofc: number, pat: number, front = false, ridge: 'x' | 'y' = hy >= hx ? 'y' : 'x') {
    const e = ridge === 'y' ? box(this.px(x, y), this.py(x, y), -this.fy, this.fx, hy, hx, h, roof, rh, wall, roofc, pat, this.seed(), front ? -1 : 0)
      : box(this.px(x, y), this.py(x, y), this.fx, this.fy, hx, hy, h, roof, rh, wall, roofc, pat, this.seed(), front ? 1 : 0);
    this.parts.push(e);
    return e;
  }
  cyl(x: number, y: number, r: number, h: number, roof: number, rh: number, wall: number, roofc: number, pat: number) {
    const e = cyl(this.px(x, y), this.py(x, y), r, h, roof, rh, wall, roofc, pat, this.seed());
    this.parts.push(e);
    return e;
  }
  /** A street lamp, lit at its head. */
  lamp(x: number, y: number, h: number) { deco(this.box(x, y, 0.13, 0.13, h, PYRAMID, 0.25, C_TIMBER, C_SLIT, W_LAMP)); }
  /** A fruit tree clipped round. */
  tree(x: number, y: number, r: number) { deco(this.cyl(x, y, r, 0.95, DOME, r * 1.15, C_LEAF, C_LEAF, W_LEAF)); }
}
/** Never stamped as a wall; from z0 up when it hangs. */
const deco = (e: Elem, z0 = 0) => { e.open = true; e.z0 = z0; return e; };
/** A banner of cloth `c` with its device. */
const device = (e: Elem, z0: number) => { e.side = 2; return deco(e, z0); };

/** Does e come within `gap` of any of the first n solids? (overlap, asked only of those near enough) */
function clash(c: Ctx, e: Elem, gap: number, n = c.elems.length) {
  for (let k = 0; k < n; k++) {
    const o = c.elems[k], dx = o.cx - e.cx, dy = o.cy - e.cy, r = o.bound + e.bound + gap;
    if (dx * dx + dy * dy <= r * r && overlap(o, e, gap)) return true;
  }
  return false;
}

class Town {
  private n = 0;
  readonly hamlet: boolean; readonly city: boolean;
  /** The place's own cloth (awnings and banners). */
  readonly cloth: number; readonly cloth2: number;
  /** Where the party arrives, if that is not the plaza. */
  readonly arrival: { u: number; v: number } | null;
  constructor(readonly c: Ctx, readonly R: number, readonly tier: Tier, readonly plaza: number, readonly sw: number, readonly lim: number) {
    const at = c.keep.find(k => k.r !== undefined);
    this.arrival = at && Math.hypot(at.u, at.v) > 4 ? at : null;
    this.hamlet = tier === 'hamlet'; this.city = tier === 'city';
    const cl = [C_BANNER, C_CLOTH, C_CLOTH2, C_TOWER_ROOF], k = (c.h >>> 5) % 4;
    this.cloth = cl[k]; this.cloth2 = cl[(k + 1 + (c.h >>> 9) % 3) % 4];
  }
  /** The next seeded random 0..1. */
  r() { return rnd(ihash(this.c.h, this.n++, 0x70a), 3); }
  ab(a: number, b: number) { return a + (b - a) * this.r(); }
  int(a: number, b: number) { return a + Math.floor(this.r() * (b - a + 1)); }
  frame(u: number, v: number, fx: number, fy: number) { const l = Math.hypot(fx, fy) || 1; return new Frame(u, v, fx / l, fy / l, ihash(this.c.h, this.n++, 0x70b)); }
  /** Toward the nearest street (hamlets: toward the green). */
  facing(u: number, v: number): [number, number] {
    if (this.hamlet) { const l = Math.hypot(u, v) || 1; return [-u / l, -v / l]; }
    return Math.abs(u) < Math.abs(v) ? [u > 0 ? -1 : 1, 0] : [0, v > 0 ? -1 : 1];
  }
  /**
   * Stand a building: its first part must fit (on dry, fairly level ground, off streets and kept spots, `gap`
   * clear of all that stands already); any other part that does not is left out. All on one ground level.
   */
  stand(f: Frame, steep = 2.5, gap = 0.5, force = false) {
    const c = this.c, before = c.elems.length, put: Elem[] = [], m = f.parts[0];
    // Nothing tall close to where the party arrives, when that is off the plaza: the camera stands behind it.
    if (m.h + m.rh > 4.5 && this.arrival && Math.hypot(m.cx - this.arrival.u, m.cy - this.arrival.v) < 11.5 + m.bound) return false;
    for (const [k, e] of f.parts.entries()) {
      let ok = !clash(c, e, e.open ? Math.min(gap, 0.1) : gap, before);
      if (ok && !e.open) ok = place(c, e, steep, force);
      else if (ok) { ok = Math.hypot(e.cx, e.cy) < this.R + 5; if (ok) c.elems.push(e); }
      if (ok) put.push(e); else if (!k) return false;
    }
    let base = Infinity;
    for (const e of put) if (!e.open) base = Math.min(base, e.base);
    if (base === Infinity) base = altAt(c, Math.round(f.cx), Math.round(f.cy));
    for (const e of put) e.base = base;
    return true;
  }
  /** A small loose thing on open ground: never a wall, off the houses and off the party's own spot. */
  prop(f: Frame) {
    const c = this.c, u = Math.round(f.cx), v = Math.round(f.cy);
    if (Math.hypot(u, v) > this.R + 5 || !walkable(c, u, v) || c.keep.some(k => Math.hypot(k.u - f.cx, k.v - f.cy) < 2.6)) return false;
    if (f.parts.some(e => clash(c, e, 0.12))) return false;
    const base = altAt(c, u, v);
    for (const e of f.parts) { e.open = true; e.base = base; c.elems.push(e); }
    return true;
  }
  /** Try `build` at seeded spots between r0 and r1 of the middle until it stands. */
  somewhere(r0: number, r1: number, build: (u: number, v: number) => boolean, tries = 40) {
    for (let k = 0; k < tries; k++) {
      const a = this.r() * Math.PI * 2, rr = r0 + (r1 - r0) * Math.sqrt(this.r());
      if (build(Math.cos(a) * rr, Math.sin(a) * rr)) return true;
    }
    return false;
  }

  // ---- the great buildings ----
  church(u: number, v: number, dx: number, dy: number) {
    const f = this.frame(u, v, -dx, -dy), S = C_STONE, T = C_TOWER_ROOF, roof = C_ROOF3;
    if (this.hamlet) {
      f.box(0, 0, 2.3, 1.45, 3.1, GABLE, 2.2, S, roof, W_CHAPEL);
      f.box(-3.0, 0, 0.95, 0.95, 6.6, PYRAMID, 3.2, S, T, W_STONE);
      deco(f.box(-3.0, 0, 0.09, 0.09, 10.5, FLAT, 0, C_GOLD, C_GOLD, W_SMOOTH));
      return this.stand(f);
    }
    if (!this.city) {
      f.box(0, 0, 3.3, 1.75, 4.7, GABLE, 2.8, S, roof, W_CHAPEL);
      f.box(-4.3, 0, 1.3, 1.3, 11, PYRAMID, 5.4, S, T, W_CHAPEL).side = 2;
      deco(f.box(-4.3, 0, 0.07, 0.07, 17.1, FLAT, 0, C_GOLD, C_GOLD, W_SMOOTH));
      for (const s of [-1, 1]) f.box(-0.6, s * 2.3, 1.7, 0.85, 2.6, HIP, 0.9, S, roof, W_CHAPEL);
      return this.stand(f);
    }
    // A cathedral: nave, transept, a spire over the crossing, two west towers and a round choir.
    f.box(0, 0, 4.4, 1.9, 6.6, GABLE, 3.0, S, roof, W_CHAPEL);
    f.box(-1.4, 0, 1.6, 4.0, 6.0, GABLE, 2.6, S, roof, W_CHAPEL);
    f.box(-1.4, 0, 1.15, 1.15, 12.0, PYRAMID, 7.6, S, T, W_CHAPEL).side = 2;
    for (const s of [-1, 1]) f.box(4.1, s * 2.05, 1.05, 1.05, 11.2, PYRAMID, 4.4, S, T, W_STONE);
    f.cyl(-4.5, 0, 1.75, 5.2, CONE, 2.4, S, roof, W_CHAPEL);
    deco(f.box(-1.4, 0, 0.07, 0.07, 20.4, FLAT, 0, C_GOLD, C_GOLD, W_SMOOTH));
    return this.stand(f, 3);
  }
  guildHall(u: number, v: number, dx: number, dy: number) {
    const f = this.frame(u, v, -dx, -dy), k = this.city ? 1.25 : 1, h = this.city ? 5.55 : 4.3;
    f.box(0, 0, 2.0 * k, 3.1 * k, h, HIP, 2.3 * k, C_PLASTER3, C_ROOF2, W_HOUSE, true);
    // The clock tower stands out of the front, over the door.
    const e = f.box(1.75 * k, 0, 0.95 * k, 0.95 * k, h + 4.6 * k, PYRAMID, 3.2 * k, C_STONE, C_TOWER_ROOF, W_CHAPEL);
    e.side = 2;
    for (const s of [-1, 1]) {
      deco(f.box(1.75 * k, s * 2.1 * k, 0.55, 0.75, h + 0.5, GABLE, 1.5, C_PLASTER, C_ROOF2, W_HOUSE, false, 'x'));
      device(f.box(2.0 * k + 0.42, s * 1.32 * k, 0.05, 0.28, h - 0.5, FLAT, 0, this.cloth, this.cloth, W_CANVAS), 1.7);
    }
    return this.stand(f);
  }
  inn(u: number, v: number, dx: number, dy: number) {
    const f = this.frame(u, v, dx, dy), k = this.hamlet ? 0.85 : 1, h = this.hamlet ? 3.05 : this.city ? 5.55 : 4.3;
    f.box(0, 0, 1.55 * k, 2.7 * k, h, GABLE, 2.3 * k, C_PLASTER2, C_ROOF, W_HOUSE, true);
    f.box(-2.2 * k, -1.5 * k, 1.5 * k, 1.2 * k, h - 1.25, GABLE, 1.7 * k, C_PLASTER, C_ROOF, W_HOUSE, false, 'x');
    for (const s of [-1, 1]) deco(f.box(-0.5, s * 2.2 * k, 0.3, 0.32, h + 2.9 * k, FLAT, 0, C_STONE, C_STONE_TOP, W_STONE));
    deco(f.box(1.4 * k, 1.35 * k, 0.75, 0.7, h, GABLE, 1.2, C_PLASTER, C_ROOF, W_HOUSE, false, 'x'));   // a gabled front
    // The sign on its bracket, and a lamp by the door.
    deco(f.box(1.55 * k + 0.55, -1.2 * k, 0.6, 0.08, 2.95, FLAT, 0, C_TIMBER, C_TIMBER, W_SMOOTH), 2.8);
    device(f.box(1.55 * k + 0.7, -1.2 * k, 0.42, 0.07, 2.8, FLAT, 0, this.cloth, this.cloth, W_CANVAS), 1.95);
    f.lamp(1.55 * k + 0.45, 0.85, 2.1);
    for (const s of [0, 1]) deco(f.cyl(1.55 * k + 0.45, -2.1 * k + s * 0.6, 0.27, 0.72, FLAT, 0, C_WOOD, C_WOOD, W_PLANK));
    return this.stand(f);
  }

  // ---- the square ----
  centrepiece(kind: string, u: number, v: number, dx: number, dy: number) {
    const f = this.frame(u, v, dx, dy), S = C_STONE, A = W_ASHLAR;
    if (kind === 'fountain') {
      const k = this.hamlet ? 0.75 : this.city ? 1.2 : 1;
      f.cyl(0, 0, 1.75 * k, 0.55, FLAT, 0, S, S, A);
      deco(f.cyl(0, 0, 1.5 * k, 0.62, FLAT, 0, C_WATER, C_WATER, W_WATER));
      deco(f.cyl(0, 0, 0.8 * k, 1.3 * k, FLAT, 0, S, S, A));
      deco(f.cyl(0, 0, 0.64 * k, 1.37 * k, FLAT, 0, C_WATER, C_WATER, W_WATER));
      deco(f.cyl(0, 0, 0.3 * k, 2.1 * k, FLAT, 0, S, S, A));
      deco(f.cyl(0, 0, 0.19 * k, 3.1 * k, DOME, 0.25, C_WATER, C_WATER, W_WATER));
    } else if (kind === 'statue') {
      // A bronze hero in a cloak, spear in hand and a gold shield, on a stepped plinth.
      f.box(0, 0, 1.35, 1.35, 0.4, FLAT, 0, S, S, A);
      deco(f.box(0, 0, 0.8, 0.8, 1.9, FLAT, 0, S, S, A));
      const z = 1.9, B = C_FIG, M = W_SMOOTH;
      deco(f.cyl(0, 0, 0.46, z + 1.15, FLAT, 0, B, B, M));
      deco(f.cyl(0, 0, 0.36, z + 1.95, DOME, 0.12, B, B, M));
      deco(f.cyl(0, 0, 0.23, z + 2.35, DOME, 0.25, B, B, M));
      deco(f.box(0, 0.62, 0.07, 0.07, z + 3.1, PYRAMID, 0.5, C_GOLD, C_GOLD, M));
      deco(f.box(0.3, -0.45, 0.1, 0.36, z + 1.6, FLAT, 0, C_GOLD, C_GOLD, M), z + 0.7);
    } else if (kind === 'well') {
      f.cyl(0, 0, 0.95, 0.85, FLAT, 0, S, S, A);
      deco(f.cyl(0, 0, 0.68, 0.9, FLAT, 0, C_WATER, C_WATER, W_WATER));
      for (const s of [-1, 1]) deco(f.box(0, s * 0.85, 0.13, 0.13, 2.4, FLAT, 0, C_WOOD, C_WOOD, W_SMOOTH));
      deco(f.box(0, 0, 0.12, 0.8, 1.9, FLAT, 0, C_WOOD, C_WOOD, W_SMOOTH), 1.65);
      deco(f.box(0, 0, 0.75, 1.25, 2.45, GABLE, 0.95, C_WOOD, C_ROOF, W_WOOD), 2.3);
    } else {
      // A market cross: steps, a tall shaft, a lantern head with a gold tip.
      f.cyl(0, 0, 1.45, 0.35, FLAT, 0, S, S, A);
      deco(f.cyl(0, 0, 1.05, 0.7, FLAT, 0, S, S, A));
      deco(f.box(0, 0, 0.36, 0.36, 3.7, FLAT, 0, S, S, A));
      deco(f.box(0, 0, 0.52, 0.52, 4.6, PYRAMID, 1.2, C_GLOW, C_GLOW, W_GLOW), 3.7);
      deco(f.box(0, 0, 0.09, 0.09, 6.6, FLAT, 0, C_GOLD, C_GOLD, W_SMOOTH));
    }
    return this.stand(f, 2, 0.3, true);
  }
  /** A market stall: a striped tent open over its counter, wares on it. */
  stall(u: number, v: number, dx: number, dy: number, cloth = this.r() < 0.5 ? this.cloth : this.cloth2) {
    const f = this.frame(u, v, dx, dy);
    f.box(-0.1, 0, 0.6, 1.15, 1.75, GABLE, 0.75, cloth, cloth, W_CANVAS);
    deco(f.box(0.48, 0, 0.06, 0.95, 1.5, FLAT, 0, C_SLIT, C_SLIT, W_SMOOTH));   // the dark inside
    deco(f.box(0.72, 0, 0.3, 1.05, 0.8, FLAT, 0, C_WOOD, C_WOOD, W_PLANK));
    for (const s of [-1, 1]) deco(f.box(0.72, s * 0.5, 0.2, 0.34, 1.0, FLAT, 0, [C_LEAF, C_BANNER, C_HAY, C_CLOTH][this.int(0, 3)], C_HAY, W_SMOOTH));
    return this.stand(f, 2, 0.35, true);
  }

  // ---- what a place is known for ----
  special(kind: string): boolean {
    const r0 = this.plaza + 2.5, r1 = this.lim - 1.5;
    return this.somewhere(kind === 'mill' ? r1 * 0.72 : r0, r1, (u, v) => this.speciality(kind, u, v), 60);
  }
  private speciality(kind: string, u: number, v: number) {
    const [dx, dy] = this.facing(u, v), f = this.frame(u, v, dx, dy), S = C_STONE;
    switch (kind) {
      case 'mill': {
        // A windmill: a stone foot, a white tower, a cap and four sails.
        const H = this.hamlet ? 6 : 7.4, L = this.hamlet ? 3.1 : 3.6, z = H - 0.2;
        f.cyl(0, 0, 1.75, 2.0, FLAT, 0, S, S, W_STONE);
        f.cyl(0, 0, 1.4, H, CONE, 1.9, C_LIGHT, C_ROOF, W_HOUSE);
        deco(f.box(1.5, 0, 0.35, 0.22, z + 0.22, FLAT, 0, C_WOOD, C_WOOD, W_SMOOTH), z - 0.22);
        deco(f.box(1.78, 0, 0.07, 0.42, z + L, FLAT, 0, C_CLOTH, C_LIGHT, W_CANVAS), z + 0.4);
        deco(f.box(1.78, 0, 0.07, 0.42, z - 0.4, FLAT, 0, C_CLOTH, C_LIGHT, W_CANVAS), z - L);
        for (const s of [-1, 1]) deco(f.box(1.78, s * (L + 0.4) / 2, 0.07, (L - 0.4) / 2, z + 0.42, FLAT, 0, C_CLOTH, C_LIGHT, W_CANVAS), z - 0.42);
        return this.stand(f, 2, 0.4);
      }
      case 'barn': {
        // A granary: a big log barn and a round silo.
        f.box(0, 0, 1.6, 2.6, 2.7, GABLE, 2.2, C_WOOD, C_ROOF2, W_WOOD);
        deco(f.box(1.5, 0, 0.2, 0.75, 2.0, FLAT, 0, C_TIMBER, C_TIMBER, W_PLANK));
        f.cyl(-0.2, 3.9, 1.05, 4.6, DOME, 1.0, C_LIGHT, C_ROOF2, W_SMOOTH);
        for (const [x, y] of [[2.5, -1.6], [2.4, 1.7]]) deco(f.cyl(x, y, 0.62, 0.45, DOME, 0.75, C_HAY, C_HAY, W_SMOOTH));
        return this.stand(f, 2, 0.4);
      }
      case 'stable': {
        f.box(0, 0, 1.1, 2.7, 1.75, GABLE, 1.3, C_WOOD, C_HAY, W_WOOD);
        for (const s of [-1, 0, 1]) deco(f.box(1.05, s * 1.6, 0.12, 0.5, 1.4, FLAT, 0, C_SLIT, C_SLIT, W_SMOOTH));
        for (const [x, y, r] of [[2.7, 2.0, 0.85], [2.9, 0.4, 0.6]]) deco(f.cyl(x, y, r, 0.4, CONE, r * 1.7, C_HAY, C_HAY, W_SMOOTH));
        return this.stand(f, 2, 0.4);
      }
      case 'orchard': {
        // A walled garden: a hedge round it, open at the front; fruit trees and vegetable beds.
        const a = this.hamlet ? 2.5 : 2.9, b = 3.4;
        f.box(-a, 0, 0.3, b, 0.95, FLAT, 0, C_LEAF, C_LEAF, W_LEAF);
        for (const s of [-1, 1]) f.box(0.15, s * b, a - 0.2, 0.3, 0.95, FLAT, 0, C_LEAF, C_LEAF, W_LEAF);
        for (const x of [-1.4, 0.9]) for (const y of [-2, 0, 2]) if (x < 0 || y) f.tree(x, y, 0.85);
        for (const s of [-1, 1]) deco(f.box(-0.25, s * 1.0, 0.25, 0.85, 0.28, FLAT, 0, C_HAY, C_HAY, W_LEAF));
        const n = this.c.elems.length;
        if (!this.stand(f, 2, 0.4)) return false;
        if (this.c.elems.length - n >= f.parts.length - 4) return true;
        this.c.elems.length = n;   // half a garden is none
        return false;
      }
      case 'willow': {
        // An old willow on a green, its leaves down to the bench round it.
        const k = this.hamlet ? 1 : 1.15;
        f.cyl(0, 0, 1.9 * k, 0.45, FLAT, 0, S, S, W_ASHLAR);
        deco(f.cyl(0, 0, 1.75 * k, 3.4 * k, DOME, 2.2 * k, C_LEAF, C_LEAF, W_LEAF)).side = 1;
        for (const [x, y, r, h] of [[1.0, 0.8, 1.15, 2.7], [-1.0, 0.9, 1.05, 2.9], [0.1, -1.15, 1.2, 2.4]]) deco(f.cyl(x * k, y * k, r * k, h * k, DOME, 1.2 * k, C_LEAF, C_LEAF, W_LEAF));
        return this.stand(f, 2, 0.2);
      }
      case 'smithy': {
        f.box(0, 0, 1.35, 1.9, 2.0, GABLE, 1.5, S, C_ROOF2, W_STONE);
        f.box(-0.5, 1.35, 0.6, 0.6, 5.2, FLAT, 0, S, S, W_STONE);
        deco(f.box(-0.5, 1.35, 0.36, 0.36, 5.4, FLAT, 0, C_GLOW, C_GLOW, W_GLOW));
        deco(f.box(1.3, -0.5, 0.1, 0.55, 1.2, FLAT, 0, C_GLOW, C_GLOW, W_GLOW));   // the forge mouth
        deco(f.box(2.1, 0.9, 0.2, 0.34, 0.65, FLAT, 0, C_SLIT, C_SLIT, W_SMOOTH));
        return this.stand(f, 2, 0.4);
      }
      case 'belfry': {
        // A tall watchtower with a beacon burning on it.
        const H = this.city ? 14.5 : 12;
        f.box(0, 0, 1.35, 1.35, H, CRENEL, 0, S, S, W_STONE);
        deco(f.cyl(0, 0, 0.55, H + 0.5, FLAT, 0, C_SLIT, C_SLIT, W_SMOOTH));
        deco(f.cyl(0, 0, 0.42, H + 0.8, CONE, 1.3, C_GLOW, C_GLOW, W_GLOW));
        for (const s of [-1, 1]) device(f.box(s * 1.42, 0, 0.05, 0.6, H - 2.2, FLAT, 0, this.cloth, this.cloth, W_CANVAS), H - 5.6);
        return this.stand(f, 2, 0.4);
      }
      case 'mage': {
        // A wizard's tower: slim and too tall, runes winding up it, a stair turret, a light on its tip that never goes out.
        const H = this.city ? 17 : this.hamlet ? 9.5 : 13.5;
        f.cyl(0, 0, 1.45, H, CRENEL, 0.85, S, C_ARCROOF, W_GLYPH).side = 3;
        f.cyl(0, 0, 1.08, H + 2.6, CONE, 5, S, C_ARCROOF, W_GLYPH).side = 3;
        f.cyl(0, 0, 1.8, 1.2, FLAT, 0, S, S, W_ASHLAR);
        deco(f.cyl(0, 0, 0.5, H + 7.8, DOME, 0.5, C_ARCANE, C_ARCANE, W_GLOW), H + 7.1);
        f.cyl(0.3, 1.75, 0.7, H * 0.55, CONE, 1.8, S, C_ARCROOF, W_STONE);
        return this.stand(f, 2, 0.4);
      }
      case 'baths': {
        // Baths: a domed hall between two low wings, a gabled porch.
        f.box(0, 0, 1.9, 3.5, 2.5, FLAT, 0, S, S, W_CHAPEL);
        f.cyl(0, 0, 1.75, 3.5, DOME, 1.75, S, C_TOWER_ROOF, W_ASHLAR);
        deco(f.cyl(0, 0, 0.13, 5.8, DOME, 0.2, C_GOLD, C_GOLD, W_SMOOTH));
        deco(f.box(2.3, 0, 0.75, 1.5, 2.9, GABLE, 1.1, S, C_TOWER_ROOF, W_CHAPEL, false, 'x'));
        return this.stand(f, 2, 0.4);
      }
      default: {
        // A market: two rows of stalls facing each other.
        const n = this.c.elems.length;
        let k = 0;
        for (const s of [-1, 1]) for (const y of [-3, 0, 3]) if (this.stall(f.px(s * 2.1, y), f.py(s * 2.1, y), -s * dx, -s * dy)) k++;
        if (k >= 4) return true;
        this.c.elems.length = n;
        return false;
      }
    }
  }

  // ---- the harbour ----
  /** Shore spots with open water ahead: [u, v, dx, dy, tiles of water], the best first, 8 tiles apart. */
  quays() {
    const c = this.c, wet = (u: number, v: number) => { const t = rawTile(c, u, v); return t === 2 || t === 3; }, all: [number, number, number, number, number][] = [];
    const lim = this.R + 4;
    for (let v = -lim; v <= lim; v++) for (let u = -lim; u <= lim; u++) {
      if (Math.hypot(u, v) > lim || !walkable(c, u, v)) continue;
      for (const [dx, dy] of DIRS) {
        let n = 0;
        while (n < 12 && wet(u + dx * (n + 1), v + dy * (n + 1)) && Math.hypot(u + dx * (n + 1), v + dy * (n + 1)) < this.R + 4) n++;
        if (n >= 5) all.push([u, v, dx, dy, n]);
      }
    }
    const score = (q: number[]) => q[4] - Math.hypot(q[0], q[1]) * 0.35 + rnd(ihash(c.h, q[0], q[1]), 1);
    all.sort((a, b) => score(b) - score(a));
    const out: typeof all = [];
    for (const q of all) if (out.length < 3 && out.every(o => Math.hypot(o[0] - q[0], o[1] - q[1]) > 8)) out.push(q);
    return out;
  }
  harbour() {
    const c = this.c, qs = this.quays();
    for (const [k, [u, v, dx, dy, n]] of qs.entries()) {
      // A pier on piles, a ship or a boat beside it, a crane and a warehouse behind.
      const base = altAt(c, u + dx, v + dy), len = Math.min(n - 0.5, 8), f = this.frame(u, v, dx, dy), H = altAt(c, u, v) - base;
      f.box(len / 2, 0, len / 2 + 0.5, 0.95, 0.4 + H, FLAT, 0, C_WOOD, C_WOOD, W_PLANK, false, 'x');
      for (let x = 1; x < len; x += 2.6) for (const s of [-1, 1]) f.cyl(x, s * 0.95, 0.17, 1.15 + H, FLAT, 0, C_TIMBER, C_TIMBER, W_SMOOTH);
      f.lamp(len - 0.3, 0, 2.6 + H);
      const s = this.r() < 0.5 ? 1 : -1, y = s * 2.3, x = Math.max(2.8, len - 2.4), big = k === 0 && n >= 7;
      if (big) {
        f.box(x, y, 1.9, 0.95, 1.1, FLAT, 0, C_WOOD, C_WOOD, W_PLANK, false, 'x');
        f.box(x + 2.2, y, 0.75, 0.6, 1.5, FLAT, 0, C_WOOD, C_WOOD, W_PLANK, false, 'x');
        f.box(x - 2.0, y, 0.65, 0.9, 2.1, FLAT, 0, C_TIMBER, C_WOOD, W_PLANK);
        f.cyl(x + 0.2, y, 0.16, 7.2, FLAT, 0, C_WOOD, C_WOOD, W_SMOOTH);
        deco(f.box(x + 0.45, y, 0.09, 1.75, 5.9, FLAT, 0, this.cloth, C_LIGHT, W_CANVAS), 2.7);
        deco(f.box(x + 0.4, y, 0.1, 1.95, 6.1, FLAT, 0, C_WOOD, C_WOOD, W_SMOOTH), 5.9);
        device(f.box(x - 0.45, y, 0.5, 0.05, 7.1, FLAT, 0, this.cloth, this.cloth, W_CANVAS), 6.4);
      } else {
        f.box(x, y, 1.3, 0.55, 0.6, FLAT, 0, C_WOOD, C_WOOD, W_PLANK, false, 'x');
        f.box(x, y, 0.95, 0.35, 0.65, FLAT, 0, C_TIMBER, C_TIMBER, W_SMOOTH, false, 'x');
      }
      if (!f.parts.some(e => clash(c, e, 0.1))) for (const e of f.parts) { e.open = true; e.base = base; c.elems.push(e); }
      // Clear the way to the pier, then what stands on the quay.
      street(c, u, v, u - dx * 3, v - dy * 3, 1.2);
      if (k < 2) this.near(u, v, dx, dy, (a, b) => this.crane(a, b, dx, dy), 2.5, 7);
      this.near(u, v, dx, dy, (a, b) => this.warehouse(a, b, dx, dy), 3, 12);
    }
  }
  /** Try `build` at spots along the shore round (u, v), nearest first. */
  private near(u: number, v: number, dx: number, dy: number, build: (u: number, v: number) => boolean, r0: number, r1: number) {
    for (let y = r0; y <= r1; y++) for (const s of [1, -1]) for (let x = 1; x <= 6; x++) if (build(u - dx * x - dy * s * y, v - dy * x + dx * s * y)) return true;
    return false;
  }
  private crane(u: number, v: number, dx: number, dy: number) {
    const f = this.frame(u, v, dx, dy);
    f.box(0, 0, 0.95, 0.95, 0.9, FLAT, 0, C_STONE, C_STONE, W_STONE);
    deco(f.box(-0.25, 0, 0.6, 0.6, 2.5, PYRAMID, 0.7, C_WOOD, C_ROOF2, W_WOOD));
    deco(f.box(0, 0, 0.2, 0.2, 5.8, FLAT, 0, C_WOOD, C_WOOD, W_SMOOTH));
    deco(f.box(0.9, 0, 2.3, 0.17, 5.7, FLAT, 0, C_WOOD, C_WOOD, W_SMOOTH, false, 'x'), 5.3);
    deco(f.box(2.9, 0, 0.07, 0.07, 5.3, FLAT, 0, C_SLIT, C_SLIT, W_SMOOTH), 2.9);
    deco(f.box(2.9, 0, 0.42, 0.42, 2.9, FLAT, 0, C_HAY, C_HAY, W_PLANK), 2.1);
    return this.stand(f, 2, 0.3);
  }
  private warehouse(u: number, v: number, dx: number, dy: number) {
    const f = this.frame(u, v, dx, dy), h = this.city ? 4.6 : 3.6;
    f.box(0, 0, 2.3, 1.75, h, GABLE, 2.0, C_WOOD, C_ROOF2, W_WOOD, false, 'x');
    deco(f.box(2.3, 0, 0.1, 0.7, 2.0, FLAT, 0, C_TIMBER, C_TIMBER, W_PLANK));
    deco(f.box(2.6, 0, 0.6, 0.12, h + 1.0, FLAT, 0, C_TIMBER, C_TIMBER, W_SMOOTH), h + 0.75);   // the hoist beam
    deco(f.box(2.95, 1.2, 0.38, 0.38, 0.75, FLAT, 0, C_HAY, C_HAY, W_PLANK));
    deco(f.cyl(2.9, -1.2, 0.32, 0.8, FLAT, 0, C_WOOD, C_WOOD, W_PLANK));
    return this.stand(f, 2, 0.4);
  }
  /** On the shore nearest the sea. */
  lighthouse() {
    const c = this.c, R = this.R;
    let best: [number, number] | null = null, bs = Infinity;
    for (let k = 0; k < 32; k++) {
      const a = k / 32 * Math.PI * 2;
      for (let rr = R - 3; rr <= R + 3; rr++) {
        const u = Math.round(Math.cos(a) * rr), v = Math.round(Math.sin(a) * rr);
        if (!walkable(c, u, v)) continue;
        let wet = 0;
        for (const [dx, dy] of DIRS) if (rawTile(c, u + dx * 3, v + dy * 3) === 2 || rawTile(c, u + dx * 3, v + dy * 3) === 3) wet++;
        if (wet && rr + (4 - wet) < bs) { bs = rr + (4 - wet); best = [u, v]; }
      }
    }
    if (!best) return;
    const H = this.city ? 15.5 : 13;
    const e = cyl(best[0], best[1], 1.35, H, CONE, 2.2, C_LIGHT, C_BANNER, W_LIGHT, ihash(c.h, 9, 9));
    if (!place(c, e, 3, true)) return;
    const add = (r: number, h: number, z0: number) => { const g = deco(cyl(e.cx, e.cy, r, h, FLAT, 0, C_STONE, C_STONE_TOP, W_ASHLAR, ihash(c.h, 9, h * 10 | 0)), z0); g.base = e.base; c.elems.push(g); };
    add(1.75, 1.3, 0); add(1.85, H - 1.25, H - 1.6);
  }

  // ---- houses ----
  house(u: number, v: number, hh: number) {
    const { city, hamlet } = this, rr = Math.hypot(u, v), [fx, fy] = this.facing(u, v), f = new Frame(u, v, fx, fy, hh);
    const wall = [C_PLASTER, C_PLASTER2, C_PLASTER3][hh % 3], roof = [C_ROOF, C_ROOF, C_ROOF2, C_ROOF3][(hh >>> 3) % 4];
    // Towns build tall and narrow, cities taller still, tallest round the plaza.
    const q = rnd(hh, 5), inner = rr < this.plaza + 7;
    const near = this.c.keep.some(k => k.r !== undefined && Math.hypot(k.u - u, k.v - v) < 11) && rr > this.plaza + 3;   // low houses round the arrival square: the camera looks over them
    const storeys = near ? 1 : city ? 2 + (q < 0.6 ? 1 : 0) + (q < 0.2 && inner ? 1 : 0) : hamlet ? 1 + (q < 0.3 ? 1 : 0) : 1 + (q < 0.8 ? 1 : 0) + (q < 0.25 ? 1 : 0);
    const hy = 1.25 + rnd(hh, 3) * (city ? 1.2 : 1.0), hx = 1.05 + rnd(hh, 4) * 0.5, h = storeys * 1.25 + 0.55, rh = 1.3 + hx * 0.6 + rnd(hh, 7) * 0.5;
    const main = f.box(0, 0, hx, hy, h, rnd(hh, 6) < (city ? 0.25 : 0.12) ? HIP : GABLE, rh, wall, roof, W_HOUSE, true, 'y');
    if (clash(this.c, main, hamlet ? 0.75 : 0.42)) return false;
    const kind = rnd(hh, 10), side = rnd(hh, 11) < 0.5 ? 1 : -1;
    if (kind < 0.2) f.box(hx * 0.6, side * (hy - 0.72), hx * 0.4 + 0.75, 0.72, h - (storeys > 1 ? 0.6 : 0), GABLE, 1.25, wall, roof, W_HOUSE, false, 'x').open = true;   // a gabled front
    else if (kind < 0.38 && storeys > 1) deco(f.box(hx * 0.5, side * (hy - 0.85), hx * 0.5 + 0.42, 0.62, h + 0.45, GABLE, 1.25, C_PLASTER, roof, W_HOUSE, false, 'x'));   // a tall narrow bay
    else if (kind < 0.5 && !hamlet) f.cyl(hx * 0.8, side * hy * 0.9, 0.72, h + 1.5, CONE, 2.1, wall, C_TOWER_ROOF, W_HOUSE);   // a rich house's corner turret
    else if (kind < 0.62) f.box(-hx - 0.7, side * (hy - 0.9), 0.95, 0.9, h - (storeys > 1 ? 1.25 : 0.35), GABLE, 1.2, wall, roof, W_HOUSE, false, 'x');   // an L
    if (inner && !hamlet && rnd(hh, 12) < 0.35) {
      // A shop's booth against the front.
      deco(f.box(hx + 0.3, -side * hy * 0.35, 0.3, hy * 0.5, 1.5, FLAT, 0, rnd(hh, 13) < 0.5 ? this.cloth : this.cloth2, C_LIGHT, W_CANVAS));
      deco(f.box(hx + 0.55, -side * hy * 0.35, 0.22, hy * 0.45, 0.75, FLAT, 0, C_WOOD, C_WOOD, W_PLANK));
    }
    if (rnd(hh, 14) < 0.45) deco(f.box(-hx * 0.35, -side * hy * 0.62, 0.21, 0.21, h + rh + 0.35, FLAT, 0, C_STONE, C_STONE_TOP, W_STONE));   // a chimney
    return this.stand(f, 1.7, hamlet ? 0.6 : 0.35);
  }
}

/** The four corners between the streets: k turns from the corner behind the plaza, seen from the best gate. */
const corner = (back: number[], k: number): [number, number] => {
  const a = Math.atan2(back[1], back[0]) + Math.PI / 4 + k * Math.PI / 2;
  return [Math.cos(a), Math.sin(a)];
};

export function townLayout(c: Ctx, R: number, tier0: string, port: boolean) {
  const h = c.h, tier: Tier = tier0 === 'city' || tier0 === 'hamlet' ? tier0 : 'town';
  const city = tier === 'city', hamlet = tier === 'hamlet';
  // Gates: on the sides whose outside is open land, the best first; towns keep at least two.
  const scored = DIRS.map(([dx, dy], k) => ({ dx, dy, s: gateScore(c, dx, dy, R) + (k === h % 4 ? 0.5 : 0) })).sort((a, b) => b.s - a.s);
  const keep = scored.filter((g, k) => k < 2 || g.s >= scored[0].s * 0.55);
  const gates: Gate[] = keep.map(g => ({ u: g.dx * R, v: g.dy * R, dx: g.dx, dy: g.dy }));
  (c as unknown as { gates: Gate[] }).gates = gates;
  const sw = hamlet ? 1.3 : city ? 2.1 : 1.6;
  const plaza = hamlet ? 4.2 : city ? 7.2 : 5.6;
  // Streets: gate to plaza, and on out past the wall to meet the land.
  for (const g of gates) street(c, 0, 0, g.dx * (R + 6), g.dy * (R + 6), sw);
  if (city) for (let k = 0; k < 24; k++) {
    const a0 = k / 24 * Math.PI * 2, a1 = (k + 1) / 24 * Math.PI * 2, rr = R * 0.62;
    street(c, Math.cos(a0) * rr, Math.sin(a0) * rr, Math.cos(a1) * rr, Math.sin(a1) * rr, 1.2);
  }
  disc(c, 0, 0, plaza, CODE_STREET, true);
  // Where the party arrives, when the layout's middle stands off it: a small square, and a street to the plaza.
  const spot = c.keep.find(k => k.r !== undefined) ?? { u: 0, v: 0 };
  if (spot.u || spot.v) { street(c, 0, 0, spot.u, spot.v, 1.2); disc(c, spot.u, spot.v, hamlet ? 2.8 : 3.6, CODE_STREET, true); }
  // Walls: stone with towers for towns and cities, a palisade of logs round a hamlet.
  const wallH = hamlet ? 2.6 : city ? 5.0 : 4.0, thick = hamlet ? 1.5 : city ? 2.0 : 1.7;
  const t = new Town(c, R, tier, plaza, sw, R - thick - (hamlet ? 1.4 : 1.6));
  const nv = Math.max(12, Math.round(Math.PI * 2 * R / 4.2));
  const pts = ringWall(c, R, nv, hamlet ? 0.07 : 0.05, (h % 100) / 100 * 0.5, gates.map(g => [g.dx, g.dy]), sw + 0.6,
    wallH, thick, hamlet ? W_WOOD : W_STONE, WALLTOP, 1);
  const tr = hamlet ? 1.1 : city ? 1.9 : 1.55, th = wallH + (hamlet ? 1.6 : city ? 3.2 : 2.6);
  for (const g of gates) gatehouse(t, g, pts, wallH, thick, tr, th);
  const flank = c.elems.filter(e => e.h > th);
  pts.forEach(([u, v], k) => {
    if (k % (hamlet ? 4 : 2) !== 0) return;
    const e = hamlet ? box(u, v, u, v, tr, tr, th, PYRAMID, 1.4, C_WOOD, C_ROOF, W_WOOD, ihash(h, k, 77))
      : cyl(u, v, tr, th, (k / 2) % 2 ? CONE : CRENEL, 2.4, C_STONE, C_TOWER_ROOF, W_STONE, ihash(h, k, 77));
    if (!flank.some(o => overlap(o, e, 0.3))) place(c, e, 3.5);
  });

  // The corners of the plaza: the church and the guild hall behind it, the square and the inn in front.
  const back = gates[0] ? [-gates[0].dx, -gates[0].dy] : [0, -1], turn = (h >>> 11) & 1, order = turn ? [0, 3, 1, 2] : [3, 0, 2, 1];
  const used = new Set<number>();
  /** Build at the wished corner of the plaza, else at another one, else a little farther out. */
  const atCorner = (want: number, r: number, build: (u: number, v: number, dx: number, dy: number) => boolean) => {
    for (const far of [0, 1.5, 3.5]) for (let j = 0; j < 4; j++) {
      const k = order[(want + j) % 4], [dx, dy] = corner(back, k);
      if (used.has(k) || !build(dx * (r + far), dy * (r + far), dx, dy)) continue;
      used.add(k);
      return true;
    }
    return false;
  };
  // The square goes first (it needs the most open ground): on the plaza's own middle when the party arrives elsewhere.
  const spotFar = c.keep.every(k => Math.hypot(k.u, k.v) > (k.r ?? 2.5) + 2.6);
  const cp = hamlet ? ['well', 'well', 'fountain', 'cross'][t.int(0, 3)] : CENTREPIECES[[0, 1, 0, 3][t.int(0, 3)]];
  const sqR = hamlet ? 3.0 : city ? 4.6 : 4.0;
  const square = (u: number, v: number, dx: number, dy: number) => {
    if (!t.centrepiece(cp, u, v, -dx, -dy)) return false;
    disc(c, u, v, sqR, CODE_STREET, true);
    // Stalls round its far side, open toward it.
    const n = hamlet ? 2 : city ? 6 : 5, a0 = Math.atan2(dy, dx);
    for (let k = 0; k < n; k++) {
      const a = a0 + (k - (n - 1) / 2) * (hamlet ? 1.1 : 0.68), rr = sqR - 0.1;
      t.stall(u + Math.cos(a) * rr, v + Math.sin(a) * rr, -Math.cos(a), -Math.sin(a));
    }
    return true;
  };
  if (!(spotFar && square(0, 0, -back[0], -back[1]))) atCorner(2, 6.4 + (hamlet ? 1.6 : city ? 2.4 : 2.1), square);
  const pr = plaza + 0.9;
  if (!atCorner(0, Math.max(pr + (hamlet ? 2.4 : city ? 5.3 : 3.7), 0), (u, v, dx, dy) => t.church(u, v, dx, dy))) t.somewhere(pr + 3, R * 0.7, (u, v) => t.church(u, v, ...unit(u, v)));
  if (!hamlet) atCorner(1, pr + (city ? 3.6 : 3.0), (u, v, dx, dy) => t.guildHall(u, v, dx, dy));
  if (!atCorner(3, pr + 2.4, (u, v, dx, dy) => t.inn(u, v, -dx, -dy))) t.somewhere(pr + 2, R * 0.7, (u, v) => t.inn(u, v, ...t.facing(u, v)));
  if (port) { t.lighthouse(); t.harbour(); }
  // What the place is known for.
  const sp = SPECIAL[tier], pool = sp.of.slice();
  // (Every town and city has its wizard, and some hamlets.)
  if (!hamlet) pool.splice(pool.indexOf('mage'), 1);
  if (!hamlet || rnd(h, 610) < 0.4) t.special('mage');
  for (let n = (port ? sp.n - 2 : sp.n) - (hamlet ? 0 : 1); n > 0 && pool.length;) if (t.special(pool.splice(t.int(0, pool.length - 1), 1)[0])) n--;

  // Houses: packed close along the streets and in blocks between them (a jittered fine grid, tried in a
  // seeded order), each set square to the nearest street, never on a street, the plaza or another house.
  const cand: [number, number, number][] = [];
  const step = hamlet ? 2.2 : 2.1;
  for (let gy = -R; gy <= R; gy += step) for (let gx = -R; gx <= R; gx += step) {
    const hh = ihash(h, Math.round(gx * 10), Math.round(gy * 10) ^ 0x4e5);
    const u = gx + (rnd(hh, 1) - 0.5) * step * 0.6, v = gy + (rnd(hh, 2) - 0.5) * step * 0.6;
    const rr = Math.hypot(u, v);
    if (rr > t.lim || rr < plaza + 1.1) continue;
    // Nearer the plaza first (the old town is densest), shuffled a little.
    cand.push([u, v, rr + rnd(hh, 8) * (hamlet ? 9 : 5)]);
  }
  cand.sort((a, b) => a[2] - b[2]);
  let k = 0;
  for (const [u, v] of cand) {
    const hh = ihash(h, k++, 0x4e6);
    if (rnd(hh, 9) < (hamlet ? 0.1 : 0.04)) continue;
    t.house(u, v, hh);
  }
  // Street lamps on alternate sides, from the plaza to the gates.
  for (const g of gates) for (let r = plaza + 1.2, n = 0; r < R - 2; r += hamlet ? 6 : 5.2, n++) {
    const s = n & 1 ? 1 : -1, f = t.frame(g.dx * r - g.dy * s * (sw + 0.35), g.dy * r + g.dx * s * (sw + 0.35), 1, 0);
    f.lamp(0, 0, 2.4);
    t.prop(f);
  }
  // Loose ends: haystacks and carts in a hamlet, barrels, carts and garden trees in a town.
  for (let n = hamlet ? 9 : city ? 12 : 9; n > 0; n--) t.somewhere(plaza + 1, t.lim, (u, v) => {
    const f = t.frame(u, v, Math.cos(n * 2.4), Math.sin(n * 2.4)), q = n % 3;
    if (c.code[(Math.round(v) + c.ext) * c.S + Math.round(u) + c.ext] === CODE_STREET) return false;
    if (q === 0) {
      f.box(0, 0, 0.95, 0.5, 0.85, FLAT, 0, C_WOOD, C_WOOD, W_PLANK, false, 'x');
      f.box(0, 0, 0.8, 0.4, 0.95, HIP, 0.35, C_HAY, C_HAY, W_SMOOTH, false, 'x');
      for (const s of [-1, 1]) f.box(-0.3, s * 0.58, 0.36, 0.07, 0.72, FLAT, 0, C_TIMBER, C_TIMBER, W_SMOOTH);
      f.box(1.4, 0, 0.5, 0.08, 0.55, FLAT, 0, C_WOOD, C_WOOD, W_SMOOTH, false, 'x');
    } else if (hamlet) for (const [x, y, r] of q === 1 ? [[0, 0, 0.95], [1.3, 0.9, 0.7]] : [[0, 0, 0.8]]) f.cyl(x, y, r, 0.45, CONE, r * 1.6, C_HAY, C_HAY, W_SMOOTH);
    else if (q === 1) for (const y of [-0.9, 0.1, 1.1]) f.cyl(0, y, 0.42, 0.4, CONE, 2.4 + y * 0.3, C_LEAF, C_LEAF, W_LEAF);
    else { f.cyl(0, 0, 0.32, 0.8, FLAT, 0, C_WOOD, C_WOOD, W_PLANK); f.cyl(0.1, 0.72, 0.32, 0.8, FLAT, 0, C_WOOD, C_WOOD, W_PLANK); f.box(0.8, 0.2, 0.36, 0.36, 0.7, FLAT, 0, C_HAY, C_HAY, W_PLANK); }
    return t.prop(f);
  }, 12);
  // Clear ground inside and round the walls (no trees in the streets and gardens).
  disc(c, 0, 0, R + 3.5, CODE_YARD);
  seal(c);
}
/** The steps the walk takes (path.ts tooSteep and cornerOk, in quarter tiles; path.ts cannot be imported here: gen.ts needs this file first). */
const STEP = 1.15 * 4 + 1, STEP_D = 1.15 * 4 * Math.SQRT2 + 1;
const unit = (u: number, v: number): [number, number] => { const l = Math.hypot(u, v) || 1; return [u / l, v / l]; };

/** Two towers either side of a gate, an arch over the road between them, banners on the towers' outer faces. */
function gatehouse(t: Town, g: Gate, ring: [number, number][], wallH: number, thick: number, tr: number, th: number) {
  const c = t.c, h = c.h, { hamlet, city } = t, across = t.sw + 0.6 + tr + 0.2, up: Elem[] = [];
  // On the wall's own line (the ring wobbles): how far out it runs beside the gate, both sides.
  let sum = 0, n = 0;
  ring.forEach(([x0, y0], k) => {
    const [x1, y1] = ring[(k + 1) % ring.length], a0 = -x0 * g.dy + y0 * g.dx, a1 = -x1 * g.dy + y1 * g.dx;
    for (const s of [-1, 1]) if ((a0 - across * s) * (a1 - across * s) < 0) {
      const q = (across * s - a0) / (a1 - a0), along = (x0 + (x1 - x0) * q) * g.dx + (y0 + (y1 - y0) * q) * g.dy;
      if (along > 0) { sum += along; n++; }
    }
  });
  const rr = n ? sum / n : t.R * 0.99;
  for (const s of [-1, 1]) {
    const u = g.dx * rr - g.dy * across * s, v = g.dy * rr + g.dx * across * s;
    const e = hamlet ? box(u, v, g.dx, g.dy, tr, tr, th + 0.4, PYRAMID, 1.5, C_WOOD, C_ROOF, W_WOOD, ihash(h, s, 91))
      : cyl(u, v, tr + 0.15, th + 0.8, CONE, 2.8, C_STONE, C_TOWER_ROOF, W_STONE, ihash(h, g.dx * 3 + g.dy, s + 5));
    if (place(c, e, 3.5)) up.push(e);
  }
  const f = t.frame(g.dx * rr, g.dy * rr, g.dx, g.dy);
  const road = altAt(c, Math.round(f.cx), Math.round(f.cy));
  for (const e of up) {
    const b = new Frame(e.cx, e.cy, g.dx, g.dy, e.hs);
    device(b.box(tr + (hamlet ? 0.1 : 0.36), 0, 0.06, hamlet ? 0.45 : 0.6, th - 0.5, FLAT, 0, t.cloth, t.cloth, W_CANVAS), hamlet ? 1.9 : th - (city ? 4.2 : 3.4));
    b.parts[0].base = e.base;
    c.elems.push(b.parts[0]);
  }
  // The arch needs both its towers, at about one height, and a road under it that does not climb into it.
  if (up.length < 2 || Math.abs(up[0].base - up[1].base) > 2.5 || Math.max(up[0].base, up[1].base) - road > 1.5) return;
  const span = t.sw + 0.85, z = hamlet ? 3.1 : city ? 4.1 : 3.6;
  if (hamlet) deco(f.box(0, 0, 0.36, span + 0.15, 3.5, GABLE, 0.9, C_WOOD, C_ROOF, W_WOOD, false, 'y'), z);
  else {
    deco(f.box(0, 0, 0.5, span, wallH + (city ? 2.2 : 1.5), CRENEL, 0, C_STONE, C_STONE_TOP, W_ASHLAR, false, 'y'), z);
    // The arch's haunches.
    for (const s of [-1, 1]) deco(f.box(0, s * (span - 0.45), 0.45, 0.45, z, FLAT, 0, C_STONE, C_STONE, W_ASHLAR, false, 'x'), z - 0.75);
    device(f.box(0.64, 0, 0.06, 0.8, wallH + (city ? 1.7 : 1.1), FLAT, 0, t.cloth2, t.cloth2, W_CANVAS), z + 0.15);
  }
  for (const e of f.parts) { e.base = road; c.elems.push(e); }
}

/**
 * Nothing the walls stand on may cut off open ground. structures.ts fills the pockets that walls shut in, but
 * (1) its flood takes a diagonal step up a slope the walk refuses (path.ts cornerOk: one of the two side cells
 * must be walkable up and down too), so a steep shelf along the foot of a wall counted as open and was in fact
 * cut off; and (2) land that runs on past the raster's edge never counted as shut in, though a wall may have
 * closed the one pass to it (a mountain trail through the grounds). Here the flood takes the walk's own steps:
 * where the bare land led on to the raster's edge and the built-up land does not, whatever stands on
 * the shortest way there comes down; then the pockets left inside are filled.
 */
function seal(c: Ctx) {
  const { S, ext } = c, n = S * S, alt = new Float32Array(n), dry = new Uint8Array(n);
  const spot = c.keep.find(k => k.r !== undefined && Math.abs(k.u) <= ext && Math.abs(k.v) <= ext) ?? { u: 0, v: 0 }, at = (spot.v + ext) * S + spot.u + ext;
  for (let k = 0; k < n; k++) {
    const u = k % S - ext, v = Math.floor(k / S) - ext, t = rawTile(c, u, v);
    alt[k] = altAt(c, u, v) * 4;
    dry[k] = t >= 0 && c.raw.walkable(t) ? 1 : t >= 0 && t === c.raw.river && c.code[k] === CODE_STREET ? 2 : 0;
  }
  const step = (i: number, j: number) => Math.abs(alt[i] - alt[j]) <= STEP;
  /** Cells the walk reaches from `from` over `open` ground; `cost` cells last (the way through the fewest of them), `prev` the way back. */
  const flood = (from: number[], open: Uint8Array, cost?: Uint8Array) => {
    const dist = new Int32Array(n).fill(-1), prev = new Int32Array(n).fill(-1);
    let now = from.filter(k => open[k]);
    for (const k of now) dist[k] = 0;
    for (let d = 0; now.length; d++) {
      const next: number[] = [];
      for (let i = 0; i < now.length; i++) {
        const k = now[i], x = k % S, y = (k - x) / S;
        if (dist[k] !== d) continue;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx, ny = y + dy, m = ny * S + nx;
          if ((!dx && !dy) || nx < 0 || ny < 0 || nx >= S || ny >= S || !open[m]) continue;
          const a = y * S + nx, b = ny * S + x;
          if (dx && dy) {
            if (!open[a] || !open[b] || Math.abs(alt[k] - alt[m]) > STEP_D || !((step(k, a) && step(a, m)) || (step(k, b) && step(b, m)))) continue;
          } else if (!step(k, m)) continue;
          const w = d + (cost?.[m] ?? 0);
          if (dist[m] >= 0 && dist[m] <= w) continue;
          dist[m] = w; prev[m] = k;
          (w === d ? now : next).push(m);
        }
      }
      now = next;
    }
    return { dist, prev };
  };
  const edge: number[] = [];
  for (let k = 0; k < n; k++) { const x = k % S, y = (k - x) / S; if (x === 0 || y === 0 || x === S - 1 || y === S - 1) edge.push(k); }
  // The bare land in the raster, region by region (from the spot, then from the raster's edge: a pass may lead
  // from one side of it to the other), each with the cells of it on the edge.
  const land: { from: number; rim: number[] }[] = [], got = new Uint8Array(n);
  for (const from of [at, ...edge]) {
    if (got[from] || !dry[from]) continue;
    const { dist } = flood([from], dry);
    for (let k = 0; k < n; k++) if (dist[k] >= 0) got[k] = 1;
    land.push({ from, rim: edge.filter(k => dist[k] >= 0) });
  }
  for (let round = 0; ; round++) {
    const open = dry.slice(), built = new Uint8Array(n), by: Elem[][] = [];
    for (const e of c.elems) {
      if (e.open) continue;
      const b = Math.ceil(e.bound + 0.5);
      for (let v = Math.max(-ext, Math.floor(e.cy) - b); v <= Math.min(ext, Math.ceil(e.cy) + b); v++) for (let u = Math.max(-ext, Math.floor(e.cx) - b); u <= Math.min(ext, Math.ceil(e.cx) + b); u++) {
        if (!covers(e, u, v, 0.2)) continue;
        const k = (v + ext) * S + u + ext;
        open[k] = 0; built[k] = 1; (by[k] ??= []).push(e);
      }
    }
    const drop = new Set<Elem>();
    for (const { from, rim } of land) {
      if (!open[from] || round >= 8) continue;
      const seen = flood([from], open).dist, cut = rim.filter(k => open[k] && seen[k] < 0);
      if (!cut.length) continue;
      const { dist, prev } = flood([from], dry, built);
      let to = cut[0];
      for (const k of cut) if (dist[k] < dist[to]) to = k;
      for (let k = to; k >= 0; k = prev[k]) {
        // A diagonal step needs both the cells beside it open too.
        const j = prev[k] < 0 ? k : prev[k];
        for (const m of [k, k - k % S + j % S, j - j % S + k % S]) for (const e of by[m] ?? []) drop.add(e);
      }
      if (drop.size) break;
    }
    if (drop.size) { fell(c, drop); continue; }
    // Filling one pocket can shut the corner another way out went round: until nothing more is cut off.
    for (let more = true; more;) {
      const out = flood(edge, open).dist, inside = flood([at], open).dist;
      more = false;
      for (let k = 0; k < n; k++) if (open[k] === 1 && out[k] < 0 && inside[k] < 0) { c.code[k] = CODE_SOLID; open[k] = 0; more = true; }
    }
    return;
  }
}
/** Take solids down, and with each what hung on it or stood in it. */
function fell(c: Ctx, drop: Set<Elem>) {
  c.elems = c.elems.filter(e => !drop.has(e) && !(e.open && [...drop].some(d => overlap(d, e, 0.1))));
}
