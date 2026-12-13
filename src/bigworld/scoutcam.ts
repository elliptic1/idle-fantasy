// Scout camera (t419u): from the walking view the player can rise into the air to look ahead. A pinch
// out (or a two-finger drag up) eases the same 3D view through three stops: walking, hilltop (about 4x
// higher, looking out toward the horizon) and bird's-eye (high, ~45°, far draw distance). Pulling past
// bird's-eye hands over to the world map; zooming the map back in returns here. Idle for ~8 s, or a
// fight starting, eases back down to walking. Pure state and camera math; world.ts draws it.
import { camOf, type Cam } from './view3d';
import { MapHandoff } from './maphandoff';

export type ScoutStop = 'walk' | 'hill' | 'bird' | 'map';
/** Levels of the stops (continuous in between): walk 0, hill 1, bird 2, the map handoff 3. */
export const LEVEL: Record<ScoutStop, number> = { walk: 0, hill: 1, bird: 2, map: 3 };
/** Seconds without input up high before the camera eases back to walking. */
export const IDLE_RETURN = 8;
/** Seconds after the last wheel step before the camera settles on the nearest stop. */
const SETTLE = 0.35;
/** Pinch factor to level: a pinch that halves the finger spread climbs about one stop. */
const PER_OCTAVE = 1;

/** Camera of a stop (the walking stop is the chase camera itself). */
const HILL = { px: 18 / 4, pitch: 28, hy: 70, hero: 0.42, vz: 0.5 };
const BIRD = { px: 1.7, pitch: 45, hy: 62, hero: 0.3, vz: 0.62 };

export class ScoutCam {
  /** Eased level (what is drawn) and the level it is heading for. */
  level = 0;
  goal = 0;
  /** Seconds up high without input; seconds since the last input. */
  idle = 0;
  private quiet = 0;
  private held = false;
  private mapAsk = false;
  /** Seconds input is ignored after coming back from the map (the rest of that pinch or wheel). */
  private lock = 0;
  /** The world <-> full-screen map switch: thresholds, hysteresis and cooldown (maphandoff.ts). */
  readonly handoff = new MapHandoff();

  get stop(): ScoutStop { return this.level < 0.5 ? 'walk' : this.level < 1.5 ? 'hill' : this.level < 2.5 ? 'bird' : 'map'; }
  /** True while the view is off the walking stop (labels, path, beacon fade in from here). */
  get up() { return this.level > 0.02 || this.goal > 0; }
  /** 0..1: how much of the hilltop overlays (labels, dotted path) to show. */
  get overlay() { return Math.max(0, Math.min(1, (this.level - 0.55) / 0.4)); }
  /** 0..1: the cross-fade toward the map past bird's-eye. */
  get fade() { return Math.max(0, Math.min(1, (this.level - 2.15) / 0.7)); }

  /** Climb (positive) or descend by `delta` levels (pinch, drag or wheel). */
  nudge(delta: number, held = true) {
    if (this.lock > 0) return;
    this.goal = Math.max(0, Math.min(LEVEL.map, this.goal + delta));
    this.idle = 0; this.quiet = 0; this.held = held;
  }
  /** A pinch spread change, as the chase zoom reads it (`f` < 1 fingers together = pull out = climb). */
  pinch(f: number) { if (f > 0) this.nudge(-Math.log2(f) * PER_OCTAVE); }
  /** Fingers up: settle on the nearest stop (past bird's-eye: ask for the map). */
  release() { this.held = false; this.settle(); }
  /** Go straight to a stop (tests, the map's return). */
  set(stop: ScoutStop, instant = false) {
    this.goal = LEVEL[stop]; this.idle = 0; this.held = false;
    if (instant) this.level = this.goal;
  }

  private settle() {
    if (this.handoff.wantsMap(this.goal)) { this.goal = LEVEL.map; this.mapAsk = true; }
    else this.goal = Math.round(Math.min(LEVEL.bird, this.goal));
  }

