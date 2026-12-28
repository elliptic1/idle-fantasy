// Enemies by altitude and water (design §2.5.2). Pure: the World passes in the altitude, snow line and
// local wetness under the spawn point; tests check that each species keeps to its band.

export interface Species { name: string; archetype: number; hue: number; min: number }

/** Mountain species with their minimum normalised altitude (altitude / ALT_MAX). Frost Wolves need snow. */
export const MOUNTAIN: Species[] = [
  { name: 'Harpy', archetype: 5, hue: 30, min: 0.30 },
  { name: 'Rock Golem', archetype: 9, hue: 35, min: 0.40 },
  { name: 'Mountain Troll', archetype: 9, hue: 95, min: 0.45 },
  { name: 'Frost Wolf', archetype: 3, hue: 200, min: 0.40 },   // t403u: was 'Yeti' (a Shadow Wolf of the snows)
  { name: 'Griffon', archetype: 15, hue: 42, min: 0.55 },
  { name: 'Wyvern', archetype: 15, hue: 130, min: 0.62 },
];
/** Water species with the local wetness they need (Bog Wraiths need marsh). */
export const WATERSIDE: Species[] = [
  { name: 'Giant Frog', archetype: 0, hue: 110, min: 0.15 },
  { name: 'Lizardfolk', archetype: 8, hue: 140, min: 0.20 },
  { name: 'Shore Crab', archetype: 7, hue: 12, min: 0.25 },
  { name: 'Water Serpent', archetype: 6, hue: 195, min: 0.40 },
  { name: 'Bog Wraith', archetype: 2, hue: 160, min: 0.20 },
];
/** Rare elders of the high peaks (walkable ground this high is scarce): size 2, a guaranteed top-tier drop. */
export const ELDER_MIN = 0.65;
export const ELDERS: Species[] = [
  { name: 'Elder Wyvern', archetype: 15, hue: 0, min: ELDER_MIN },
  { name: 'Storm Griffon', archetype: 15, hue: 220, min: ELDER_MIN },
  { name: 'Frost Titan', archetype: 9, hue: 190, min: ELDER_MIN },
];
export const ELDER_CHANCE = 0.04;

export interface FaunaInput {
  /** Normalised altitude 0..1 (altitude / ALT_MAX). */
  a: number;
  /** Above the local snow line. */
  snow: boolean;
  /** Share of water, river and marsh tiles near the spawn (0..1), and of marsh alone. */
  wet: number;
  marsh: number;
  /** The encounter starts in inland water, so use waterside fauna directly. */
  freshwater?: boolean;
}
export type FaunaPick = { kind: 'mountain' | 'water' | 'elder'; species: Species } | { kind: 'biome' };

const smooth = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const mountainWeight = (a: number) => smooth(0.25, 0.55, a);
export const waterWeight = (wet: number, a: number) => Math.min(1, 0.7 * wet) * (1 - smooth(0.2, 0.4, a));

export const eligibleMountain = (s: Species, i: FaunaInput) => i.a >= s.min && (s.name !== 'Frost Wolf' || i.snow);
export const eligibleWater = (s: Species, i: FaunaInput) => s.name === 'Bog Wraith' ? i.marsh >= s.min : i.wet >= s.min;

/** Who appears, from three independent rolls in 0..1: elder, roster and species. Blends gradually with altitude and wetness. */
export function pickFauna(i: FaunaInput, rElder: number, rRoster: number, rSpecies: number): FaunaPick {
  if (i.freshwater) {
    const bank = WATERSIDE.filter(s => eligibleWater(s, i));
    // Even a narrow stream supports frogs when the surrounding ground is mostly dry.
    const species = bank[Math.floor(rSpecies * bank.length) % bank.length] ?? WATERSIDE[0];
    return { kind: 'water', species };
  }
  if (i.a >= ELDER_MIN && rElder < ELDER_CHANCE) return { kind: 'elder', species: ELDERS[Math.floor(rSpecies * ELDERS.length) % ELDERS.length] };
  const wm = mountainWeight(i.a);
  if (rRoster < wm) {
    const list = MOUNTAIN.filter(s => eligibleMountain(s, i));
    if (list.length) return { kind: 'mountain', species: list[Math.floor(rSpecies * list.length) % list.length] };
    return { kind: 'biome' };
  }
  const ww = waterWeight(i.wet, i.a);
  if (rRoster < wm + (1 - wm) * ww) {
    const list = WATERSIDE.filter(s => eligibleWater(s, i));
    if (list.length) return { kind: 'water', species: list[Math.floor(rSpecies * list.length) % list.length] };
  }
  return { kind: 'biome' };
}
