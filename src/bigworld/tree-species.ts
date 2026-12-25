// Tree variety (Todd 2026-12-13: "Let's get some different looking trees. There's lots of different
// kinds of trees in the world."). Which species grows on a tree's tile: a pure function of the world
// seed, the tile (face, i, j), its biome palette and what is around it (water, rock, snow, meadow
// flowers, dark places, towns). Chart.rebuild lays it out once with the props (flora.ts), never per
// frame, so a tree is the same species for every save, after every reload and however the chart is cut
// (its neighbourhood is read from the chart, and only trees near the chart's middle are ever drawn).
//
// Species by where they grow:
//   temperate (Sunpetal Downs, Briarwood): oak, maple, autumn maple (in patches), birch; blossom
//     (cherry) trees in Sunpetal meadows, most of all among flowers; willows by the water;
//   forest, hills, mountains: pine, fir, spruce (conifers grow wherever rock and mountain are near);
//   snow (Rimecrest, or snowfields beside a tree): snow-capped fir and spruce;
//   coast and beaches: palms (sand palms are always palms);
//   swamps (Moonfen): willow, bald cypress, mangrove (on the water's edge), twisted trees;
//   deserts (Amber Dunes): saguaro, joshua trees, the odd palm at an oasis;
//   near dungeons, lairs, caves, ruins and volcanoes: twisted and dead trees take over;
//   rare: an ancient giant (only an old-growth tree, far from any place).
// Only the sprite changes: the prop kind, size class, footprint and so collision and pathing are as before.
import { Tile } from './gen';
import { ihash, vnoise3 } from './noise';

export type Species = 'oak' | 'birch' | 'fir' | 'snowfir' | 'willow' | 'cypress' | 'dead' | 'palm' | 'glow' | 'saguaro' | 'shard'
  | 'maple' | 'autumn' | 'pine' | 'spruce' | 'snowspruce' | 'blossom' | 'twisted' | 'mangrove' | 'joshua' | 'ancient'
  // Climates (2026-12-14): the jungle's giant emergent trees and its big-leaved understory.
  | 'kapok' | 'banana';

/** Every species, in a fixed order: Chart.tspec stores an index into this list (0 = none chosen). */
export const SPECIES_LIST: readonly Species[] = ['oak', 'birch', 'fir', 'snowfir', 'willow', 'cypress', 'dead', 'palm', 'glow', 'saguaro', 'shard',
  'maple', 'autumn', 'pine', 'spruce', 'snowspruce', 'blossom', 'twisted', 'mangrove', 'joshua', 'ancient', 'kapok', 'banana'];
export const speciesCode = (sp: Species) => SPECIES_LIST.indexOf(sp) + 1;
export const speciesOfCode = (c: number): Species | null => c > 0 && c <= SPECIES_LIST.length ? SPECIES_LIST[c - 1] : null;

/** Biome palettes (palettes.ts BIOMES order). */
const PAL = { Sunpetal: 0, Briarwood: 1, Dunes: 2, Moonfen: 3, Rimecrest: 4, Ember: 5, Coral: 6, Skyspire: 7, Starfall: 8, Veil: 9, Jungle: 10, RedRock: 11, Canyon: 12, Alpine: 13, ColdCoast: 14 } as const;

/** Typical species mix per biome flora (palettes.ts Biome.flora): the battle backdrop ring and the far canopy colours. */
export const SPECIES: Record<string, Species[]> = {
  round: ['oak', 'maple', 'oak', 'birch', 'blossom', 'autumn'],
  pine: ['fir', 'spruce', 'pine', 'oak', 'maple', 'autumn'],
  snowpine: ['snowfir', 'snowspruce'],
  reed: ['willow', 'cypress', 'mangrove', 'twisted'],
  deadtree: ['dead', 'twisted'],
  coral: ['palm'],
  spire: ['pine', 'cypress', 'spruce', 'oak'],
  crystal: ['shard', 'fir', 'spruce'],
  veil: ['glow', 'glow', 'twisted'],
  cactus: ['saguaro', 'joshua'],
  jungle: ['kapok', 'banana', 'kapok', 'palm', 'mangrove'],
};

/** A species from a biome's typical mix (the battle backdrop ring, which has no tile neighbourhood). */
export function speciesFor(flora: string, look: number): Species {
  const list = SPECIES[flora] ?? SPECIES.round;
  return list[look % list.length];
}

