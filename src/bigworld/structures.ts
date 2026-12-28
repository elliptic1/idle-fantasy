// Huge towns and castles (Todd, 2026-12-12: "I want huge castles. I want to see them on the horizon.
// I want them to get bigger and bigger as I approach them. And the towns too should be huge. I don't
// want it like Legend of Zelda where the town is the same size as the party and they touch it and go
// inside ... We have a huge globe with so much open space, so we don't need tiny icons").
//
// Every town, port, castle and castle ruin of the place catalog (places.ts) stands on the land as a
// real structure many tiles across: a ring of walls with towers and open gates, streets from the gates
// to a plaza (the place's own point, where the party walks in), and dozens of buildings; a castle is a
// curtain wall ~44 tiles across with great round towers, a gatehouse and a keep whose great tower
// rises ~30 tiles, four times the tallest trees.
//
// A structure is a pure function of (seed, place): its layout is laid out once on the face tile grid
// round the place's tile (local u along face i, v along face j, in tiles, origin at the place's tile
// centre) from the raw terrain, keeping off water, rock, steep ground and other places' spots. Its
// solids are stamped into the tiles (Tile.Wall, impassable), its streets become roads (bridges over a
// river), and trees are cleared inside and round the walls (gen.ts stampTile, stream.ts). The same
// layout is drawn by the near-field ray march (ground3d.ts, real 3D blocks), the far perspective pass
// (ground3d.ts farStruct, out to the horizon) and the World Map (map-structs.ts), so all three agree.
import { ihash, u01 } from './noise';
import { N, RADIUS, tileCenter, tileOf, type V3 } from './sphere';
import { BIOMES } from '../palettes';
import { buildLandmark, type LmKit } from './landmark3d';
import type { LandmarkSpec } from './landmarks';
import { townLayout } from './town3d';
import { castleAt, castleBegin, castleLayout, castleTierOf, castleTints, CASTLE_TIERS } from './castle3d';
import { FORGE_PARTS, forgeColours, forgeLayout } from './starforge3d';
import type { ForgeFrame } from './forge-ground';
import type { Vent } from './forge-fire';
import { STARFORGE_ID } from './forge-id';
export { CASTLE_TIER_AT, castleTierOf, CASTLE_TIERS } from './castle3d';

export type StructKind = 'town' | 'port' | 'castle' | 'ruins' | 'landmark' | 'forge';
export const STRUCT_KINDS: ReadonlySet<string> = new Set(['town', 'port', 'castle', 'ruins', 'landmark', 'forge']);
/** Does this place stand on the land as a structure? The kinds above, and the Starforge (a dungeon to all else: starforge3d.ts). */
export const hasStructure = (q: { id: string; kind: string }) => STRUCT_KINDS.has(q.kind) || q.id === STARFORGE_ID;

/** Element shapes. */
export const BOX = 0, CYL = 1;
/** Element tops. */
export const FLAT = 0, GABLE = 1, HIP = 2, PYRAMID = 3, CONE = 4, CRENEL = 5, WALLTOP = 6, DOME = 7, RUIN = 8, SPIKES = 9;
/** A cone cut off at a third of its width (a round element only): a volcano. */
export const TRUNC = 10;
/** Wall face patterns. */
export const W_STONE = 0, W_HOUSE = 1, W_WOOD = 2, W_LIGHT = 3;
/**
 * Landmark materials (Todd 2026-12-20: every landmark 3D and unique): bark, leaves, crystal or ice,
 * rough rock, dressed stone (no arrow slits), dressed stone with glowing runes, a glowing body (fire,
 * an orb), still water, basalt with glowing lava cracks, a great door (dwarven gate).
 */
export const W_BARK = 4, W_LEAF = 5, W_CRYSTAL = 6, W_ROCK = 7, W_ASHLAR = 8, W_GLYPH = 9, W_GLOW = 10, W_WATER = 11, W_BASALT = 12, W_GATE = 13;
/** Sea landmarks (sea3d.ts): ship's planking, coral, and smooth stuff (bone, bronze, hide, canvas). */
export const W_PLANK = 14, W_CORAL = 15, W_SMOOTH = 16;
/** Towns (town3d.ts): striped cloth (side 2: a banner with its device), a church or clock tower (side 2: a clock), a street lamp. */
export const W_CANVAS = 17, W_CHAPEL = 18, W_LAMP = 19;
/** Castles (castle3d.ts castleAt): curtain walls and towers, keeps and halls with great windows, and joinery (portcullis, banners, hoardings). */
export const W_CURTAIN = 20, W_KEEP = 21, W_CRAFT = 22;
/** Land landmarks (landmark-parts-a.ts): stone carved with rows of standing figures; side 2: a string of coloured cloths. */
export const W_CARVED = 23;
/** Stone carved in relief: rows of figures between borders (landmark-parts-b.ts plinths, friezes, steles). */
export const W_RELIEF = 24;
/** Natural formations (formations.ts): layered crag with a turf or snow top (its roof colour), falling water, glacier ice. */
export const W_CRAG = 25, W_FALL = 26, W_ICE = 27;
/** The Starforge (starforge3d.ts): lava pouring down, and a volcano's slope with lava running down it. */
export const W_LAVAFALL = 28, W_VOLCANO = 29;
/** The view's clock (seconds), set by the renderer each frame: falling water moves. */
export const structClock = { t: 0 };

/** One solid of a structure: a box (any orientation) or an upright cylinder, with a roof. */
export interface Elem {
  shape: number;
  /** Centre (local tiles). */
  cx: number; cy: number;
  /** Box: unit axis of its length (local), half length along it and half width across it. */
  ax: number; ay: number; hl: number; hw: number;
  /** Cylinder radius. */
  r: number;
  /** Ground altitude (tiles, as the chart's alt / 4) it stands on: the lowest under its footprint. */
  base: number;
  /** Wall height and roof rise (true tiles). */
  h: number; rh: number;
  roof: number;
  /** Wall and roof colours (indices into the structure's colour table), face pattern. */
  wall: number; roofc: number; pat: number;
  /** Box with a door on its +b (1) or -b (-1) side, 0 none; WALLTOP: the outer side (+1 / -1). */
  side: number;
  /** Bounding radius round the centre. */
  bound: number;
  /** Seed for small per-element variation. */
  hs: number;
  /**
   * Height (true tiles above base) of its underside: 0 stands on the ground; above 0 it hangs over open
   * ground (an arch's span, a tree's crown, a shrine roof on its pillars), drawn over what is below it
   * and walked under (never stamped solid).
   */
  z0: number;
  /** Walked on or under, never stamped solid (steps, a platform, a pool, a lifted part). */
  open: boolean;
  /** The element it is built on or hangs from (castles): it comes down with it. */
  on?: Elem;
  /** A castle's keep: never taken down to open up a pocket while anything else can be. */
  vital?: boolean;
}

export interface Gate { u: number; v: number; dx: number; dy: number }

export interface Structure {
  id: string; kind: StructKind; tier: string; name: string;
  face: number; i: number; j: number; p: V3;
  /** Ground altitude (tiles) at the place's tile. */
  alt0: number;
  /** Biome palette (colours). */
  pal: number;
  /** Radius of the walls (tiles) and the half size of the raster (cells either side of the centre). */
  R: number; ext: number;
  elems: Elem[];
  /** Per raster cell (S x S, S = 2 ext + 1), the elements that may cover it (CSR: start offsets, list). */
  start: Int32Array; list: Int32Array;
  /** Per raster cell: CODE_* (what the stamp does to the tile there). */
  code: Uint8Array;
  gates: Gate[];
  /** Tallest top above alt0 (true tiles) and the colour table (r, g, b per entry). */
  top: number;
  rgb: Float32Array;
  ruined: boolean;
  /** Castles: growth tier (0 early, 1 mid, 2 late: CASTLE_TIERS), curtain rings, and the style of the outside. */
  castleTier?: number; rings?: number; style?: string;
  /** Has elements hanging over open ground (z0 > 0): the renderers draw a stack per point. */
  lifted: boolean;
  /** Moss over its stone (0..1, landmarks). */
  moss: number;
  /** The Starforge's works: the middle of the whole, from this part's own (tiles). Far off they grow about it together. */
  hub?: { u: number; v: number };
  /** Where it smokes and burns (forge-fire.ts). */
  vents?: Vent[];
}

/** Raster codes: nothing, a solid (impassable), a street (road / bridge), clear ground (no trees). */
export const CODE_NONE = 0, CODE_SOLID = 1, CODE_STREET = 2, CODE_YARD = 3;

/** Wall radius per kind / tier (tiles): a hamlet is ~36 tiles across, a town ~52, a city ~68, a castle ~50 to 68. */
export const STRUCT_R: Record<string, number> = { hamlet: 18, town: 26, city: 34, castle: 34, ruins: 21, landmark: 8 };   // castle: the grandest tier (CASTLE_TIERS)
/** The largest raster half size: anything farther than this from a place's tile is never stamped. */
export const MAX_EXT = 41;

/** Raw terrain hooks (gen.ts): the tile and altitude before any structure is stamped. */
export interface RawTerrain {
  tile(face: number, i: number, j: number): number;
  alt(face: number, i: number, j: number): number;
  walkable(t: number): boolean;
  /** The river tile (a street across it becomes a bridge). */
  river?: number;
  /** Spots that must stay open (other places, camps, springs, lairs) near p. */
  keep(p: V3, tiles: number): V3[];
  /** The camps and springs within `tiles` of p: a landmark is built smaller rather than stand on one. */
  spots?(p: V3, tiles: number): V3[];
  /** Where a new game starts (the home town is laid out clear of it, the walls well off). */
  spawn?: V3;
  palette(p: V3): number;
  /** Where the Starforge stands and faces (gen.ts forgeFrame). */
  forge?(): ForgeFrame | null;
  /** A castle's region level (hero level scale) and style (castle-gen.ts castleStyle): its tier and look. */
  castle?(q: StructPlace): { level: number; style: string };
  /**
   * Ground a landmark leaves alone (another place's streets and walls, a lava pool's rim): nothing of it
   * is stamped there and its outlying pieces keep off it.
   */
  taken?(face: number, i: number, j: number): boolean;
}

export interface StructPlace {
  id: string; kind: string; tier?: string; name: string; p: V3; n?: number; region?: number;
  /** A landmark's look (landmarks.ts): what its 3D layout is built from (landmark3d.ts). */
  look?: LandmarkSpec;
}

export const rnd = (h: number, k: number) => u01(ihash(h, k, 0x5717));

// ---- colours ------------------------------------------------------------------------------------
/** Colour slots of a structure's table. */
export const C_STONE = 0, C_STONE_TOP = 1, C_PLASTER = 2, C_PLASTER2 = 3, C_PLASTER3 = 4, C_TIMBER = 5,
  C_ROOF = 6, C_ROOF2 = 7, C_ROOF3 = 8, C_TOWER_ROOF = 9, C_WOOD = 10, C_GLASS = 11, C_DOOR = 12, C_LIGHT = 13, C_BANNER = 14, C_SLIT = 15;
/** Landmark slots: leaves, bark, crystal (or ice), glow, rock, gold, water, a statue's figure, snow. */
export const C_LEAF = 16, C_BARK = 17, C_CRYSTAL = 18, C_GLOW = 19, C_ROCK = 20, C_GOLD = 21, C_WATER = 22, C_FIG = 23, C_SNOW = 24, C_MOSS = 25;
/** Town slots: two cloth colours besides the red (awnings, banners) and hay. */
export const C_CLOTH = 26, C_CLOTH2 = 27, C_HAY = 28;
/** Castles: iron, the second colour of its arms, its style's trim (glazed tile, gold leaf, frost). */
export const C_IRON = 29, C_ARMS = 30, C_TRIM = 31;
/** Dyed cloth, painted caps and roofs of a land landmark (landmark-parts-a.ts). */
export const C_DYED = 32;
/** A second colour by archetype: what is frozen in the ice, an altar's smoke, a boat's paint (landmarkColours). */
export const C_DEEP = 33;
/** A wizard's tower: its light and its roof. */
export const C_ARCANE = 34, C_ARCROOF = 35;
export const SLOTS = 36;
type RGB = [number, number, number];
/** Per biome palette (palettes.ts order): stone, plaster, roofs and tower roofs. */
const LOOK: { stone: RGB; plaster: RGB; roofs: RGB[]; tower: RGB }[] = [
  /* Sunpetal Downs */ { stone: [176, 168, 156], plaster: [236, 224, 196], roofs: [[184, 76, 58], [156, 92, 60], [92, 104, 150]], tower: [70, 92, 156] },
  /* Briarwood */      { stone: [148, 150, 132], plaster: [222, 210, 176], roofs: [[150, 112, 62], [96, 120, 72], [134, 70, 52]], tower: [62, 104, 78] },
  /* Amber Dunes */    { stone: [214, 184, 136], plaster: [240, 226, 196], roofs: [[222, 206, 168], [196, 120, 70], [72, 120, 176]], tower: [80, 140, 186] },
  /* Moonfen */        { stone: [140, 142, 136], plaster: [210, 204, 180], roofs: [[132, 112, 72], [96, 96, 82], [120, 80, 64]], tower: [82, 96, 110] },
  /* Rimecrest */      { stone: [156, 164, 178], plaster: [232, 230, 222], roofs: [[72, 84, 108], [104, 70, 64], [60, 66, 80]], tower: [58, 74, 120] },
  /* Ember Ruins */    { stone: [106, 96, 100], plaster: [176, 158, 146], roofs: [[96, 52, 48], [70, 62, 66], [138, 72, 46]], tower: [120, 40, 36] },
  /* Glasscoral */     { stone: [222, 216, 202], plaster: [246, 242, 232], roofs: [[64, 112, 170], [206, 112, 74], [72, 150, 160]], tower: [60, 110, 176] },
  /* Skyspire */       { stone: [182, 170, 148], plaster: [230, 216, 188], roofs: [[168, 92, 56], [140, 128, 96], [96, 112, 140]], tower: [128, 60, 50] },
  /* Starfall */       { stone: [150, 140, 160], plaster: [220, 212, 226], roofs: [[96, 80, 140], [70, 94, 140], [140, 90, 120]], tower: [110, 80, 170] },
  /* Veilward */       { stone: [132, 138, 150], plaster: [206, 210, 214], roofs: [[70, 90, 110], [100, 84, 120], [60, 104, 96]], tower: [90, 70, 130] },
];
/**
 * Castle outsides (Todd 2026-12-20, IDLE-45): per style the stone and tower-roof colours, whether the towers are
 * domed, and how slim and how high their roofs run. Stone and 'stone' style take the biome palette's own colours.
 */
