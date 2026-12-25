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
import { ancientTree, crystalSpire, dwarvenGate, forestShrine, ruinedTower, stoneArch } from './landmark-parts-a';
import { iceMonolith, lighthouse, obelisk, smokingAltar, statue, sunkenShrine } from './landmark-parts-b';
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
  lift(e: Elem, z0: number) { e.z0 = z0; e.open = true; return e; }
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
export function buildLandmark(k: LmKit, s: LandmarkSpec) {
  const b = new LmB(k, s);
  BUILD[s.archetype](b, s);
  // Lights drift round every landmark: a few fireflies at a plain one, a ring of wisps at one with a glow of its own.
  for (let i = 0, n = s.glowK > 0 ? 4 + s.parts : 2; i < n; i++) {
    const a = b.r() * Math.PI * 2, d = b.ab(3.2, 9.5), z = b.ab(1.4, 6.8), x = Math.cos(a) * d, y = Math.sin(a) * d;
    if (b.free(x, y, 0.3)) k.decor(b.lift(b.cyl(x, y, 0.13, z + 0.26, DOME, 0.13, C_GLOW, C_GLOW, W_GLOW), z), 9);
  }
}

/** Overall size: the look's height against its archetype's usual one (0.82 .. 1.18). */
const BASE_H: Record<string, number> = {
  'ruined-tower': 46, 'stone-arch': 34, 'ancient-tree': 50, 'forest-shrine': 30, 'crystal-spire': 46, 'dwarven-gate': 38,
  'lighthouse': 54, 'sunken-shrine': 30, 'obelisk': 48, 'statue': 42, 'ice-monolith': 44, 'smoking-altar': 30,
};
const scaleOf = (s: LandmarkSpec) => s.h / (BASE_H[s.archetype] ?? 40);
const TAU = Math.PI * 2;

const BUILD: Record<LandmarkSpec['archetype'], (b: LmB, s: LandmarkSpec) => void> = {
  // The six land landmarks built grand (landmark-parts-a.ts): a watchtower torn open or still crowned, a
  // carved arch over a processional way, a colossal tree with a door in its roots, a tiered shrine, crystal
  // bursting out of split rock, a gate in a cliff between giant guardians.
  'ruined-tower': (b, s) => ruinedTower(b, s, scaleOf(s)),
  'stone-arch': (b, s) => stoneArch(b, s, scaleOf(s)),
  'ancient-tree': (b, s) => ancientTree(b, s, scaleOf(s)),
  'forest-shrine': (b, s) => forestShrine(b, s, scaleOf(s)),
  'crystal-spire': (b, s) => crystalSpire(b, s, scaleOf(s)),
  'dwarven-gate': (b, s) => dwarvenGate(b, s, scaleOf(s)),

  // A lighthouse on its rocks: a banded (or plain white) tower, a gallery round the lamp room, a cap; a
  // keeper's cottage beside it.
  'lighthouse': (b, s) => lighthouse(b, s, scaleOf(s)),

  // A drowned shrine: a flooded floor, a ring of columns (broken with wear), a dome on them or what is
  // left of its lintels, an orb glowing over a pedestal, weed at the water's edge.
  'sunken-shrine': (b, s) => sunkenShrine(b, s, scaleOf(s)),

  // An obelisk (or two): a stepped plinth, a tapering shaft carved with runes, a gilded tip (bare when
  // worn); posts or standing stones round its court.
  'obelisk': (b, s) => obelisk(b, s, scaleOf(s)),

  // A statue: a colossus on its plinth (arms raised, a sword, or a staff with a glowing orb), a king on a
  // throne, or a fallen one in pieces; braziers before it.
  'statue': (b, s) => statue(b, s, scaleOf(s)),

  // An ice monolith: a slab of ice (something dark frozen inside some), lesser slabs round it, drifts of
  // snow and broken shards.
  'ice-monolith': (b, s) => iceMonolith(b, s, scaleOf(s)),

  // A smoking altar: a stepped pyramid of basalt with lava glowing in its cracks, horns or spikes at the
  // corners, a brazier of fire on top; obsidian spikes round it.
  'smoking-altar': (b, s) => smokingAltar(b, s, scaleOf(s)),
};
