// Region palettes for the 16-bit overworld. Original colour work; index order is part of the game contract.
import { CLIMES } from './content';

export interface Biome {
  name: string;
  turf: [number, number, number];
  path: [number, number, number];
  water: [number, number, number];
  /** Sky gradient: top, mid, horizon. */
  sky: [string, string, string];
  /** Far-mountain colours: back ridge, front ridge. */
  ridge: [string, string];
  flora: 'round' | 'pine' | 'cactus' | 'reed' | 'snowpine' | 'deadtree' | 'coral' | 'spire' | 'crystal' | 'veil' | 'jungle';
  /** Colour the ground fades toward near the horizon. */
  fog: [number, number, number];
  // Climates (Todd 2026-12-14: "make sure we have all the climates of the Earth"): optional overrides
  // of the ground colours ground3d.ts derives from turf, path and water.
  /** Bare rock (mountains, cliffs, butte and canyon walls); default: the path greyed. */
  rock?: [number, number, number];
  /** Sandstone strata of rock faces, bottom to top, repeating (canyon walls, red rock buttes). */
  strata?: [number, number, number][];
  /** Beach and shore sand; default: the path bleached. */
  sand?: [number, number, number];
  /** Shallow water and open sea; default: the water lightened toward sand and darkened toward navy. */
  shallow?: [number, number, number];
  deep?: [number, number, number];
  /** Frozen water: lakes, shallows and sea drawn as ice and floes. */
  ice?: boolean;
}