export const STYLE_LOOK: Record<string, { stone?: RGB; tower?: RGB; dome?: boolean; slim: number; spire: number }> = {
  stone: { slim: 1, spire: 1 },
  sand: { stone: [214, 184, 136], tower: [70, 142, 178], dome: true, slim: 1.05, spire: 0.8 },
  ice: { stone: [186, 204, 224], tower: [112, 164, 222], slim: 0.95, spire: 1.25 },
  elven: { stone: [226, 222, 198], tower: [68, 152, 96], slim: 0.8, spire: 1.5 },
  dark: { stone: [88, 80, 96], tower: [112, 40, 74], slim: 1, spire: 1.2 },
  sea: { stone: [232, 230, 220], tower: [52, 118, 186], dome: true, slim: 1, spire: 0.8 },
};
const DARK_STONE: RGB = [22, 20, 28];
const mix = (a: RGB, b: RGB, k: number): RGB => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
/** Banner cloth, one per place (the last castles fly dark red). */
const BANNERS: RGB[] = [[196, 44, 52], [44, 84, 176], [36, 128, 84], [120, 56, 160], [214, 132, 36], [28, 140, 150]];
const ARCANE: RGB[] = [[158, 116, 255], [96, 224, 255], [128, 255, 176]];
function colourTable(pal: number, ruined: boolean, ctier = 0, style = '', h = 0): Float32Array {
  const L0 = LOOK[pal] ?? LOOK[0], t = new Float32Array(SLOTS * 3);
  // A castle takes its style's stone and roofs; the later tiers darken them (the dark style a step sooner), the last to near black.
  const sl = STYLE_LOOK[style];
  const night = ctier >= 2 ? 0.8 : ctier === 1 && style === 'dark' ? 0.5 : 0;
  const L = !sl ? L0 : {
    ...L0, stone: mix(sl.stone ?? L0.stone, DARK_STONE, night), tower: mix(sl.tower ?? L0.tower, DARK_STONE, night * 0.55),
    roofs: night ? L0.roofs.map(r => mix(r, DARK_STONE, night * 0.7)) : L0.roofs,
  };
  const set = (k: number, c: number[]) => { t[k * 3] = c[0]; t[k * 3 + 1] = c[1]; t[k * 3 + 2] = c[2]; };
  const moss = (c: RGB): RGB => ruined ? [c[0] * 0.78 + 16, c[1] * 0.8 + 22, c[2] * 0.74 + 8] : c;
  set(C_STONE, moss(L.stone));
  set(C_STONE_TOP, moss([L.stone[0] * 1.08, L.stone[1] * 1.08, L.stone[2] * 1.06]));
  set(C_PLASTER, L.plaster);
  set(C_PLASTER2, [L.plaster[0] * 0.94 + 10, L.plaster[1] * 0.9, L.plaster[2] * 0.82]);
  set(C_PLASTER3, [L.plaster[0] * 0.92, L.plaster[1] * 0.93, L.plaster[2] * 0.96]);
  set(C_TIMBER, [92, 62, 42]);
  set(C_ROOF, L.roofs[0]); set(C_ROOF2, L.roofs[1]); set(C_ROOF3, L.roofs[2]);
  set(C_TOWER_ROOF, L.tower);
  set(C_WOOD, [128, 92, 58]);
  set(C_GLASS, [58, 70, 96]);
  set(C_DOOR, [90, 58, 36]);
  set(C_LIGHT, [236, 232, 222]);
  set(C_BANNER, ctier >= 2 ? [150, 24, 40] : BANNERS[(h >>> 5) % BANNERS.length]);
  const arc = ARCANE[(h >>> 9) % ARCANE.length];
  set(C_ARCANE, arc); set(C_ARCROOF, [arc[0] * 0.42 + 10, arc[1] * 0.3 + 8, arc[2] * 0.5 + 24]);
  set(C_MOSS, [84, 118, 60]); set(C_ROCK, [78, 74, 82]);
  set(C_SLIT, ctier >= 2 ? [232, 56, 36] : [30, 26, 36]);   // the last castles' windows are lit red
  // Towns: trees and gardens, fountains, bronze and gold, lamps, cloth, hay.
  set(C_LEAF, [82, 134, 62]); set(C_BARK, [104, 76, 52]); set(C_GLOW, [255, 208, 112]); set(C_GOLD, [218, 180, 74]); set(C_WATER, [86, 158, 204]);
  set(C_FIG, [104, 150, 128]); set(C_CRYSTAL, [128, 206, 232]); set(C_CLOTH, [228, 172, 58]); set(C_CLOTH2, [54, 132, 116]); set(C_HAY, [218, 184, 92]);
  return t;
}

// ---- element geometry -----------------------------------------------------------------------------
/** Ripple of a wall top's merlons along `a` (0 or 1). */
const merlon = (a: number, w = 1.1) => { const x = a / w - Math.floor(a / w); return x < 0.56 ? 1 : 0; };

/**
 * Height (true tiles above e.base) of element e at local point (u, v), or -1 outside it. Sets
 * topPart: 0 the wall's own top (walkway, flat roof, merlon), 1 roof, and topSide (light side, -1..1).
 */
export const hit = { part: 0, nx: 0, ny: 0, slope: 0 };
export function elemTop(e: Elem, u: number, v: number): number {
  const du = u - e.cx, dv = v - e.cy;
  if (e.shape === CYL) {
    const r2 = du * du + dv * dv;
    if (r2 > e.r * e.r) return -1;
    const rr = Math.sqrt(r2), q = rr / e.r;
    hit.nx = rr > 1e-6 ? du / rr : 0; hit.ny = rr > 1e-6 ? dv / rr : 0;
    switch (e.roof) {
      case TRUNC: hit.part = q < 0.34 ? 0 : 1; hit.slope = q; return e.h + e.rh * Math.min(1, (1 - q) / 0.66);
      case CONE: hit.part = 1; hit.slope = q; return e.h + e.rh * (1 - q);
      case DOME: hit.part = 1; hit.slope = q; return e.h + e.rh * Math.sqrt(Math.max(0, 1 - q * q));
      case CRENEL: hit.part = 0; return e.h + (rr > e.r - 0.55 && merlon(Math.atan2(dv, du) * e.r + 40) ? 0.85 : 0);
      case RUIN: hit.part = 0; return e.h * (0.72 + 0.28 * ruinNoise(e, Math.atan2(dv, du) * e.r, 0));
      default: hit.part = 0; return e.h;
    }
  }
  const a = du * e.ax + dv * e.ay, b = -du * e.ay + dv * e.ax;
  const aa = a < 0 ? -a : a, bb = b < 0 ? -b : b;
  if (aa > e.hl || bb > e.hw) return -1;
  switch (e.roof) {
    case GABLE: {
      hit.part = 1; hit.slope = bb / e.hw;
      const s = b >= 0 ? 1 : -1; hit.nx = -e.ay * s; hit.ny = e.ax * s;
      return e.h + e.rh * (1 - bb / e.hw);
    }
    case HIP: {
      const kb = 1 - bb / e.hw, ka = (e.hl - aa) / e.hw;
      hit.part = 1;
      if (kb <= ka) { const s = b >= 0 ? 1 : -1; hit.nx = -e.ay * s; hit.ny = e.ax * s; hit.slope = 1 - kb; return e.h + e.rh * kb; }
      const s = a >= 0 ? 1 : -1; hit.nx = e.ax * s; hit.ny = e.ay * s; hit.slope = 1 - Math.max(0, ka); return e.h + e.rh * Math.max(0, ka);
    }
    case PYRAMID: {
      const ka = aa / e.hl, kb = bb / e.hw;
      hit.part = 1;
      if (ka > kb) { const s = a >= 0 ? 1 : -1; hit.nx = e.ax * s; hit.ny = e.ay * s; hit.slope = ka; return e.h + e.rh * (1 - ka); }
      const s = b >= 0 ? 1 : -1; hit.nx = -e.ay * s; hit.ny = e.ax * s; hit.slope = kb; return e.h + e.rh * (1 - kb);
    }
    case CRENEL: hit.part = 0; return e.h + ((e.hl - aa < 0.55 || e.hw - bb < 0.55) && merlon((e.hl - aa < 0.55 ? b : a) + 40) ? 0.85 : 0);
    case WALLTOP: hit.part = 0; return e.h + (b * e.side > e.hw - 0.6 && merlon(a + 40) ? 0.8 : 0);
    case SPIKES: hit.part = 0; { const x = (a + 40) / 0.5 - Math.floor((a + 40) / 0.5); return e.h + 0.55 * (1 - Math.abs(x - 0.5) * 2); }
    case RUIN: hit.part = 0; return e.h * (0.55 + 0.45 * ruinNoise(e, a, b));
    default: hit.part = 0; return e.h;
  }
}
/** Broken wall tops of a ruin: a jagged, world-anchored profile (0..1). */
function ruinNoise(e: Elem, a: number, b: number) {
  const k = Math.floor((a + 40) * 0.9), f = (a + 40) * 0.9 - k;
  const h0 = u01(ihash(e.hs, k, 7)), h1 = u01(ihash(e.hs, k + 1, 7));
  return Math.max(0, Math.min(1, h0 + (h1 - h0) * f + (b > 0 ? 0.05 : 0)));
}

/** The highest e can reach (merlons and stakes included), on structTop's absolute scale. */
const maxTop = (e: Elem) => e.base * 0.42 + e.h + Math.max(e.rh, 0.85);
/** Highest element at local point (u, v) of structure s: its index (or -1); the height is in topH (absolute: base + top, true tiles above base). */
export const topOut = { e: -1, h: 0, abs: 0 };
/**
 * `cap`: only what lies below this absolute height (the underside of a lifted element above,
 * as liftAbs gives it: the next layer down). `solid`: leave out lifted elements (the coarse march, which
 * only stands structures in the way; the hi-res layer draws what hangs over open ground).
 */
export function structTop(s: Structure, u: number, v: number, cap = Infinity, solid = false): number {
  const ext = s.ext, x = Math.round(u) + ext, y = Math.round(v) + ext, S = 2 * ext + 1;
  topOut.e = -1;
  if (x < 0 || y < 0 || x >= S || y >= S) return -1;
  const c = y * S + x, a = s.start[c], b = s.start[c + 1];
  if (a === b) return -1;
  let best = -1, bestAbs = -1e9, part = 0, nx = 0, ny = 0, slope = 0;
  for (let k = a; k < b; k++) {
    const e = s.elems[s.list[k]];
    // Tallest first (layout): nothing from here on can reach above what is found.
    if (maxTop(e) < bestAbs) break;
    if (solid && e.z0 > 0) continue;
    if (e.base * 0.42 + e.z0 >= cap) continue;
    let t = elemTop(e, u, v);
    if (t < 0) continue;
    // Elements stand at their own ground levels: compare absolute tops (terrain altitude is drawn at vz,
    // heights are true; a fixed 0.42 keeps the order the renderer draws).
    let abs = e.base * 0.42 + t;
    // Reaching up into what hangs above it (a post under its roof): seen up to there.
    if (abs > cap) { abs = cap; t = cap - e.base * 0.42; }
    if (abs > bestAbs || (abs === bestAbs && s.list[k] < best)) { bestAbs = abs; best = s.list[k]; topOut.h = t; part = hit.part; nx = hit.nx; ny = hit.ny; slope = hit.slope; }
  }
  if (best < 0) return -1;
  hit.part = part; hit.nx = nx; hit.ny = ny; hit.slope = slope;
  topOut.e = best; topOut.abs = bestAbs;
  return best;
}
/** The underside of element e as structTop's `cap` (the next layer down lies below it). */
export const liftAbs = (e: Elem) => e.base * 0.42 + e.z0;

/**
 * Where a line (o + t d, local tiles) enters element e: t, the face normal (nx, ny), the face
 * coordinate along it and the face's half extent; false when it misses. For a box the slab entry; for a
 * cylinder the near root. Results in ray.
 */
export const ray = { t: 0, nx: 0, ny: 0, fu: 0, fh: 0, peak: NaN };
export function enterElem(e: Elem, ox: number, oy: number, dx: number, dy: number): boolean {
  const px = ox - e.cx, py = oy - e.cy;
  ray.peak = NaN;
  if (e.shape === CYL) {
    const A = dx * dx + dy * dy, B = px * dx + py * dy, C = px * px + py * py - e.r * e.r;
    const disc = B * B - A * C;
    if (disc < 0) return false;
    const sq = Math.sqrt(disc), t0 = (-B - sq) / A, t1 = (-B + sq) / A;
    if (t1 < 0) return false;
    ray.t = t0;
    const hx = px + dx * t0, hy = py + dy * t0;
    ray.nx = hx / e.r; ray.ny = hy / e.r;
    ray.fu = Math.atan2(hy, hx) * e.r; ray.fh = e.r * Math.PI;
    if (e.roof === CONE || e.roof === DOME) ray.peak = -B / A;
    return true;
  }
  const oa = px * e.ax + py * e.ay, ob = -px * e.ay + py * e.ax;
  const da = dx * e.ax + dy * e.ay, db = -dx * e.ay + dy * e.ax;
  let tin = -Infinity, tout = Infinity, face = 0;
  if (Math.abs(da) < 1e-9) { if (oa < -e.hl || oa > e.hl) return false; }
  else {
    let t0 = (-e.hl - oa) / da, t1 = (e.hl - oa) / da;
    if (t0 > t1) { const q = t0; t0 = t1; t1 = q; }
    if (t0 > tin) { tin = t0; face = 0; }
    if (t1 < tout) tout = t1;
  }
  if (Math.abs(db) < 1e-9) { if (ob < -e.hw || ob > e.hw) return false; }
  else {
    let t0 = (-e.hw - ob) / db, t1 = (e.hw - ob) / db;
    if (t0 > t1) { const q = t0; t0 = t1; t1 = q; }
    if (t0 > tin) { tin = t0; face = 1; }
    if (t1 < tout) tout = t1;
  }
  if (tin > tout || tout < 0) return false;
  ray.t = tin;
  if (face === 0) {
    const s = da > 0 ? -1 : 1;
    ray.nx = e.ax * s; ray.ny = e.ay * s; ray.fu = (ob + db * tin) * s; ray.fh = e.hw;
  } else {
    const s = db > 0 ? -1 : 1;
    ray.nx = -e.ay * s; ray.ny = e.ax * s; ray.fu = (oa + da * tin) * -s; ray.fh = e.hl;
  }
  // The ridge (gable, hip) or apex (pyramid) inside the box: a sample there draws the roof's top.
  if (e.roof === GABLE || e.roof === HIP) { if (Math.abs(db) > 1e-9) { const tr = -ob / db; if (tr > tin && tr < tout) ray.peak = tr; } }
  else if (e.roof === PYRAMID) { const A = dx * dx + dy * dy, tr = -(px * dx + py * dy) / A; if (tr > tin && tr < tout) ray.peak = tr; }
  return true;
}

