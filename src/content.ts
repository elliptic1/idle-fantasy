// Original content tables for Idle Fantasy. No names here come from any existing game.

export type Element = 'fire' | 'ice' | 'storm' | 'holy' | 'shadow' | 'earth' | 'slash';

export interface Spell { name: string; level: number; power: number; element: Element }

/**
 * Only 'slash' and 'earth' are physical; every other element is magic. Magic is reserved for magic
 * jobs (the Arcanist here): Warrior, Knight and Rogue learn weapon skills only ("not everybody has
 * everything"). Enforced by tests/core.test.ts.
 */
export const PHYSICAL: readonly Element[] = ['slash', 'earth'];
export const isMagic = (el: Element | null | undefined) => !!el && !PHYSICAL.includes(el);
/** Jobs allowed to cast magic (index into SPELLS). */
export const MAGIC_JOBS: readonly number[] = [3];

/** Weapon skills (Warrior, Knight, Rogue) and spells (Arcanist only) each job learns as heroes level up (on their own, as they earn XP). */
export const SPELLS: Spell[][] = [
  [ // Warrior
    { name: 'Cleave', level: 3, power: 1.8, element: 'slash' },
    { name: 'War Cry', level: 9, power: 2.2, element: 'earth' },
    { name: 'Whirling Edge', level: 18, power: 2.8, element: 'slash' },
    { name: 'Groundbreaker', level: 32, power: 3.6, element: 'earth' },
    { name: 'Titan Breaker', level: 55, power: 4.8, element: 'earth' },
  ],
  [ // Knight
    { name: 'Shield Bash', level: 3, power: 1.7, element: 'earth' },
    { name: 'Lance Rush', level: 9, power: 2.2, element: 'slash' },
    { name: 'Guardian Strike', level: 18, power: 2.7, element: 'earth' },
    { name: 'Bulwark Charge', level: 32, power: 3.5, element: 'earth' },
    { name: 'Lancer’s Charge', level: 55, power: 4.7, element: 'slash' },
  ],
  [ // Rogue
    { name: 'Quickstab', level: 3, power: 1.7, element: 'slash' },
    { name: 'Mug', level: 9, power: 2.3, element: 'slash' },
    { name: 'Viper Flurry', level: 18, power: 2.9, element: 'slash' },
    { name: 'Knife Throw', level: 32, power: 3.6, element: 'slash' },
    { name: 'Thousand Cuts', level: 55, power: 4.9, element: 'slash' },
  ],
  [ // Arcanist
    { name: 'Ember Dart', level: 2, power: 2.0, element: 'fire' },
    { name: 'Frost Needle', level: 7, power: 2.4, element: 'ice' },
    { name: 'Storm Lash', level: 15, power: 3.0, element: 'storm' },
    { name: 'Starfall', level: 28, power: 3.8, element: 'holy' },
    { name: 'Void Bloom', level: 48, power: 5.2, element: 'shadow' },
  ],
];

export interface RegionInfo { name: string; lore: string; roster: number[]; hue: number[]; boss: number; bossName: string }

