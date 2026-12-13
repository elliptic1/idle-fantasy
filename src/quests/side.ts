// Side questlines, one per biome family (docs/quests-design.md §2.5). Each is a short chain with a
// one-time reward at the end (XP, gold, gems, gear; no titles since 2026-12-13). Monster types come from that family's roster (content.ts REGIONS[family]).
import type { Objective, Reward } from './types';

export interface SideChain {
  /** Biome family it belongs to (display, and where it is offered). */
  family: number;
  /** Save key; defaults to String(family) for the biome chains. */
  key?: string;
  title: string; blurb: string; steps: Omit<Objective, 'p'>[]; reward: Reward;
}

export const chainKey = (c: SideChain) => c.key ?? String(c.family);

/**
 * Todd 2026-12-13: a side quest pays something concrete, once, and that's the end of it (no titles).
 * XP and a purse of gold at the quest's level, a few Purple Gems (1 in the first lands, 2 mid-world,
 * 3 on the far side) and, for the chains with a guardian, a gear piece a tier above the local cap.
 */
export const sideGems = (family: number) => family < 4 ? 1 : family < 8 ? 2 : 3;
const reward = (family: number, gear?: number): Reward => ({ xpMin: 15, goldMin: 20, gems: sideGems(family), ...(gear === undefined ? {} : { gearTier: gear }), cosmetic: `banner:${family}` });

export const SIDE_CHAINS: SideChain[] = [
  {
    family: 0, title: 'The Lost Picnic',
    blurb: 'A picnic basket rolled away down the hill. The slimes found it first.',
    steps: [
      { kind: 'kill', count: 8, monsterType: 'Slime', family: 0, label: 'Defeat 8 Slimes in the meadowlands' },
      { kind: 'landmark', count: 1, family: 0, label: 'Search a meadow landmark for the basket' },
      { kind: 'town', count: 1, family: 0, label: 'Return the basket to a meadow town' },
    ],
    reward: reward(0, 0),
  },
  {
    family: 1, title: 'The Barkwalker\'s Apology',
    blurb: 'The treants are upset about something. Firmly calm them, then find out what.',
    steps: [
      { kind: 'kill', count: 10, monsterType: 'Treant', family: 1, label: 'Calm 10 Treants (firmly)' },
      { kind: 'landmark', count: 1, family: 1, label: 'Find the old stone they keep pointing at' },
      { kind: 'dungeon', count: 1, family: 1, label: 'Clear the dungeon beneath the roots' },
    ],
    reward: reward(1, 0),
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
    reward: reward(2, 1),
  },
  {
    family: 3, title: 'Lantern-Keeper',
    blurb: 'Somebody has to light the fen lanterns. The wisps keep blowing them out.',
    steps: [
      { kind: 'kill', count: 10, monsterType: 'Wisp', family: 3, label: 'Defeat 10 Wisps in the fens' },
      { kind: 'landmark', count: 1, family: 3, label: 'Relight the lantern at a fen landmark' },
      { kind: 'town', count: 1, family: 3, label: 'Report to a fen town' },
    ],
    reward: reward(3, 0),
  },
  {
    family: 4, title: 'Frostbitten but Fine',
    blurb: 'The snowfield wolves have been howling a tune. It is catchy. It must stop.',
    steps: [
      { kind: 'kill', count: 10, monsterType: 'Wolf', family: 4, label: 'Defeat 10 Shadow Wolves in the snowfields' },
      { kind: 'landmark', count: 1, family: 4, label: 'Find where the tune started' },
      { kind: 'boss', count: 1, family: 4, label: 'Defeat the guardian of a snow region' },
    ],
    reward: reward(4, 1),
  },
  {
    family: 5, title: 'Ashwalker',
    blurb: 'Imps are selling "genuine city embers" to tourists. They are just embers.',
    steps: [
      { kind: 'kill', count: 10, monsterType: 'Imp', family: 5, label: 'Defeat 10 Imps in the ember lands' },
      { kind: 'dungeon', count: 1, family: 5, label: 'Clear their warehouse (a dungeon)' },
      { kind: 'landmark', count: 1, family: 5, label: 'Return the embers to a landmark' },
    ],
    reward: reward(5, 0),
  },
  {
    family: 6, title: 'Tidecaller',
    blurb: 'The crabs have unionised. Negotiations have broken down.',
    steps: [
      { kind: 'kill', count: 10, monsterType: 'Crab', family: 6, label: 'Defeat 10 Crabs on the coral shores' },
      { kind: 'wreck', count: 1, label: 'Recover the contract from a wreck' },
      { kind: 'sea_kill', count: 4, label: 'Defeat 4 sea monsters' },
    ],
    reward: reward(6, 0),
  },
  {
    family: 7, title: 'Windrider',
    blurb: 'A boar keeps stealing hats on the steppe. Nobody knows what it does with them.',
    steps: [
      { kind: 'kill', count: 10, monsterType: 'Boar', family: 7, label: 'Defeat 10 Boars on the steppe' },
      { kind: 'landmark', count: 1, family: 7, label: 'Find the hat pile at a steppe landmark' },
      { kind: 'town', count: 1, family: 7, label: 'Return the hats to a steppe town' },
    ],
    reward: reward(7, 0),
  },
  {
    family: 8, title: 'Stargazer',
    blurb: 'The crystals in the crater hum in harmony. One of them is flat.',
    steps: [
      { kind: 'kill', count: 10, monsterType: 'Crystal', family: 8, label: 'Defeat 10 Crystals in the crater lands' },
      { kind: 'landmark', count: 1, family: 8, label: 'Tune the landmark at the crater\'s edge' },
      { kind: 'boss', count: 1, family: 8, label: 'Defeat the guardian of a crater region' },
    ],
    reward: reward(8, 1),
  },
  {
    family: 9, title: 'Mistborn',
    blurb: 'The last of the mist hides in a dungeon on the Rim. Let it out gently.',
    steps: [
      { kind: 'kill', count: 12, monsterType: 'Drake', family: 9, label: 'Defeat 12 Drakes on the Rim' },
      { kind: 'dungeon', count: 1, family: 9, label: 'Clear a dungeon on the Rim' },
      { kind: 'landmark', count: 1, family: 9, label: 'Release the mist at a Rim landmark' },
    ],
    reward: reward(9, 1),
  },
];

