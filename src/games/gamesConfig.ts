// Google Play Games Services: the single source of truth for every achievement and leaderboard.
//
// Local keys map mechanically to Android string resources (android/app/src/main/res/values/games_ids.xml):
//   achievement key `first_kill`   -> @string/achievement_first_kill
//   leaderboard key `total_gold`   -> @string/leaderboard_total_gold
// The real ids come from Play Console > Play Games Services > "Get resources". See docs/play-games.md
// and scripts/import-games-resources.mjs, which checks that every key below has an id.
//
// Triggers are data, not code: each achievement names a Snapshot stat (src/games/snapshot.ts) and a
// threshold, or a biome index that must have been visited. New regions/biomes only need a new BIOMES
// row; nothing else changes.

/** A Snapshot stat compared against a threshold (`stat >= gte`). */
export interface StatTrigger { stat: StatName; gte: number }
/** The party has visited a region of this biome (index into BIOMES / 1.0's ten region palettes). */
export interface BiomeTrigger { biome: number }
export type Trigger = StatTrigger | BiomeTrigger;

export type StatName =
  | 'totalKills' | 'bossesDefeated' | 'towns' | 'maxHeroLevel' | 'partyLevel'
  | 'oceanCrossings' | 'seaMonsterKills' | 'krakenKills' | 'goldTotal' | 'gearUpgraded'
  | 'retreats' | 'offlineCollects' | 'shards' | 'spellsKnown' | 'streakDays' | 'farthest';

export interface Achievement {
  key: string;
  name: string;
  description: string;
  /** Play Console points (multiples of 5; all achievements together must total <= 1000). */
  points: number;
  type: 'standard' | 'incremental';
  /** For incremental achievements: total steps (the trigger stat's value is the current step). */
  steps?: number;
  hidden: boolean;
  trigger: Trigger;
  /** 512x512 PNG in docs/play-games/icons/ (rendered by scripts/render-games-icons.mjs). */
  icon: string;
  /** Glyph + badge colour for the generated icon. */
  glyph: Glyph;
  color: string;
}

export type Glyph =
  | 'sword' | 'skull' | 'crown' | 'house' | 'star' | 'chevron' | 'boat' | 'fish' | 'tentacle'
  | 'tree' | 'dune' | 'lantern' | 'snow' | 'flame' | 'shell' | 'pillar' | 'crater' | 'eye'
  | 'coin' | 'coins' | 'chest' | 'anvil' | 'shield' | 'flag' | 'moon' | 'shard' | 'spark'
  | 'sun' | 'calendar' | 'banner' | 'globe' | 'trophy' | 'rank' | 'swords';

export interface Biome { index: number; key: string; name: string; glyph: Glyph; color: string; points: number }

/**
 * Biome families (src/content.ts REGIONS on 1.0; on Big World every generated region picks one of these
 * ten palettes: docs/big-world-design.md §2.6). Index 0 is the starting meadow, so it has no achievement.
 */
export const BIOMES: Biome[] = [
  { index: 0, key: 'sunpetal_downs', name: 'Sunpetal Downs', glyph: 'sun', color: '#7cc66a', points: 0 },
  { index: 1, key: 'briarwood', name: 'Into the Briars', glyph: 'tree', color: '#3f8a5a', points: 10 },
  { index: 2, key: 'amber_dunes', name: 'Sand in Your Boots', glyph: 'dune', color: '#e0b063', points: 15 },
  { index: 3, key: 'moonfen', name: 'Lanterns on the Water', glyph: 'lantern', color: '#4f7a80', points: 15 },
  { index: 4, key: 'rimecrest', name: 'Snowsong', glyph: 'snow', color: '#7fb6d6', points: 20 },
  { index: 5, key: 'ember_ruins', name: 'Still Smouldering', glyph: 'flame', color: '#b25a3a', points: 25 },
  { index: 6, key: 'glasscoral_shoals', name: 'Tidewalker', glyph: 'shell', color: '#3fb0a4', points: 30 },
  { index: 7, key: 'skyspire_steppe', name: 'Pillars of the Wind', glyph: 'pillar', color: '#8a6ac0', points: 35 },
  { index: 8, key: 'starfall_crater', name: 'Where the Star Fell', glyph: 'crater', color: '#c058a8', points: 40 },
  { index: 9, key: 'veilward_rim', name: 'Edge of the Mist', glyph: 'eye', color: '#5a4a8a', points: 60 },
];
const BIOME_PLACES = ['', 'Briarwood', 'the Amber Dunes', 'Moonfen', 'Rimecrest', 'the Ember Ruins', 'the Glasscoral Shoals', 'the Skyspire Steppe', 'Starfall Crater', 'the Veilward Rim'];

const a = (key: string, name: string, description: string, points: number, trigger: Trigger, glyph: Glyph, color: string, extra: Partial<Achievement> = {}): Achievement =>
  ({ key, name, description, points, type: 'standard', hidden: false, trigger, icon: `achievement_${key}.png`, glyph, color, ...extra });

