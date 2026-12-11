// The party HP pool bar under the heroes (Todd, 2026-12-10: "What is that big status bar?").
// In a fight each hero shows its own HP bar under its feet, so the pool bar was a fifth, unlabelled
// bar there: it is not drawn in battle or during a wipe at all. While walking and still hurt it is
// the only sign the party is recovering, so it stays, two-thirds its old width, centred under the
// party with a small heart before it so it reads as party health. At full HP nothing is drawn.
// Pure layout here (tests); world.ts draws it.

/** Logical px: the bar (fill) width and height, the heart, and the gap between them. */
export const HP_BAR_W = 30;
export const HP_BAR_H = 3;
export const HEART_W = 5;
export const HEART_GAP = 2;
/** The old pool bar's width (in battle and walking alike), for reference. */
export const OLD_HP_BAR_W = 44;

/** 5x5 pixel heart rows ('#' = filled). */
export const HEART = ['.#.#.', '#####', '#####', '.###.', '..#..'] as const;

export interface HpBarLayout { x: number; y: number; w: number; h: number; heart: { x: number; y: number } }

/**
 * Where the pool bar goes this frame, or null when it is not drawn: in battle, in a wipe (from the
 * fall until the party is back on its feet), or at full HP. `cx` is the party's screen column,
 * `feetY` its feet row, `view` the canvas width (logical px).
 */
export function hpBarLayout(hp: number, battle: boolean, wipe: boolean, cx: number, feetY: number, view = 180): HpBarLayout | null {
  if (battle || wipe || !(hp < 0.995)) return null;
  const total = HEART_W + HEART_GAP + HP_BAR_W + 2;   // heart, gap, bar with its 1 px outline
  const left = Math.round(Math.min(view - 2 - total, Math.max(2, cx - total / 2)));
  return { x: left + HEART_W + HEART_GAP + 1, y: feetY + 5, w: HP_BAR_W, h: HP_BAR_H, heart: { x: left, y: feetY + 4 } };
}
