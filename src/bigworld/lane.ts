// The battle lane (Todd, t299u: "they're still there right in the middle of the battle, right between
// my party and the bad guys ... I do want them to disappear if they're going to be right in the middle
// of the fight"). While a fight plays out on the map, every standing billboard (tree, rock, reed,
// pillar, place sprite) whose screen box overlaps the strip between and around the party and the foes
// fades out quickly, and fades back in once the fight is over. Walking keeps the usual rules (props
// stay put and only turn see-through over the party). Pure: world.ts feeds it stage spots and boxes.

export interface Box { x0: number; y0: number; x1: number; y1: number }
export interface Feet { x: number; y: number }

/** Seconds for a prop to fade out when a fight starts, and back in after it. */
export const LANE_FADE = 0.25;
/** Margins (screen px, logical 180x320): beside the outermost fighters, above the foes' feet, below the party's. */
export const LANE_SIDE = 8, LANE_ABOVE = 54, LANE_BELOW = 6;

/** The lane box from the foes' and heroes' stage feet (null with nobody on stage). */
export function laneBox(foes: readonly Feet[], heroes: readonly Feet[], tallFoe = false): Box | null {
  const all = [...foes, ...heroes];
  if (!all.length) return null;
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const f of all) { x0 = Math.min(x0, f.x); x1 = Math.max(x1, f.x); }
  for (const f of foes.length ? foes : all) y0 = Math.min(y0, f.y);
  for (const f of heroes.length ? heroes : all) y1 = Math.max(y1, f.y);
  return { x0: x0 - LANE_SIDE, x1: x1 + LANE_SIDE, y0: y0 - LANE_ABOVE - (tallFoe ? 22 : 0), y1: y1 + LANE_BELOW };
}

export const overlaps = (a: Box, b: Box) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;

/** Advance the lane fade (0 = props shown, 1 = props in the lane hidden) by dt seconds. */
export function laneStep(t: number, dt: number, fighting: boolean, time = LANE_FADE) {
  const v = t + (fighting ? 1 : -1) * Math.max(0, dt) / time;
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/** Opacity of a billboard with screen box `b`: faded by `t` only where it overlaps the lane. */
export function laneAlpha(b: Box, lane: Box | null, t: number) {
  if (!lane || t <= 0 || !overlaps(b, lane)) return 1;
  // Ease so the fade reads as quick but not a pop.
  const e = t * t * (3 - 2 * t);
  return 1 - e;
}
