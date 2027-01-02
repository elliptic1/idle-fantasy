// How often wild fights come, and what one is worth (Todd 2026-12-27): "it seems like I get into a fight
// every ten seconds or so. There's never just a long stretch where I just walk around and explore ...
// decrease the fight frequency but then increase the consequences or the rewards of the fight."
// The next group used to appear 2.4 s after a win, ten tiles ahead: 6-10 s between fights, 2-3.5 a minute
// (tools/fight-pace.ts). Now the party gets a stretch of road to itself after each one, and a wild fight
// is an event: a bigger group that hits harder and pays for the ones that no longer come.
// Live wild fights only: dungeons (but see packPain), bosses and the offline walk keep their own numbers.
// Pure (no DOM): tests/fight-pace.test.ts.

/** Seconds of quiet road after a wild fight (won, lost or fled), rolled evenly in this range. */
export const LULL: readonly [number, number] = [40, 65];
/** After a group the party walked past, outran or swatted: no fight, so a shorter quiet. */
export const LULL_PASSED: readonly [number, number] = [20, 32];
/** A new party's gentle first fights (lookout.ts) come sooner and pay as before. */
export const LULL_GENTLE: readonly [number, number] = [14, 20];
/** Out hunting (a quest wants a kind of monster from these lands): this share of the quiet. */
export const HUNT_LULL = 0.5;
/** Quiet after coming out of a dungeon, or arriving by fast travel, a flight or a camp. */
export const LULL_ARRIVE = 15;

export function lull(kind: 'fight' | 'passed', o: { roll: number; gentle: boolean; hunt: boolean }) {
  const [lo, hi] = o.gentle ? LULL_GENTLE : kind === 'fight' ? LULL : LULL_PASSED;
  return (lo + (hi - lo) * ((o.roll >>> 0) % 1000) / 1000) * (o.hunt && !o.gentle ? HUNT_LULL : 1);
}

/** XP of a wild fight, times combat.fightXp (which dungeon fights pay as is). */
export const WILD_XP = 2.5;
/** Chance of found gear from a wild fight, times the old. */
export const WILD_LOOT = 3;
/**
 * How much harder wild foes hit away from home. The home lands are already close fights for a fresh
 * party (Todd 2026-12-10, tests/combat-feel.test.ts), where even 6% more loses them: nothing extra
 * until economy.homeShare is under HOME_SAFE (danger ~1), then it fades in as the share fades out.
 */
export const WILD_PAIN = 1.35, HOME_SAFE = 0.6;
export const wildPain = (home: number) => 1 + (WILD_PAIN - 1) * Math.max(0, 1 - home / HOME_SAFE);
/**
 * How much harder a dungeon group hits a party that outclasses it by `edge` levels of power (Todd 2027-01-02: "it
 * makes it really easy for me to kill them all"). Nothing at an even match, where a group is a close fight as it is
 * (x1.35 there cut a day-14 party's clears from all to one in six: tools/dungeon-sim.ts), all of it from one level
 * up; and nothing extra in the home lands, as wildPain.
 */
export const PACK_PAIN = 1.5;
export const packPain = (edge: number, home: number) => 1 + (PACK_PAIN - 1) * Math.min(1, Math.max(0, edge)) * Math.max(0, 1 - home / HOME_SAFE);
/** Extra monsters in a wild group: one more, once more out of the home lands than in them. */
export const wildMore = (home: number) => home < 0.5 ? 1 : 0;
/** Chance that a Great monster leads (offline: economy.BIG_CHANCE, 0.18). */
export const WILD_GREAT = 0.3;
