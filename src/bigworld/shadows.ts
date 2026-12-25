// Cast shadows and the party's light (Todd 2026-12-14: "Make sure the shadows are accurate with regard
// to the trees, all the people, everything on the map, everything on the land, the rocks, and animals").
//
// One light casts at a time: the sun by day, the party's lanterns and staffs after dark. Every standing
// sprite (trees, rocks, peaks, reeds, landmarks, chests, monsters, townsfolk, wildlife, the heroes)
// throws its silhouette onto the ground: from the sun, all one way, long at sunrise and sunset and short
// at noon; from the party's lights, away from the party, longer the farther out it stands, fading at the
// edge of the light. Shadows are drawn on the ground, under every sprite, into one layer, so two
// overlapping shadows do not darken twice.
//
// Ground space is the camera's: lat (tiles to the right) and d (tiles ahead, depth). The party stands at
// lat 0, d = cam.dp.
import { colAt, pxAt, rowAt, type Cam } from './view3d';
import type { LitPoint } from '../lights';

/** How far the party's lights reach (tiles): ground lit and shadows cast within it. */
export const LAMP_REACH = 7;
/** Height (tiles) of the party's lights above the ground they walk on; up on the airship they hang higher. */
export const LAMP_H = 1.35;
/** Sun shadows are drawn this far ahead of the camera (tiles); they fade out over the last FADE. */
export const SUN_REACH = 34, SUN_FADE = 8;

export interface Light {
  kind: 'sun' | 'lamp';
  /** Overall shadow darkness 0..1. */
  a: number;
  /** Sun: the ground direction shadows fall (unit, camera ground space) and their length per height. */
  ul: number; ud: number; len: number;
  /** Lamp: its height above the ground (tiles; LAMP_H when left out). */
  h?: number;
}

/**
 * Which light casts this frame and how strongly. `sunElev` / `sunAz` in degrees, `camBearing` the
 * compass bearing of the camera's forward (degrees), `cloud` 0..1, `party` the party's lights 0..1,
 * `lampH` how high above the ground they are (tiles).
 */
export function castingLight(sunElev: number, sunAz: number, camBearing: number, cloud: number, party: number, lampH = LAMP_H): Light | null {
  const sunA = 0.34 * Math.max(0, Math.min(1, sunElev / 8)) * (1 - 0.85 * cloud);
  const lampA = 0.75 * party;
  if (Math.max(sunA, lampA) < 0.03) return null;
  if (lampA >= sunA) return { kind: 'lamp', a: lampA, ul: 0, ud: 0, len: 0, h: lampH };
  // Toward the sun on the ground (lat, d); the shadow falls the other way.
  const rel = (sunAz - camBearing) * Math.PI / 180;
  const len = Math.min(2.6, Math.max(0.35, 1 / Math.tan(Math.max(4, sunElev) * Math.PI / 180)));
  return { kind: 'sun', a: sunA, ul: -Math.sin(rel), ud: -Math.cos(rel), len };
}

/**
 * The shadow of a caster with its feet at camera ground (lat, d): the ground direction it falls, its
 * length per unit of height, and its darkness 0..1 (before the light's own), or null for none.
 */
export function shadowOf(L: Light, cam: Cam, lat: number, d: number): { ul: number; ud: number; len: number; a: number } | null {
  if (L.kind === 'sun') {
    if (d > cam.dp + SUN_REACH || d < 0.8) return null;
    const a = Math.min(1, (cam.dp + SUN_REACH - d) / SUN_FADE);
    return a > 0.02 ? { ul: L.ul, ud: L.ud, len: L.len, a } : null;
  }
  const dl = lat, dd = d - cam.dp, r = Math.hypot(dl, dd);
  if (r > LAMP_REACH || r < 0.5) return null;
  // A lantern held at about a third of a person's height: the farther out, the longer the shadow.
  // The higher the light, the shorter (Todd 2026-12-22: from the airship, as if the lamps stood on the ground).
  const len = Math.min(3.2, 0.45 + r / 2.2) * LAMP_H / (L.h ?? LAMP_H);
  const a = Math.min(1, (LAMP_REACH - r) / 2.5);
  return { ul: dl / r, ud: dd / r, len, a };
}

