// The one tuning table for the main story's month-long walk (design §12). Planet size, the idle
// walking pace, the monster-level climb (gen.ts ringLevel), and the story legs are calibrated
// together here: the leg ETAs (travel.ts) and the leg threats (gen.ts danger) both line up with the
// schedule below. sphere.ts, gen.ts and travel.ts read their constants from this file, and
// tools/story-sim.ts + tests/story.test.ts check that a player who checks in once or twice a day
// meets the schedule. Leaf module: no imports.

/** Planet scale: 100x the 1.1 prototype, so the antipode is ~1.64M tiles from home. */
export const PLANET_SCALE = 100;
/** Average tiles per real second of unattended travel (fights and rests included). */
export const IDLE_PACE = 1.05;
/**
 * Following the story's road while away goes this much faster than any other unattended walk, about the
 * pace the party walks at on screen. The road winds round the whole globe (places.ts storyPath), some
 * 2.5 times the straight way it used to take; this keeps the story at about a month.
 */
export const ROAD_PACE = 2.1;
/** Sea legs run this much faster than walking (a ship from any port). */
export const SEA_SPEED = 1.6;
/** Monster level climbs by distance only: gen.ts ringLevel (Lv 1 at home to Lv 60 at the antipode, one formula for the map's threat and the monsters). */
/**
 * The Starforge's entrance threat (the final dungeon), fixed so its nine halls (as steep as five floors: world.ts depth) and The Hollow Heart
 * land on what a 30-day party has, whatever the local noise at the antipode.
 */
export const STARFORGE_THREAT = 8.9;

/**
 * Offline / idle farming rate while stalled (the party fell back from a zone it cannot win in and
 * farms the last safe one): this share of the normal idle rewards. Losses themselves pay nothing.
 */
export const STALL_RATE = 0.5;
/**
 * The wall (design §12.3): a destination walk stops where the distance ring's threat passes the
 * party's power by more than this (power < threat). Local spikes are crossed while fights are winnable.
 */
export const RING_SLACK = 0;

export type LegSite = 'town' | 'castle' | 'dungeon' | 'final';
/** One main quest. `s` is the site's distance from home as a fraction of the way to the antipode. */
export interface LegSpec {
  /** Main quest number (1-based). */
  n: number;
  chapter: number;
  /** What the leg ends at: a tutorial town / castle, a dungeon with a boss, or the Starforge. */
  site: LegSite;
  /** Tutorial sites: tiles from home. */
  tiles?: number;
  /** Long legs: fraction of the way to the antipode. */
  s?: number;
  /** Real days from a new game by which a player who checks in once or twice a day gets here. */
  day: number;
  /** The quest ends by walking back to the giver to report (claimed in person). */
  ret?: boolean;
}

/**
 * The schedule (Todd, story pacing): chapter 1 is a tutorial of three short walks (a few minutes
 * each), chapter 2 is about a day out, and from chapter 3 each leg is 5-7 real days closer to the
 * antipode, about 30 days in all.
 */
export const LEGS: LegSpec[] = [
  { n: 1, chapter: 1, site: 'town', tiles: 320, day: 0 },
  { n: 2, chapter: 1, site: 'castle', tiles: 700, day: 0 },
  { n: 3, chapter: 1, site: 'dungeon', tiles: 1100, day: 0.1, ret: true },
  { n: 4, chapter: 2, site: 'dungeon', s: 0.016, day: 1 },
  { n: 5, chapter: 3, site: 'dungeon', s: 0.2, day: 6, ret: true },
  { n: 6, chapter: 4, site: 'dungeon', s: 0.4, day: 12 },
  { n: 7, chapter: 5, site: 'dungeon', s: 0.6, day: 18, ret: true },
  { n: 8, chapter: 6, site: 'dungeon', s: 0.8, day: 24 },
  { n: 9, chapter: 7, site: 'final', s: 1, day: 30 },
];
/** Story days in all (the last leg's day). */
export const STORY_DAYS = LEGS[LEGS.length - 1].day;
/** Leg progress milestones that send a notification. */
export const LEG_MILESTONES = [0.25, 0.5, 0.75];
