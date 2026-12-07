// Battle particles in screen space: impact bursts, element trails, guard reactions.
//
// One fixed pool (no per-frame allocation), drawn as tiny rectangles at the canvas's native
// 180x320 resolution, so it stays cheap on mid-range phones. Everything fades out smoothly:
// no white flashes, no blinking, nothing that moves the camera. gear-fx.ts decides WHAT
// each item does; this file only animates it.
import { box } from './art';
import type { Feel, Guard } from './gear-fx';

type Ctx = CanvasRenderingContext2D;

/** Particle kinds. */
export const P = { spark: 0, splinter: 1, dust: 2, ember: 3, shard: 4, wisp: 5, mote: 6, drip: 7, bolt: 8, ray: 9 } as const;
const GRAVITY = [140, 170, -4, -18, 150, 10, -10, 110, 0, 0];
const DRAG = [3.5, 1.5, 4, 1.2, 1.5, 2, 1.5, 0.6, 0, 0];

const N = 112;
const live = new Uint8Array(N);
const kind = new Uint8Array(N);
const x = new Float32Array(N), y = new Float32Array(N);
const vx = new Float32Array(N), vy = new Float32Array(N);
const age = new Float32Array(N), life = new Float32Array(N);
const size = new Uint8Array(N);
const col: string[] = new Array(N).fill('#fff');
const col2: string[] = new Array(N).fill('#fff');
let cursor = 0;
let scale = 1;   // 0.5 with prefers-reduced-motion: half the particles, nothing else changes

export function setReducedFx(on: boolean) { scale = on ? 0.5 : 1; }

function spawn(k: number, px: number, py: number, pvx: number, pvy: number, l: number, c: string, c2: string, s = 1) {
  let slot = -1;
  for (let n = 0; n < N; n++) { const j = (cursor + n) % N; if (!live[j]) { slot = j; break; } }
  if (slot < 0) slot = cursor;   // pool full: recycle the oldest-ish
  cursor = (slot + 1) % N;
  live[slot] = 1; kind[slot] = k; x[slot] = px; y[slot] = py; vx[slot] = pvx; vy[slot] = pvy;
  age[slot] = 0; life[slot] = l; col[slot] = c; col2[slot] = c2; size[slot] = s;
}

/** n particles of kind k fanning out from (px, py). `up` biases them upward (radians spread around straight up when > 0). */
export function burst(k: number, px: number, py: number, n: number, c: string, c2: string, speed: number, l: number, spread = Math.PI * 2, dir = -Math.PI / 2) {
  n = Math.max(1, Math.round(n * scale));
  for (let i = 0; i < n; i++) {
    const a = dir + (Math.random() - 0.5) * spread;
    const v = speed * (0.45 + Math.random() * 0.75);
    spawn(k, px + (Math.random() - 0.5) * 3, py + (Math.random() - 0.5) * 3, Math.cos(a) * v, Math.sin(a) * v, l * (0.7 + Math.random() * 0.5), i & 1 ? c2 : c, i & 1 ? c : c2, k === P.dust ? 2 : 1);
  }
}