export const BIOMES: Biome[] = [
  {
    name: 'Sunpetal Downs',
    turf: [104, 172, 84], path: [204, 172, 112], water: [72, 148, 196],
    sky: ['#4f86dc', '#8cc4f4', '#e2f4f2'], ridge: ['#86a8d0', '#5f9488'],
    flora: 'round', fog: [204, 230, 214],
  },
  {
    name: 'Briarwood',
    turf: [50, 112, 72], path: [140, 108, 72], water: [48, 102, 110],
    sky: ['#24506a', '#4f8a86', '#b8d6a8'], ridge: ['#3e6a64', '#26483e'],
    flora: 'pine', fog: [122, 164, 132],
  },
  {
    name: 'Amber Dunes',
    turf: [216, 172, 98], path: [178, 126, 74], water: [72, 164, 172],
    sky: ['#3a76d0', '#8cbee8', '#f8dea8'], ridge: ['#cc9a6c', '#a8704c'],
    flora: 'cactus', fog: [242, 218, 166],
  },
  {
    name: 'Moonfen',
    turf: [70, 98, 84], path: [108, 94, 80], water: [50, 72, 94],
    sky: ['#1c1a44', '#5a3c76', '#d48a78'], ridge: ['#4c3c66', '#2c3446'],
    flora: 'reed', fog: [114, 106, 130],
  },
  {
    name: 'Rimecrest',
    turf: [214, 228, 238], path: [166, 180, 200], water: [92, 148, 200],
    sky: ['#4468be', '#9abce6', '#f0f6fa'], ridge: ['#9cb0d4', '#d0dcee'],
    flora: 'snowpine', fog: [228, 236, 246],
    // Polar ice (climates): frozen lakes and pack ice on the polar seas.
    shallow: [206, 228, 240], deep: [52, 92, 132], ice: true,
  },
  {
    name: 'Ember Ruins',
    // Ash and basalt (2026-12-12, lava fields): the lava itself is Tile.Lava (ground3d.ts), so its
    // water is a murky, ashen grey-green and never passes for lava.
    turf: [74, 62, 62], path: [122, 92, 78], water: [82, 98, 92],
    sky: ['#26121e', '#7a2c28', '#e8783a'], ridge: ['#4c2a2e', '#2c1a1e'],
    flora: 'deadtree', fog: [152, 98, 82],
  },
  {
    name: 'Glasscoral Shoals',
    turf: [122, 198, 170], path: [230, 216, 172], water: [38, 160, 180],
    sky: ['#2a86b8', '#78d0da', '#e8f8ec'], ridge: ['#5cacb4', '#3a8a92'],
    flora: 'coral', fog: [194, 234, 224],
    // Tropical shores (climates): white-gold beaches, turquoise shallows over sand, deep blue beyond.
    sand: [244, 228, 178], shallow: [72, 212, 204], deep: [22, 92, 168],
  },
  {
    name: 'Skyspire Steppe',
    turf: [142, 140, 94], path: [180, 152, 114], water: [96, 112, 174],
    sky: ['#2a2258', '#7a589e', '#f2aa8c'], ridge: ['#6c5a90', '#4a3e6a'],
    flora: 'spire', fog: [188, 162, 172],
  },
  {
    name: 'Starfall Crater',
    turf: [76, 52, 94], path: [130, 96, 132], water: [196, 92, 206],
    sky: ['#100828', '#4a1c5e', '#c84c9c'], ridge: ['#5c2a70', '#38184a'],
    flora: 'crystal', fog: [152, 102, 164],
  },
  {
    name: 'The Veilward Rim',
    turf: [36, 50, 64], path: [72, 78, 98], water: [40, 184, 162],
    sky: ['#04060e', '#12304a', '#3ccaa2'], ridge: ['#1c2a42', '#0c1622'],
    flora: 'veil', fog: [60, 94, 106],
  },
  // ---- climates (Todd 2026-12-14): looks of their own, each with a monster family above (FAMILY) ----
  {
    name: 'Emerald Jungle',
    // Hot and wet: deep, lush green under a humid, hazy sky; brown-green rivers.
    turf: [44, 126, 56], path: [122, 92, 58], water: [56, 122, 104],
    sky: ['#3a7aa6', '#86bfb4', '#d6ecc8'], ridge: ['#3c7c58', '#22583c'],
    flora: 'jungle', fog: [156, 196, 160],
  },
  {
    name: 'Redstone Mesas',
    // Sedona / Monument Valley: red earth, red sandstone buttes with paler bands.
    turf: [192, 110, 70], path: [216, 156, 106], water: [70, 150, 172],
    sky: ['#2c6ccc', '#7cb6ec', '#f4d0a4'], ridge: ['#c4643c', '#8e3c26'],
    flora: 'cactus', fog: [236, 184, 146],
    rock: [176, 76, 46], sand: [222, 150, 100],
    strata: [[150, 58, 36], [186, 84, 50], [204, 106, 64], [176, 72, 44], [222, 150, 104], [190, 92, 56]],
  },
  {
    name: 'Sunscar Canyons',
    // The Grand Canyon: a high, dry plateau of tan scrub cut by deep canyons of red, orange and cream strata.
    turf: [176, 140, 92], path: [204, 166, 118], water: [64, 142, 118],
    sky: ['#3070c8', '#86bae8', '#f2dcb2'], ridge: ['#b8704c', '#8c4c36'],
    flora: 'cactus', fog: [228, 196, 160],
    rock: [188, 104, 64], sand: [214, 170, 120],
    strata: [[132, 78, 60], [176, 92, 58], [214, 132, 78], [236, 204, 158], [196, 104, 62], [224, 168, 112], [168, 84, 54], [240, 214, 170]],
  },
  {
    name: 'Frostpeak Range',
    // Snowy high mountains (the Rockies): alpine meadow and conifers below grey granite and snowcaps.
    turf: [86, 128, 92], path: [150, 142, 128], water: [78, 140, 192],
    sky: ['#3468c4', '#90bcec', '#eef6fc'], ridge: ['#8ea6cc', '#e6eef8'],
    flora: 'pine', fog: [206, 222, 238],
    rock: [124, 126, 136],
  },
  {
    name: 'Greyshingle Coast',
    // Cold coasts and seas: grey shingle beaches, dark grey-green turf, slate water.
    turf: [98, 124, 104], path: [148, 146, 138], water: [70, 104, 126],
    sky: ['#56718e', '#98adc0', '#dce4e8'], ridge: ['#7a8a9a', '#58687a'],
    flora: 'pine', fog: [186, 198, 206],
    rock: [104, 108, 112], sand: [158, 156, 148], shallow: [96, 132, 146], deep: [40, 66, 90],
  },
];

/**
 * Monster family (content.ts REGIONS, the bestiary's home) of each palette: the ten 1.0 palettes are
 * their own family; each climate look is a variant of one (its region keeps that family's monsters,
 * guardian, quests, castles and dungeons): jungle -> Briarwood, red rock -> Amber Dunes, canyons ->
 * Skyspire Steppe, snowy peaks -> Starfall Crater, cold coast -> Glasscoral Shoals.
 */
export const FAMILY: readonly number[] = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, ...CLIMES.map(c => c.family)];
/** The monster family (0..9) of a palette (any out-of-range palette: the meadows). */
export const familyOf = (pal: number) => FAMILY[pal] ?? 0;