// ---- shading (shared by the ray march and the impostors) -------------------------------------------
/** Sun direction in local / chart axes (from the upper left, as the hill shade). */
const SUNX = -0.6, SUNY = -0.8;
export const rgbOut = [0, 0, 0];
/** Pseudo-random 0..1 per integer cell. */
const cellRnd = (h: number, a: number, b: number) => (ihash(h, a, b) & 1023) / 1023;
/** cellRnd with a one-entry memo per call site (the hi-res layer asks for the same block row after row). */
const memo = new Float64Array(12);
const cellMemo = (slot: number, h: number, a: number, b: number) => {
  const m = slot * 4;
  if (memo[m] !== h || memo[m + 1] !== a || memo[m + 2] !== b) { memo[m] = h; memo[m + 1] = a; memo[m + 2] = b; memo[m + 3] = (ihash(h, a, b) & 1023) / 1023; }
  return memo[m + 3];
};

/**
 * How much of the close-up detail shows at `ppx` screen pixels per tile (the hi-res layer passes its
 * own scale; 0 = none): mortar a pixel wide, bevelled blocks, grain, window frames, timber braces,
 * staggered roof tiles. Far off (a few pixels per tile) none of it, so nothing shimmers.
 */
const fineOf = (ppx: number) => ppx <= 8 ? 0 : ppx >= 18 ? 1 : (ppx - 8) / 10;

/**
 * Colour of a wall face of e (into rgbOut): normal (nx, ny), face coordinate fu (half extent fh),
 * height hT (true tiles above e.base). `detail` 0..1: windows, joints and courses fade out far away;
 * `ppx` the screen pixels per tile there (the close-up detail, fineOf). Returns 1 for a window pane
 * (lit at night).
 */
export function faceRGB(s: Structure, e: Elem, nx: number, ny: number, fu: number, fh: number, hT: number, detail: number, ppx = 0): number {
  faceBegin(s, e, nx, ny, fu, fh, detail, ppx);
  return faceAt(hT);
}

// One column of a face (faceBegin), then each of its rows (faceAt): what stays the same down the
// column is worked out once (the hi-res layer shades every pixel row of every wall).
let fT: Structure["rgb"] = null as never, fE: Elem = null as never, fT2: Structure = null as never;
let fFine = 0, fPx1 = 0, fDet = 0, fK0 = 1, fFu = 0, fH = 0, fHs = 0;
// Stone: the block column in even and odd courses, mortar sizes, shading factors, the grain column, the slit column.
let fBx0 = 0, fFx0 = 0, fBx1 = 0, fFx1 = 0, fMh = 0.16, fMw = 0.09, fVar = 0, fMortH = 1, fMortW = 1, fGx = 0, fSlit = 0;
// House: where the column falls on the face (corner post, window, door, studs and braces).
let fEdge = 0, fCx = 0, fAfu = 0, fDoorCol = false, fWinCol = false, fInnerX = false, fTw = 0, fStud = false, fBl = -1, fPlinthJ = false, fPlank = false, fHandle = false;
// Logs.
let fLogK = 1;
// Landmarks: moss over stone, the face's half extent, a gate's front face.
let fMoss = 0, fFh = 1, fFront = false;
// Stone of a town or castle: a hanging banner (-1..1 across it, NaN none; its top and length), corbels under
// the battlements, tall arched windows (-1..1 across one, NaN none; the row's foot, height and period), a band of runes.
let fBan = NaN, fBanTop = 0, fBanLen = 0, fMach = 0, fLan = NaN, fLanI = 0, fLan0 = 0, fLanH = 0, fLanP = 0, fRune = 0, fRuneX = 0, fSlitX = 0;

/** Start one column of e's face (normal nx, ny; face coordinate fu of half extent fh), for faceAt. */
export function faceBegin(s: Structure, e: Elem, nx: number, ny: number, fu: number, fh: number, detail: number, ppx = 0) {
  fT = s.rgb; fT2 = s; fE = e; fDet = detail; fFu = fu; fH = e.h; fHs = e.hs; fMoss = s.moss; fFh = fh;
  fFront = e.side !== 0 && sideIs(e, nx, ny);
  fFine = fineOf(ppx) * detail; fPx1 = ppx > 0 ? 1 / ppx : 0;
  const lit = nx * SUNX + ny * SUNY, fine = fFine, px1 = fPx1;
  fK0 = 0.7 + 0.36 * (lit > 0 ? lit : lit * 0.4);
  if (e.pat === W_STONE) {
    const x0 = (fu + 80) / 1.1, x1 = (fu + 80 + 0.55) / 1.1;
    fBx0 = Math.floor(x0); fFx0 = x0 - fBx0; fBx1 = Math.floor(x1); fFx1 = x1 - fBx1;
    fMh = fine > 0 ? Math.min(0.16, Math.max(0.05, 2.2 * px1)) : 0.16;
    fMw = fine > 0 ? Math.min(0.09, Math.max(0.03, px1)) : 0.09;
    fVar = (0.1 + 0.08 * fine) * detail;
    fMortH = 1 - (0.16 + 0.08 * fine) * detail; fMortW = 1 - (0.12 + 0.08 * fine) * detail;
    fGx = Math.floor((fu + 80) * 12);
    fSlit = 0; fBan = NaN; fLan = NaN; fMach = 0; fRune = 0;
    const built = s.kind !== 'landmark', whole = built && !s.ruined && e.roof !== RUIN, isCyl = e.shape === CYL, thin = Math.min(e.hl, e.hw);
    // Tall arched windows along a hall, a church or a keep (lit at night); arrow slits on towers.
    if (whole && !isCyl && thin >= 1.5 && e.h >= 4 && detail > 0.25 && (e.roof === CRENEL || e.roof === GABLE || e.roof === HIP)) {
      const n = Math.max(1, Math.floor(2 * fh / 2.3)), P = 2 * fh / n, q = (fu + fh) / P, i = Math.floor(q), x = (q - i - 0.5) * P;
      if (x > -0.4 && x < 0.4) { fLan = x / 0.4; fLanI = i; }
      if (e.h <= 8) { fLan0 = e.h * 0.36; fLanH = Math.min(2.8, e.h * 0.44); fLanP = 0; } else { fLanP = 5.6; fLan0 = 1.9; fLanH = 2.9; }
    } else if (e.roof !== WALLTOP && detail > 0.3 && e.h > 5 && thin >= 0.6) {
      const sx = (fu + 80) / 3.1 - Math.floor((fu + 80) / 3.1);
      fSlit = sx > 0.44 && sx < 0.56 ? 1 : fine > 0 && sx > 0.405 && sx < 0.595 ? 2 : 0;
      fSlitX = Math.floor((fu + 80) / 3.1);
    }
    // A banner down each great tower (two or three round it) and down the middle of a keep's face.
    if (whole && detail > 0.1 && e.roof !== WALLTOP) {
      if (isCyl && e.r >= 1.5 && e.h >= 6.5) {
        const n = e.r >= 2.4 ? 3 : 2, P = 2 * Math.PI * e.r / n, q = (fu + 80 + (e.hs & 7) * 0.4) / P, x = (q - Math.floor(q) - 0.5) * P, bw = Math.min(0.5, e.r * 0.22);
        if (x > -bw && x < bw) { fBan = x / bw; fBanTop = e.h - 1.5; fBanLen = Math.max(2.2, Math.min(6, e.h * 0.32)); }
      } else if (!isCyl && thin >= 3 && e.h >= 9 && e.roof === CRENEL) {
        const bw = Math.min(0.85, fh * 0.2);
        if (fu > -bw && fu < bw) { fBan = fu / bw; fBanTop = e.h - 1.6; fBanLen = Math.max(3, Math.min(7.5, e.h * 0.3)); }
      }
    }
    // Corbels under a battlement: a string course and a row of dark arches between the brackets.
    if (whole && detail > 0.3 && e.h >= 5 && (e.roof === CRENEL || e.roof === WALLTOP)) { const q = (fu + 80) / 0.62; fMach = q - Math.floor(q) < 0.5 ? 1 : 2; }
    // Runes that glow: a band round the towers of the last castles, a few low on a ruin's walls.
    if (built && detail > 0.25 && (s.castleTier === 2 ? e.h >= 9 && e.roof !== WALLTOP : s.ruined)) {
      const q = (fu + 80) / 0.55, gx = Math.floor(q), fx = q - gx;
      if (fx > 0.22 && fx < 0.78) { fRune = 1; fRuneX = gx; }
    }
  } else if (e.pat === W_HOUSE) {
    fAfu = fu < 0 ? -fu : fu; fEdge = fh - fAfu;
    const wx = (fu + fh) / 1.15;
    fCx = wx - Math.floor(wx);
    fDoorCol = e.side !== 0 && detail > 0.2 && fAfu < 0.38 && sideIs(e, nx, ny);
    fWinCol = detail > 0.25 && fEdge > 0.45 && fCx > 0.3 && fCx < 0.7;
    fInnerX = fCx > 0.34 && fCx < 0.66 && (fine === 0 || Math.abs(fCx - 0.5) > 0.6 * px1 + 0.012);
    fTw = Math.max(0.045, 1.2 * px1);
    fStud = fCx < fTw / 1.15 || fCx > 1 - fTw / 1.15;
    fBl = fCx < 0.3 ? fCx / 0.3 : fCx > 0.7 ? (1 - fCx) / 0.3 : -1;
    if (fine > 0) {
      const q = (fu + 80) / 0.16;
      fPlank = q - Math.floor(q) < 1.2 * px1 / 0.16;
      fHandle = fu > 0.17 && fu < 0.17 + 2 * px1 + 0.02;
      fGx = Math.floor((fu + 80) * 10);
    }
    const q0 = (fu + 80) / 0.42, q1 = (fu + 80.2) / 0.42, jw = 1.4 * px1 / 0.42;
    fPlinthJ = q0 - Math.floor(q0) < jw; fBx0 = q1 - Math.floor(q1) < jw ? 1 : 0;
    fBx1 = Math.floor((fu + 80) * 3);
  } else if (e.pat === W_WOOD) {
    const x = (fu + 80) / 0.45, lx = x - Math.floor(x);
    fLogK = lx < 0.18 ? 0.78 : 1 + (cellRnd(e.hs, Math.floor(x), 3) - 0.5) * 0.12;
    if (fine > 0 && lx >= 0.18) fLogK *= 1 + (Math.sin((lx - 0.18) / 0.82 * Math.PI) - 0.6) * 0.18 * fine;
  } else if (e.pat >= W_CURTAIN && e.pat <= W_CRAFT) castleBegin(e, fu, fh, detail, fine, s.castleTier === 2);
}

