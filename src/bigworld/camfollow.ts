// Smooth camera follow for towns, castles and dungeons (Todd, t278u: the dungeon camera jittered in
// doorways and halls). Pure and frame-rate independent:
//  - a dead zone: the anchor moves only when the target leaves a small box around it, so the
//    per-step wobble of four heroes (their own pace, give-way, doorway squeezes) never reaches the view;
//  - a critically damped spring from the camera to the anchor (no overshoot, no ping-pong), integrated
//    with the closed-form step, so 30, 60 and 120 fps follow the same curve.
// Units are tiles. world.ts calls followStep() once per frame AFTER the party has moved.

export interface Follow { x: number; y: number; vx: number; vy: number; ax: number; ay: number }

/** Half-size of the dead zone (tiles) and the spring's response time (seconds, ~63% of the way). */
export const DEAD_ZONE = 0.35;
export const FOLLOW_TIME = 0.28;

export function followAt(x: number, y: number): Follow {
  return { x, y, vx: 0, vy: 0, ax: x, ay: y };
}

/** Move the dead-zone anchor just enough to keep the target inside the box. */
function deadZone(a: number, t: number, dz: number) {
  return t > a + dz ? t - dz : t < a - dz ? t + dz : a;
}

/** One axis of a critically damped spring toward `to` over `dt` (exact for constant `to`). */
function spring(x: number, v: number, to: number, dt: number, time: number): [number, number] {
  const w = 2 / Math.max(1e-3, time);
  const e = Math.exp(-w * dt);
  const d = x - to;
  const j = (v + w * d) * dt;
  return [to + (d + j) * e, (v - w * j) * e];
}

/** Advance the camera `f` toward target (tx, ty) by dt seconds. Returns f (mutated). */
export function followStep(f: Follow, tx: number, ty: number, dt: number, dz = DEAD_ZONE, time = FOLLOW_TIME): Follow {
  if (!(dt > 0)) return f;
  f.ax = deadZone(f.ax, tx, dz);
  f.ay = deadZone(f.ay, ty, dz);
  [f.x, f.vx] = spring(f.x, f.vx, f.ax, dt, time);
  [f.y, f.vy] = spring(f.y, f.vy, f.ay, dt, time);
  // Settle exactly once the motion is far below a screen pixel (keeps rounding stable at rest).
  if (Math.abs(f.x - f.ax) < 1e-4 && Math.abs(f.vx) < 1e-4) { f.x = f.ax; f.vx = 0; }
  if (Math.abs(f.y - f.ay) < 1e-4 && Math.abs(f.vy) < 1e-4) { f.y = f.ay; f.vy = 0; }
  return f;
}

/** Jump straight to a spot (new floor, entering a place): no easing across the map. */
export function followSnap(f: Follow, x: number, y: number): Follow {
  f.x = f.ax = x; f.y = f.ay = y; f.vx = f.vy = 0;
  return f;
}
