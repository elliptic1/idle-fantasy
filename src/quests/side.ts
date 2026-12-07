// Side questlines, one per biome family (docs/quests-design.md §2.5). Each is a short chain with a
// title at the end. Monster types come from that family's roster (content.ts REGIONS[family]).
import type { Objective, Reward } from './types';

export interface SideChain { family: number; title: string; blurb: string; steps: Omit<Objective, 'p'>[]; reward: Reward }

const reward = (title: string, family: number, gear = 0): Reward => ({ xpMin: 12, goldMin: 12, gearTier: gear, title, cosmetic: `banner:${family}` });

export const SIDE_CHAINS: SideChain[] = [
  {
    family: 0, title: 'The Lost Picnic',
    blurb: 'A picnic basket rolled away down the hill. The slimes found it first.',
    steps: [
      { kind: 'kill', count: 8, monsterType: 'Slime', family: 0, label: 'Defeat 8 Slimes in the meadowlands' },
      { kind: 'landmark', count: 1, family: 0, label: 'Search a meadow landmark for the basket' },
      { kind: 'town', count: 1, family: 0, label: 'Return the basket to a meadow town' },
    ],
    reward: reward('Picnic Paladin', 0),
  },
  {
    family: 1, title: 'The Barkwalker\'s Apology',
    blurb: 'The treants are upset about something. Firmly calm them, then find out what.',
    steps: [
      { kind: 'kill', count: 10, monsterType: 'Treant', family: 1, label: 'Calm 10 Treants (firmly)' },
      { kind: 'landmark', count: 1, family: 1, label: 'Find the old stone they keep pointing at' },
      { kind: 'dungeon', count: 1, family: 1, label: 'Clear the dungeon beneath the roots' },
    ],
    reward: reward('Friend of Trees', 1),
  },
  {
    family: 2, title: 'The Buried Road',
    blurb: 'A road runs under the dunes. Follow it to whatever it was built for.',
    steps: [
      { kind: 'kill', count: 10, monsterType: 'Scorpion', family: 2, label: 'Defeat 10 Scorpions in the dunes' },
      { kind: 'landmark', count: 1, family: 2, label: 'Find a waymarker in the dunes' },
      { kind: 'dungeon', count: 1, family: 2, label: 'Open the vault at the road\'s end' },
      { kind: 'boss', count: 1, family: 2, label: 'Defeat the guardian of a desert region' },
    ],
    reward: reward('Dune Reader', 2, 1),
  },
  {
    family: 3, title: 'Lantern-Keeper',
    blurb: 'Somebody has to light the fen lanterns. The wisps keep blowing them out.',
    steps: [
      { kind: 'kill', count: 10, monsterType: 'Wisp', family: 3, label: 'Defeat 10 Wisps in the fens' },
      { kind: 'landmark', count: 1, family: 3, label: 'Relight the lantern at a fen landmark' },
      { kind: 'town', count: 1, family: 3, label: 'Report to a fen town' },
    ],
    reward: reward('Lantern-Keeper', 3),
  },
  {
    family: 4, title: 'Frostbitten but Fine',
    blurb: 'The snowfield wolves have been howling a tune. It is catchy. It must stop.',
    steps: [
      { kind: 'kill', count: 10, monsterType: 'Wolf', family: 4, label: 'Defeat 10 Wolves in the snowfields' },
      { kind: 'landmark', count: 1, family: 4, label: 'Find where the tune started' },
      { kind: 'boss', count: 1, family: 4, label: 'Defeat the guardian of a snow region' },
    ],
    reward: reward('Frostbitten but Fine', 4, 1),
  },
  {
    family: 5, title: 'Ashwalker',
    blurb: 'Imps are selling "genuine city embers" to tourists. They are just embers.',
    steps: [
      { kind: 'kill', count: 10, monsterType: 'Imp', family: 5, label: 'Defeat 10 Imps in the ember lands' },
      { kind: 'dungeon', count: 1, family: 5, label: 'Clear their warehouse (a dungeon)' },
      { kind: 'landmark', count: 1, family: 5, label: 'Return the embers to a landmark' },
    ],
    reward: reward('Ashwalker', 5),
  },
  {
    family: 6, title: 'Tidecaller',
    blurb: 'The crabs have unionised. Negotiations have broken down.',
    steps: [
      { kind: 'kill', count: 10, monsterType: 'Crab', family: 6, label: 'Defeat 10 Crabs on the coral shores' },
      { kind: 'wreck', count: 1, label: 'Recover the contract from a wreck' },
      { kind: 'sea_kill', count: 4, label: 'Defeat 4 sea monsters' },
    ],
    reward: reward('Tidecaller', 6),
  },
  {
    family: 7, title: 'Windrider',
    blurb: 'A boar keeps stealing hats on the steppe. Nobody knows what it does with them.',
    steps: [
      { kind: 'kill', count: 10, monsterType: 'Boar', family: 7, label: 'Defeat 10 Boars on the steppe' },
      { kind: 'landmark', count: 1, family: 7, label: 'Find the hat pile at a steppe landmark' },
      { kind: 'town', count: 1, family: 7, label: 'Return the hats to a steppe town' },
    ],
    reward: reward('Windrider', 7),
  },
  {
    family: 8, title: 'Stargazer',
    blurb: 'The crystals in the crater hum in harmony. One of them is flat.',
    steps: [
      { kind: 'kill', count: 10, monsterType: 'Crystal', family: 8, label: 'Defeat 10 Crystals in the crater lands' },
      { kind: 'landmark', count: 1, family: 8, label: 'Tune the landmark at the crater\'s edge' },
      { kind: 'boss', count: 1, family: 8, label: 'Defeat the guardian of a crater region' },
    ],
    reward: reward('Stargazer', 8, 1),
  },
  {
    family: 9, title: 'Mistborn',
    blurb: 'The last of the mist hides in a dungeon on the Rim. Let it out gently.',
    steps: [
      { kind: 'kill', count: 12, monsterType: 'Drake', family: 9, label: 'Defeat 12 Drakes on the Rim' },
      { kind: 'dungeon', count: 1, family: 9, label: 'Clear a dungeon on the Rim' },
      { kind: 'landmark', count: 1, family: 9, label: 'Release the mist at a Rim landmark' },
    ],
    reward: reward('Mistborn', 9, 1),
  },
];
