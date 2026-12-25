// The bestiary's homes: the ten biomes (content.ts REGIONS order), then the lands that cross them.
import { REGIONS } from '../content';

export const HOME = {
  Downs: 0, Briarwood: 1, Dunes: 2, Moonfen: 3, Rimecrest: 4, Ember: 5, Shoals: 6, Skyspire: 7, Starfall: 8, Rim: 9,
  Highlands: 10, Riverbanks: 11, Sea: 12, Isle: 13,
} as const;
export interface Home { name: string; /** Where to look, for the bestiary's ??? hint. */ hint: string; hidden?: boolean }
export const HOMES: Home[] = [
  ...REGIONS.map(r => ({ name: r.name, hint: r.lore })),
  { name: 'Highlands', hint: 'High ground and snowy peaks, in any land.' },
  { name: 'Riverbanks', hint: 'Rivers, lakes and marshes, in any land.' },
  { name: 'Open Sea', hint: 'Out on the water, by boat; a few come ashore on the coasts.' },
  { name: 'Mistveil Isle', hint: 'Sailors whisper of an isle hidden in the mist.', hidden: true },
];
export const HOME_COUNT = HOMES.length;