/**
 * The canvas transform (a, b, c, d, e, f, logical px) that lays a sprite drawn with its feet at the
 * origin flat on the ground as its shadow: its width stays across the screen, its height runs along
 * the ground direction (ul, ud), `len` tiles per tile of height. `x, y` the feet on screen, `k` the
 * sprite's scale, `dd` its depth.
 */
export function shadowMatrix(cam: Cam, x: number, y: number, dd: number, k: number, s: { ul: number; ud: number; len: number }, ref = SHADOW_REF): [number, number, number, number, number, number] {
  const lat = (x - colAt(cam, dd, 0)) * dd / cam.f;
  // One sprite pixel of height is k / pxAt tiles tall.
  const t = k / pxAt(cam, dd) * s.len;
  // One tile along the ground direction, on screen, averaged over a `ref`-px sprite's whole shadow (a
  // straight line from the feet to where its top really lands): the slope at the feet alone ran a long
  // shadow falling away from the camera past the horizon, a grey pillar up the sky (Todd 2026-12-16).
  const e = Math.max(0.5, Math.min(ref * t, s.ud < 0 ? (dd - 0.5) / -s.ud : Infinity));
  const x1 = colAt(cam, dd + s.ud * e, lat + s.ul * e), y1 = rowAt(cam, dd + s.ud * e) - rowAt(cam, dd);
  const vx = (x1 - x) / e, vy = y1 / e;
  return [k, 0, -vx * t, -vy * t, x, y];
}

/** Sprite height (px) the shadow's perspective is fitted to: a tree's crown (TREE_ART is 30..100). */
export const SHADOW_REF = 64;
/** The tallest sprite casting (px): a shadow never reaches past where one this tall would really end. */
const SHADOW_MAX = 128;

/**
 * The highest screen row a shadow cast at (y, dd) can reach: the true row where a SHADOW_MAX-px sprite's
 * shadow ends on level ground. -Infinity when it falls toward the camera or sideways (no limit needed).
 */
export function shadowTop(cam: Cam, y: number, dd: number, k: number, s: { ud: number; len: number }) {
  if (s.ud <= 0) return -Infinity;
  const end = dd + s.ud * SHADOW_MAX * k / pxAt(cam, dd) * s.len;
  // The feet's ground, carried out to the end's depth (ignores the planet's drop: a little high, safe).
  return cam.hy + (y - cam.hy) * dd / end;
}

/** Camera ground lateral offset (tiles) of a screen x at depth d. */
export const latAt = (cam: Cam, x: number, d: number) => (x - colAt(cam, d, 0)) * d / cam.f;

export interface Caster {
  rig?: import("../dimensional/rig").Rig;
  x: number; y: number; d: number; k: number;
  /** Draw the sprite's silhouette with its feet at the origin (any colour: the layer flattens it to shadow). */
  draw: (ctx: CanvasRenderingContext2D) => void;
  /** Clip by the terrain in front. The party's sprites are never hidden, but their shadows are (a wall in front covers them, keep aside). */
  clip: boolean;
  /** One of the party (holds the light: casts no shadow from it). */
  party?: boolean;
  /** Left open by the clip (the see-through ellipse round the party: its shadow shows there through a wall). */
  keep?: { x: number; y: number; rx: number; ry: number } | null;
}

/** The colour the ground goes in shadow (a cool dark, multiplied by the night tint later). */
const SHADOW_RGB = '12,16,34';
/** Far enough past the screen's edges (logical px) for a clip rect to cover it all. */
const W_PAD = 4096;

/**
 * Draw every caster's shadow into `layer` (cleared here) and lay it over the ground on `ctx`.
 * `clipOcc` clips a column range to what is in front at a depth (ground3d.ts).
 */
