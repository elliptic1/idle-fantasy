// Looking around (Todd 2026-12-26: "I tap and hold on that button and drag my thumb around, it
// makes the camera spin all around, up and down. I could look up into the night sky"). Picked from the HUD
// tools, drags anywhere on the world turn and tilt the view, which stays put between them (2026-12-27), and only it: the party's heading, its path and the camera that follows it
// (loosecam.ts) are never touched, and on Done the view eases back behind the party.
//
// The chase camera is a pinhole with lens shift (view3d.ts), which can never reach the zenith. So looking
// up, the sky (celestial.ts, starglobe.ts) goes through a truly tilted pinhole, and the ground through the
// lens-shift camera that meets it at the horizon, in row and in scale. Looking down, the camera climbs
// over the party with less and less perspective, as the scout camera does on its way to the map.
// Pure state and math; world.ts draws it.
import type { Tilt } from './celestial';
import { drop, type Cam } from './view3d';

const DEG = Math.PI / 180;
/** Radians of view a CSS px of drag turns and tilts. */
export const YAW_PX = 0.8 * DEG, PITCH_PX = 0.7 * DEG;
/** How far the view tilts: straight up, and down to a steep look over the party. */
export const PITCH_UP = 90 * DEG, PITCH_DOWN = -60 * DEG;
/** Seconds the view takes back to the chase view, and how quickly it follows the thumb (1/s). */
export const BACK = 0.5;
const FOLLOW = 20;
/** Looking straight up: the zenith's screen row, and the focal length (px). */
export const ZENITH_Y = 160, ZENITH_F = 190;
/** The ground tips no further than this (its projection has no 90°); by then it is far below the screen. */
const GROUND_MAX = 80 * DEG;
/** The highest the camera climbs to clear a hill (times its own height). */
const LIFT_MAX = 2.5;

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (t: number) => { const u = Math.max(0, Math.min(1, t)); return u * u * (3 - 2 * u); };
/** An angle the short way round (-π..π). */
export const wrapRad = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export class LookAround {
  /** The view's turn from the chase view (radians, + = right) and tilt (+ = up), as drawn. */
  yaw = 0;
  pitch = 0;
  /** The camera's height, times its own: over 1 to clear a hill it swung into. */
  lift = 1;
  /** It is on: from press() to release(). */
  held = false;
  private toYaw = 0;
  private toPitch = 0;
  /** On its way back: seconds since it began (-1: it is not), and from where. */
  private back = -1;
  private fromYaw = 0;
  private fromPitch = 0;
  private blocked = false;
  /** How far up it may tilt now: the sky, or level during a fight it circles (eased, so a fight brings the view down gently). */
  private top = PITCH_UP;

  /** The view is off the chase view (at rest nothing about the camera changes). */
  get on() { return this.yaw !== 0 || this.pitch !== 0 || this.lift !== 1; }

  press() { this.held = true; this.stay(); }
  /** A drag of (dx, dy) CSS px: right looks right, up looks up. */
  drag(dx: number, dy: number) {
    if (!this.held || this.blocked) return;
    if (this.back >= 0) this.stay();
    this.toYaw += dx * YAW_PX;
    this.toPitch = Math.max(PITCH_DOWN, Math.min(this.top, this.toPitch - dy * PITCH_PX));
  }
  release() { this.held = false; this.goBack(); }

  /** The chase camera faces the view's way now (world.ts lookTap): no turn is left, only the tilt. */
  faced() { this.yaw = 0; this.stay(); }

  /** Back at rest at once, the button let go: the overworld is not drawn from here on (an interior). */
  drop() { this.held = false; this.yaw = this.pitch = 0; this.lift = 1; this.stay(); }

  /** One frame. `allowed`: the view is the player's now (no scene or interior). `top`: the highest it may tilt. */
  step(dt: number, allowed: boolean, top = PITCH_UP) {
    this.blocked = !allowed;
    this.top = top >= this.top ? top : Math.max(top, Math.min(this.top, Math.max(this.pitch, top)) - dt * 2.5);
    this.toPitch = Math.min(this.toPitch, this.top);
    if (!allowed) this.goBack();
    if (this.back >= 0) {
      this.back += dt;
      const k = this.back >= BACK ? 0 : 1 - smooth(this.back / BACK);
      this.yaw = this.fromYaw * k; this.pitch = this.fromPitch * k;
      if (!k) { this.yaw = this.pitch = 0; this.stay(); }
    } else if (this.held) {
      const k = 1 - Math.exp(-dt * FOLLOW);
      this.yaw += (this.toYaw - this.yaw) * k;
      this.pitch += (this.toPitch - this.pitch) * k;
    }
  }

  /** Ease the camera's height toward `want` times its own (clearance): up quickly, down gently. */
  raise(want: number, dt: number) {
    this.lift += (want - this.lift) * (1 - Math.exp(-dt * (want > this.lift ? 14 : 7)));
    if (Math.abs(this.lift - want) < 0.003) this.lift = want;
  }

  private stay() { this.back = -1; this.toYaw = this.yaw; this.toPitch = this.pitch; }
  /** Back to the chase view, the short way round. */
  private goBack() {
    if (this.back >= 0 || (this.yaw === 0 && this.pitch === 0)) return;
    this.back = 0; this.fromYaw = this.yaw = wrapRad(this.yaw); this.fromPitch = this.pitch;
  }
}

