// What the player can spend on right now: ONE place for the Heroes / Gear tab badges, the panel
// buttons, "Level all" and "Upgrade best", so they never disagree (Todd, 705174a: the badges
// flashed "Level up!" / "Upgrade!" with nothing affordable, because farm mode forced them on).
// Every check is the action's own guard (economy.canLevel / canUpgrade, a found item better than
// the equipped tier), so costs, caps (levelCap, rowCap incl. tierCap and class change) and pool
// comparisons are raw numbers, the same ones the buttons spend. (No job levels since 2026-12-10:
// job abilities come with hero levels.)
import { canLevel, canUpgrade, type Game } from './economy';

export interface Affordable {
  /** Per hero: a hero level is affordable and under its cap. */
  level: boolean[];
  /** Per gear row: an upgrade is affordable and under the row cap; a found item can be equipped. */
  upgrade: boolean[]; equip: boolean[];
  /** Badge counts: affordable actions on each tab. */
  heroes: number; gear: number;
}

export function affordable(g: Game): Affordable {
  const level = g.heroes.map((_, i) => canLevel(g, i));
  const upgrade = g.gear.map((_, i) => canUpgrade(g, i));
  const equip = g.gear.map((row, i) => (g.stash?.[i] ?? 0) > row.tier);
  const count = (xs: boolean[]) => xs.reduce((n, x) => n + (x ? 1 : 0), 0);
  // t381u: Armory tiers are bought in the armory towns, not on the Gear tab, so they never badge it.
  return { level, upgrade, equip, heroes: count(level), gear: count(upgrade) + count(equip) };
}

/**
 * What a tab has to do right now ("Level up! 8", "Upgrade! 14", "Equip! 1"), or null for nothing:
 * the tab's yellow label (style.css .tab.ready), its title and aria-label. No pips (Todd: the yellow
 * text is enough).
 */
export function badgeText(kind: 'heroes' | 'gear', a: Affordable): string | null {
  const n = kind === 'heroes' ? a.heroes : a.gear;
  if (n <= 0) return null;
  const word = kind === 'heroes' ? 'Level up!' : a.upgrade.some(Boolean) ? 'Upgrade!' : 'Equip!';
  return `${word} ${n}`;
}
