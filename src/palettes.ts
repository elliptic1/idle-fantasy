// Region palettes for the 16-bit overworld. Original colour work; index order is part of the game contract.

export interface Biome {
  name: string;
  turf: [number, number, number];
  path: [number, number, number];
  water: [number, number, number];
  /** Sky gradient: top, mid, horizon. */
  sky: [string, string, string];
  /** Far-mountain colours: back ridge, front ridge. */
  ridge: [string, string];
  flora: 'round' | 'pine' | 'cactus' | 'reed' | 'snowpine' | 'deadtree' | 'coral' | 'spire' | 'crystal' | 'veil';
  /** Colour the ground fades toward near the horizon. */
  fog: [number, number, number];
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
];