export function drawShadows(ctx: CanvasRenderingContext2D, layer: HTMLCanvasElement, base: number, cam: Cam, L: Light, casters: Caster[],
  clipOcc: (c: CanvasRenderingContext2D, x0: number, x1: number, d: number, keep: Caster['keep'], dS: number, bottom: number) => void) {
  const sx = layer.getContext('2d')!;
  sx.setTransform(1, 0, 0, 1, 0, 0);
  sx.globalCompositeOperation = 'source-over';
  sx.clearRect(0, 0, layer.width, layer.height);
  let n = 0;
  for (const c of casters) {
    if (c.party && L.kind === 'lamp') continue;
    const lat = latAt(cam, c.x, c.d);
    const s = shadowOf(L, cam, lat, c.d);
    if (!s) continue;
    const m = shadowMatrix(cam, c.x, c.y, c.d, c.k, s);
    sx.save();
    sx.setTransform(base, 0, 0, base, 0, 0);
    if (c.clip) {
      // The shadow reaches sideways as far as a tall tree's would (128 sprite px of height).
      const reach = Math.abs(m[2]) * 128 + 40 * c.k;
      // A shadow falling toward the camera lies on nearer ground: clip at its nearest point, not the feet.
      const near = Math.min(0, s.ud) * s.len * 100 * c.k / pxAt(cam, c.d);
      // The shadow's lowest row: sprite rows (feet at 0, up to 128 px tall, ~8 below) through the shear.
      const bottom = c.y + Math.max(-128 * m[3], 8 * Math.abs(m[3])) + 2;
      clipOcc(sx, c.x - reach, c.x + reach, c.d - 0.6 + near, c.keep, c.d - 0.6, bottom);
    }
    const top = shadowTop(cam, c.y, c.d, c.k, s);
    if (top > -Infinity) { sx.beginPath(); sx.rect(-W_PAD, top, 4 * W_PAD, 4 * W_PAD); sx.clip(); }
    sx.globalAlpha = s.a;
    sx.transform(...m);
    sx.imageSmoothingEnabled = false;
    c.draw(sx);
    sx.restore();
    n++;
  }
  if (!n) return 0;
  // Every pixel drawn becomes shadow, keeping its alpha (so one sprite's overlapping parts and two
  // overlapping shadows never darken twice past the strongest).
  sx.setTransform(1, 0, 0, 1, 0, 0);
  sx.globalCompositeOperation = 'source-in';
  sx.globalAlpha = 1;
  sx.fillStyle = `rgb(${SHADOW_RGB})`;
  sx.fillRect(0, 0, layer.width, layer.height);
  if (L.kind === 'lamp') lampFade(sx, base, cam);
  sx.globalCompositeOperation = 'source-over';
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = L.a;
  ctx.drawImage(layer, 0, 0);
  ctx.restore();
  return n;
}

/**
 * The night light map: the scene's tint everywhere, the party's lights adding back toward full colour
 * round each lantern and staff (and a beam ahead from a staff), for the multiply pass. `tint` 0..255
 * rgb, `lights` the lights on screen (logical px), `feetY` the party's feet row, `pxTile` screen px per
 * tile at the party, `beam` the ground points ahead of the party a staff's light reaches (screen px).
 */
