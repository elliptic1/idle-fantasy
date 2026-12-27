// What the player can spend on right now: ONE place for the Heroes tab badge, the panel buttons and
// "Upgrade best", so they never disagree (Todd, 705174a: the badges flashed with nothing affordable,
// because farm mode forced them on). Every check is the action's own guard (economy.canUpgrade, a found
// item better than the equipped tier). (Gear is on the Heroes screen since 2026-12-27; levels come by themselves.)
import { canUpgrade, type Game } from './economy';

export interface Affordable {
  /** Per gear row: an upgrade is affordable and under the row cap; a found item can be equipped. */
  upgrade: boolean[]; equip: boolean[];
  /** Badge count: affordable actions on the Heroes tab. */
  gear: number;
}

export function affordable(g: Game): Affordable {
  const upgrade = g.gear.map((_, i) => canUpgrade(g, i));
  const equip = g.gear.map((row, i) => (g.stash?.[i] ?? 0) > row.tier);
  const count = (xs: boolean[]) => xs.reduce((n, x) => n + (x ? 1 : 0), 0);
  // t381u: Armory tiers are bought in the armory towns, not on the Heroes tab, so they never badge it.
  return { upgrade, equip, gear: count(upgrade) + count(equip) };
}

/**
 * What the Heroes tab has to do right now ("Upgrade! 14", "Equip! 1"), or null for nothing: the tab's
 * yellow label (style.css .tab.ready), its title and aria-label. No pips (Todd: the yellow text is enough).
 */
export function badgeText(a: Affordable): string | null {
  if (a.gear <= 0) return null;
  return `${a.upgrade.some(Boolean) ? 'Upgrade!' : 'Equip!'} ${a.gear}`;
}
