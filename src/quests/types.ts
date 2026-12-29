// Quest data model (docs/quests-design.md §3). Pure types and constants: no DOM, no world imports.
import type { V3 } from '../bigworld/sphere';

export type QuestSource = 'board' | 'daily' | 'weekly' | 'story' | 'side';
export const SOURCES: readonly QuestSource[] = ['board', 'daily', 'weekly', 'story', 'side'];

export type ObjectiveKind =
  | 'kill' | 'sea_kill' | 'region' | 'landmark' | 'town' | 'dungeon' | 'wreck'
  | 'clear' | 'boss' | 'ocean' | 'shard' | 'travel' | 'discover' | 'reach' | 'armory' | 'vehicle';
export const KINDS: readonly ObjectiveKind[] = [
  'kill', 'sea_kill', 'region', 'landmark', 'town', 'dungeon', 'wreck', 'clear', 'boss', 'ocean', 'shard', 'travel', 'discover', 'reach', 'armory', 'vehicle',
];
/** A 'reach' step is done when the party stands within this many tiles of its place (live or after time away). */
export const REACH_RADIUS = 30;
/** Objectives that only move on live events (never from offline credit). */
export const ACTIVE_ONLY: ReadonlySet<ObjectiveKind> = new Set(['sea_kill', 'dungeon', 'wreck', 'clear', 'boss', 'ocean', 'shard']);

export interface Objective {
  kind: ObjectiveKind;
  /** Target count (tiles for travel). */
  count: number;
  label: string;
  monsterType?: string;
  /** Biome family = region palette 0..9. */
  family?: number;
  regionId?: number;
  targetId?: string;
  notId?: string;
  port?: boolean;
  distinct?: boolean;
  minDistance?: number;
  /** Family used only to aim the heading (e.g. a story shard step): never filters events. */
  near?: number;
  /** Heading target / globe marker. */
  p?: V3;
  /**
   * 'armory' steps (main story): the armory tier to walk into. Done once the party has visited
   * that armory (economy armoryState.visited >= tier), live or already before.
   */
  tier?: number;
  /**
   * 'vehicle' steps (main story, bigworld/vehicle-quests.ts): the canoe, ship or airship the maker
   * in the step's town gives. Done once the party has it (WorldSave.vehicles), live or already before.
   */
  vehicle?: 'canoe' | 'ship' | 'airship';
  /** Main story: a stop on the road to the leg's own places (story-route.ts via). */
  via?: true;
}

/**
 * Extra unlocks a reward grants (extensible union). Delivered through the jobs bridge
 * (jobs-bridge.ts); queued in the save until the jobs module is wired, so nothing is lost.
 * - unlockJob: unconditional job unlock (jobs: grantJobUnlock(game, jobId, 'quest')).
 * - flag: a quest flag the job unlock rules read (jobs: setJobFlag(game, 'quest:lost_verse')).
 */
export type RewardUnlock = { type: 'unlockJob'; jobId: string } | { type: 'flag'; flag: string };

export interface Reward {
  /** Minutes of income at the quest's level. */
  xpMin: number;
  goldMin: number;
  /** Gear at tierCap(level) + gearTier (absent = no gear). */
  gearTier?: number;
  /** Purple Gems paid once on claim (side quests). */
  gems?: number;
  /** Legacy (titles were removed 2026-12-13): may linger in old saves; ignored. */
  title?: string;
  cosmetic?: string;
  unlocks?: RewardUnlock[];
}

export type QuestState = 'active' | 'ready' | 'claimed';

export interface Quest {
  id: string;
  source: QuestSource;
  type: string;
  title: string;
  blurb: string;
  tier: number;
  giver?: { id: string; name: string };
  steps: Objective[];
  step: number;
  have: number;
  ids?: string[];
  reward: Reward;
  state: QuestState;
  acceptedAt: number;
  milestone?: number;
  /** Set when offline credit moved this quest (analytics `offline` on completion). */
  offline?: boolean;
}

/**
 * Main story progress (design §12). `chapter` counts the main quests claimed (the next one is
 * MAIN[chapter]); `v` is the story spine version (2 = "The Quiet Forge", the distance-ring story).
 */
