// GB-135: which way a walker faces on screen, picked from how it moves.
//
// Todd: "When they're walking around in the town, they need animation and artwork for left and
// right, facing forwards for when they're moving down, and facing away for when they're moving up.
// Everybody in the town needs that."
//
// Screen space: +x right, +y DOWN (toward the camera). 'down' is the front view (face to the
// camera), 'up' the back view (walking away), 'left' / 'right' the side views. The dominant axis
// wins; on a near-diagonal the last facing is kept if it is one of the two candidates (no flicker
// on a 45° path); a vector of ~zero length keeps the last facing (standing still, idle pose).

export type Facing = 'down' | 'up' | 'left' | 'right';
export const FACINGS: readonly Facing[] = ['down', 'left', 'right', 'up'];

/** Shorter than this (any unit) counts as not moving: the last facing holds. */
export const STILL = 1e-4;
/** Near-diagonal band: the minor axis within this ratio of the major one keeps a matching last facing. */
export const DIAG_HOLD = 0.85;

/** The facing for a movement (dx, dy) in screen space (+y down); `last` holds when it is ~zero. */
export function facingFrom(dx: number, dy: number, last: Facing = 'down', still = STILL): Facing {
  if (!Number.isFinite(dx) || !Number.isFinite(dy) || Math.hypot(dx, dy) <= still) return last;
  const ax = Math.abs(dx), ay = Math.abs(dy);
  const h: Facing = dx > 0 ? 'right' : 'left', v: Facing = dy > 0 ? 'down' : 'up';
  if (Math.min(ax, ay) >= Math.max(ax, ay) * DIAG_HOLD && (last === h || last === v)) return last;
  return ax > ay ? h : v;
}

/** Face from (x0, y0) toward (x1, y1): an NPC turning to the party that came to talk. */
export function facingToward(x0: number, y0: number, x1: number, y1: number, last: Facing = 'down') {
  return facingFrom(x1 - x0, y1 - y0, last);
}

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
