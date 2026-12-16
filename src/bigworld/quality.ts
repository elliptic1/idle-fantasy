// Adaptive render quality for the overworld (Todd 2026-12-14: "use the processing power of an
// up-to-date Android or iPhone"). The ladder runs on the whole frame's main-thread work (update + draw,
// measured by main.ts), against a 60 fps budget, with hysteresis so it never flickers between levels.
// Columns go first (half, then third: each saves about a third of the frame), distance only on the last
// rung (Todd 2026-12-16: "I'm in a forest but I can still see the horizon, and trees are being drawn
// near the horizon"). Measured at 4x CPU throttle in a forest: 2000 -> 700 tiles saved 0-2 ms, half
// columns ~10 ms, so cutting distance first pulled the horizon in for nothing.
import { FAR_MAX } from './ground3d';

/** Quality levels, best first: columns per sample (1 full, 2 half, 3 third) and far-field distance (tiles). */
export const LADDER: readonly { step: number; far: number }[] = [
  { step: 1, far: FAR_MAX }, { step: 2, far: FAR_MAX }, { step: 3, far: FAR_MAX }, { step: 3, far: 1400 },
];
/** Frame work (ms, smoothed) above which quality steps down, and below which it may step back up. */
export const FRAME_HI = 14, FRAME_LO = 9;
/** The level a session starts on (half columns, full distance), climbing within seconds on a fast phone. */
export const START = 1;
/** How fast the far distance follows its level (tiles per second): the view's edge recedes, never cuts. */
const FAR_EASE = 500;

export interface Quality {
  /** Smoothed frame work (ms) and the ground render alone (ms, for the FPS readout). */
  ema: number; ground: number;
  lvl: number; step: number; far: number;
  /** Last level change, last step up, and the wait before another step up (s). */
  at: number; upAt: number; backoff: number; last: number;
}

export const newQuality = (lvl = START): Quality =>
  ({ ema: 10, ground: 0, lvl, step: LADDER[lvl].step, far: LADDER[lvl].far, at: 0, upAt: -1e9, backoff: 0, last: -1 });

/** One frame's work `ms` at wall time `now` (s): step the ladder (dwell 1 s down, 3 s up) and ease the far distance. */
export function tuneQuality(q: Quality, ms: number, now: number) {
  const dt = q.last < 0 ? 0 : Math.min(0.25, Math.max(0, now - q.last));
  q.last = now;
  q.ema += (ms - q.ema) * 0.1;
  const since = now - q.at;
  if (q.ema > FRAME_HI && since > 1 && q.lvl < LADDER.length - 1) {
    // Too slow again soon after a step up: wait longer before the next try (8 s, doubling to a minute).
    if (now - q.upAt < 4) q.backoff = Math.min(60, Math.max(8, q.backoff * 2));
    q.lvl++; q.at = now;
  } else if (q.ema < FRAME_LO && since > 3 + q.backoff && q.lvl > 0) {
    q.lvl--; q.at = q.upAt = now;
  } else if (since > 60) q.backoff = 0;
  q.step = LADDER[q.lvl].step;
  const target = LADDER[q.lvl].far;
  q.far += Math.max(-FAR_EASE * dt, Math.min(FAR_EASE * dt, target - q.far));
}