export const ACHIEVEMENTS: Achievement[] = [
  a('first_kill', 'Steel Christened', 'Defeat your first foe.', 5, { stat: 'totalKills', gte: 1 }, 'sword', '#c0504a'),
  a('first_boss', 'Waystone Relit', 'Defeat your first guardian.', 20, { stat: 'bossesDefeated', gte: 1 }, 'skull', '#8a3a3a'),
  a('first_town', 'Warm Hearth', 'Reach your first town.', 10, { stat: 'towns', gte: 1 }, 'house', '#c08040'),
  a('hero_level_10', 'Seasoned', 'Raise a hero to level 10.', 10, { stat: 'maxHeroLevel', gte: 10 }, 'rank', '#5f9de0'),
  a('hero_level_25', 'Veteran', 'Raise a hero to level 25.', 20, { stat: 'maxHeroLevel', gte: 25 }, 'chevron', '#4a7cc0'),
  a('hero_level_50', 'Champion', 'Raise a hero to level 50.', 40, { stat: 'maxHeroLevel', gte: 50 }, 'star', '#3a5ca0'),
  a('hero_level_100', 'Living Legend', 'Raise a hero to level 100.', 80, { stat: 'maxHeroLevel', gte: 100 }, 'crown', '#2a3c80'),
  a('party_level_100', 'Fellowship Rising', 'Reach a total party level of 100.', 20, { stat: 'partyLevel', gte: 100 }, 'banner', '#6a8a40'),
  a('party_level_400', 'Banner of Four', 'Reach a total party level of 400.', 60, { stat: 'partyLevel', gte: 400 }, 'swords', '#4a6a2a'),
  a('first_ocean_crossing', 'Over the Horizon', 'Cross an ocean by boat.', 25, { stat: 'oceanCrossings', gte: 1 }, 'boat', '#3a70b0'),
  a('first_sea_monster', 'Deep Water', 'Defeat a sea monster.', 15, { stat: 'seaMonsterKills', gte: 1 }, 'fish', '#2a5a90'),
  a('first_kraken', 'Tentacle Tamer', 'Defeat a Kraken.', 40, { stat: 'krakenKills', gte: 1 }, 'tentacle', '#5a3a80', { hidden: true }),
  ...BIOMES.filter(b => b.index > 0).map(b =>
    a(`biome_${b.key}`, b.name, `Reach ${BIOME_PLACES[b.index]}.`, b.points, { biome: b.index }, b.glyph, b.color)),
  a('gold_1k', 'Pocket Change', 'Earn 1,000 gold in total.', 5, { stat: 'goldTotal', gte: 1e3 }, 'coin', '#c8a030'),
  a('gold_100k', 'Full Coffers', 'Earn 100,000 gold in total.', 15, { stat: 'goldTotal', gte: 1e5 }, 'coins', '#b89020'),
  a('gold_1m', 'Treasury', 'Earn 1,000,000 gold in total.', 30, { stat: 'goldTotal', gte: 1e6 }, 'chest', '#a07818'),
  a('gold_1b', 'Mountain of Gold', 'Earn 1,000,000,000 gold in total.', 75, { stat: 'goldTotal', gte: 1e9 }, 'trophy', '#886010'),
  a('first_gear_upgrade', 'Fresh from the Forge', 'Upgrade a piece of gear.', 5, { stat: 'gearUpgraded', gte: 1 }, 'anvil', '#707888'),
  a('fully_outfitted', 'Fully Outfitted', 'Upgrade all 12 pieces of your party’s gear.', 20, { stat: 'gearUpgraded', gte: 12 }, 'shield', '#505868', { type: 'incremental', steps: 12 }),
  a('first_retreat', 'Live to Fight Again', 'Survive a guardian that was too strong, and regroup.', 10, { stat: 'retreats', gte: 1 }, 'flag', '#906050'),
  a('first_offline_reward', 'While You Were Away', 'Collect rewards your party earned while you were away.', 5, { stat: 'offlineCollects', gte: 1 }, 'moon', '#40508a'),
  a('first_shard', 'Starstruck', 'Find a Star Shard.', 25, { stat: 'shards', gte: 1 }, 'shard', '#d070d0'),
  a('first_spell', 'First Spell', 'Teach a hero their first spell.', 5, { stat: 'spellsKnown', gte: 1 }, 'spark', '#b07ef0'),
  a('streak_3', 'Three Days on the Road', 'Play on 3 days in a row.', 10, { stat: 'streakDays', gte: 3 }, 'calendar', '#4a9a8a'),
  a('streak_7', 'A Week of Wandering', 'Play on 7 days in a row.', 25, { stat: 'streakDays', gte: 7 }, 'sun', '#2a7a6a', { type: 'incremental', steps: 7 }),
];

export interface Leaderboard {
  key: string;
  name: string;
  description: string;
  stat: StatName;
  /** Play Console score format. */
  format: 'numeric';
  order: 'larger_is_better';
  icon: string;
  glyph: Glyph;
  color: string;
}

export const LEADERBOARDS: Leaderboard[] = [
  { key: 'farthest_explored', name: 'Farthest Explored', description: 'Highest region danger level your party has reached.', stat: 'farthest', format: 'numeric', order: 'larger_is_better', icon: 'leaderboard_farthest_explored.png', glyph: 'globe', color: '#3a70b0' },
  { key: 'total_gold', name: 'Total Gold Earned', description: 'Lifetime gold earned.', stat: 'goldTotal', format: 'numeric', order: 'larger_is_better', icon: 'leaderboard_total_gold.png', glyph: 'coins', color: '#b89020' },
  { key: 'total_hero_level', name: 'Total Hero Level', description: 'Sum of all four heroes’ levels.', stat: 'partyLevel', format: 'numeric', order: 'larger_is_better', icon: 'leaderboard_total_hero_level.png', glyph: 'banner', color: '#5a8a40' },
];

/** Android string resource name for a local key (mechanical mapping, see docs/play-games.md). */
export const achievementResource = (key: string) => `achievement_${key}`;
export const leaderboardResource = (key: string) => `leaderboard_${key}`;

/** Minimum time between two submissions to the same leaderboard. */
export const SCORE_THROTTLE_MS = 60_000;
/** Cloud autosave cadence while signed in and the save has changed. */
export const CLOUD_AUTOSAVE_MS = 3 * 60_000;
/** Saved Games slot name. */
export const SNAPSHOT_NAME = 'idle-fantasy-main';