/** The colour of the faceBegin column at height hT (true tiles above its base) into rgbOut; 1 for a window pane. */
export function faceAt(hT: number): number {
  const t = fT, e = fE, fine = fFine, px1 = fPx1, detail = fDet;
  if (e.pat >= W_CURTAIN && e.pat <= W_CRAFT) return castleAt(t, hT, fK0);
  let c = e.wall, k = fK0, win = 0;
  if (e.pat === W_STONE) {
    // Coursed stone: 0.5-tile courses, mortar lines, staggered joints, a lighter coping and a plinth.
    // Up close the mortar is about a pixel wide and each block is bevelled (lit top edge, shaded
    // foot and right side), with grain and the odd weathered block (more of them low down).
    const sb = hT * 2, band = Math.floor(sb), fr = sb - band, odd = band & 1;
    const bx = odd ? fBx1 : fBx0, fx = odd ? fFx1 : fFx0;
    const rv = cellMemo(0, fHs, band, bx);
    let m = 1 + (rv - 0.5) * fVar;
    if (fr < fMh) m *= fMortH;
    else if (fx < fMw) m *= fMortW;
    else if (fine > 0) {
      if (fr > 1 - 2.4 * px1) m *= 1 + 0.08 * fine;
      else if (fr < fMh + 2.2 * px1) m *= 1 - 0.07 * fine;
      else if (fx > 1 - 1.6 * px1) m *= 1 - 0.06 * fine;
      m *= 1 + (cellMemo(1, fHs ^ 0x9e37, fGx, Math.floor(hT * 12)) - 0.5) * 0.04 * fine;
      if (rv < (hT < 1.6 ? 0.16 : 0.06)) m *= 1 - 0.1 * fine;
    }
    if (hT > fH - 0.3 && hT <= fH + 0.05) m *= 1.08;
    if (hT < 0.6) m *= 0.9;
    k *= m;
    // Under a battlement: a string course, then brackets with dark arches between them.
    if (fMach && hT > fH - 1.15 && hT <= fH - 0.42) k *= hT < fH - 1 ? 1.1 : fMach === 1 ? 0.72 : hT > fH - 0.58 ? 0.86 : 1.05;
    // A banner: cloth in the place's colour with a gold border, a gold lozenge and a swallow tail.
    if (fBan === fBan && hT < fBanTop && hT > fBanTop - fBanLen) {
      const ax = fBan < 0 ? -fBan : fBan, y = hT - (fBanTop - fBanLen), mid = (fBanTop - hT) / fBanLen;
      if (y > 0.75 * (1 - ax)) {
        const gold = ax > 0.76 || fBanTop - hT < 0.22 || ax * 0.7 + Math.abs(mid - 0.4) * fBanLen * 0.55 < 0.5;
        const cb = (gold ? C_GOLD : C_BANNER) * 3, kb = fK0 * (0.94 + 0.1 * Math.cos(fBan * 4.2)) * (1 - 0.12 * mid);
        rgbOut[0] = t[cb] * kb; rgbOut[1] = t[cb + 1] * kb; rgbOut[2] = t[cb + 2] * kb;
        return 0;
      }
    }
    // A tall arched window: leaded glass (a coloured pane here and there in a church), a pale stone frame.
    if (fLan === fLan) {
      const base = fLanP ? Math.floor((hT - fLan0) / fLanP) * fLanP + fLan0 : fLan0, y = hT - base;
      if (y > 0 && y < fLanH && base >= fLan0 && (fLanP === 0 || base + fLanH < fH - 1.3)) {
        const ax = fLan < 0 ? -fLan : fLan, up = y - (fLanH - 0.42), arch = up > 0 ? Math.sqrt(Math.max(0, 1 - (up / 0.42) * (up / 0.42))) : 1;
        if (ax < arch) {
          if (ax > arch - 0.24 || y < 0.14) { c = C_STONE_TOP; k *= 1.1; }
          else if (fine > 0 && (ax < 0.07 || Math.abs(y / 0.62 - Math.round(y / 0.62)) < 0.05)) { c = C_SLIT; k = 0.9; if (t[C_SLIT * 3] > 120) k = 0.35; }
          else {
            const pv = cellMemo(1, fHs ^ 0x5a1, fLanI * 4 + (fLan > 0 ? 1 : 0) + Math.floor(base) * 64, Math.floor(y / 0.62));
            const cg = (t[C_SLIT * 3] > 120 ? C_SLIT : e.roof !== CRENEL && pv < 0.3 ? (pv < 0.12 ? C_BANNER : pv < 0.22 ? C_GOLD : C_ARCANE) : C_GLASS) * 3, kg = cg === C_GLASS * 3 ? 0.85 + 0.15 * k : 0.8;
            rgbOut[0] = t[cg] * kg; rgbOut[1] = t[cg + 1] * kg; rgbOut[2] = t[cg + 2] * kg + (cg === C_GLASS * 3 ? 8 : 0);
            return 1;
          }
        }
      }
    }
    // Arrow slits on towers (a dressed-stone frame round each up close), some with a light behind them at
    // night; a gate's dark arch is the street itself.
    if (fSlit && hT > 2 && hT < fH - 1) {
      const ry = hT / 4.2 - Math.floor(hT / 4.2);
      if (fSlit === 1 && ry > 0.45 && ry < 0.72) {
        rgbOut[0] = t[C_SLIT * 3]; rgbOut[1] = t[C_SLIT * 3 + 1]; rgbOut[2] = t[C_SLIT * 3 + 2];
        return t[C_SLIT * 3] > 120 || (!fT2.ruined && cellRnd(fHs ^ 0x71, fSlitX, Math.floor(hT / 4.2)) < (fT2.kind === 'landmark' ? 0.15 : 0.42)) ? 1 : 0;
      }
      if (fine > 0 && ry > 0.41 && ry < 0.76) k *= 1 + 0.12 * fine;
    }
    if (fRune) {
      const y0 = fT2.ruined ? 1.1 : Math.floor(fH * 0.58 / 0.55) * 0.55, q = (hT - y0) / 0.55, gy = Math.floor(q), fy = q - gy;
      if (gy >= 0 && gy < (fT2.ruined ? 3 : 1) && fy > 0.18 && fy < 0.82 && cellRnd(fHs ^ 0x2c, fRuneX, gy) < (fT2.ruined ? 0.1 : 0.6)) {
        rgbOut[0] = t[C_GLOW * 3]; rgbOut[1] = t[C_GLOW * 3 + 1]; rgbOut[2] = t[C_GLOW * 3 + 2];
        return 2;
      }
      if (!fT2.ruined && gy === 0) k *= 0.8;
    }
  } else if (e.pat === W_HOUSE) {
    // Plaster between timber: floor beams, corner posts, a stone plinth, windows each storey, a door.
    // Up close the frame is half-timbered (studs between the windows, a sill rail and braces under
    // it), windows have frames, mullions and a stone sill, the door planks and a frame.
    const floorH = 1.25, fl = Math.floor(hT / floorH), fy = hT - fl * floorH, cx = fCx;
    if (hT < 0.28) {
      c = C_STONE;
      if (fine > 0 && ((hT < 0.14 ? fBx0 : fPlinthJ) || Math.abs(hT - 0.14) < 0.6 * px1)) k *= 1 - 0.12 * fine;
    }
    else if (fEdge < 0.16 * (0.5 + detail * 0.5) || (fy < 0.1 && hT < fH) || (hT > fH - 0.14 && hT <= fH)) c = C_TIMBER;
    else if (fDoorCol && hT < 1.25) {
      if (fine > 0 && (fAfu > 0.32 || hT > 1.16)) c = C_TIMBER;
      else {
        c = C_DOOR;
        if (fine > 0) {
          if (fPlank) k *= 1 - 0.18 * fine;
          if (fHandle && hT > 0.52 && hT < 0.6) { c = C_LIGHT; k *= 0.75; }
        }
      }
    }
    else if (fWinCol && hT < fH - 0.2 && fy > 0.42 && fy < 1.0) {
      // A window: the pane (lit at night), with a frame, mullions and a sill up close.
      const inner = fInnerX && fy > 0.47 && fy < 0.96;
      if (inner && (fine === 0 || Math.abs(fy - 0.715) > 0.6 * px1 + 0.012)) {
        c = C_GLASS; win = 1; k = 0.85 + 0.15 * k;
        // A glint across the upper pane by day.
        if (fine > 0) { const gl = (cx - 0.34) * 1.6 + (0.96 - fy); if (gl > 0.16 && gl < 0.24) k *= 1 + 0.35 * fine; }
      } else if (fine > 0 && fy < 0.47) { c = C_STONE_TOP; k *= 1.05; }
      else if (fine > 0) c = C_WOOD;
      else if (fy > 0.45 && fy < 0.98 && cx > 0.32 && cx < 0.68) { c = C_GLASS; win = 1; k = 0.85 + 0.15 * k; }
    } else if (fine > 0.05 && detail > 0.25 && hT < fH - 0.14 && fEdge > 0.3) {
      // Half-timbering between the windows.
      const tw = fTw;
      const rail = fy > 0.34 && fy < 0.34 + tw;
      const brace = fBl >= 0 && fy < 0.34 && Math.abs(fBl - fy / 0.34) < tw / 0.3 * 0.8;
      if (fStud || rail || brace) c = C_TIMBER;
    }
    if (c === C_TIMBER && hT > fH) c = e.wall;
    if (fine > 0 && c === e.wall) {
      k *= 1 + (cellMemo(1, fHs ^ 0x2b1, fGx, Math.floor(hT * 10)) - 0.5) * 0.03 * fine;
      if (fy < 0.3 && fl === 0) k *= 1 - 0.05 * fine;
    }
    if (fine > 0 && c === C_TIMBER) k *= 1 + (cellMemo(2, fHs ^ 0x77, fBx1, Math.floor(hT * 14)) - 0.5) * 0.1 * fine;
  } else if (e.pat === W_WOOD) {
    // Upright logs, rounded up close.
    k *= fLogK;
  } else if (e.pat === W_LIGHT) {
    // A lighthouse: red and white bands, a lit lamp room on top.
    const band = Math.floor(hT / 1.6);
    if (hT > fH - 1.2) { c = C_GLASS; win = 1; k = 1.2; }
    else c = band & 1 ? C_BANNER : C_LIGHT;
  } else {
    const r = lmFace(hT);
    if (r >= 0) return r;
    c = lmC; k *= lmK; win = lmW;
  }
  // Moss gathers low on a landmark's old stone (patches, thicker toward the ground).
  if (fMoss > 0 && (c === C_STONE || c === C_FIG) && detail > 0.15) {
    const low = 1 - Math.min(1, hT / Math.max(2.2, fH * 0.55));
    if (cellMemo(2, fHs ^ 0x3a5, Math.floor((fFu + 80) * 2.6), Math.floor(hT * 2.6)) < fMoss * low * 0.85) c = C_MOSS;
  }
  if (c === C_GLASS && win) { rgbOut[0] = t[c * 3] * k; rgbOut[1] = t[c * 3 + 1] * k; rgbOut[2] = t[c * 3 + 2] * k + 8; return 1; }
  rgbOut[0] = t[c * 3] * k; rgbOut[1] = t[c * 3 + 1] * k; rgbOut[2] = t[c * 3 + 2] * k;
  return win;
}
const sideIs = (e: Elem, nx: number, ny: number) => (-nx * e.ay + ny * e.ax) * e.side > 0.7;

/** W_RELIEF: is (u, v) of a panel (0..1 each) on its raised figure? `kind` picks a sun, a beast or a man (with a spear). */
function relief(kind: number, u: number, v: number) {
  const d = u < 0.5 ? 0.5 - u : u - 0.5;
  if (kind > 0.85) return d * d + (v - 0.5) * (v - 0.5) < 0.09;
  if (kind > 0.6) return (v > 0.38 && v < 0.62 && d < 0.32) || (v > 0.12 && v <= 0.38 && d > 0.18 && d < 0.3) || (v > 0.5 && v < 0.82 && u > 0.7 && u < 0.9);
  return (v > 0.68 && v < 0.88 && d < 0.11) || (v > 0.1 && v <= 0.66 && d < 0.21 - 0.12 * Math.abs(v - 0.3)) || (kind < 0.35 && v < 0.92 && v > 0.1 && u > 0.8 && u < 0.88);
}

/** lmFace's colour slot, shade and window / glow flag (or it writes rgbOut itself and returns >= 0). */
let lmC = 0, lmK = 1, lmW = 0;
const frac = (x: number) => x - Math.floor(x);
/** The colours of a string of prayer flags. */
const FLAGS = [C_DYED, C_LIGHT, C_GOLD, C_ROOF, C_WATER];
/**
 * A landmark material at height hT of the faceBegin column: sets lmC / lmK / lmW and returns -1, or
 * writes rgbOut and returns the window flag. Glowing parts (runes, fire, crystal veins, lava cracks,
 * fruit) return 2: lit by their own light at night, never the warm window tint.
 */
