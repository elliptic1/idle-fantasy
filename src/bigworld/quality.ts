// Adaptive render quality for the overworld (Todd 2026-12-14: "use the processing power of an
// up-to-date Android or iPhone"). The ladder runs on the whole frame's main-thread work (update + draw,
// measured by main.ts), against a 60 fps budget, with hysteresis so it never flickers between levels.
// Columns go first (half, then third: full columns cost 1.7x half columns, half 1.4x third), distance only on the last
// rung (Todd 2026-12-16: "I'm in a forest but I can still see the horizon, and trees are being drawn
// near the horizon"). Measured at 4x CPU throttle in a forest: 2000 -> 700 tiles saved 0-2 ms, half
// columns ~10 ms, so cutting distance first pulled the horizon in for nothing.
import { FAR_MAX } from './ground3d';

/**
 * Quality levels, best first: columns per sample (1 full, 2 half, 3 third, 4 quarter) and far-field distance
 * (tiles). The last rung (Todd 2026-12-27) is for a phone that drops frames on every other one: softer ground
 * at 60 fps instead of third columns at 45.
 */
export const LADDER: readonly { step: number; far: number }[] = [
  { step: 1, far: FAR_MAX }, { step: 2, far: FAR_MAX }, { step: 3, far: FAR_MAX }, { step: 3, far: 1400 }, { step: 4, far: 1400 },
];
/**
 * Frame work (ms) the slower frames of a level may take (`peak`: about the slowest tenth), and what they must
 * be predicted to take one level up before it climbs. The frame is 16.7 ms and the browser needs a couple of
 * those to put it on the screen. Judging the average alone (down past 14 ms, up under 9) held a level whose
 * average was 13 ms while every fifth frame missed, and climbed blind: full columns cost 1.7x half columns, so
 * a phone at 8.5 ms went up to 14.5, dropped frames for a second, came back down and tried again all session
 * (Todd 2026-12-27: "decrease the frame rate drops").
 */
export const FRAME_HI = 14.5, FRAME_LO = 12.5;
/**
 * How much of the ground render's time a level adds when climbed to (index: the level reached), measured on
 * the forest walk (tools/live-perf.mjs): full columns +85 %, half columns +55 %, the full distance +9 %, third columns +35 %. A
 * start only: each climb measures its own (Quality.gain).
 */
export const GAIN: readonly number[] = [0.85, 0.55, 0.09, 0.35];
/**
 * A measured gain is trusted for about this long (s), then eases back to GAIN (the land and the fight change);
 * twice as long after each climb that had to be undone, up to GAIN_KEEP_MAX.
 */
const GAIN_KEEP = 300, GAIN_KEEP_MAX = 2400;
/** A climb that proves too slow is undone after this long (s), not the full second a level otherwise holds. */
const PROBE = 0.4;
/** The level a session starts on (half columns, full distance), climbing within seconds on a fast phone. */
export const START = 1;
/** How fast the far distance follows its level (tiles per second): the view's edge recedes, never cuts. */
const FAR_EASE = 500;

export interface Quality {
  /** Smoothed frame work (ms) and the ground render alone (ms, for the FPS readout). */
  ema: number; ground: number;
  /** How far frames stray from `ema` (ms, smoothed mean deviation) and the slower frames' work (ema + 1.6 dev). */
  dev: number; peak: number;
  lvl: number; step: number; far: number;
  /** Last level change, last step up, and the wait before another step up (s). */
  at: number; upAt: number; backoff: number; last: number;
  /** Per level reached: the ground share it added the last time it was climbed to, and when (s). */
  gain: number[]; gainAt: number[]; gainKeep: number[];
  /** A climb being measured: the frame work and the ground's share of it just before (0: none). */
  pre: number; preShare: number;
}

export const newQuality = (lvl = START): Quality =>
  ({ ema: 10, ground: 0, dev: 0, peak: 10, lvl, step: LADDER[lvl].step, far: LADDER[lvl].far, at: 0, upAt: -1e9, backoff: 0, last: -1,
    gain: [...GAIN], gainAt: GAIN.map(() => -1e9), gainKeep: GAIN.map(() => GAIN_KEEP), pre: 0, preShare: 1 });

/** The ground render's share of the frame (all of it while unmeasured). */
const share = (q: Quality) => q.ground > 0 ? Math.min(1, q.ground / Math.max(q.ema, 0.1)) : 1;
/** How many times the frame's work grows on climbing to `lvl` at time `now`. */
export function climbCost(q: Quality, lvl: number, now: number) {
  const g = GAIN[lvl] + (q.gain[lvl] - GAIN[lvl]) * Math.exp(-Math.max(0, now - q.gainAt[lvl]) / q.gainKeep[lvl]);
  return 1 + share(q) * g;
}
/** Record what the climb to the current level cost (a slower result at once, a faster one by halves); `undone`: it did not fit. */
function learn(q: Quality, now: number, undone: boolean) {
  if (!q.pre) return;
  q.gainKeep[q.lvl] = undone ? Math.min(GAIN_KEEP_MAX, q.gainKeep[q.lvl] * 2) : GAIN_KEEP;
  const g = (q.ema / q.pre - 1) / q.preShare, had = q.gain[q.lvl];
  q.gain[q.lvl] = Math.max(0, g > had ? g : had + (g - had) * 0.5);
  q.gainAt[q.lvl] = now; q.pre = 0;
}

/**
 * One frame's work `ms` at wall time `now` (s): step the ladder and ease the far distance. Down when the slower
 * frames pass FRAME_HI (a level holds 1 s, a fresh climb PROBE); up after 3 s when they would still be under
 * FRAME_LO one level up.
 */
export function tuneQuality(q: Quality, ms: number, now: number) {
  const dt = q.last < 0 ? 0 : Math.min(0.25, Math.max(0, now - q.last));
  q.last = now;
  q.ema += (ms - q.ema) * 0.1;
  // One long frame (a new chunk of the world, a save) counts once, not as a slow level.
  q.dev += (Math.min(Math.abs(ms - q.ema), q.ema) - q.dev) * 0.05;
  q.peak = q.ema + 1.6 * q.dev;
  const since = now - q.at, probing = q.pre > 0;
  if (probing && since > 2) learn(q, now, false);
  if (q.peak > FRAME_HI && since > (probing ? PROBE : 1) && q.lvl < LADDER.length - 1) {
    // Too slow again soon after a step up: wait longer before the next try (8 s, doubling to a minute).
    if (now - q.upAt < 4) q.backoff = Math.min(60, Math.max(8, q.backoff * 2));
    learn(q, now, true);
    q.lvl++; q.at = now;
  } else if (q.lvl > 0 && since > 3 + q.backoff && q.peak * climbCost(q, q.lvl - 1, now) < FRAME_LO) {
    q.pre = Math.max(q.ema, 0.1); q.preShare = share(q);
    q.lvl--; q.at = q.upAt = now;
  } else if (since > 60) q.backoff = 0;
  q.step = LADDER[q.lvl].step;
  const target = LADDER[q.lvl].far;
  q.far += Math.max(-FAR_EASE * dt, Math.min(FAR_EASE * dt, target - q.far));
}