/** Ten regions around the little planet. Monster archetype indices refer to ARCHETYPES in art.ts. */
export const REGIONS: RegionInfo[] = [
  { name: 'Sunpetal Downs', lore: 'Rolling meadows where the journey begins.', roster: [0, 4, 5, 3], hue: [110, 20, 280, 35], boss: 14, bossName: 'Thornhide Boar' },
  { name: 'Briarwood', lore: 'Old trees that whisper when the wind turns.', roster: [10, 1, 5, 4, 3], hue: [95, 140, 260, 30, 210], boss: 10, bossName: 'Elder Barkwalker' },
  { name: 'Amber Dunes', lore: 'Warm sand hides the bones of a buried road.', roster: [13, 7, 6, 0], hue: [40, 20, 50, 30], boss: 13, bossName: 'Dunestinger Matriarch' },
  { name: 'Moonfen', lore: 'Lantern light drifts over still black water.', roster: [2, 6, 12, 0, 8], hue: [190, 150, 280, 160, 300], boss: 12, bossName: 'Gloom Moth Queen' },
  { name: 'Rimecrest', lore: 'Snowfields that sing under every footstep.', roster: [3, 11, 9, 5], hue: [200, 190, 210, 220], boss: 9, bossName: 'Frostbound Colossus' },
  { name: 'Ember Ruins', lore: 'A fallen city still warm from its last fire.', roster: [2, 8, 9, 15, 1], hue: [15, 0, 25, 10, 35], boss: 15, bossName: 'Cinderwing Drake' },
  { name: 'Glasscoral Shoals', lore: 'Tide pools full of light and sharp edges.', roster: [7, 0, 6, 11, 12], hue: [170, 185, 160, 175, 195], boss: 7, bossName: 'Tidecrown Crab' },
  { name: 'Skyspire Steppe', lore: 'Wind-carved pillars under a violet sky.', roster: [5, 3, 8, 14, 2], hue: [270, 250, 290, 260, 300], boss: 14, bossName: 'Skyhorn Charger' },
  { name: 'Starfall Crater', lore: 'Where a star landed and kept glowing.', roster: [11, 12, 2, 9, 15], hue: [310, 320, 290, 300, 330], boss: 11, bossName: 'Prism Heart' },
  { name: 'The Veilward Rim', lore: 'The edge of the map, where the mist began.', roster: [8, 15, 11, 12, 10, 9], hue: [230, 250, 200, 280, 220, 260], boss: 15, bossName: 'Veil Warden' },
];

export const ADJECTIVES = [
  ['Meadow', 'Dew', 'Clover', 'Sunny'],
  ['Moss', 'Bramble', 'Thorn', 'Bark'],
  ['Dune', 'Amber', 'Scorch', 'Sandy'],
  ['Fen', 'Murk', 'Lantern', 'Bog'],
  ['Rime', 'Frost', 'Snow', 'Glacier'],
  ['Ember', 'Ash', 'Cinder', 'Slag'],
  ['Coral', 'Tide', 'Brine', 'Pearl'],
  ['Gale', 'Spire', 'Dusk', 'Cloud'],
  ['Prism', 'Star', 'Comet', 'Glint'],
  ['Veil', 'Hollow', 'Gloam', 'Aurora'],
  // Climates (2026-12-14), by look (palettes.ts BIOMES 10..14).
  ['Vine', 'Emerald', 'Orchid', 'Rain'],
  ['Red', 'Rust', 'Sunset', 'Ochre'],
  ['Sunscar', 'Echo', 'Deep', 'Stratum'],
  ['Granite', 'Pine', 'Eagle', 'Highfrost'],
  ['Gull', 'Slate', 'Seal', 'Kelp'],
];

/**
 * The climate looks (Todd 2026-12-14: "make sure we have all the climates of the Earth"), palettes.ts
 * BIOMES 10..14. Each is a variant of a 1.0 region (`family`, its REGIONS index): its lands keep that
 * region's monsters, guardian, quests and dungeons, so `guardian` is that family's boss.
 */
export interface Clime { name: string; lore: string; family: number }
export const CLIMES: Clime[] = [
  { name: 'Emerald Jungle', lore: 'Giant trees, hanging vines and a warm green haze.', family: 1 },
  { name: 'Redstone Mesas', lore: 'Red rock towers stand over the desert flats.', family: 2 },
  { name: 'Sunscar Canyons', lore: 'A high, dry plateau split by canyons of banded stone.', family: 7 },
  { name: 'Frostpeak Range', lore: 'Snowy summits above dark pine slopes.', family: 8 },
  { name: 'Greyshingle Coast', lore: 'Cold grey beaches and a slate-coloured sea.', family: 6 },
];