function lmFace(hT: number): number {
  const e = fE, fine = fFine, detail = fDet, fu = fFu + 80;
  lmK = 1; lmW = 0; lmC = e.wall;
  switch (e.pat) {
    case W_BARK: {
      // Deep vertical furrows that wander a little, ridges between them, knots.
      const x = (fu + Math.sin(hT * 1.3 + fHs % 7) * 0.12) / 0.34, gx = Math.floor(x), fx = x - gx;
      lmK = fx < 0.22 ? 0.66 : 0.9 + (cellMemo(0, fHs, gx, Math.floor(hT * 1.6)) - 0.5) * 0.24 * (0.4 + detail);
      if (fine > 0 && fx > 0.22 && fx < 0.32) lmK *= 1 + 0.12 * fine;
      if (hT < 0.5) lmK *= 0.85;
      break;
    }
    case W_LEAF: {
      // Clumps of leaves: lit tops, shaded hollows, darker underneath; fruit or lanterns that glow.
      const cx = Math.floor(fu * 2.3), cy = Math.floor(hT * 2.3), rv = cellMemo(0, fHs, cx, cy);
      const fy = frac(hT * 2.3);
      lmK = 0.74 + 0.36 * rv + (fy > 0.6 ? 0.08 : fy < 0.2 ? -0.08 : 0);
      if (hT - e.z0 < 0.55 && e.z0 > 0) lmK *= 0.72;
      if (e.side === 1 && detail > 0.3 && rv > 0.955 && cellMemo(1, fHs ^ 0x77, cx, cy) > 0.5) { lmC = C_GLOW; lmK = 1.05; lmW = 2; }
      break;
    }
    case W_CRYSTAL: {
      // Facets: alternate lit and shaded bands with bright edges, lighter toward the tip, a glint here and
      // there, and veins of light inside. side 2: something dark frozen deep inside.
      const x = fu / 0.78, gx = Math.floor(x), fx = x - gx;
      lmK = (gx & 1 ? 1.16 : 0.84) * (0.82 + 0.34 * Math.min(1, hT / Math.max(1, fH)));
      if (fx < 0.07) lmK *= 1.32;
      if (detail > 0.3 && cellMemo(0, fHs, gx, Math.floor(hT * 3)) > 0.975) { rgbOut[0] = 250; rgbOut[1] = 252; rgbOut[2] = 255; return 0; }
      if (e.side === 2 && Math.abs(fFu) < fFh * 0.4 && hT > fH * 0.32 && hT < fH * 0.62) {
        const k = 0.35 + 0.25 * Math.abs((hT - fH * 0.47) / (fH * 0.15));
        lmK *= k;
      } else if (detail > 0.2 && Math.abs(fx - 0.5) < 0.07 && cellMemo(1, fHs ^ 0x1d, gx, Math.floor(hT * 1.2)) < 0.35) { lmK *= 1.25; lmW = 2; }
      break;
    }
    case W_ROCK: case W_BASALT: {
      // Rough rock: blotches, ledges, cracks. Basalt: lava glowing in its cracks.
      const rv = cellMemo(0, fHs, Math.floor(fu * 1.3), Math.floor(hT * 1.3));
      lmK = 0.76 + 0.36 * rv;
      if (frac(hT * 0.9 + rv * 0.3) < 0.1) lmK *= 0.8;
      if (fine > 0) lmK *= 1 + (cellMemo(1, fHs ^ 0x55, Math.floor(fu * 6), Math.floor(hT * 6)) - 0.5) * 0.12 * fine;
      if (e.pat === W_BASALT && detail > 0.2) {
        const w = Math.abs(frac(fu / 1.4 + 0.3 * Math.sin(hT * 2.7 + (fHs & 15))) - 0.5);
        if (w < 0.035 + 0.02 * fine && cellMemo(2, fHs ^ 0x6b, Math.floor(fu / 1.4), Math.floor(hT * 0.8)) < 0.6) { lmC = C_GLOW; lmK = 0.85 + 0.3 * rv; lmW = 2; }
      }
      break;
    }
    case W_ASHLAR: case W_GLYPH: case W_GATE: {
      if (e.pat === W_GATE && fFront) {
        // A great double door with iron-gold bands, and a lintel of glowing runes above it.
        const dHalf = Math.max(1, e.hl - 1.6), dH = Math.max(2, e.h - 2.4), afu = Math.abs(fFu);
        if (afu < dHalf && hT < dH) {
          lmC = C_DOOR;
          lmK = afu < 0.08 ? 0.5 : frac(fu / 0.45) < 0.1 ? 0.8 : 1;
          if (frac(hT / 1.15) < 0.12) { lmC = C_GOLD; lmK = 0.9; }
          if (hT > dH - 0.25) { lmC = C_STONE; lmK = 0.7; }
          return -1;
        }
        if (afu < dHalf + 0.3 && hT > dH + 0.35 && hT < dH + 0.95) {
          const rv = cellMemo(0, fHs, Math.floor(fu / 0.5), 3);
          if (rv < 0.5 && frac(fu / 0.5) > 0.2 && frac(fu / 0.5) < 0.8) { lmC = C_GLOW; lmK = 1; lmW = 2; return -1; }
        }
      }
      // Dressed stone: tall courses, long blocks, fine joints.
      const band = Math.floor(hT / 0.9), fr = hT / 0.9 - band, x = (fu + (band & 1) * 0.8) / 1.6, bx = Math.floor(x), fx = x - bx;
      const rv = cellMemo(0, fHs, band, bx);
      lmK = 1 + (rv - 0.5) * 0.12 * detail;
      if (fr < 0.06 + 0.04 * (1 - fine) || fx < 0.035) lmK *= 1 - 0.13 * detail;
      if (hT < 0.5) lmK *= 0.88;
      if (e.pat === W_GLYPH && detail > 0.25 && hT > 0.9 && hT < fH - 0.6) {
        // Carved runes down the face, a column of them (winding round a wizard's tower), some lit.
        const gx = Math.floor(fu / 0.55), gy = Math.floor(hT / 0.55), fx2 = frac(fu / 0.55), fy2 = frac(hT / 0.55);
        if ((e.side === 3 ? frac(fFu * 0.22 + hT * 0.16) < 0.3 : Math.abs(fFu) < Math.max(0.35, fFh * 0.45)) && fx2 > 0.22 && fx2 < 0.78 && fy2 > 0.2 && fy2 < 0.8 && cellMemo(1, fHs ^ 0x2c, gx, gy) < 0.42) {
          const lit = cellMemo(2, fHs ^ 0x91, gx, gy) < 0.7;
          if (lit) { lmC = e.side === 3 ? C_ARCANE : C_GLOW; lmK = 1; lmW = 2; } else lmK *= 0.62;
        }
      }
      break;
    }
    case W_CARVED: {
      if (e.side === 2) {
        // Prayer flags: coloured cloths side by side under their cord.
        const x = fu / 0.6, gx = Math.floor(x), up = fH - hT;
        lmC = up < 0.1 || x - gx < 0.14 ? C_WOOD : FLAGS[(gx + (fHs & 7)) % FLAGS.length];
        lmK = lmC === C_WOOD ? 0.7 : up < 0.2 ? 0.88 : 1.04;
        break;
      }
      // Panels in a plain frame, a robed figure standing in each (some with a staff, some with arms raised).
      const n = Math.max(1, Math.round(fFh / 0.8)), w = 2 * fFh / n, x = (fFu + fFh) / w, gx = Math.floor(x), px = (x - gx - 0.5) * w, ax = Math.abs(px);
      const y = (hT - e.z0) / 2.5, gy = Math.floor(y), py = (y - gy) * 2.5, rv = cellMemo(0, fHs, gx, gy);
      lmK = 1;
      if (hT > fH - 0.3 || ax > w / 2 - 0.13 || py < 0.22) lmK = 1.06;
      else if (detail > 0.2) {
        const body = py < 1.55 ? ax < 0.36 - py * 0.1 : py < 2 && ax < 0.17;
        const arm = rv < 0.4 ? py > 1.2 && py < 2.05 && ax > 0.3 && ax < 0.42 || py > 1.15 && py < 1.4 && ax < 0.42 : rv < 0.75 && px > 0.36 && px < 0.46 && py < 2.1;
        lmK = body ? 1.12 - (px > 0.08 ? 0.16 : 0) : arm ? 1.08 : 0.68;
      } else lmK = 0.88;
      break;
    }
    case W_GLOW: {
      // Fire, an orb, a lantern: hottest low down, flickering bands.
      const k = Math.max(0, Math.min(1, (hT - e.z0) / Math.max(0.5, fH - e.z0)));
      lmK = 1.15 - 0.3 * k + (cellMemo(0, fHs, Math.floor(fu * 3), Math.floor(hT * 3)) - 0.5) * 0.16;
      lmW = 2;
      break;
    }
    case W_PLANK: {
      // Weathered strakes: a dark seam between them, butt joints, weed and barnacles at the waterline.
      const y = hT / 0.36, gy = Math.floor(y), x = (fu + (gy & 1) * 0.9) / 1.8, gx = Math.floor(x), rv = cellMemo(0, fHs & 7, gy, gx);
      lmK = 0.84 + 0.26 * rv;
      if (frac(y) < 0.16) lmK *= 0.72;
      else if (frac(x) < 0.04) lmK *= 0.8;
      if (fMoss > 0 && hT < 0.7 && cellMemo(1, 91, Math.floor(fu * 3), Math.floor(hT * 4)) > 0.35 + hT * 0.8) { lmC = C_MOSS; lmK = 0.7 + 0.2 * rv; }
      break;
    }
    case W_CORAL: {
      // Knobbly, with pale polyps, darker where the swell wets it.
      const rv = cellMemo(0, fHs, Math.floor(fu * 3.2), Math.floor(hT * 3.2));
      lmK = rv > 0.86 ? 1.3 : 0.78 + 0.3 * rv;
      if (hT < 0.5) lmK *= 0.8;
      break;
    }
    case W_SMOOTH: {
      // A soft sheen with a few stains running down.
      lmK = 0.95 + 0.1 * cellMemo(0, fHs, Math.floor(fu * 1.6), Math.floor(hT * 1.6));
      if (detail > 0.2 && cellMemo(1, 57, Math.floor(fu * 4), Math.floor(hT * 0.8)) < 0.13) lmK *= 0.84;
      if (hT < 0.45) lmK *= 0.82;
      break;
    }
    case W_RELIEF: {
      // Rows of figures standing out of the stone (men with spears, beasts, suns), a shadow down one side of each.
      const z = hT - e.z0, H = fH - e.z0, x = fu / 0.95, gx = Math.floor(x), fx = x - gx;
      if (z < 0.16 || z > H - 0.16) { lmK = z < 0.16 ? 0.86 : 1.08; break; }
      const n = Math.max(1, Math.round((H - 0.32) / 1.5)), q = (z - 0.16) / (H - 0.32) * n, gy = Math.floor(q), fy = q - gy, kind = cellMemo(0, fHs, gx, gy);
      const deep = 0.35 + 0.65 * detail;
      lmK = relief(kind, fx, fy) ? 1 + 0.12 * deep : relief(kind, fx - 0.08, fy + 0.05) ? 1 - 0.36 * deep : 1 - 0.14 * deep;
      if (n > 1 && fy < 0.07) lmK = 0.8;
      break;
    }
    case W_CRAG: {
      // Layered rock: long uneven beds that dip and pinch out, broken faces lit and shadowed, gullies, no joints (never masonry).
      const dip = hT + 0.22 * fFu * ((fHs & 3) - 1.5) + 0.3 * Math.sin(fu * 0.9 + (fHs & 7)), bed = Math.floor(dip / 0.7), fy = dip / 0.7 - bed;
      const gx = fu * 0.9 + 0.5 * Math.sin(hT * 0.8 + (fHs & 15)), bl = cellMemo(1, fHs, Math.floor(gx), Math.floor(hT * 0.55 + 0.4 * frac(gx)));
      lmK = 0.74 + 0.16 * cellMemo(0, fHs, bed, 11) + 0.24 * bl;
      if (fy < 0.2 && bl > 0.35) lmK *= 0.84;
      const g = frac(gx * 0.55);
      if (g < 0.1) lmK *= 0.74; else if (g < 0.2) lmK *= 1.1;
      if (fine > 0) lmK *= 1 + (cellMemo(2, fHs ^ 0x55, Math.floor(fu * 5 + hT), Math.floor(hT * 4)) - 0.5) * 0.16 * fine;
      if (e.roofc !== e.wall && hT > fH - 0.25 - 0.55 * cellMemo(1, fHs ^ 0x31, Math.floor(fu * 2.4), 5)) { lmC = e.roofc; lmK = 0.82 + 0.16 * bl; }
      break;
    }
    case W_ICE: {
      // Glacier ice: slanting facets, thin pale layers, deep blue low down and in the cracks.
      const x = fu * 0.8 + hT * 0.35 * ((fHs & 1) * 2 - 1), gx = Math.floor(x), rv = cellMemo(0, fHs, gx, Math.floor(hT * 0.5 + frac(x))), t = fT, c = e.wall * 3;
      const deep = Math.max(0, 1 - hT / 2.2) * 0.4 + (frac(x) < 0.07 ? 0.3 : 0), k = fK0 * (0.86 + 0.22 * rv) * (frac(hT * 0.8 + fu * 0.1) < 0.12 ? 1.08 : 1);
      rgbOut[0] = t[c] * k * (1 - deep * 0.75); rgbOut[1] = t[c + 1] * k * (1 - deep * 0.35); rgbOut[2] = t[c + 2] * k * (1 - deep * 0.08);
      return 0;
    }
    case W_FALL: {
      // Falling water: long bright strands sliding down, breaking into white at the foot.
      const gx = Math.floor(fu * 3.2), sp = 2.6 + 1.2 * cellMemo(1, 3, gx, 1), rv = cellMemo(0, 5, gx, Math.floor((hT + structClock.t * sp) * 1.1));
      const foot = Math.max(0, 1 - (hT - e.z0) / 1.3), w = Math.min(1, (rv > 0.62 ? 0.75 : rv > 0.34 ? 0.35 : 0.08) + foot * 0.7), t = fT;
      for (let k = 0; k < 3; k++) rgbOut[k] = t[C_WATER * 3 + k] * (0.78 + 0.3 * fK0) * (1 - w) + (k === 2 ? 252 : 240) * w;
      return 0;
    }
    case W_LAVAFALL: {
      // Lava pouring down: bright ropes sliding over darker, slower ones, white hot at the lip and splashing at the foot.
      const gx = Math.floor(fu * 2.4), sp = 1.1 + 0.9 * cellMemo(1, 7, gx, 1), rv = cellMemo(0, 9, gx, Math.floor((hT + structClock.t * sp) * 0.8));
      const lip = Math.max(0, 1 - (fH - hT) / 2), foot = Math.max(0, 1 - hT / 1.6), w = Math.min(1, rv * 0.95 + (lip + foot) * 0.5);
      rgbOut[0] = 196 + 59 * w; rgbOut[1] = 44 + 170 * w * w; rgbOut[2] = 14 + 92 * w * w * w;
      return 2;
    }
    case W_VOLCANO: {
      lmK = 0.8 + 0.3 * cellMemo(0, fHs, Math.floor(fu), Math.floor(hT * 2));
      break;
    }
    case W_WATER: {
      lmK = 0.86 + 0.14 * Math.sin(fu * 3.1 + hT * 2);
      break;
    }
    case W_CANVAS: {
      if (e.side === 2) {
        // A banner: a gold hem and a device in the middle of it.
        const a = Math.abs(fFu), mid = Math.abs(hT - (e.z0 + (fH - e.z0) * 0.6));
        if (hT < e.z0 + 0.16 || a + mid < fFh * 0.62) lmC = e.wall === C_CLOTH ? C_BANNER : C_GOLD;
        break;
      }
      lmC = Math.floor(fu / 0.34) & 1 ? C_LIGHT : e.wall;
      if (hT < e.z0 + 0.1) lmK = 0.84;
      break;
    }
    case W_CHAPEL: {
      // Dressed stone with tall stained windows; a round window and a door in the gable ends.
      const band = Math.floor(hT / 0.6), x = (fu + (band & 1) * 0.55) / 1.1, rv = cellMemo(0, fHs, band, Math.floor(x)), a = Math.abs(fFu);
      lmK = 1 + (rv - 0.5) * 0.14 * detail;
      if (frac(hT / 0.6) < 0.1 || frac(x) < 0.06) lmK *= 1 - 0.14 * detail;
      if (hT < 0.5) lmK *= 0.88;
      if (e.side === 2) {
        // A clock near the top of the tower, on every face of it.
        const r = Math.min(0.85, fFh * 0.72), y = hT - (fH - r - 0.35), d = Math.hypot(fFu, y);
        if (d < r) {
          lmC = d > r * 0.84 ? C_GOLD : C_LIGHT; lmK = 1;
          if (d <= r * 0.84) { lmW = 1; if ((a < 0.07 && y > -0.05 && y < r * 0.7) || (Math.abs(y - fFu * 0.35) < 0.07 && fFu > -0.05 && fFu < r * 0.55)) { lmC = C_SLIT; lmW = 0; } }
        } else if (a < 0.16 && hT > 1.6 && hT < fH - 2.6 && frac(hT / 2.4) > 0.45) { lmC = C_GLASS; lmW = 1; }
        break;
      }
      if (e.roof === GABLE && fFh === e.hw && e.shape === BOX) {
        const r = e.hw * 0.4, d = Math.hypot(fFu, hT - fH + 0.1);
        if (d < r) { lmC = d > r * 0.8 ? C_STONE_TOP : (Math.floor(Math.atan2(hT - fH + 0.1, fFu) * 1.9 + 9) & 1) ? C_BANNER : C_CLOTH; lmW = d > r * 0.8 ? 0 : 1; }
        else if (a < 0.62 && hT < 2.1 - a * a * 1.2) { lmC = C_DOOR; lmK = a < 0.05 ? 0.6 : 1; }
        break;
      }
      const w = Math.abs(frac((fFu + fFh) / 1.5) - 0.5) * 1.5, top = fH - 0.55 - w * w * 4;
      if (w < 0.27 && hT > 1.1 && hT < top && fFh - a > 0.4) {
        const pane = cellMemo(1, fHs ^ 0x31, Math.floor(fu * 5), Math.floor(hT * 2.6));
        if (w > 0.2) lmC = C_STONE_TOP;
        else { lmC = pane < 0.3 ? C_BANNER : pane < 0.55 ? C_CLOTH : pane < 0.75 ? C_CLOTH2 : C_GLASS; lmK = 0.8; lmW = 1; }
      }
      break;
    }
    case W_LAMP: {
      if (hT > fH - 0.55) { lmC = C_GLOW; lmK = 1.08; lmW = 1; };
      break;
    }
  }
  return -1;
}

/**
 * Colour of the top of e at (u, v) (into rgbOut), after structTop / elemTop set hit: roofs shaded by
 * the side they face with shingle rows; flat tops and walkways in lighter stone. Up close (`ppx`
 * screen pixels per tile, fineOf) roof tiles are staggered with joints, each its own shade, the
 * eaves darker, the walkways flagged.
 */