/**
 * Job trials: questlines whose reward is a quest flag read by the jobs unlock rules (branch `jobs`,
 * src/jobs/data.ts JOB_QUEST_FLAGS). Each job also has a renown alternative there, so these are a
 * shortcut, never a gate. Offered on first entering the listed family's lands.
 */
const trial = (flag: string): Reward => ({ xpMin: 12, goldMin: 15, gems: 2, unlocks: [{ type: 'flag', flag }] });

export const JOB_CHAINS: SideChain[] = [
  {
    family: 3, key: 'job:lost_verse', title: 'The Lost Verse',
    blurb: 'An old song is missing its last verse. The fen wisps hum the tune but won\'t say the words. (Bard trial)',
    steps: [
      { kind: 'landmark', count: 1, family: 3, label: 'Hear the tune at a fen landmark' },
      { kind: 'kill', count: 8, monsterType: 'Moth', family: 3, label: 'Hush 8 Moths drowning it out' },
      { kind: 'town', count: 1, label: 'Sing the finished song in a town' },
    ],
    reward: trial('quest:lost_verse'),
  },
  {
    family: 2, key: 'job:pact_of_stone', title: 'Pact of Stone',
    blurb: 'The standing stones of the dunes make pacts with those who walk lightly. (Geomancer trial)',
    steps: [
      { kind: 'landmark', count: 1, family: 2, label: 'Find a standing stone in the dunes' },
      { kind: 'kill', count: 10, family: 2, label: 'Walk lightly: defeat 10 foes in the dunes' },
      { kind: 'dungeon', count: 1, family: 2, label: 'Clear the stone-keeper\'s vault' },
    ],
    reward: trial('quest:pact_of_stone'),
  },
  {
    family: 5, key: 'job:oath_of_shadow', title: 'Oath of Shadow',
    blurb: 'Under the burning city, an oath waits for someone stubborn enough to take it. (Dark Knight trial)',
    steps: [
      { kind: 'dungeon', count: 1, family: 5, label: 'Descend into an ember vault' },
      { kind: 'boss', count: 1, family: 5, label: 'Face the guardian of an ember region' },
      { kind: 'landmark', count: 1, family: 5, label: 'Swear the oath at an ember landmark' },
    ],
    reward: trial('quest:oath_of_shadow'),
  },
  {
    family: 7, key: 'job:trial_of_the_spire', title: 'Trial of the Spire',
    blurb: 'Climb a wind-carved spire, then jump. Bravely. With a spear. (Dragoon trial)',
    steps: [
      { kind: 'landmark', count: 1, family: 7, label: 'Climb to a steppe landmark' },
      { kind: 'kill', count: 12, monsterType: 'Bat', family: 7, label: 'Defeat 12 Bats on the wing' },
      { kind: 'boss', count: 1, family: 7, label: 'Defeat the guardian of a steppe region' },
    ],
    reward: trial('quest:trial_of_the_spire'),
  },
];

export const ALL_CHAINS: SideChain[] = [...SIDE_CHAINS, ...JOB_CHAINS];
export const chainByKey = (key: string) => ALL_CHAINS.find(c => chainKey(c) === key);
