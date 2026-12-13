// The first steps outside the hometown (Todd, 2026-12-11): "I want them to stay outside their town,
// look around, see the open space, see that there's a long way to travel, see how big the world is
// and the horizon. Then maybe they walk and get into a fight later."
//
// 1. The look-around: after the hometown scene the party stands still just outside town for a few
//    seconds while the camera rises to the hill view and pans across the horizon (left, right, back
//    to the road ahead), the heroes reacting with little emotes. Nothing walks, spawns or fights.
// 2. A safe start: the starting region's guardian lair used to sit ON the world start (gen.ts snaps
//    that region's seed to the spawn and lairOf() takes the tile nearest the seed), so the Thornhide
//    Boar guardian fight began the moment the party set off, every new game. Lairs now keep
//    LAIR_SAFE tiles from the start, no guardian awakens inside START_SAFE tiles, and a fresh party's
//    first fights are ordinary small ones (no Great foes, no rares) after it has walked a little.
// Pure (no DOM), so tests/lookout.test.ts drives it directly; world.ts calls in.

/** Length of the look-around beat (s). */
export const LOOKOUT_SECONDS = 9;
/** After the beat, the first wild monster waits at least this long (s). */
export const FIRST_FIGHT_DELAY = 12;
/** A fresh party (no kills yet) meets nothing before it is this many tiles from the world start. */
export const FIRST_FIGHT_TILES = 6;
/** Fights while the party has fewer kills than this are plain: one size-1 local, never a rare. */
export const GENTLE_KILLS = 3;
/** No guardian lair lies within this many tiles of the world start (gen.ts lairOf). */
export const LAIR_SAFE = 40;
/** No guardian awakens within this many tiles of the world start, whatever the save says. */
export const START_SAFE = 30;

export interface Lookout { t: number; dur: number }

const smooth = (a: number, b: number, v: number) => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * Camera yaw (radians, + = right) at time t of the beat: hold on the road ahead, swing slowly left
 * over the land, across to the right, and back to the road the party will take.
 */
export function lookoutYaw(t: number, dur = LOOKOUT_SECONDS) {
  const k = t / dur;
  const left = -0.95 * smooth(0.12, 0.36, k);
  const right = 1.9 * smooth(0.4, 0.68, k);
  const back = -0.95 * smooth(0.74, 0.95, k);
  return left + right + back;
}

/** Rise to the hill view for the middle of the beat (the horizon and the open land show). */
export const lookoutHigh = (t: number, dur = LOOKOUT_SECONDS) => t > dur * 0.08 && t < dur * 0.82;

/** The heroes' reactions: which hero shows which emote at time t (or null). */
const EMOTES: readonly { t0: number; t1: number; hero: number; text: string }[] = [
  { t0: 0.6, t1: 2.0, hero: 0, text: '!' },
  { t0: 2.6, t1: 4.0, hero: 2, text: '?' },
  { t0: 4.4, t1: 5.8, hero: 1, text: '♪' },
  { t0: 6.2, t1: 7.6, hero: 3, text: '…' },
];
export function lookoutEmote(t: number): { hero: number; text: string } | null {
  for (const e of EMOTES) if (t >= e.t0 && t < e.t1) return { hero: e.hero, text: e.text };
  return null;
}

/** May a wild monster appear here? A fresh party walks a little from the start first. */
export function startCalm(kills: number, tilesFromStart: number) {
  return kills === 0 && tilesFromStart < FIRST_FIGHT_TILES;
}

/** A fresh party's fights are gentle: one plain local monster (no Great size, no rare). */
export const gentleFight = (kills: number) => kills < GENTLE_KILLS;
/**
 * The XP a new party's first (gentle) fights pay, times the usual: they stand in for the start-area
 * guardian's kill that used to lift everyone to Lv 2 in the first minutes (early-xp.test.ts timeline).
 */
export const FIRST_FIGHT_XP = 3;
export const firstFightXp = (kills: number) => gentleFight(kills) ? FIRST_FIGHT_XP : 1;

/** A party needs this many wins before any guardian awakens (no boss as the first fight). */
export const GUARDIAN_KILLS = 8;
/** May a guardian lair this far (tiles) from the start awaken for a party with this many kills? */
export const guardianAllowed = (tilesFromStart: number, kills: number) => tilesFromStart >= START_SAFE && kills >= GUARDIAN_KILLS;