export function topRGB(s: Structure, e: Elem, u: number, v: number, detail: number, ppx = 0) {
  const t = s.rgb, fine = fineOf(ppx) * detail, px1 = ppx > 0 ? 1 / ppx : 0;
  if (e.pat >= W_BARK && e.pat !== W_ASHLAR && e.pat !== W_GLYPH && e.pat !== W_GATE && e.pat !== W_CHAPEL && !(e.pat >= W_CURTAIN && e.pat <= W_CRAFT) && e.pat !== W_RELIEF) {
    // Landmark tops: leafy crowns, crystal tips, rough rock, glowing fire, water, cut wood.
    const lit = hit.part === 1 ? hit.nx * SUNX + hit.ny * SUNY : 0.3;
    const n = (ihash(e.hs, Math.floor(u * 2.6) | 0, Math.floor(v * 2.6) | 0) & 255) / 255;
    let c = e.pat === W_LEAF ? C_LEAF : e.pat === W_CRYSTAL ? C_CRYSTAL : e.pat === W_LAMP ? C_GLOW : e.pat === W_WATER ? C_WATER : e.wall, k = 1;
    switch (e.pat) {
      case W_LEAF: k = (0.8 + 0.3 * lit) * (0.8 + 0.34 * n) * (1.06 - 0.12 * hit.slope); if (e.side === 1 && detail > 0.3 && n > 0.97) { c = C_GLOW; k = 1.05; } break;
      case W_CRYSTAL: k = 1.02 + 0.3 * lit + (n > 0.93 ? 0.3 : 0); break;
      case W_GLOW: k = 1.1 + 0.15 * n; break;
      case W_LAMP: k = 1.12; break;
      case W_WATER: k = 0.9 + 0.12 * Math.sin(u * 2.3 + v * 1.7) + (n > 0.94 ? 0.35 : 0); break;
      case W_BARK: { const rr = Math.hypot(u - e.cx, v - e.cy); k = 0.86 + 0.14 * Math.sin(rr * 9) ; c = e.wall; break; }
      case W_ICE: k = (0.92 + 0.24 * lit) * (0.94 + 0.1 * n); break;
      case W_CRAG: c = e.roofc; k = (0.86 + 0.22 * lit) * (0.86 + 0.24 * n); break;
      case W_FALL: c = C_LIGHT; k = 0.95 + 0.1 * Math.sin(u * 5 + v * 3 + structClock.t * 5); break;
      case W_SMOOTH: k = (0.9 + 0.26 * lit) * (0.97 + 0.06 * n); break;
      case W_PLANK: { const x = (-(u - e.cx) * e.ay + (v - e.cy) * e.ax + 40) / 0.3; k = (0.94 + 0.2 * lit) * (0.93 + 0.12 * cellRnd(7, Math.floor(x), 1)) * (x - Math.floor(x) < 0.16 ? 0.76 : 1); break; }
      case W_CANVAS: { const x = ((u - e.cx) * e.ax + (v - e.cy) * e.ay + 40.8) / 0.34; c = e.side !== 2 && Math.floor(x) & 1 ? C_LIGHT : e.wall; k = 0.94 + 0.22 * lit; break; }
      case W_LAMP: c = C_SLIT; k = 1.2; break;
      case W_LAVAFALL: c = C_GLOW; k = 1.15; break;
      case W_VOLCANO: {
        // Gullied ash, and five streams of lava winding down from the crater, creeping.
        const du = u - e.cx, dv = v - e.cy, r = Math.sqrt(du * du + dv * dv), th = Math.atan2(dv, du) + 0.13 * Math.sin(r * 0.55 + e.hs % 7);
        const x = (th / (Math.PI * 2) + 1) * 5, d = Math.abs(x - Math.floor(x) - 0.5) * r * 1.2566, wide = 0.75 + 0.5 * Math.sin(r * 0.8 + Math.floor(x) * 2);
        if (d < wide) {
          const f = 0.5 + 0.5 * Math.sin(r * 1.7 - structClock.t * 1.5 + Math.floor(x)), w = (1 - d / wide) * 0.6 + f * 0.4;
          rgbOut[0] = 190 + 65 * w; rgbOut[1] = 40 + 150 * w * w; rgbOut[2] = 14 + 60 * w * w;
          return;
        }
        k = (0.8 + 0.34 * lit) * (0.8 + 0.2 * n) * (0.9 + 0.16 * Math.sin(th * 23)) + (d < wide + 0.7 ? 0.35 : 0);
        break;
      }
      default: k = (0.82 + 0.3 * lit) * (0.82 + 0.3 * n);
        if (e.pat === W_BASALT && n > 0.9 && detail > 0.2) { c = C_GLOW; k = 0.9; }
    }
    rgbOut[0] = t[c * 3] * k; rgbOut[1] = t[c * 3 + 1] * k; rgbOut[2] = t[c * 3 + 2] * k;
    return;
  }
  if (hit.part === 1) {
    const c = e.roofc, lit = hit.nx * SUNX + hit.ny * SUNY;
    let k = 0.84 + 0.3 * lit;
    const ext = e.shape === CYL ? e.r : e.hw;
    const row = hit.slope * ext / 0.36, ri = Math.floor(row), rf = row - ri;
    if (rf < 0.2) k *= 1 - 0.14 * detail;
    if (fine > 0) {
      // Along the facet (across the slope): round a cone, the arc at this radius.
      const du = u - e.cx, dv = v - e.cy;
      const along = e.shape === CYL ? Math.atan2(dv, du) * e.r * Math.max(0.2, hit.slope) : -du * hit.ny + dv * hit.nx;
      const tc = (along + 80) / 0.26 + (ri & 1) * 0.5, ti = Math.floor(tc), tf = tc - ti;
      const tv = cellRnd(e.hs ^ 0x51, ri, ti);
      if (tf < Math.max(0.05, 1.1 * px1 / 0.26)) k *= 1 - 0.13 * fine;
      // Each tile a touch its own shade, lit toward its lower lip (the row above shades its head).
      k *= 1 + ((tv - 0.5) * 0.06 + (rf - 0.5) * 0.08) * fine;
      if (tv < 0.03) k *= 1 - 0.1 * fine;
      if (hit.slope > 0.96) k *= 1 - 0.16 * fine;   // the eave's edge
    }
    if (hit.slope < 0.06) k *= 1.1;   // the ridge / apex catches the light
    rgbOut[0] = t[c * 3] * k; rgbOut[1] = t[c * 3 + 1] * k; rgbOut[2] = t[c * 3 + 2] * k;
    return;
  }
  const c = e.pat === W_WOOD ? C_WOOD : e.pat === W_HOUSE ? e.roofc : e.pat === W_CRAFT ? e.wall : C_STONE_TOP;
  const n = (ihash(e.hs, Math.floor(u * 2) | 0, Math.floor(v * 2) | 0) & 15) / 15;
  let k = 0.96 + (n - 0.5) * (0.1 + 0.06 * fine) * detail;
  if (fine > 0 && c === C_STONE_TOP) {
    const fu2 = u * 2 - Math.floor(u * 2), fv2 = v * 2 - Math.floor(v * 2), jw = Math.max(0.05, 2 * px1);
    if (fu2 < jw || fv2 < jw) k *= 1 - 0.12 * fine;
  }
  rgbOut[0] = t[c * 3] * k; rgbOut[1] = t[c * 3 + 1] * k; rgbOut[2] = t[c * 3 + 2] * k;
}

// ---- layout ---------------------------------------------------------------------------------------
const cache = new Map<string, Structure | null>();
/** Bumped whenever a layout is added (the World Map repaints its cached pixels). */
export const structVersion = { n: 0 };
let cacheSeed = NaN;
const building = new Set<string>();

/** The structure of a place (cached per seed and id), or null for kinds that have none. */
export function structureOf(seed: number, q: StructPlace, raw: RawTerrain): Structure | null {
  if (!STRUCT_KINDS.has(q.kind) || (q.kind === 'landmark' && !q.look)) return null;
  if (seed !== cacheSeed) { cache.clear(); cacheSeed = seed; }
  const hitc = cache.get(q.id);
  if (hitc !== undefined) return hitc;
  if (building.has(q.id)) return null;   // re-entered while laying it out (raw terrain never stamps)
  building.add(q.id);
  try {
    const s = layout(seed, q, raw);
    cache.set(q.id, s);
    structVersion.n++;
    if (cache.size > 512) cache.delete(cache.keys().next().value!);
    return s;
  } finally { building.delete(q.id); }
}
/** Forget every cached layout (tests). */
export function clearStructures() { cache.clear(); }
/** A cached layout (null: none), or undefined when not laid out yet. */
export function peekStructure(seed: number, id: string): Structure | null | undefined {
  return seed === cacheSeed ? cache.get(id) : undefined;
}
/** Half-size (tiles) of a place's raster, known before it is laid out. */
export function structExt(q: { id?: string; kind: string; tier?: string }) {
  if (q.id === STARFORGE_ID) return FORGE_PARTS.citadel.ext;
  if (q.kind === 'forge') return FORGE_PARTS[q.tier!].ext;
  if (q.kind === 'landmark') return LM_EXT;
  const tier = q.kind === 'castle' ? 'castle' : q.kind === 'ruins' ? 'ruins' : q.tier ?? 'town';
  return Math.min(MAX_EXT, Math.ceil((STRUCT_R[tier] ?? 15) + 7));
}
/** Raster half size of a landmark (tiles): its outlying stones, shards and lanterns stay within it. */
export const LM_EXT = 17;

/** The seed of one place's layout and colours. */
const placeHash = (seed: number, q: { id: string; n?: number }) => ihash(seed ^ 0x57c7, q.n ?? hashStr(q.id), 0x1d);
/** The colour table (C_* slots) of a town or port seen from outside, without laying it out: its inside is painted from it (town-skin.ts). */
export const townColours = (seed: number, q: { id: string; n?: number }, pal: number) => colourTable(pal, false, 0, '', placeHash(seed, q));

export interface Ctx {
  seed: number; q: StructPlace; raw: RawTerrain; face: number; i0: number; j0: number; ext: number; S: number;
  tiles: Int16Array; alts: Float32Array; keep: { u: number; v: number; r?: number }[];
  elems: Elem[]; code: Uint8Array; h: number;
  /** A landmark's solid reach from its spot (tiles). */
  lmR: number;
  /** The Starforge's chimneys, craters and star. */
  vents: Vent[];
}

function layout(seed: number, q: StructPlace, raw: RawTerrain): Structure {
  const p = q.p;
  // The place's tile (face, i, j) from its point.
  const t = tileOfPoint(p);
  const kind = q.kind as StructKind, forge = kind === 'forge' ? raw.forge?.() ?? null : null;
  const lm = kind === 'landmark' && !!q.look;
  const tier = kind === 'castle' ? 'castle' : kind === 'ruins' ? 'ruins' : lm ? 'landmark' : q.tier ?? 'town';
  // A castle grows with its region's level (CASTLE_TIERS): a bigger wall, more rings and towers, a higher keep.
  const info = kind === 'castle' ? raw.castle?.(q) : undefined;
  const ctier = info ? castleTierOf(info.level) : 0;
  const R = forge ? FORGE_PARTS[tier].R : kind === 'castle' ? CASTLE_TIERS[ctier].R : STRUCT_R[tier] ?? 15;
  const ext = structExt(q);
  const S = 2 * ext + 1;
  const h = placeHash(seed, q);
  // Against a mountain or a shore the walls would ring half rock: the layout's middle moves (up to
  // SHIFT_K R) toward the open ground, the place's own spot staying open inside the walls.
  // (A landmark stands on its own spot: it is what the party walks up to.)
  let sh = lm || forge ? { du: 0, dv: 0 } : openShift(raw, t.face, t.i, t.j, R);
  // A new game starts just outside the home town: its walls keep SPAWN_CLEAR tiles off that spot, the
  // middle moving away from it if need be (still within SHIFT_K R, so the place stays inside the walls).
  const st = raw.spawn ? tileOf(raw.spawn) : null;
  if (!lm && !forge && st && st.face === t.face && Math.hypot(st.i - t.i, st.j - t.j) < R + ext) {
    const lim = Math.floor(R * SHIFT_K);
    const away = (du: number, dv: number) => {
      const su = st.i - (t.i + du), sv = st.j - (t.j + dv), d = Math.hypot(su, sv), need = R + SPAWN_CLEAR + 1.5 - d;
      return need <= 0 || d < 1e-6 ? { du, dv } : { du: du - Math.round(su / d * need), dv: dv - Math.round(sv / d * need) };
    };
    let s2 = away(sh.du, sh.dv);
    if (Math.hypot(s2.du, s2.dv) > lim) {
      s2 = away(0, 0);
      const l = Math.hypot(s2.du, s2.dv);
      if (l > lim) s2 = { du: Math.round(s2.du / l * lim), dv: Math.round(s2.dv / l * lim) };
    }
    sh = s2;
  }
  const c: Ctx = {
    seed, q, raw, face: t.face, i0: t.i + sh.du, j0: t.j + sh.dv, ext, S,
    tiles: new Int16Array(S * S).fill(-1), alts: new Float32Array(S * S).fill(NaN), keep: [], elems: [], code: new Uint8Array(S * S), h, lmR: 0, vents: [],
  };
  // The place's own spot: an open square where the party arrives (and where it stands on the map).
  // (A castle's spot is its courtyard, the keep behind it: only a small patch, as for a shifted one.)
  if (kind === 'castle' || kind === 'ruins') { if (sh.du || sh.dv) c.keep.push({ u: -sh.du, v: -sh.dv }); }
  else if (!lm && !forge) c.keep.push({ u: -sh.du, v: -sh.dv, r: PLACE_CLEAR });
  if (st && st.face === t.face) {
    const su = st.i - c.i0, sv = st.j - c.j0;
    if (Math.abs(su) <= ext + SPAWN_CLEAR && Math.abs(sv) <= ext + SPAWN_CLEAR) c.keep.push({ u: su, v: sv, r: SPAWN_CLEAR });
  }
  // Other places' spots, camps, springs and lairs nearby stay open (2.5 tiles round each).
  if (!forge) for (const k of raw.keep(p, ext * 1.5)) {
    const o = localOf(c, k);
    if (o && (Math.abs(o.u) > 0.6 || Math.abs(o.v) > 0.6)) c.keep.push(o);
  }
  const pal = raw.palette(p);
  const ruined = kind === 'ruins';
  if (lm) landmarkLayout(c, q.look!);
  else if (forge) forgeLayout(c, tier);
  else if (kind === 'castle' || kind === 'ruins') castleLayout(c, R, ruined, ctier, info?.style ?? 'stone');
  else townLayout(c, R, tier, kind === 'port');
  // Raster: per cell the elements that may cover it, and the stamp codes.
  const codeBase = c.code.slice(), spot = lm || (forge && tier !== 'citadel') ? -1 : (-sh.dv + ext) * S + (-sh.du + ext);
  let start = new Int32Array(0), list = new Int32Array(0);
  for (let round = 0; ; round++) {
    const lists: number[][] = Array.from({ length: S * S }, () => []);
    c.elems.forEach((e, k) => {
      const b = e.bound;
      const x0 = Math.max(0, Math.floor(e.cx - b + 0.5) + ext), x1 = Math.min(S - 1, Math.ceil(e.cx + b - 0.5) + ext);
      const y0 = Math.max(0, Math.floor(e.cy - b + 0.5) + ext), y1 = Math.min(S - 1, Math.ceil(e.cy + b - 0.5) + ext);
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) lists[y * S + x].push(k);
    });
    start = new Int32Array(S * S + 1);
    let n = 0;
    for (let k = 0; k < S * S; k++) { start[k] = n; n += lists[k].length; }
    start[S * S] = n;
    list = new Int32Array(n);
    lists.forEach((l, k) => l.forEach((e, m) => { list[start[k] + m] = e; }));
    // Solids: tiles whose centre an element covers (inflated a little, so a diagonal wall has no corner gaps).
    c.code.set(codeBase);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const k = y * S + x;
      for (let m = start[k]; m < start[k + 1]; m++) { const e = c.elems[list[m]]; if (!e.open && covers(e, x - ext, y - ext, 0.2)) { c.code[k] = CODE_SOLID; break; } }
    }
    // The place's own spot must be reachable from outside. If the buildings have shut it in (a pass
    // between mountains, a shelf off the street), take down those round its pocket and try again.
    const pk = fillPockets(c, spot);
    if (!pk || round >= 5) break;
    const drop = new Set<number>();
    for (const k of pk) {
      const x = k % S, y = Math.floor(k / S);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= S || ny >= S) continue;
        const m = ny * S + nx;
        for (let a = start[m]; a < start[m + 1]; a++) if (!c.elems[list[a]].open && covers(c.elems[list[a]], nx - ext, ny - ext, 0.2)) drop.add(list[a]);
      }
    }
    if (!drop.size) break;
    const spare = [...drop].filter(k => !c.elems[k].vital && !c.elems[k].on?.vital);
    const gone = new Set((spare.length ? spare : [...drop]).map(k => c.elems[k]));
    c.elems = c.elems.filter(e => !gone.has(e) && !(e.on && gone.has(e.on)));
  }
  // Tallest first in every cell, so structTop can stop early.
  for (let k = 0; k < S * S; k++) if (start[k + 1] - start[k] > 1) list.subarray(start[k], start[k + 1]).sort((x, y) => maxTop(c.elems[y]) - maxTop(c.elems[x]) || x - y);
  // A landmark stamps nothing on ground that is not its own.
  if (c.raw.taken) for (let k = 0; k < S * S; k++) if (c.code[k] && c.raw.taken(c.face, c.i0 + k % S - ext, c.j0 + Math.floor(k / S) - ext)) c.code[k] = CODE_NONE;
  let top = 0;
  const a0 = altAt(c, 0, 0);
  for (const e of c.elems) top = Math.max(top, (e.base - a0) * 0.42 + e.h + e.rh);
  const gates = (c as unknown as { gates?: Gate[] }).gates ?? [];
  return {
    id: q.id, kind, tier, name: q.name, face: t.face, i: c.i0, j: c.j0, p: tileCenter(t.face, c.i0, c.j0),
    alt0: altAt(c, 0, 0), pal, R: q.look ? c.lmR : R, ext, elems: c.elems, start, list, code: c.code, gates, top,
    ...(forge ? { hub: { u: forge.i - c.i0, v: forge.j - c.j0 }, vents: c.vents } : {}),
    rgb: forge ? forgeColours() : q.look ? landmarkColours(q.look) : kind === 'castle' || ruined ? castleTints(colourTable(pal, ruined, ctier, kind === 'castle' ? info?.style : undefined), info?.style ?? 'stone', ctier, h, ruined)
      : colourTable(pal, ruined, 0, '', h), ruined,
    lifted: c.elems.some(e => e.z0 > 0), moss: q.look?.moss ?? (ruined ? 0.6 : 0),
    ...(kind === 'castle' ? { castleTier: ctier, rings: ctier ? 2 : 1, style: info?.style ?? 'stone' } : {}),
  };
}

