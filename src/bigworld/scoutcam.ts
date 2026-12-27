// Scout camera (t419u): from the walking view the player can rise into the air to look ahead. A pinch
// out (or a two-finger drag up) eases the same 3D view through three stops: walking, hilltop (about 4x
// higher, looking out toward the horizon), bird's-eye (high, ~45°, far draw distance) and sky (2.5x
// higher again, looking further down) and high (twice sky's height; Todd 2026-12-22, both). Pulling past high hands over to the world map; zooming the map back in returns here. A fight, an arrival or a
// chat brings it down to walking, and once that is over it goes back up to where the player had it (Todd
// 2026-12-15: "when it's done you should zoom back out to where I was"); it no longer drifts down on its
// own. Pure state and camera math; world.ts draws it.
import { camOf, PARTY_Y, type Cam } from './view3d';
import { MapHandoff } from './maphandoff';

export type ScoutStop = 'walk' | 'hill' | 'bird' | 'sky' | 'high' | 'map';
/** Levels of the stops (continuous in between): walk 0, hill 1, bird 2, sky 3, high 4, the map handoff 5. */
export const LEVEL: Record<ScoutStop, number> = { walk: 0, hill: 1, bird: 2, sky: 3, high: 4, map: 5 };
/** A drop for something that never came (a tapped foe that fled): back up after this many seconds. */
export const RESUME_WAIT = 6;
/** Seconds after the last wheel step before the camera settles on the nearest stop. */
const SETTLE = 0.35;
/** Pinch factor to level: a pinch that halves the finger spread climbs about one stop. */
const PER_OCTAVE = 1;

/** Camera of a stop (the walking stop is the chase camera itself). */
const HILL = { px: 18 / 4, pitch: 28, hy: 70, hero: 0.42, vz: 0.5 };
const BIRD = { px: 1.7, pitch: 45, hy: 62, hero: 0.3, vz: 0.62 };
const SKY = { px: 0.7, pitch: 55, hy: 56, hero: 0.22, vz: 0.7 };
const HIGH = { px: 0.34, pitch: 60, hy: 52, hero: 0.18, vz: 0.7 };
/** Canvas px per tile at level 5, where the view is the flat map (mapfade.ts). */
export const mapEndPx = HIGH.px * 0.55;
/** Seconds the camera waits at the map's own view while the Map fades off it (coming back). */
const FROM_MAP_HOLD = 0.25;

export class ScoutCam {
  /** Eased level (what is drawn) and the level it is heading for. */
  level = 0;
  goal = 0;
  /** Seconds up high without input; seconds since the last input. */
  idle = 0;
  private quiet = 0;
  private held = false;
  /** Levels the airship's altitude holds the view up (0 on foot): zooming in stops here, and the stops count from it. */
  floor = 0;
  /** Levels the last rise lost at the high stop, given back on the way down (raise). */
  private over = 0;
  private mapAsk = false;
  /** Where the player had the camera (levels over `floor`) before something brought it down (0: nothing to go back to). */
  private resume = 0;
  private resumeT = 0;
  private busySeen = false;
  /** Seconds input is ignored after coming back from the map (the rest of that pinch or wheel). */
  private lock = 0;
  /** Back from the map: seconds still held looking straight down. */
  private hold = 0;
  /** Width over height of a canvas pixel on the screen (mapfade.ts boxAspect): the flat map is drawn square. */
  aspect = 1;
  /** The world <-> full-screen map switch: thresholds, hysteresis and cooldown (maphandoff.ts). */
  readonly handoff = new MapHandoff();

  get stop(): ScoutStop { return this.level < 0.5 ? 'walk' : this.level < 1.5 ? 'hill' : this.level < 2.5 ? 'bird' : this.level < 3.5 ? 'sky' : this.level < 4.5 ? 'high' : 'map'; }
  /** True while the view is off the walking stop (labels, path, beacon fade in from here). */
  get up() { return this.level > 0.02 || this.goal > 0; }
  /** Levels the view is pulled out past the airship's own altitude (on foot: the level itself). */
  get above() { return Math.max(0, this.level - this.floor); }
  /** True while the view is pulled out past that altitude. */
  get pulledOut() { return this.above > 0.02 || this.goal > this.floor + 0.02; }

