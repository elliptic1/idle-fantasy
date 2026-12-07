// Walking-distance biome blend: the landscape slowly becomes the next region as the party walks.
//
// No screen-wide fade, flash or pop. When the region changes (Waystone relit, map travel), the
// view does not switch: a blend from the old region to the new one advances with distance
// walked (BLEND_WALK_SECONDS of walking, paused during battles, rests and chests). While it runs:
// - continuous: sky gradient, sun/moon and stars, clouds, far ridges, fog, water and path colours
//   are interpolated (blendBiome);
// - scattered: each ground tile and each tree/rock picks the old or new region by comparing a
//   world-anchored noise value with the local progress (useNew), so the new area's tiles and props
//   appear increasingly often while the old ones thin out. Local progress runs a little ahead
//   toward the horizon (localK), so the road ahead changes first; at the start and end of a blend
//   it equals the global progress exactly, so nothing pops;
// - enemies: the look/roster comes from the new region with probability k (stats always use
//   the game's current region, so the economy and offline math are unchanged).
// If the target changes back to the old region (e.g. a retreat, or travelling back), the blend
// simply reverses from where it is. A third target waits for the current blend to settle (it
// rewinds when less than half done, or finishes when more), then blends on: always continuous.
//
// Pure (no DOM): tests import it, and big-world's open-world regions can drive the same object
// with their own distance or position-based target.
import { BIOMES, type Biome } from './palettes';

/** Seconds of walking for a full blend (tunable; Todd asked for 45-90 s). */
export const BLEND_WALK_SECONDS = 60;

export class BiomeBlend {
  from: number;
  to: number;
  /** 0 = all `from`, 1 = all `to`. */
  k = 1;
  constructor(region: number) { this.from = this.to = region; }

  /** Snap to a region with no blend (new game, reload). */
  snap(region: number) { this.from = this.to = region; this.k = 1; }

  get blending() { return this.from !== this.to && this.k < 1; }

  /**
   * Advance toward `target` by `step` (fraction of a full blend, e.g. distance / blendDistance).
   * Call every frame with step 0 while standing still so retargeting still settles correctly.
   */
  update(target: number, step: number) {
    if (this.k >= 1 && this.to === target) { this.from = target; return; }
    if (this.to !== target) {
      if (this.from === target) { this.from = this.to; this.to = target; this.k = 1 - this.k; }   // reverse
      else if (this.k >= 1 || this.from === this.to) { this.from = this.to; this.to = target; this.k = 0; }
      else if (this.k < 0.5) {
        // Rewind the current blend first, then head for the new target.
        this.k = Math.max(0, this.k - step);
        if (this.k <= 0) { this.to = target; }
        return;
      }
      // More than half done: finish it, then start toward the new target next time.
    }
    this.k = Math.min(1, this.k + step);
    if (this.k >= 1) this.from = this.to;
  }

  /** Local progress at a point `ahead` world units in front of the camera (the horizon leads). */
  localK(ahead: number) {
    if (!this.blending) return this.k;
    const lead = Math.min(this.k, 1 - this.k) * 2;   // 0 at both ends: no pop when a blend starts or ends
    return clamp01(this.k + (ahead - 6) * 0.02 * lead);
  }

  /** Scatter mix: does a thing with this noise value (0..1, world-anchored) use the new region? */
  useNew(noise: number, k: number) { return noise < k; }

  /** The region a thing with this noise value shows. */
  regionFor(noise: number, k = this.k) { return this.useNew(noise, k) ? this.to : this.from; }

  /** Blended colours for the sky, ridges, fog, water and path. */
  colours(): BlendedBiome { return blendBiome(BIOMES[this.from], BIOMES[this.to], this.k, this.from, this.to); }
}

export interface BlendedBiome {
  turf: [number, number, number];
  path: [number, number, number];
  water: [number, number, number];
  fog: [number, number, number];
  sky: [string, string, string];
  ridge: [string, string];
  /** 0 day .. 1 night (moon and stars fade in). */
  night: number;
}

const NIGHT = new Set([3, 8, 9]);
export function isNight(region: number) { return NIGHT.has(region); }

const clamp01 = (v: number) => v < 0 ? 0 : v > 1 ? 1 : v;
const mix = (a: number, b: number, k: number) => Math.round(a + (b - a) * k);
const mix3 = (a: [number, number, number], b: [number, number, number], k: number): [number, number, number] => [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)];
export function mixHex(a: string, b: string, k: number) {
  const pa = parseInt(a.slice(1, 7), 16), pb = parseInt(b.slice(1, 7), 16);
  const ch = (s: number) => mix((pa >> s) & 255, (pb >> s) & 255, k);
  return '#' + [ch(16), ch(8), ch(0)].map(v => v.toString(16).padStart(2, '0')).join('');
}
/** Smooth the blend's ends so colour changes ease in and out. */
const smooth = (k: number) => k * k * (3 - 2 * k);

export function blendBiome(a: Biome, b: Biome, k: number, ra = -1, rb = -1): BlendedBiome {
  const s = smooth(clamp01(k));
  return {
    turf: mix3(a.turf, b.turf, s), path: mix3(a.path, b.path, s), water: mix3(a.water, b.water, s), fog: mix3(a.fog, b.fog, s),
    sky: [mixHex(a.sky[0], b.sky[0], s), mixHex(a.sky[1], b.sky[1], s), mixHex(a.sky[2], b.sky[2], s)],
    ridge: [mixHex(a.ridge[0], b.ridge[0], s), mixHex(a.ridge[1], b.ridge[1], s)],
    night: (isNight(ra) ? 1 - s : 0) + (isNight(rb) ? s : 0),
  };
}