/** Furthest the layout's middle moves from the place (times its radius), and how much more open ground it must win. */
export const SHIFT_K = 0.45;
/** Open ground (tiles) kept round a place's own spot inside its walls, and round the new-game spawn. */
const PLACE_CLEAR = 6, SPAWN_CLEAR = 6.5;
/**
 * Where to centre a layout of radius R near tile (face, i, j): the spot within SHIFT_K R whose ring holds
 * the most walkable ground near its own height; the place itself unless that wins clearly.
 */
function openShift(raw: RawTerrain, face: number, i: number, j: number, R: number) {
  const score = (ci: number, cj: number) => {
    if (ci < 0 || cj < 0 || ci >= N || cj >= N) return 0;
    const a0 = raw.alt(face, ci, cj);
    let n = 0;
    for (let v = -R; v <= R; v += 2) for (let u = -R; u <= R; u += 2) {
      if (u * u + v * v > R * R) continue;
      const x = ci + u, y = cj + v;
      if (x < 0 || y < 0 || x >= N || y >= N) continue;
      if (raw.walkable(raw.tile(face, x, y)) && Math.abs(raw.alt(face, x, y) - a0) < 6) n++;
    }
    return n;
  };
  const s0 = score(i, j), lim = Math.floor(R * SHIFT_K);
  let best = { du: 0, dv: 0 }, bs = s0 * 1.15;
  for (let dv = -lim; dv <= lim; dv += 3) for (let du = -lim; du <= lim; du += 3) {
    if (du * du + dv * dv > lim * lim || (!du && !dv)) continue;
    const sc = score(i + du, j + dv);
    if (sc > bs) { bs = sc; best = { du, dv }; }
  }
  return best;
}

function hashStr(s: string) { let h = 2166136261; for (let k = 0; k < s.length; k++) h = Math.imul(h ^ s.charCodeAt(k), 16777619); return h >>> 0; }

const tileOfPoint = (p: V3) => tileOf(p);

/** Local (u, v) of a surface point: its face tile's offset when on the same face, else null. */
function localOf(c: Ctx, p: V3) {
  const t = tileOf(p);
  if (t.face !== c.face) return null;
  return { u: t.i - c.i0, v: t.j - c.j0 };
}

export function rawTile(c: Ctx, u: number, v: number) {
  const x = u + c.ext, y = v + c.ext;
  const i = c.i0 + u, j = c.j0 + v;
  if (i < 0 || j < 0 || i >= N || j >= N) return -2;
  if (x < 0 || y < 0 || x >= c.S || y >= c.S) return c.raw.tile(c.face, i, j);
  const k = y * c.S + x;
  if (c.tiles[k] === -1) c.tiles[k] = c.raw.tile(c.face, i, j);
  return c.tiles[k];
}
export function altAt(c: Ctx, u: number, v: number) {
  const x = u + c.ext, y = v + c.ext, i = c.i0 + u, j = c.j0 + v;
  if (i < 0 || j < 0 || i >= N || j >= N) return 0;
  if (x < 0 || y < 0 || x >= c.S || y >= c.S) return Math.round(c.raw.alt(c.face, i, j) * 4) / 4;
  const k = y * c.S + x;
  if (c.alts[k] !== c.alts[k]) c.alts[k] = Math.round(c.raw.alt(c.face, i, j) * 4) / 4;
  return c.alts[k];
}
export const walkable = (c: Ctx, u: number, v: number) => { const t = rawTile(c, u, v); return t >= 0 && c.raw.walkable(t) && !(c.raw.taken && c.raw.taken(c.face, c.i0 + u, c.j0 + v)); };

/** Does element e cover the tile centre (u, v), its footprint grown by `pad`? */
export function covers(e: Elem, u: number, v: number, pad: number) {
  const du = u - e.cx, dv = v - e.cy;
  if (e.shape === CYL) return du * du + dv * dv <= (e.r + pad) * (e.r + pad);
  const a = du * e.ax + dv * e.ay, b = -du * e.ay + dv * e.ax;
  return Math.abs(a) <= e.hl + pad && Math.abs(b) <= e.hw + pad;
}

/**
 * Try to place e: every tile it would stamp must be walkable raw land, inside the raster, clear of
 * streets and kept spots, its ground no steeper than `steep` tiles across. Sets e.base. True if placed.
 */
export function place(c: Ctx, e: Elem, steep: number, force = false): boolean {
  const b = e.bound + 1;
  let lo = Infinity, hi = -Infinity;
  for (let v = Math.floor(e.cy - b); v <= Math.ceil(e.cy + b); v++) for (let u = Math.floor(e.cx - b); u <= Math.ceil(e.cx + b); u++) {
    if (!covers(e, u, v, 0.2)) continue;
    const x = u + c.ext, y = v + c.ext;
    if (x < 1 || y < 1 || x >= c.S - 1 || y >= c.S - 1) return false;
    if (!force && c.code[y * c.S + x] === CODE_STREET) return false;
    if (!walkable(c, u, v)) return false;
    const a = altAt(c, u, v);
    if (a < lo) lo = a;
    if (a > hi) hi = a;
  }
  if (lo === Infinity || hi - lo > steep) return false;
  for (const k of c.keep) {
    const du = k.u - e.cx, dv = k.v - e.cy, kr = k.r ?? 2.5;
    if (Math.hypot(du, dv) < e.bound + kr && covers(e, k.u, k.v, kr)) return false;
  }
  e.base = lo;
  c.elems.push(e);
  return true;
}

export function box(cx: number, cy: number, ax: number, ay: number, hl: number, hw: number, h: number, roof: number, rh: number, wall: number, roofc: number, pat: number, hs: number, side = 0): Elem {
  const l = Math.hypot(ax, ay) || 1;
  return { shape: BOX, cx, cy, ax: ax / l, ay: ay / l, hl, hw, r: 0, base: 0, h, rh, roof, wall, roofc, pat, side, bound: Math.hypot(hl, hw), hs, z0: 0, open: false };
}
export function cyl(cx: number, cy: number, r: number, h: number, roof: number, rh: number, wall: number, roofc: number, pat: number, hs: number): Elem {
  return { shape: CYL, cx, cy, ax: 1, ay: 0, hl: r, hw: r, r, base: 0, h, rh, roof, wall, roofc, pat, side: 0, bound: r, hs, z0: 0, open: false };
}

/** Mark a street (a segment, half width hw) in the raster, out past the walls; a plaza is a disc. */
export function street(c: Ctx, x0: number, y0: number, x1: number, y1: number, hw: number) {
  const vx = x1 - x0, vy = y1 - y0, L2 = vx * vx + vy * vy || 1;
  for (let y = 0; y < c.S; y++) for (let x = 0; x < c.S; x++) {
    const u = x - c.ext, v = y - c.ext;
    const t = Math.max(0, Math.min(1, ((u - x0) * vx + (v - y0) * vy) / L2));
    const dx = u - (x0 + vx * t), dy = v - (y0 + vy * t);
    if (dx * dx + dy * dy <= hw * hw) c.code[y * c.S + x] = CODE_STREET;
  }
}
export function disc(c: Ctx, u0: number, v0: number, r: number, code: number, over = false) {
  for (let y = 0; y < c.S; y++) for (let x = 0; x < c.S; x++) {
    const u = x - c.ext, v = y - c.ext, k = y * c.S + x;
    if ((u - u0) ** 2 + (v - v0) ** 2 <= r * r && (over || c.code[k] === CODE_NONE)) c.code[k] = code;
  }
}

/**
 * How good the outside of a gate in direction (dx, dy) is: walkable tiles on a fan of short rays out
 * from the wall (a gate onto the sea or a cliff scores low; a road leading in scores high).
 */
export function gateScore(c: Ctx, dx: number, dy: number, R: number) {
  let s = 0;
  for (const side of [-1.5, 0, 1.5]) for (let r = R - 2; r <= R + 10; r++) {
    const u = Math.round(dx * r - dy * side), v = Math.round(dy * r + dx * side);
    const t = rawTile(c, u, v);
    if (t >= 0 && c.raw.walkable(t)) s += t === 1 ? 1.6 : 1; else if (r > R) break;
  }
  return s;
}

export const DIRS: [number, number][] = [[1, 0], [0, 1], [-1, 0], [0, -1]];

/** A ring of walls (`nv` vertices round radius R, wobbled) with the gate gaps left open. */
export function ringWall(c: Ctx, R: number, nv: number, wob: number, rot: number, gates: [number, number][], gateHalf: number,
  wallH: number, thick: number, pat: number, roof: number, split: number) {
  const pts: [number, number][] = [];
  for (let k = 0; k < nv; k++) {
    const a = rot + k / nv * Math.PI * 2;
    const rr = R * (1 + wob * (Math.sin(3 * a + c.h % 7) * 0.6 + Math.sin(5 * a + (c.h >>> 3) % 5) * 0.4));
    pts.push([Math.cos(a) * rr, Math.sin(a) * rr]);
  }
  const inGate = (u: number, v: number) => gates.some(([dx, dy]) => {
    const along = u * dx + v * dy, across = -u * dy + v * dx;
    return along > 0 && Math.abs(across) < gateHalf + thick * 0.5;
  });
  for (let k = 0; k < nv; k++) {
    const [ax, ay] = pts[k], [bx, by] = pts[(k + 1) % nv];
    for (let s = 0; s < split; s++) {
      const t0 = s / split, t1 = (s + 1) / split;
      const x0 = ax + (bx - ax) * t0, y0 = ay + (by - ay) * t0, x1 = ax + (bx - ax) * t1, y1 = ay + (by - ay) * t1;
      // Cut round a gate: march the segment in short pieces and keep the runs outside the gap.
      const L = Math.hypot(x1 - x0, y1 - y0), n = Math.max(1, Math.ceil(L / 0.5));
      let run = -1;
      for (let m = 0; m <= n; m++) {
        const tm = m / n, u = x0 + (x1 - x0) * tm, v = y0 + (y1 - y0) * tm;
        const open = m === n || inGate(u, v);
        if (!open && run < 0) run = m;
        if ((open || m === n) && run >= 0) {
          const end = open ? m - 1 : m;
          if (end > run) {
            const ua = x0 + (x1 - x0) * run / n, va = y0 + (y1 - y0) * run / n, ub = x0 + (x1 - x0) * end / n, vb = y0 + (y1 - y0) * end / n;
            const mx = (ua + ub) / 2, my = (va + vb) / 2, len = Math.hypot(ub - ua, vb - va);
            const e = box(mx, my, ub - ua, vb - va, len / 2 + 0.35, thick / 2, wallH, roof, 0, C_STONE, C_STONE_TOP, pat, ihash(c.h, k, s * 31 + run));
            // The merlons stand on the outer side.
            e.side = (-mx * e.ay + my * e.ax) >= 0 ? 1 : -1;
            if (pat === W_WOOD) { e.wall = C_WOOD; e.roof = SPIKES; }
            place(c, e, 3.2);
          }
          run = -1;
        }
      }
    }
  }
  return pts;
}