export function drawLightMap(lx: CanvasRenderingContext2D, w: number, h: number, tint: number[], level: number,
  lights: LitPoint[], feetY: number, pxTile: number, beam: { x: number; y: number }[] | null) {
  lx.setTransform(1, 0, 0, 1, 0, 0);
  lx.globalCompositeOperation = 'source-over';
  lx.globalAlpha = 1;
  lx.fillStyle = `rgb(${tint.join(',')})`;
  lx.fillRect(0, 0, w, h);
  if (level <= 0 || !lights.length) return;
  lx.globalCompositeOperation = 'lighter';
  // Warm lamplight: adds back most of what the night took (a little less blue).
  const add = (k: number) => `rgba(${Math.round((255 - tint[0]) * k)},${Math.round((255 - tint[1]) * k * 0.86)},${Math.round((255 - tint[2]) * k * 0.6)},1)`;
  // The pool on the ground under each light (each adds a share; perspective flattens it).
  const pool = (x: number, y: number, r: number, k: number) => {
    lx.save();
    lx.translate(x, y);
    lx.scale(1, 0.55);
    const g = lx.createRadialGradient(0, 0, 0, 0, 0, r);
    g.addColorStop(0, add(k));
    g.addColorStop(0.5, add(k * 0.7));
    g.addColorStop(1, add(0));
    lx.fillStyle = g;
    lx.fillRect(-r, -r, 2 * r, 2 * r);
    lx.restore();
  };
  for (const l of lights) pool(l.x, l.foot ?? feetY, LAMP_REACH * pxTile * 1.3, 0.9 * level / lights.length);
  // Each light's own glow where it hangs (lights up the carrier and those beside it).
  for (const l of lights) {
    const r = (l.kind === 'staff' ? 2.2 : 1.6) * pxTile;
    const g = lx.createRadialGradient(l.x, l.y, 0, l.x, l.y, r);
    g.addColorStop(0, add(0.6 * level));
    g.addColorStop(1, add(0));
    lx.fillStyle = g;
    lx.fillRect(l.x - r, l.y - r, 2 * r, 2 * r);
  }
  // A staff's light shoots ahead: a cone along the ground in front of the party.
  if (beam && beam.length >= 3) {
    const s = lights.find(l => l.kind === 'staff');
    if (!s) { lx.globalCompositeOperation = 'source-over'; return; }
    const far = beam[Math.floor(beam.length / 2)];
    const g = lx.createLinearGradient(s.x, feetY, far.x, far.y);
    g.addColorStop(0, add(0.85 * level));
    g.addColorStop(0.6, add(0.5 * level));
    g.addColorStop(1, add(0));
    lx.fillStyle = g;
    // Brightest down its middle, fading out to its sides: one flat fan had hard edges, a triangle of light
    // from nowhere (Todd 2026-12-25).
    lx.globalAlpha = 1 / BEAM_STEPS;
    for (let i = 1; i <= BEAM_STEPS; i++) {
      const t = i / BEAM_STEPS;
      lx.beginPath();
      lx.moveTo(s.x, feetY);
      for (const q of beam) lx.lineTo(far.x + (q.x - far.x) * t, far.y + (q.y - far.y) * t);
      lx.closePath();
      lx.fill();
    }
    lx.globalAlpha = 1;
  }
  lx.globalCompositeOperation = 'source-over';
}

/** A staff's beam is laid in this many fans, each narrower: its sides fade out in as many steps. */
const BEAM_STEPS = 5;

/** The party's lights 0..1 for the darkness (out at dusk, full by night). */
export const partyLightLevel = (night: number, warm: number) => Math.max(0, Math.min(1, (night - 0.12) / 0.4 + warm * 0.25));

/** Lamp shadows fade out from this share of LAMP_REACH to nothing at LAMP_FADE_END of it. */
export const LAMP_FADE_START = 0.6, LAMP_FADE_END = 1.15;

/**
 * Lamp shadows end where the lantern light does: a tall tree's shadow from a light held low runs on for
 * twenty tiles, long dark streaks radiating across the unlit night ground (Todd 2026-12-17). Fades the
 * shadow layer to nothing round the party's spot on the ground, by its true size on screen ahead of the
 * party and behind it (perspective squashes the far half).
 */
function lampFade(sx: CanvasRenderingContext2D, base: number, cam: Cam) {
  const R = LAMP_REACH * LAMP_FADE_END, x = colAt(cam, cam.dp, 0), y = rowAt(cam, cam.dp);
  const rx = R * pxAt(cam, cam.dp);
  const ryFar = y - rowAt(cam, cam.dp + R);
  const ryNear = cam.dp - R > 0.5 ? rowAt(cam, cam.dp - R) - y : 4096;
  sx.globalCompositeOperation = 'destination-in';
  for (const [ry, top] of [[ryFar, true], [ryNear, false]] as const) {
    sx.save();
    sx.setTransform(base, 0, 0, base, 0, 0);
    sx.beginPath();
    sx.rect(-4096, top ? -4096 : y, 8192, 4096);
    sx.clip();
    sx.translate(x, y);
    sx.scale(1, Math.max(1, ry) / rx);
    const g = sx.createRadialGradient(0, 0, 0, 0, 0, rx);
    g.addColorStop(0, 'rgba(0,0,0,1)');
    g.addColorStop(LAMP_FADE_START / LAMP_FADE_END, 'rgba(0,0,0,1)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    sx.fillStyle = g;
    sx.fillRect(-rx * 4, -rx * 4, rx * 8, rx * 8);
    sx.restore();
  }
}