  /**
   * Advance by dt. `battle`: a fight is on (the view drops back to walking). `steering`: the player
   * is dragging (counts as activity, so the camera doesn't drop while they direct the party).
   */
  step(dt: number, o: { battle?: boolean; steering?: boolean } = {}) {
    this.lock = Math.max(0, this.lock - dt);
    if (o.battle && this.goal > 0) { this.goal = 0; this.mapAsk = false; this.held = false; }
    if (!this.held) {
      this.quiet += dt;
      if (this.quiet >= SETTLE && this.goal !== Math.round(this.goal) && this.goal < LEVEL.map) this.settle();
    }
    if (this.level >= 0.5 && !this.held && !o.steering && !this.mapAsk) this.idle += dt; else this.idle = 0;
    if (this.idle >= IDLE_RETURN && this.goal > 0) { this.goal = 0; this.idle = 0; }
    const k = Math.min(1, dt * 3.2);
    this.level += (this.goal - this.level) * k;
    if (Math.abs(this.goal - this.level) < 0.004) this.level = this.goal;
  }

  /** The map handoff was asked for: returns true once (the caller opens the map). */
  takeMap() {
    if (!this.mapAsk || this.level < LEVEL.bird + 0.6) return false;
    // The map is open now, over the world: the camera is put back on the walking stop at once,
    // so leaving the map any other way (Back, a tab, the close button, an app resume) shows the
    // normal view with no bird's-eye frame or dotted route. Pinching back in calls fromMap().
    this.leaveMap();
    return true;
  }
  /** Back from the map (zoomed in past its closest view): bird's-eye. */
  fromMap() { this.set('bird', true); this.mapAsk = false; this.lock = 0.8; this.handoff.closed(); }
  /** The map opened (or is leaving by any path but the pinch back in): straight to walking, no easing. */
  leaveMap() { this.set('walk', true); this.mapAsk = false; this.held = false; this.quiet = 0; this.lock = 0.5; this.handoff.opened(); }

  /** Activity up high (a tap on the ground, a label) keeps the camera up. */
  touch() { this.idle = 0; }

  /** The camera at the current level, from the chase camera `walk` (the walking stop). */
  camera(walk: Cam): Cam { return scoutCamera(walk, this.level); }
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const pxOf = (c: Cam) => c.f / c.dp;

/** The camera at scout level `level` (0 walking .. 2 bird's-eye, up to 3 rising into the map). */
export function scoutCamera(walk: Cam, level: number): Cam {
  if (level <= 0.001) return walk;
  const wpx = pxOf(walk), wpitch = Math.atan2(walk.h, walk.dp) * 180 / Math.PI;
  const w = { px: wpx, pitch: wpitch, hy: walk.hy, hero: walk.heroScale, vz: walk.vz };
  const [a, b, t] = level <= 1 ? [w, HILL, level] : level <= 2 ? [HILL, BIRD, level - 1] : [BIRD, { ...BIRD, px: BIRD.px * 0.55 }, level - 2];
  const s = t * t * (3 - 2 * t);
  // Height grows geometrically so the climb feels even.
  const px = a.px * Math.pow(b.px / a.px, s);
  return camOf(px, lerp(a.hero, b.hero, s), lerp(a.pitch, b.pitch, s), lerp(a.hy, b.hy, s), lerp(a.vz, b.vz, s));
}

/** Far-field distance, fog distance and far step for a scout level (detail drops with distance). */
export function scoutReach(level: number, far: number, fog: number) {
  const k = Math.max(0, Math.min(2, level));
  return { far: Math.round(far * (1 + k * 0.5)), fog: fog * (1 + k * 1.1), farStep: 1 + k * 0.35 };
}

/** Eye height above the party (tiles) at a level, for tests and tuning. */
export const eyeHeight = (walk: Cam, level: number) => scoutCamera(walk, level).h;

// ---- labels up high -------------------------------------------------------------------------

export interface LabelIn { text: string; x: number; y: number; d: number; prio: number; color?: string }
export interface LabelOut extends LabelIn { w: number }
/**
 * Floating labels that don't overlap: highest priority first (the destination, then towns, then
 * landmarks), nearer first within a priority; at most `max`. `width(text)` measures a label.
 */
export function layoutLabels(cands: LabelIn[], width: (t: string) => number, max = 9, W = 180, top = 44): LabelOut[] {
  const out: LabelOut[] = [];
  const sorted = [...cands].sort((a, b) => b.prio - a.prio || a.d - b.d);
  for (const c of sorted) {
    if (out.length >= max) break;
    const w = width(c.text) + 6;
    const x = Math.max(2 + w / 2, Math.min(W - 2 - w / 2, c.x)), y = Math.max(top + 9, c.y);
    if (out.some(o => Math.abs(o.x - x) < (o.w + w) / 2 + 1 && Math.abs(o.y - y) < 10)) continue;
    out.push({ ...c, x, y, w });
  }
  return out;
}