/** The impact of a weapon blow at (px, py) on the foe; `side` is -1/1 (which way the blow travels). */
export function impactFx(f: Feel, px: number, py: number, crit: boolean, side: number) {
  const n = f.sparks * (crit ? 1.5 : 1);
  const away = side < 0 ? -Math.PI * 0.25 : -Math.PI * 0.75;
  switch (f.impact) {
    case 'thunk':
      burst(P.splinter, px, py, n, f.sparkColor, f.sparkColor2, 46, 0.5, 1.6, away);
      burst(P.dust, px, py + 2, 2, '#d8c8a4', '#bfae8a', 10, 0.35);
      break;
    case 'dust':
      burst(P.dust, px, py, n * 0.8, f.sparkColor, f.sparkColor2, 16, 0.45);
      burst(P.splinter, px, py, 3, '#8e8c98', '#5c5a66', 40, 0.4, 1.4, away);
      break;
    case 'spark':
      burst(P.spark, px, py, n, f.sparkColor, f.sparkColor2, 70, 0.26, 2.2, away);
      break;
    case 'ring':
      burst(P.spark, px, py, n, f.sparkColor, f.sparkColor2, 76, 0.28, 2.4, away);
      burst(P.mote, px, py, 3, f.trailCore, f.trailColor, 14, 0.5);
      break;
    case 'shard':
      burst(P.shard, px, py, n, f.trailCore, f.trailColor, 60, 0.45, 2.6, away);
      break;
    case 'arcane':
      burst(P.mote, px, py, n * 0.7, f.sparkColor, f.sparkColor2, 26, 0.5);
      burst(P.ray, px, py, 4, f.sparkColor2, f.sparkColor, 0, 0.22);
      break;
    case 'fire':
      burst(P.spark, px, py, n, f.sparkColor, f.sparkColor2, 64, 0.3);
      burst(P.ember, px, py, f.linger, f.sparkColor, f.trailColor, 18, 0.95);
      break;
    case 'ice':
      burst(P.shard, px, py, n, f.trailCore, f.trailColor, 56, 0.5, 2.8, away);
      burst(P.mote, px, py, f.linger, f.trailCore, f.sparkColor, 10, 0.8);
      break;
    case 'storm':
      burst(P.bolt, px, py, crit ? 3 : 2, f.trailCore, f.trailColor, 0, 0.16);
      burst(P.spark, px, py, n, f.sparkColor, f.sparkColor2, 80, 0.22);
      break;
    case 'shadow':
      burst(P.wisp, px, py, n * 0.8, f.sparkColor, f.sparkColor2, 18, 0.6);
      burst(P.wisp, px, py, f.linger, f.trailColor, f.sparkColor2, 8, 0.9);
      break;
    case 'holy':
      burst(P.ray, px, py, crit ? 8 : 6, f.trailCore, f.trailColor, 0, 0.3);
      burst(P.mote, px, py, f.linger, f.trailCore, f.sparkColor2, 12, 0.9);
      break;
    case 'venom':
      burst(P.drip, px, py, n, f.sparkColor, f.sparkColor2, 34, 0.6, 2.2);
      break;
  }
}

/** One trail particle shed at the weapon tip during an element swing. */
export function trailFx(f: Feel, px: number, py: number) {
  if (!f.el || Math.random() > 0.55 * scale) return;
  const k = f.el === 'fire' ? P.ember : f.el === 'ice' ? P.shard : f.el === 'storm' ? P.spark : f.el === 'shadow' ? P.wisp : f.el === 'holy' ? P.mote : P.drip;
  spawn(k, px, py, (Math.random() - 0.5) * 12, -4 - Math.random() * 6, 0.35 + Math.random() * 0.25, f.sparkColor, f.trailColor);
}

/** A struck hero's guard: metal deflects sparks up and away, cloth puffs. */
export function guardFx(gd: Guard, px: number, py: number, side: number) {
  if (gd.kind === 'cloth') { burst(P.dust, px, py, gd.sparks, gd.spark, '#d8c8a4', 12, 0.35); return; }
  burst(P.spark, px, py, gd.sparks, gd.spark, gd.shine, 58, 0.24, 1.5, side < 0 ? -Math.PI * 0.75 : -Math.PI * 0.25);
}

export function stepFx(dt: number) {
  for (let i = 0; i < N; i++) {
    if (!live[i]) continue;
    age[i] += dt;
    if (age[i] >= life[i]) { live[i] = 0; continue; }
    const k = kind[i];
    const d = Math.exp(-DRAG[k] * dt);
    vx[i] *= d; vy[i] = vy[i] * d + GRAVITY[k] * dt;
    if (k === P.ember || k === P.wisp) vx[i] += Math.sin((age[i] + i) * 9) * 18 * dt;   // gentle wobble
    x[i] += vx[i] * dt; y[i] += vy[i] * dt;
  }
}

