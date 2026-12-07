// What the player can spend on right now: ONE place for the Heroes / Gear tab badges, the panel
// buttons, "Level all" and "Upgrade best", so they never disagree (Todd, 705174a: the badges
// flashed "Level up!" / "Upgrade!" with nothing affordable, because farm mode forced them on).
// Every check is the action's own guard (economy.canLevel / canUpgrade, jobs canJobLevel, a found
// item better than the equipped tier), so costs, caps (levelCap, rowCap incl. tierCap and class
// change, job level cap) and pool comparisons are raw numbers, the same ones the buttons spend.
import { canBuyTier, canLevel, canUpgrade, type Game } from './economy';
import { canJobLevel } from './jobs/progression';

export interface Affordable {
  /** Per hero: a hero level / a job level is affordable and under its cap. */
  level: boolean[]; job: boolean[];
  /** Per gear row: an upgrade is affordable and under the row cap; a found item can be equipped. */
  upgrade: boolean[]; equip: boolean[];
  /** Per gear row: the Town Armory's next tier is in stock and affordable. */
  armory: boolean[];
  /** Badge counts: affordable actions on each tab. */
  heroes: number; gear: number;
}

export function affordable(g: Game): Affordable {
  const level = g.heroes.map((_, i) => canLevel(g, i));
  const job = g.heroes.map((_, i) => canJobLevel(g, i));
  const upgrade = g.gear.map((_, i) => canUpgrade(g, i));
  const equip = g.gear.map((row, i) => (g.stash?.[i] ?? 0) > row.tier);
  const armory = g.gear.map((_, i) => canBuyTier(g, i));
  const count = (xs: boolean[]) => xs.reduce((n, x) => n + (x ? 1 : 0), 0);
  return { level, job, upgrade, equip, armory, heroes: count(level) + count(job), gear: count(upgrade) + count(equip) + count(armory) };
}

/**
 * Badge text for a tab, or null for no badge: shown only when something is affordable now.
 * `short` (narrow phones) keeps two badges side by side from overlapping: "Lv up! 2".
 */
export function badgeText(kind: 'heroes' | 'gear', a: Affordable, short = false): string | null {
  const n = kind === 'heroes' ? a.heroes : a.gear;
  if (n <= 0) return null;
  const label = kind === 'heroes' ? (short ? 'Lv up!' : 'Level up!')
    : a.upgrade.some(Boolean) ? 'Upgrade!' : a.armory.some(Boolean) ? (short ? 'Shop!' : 'Armory!') : 'Equip!';
  return `${label} ${n}`;
}