/** Do two elements' footprints (cylinders as boxes) come within `gap` of each other? (separating axes) */
export function overlap(a: Elem, b: Elem, gap: number) {
  const dx = b.cx - a.cx, dy = b.cy - a.cy;
  if (Math.hypot(dx, dy) > a.bound + b.bound + gap) return false;
  for (const [ux, uy] of [[a.ax, a.ay], [-a.ay, a.ax], [b.ax, b.ay], [-b.ay, b.ax]]) {
    const ra = a.hl * Math.abs(a.ax * ux + a.ay * uy) + a.hw * Math.abs(-a.ay * ux + a.ax * uy);
    const rb = b.hl * Math.abs(b.ax * ux + b.ay * uy) + b.hw * Math.abs(-b.ay * ux + b.ax * uy);
    if (Math.abs(dx * ux + dy * uy) > ra + rb + gap) return false;
  }
  return true;
}

/** Steepest step the party takes (path.ts STEP_Q: gen.ts SLOPE_MAX 1.15 in quarter tiles), straight and diagonal. */
const STEP_Q = 1.15 * 4 + 1, STEP_QD = 1.15 * 4 * Math.SQRT2 + 1;
/**
 * Pockets: walkable ground the walls and houses shut in (a nook between a house and the palisade).
 * Flooded from the raster's edge the way the party walks (8 neighbours, no corner cutting, no step
 * steeper than SLOPE_MAX); what is walkable but never reached is filled, so nothing open is cut off.
 */
/**
 * Walkable cells the flood from the raster's edge cannot reach become solid (no one is shut in). If the
 * place's own spot (cell `spot`) is shut in, its pocket is left open and returned (the caller opens it up).
 */
function fillPockets(c: Ctx, spot = -1): number[] | null {
  const S = c.S, n = S * S, ext = c.ext, seen = new Uint8Array(n), open = new Uint8Array(n), alt = new Float32Array(n);
  for (let k = 0; k < n; k++) {
    const u = k % S - ext, v = Math.floor(k / S) - ext, code = c.code[k], t = rawTile(c, u, v);
    open[k] = code === CODE_SOLID ? 0 : t >= 0 && (c.raw.walkable(t) || (code === CODE_STREET && t === c.raw.river)) ? 1 : 0;
    alt[k] = altAt(c, u, v) * 4;
  }
  const q: number[] = [];
  for (let k = 0; k < n; k++) {
    const x = k % S, y = Math.floor(k / S);
    if ((x === 0 || y === 0 || x === S - 1 || y === S - 1) && open[k]) { seen[k] = 1; q.push(k); }
  }
  for (let h = 0; h < q.length; h++) {
    const k = q[h], x = k % S, y = Math.floor(k / S);
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= S || ny >= S) continue;
      const m = ny * S + nx;
      if (seen[m] || !open[m]) continue;
      if (dx && dy && (!open[y * S + nx] || !open[ny * S + x])) continue;
      if (Math.abs(alt[m] - alt[k]) > (dx && dy ? STEP_QD : STEP_Q)) continue;
      seen[m] = 1; q.push(m);
    }
  }
  if (spot >= 0 && spot < n && open[spot] && !seen[spot]) {
    // The spot's pocket (same moves as the flood), for the caller to open up.
    const pk = [spot], inPk = new Uint8Array(n);
    inPk[spot] = 1;
    for (let h = 0; h < pk.length; h++) {
      const k = pk[h], x = k % S, y = Math.floor(k / S);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= S || ny >= S) continue;
        const m = ny * S + nx;
        if (inPk[m] || !open[m]) continue;
        if (dx && dy && (!open[y * S + nx] || !open[ny * S + x])) continue;
        if (Math.abs(alt[m] - alt[k]) > (dx && dy ? STEP_QD : STEP_Q)) continue;
        inPk[m] = 1; pk.push(m);
      }
    }
    // Other pockets are filled as usual; the spot's is left open (if it cannot be opened up, better a
    // shut-in square than a wall on the place: rescueParty and the walk planner cope with that).
    for (let k = 0; k < n; k++) if (open[k] && !seen[k] && !inPk[k] && rawTile(c, k % S - ext, Math.floor(k / S) - ext) >= 0 && c.raw.walkable(rawTile(c, k % S - ext, Math.floor(k / S) - ext))) c.code[k] = CODE_SOLID;
    return pk;
  }
  for (let k = 0; k < n; k++) if (open[k] && !seen[k] && rawTile(c, k % S - ext, Math.floor(k / S) - ext) >= 0 && c.raw.walkable(rawTile(c, k % S - ext, Math.floor(k / S) - ext))) c.code[k] = CODE_SOLID;
  return null;
}

export function wallPiece(c: Ctx, x0: number, y0: number, x1: number, y1: number, wallH: number, thick: number, ruined: boolean, hs: number) {
  const mx = (x0 + x1) / 2, my = (y0 + y1) / 2, len = Math.hypot(x1 - x0, y1 - y0);
  if (len < 0.8) return;
  const e = box(mx, my, x1 - x0, y1 - y0, len / 2 + 0.4, thick / 2, wallH, ruined ? RUIN : WALLTOP, 0, C_STONE, C_STONE_TOP, W_STONE, hs);
  e.side = (-mx * e.ay + my * e.ax) >= 0 ? 1 : -1;
  // Where the land is too steep for one piece, two shorter ones, each at its own height: the wall follows the land.
  if (!place(c, e, 4) && len > 2.6) {
    const hx = (x0 + x1) / 2, hy = (y0 + y1) / 2;
    wallPiece(c, x0, y0, hx, hy, wallH, thick, ruined, ihash(hs, 1, 0x3a1));
    wallPiece(c, hx, hy, x1, y1, wallH, thick, ruined, ihash(hs, 2, 0x3a1));
  }
}

// ---- landmarks (Todd 2026-12-20: "I want each landmark to be 3D and to be generated so that it's unique") ----
/**
 * A landmark's layout: landmark3d.ts builds it from its look. Core pieces always stand, on one common
 * ground level (the lowest under them, so an arch's span meets both its pillars); outlying pieces only
 * on open, walkable ground clear of other places' spots, each on its own ground.
 */
function landmarkLayout(c: Ctx, look: LandmarkSpec) {
  // Built smaller where its full size would stand on a camp or a spring: that spot stays open.
  const spots = (c.raw.spots?.(c.q.p, LM_EXT * 1.5) ?? []).map(p => localOf(c, p)).filter(o => !!o);
  for (const k of [1, 0.85, 0.7, 0.55, 0.4]) {
    const code = c.code.slice(), n = c.elems.length;
    if (buildLandmarkAt(c, look, k, spots, k === 0.4)) return;
    c.code.set(code); c.elems.length = n;
  }
}
/** landmarkLayout at size k; false if one of its solid core pieces covers one of `spots` (at its `last` size what does is walked on instead). */
function buildLandmarkAt(c: Ctx, look: LandmarkSpec, k: number, spots: { u: number; v: number }[], last: boolean): boolean {
  const core: Elem[] = [];
  const sized = (e: Elem) => {
    if (k !== 1) { e.cx *= k; e.cy *= k; e.hl *= k; e.hw *= k; e.r *= k; e.h *= k; e.rh *= k; e.z0 *= k; e.bound *= k; }
    return e;
  };
  let joinBase = 0;
  const kit: LmKit = {
    box: (cx, cy, ax, ay, hl, hw, h, roof, rh, wall, roofc, pat, side = 0) => box(cx, cy, ax, ay, hl, hw, h, roof, rh, wall, roofc, pat, ihash(c.h, core.length + c.elems.length, 0x1a3), side),
    cyl: (cx, cy, r, h, roof, rh, wall, roofc, pat) => cyl(cx, cy, r, h, roof, rh, wall, roofc, pat, ihash(c.h, core.length + c.elems.length, 0x1a4)),
    core: e => { core.push(e); },
    decor: (e, steep = 2.5) => place(c, sized(e), steep),
    street: (x0, y0, x1, y1, hw) => street(c, x0 * k, y0 * k, x1 * k, y1 * k, Math.max(0.8, hw * k)),
    clear: r => disc(c, 0, 0, r * k, CODE_YARD),
    walkable: (u, v) => walkable(c, Math.round(u * k), Math.round(v * k)),
    ground: (u0, v0, r0) => {
      const u = u0 * k, v = v0 * k, r = r0 * k;
      joinBase = Infinity;
      for (let y = Math.floor(v - r); y <= Math.ceil(v + r); y++) for (let x = Math.floor(u - r); x <= Math.ceil(u + r); x++) joinBase = Math.min(joinBase, altAt(c, x, y));
    },
    join: e => { sized(e).base = joinBase; c.elems.push(e); },
  };
  (look.build ?? buildLandmark)(kit, look);
  core.forEach(sized);
  const over = core.filter(e => !e.open && spots.some(q => covers(e, q.u, q.v, last ? 1.5 : 2.5)));
  if (over.length && !last) return false;
  for (const e of over) e.open = true;
  // The common ground: the lowest under the pieces that stand on it.
  let lo = Infinity;
  for (const e of core) {
    if (e.z0 > 0) continue;
    const b = Math.ceil(e.bound) + 1;
    for (let v = Math.floor(e.cy) - b; v <= Math.ceil(e.cy) + b; v++) for (let u = Math.floor(e.cx) - b; u <= Math.ceil(e.cx) + b; u++) {
      if (Math.abs(u) > c.ext || Math.abs(v) > c.ext || !covers(e, u, v, 0.2)) continue;
      const a = altAt(c, u, v);
      if (a < lo) lo = a;
    }
  }
  if (lo === Infinity) lo = altAt(c, 0, 0);
  let R = 1;
  for (const e of core) {
    e.base = lo;
    c.elems.push(e);
    if (!e.open && e.z0 <= 0) R = Math.max(R, Math.hypot(e.cx, e.cy) + (e.shape === CYL ? e.r : Math.min(e.hl, e.hw)));
  }
  c.lmR = Math.min(R, LM_EXT - 2);
  return true;
}

/** A landmark's colour table (same slots as the towns'), from its look. */
function landmarkColours(s: LandmarkSpec): Float32Array {
  const t = new Float32Array(SLOTS * 3), b = BIOMES[s.palette] ?? BIOMES[0];
  const set = (k: number, c: number[]) => { t[k * 3] = c[0]; t[k * 3 + 1] = c[1]; t[k * 3 + 2] = c[2]; };
  const sc = (c: number[], k: number, add = 0) => c.map(v => Math.max(0, Math.min(255, v * k + add)));
  const a = s.accent, glow = s.glowK > 0 ? s.glow : [255, 214, 110];
  set(C_STONE, s.stone); set(C_STONE_TOP, sc(s.stone, 1.08));
  set(C_PLASTER, [236, 228, 210]); set(C_PLASTER2, [226, 214, 190]); set(C_PLASTER3, [220, 220, 214]); set(C_TIMBER, [92, 62, 42]);
  set(C_ROOF, a); set(C_ROOF2, [150, 84, 62]); set(C_ROOF3, sc(a, 0.8)); set(C_TOWER_ROOF, a);
  set(C_WOOD, [128, 92, 58]); set(C_GLASS, glow); set(C_DOOR, [74, 54, 42]); set(C_LIGHT, [238, 232, 220]); set(C_BANNER, a);
  set(C_LEAF, s.archetype === 'ancient-tree' ? a : s.archetype === 'sunken-shrine' ? [52, 118, 92] : [72, 132, 70]);
  set(C_BARK, [92 + s.variant * 7, 66 + s.variant * 2, 46]);
  set(C_CRYSTAL, a);
  set(C_GLOW, glow);
  set(C_ROCK, s.archetype === 'smoking-altar' ? [64, 54, 62] : b.rock ?? b.path.map(v => Math.round(v * 0.45 + 60)));
  set(C_GOLD, [218, 180, 74]);
  set(C_WATER, b.shallow ?? b.water);
  set(C_FIG, s.variant % 2 && s.archetype === 'statue' ? [104, 150, 128] : sc(s.stone, 0.92, 10));
  set(C_SNOW, [236, 242, 252]);
  set(C_DEEP, s.archetype === 'ice-monolith' ? [48, 74, 122] : s.archetype === 'smoking-altar' ? [122, 112, 120] : [46, 92, 128]);
  set(C_MOSS, s.family === 'forest' ? [74, 122, 58] : [96, 128, 70]);
  set(C_DYED, [[196, 54, 58], [64, 98, 180], [132, 72, 160], [46, 132, 112]][s.variant % 4]);
  set(C_ARCANE, glow); set(C_ARCROOF, sc(a, 0.6));
  for (const [k, c] of Object.entries(s.tint ?? {})) set(+k, c);
  return t;
}

// ---- stamping -------------------------------------------------------------------------------------
/** The raster code of structure s at face tile (i, j) (CODE_NONE off its raster or another face). */
export function codeAt(s: Structure, face: number, i: number, j: number) {
  if (face !== s.face) return CODE_NONE;
  const x = i - s.i + s.ext, y = j - s.j + s.ext, S = 2 * s.ext + 1;
  if (x < 0 || y < 0 || x >= S || y >= S) return CODE_NONE;
  return s.code[y * S + x];
}

/** Tile codes (gen.ts Tile) the stamp needs, passed in to keep this module free of gen.ts. */
export interface StampTiles { Wall: number; Road: number; Bridge: number; Ground: number; River: number; Forest: number; walkable(t: number): boolean }
/** What a structure does to raw tile t under raster code `code`. */
export function stamp(code: number, t: number, T: StampTiles): number {
  if (code === CODE_NONE) return t;
  if (code === CODE_SOLID) return T.walkable(t) ? T.Wall : t;
  if (code === CODE_STREET) return t === T.River ? T.Bridge : T.walkable(t) ? T.Road : t;
  return t === T.Forest ? T.Ground : t;
}

/** Distance (tiles) from a surface point to a place within which its structure may stand. */
export const STRUCT_REACH = MAX_EXT * 1.5;
export const structReachRad = STRUCT_REACH / RADIUS;