  /** The airship climbs or sinks to `floor` levels: the view goes with it and keeps its distance to the ship. */
  raise(floor: number) {
    const d = floor - this.floor;
    if (!d) return;
    this.floor = floor;
    if (this.mapAsk || this.goal > LEVEL.high) return;   // on its way to the map
    const want = this.goal + this.over + d;
    this.goal = Math.max(floor, Math.min(LEVEL.high, want));
    this.over = Math.max(0, want - LEVEL.high);
    this.level = Math.max(0, Math.min(Math.max(LEVEL.high, this.level), this.level + d));
  }
  /** 0..1: how much of the hilltop overlays (labels, dotted path) to show. */
  get overlay() { return Math.max(0, Math.min(1, (this.level - 0.55) / 0.4)); }
  /** 0..1: how far the map's terrain has faded in over the world past the high stop (mapfade.ts). */
  get fade() { const t = Math.max(0, Math.min(1, (this.level - 4.08) / 0.5)); return t * t * (3 - 2 * t); }

  /** Climb (positive) or descend by `delta` levels (pinch, drag or wheel). */
  nudge(delta: number, held = true) {
    if (this.lock > 0) return;
    this.mapAsk = false;   // asked again when the fingers lift
    this.goal = Math.max(this.floor, Math.min(LEVEL.map, this.goal + delta)); this.over = 0;
    this.idle = 0; this.quiet = 0; this.held = held; this.resume = 0;   // the player's own choice now
  }
  /** A pinch spread change, as the chase zoom reads it (`f` < 1 fingers together = pull out = climb). */
  pinch(f: number) { if (f > 0) this.nudge(-Math.log2(f) * PER_OCTAVE); }
  /** Fingers up: settle on the nearest stop (past high: ask for the map). */
  release() { this.held = false; this.settle(); }
  /** Go straight to a stop (tests, the map's return). */
  set(stop: ScoutStop, instant = false) {
    this.goal = Math.max(this.floor, LEVEL[stop]); this.over = 0; this.idle = 0; this.held = false; this.mapAsk = false;
    if (instant) this.level = this.goal;
  }

  /** Down to walking for something the player should watch (a charge, a scene); back up once it is over. */
  dropFor() {
    if (this.goal > this.floor) { this.resume = Math.max(this.resume, Math.round(Math.min(LEVEL.high, this.goal) - this.floor)); this.resumeT = 0; this.busySeen = false; }
    this.set('walk');
  }

  private settle() {
    if (this.handoff.wantsMap(this.goal)) { this.goal = LEVEL.map; this.mapAsk = true; }
    else this.goal = this.settled();
  }
  /** The stop nearest the goal; in the airship the stops count up from its altitude. */
  private settled() { return this.goal >= LEVEL.high ? LEVEL.high : Math.min(LEVEL.high, this.floor + Math.round(this.goal - this.floor)); }

  /**
   * Advance by dt. `battle`: a fight is on (the view drops back to walking). `steering`: the player
   * is dragging (counts as activity, so the camera doesn't drop while they direct the party).
   */
  step(dt: number, o: { battle?: boolean; steering?: boolean } = {}) {
    this.lock = Math.max(0, this.lock - dt);
    if (o.battle) {
      if (this.goal > this.floor) { this.resume = Math.max(this.resume, Math.round(Math.min(LEVEL.high, this.goal) - this.floor)); this.goal = this.floor; this.mapAsk = false; this.held = false; }
      this.busySeen = true; this.resumeT = 0;
    } else if (this.resume > 0 && (this.busySeen || (this.resumeT += dt) >= RESUME_WAIT)) {
      this.goal = Math.min(LEVEL.high, this.floor + this.resume); this.resume = 0; this.busySeen = false; this.idle = 0;
    }
    if (!this.held) {
      this.quiet += dt;
      if (this.quiet >= SETTLE && !this.mapAsk && (this.goal !== this.settled() || this.goal === LEVEL.map)) this.settle();
    }
    if (this.level >= 0.5 && !this.held && !o.steering && !this.mapAsk) this.idle += dt; else this.idle = 0;
    if (this.hold > 0) { this.hold -= dt; return; }
    const k = Math.min(1, dt * 3.2), left = this.goal - this.level;
    // On its way to or from the map it doesn't dawdle at the end of the ease.
    const least = this.mapAsk || this.level > LEVEL.high ? Math.min(Math.abs(left), dt * 0.9) : 0;
    this.level += Math.sign(left) * Math.max(Math.abs(left) * k, least);
    if (Math.abs(this.goal - this.level) < 0.004) this.level = this.goal;
  }

