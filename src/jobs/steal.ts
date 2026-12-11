// Thief Steal, Final Fantasy style (Todd, 2026-12-11: "Does the thief ever use his turn to try to
// steal anything? He should."). Pure rules, no side effects: jobs/ai.ts decides whether a steal is
// worth a turn, jobs/battle.ts rolls it with these numbers, world.ts sizes the loot.
//
//   frequency  a steal-kind ability is on offer on about STEAL_RATE of the thief's turns, and only
//              while the target foe still has something to steal and is above STEAL_SKIP_HP
//   odds       stealChance(): ~55% at even levels, +5% per level the thief has on the foe
//              (-5% per level under), +SPD bonus, clamped to [STEAL_MIN, STEAL_MAX]
//   once       each foe can be robbed once; a miss does not use it up, but the thief gives up on
//              that foe after STEAL_TRIES attempts
//   loot       gold: stealGold() x the ability's power (Pilfer 1.5 -> about one fight's worth of
//              the live chest gold rate, ~1/4 of a chest; Gilded Fingers / Mug a little more),
//              paid through economy.earnGold('steal') like any other gold (saved with g.gold)
import { rates, SIZE_HP, type Game } from '../economy';

/** Share of the thief's turns that a steal is even considered. */
export const STEAL_RATE = 0.3;
/** No steals off a foe (or a group) below this HP fraction: finish the fight instead. */
export const STEAL_SKIP_HP = 0.35;
/** Attempts on one foe before the thief gives up on it (a success ends them at once). */
export const STEAL_TRIES = 2;
export const STEAL_BASE = 0.55;
export const STEAL_PER_LEVEL = 0.05;
export const STEAL_MIN = 0.15;
export const STEAL_MAX = 0.9;
/** Power of the base Steal (Pilfer): stealGold() x power / this is the payout. */
export const PILFER_POWER = 1.5;

/**
 * Chance a steal attempt lands. `spd` is the job's speed multiplier (1 = Thief; faster jobs a
 * little better: +0.1 per +10% speed).
 */
export function stealChance(heroLevel: number, foeLevel: number, spd = 1): number {
  const p = STEAL_BASE + STEAL_PER_LEVEL * (heroLevel - foeLevel) + (spd - 1);
  return Math.min(STEAL_MAX, Math.max(STEAL_MIN, p));
}

/** Can the thief still try this foe? (`got` = already robbed, `tries` = attempts so far.) */
export const stealable = (got: boolean, tries: number) => !got && tries < STEAL_TRIES;

/** Seconds of one live fight cycle (walk TRAVEL + a ~10 s fight): the yardstick of "a fight's gold". */
export const STEAL_FIGHT_SECONDS = 15;

/**
 * Base gold of one steal from a foe of this level and size: STEAL_FIGHT_SECONDS of the live gold
 * rate (chests found while walking, economy.rates; kills pay no gold), divided by PILFER_POWER, so
 * Pilfer pays about one fight's worth, Gilded Fingers (2.5) ~1.7 and Mug (3.0) two. Foes above the
 * party's level pay up to 1.5x, foes below down to 0.5x (5% a level); big foes and bosses pay more
 * (sqrt of their HP size, at most x2.5). Does not depend on party damage, so it stays sane.
 */
export function stealGold(g: Game, level: number, size: number): number {
  const perFight = rates(g).gold * STEAL_FIGHT_SECONDS;
  const lvK = Math.min(1.5, Math.max(0.5, 1 + 0.05 * (level - g.level)));
  const sizeK = Math.min(2.5, Math.sqrt(SIZE_HP[size] ?? 1));
  return Math.max(1, perFight * lvK * sizeK / PILFER_POWER);
}
