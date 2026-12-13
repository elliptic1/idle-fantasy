// Monster family weaknesses and "own" elements (docs/jobs-design.md §5). Keyed by the names in
// art.ts ARCHETYPES plus the kraken / ghost specials, so this stays independent of the art code.
import type { Element } from '../content';

const WEAK: Record<string, Element[]> = {
  Slime: ['fire', 'storm'], Beetle: ['fire'], Wisp: ['holy'], Wolf: ['fire'], Mushroom: ['fire'], Bat: ['storm'],
  Serpent: ['ice'], Crab: ['storm'], Imp: ['holy'], Golem: ['storm'], Treant: ['fire'], Crystal: ['earth'],
  Moth: ['fire'], Scorpion: ['ice'], Boar: ['ice'], Drake: ['ice'], kraken: ['storm'], ghost: ['holy'],
};
/** The family's own kind of power, which a Blue Mage copies. */
const OWN: Record<string, Element> = {
  Slime: 'earth', Beetle: 'earth', Wisp: 'storm', Wolf: 'slash', Mushroom: 'shadow', Bat: 'shadow', Serpent: 'ice',
  Crab: 'slash', Imp: 'fire', Golem: 'earth', Treant: 'earth', Crystal: 'holy', Moth: 'shadow', Scorpion: 'slash',
  Boar: 'earth', Drake: 'fire', kraken: 'ice', ghost: 'shadow',
};
/** Geomancer terrain element per biome palette (0-9, palettes.ts order); the sea is ice. */
const TERRAIN: Element[] = ['storm', 'earth', 'fire', 'shadow', 'ice', 'fire', 'ice', 'storm', 'holy', 'shadow'];

export const weaknessOf = (family: string): Element[] => WEAK[family] ?? [];
export const ownElementOf = (family: string): Element => OWN[family] ?? 'slash';
export const terrainElement = (biome: number, atSea = false): Element => atSea ? 'ice' : TERRAIN[((biome % 10) + 10) % 10];
export const WEAKNESS_FAMILIES = Object.keys(WEAK);
