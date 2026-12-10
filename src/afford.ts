// What the player can spend on right now: ONE place for the Heroes / Gear tab badges, the panel
// buttons, "Level all" and "Upgrade best", so they never disagree (Todd, 705174a: the badges
// flashed "Level up!" / "Upgrade!" with nothing affordable, because farm mode forced them on).
// Every check is the action's own guard (economy.canLevel / canUpgrade, jobs canJobLevel, a found
// item better than the equipped tier), so costs, caps (levelCap, rowCap incl. tierCap and class
// change, job level cap) and pool comparisons are raw numbers, the same ones the buttons spend.
import { canLevel, canUpgrade, type Game } from './economy';
import { canJobLevel } from './jobs/progression';

export interface Affordable {
  /** Per hero: a hero level / a job level is affordable and under its cap. */
  level: boolean[]; job: boolean[];
  /** Per gear row: an upgrade is affordable and under the row cap; a found item can be equipped. */
  upgrade: boolean[]; equip: boolean[];
  /** Badge counts: affordable actions on each tab. */
  heroes: number; gear: number;
}

export function affordable(g: Game): Affordable {
  const level = g.heroes.map((_, i) => canLevel(g, i));
  const job = g.heroes.map((_, i) => canJobLevel(g, i));
  const upgrade = g.gear.map((_, i) => canUpgrade(g, i));
  const equip = g.gear.map((row, i) => (g.stash?.[i] ?? 0) > row.tier);
  const count = (xs: boolean[]) => xs.reduce((n, x) => n + (x ? 1 : 0), 0);
  // t381u: Armory tiers are bought in the armory towns, not on the Gear tab, so they never badge it.
  return { level, job, upgrade, equip, heroes: count(level) + count(job), gear: count(upgrade) + count(equip) };
}

/** Badge count as shown: capped at "99+" so a pip never outgrows its tab. */
export function badgeCount(n: number): string {
  return n > 99 ? '99+' : String(Math.max(0, Math.floor(n)));
}

/** A compact tab pip: a pixel icon (style.css .pip[data-icon]) and the count; `label` is the long form. */
export interface Badge { icon: 'up' | 'equip' | 'claim'; text: string; label: string }

/**
 * The Heroes / Gear pip, or null for none: shown only when something is affordable now.
 * Compact on every phone (Todd: "Level up! 8" and "Upgrade! 14" were wider than their tabs and
 * overlapped): an up-arrow icon plus the count ("8", "99+"); Gear with only found items to equip
 * gets the equip icon instead. `label` ("Level up! 8") is for tooltips and tests.
 */
export function tabBadge(kind: 'heroes' | 'gear', a: Affordable): Badge | null {
  const n = kind === 'heroes' ? a.heroes : a.gear;
  if (n <= 0) return null;
  const up = kind === 'heroes' || a.upgrade.some(Boolean);
  const word = kind === 'heroes' ? 'Level up!' : up ? 'Upgrade!' : 'Equip!';
  return { icon: up ? 'up' : 'equip', text: badgeCount(n), label: `${word} ${n}` };
}

/** Long badge text ("Level up! 8"), or null: kept for callers that want words, not the pip. */
export function badgeText(kind: 'heroes' | 'gear', a: Affordable): string | null {
  return tabBadge(kind, a)?.label ?? null;
}
