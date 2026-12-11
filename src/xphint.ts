// XP hints (Todd 2026-12-11: "I don't like the level caps ... I want to remove the actual level cap
// and just work on making that work"). There is no hero level cap any more: lands the party has
// outgrown simply teach it less and less (economy.gapShare). Instead of a "Max Lv" label the game
// says so gently, now and then, and points onward.
import { landShare, type Game } from './economy';

/** The gentle hint (a toast) when the lands here have little left to teach the party. */
export const WEAK_FOES_HINT = { title: 'Too easy here', detail: 'These monsters are too weak to teach you much — head onward!' } as const;
/** The hint shows only where the lands pay under this share of full XP... */
export const HINT_SHARE = 0.25;
/** ...and at most once per this many seconds of play (not every fight). */
export const HINT_EVERY = 15 * 60;

/** Whether to show WEAK_FOES_HINT after a win at time `now` (seconds), last shown at `last` (or never). */
export function weakFoesHint(g: Game, now: number, last: number | null) {
  return landShare(g) < HINT_SHARE && (last === null || now - last >= HINT_EVERY);
}

/** The Heroes tab's one-line note on XP here (no level cap; the share the lands pay). */
export function xpHereInfo(g: Game) {
  const share = landShare(g);
  const short = share >= 0.995 ? 'Full XP here' : share < HINT_SHARE ? 'Too easy here · head onward' : `${Math.round(share * 100)}% XP here`;
  return { short, hint: NO_CAP_HINT };
}
/** What leveling is like with no cap, in one line (Heroes tab, Levels and jobs). */
export const NO_CAP_HINT = 'There is no level cap: foes far below the party teach less and less, so new lands are where heroes grow.';

/** The float a won fight (or reward) shows when it paid no XP: one short grey line, no cap talk. */
export const noXpText = (_g?: Game) => 'No XP · too easy';
/** "+N XP", or the no-XP line. */
export const xpFloatText = (g: Game, xp: number, format: (n: number) => string) => xp > 0 ? `+${format(xp)} XP` : noXpText(g);
