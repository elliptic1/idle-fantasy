// Balance bounds agreed with the big-world lead (economy/balance owner; docs §5): job abilities may
// shape a fight, but idle pacing stays on 1.0's time-to-kill. Per fight, total damage dealt stays
// within DEALT_MIN..DEALT_MAX of partyDps x elapsed, and protect/slow never cut the party's HP
// drain below PAIN_FLOOR. Pure helpers; world.ts fight() applies them.
export const DEALT_MIN = 0.85;
export const DEALT_MAX = 1.25;
export const PAIN_FLOOR = 0.7;
/**
 * Hits are discrete (the first lands ~0.25 s in), so the cap allows DEALT_SLACK_S seconds of party
 * DPS on top (a 4 s fight can end at most ~7% sooner than 1.25x), and the floor lags one action
 * interval so a fight is not topped up between ordinary swings.
 */
export const DEALT_SLACK_S = 0.3;

export const dealtCap = (dps: number, elapsed: number) => DEALT_MAX * dps * elapsed + DEALT_SLACK_S * dps;
export const dealtFloor = (dps: number, elapsed: number, lag: number) => DEALT_MIN * dps * Math.max(0, elapsed - lag);

/** One action's damage after the cap (a damaging hit always shows at least 1). */
export function clampHit(dmg: number, dealt: number, dps: number, elapsed: number): number {
  if (dmg <= 0) return 0;
  return Math.max(1, Math.min(dmg, Math.floor(dealtCap(dps, elapsed) - dealt)));
}

/** Extra damage needed to keep the fight at or above the floor (0 when on pace). */
export const topUp = (dealt: number, dps: number, elapsed: number, lag: number) => Math.max(0, dealtFloor(dps, elapsed, lag) - dealt);

/** The drain multiplier from protect/slow, never below the floor. */
export const painScaleClamped = (scale: number) => Math.max(PAIN_FLOOR, Math.min(1, scale));