  /** The map handoff was asked for: returns true once (the caller opens the map). */
  takeMap() {
    if (!this.mapAsk || this.level < LEVEL.map) return false;   // looking straight down: the picture is the map's
    // The map is open now, over the world: the camera is put back on the walking stop at once,
    // so leaving the map any other way (Back, a tab, the close button, an app resume) shows the
    // normal view with no bird's-eye frame or dotted route. Pinching back in calls fromMap().
    this.leaveMap();
    return true;
  }
  /** Back from the map: from straight down (as the map showed it) to the highest stop; `instant`: no easing. */
  fromMap(instant = false) {
    this.set('high', instant);
    if (!instant) { this.level = LEVEL.map; this.hold = FROM_MAP_HOLD; }
    this.resume = 0; this.mapAsk = false; this.lock = 0.8; this.handoff.closed();
  }
  /** The map opened (or is leaving by any path but the pinch back in): straight to walking, no easing. */
  leaveMap() { this.set('walk', true); this.resume = 0; this.mapAsk = false; this.held = false; this.quiet = 0; this.hold = 0; this.lock = 0.5; this.handoff.opened(); }

  /** Activity up high (a tap on the ground, a label) keeps the camera up. */
  touch() { this.idle = 0; }

  /** The camera at the current level, from the chase camera `walk` (the walking stop). */
  camera(walk: Cam): Cam { return scoutCamera(walk, this.level, this.aspect); }
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const pxOf = (c: Cam) => c.f / c.dp;

/**
 * Past high the camera tips over to look straight down: perspective, tilt and the hills' height all ease
 * away, and at 5 the ground is a flat plan, `mapEndPx` a tile across and square on the screen (`aspect`).
 */
function overCamera(t: number, aspect: number): Cam {
  const s = t * t * (3 - 2 * t), r0 = Math.tan(HIGH.pitch * Math.PI / 180), h0 = (PARTY_Y - HIGH.hy) / HIGH.px;
  const px = HIGH.px * Math.pow(mapEndPx / HIGH.px, s);
  // No perspective is a camera infinitely far off: ease the inverse of its distance to (nearly) nothing.
  const r = lerp(r0, aspect, s), dp = 1 / Math.max(1e-6, r0 / h0 * (1 - s));
  const flat = Math.min(1, t / 0.5);
  return camOf(px, HIGH.hero, Math.atan(r) * 180 / Math.PI, PARTY_Y - px * r * dp, Math.max(0.02, HIGH.vz * (1 - flat * flat * (3 - 2 * flat))));
}

/** The camera at scout level `level` (0 walking .. 4 high, up to 5 tipping over into the map). */
export function scoutCamera(walk: Cam, level: number, aspect = 1): Cam {
  if (level <= 0.001) return walk;
  if (level > LEVEL.high) return overCamera(Math.min(1, level - LEVEL.high), aspect);
  const wpx = pxOf(walk), wpitch = Math.atan2(walk.h, walk.dp) * 180 / Math.PI;
  const w = { px: wpx, pitch: wpitch, hy: walk.hy, hero: walk.heroScale, vz: walk.vz };
  const [a, b, t] = level <= 1 ? [w, HILL, level] : level <= 2 ? [HILL, BIRD, level - 1] : level <= 3 ? [BIRD, SKY, level - 2] : [SKY, HIGH, level - 3];
  const s = t * t * (3 - 2 * t);
  // Height grows geometrically so the climb feels even.
  const px = a.px * Math.pow(b.px / a.px, s);
  return camOf(px, lerp(a.hero, b.hero, s), lerp(a.pitch, b.pitch, s), lerp(a.hy, b.hy, s), lerp(a.vz, b.vz, s));
}

/**
 * The view from the airship's deck: out over the bow, the horizon between the bow and the balloon. The land under
 * the ship keeps its size, which is what tells the altitude. `k` 0 (`c` as it is) .. 1 (on deck).
 */
const DECK = { pitch: 24, hy: 100, flat: 3 };
export function deckCamera(c: Cam, k: number): Cam {
  if (k <= 0) return c;
  const flat = c.rv / (520 * (c.h / 10.1));
  return camOf(pxOf(c), c.heroScale, lerp(Math.atan2(c.h, c.dp) * 180 / Math.PI, DECK.pitch, k), lerp(c.hy, DECK.hy, k), c.vz, lerp(flat, DECK.flat, k));
}

/** Far-field distance, fog distance and far step for a scout level (detail drops with distance). */
export function scoutReach(level: number, far: number, fog: number) {
  const k = Math.max(0, Math.min(4, level));
  return { far: Math.round(far * (1 + k * 0.5)), fog: fog * (1 + k * 1.1), farStep: 1 + k * 0.35 };
}

/** Eye height above the party (tiles) at a level, for tests and tuning. */
export const eyeHeight = (walk: Cam, level: number) => scoutCamera(walk, level).h;

// ---- labels up high -------------------------------------------------------------------------

export interface LabelIn { text: string; x: number; y: number; d: number; prio: number; color?: string; /** The place it names: a tap on the label is a tap on it. */ lm?: { id?: string; kind?: string; name: string; p: import('./sphere').V3 } }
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
