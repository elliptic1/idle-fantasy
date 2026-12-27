// A fight seen from any side (Todd 2026-12-27: "it would spin the camera in a circle around the fight so
// that I could just see it from whatever angle I wanted to"; and in Peaceful View "just be normal looking
// around, like I can look in any direction, up at the sky, or backwards behind me").
//
// The battle stage is laid out in canvas px for the view the fight is staged in (projection.ts). While the
// look-around has turned that view, each stage spot is taken back to the ground it stands on there, and put
// where the turned camera sees that ground. The camera turns about a pivot straight ahead of the party:
// `c` tiles ahead, the middle of the fight (it circles the fight), or -dp, the camera's own place (it turns
// where it stands, and the fight leaves the view like anything else on the ground).
// Pure (no DOM): world.ts and the tests share it.
import { groundAt, STAGE, stagePx, type MiniStage } from '../projection';
import { colAt, CX, drop, pxAt, rowAt, type Cam } from './view3d';

export interface FightView {
  /** The camera the stage is laid out for, and the one it is seen through. */
  ref: Cam; cam: Cam;
  /** The view's turn (radians, + = right) and its pivot (tiles ahead of the party). */
  yaw: number; c: number;
  /** Peaceful View's miniature stage, in `ref`. */
  mini: MiniStage | null;
}
export interface Seen { x: number; y: number; /** Its size, times that on the stage. */ k: number }

/** Nearer the lens than this (tiles) nothing is drawn. */
const NEAR = 1.6;
/** Sizes follow the distance only so far: on the stage itself the far row is hardly smaller than the near one. */
const DEPTH = 0.5;
/** Where a spot behind the camera is "seen": far off the canvas, so nothing tied to it shows either. */
const AWAY = 4000;

/** Camera depth of the ground `rel` tiles above the party's seen at row y (the inverse of rowAt). */
export function depthAt(c: Cam, y: number, rel = 0) {
  const k = Math.max(4, y - c.hy);
  let d = c.f * (c.h - rel * c.vz) / k;
  for (let i = 0; i < 6; i++) d = c.f * (c.h + drop(c, d) - rel * c.vz) / k;
  return Math.max(0.3, d);
}

/**
 * The circle a full-size fight fits in: its middle `c` ahead of the party and its radius `r`, both in units of the
 * camera's distance to the party (so they hold while the camera eases in and out).
 */
export function fightCircle(ref: Cam, spots: readonly { x: number; y: number; rel?: number }[]) {
  const at = spots.map(q => { const d = depthAt(ref, q.y, q.rel); return { lat: (q.x - CX) * d / ref.f, fwd: d - ref.dp }; });
  const f = at.map(q => q.fwd), c = (Math.min(...f) + Math.max(...f)) / 2;
  return { c: c / ref.dp, r: Math.max(...at.map(q => Math.hypot(q.lat, q.fwd - c))) / ref.dp };
}

/** Screen px either side of the middle the whole fight fits in, seen from the side. */
const FIT = 72;
/** The camera drawn back until a fight of radius `r` round `c` (tiles) fits from any side: `w` 0 its own place .. 1 all the way. */
export function backed(cam: Cam, c: number, r: number, w: number): Cam {
  const q = 1 + (Math.max(1, (cam.f * r / FIT - c) / cam.dp) - 1) * w;
  if (q === 1) return cam;
  const h = cam.h * q, dp = cam.dp * q, rv = cam.rv * q;
  return { ...cam, h, dp, rv, d1: dp + Math.sqrt(2 * rv * h), heroScale: cam.heroScale / q };
}

/** Where stage spot (x, y), on ground `rel` tiles above the party's, is seen (stage px); itself in the fight's own view. */
export function stageTo(v: FightView | null, x: number, y: number, rel = 0): Seen {
  if (!v) return { x, y, k: 1 };
  const m = v.mini, mk = m?.k ?? 1, cy = m ? m.y + (y - STAGE.feet) * mk : y;
  const d0 = depthAt(v.ref, cy, rel), lat = (x - CX) * mk * d0 / v.ref.f, fwd = d0 - v.ref.dp - v.c;
  const c = Math.cos(v.yaw), s = Math.sin(v.yaw), d = v.cam.dp + v.c + fwd * c + lat * s;
  if (d < NEAR) return { x: AWAY, y, k: 1 };
  const p = stagePx(colAt(v.cam, d, lat * c - fwd * s), rowAt(v.cam, d, rel), m);
  return { x: p.x, y: p.y, k: Math.pow(pxAt(v.cam, d) / pxAt(v.ref, d0), DEPTH) };
}

/** The stage's ground units (side, fwd) of the flat ground seen at canvas (x, y); null where none of it lies on the stage. */
export function stageFrom(v: FightView, x: number, y: number) {
  if (y <= v.cam.hy + 4) return null;
  const d = depthAt(v.cam, y), lat = (x - CX) * d / v.cam.f, fwd = d - v.cam.dp - v.c;
  const c = Math.cos(v.yaw), s = Math.sin(v.yaw), d0 = v.ref.dp + v.c + fwd * c - lat * s;
  if (d0 < 0.5) return null;
  const p = stagePx(colAt(v.ref, d0, lat * c + fwd * s), rowAt(v.ref, d0), v.mini);
  return groundAt(p.x, p.y);
}