/** What a tree's tile and its surroundings look like (all read from the chart, see flora.ts). */
export interface TreeSite {
  seed: number;
  face: number; i: number; j: number;
  /** Biome palette of the tile (palettes.ts BIOMES index). */
  pal: number;
  /** The tile itself (gen.ts Tile). */
  tile: number;
  /** flora.ts Prop: Tree or Palm. */
  prop: 'tree' | 'palm';
  /** Size class (trees.ts TreeSize). */
  size: number;
  /** Water tiles (sea, shallows, river, ford, marsh) within 2 tiles. */
  water: number;
  /** Mountain and cliff tiles within 3 tiles. */
  rock: number;
  /** Snow tiles within 2 tiles. */
  snow: number;
  /** Flower meadow tiles within 1 tile. */
  flowers: number;
  /** 0..1: how close a dungeon, lair, cave, ruin or volcano is (1 at its door, 0 from 14 tiles off). */
  gloom: number;
  /**
   * Tiles to the nearest town, castle, shrine or other place that is not a dark one (Infinity if none
   * near). Dark places count through gloom (no ancient giant within GLOOM_R of one either).
   */
  place: number;
}

/** A weighted pick: entries [species, weight]; u in [0, 1). */
function pick(u: number, opts: [Species, number][]): Species {
  let sum = 0;
  for (const [, w] of opts) sum += w;
  let x = u * sum;
  for (const [sp, w] of opts) { if (x < w) return sp; x -= w; }
  return opts[opts.length - 1][0];
}

/** Gloom radius (tiles) around dark places. */
export const GLOOM_R = 14;
/** Ancient giants keep this far from any place, so their crowns never stand over town or castle art. */
export const ANCIENT_CLEAR = 12;
/** Near towns, castles and other places (tiles): only tidy species (no twisted or dead trees by the gate). */
export const TIDY_R = 6;

/**
 * The species of the tree on a tile. Pure: the same site always gives the same species.
 * A low-frequency noise term makes neighbouring trees of a grove mostly share a species (patches of
 * autumn maples, a stand of birches) with the per-tile hash mixing in the odd different one.
 */