export function fxCount() { let n = 0; for (let i = 0; i < N; i++) n += live[i]; return n; }

export function drawFx(ctx: Ctx) {
  const a0 = ctx.globalAlpha;
  for (let i = 0; i < N; i++) {
    if (!live[i]) continue;
    const u = age[i] / life[i], k = kind[i];
    ctx.globalAlpha = a0 * (u < 0.6 ? 1 : 1 - (u - 0.6) / 0.4);
    const px = x[i], py = y[i];
    if (k === P.spark) {
      // a 2px streak along its motion, bright head
      box(ctx, col2[i], px - Math.sign(vx[i]), py - Math.sign(vy[i]), 1, 1);
      box(ctx, u < 0.4 ? col[i] : col2[i], px, py, 1, 1);
    } else if (k === P.splinter) box(ctx, col[i], px, py, (i & 1) + 1, 2 - (i & 1));
    else if (k === P.dust) { const s = size[i] + Math.round(u * 2); box(ctx, col[i], px - s / 2, py - s / 2, s, s); }
    else if (k === P.ember) { box(ctx, u < 0.5 ? col[i] : col2[i], px, py, 1, 1); if (u < 0.3) box(ctx, col2[i], px, py + 1, 1, 1); }
    else if (k === P.shard) box(ctx, i & 1 ? col[i] : col2[i], px, py, 1, 2);
    else if (k === P.wisp) box(ctx, col[i], px, py, 2, 1);
    else if (k === P.mote) box(ctx, col[i], px, py, 1, 1);
    else if (k === P.drip) { box(ctx, col[i], px, py, 1, 2); }
    else if (k === P.bolt) {
      // jagged 4-segment crackle, fixed shape per particle (hashed from its slot)
      ctx.globalAlpha = a0 * (1 - u) * 0.9;
      let cx = px, cy = py - 12;
      for (let s = 0; s < 4; s++) {
        const nx = px + (((i * 7 + s * 13) % 9) - 4), ny = cy + 4;
        const steps = Math.max(Math.abs(nx - cx), 4);
        for (let t = 0; t <= steps; t++) box(ctx, t & 1 ? col2[i] : col[i], cx + (nx - cx) * t / steps, cy + (ny - cy) * t / steps, 1, 1);
        cx = nx; cy = ny;
      }
    } else if (k === P.ray) {
      // a short radial ray that grows out from the contact point
      const ang = (i * 2.399) % (Math.PI * 2), r0 = 3 + u * 6, r1 = r0 + 3;
      for (let r = r0; r <= r1; r++) box(ctx, r === r0 ? col[i] : col2[i], px + Math.cos(ang) * r, py + Math.sin(ang) * r, 1, 1);
    }
  }
  ctx.globalAlpha = a0;
}

// ---- a glint swept across an icon, clipped to its silhouette ------------------------------------
let scratch: HTMLCanvasElement | null = null;
/** Draw `img` at (dx, dy, s x s) with a light band at progress u (0..1) clipped to its pixels. */
export function glintOver(ctx: Ctx, img: HTMLCanvasElement, dx: number, dy: number, s: number, u: number, color: string, alpha: number) {
  if (!scratch) { scratch = document.createElement('canvas'); scratch.width = scratch.height = 24; }
  const c = scratch.getContext('2d')!;
  c.globalCompositeOperation = 'source-over';
  c.clearRect(0, 0, 24, 24);
  c.drawImage(img, 0, 0);
  c.globalCompositeOperation = 'source-atop';
  c.globalAlpha = alpha;
  c.fillStyle = color;
  const band = -8 + 40 * u;
  for (let yy = 0; yy < 24; yy++) c.fillRect(Math.round(band - yy * 0.7), yy, 3, 1);
  c.globalAlpha = 1;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(scratch, dx, dy, s, s);
}