/**
 * How much higher (times its height) the camera must be to see the party over the ground between them once
 * the view has turned `yaw`: `rise(d)` is the ground's height above the party's at camera depth d (tiles).
 */
export function clearance(c: Cam, yaw: number, rise: (d: number) => number) {
  const w = smooth(Math.abs(wrapRad(yaw)) / (25 * DEG));
  if (w <= 0) return 1;
  let h = c.h;
  for (let i = 0; i <= 14; i++) { const t = i / 20; h = Math.max(h, (rise(t * c.dp) * c.vz + 0.3) / (1 - t)); }
  return 1 + (Math.min(LIFT_MAX, h / c.h) - 1) * w;
}

/** The camera `k` times as high; the party's row stays where it is. */
export function raised(c: Cam, k: number): Cam {
  if (k === 1) return c;
  const h = c.h * k;
  return { ...c, h, hy: c.hy - c.f * (h - c.h) / c.dp, d1: c.dp + Math.sqrt(2 * c.rv * h) };
}

/** The tilted pinhole for the sky, or undefined when the view is not tilted up. */
export function lookSky(c: Cam, pitch: number): Tilt | undefined {
  if (pitch <= 0) return undefined;
  const k = smooth(pitch / PITCH_UP);
  return { f: lerp(c.f, ZENITH_F, k), py: lerp(c.hy, ZENITH_Y, k), pitch };
}

/** The ground's camera with the view tilted by `pitch`; at 0 the very camera it was given. */
export function lookCam(c: Cam, pitch: number): Cam {
  if (pitch === 0) return c;
  if (pitch > 0) {
    const s = lookSky(c, pitch)!, t = Math.min(pitch, GROUND_MAX), f = s.f / Math.cos(t);
    return { ...c, hy: s.py + s.f * Math.tan(t), f, heroScale: c.heroScale * f / c.f };
  }
  const s = smooth(pitch / PITCH_DOWN), r0 = c.h / c.dp, out = 1 - 0.12 * s;
  // Up high the camera is far off and steep already: it tilts further instead of standing much farther away.
  const steep = Math.max(1, r0 * lerp(1, 1.45, smooth((c.dp - 60) / 80))), away = Math.max(c.dp, Math.min(c.dp / 0.3, 150));
  const px = c.f / c.dp * out, r = lerp(r0, steep, s), dp = 1 / lerp(1 / c.dp, 1 / away, s), h = r * dp, rv = c.rv * h / c.h;
  const row = c.hy + c.f * (c.h + drop(c, c.dp)) / c.dp;
  return { f: px * dp, h, dp, hy: row - px * h, rv, d1: dp + Math.sqrt(2 * rv * h), vz: c.vz * (1 - 0.7 * s), heroScale: c.heroScale * out };
}