export interface StoryState {
  chapter: number; done: boolean; beats: string[];
  v?: number;
  /** Where the party stood when the current main quest began (leg progress for milestones). */
  from?: V3;
  /** The road's layout this save's main quest was laid on (STORY_ROAD; absent: the straight road of before 2026-12-22). */
  road?: number;
  /** Set when an older save was placed on the new story by its location and power. */
  placed?: number;
  /** Checked once for an ending that came before the Hollow Heart was beaten (engine.ts reopenEnding). */
  heart?: 1;
}
export const STORY_SPINE = 2;
/** 2 = the road winds round the whole globe (2026-12-22). */
export const STORY_ROAD = 2;

export interface BoardTown { townId: string; name: string; regionId: number; p: V3; port: boolean }

export interface QuestSave {
  quests: Quest[];
  dayKey: number;
  weekKey: number;
  dailyIds: string[];
  weeklyIds: string[];
  streak: { count: number; lastDay: number; best: number };
  story: StoryState;
  side: Record<string, 'offered' | 'active' | 'done'>;
  board: BoardTown | null;
  taken: string[];
  titles: string[];
  title: string | null;
  cosmetics: string[];
  tracked: string | null;
  autopilot: boolean;
  /** Stop pressed while heading to the story quest: its walk waits until the next Go. */
  storyHold?: boolean;
  journalMark: number;
  counted: string[];
  off: { kills: number; walked: number };
  completed: number;
  claimed: number;
  pendingBeats: string[];
  /** Quest flags earned (e.g. 'quest:lost_verse'); readable by other modules via flags.ts. */
  flags: string[];
  /** Ids of claimed story and side quests ('story:3', 'side:4', 'side:job:lost_verse'). */
  completedQuests: string[];
  /** Claims per `${source}:${type}` (e.g. 'board:hunt'). */
  typeCounts: Record<string, number>;
  /** Unlocks earned but not yet delivered to the jobs module (no bridge registered yet). */
  jobGrants: RewardUnlock[];
}

export const QUEST_SAVE_VERSION = 1;
export const MAX_BOARD_ACTIVE = 4;
export const MAX_SIDE_ACTIVE = 3;
export const BOARD_RANGE = 80;
export const TAKEN_CAP = 200;
export const COUNTED_CAP = 300;
export const OFFLINE_KILL_SHARE = 0.25;
export const OFFLINE_KILL_CAP = 150;
export const OFFLINE_TRAVEL_CAP = 600;
export const OFFLINE_PLACES_CAP = 10;
export const STREAK_STEP = 0.1;
export const STREAK_MAX = 0.5;
export const STREAK_MILESTONES = [3, 7, 14, 30];

export const FAMILY_NAMES = ['Meadow', 'Forest', 'Desert', 'Fen', 'Snow', 'Ember', 'Coast', 'Steppe', 'Crater', 'Veil'] as const;
/** "the forest lands", used in objective labels. */
export const FAMILY_LANDS = [
  'the meadowlands', 'the forest lands', 'the dunes', 'the fens', 'the snowfields',
  'the ember lands', 'the coral shores', 'the steppe', 'the crater lands', 'the Veilward Rim',
] as const;

export function defaultSave(now: number): QuestSave {
  return {
    quests: [], dayKey: -1, weekKey: -1, dailyIds: [], weeklyIds: [],
    streak: { count: 0, lastDay: -1, best: 0 },
    story: { chapter: 0, done: false, beats: [], v: STORY_SPINE, road: STORY_ROAD },
    side: {}, board: null, taken: [], titles: [], title: null, cosmetics: [],
    tracked: null, autopilot: false, journalMark: now, counted: [], off: { kills: 0, walked: 0 },
    completed: 0, claimed: 0, pendingBeats: [],
    flags: [], completedQuests: [], typeCounts: {}, jobGrants: [],
  };
}

export const current = (q: Quest): Objective | undefined => q.steps[q.step];
export const percent = (q: Quest) => {
  const o = current(q);
  if (q.state !== 'active' || !o) return 100;
  return Math.min(100, Math.floor(q.have / Math.max(1, o.count) * 100));
};