export function pickSpecies(s: TreeSite): Species {
  const fz = s.face * 977.3;
  const h = ihash(s.seed ^ 0x7a3e, s.i + s.face * 8192, s.j);
  const hu = (h & 0xffff) / 65536, hv = ((h >>> 16) & 0xffff) / 65536;
  // Species patches about ten tiles across (cells with wobbly, noise-warped edges): most trees take
  // their patch's pick, a third their own. Both are uniform, so every species gets its weighted share.
  const wx = s.i + 7 * vnoise3(s.seed ^ 0x51ec, s.i / 11, s.j / 11, fz), wy = s.j + 7 * vnoise3(s.seed ^ 0x51ed, s.i / 11, s.j / 11, fz + 3);
  const pu = (ihash(s.seed ^ 0x9a7c, Math.floor(wx / 9) + s.face * 4096, Math.floor(wy / 9)) & 0xffff) / 65536;
  const u = (ihash(s.seed ^ 0x3c1d, s.i + s.face * 8192, s.j) & 0xffff) / 65536 < 0.66 ? pu : hu;
  // Autumn stands: their own, larger patches.
  const fall = vnoise3(s.seed ^ 0xa07, s.i / 23, s.j / 23, fz + 7);
  const tidy = s.place < TIDY_R;

  // Sand palms stay palms (beaches, oases, coral isles), except a cactus desert's open sand and the
  // sands of biomes no palm would grow in (a snowy shore grows snow-capped conifers).
  if (s.prop === 'palm') {
    switch (s.pal) {
      case PAL.Dunes: case PAL.RedRock: case PAL.Canyon: return s.water === 0 ? (hv < 0.6 ? 'saguaro' : 'joshua') : 'palm';
      case PAL.Alpine: case PAL.ColdCoast: return hv < 0.5 ? 'spruce' : 'pine';
      case PAL.Rimecrest: return hv < 0.5 ? 'snowfir' : 'snowspruce';
      case PAL.Ember: return 'dead';
      case PAL.Veil: return 'glow';
      case PAL.Starfall: return 'shard';
      default: return 'palm';
    }
  }

  // A rare ancient giant: old growth only, well away from every place, in the green biomes.
  if (s.size >= 3 && s.place >= ANCIENT_CLEAR && s.gloom === 0 && s.snow === 0
    && (s.pal === PAL.Sunpetal || s.pal === PAL.Briarwood || s.pal === PAL.Moonfen || s.pal === PAL.Veil || s.pal === PAL.Skyspire)
    && (ihash(s.seed ^ 0xa9c1e, s.i + s.face * 8192, s.j) % 1000) < 22) return 'ancient';

  // Dark places: twisted and dead trees take over toward the door.
  if (!tidy && s.gloom > 0 && hv < s.gloom * 0.85) {
    if (s.pal === PAL.Rimecrest || s.snow > 0) return hv < s.gloom * 0.4 ? 'dead' : 'snowfir';
    return hv < s.gloom * 0.35 ? 'dead' : 'twisted';
  }

  // Snow beside the tree, or a snow biome: snow-capped conifers.
  if (s.pal === PAL.Rimecrest || s.snow >= 2) return pick(u, [['snowfir', 1], ['snowspruce', 1]]);

  // Mountains and cliffs near: conifers on the high ground.
  const highland = s.rock >= 3 || s.pal === PAL.Skyspire;
  const wet = s.water >= 2;

  switch (s.pal) {
    case PAL.Sunpetal: {
      if (wet && hv < 0.55) return 'willow';
      if (highland && hv < 0.5) return pick(u, [['pine', 1], ['spruce', 1]]);
      const bloom = s.flowers > 0 ? 3.5 : 0.9;
      const autumn = fall > 0.6 ? 3 : 0.3;
      return pick(u, [['oak', 2.2], ['maple', 1.6], ['autumn', autumn], ['birch', 1], ['blossom', bloom]]);
    }
    case PAL.Briarwood: {
      if (wet && hv < 0.4) return 'willow';
      const autumn = fall > 0.58 ? 2.4 : 0.2;
      if (highland) return pick(u, [['fir', 1.4], ['spruce', 1.4], ['pine', 1.2], ['autumn', autumn * 0.4]]);
      return pick(u, [['fir', 1.6], ['spruce', 1.2], ['pine', 1], ['oak', 1], ['maple', 0.7], ['birch', 0.6], ['autumn', autumn]]);
    }
    case PAL.Dunes: return wet ? (hv < 0.6 ? 'palm' : 'saguaro') : pick(u, [['saguaro', 1.3], ['joshua', 1], ['dead', 0.12]]);
    case PAL.Moonfen: {
      if (s.water >= 3 && hv < 0.55) return 'mangrove';
      if (tidy) return pick(u, [['willow', 1.4], ['cypress', 1]]);
      return pick(u, [['willow', 1.3], ['cypress', 1.2], ['twisted', 0.8], ['mangrove', s.water > 0 ? 0.8 : 0.15], ['dead', 0.2]]);
    }
    case PAL.Ember: return tidy ? 'dead' : pick(u, [['dead', 1.4], ['twisted', 1]]);
    case PAL.Coral: return wet ? 'palm' : pick(u, [['palm', 2], ['cypress', 0.4], ['oak', 0.4]]);
    case PAL.Skyspire: return pick(u, [['pine', 1.4], ['spruce', 1], ['cypress', 0.8], ['oak', highland ? 0.2 : 0.7]]);
    case PAL.Starfall: return pick(u, highland ? [['shard', 1], ['spruce', 1], ['fir', 0.6]] : [['shard', 1.4], ['fir', 0.8], ['spruce', 0.5]]);
    case PAL.Veil: return tidy ? 'glow' : pick(u, [['glow', 2.2], ['twisted', 0.7]]);
    // Climates (2026-12-14). Jungle: giant kapoks over banana and palm understory, mangroves at the water.
    case PAL.Jungle: {
      if (s.water >= 3 && hv < 0.5) return 'mangrove';
      return pick(u, s.size >= 2 ? [['kapok', 2.4], ['palm', 0.6], ['banana', 0.4]] : [['banana', 1.6], ['palm', 1], ['kapok', 0.8]]);
    }
    // Red rock and canyon country: saguaros and joshua trees, the odd juniper-like pine on the rim.
    case PAL.RedRock: return wet ? 'cypress' : pick(u, [['saguaro', 1.6], ['joshua', 0.9], ['pine', 0.2]]);
    case PAL.Canyon: return wet ? 'cypress' : pick(u, [['pine', 1], ['joshua', 1], ['saguaro', 0.5], ['cypress', 0.5]]);
    // Snowy peaks: dark conifers on the slopes. Cold coasts: spruce and pine, birch on the flats.
    case PAL.Alpine: return pick(u, [['spruce', 1.6], ['fir', 1.4], ['pine', 0.8]]);
    case PAL.ColdCoast: return pick(u, [['spruce', 1.4], ['pine', 1.2], ['birch', 0.6]]);
    default: return pick(u, [['oak', 2], ['maple', 1], ['birch', 1]]);
  }
}

/** Water, rock, snow and flower tiles counted around a tree (TreeSite.water/rock/snow/flowers). */
export const WET_TILE = new Uint8Array(17), ROCK_TILE = new Uint8Array(17);
WET_TILE[Tile.Sea] = WET_TILE[Tile.Shallows] = WET_TILE[Tile.River] = WET_TILE[Tile.Ford] = WET_TILE[Tile.Marsh] = 1;
ROCK_TILE[Tile.Mountain] = ROCK_TILE[Tile.Cliff] = 1;
/** Places whose surroundings grow twisted and dead trees. */
export const DARK_PLACES = new Set(['dungeon', 'lair', 'cave', 'ruins', 'volcano']);
