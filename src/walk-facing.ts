// GB-135: which way a walker faces on screen, picked from how it moves.
//
// Todd: "When they're walking around in the town, they need animation and artwork for left and
// right, facing forwards for when they're moving down, and facing away for when they're moving up.
// Everybody in the town needs that."
// Todd (2026-12-14): "Can we render the characters in eight directions instead of just four,
// including all the corners like northeast and northwest?"
//
// Screen space: +x right, +y DOWN (toward the camera). 'down' is the front view (face to the
// camera), 'up' the back view (walking away), 'left' / 'right' the side views, and the four corners
// the 3/4 views in between ('down-right': facing the camera, turned to screen-right; 'up-left':
// walking away up and to the left). The heading picks one of eight 45° sectors; a heading near a
// sector edge keeps the last facing a little past it (HOLD), so a path at ~22.5° does not flicker;
// a vector of ~zero length keeps the last facing (standing still, idle pose).
//
// Heroes use all eight. Townsfolk keep the four cardinal views (their hats and aprons are drawn per
// cardinal side): cardinalFrom / toCardinal.

export type Cardinal = 'down' | 'up' | 'left' | 'right';
export type Diagonal = 'down-left' | 'down-right' | 'up-left' | 'up-right';
export type Facing = Cardinal | Diagonal;
/** The four cardinal facings. */
export const CARDINALS: readonly Cardinal[] = ['down', 'left', 'right', 'up'];
/** The four corners (3/4 views). */
export const DIAGONALS: readonly Diagonal[] = ['down-left', 'down-right', 'up-left', 'up-right'];
/** All eight facings. */
export const FACINGS: readonly Facing[] = [...CARDINALS, ...DIAGONALS];

const DEG = Math.PI / 180;
/** The eight facings clockwise from screen-up (seen from above: N, NE, E, SE, S, SW, W, NW). */
export const COMPASS: readonly Facing[] = ['up', 'up-right', 'right', 'down-right', 'down', 'down-left', 'left', 'up-left'];
/** Screen angle of a facing: 0 = up, + clockwise (right = 90°), in rad. */
export const facingAngle = (f: Facing) => COMPASS.indexOf(f) * 45 * DEG;

/** Shorter than this (any unit) counts as not moving: the last facing holds. */
export const STILL = 1e-4;
/** Hysteresis: the last facing holds this far past its sector's edge (a sector is ±22.5°). */
export const HOLD = 9 * DEG;
/** Near-diagonal band of the 4-way pick: the minor axis within this ratio of the major one keeps a matching last facing. */
export const DIAG_HOLD = 0.85;

const wrapA = (a: number) => { a = (a + Math.PI) % (2 * Math.PI); if (a < 0) a += 2 * Math.PI; return a - Math.PI; };

/**
 * The facing for a screen angle `a` (rad, 0 = up the screen, + clockwise): the nearest of the eight,
 * but `last` holds while `a` is within `hold` of its sector (22.5° + hold from its centre).
 */
export function facingAt(a: number, last: Facing | null = null, hold = HOLD): Facing {
  if (last && Math.abs(wrapA(a - facingAngle(last))) <= 22.5 * DEG + hold) return last;
  return COMPASS[((Math.round(wrapA(a) / (45 * DEG)) % 8) + 8) % 8];
}

/** The facing for a movement (dx, dy) in screen space (+y down); `last` holds when it is ~zero. */
export function facingFrom(dx: number, dy: number, last: Facing = 'down', still = STILL): Facing {
  if (!Number.isFinite(dx) || !Number.isFinite(dy) || Math.hypot(dx, dy) <= still) return last;
  return facingAt(Math.atan2(dx, -dy), last);
}

/** Face from (x0, y0) toward (x1, y1): an NPC turning to the party that came to talk. */
export function facingToward(x0: number, y0: number, x1: number, y1: number, last: Facing = 'down') {
  return facingFrom(x1 - x0, y1 - y0, last);
}

/**
 * The 4-way pick (townsfolk): the dominant axis wins; on a near-diagonal the last facing is kept if
 * it is one of the two candidates.
 */
export function cardinalFrom(dx: number, dy: number, last: Facing = 'down', still = STILL): Cardinal {
  const l = toCardinal(last);
  if (!Number.isFinite(dx) || !Number.isFinite(dy) || Math.hypot(dx, dy) <= still) return l;
  const ax = Math.abs(dx), ay = Math.abs(dy);
  const h: Cardinal = dx > 0 ? 'right' : 'left', v: Cardinal = dy > 0 ? 'down' : 'up';
  if (Math.min(ax, ay) >= Math.max(ax, ay) * DIAG_HOLD && (l === h || l === v)) return l;
  return ax > ay ? h : v;
}
export function cardinalToward(x0: number, y0: number, x1: number, y1: number, last: Facing = 'down') {
  return cardinalFrom(x1 - x0, y1 - y0, last);
}

/** A corner as a cardinal view (the profile it turns toward); cardinals unchanged. */
export function toCardinal(f: Facing): Cardinal {
  return f === 'down-left' || f === 'up-left' ? 'left' : f === 'down-right' || f === 'up-right' ? 'right' : f;
}
/** -1 for the facings that look to the screen's left, +1 to its right, 0 straight up or down. */
export const sideOf = (f: Facing) => f.endsWith('left') ? -1 : f.endsWith('right') ? 1 : 0;

/**
 * Per-walker memory for a frame loop: feed each walker's position every frame, get its facing.
 * Moves shorter than `still` per update keep the last facing (an idle walker keeps looking the
 * way it last walked).
 */
export class FacingTracker {
  private m = new Map<string | number, { x: number; y: number; f: Facing }>();
  /** still: moves this short keep the facing; jump: a move this long is a teleport (new map), not a step. */
  constructor(private still = 0.004, private first: Facing = 'down', private jump = 1.5) {}
  update(key: string | number, x: number, y: number): Facing {
    const o = this.m.get(key);
    if (!o) { this.m.set(key, { x, y, f: this.first }); return this.first; }
    const dx = x - o.x, dy = y - o.y, d = Math.hypot(dx, dy);
    if (d <= this.still) return o.f;
    if (d > this.jump) { o.x = x; o.y = y; return o.f; }
    o.f = facingFrom(dx, dy, o.f, 0);
    o.x = x; o.y = y;
    return o.f;
  }
  /** Turn a walker on purpose (an NPC facing the party), without moving it. */
  set(key: string | number, f: Facing) { const o = this.m.get(key); if (o) o.f = f; }
  get(key: string | number): Facing { return this.m.get(key)?.f ?? this.first; }
  clear() { this.m.clear(); }
}
