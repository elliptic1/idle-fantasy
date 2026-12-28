// What moves over the Starforge (starforge3d.ts): the captive star's glow and its beam into the sky, lightning
// leaping from it, smoke from the chimneys, and volcanoes that throw burning rock. Drawn over the blocks at the
// spots Ground3D found for them this frame (Ground3D.fires), near or far, by day and by night.
//
// Every puff, rock and bolt follows from the clock and its own number, so nothing is kept between frames.

/** A fire of the forge: what kind, how wide (tiles), and where from its part's middle (tiles, up from its ground). */
export interface Vent { kind: 'star' | 'crater' | 'stack'; u: number; v: number; h: number; r: number }
/** The same on screen: its spot, pixels per tile there, and the camera depth (tiles) it lies at. */
export interface Fire { kind: Vent['kind']; x: number; y: number; k: number; d: number; r: number; n: number }

const TAU = Math.PI * 2;
const rnd = (a: number, b: number) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
const fract = (x: number) => x - Math.floor(x);

const sprites = new Map<string, HTMLCanvasElement>();
function sprite(key: string, size: number, paint: (c: CanvasRenderingContext2D, size: number) => void) {
  let c = sprites.get(key);
  if (!c) {
    c = document.createElement('canvas'); c.width = c.height = size;
    paint(c.getContext('2d')!, size);
    sprites.set(key, c);
  }
  return c;
}
const glow = (r: number, g: number, b: number) => sprite(`g${r},${g},${b}`, 64, (c, s) => {
  const q = c.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  q.addColorStop(0, `rgba(${r},${g},${b},1)`); q.addColorStop(0.25, `rgba(${r},${g},${b},0.45)`); q.addColorStop(0.6, `rgba(${r},${g},${b},0.12)`); q.addColorStop(1, `rgba(${r},${g},${b},0)`);
  c.fillStyle = q; c.fillRect(0, 0, s, s);
});
/** A lump of smoke, 16 pixels across: billows lit from below by the fire (`hot`), a ragged rim. */
const puff = (n: number, hot: boolean) => sprite(`p${n}${hot}`, 16, (c, s) => {
  for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
    const dx = (x - 7.5) / 8, dy = (y - 7.5) / 8, r = Math.hypot(dx, dy) + 0.16 * Math.sin(Math.atan2(dy, dx) * (3 + n) + n * 2);
    if (r > 0.92 || (r > 0.74 && (x + y) & 1)) continue;
    const l = 0.75 + 0.35 * rnd((x >> 1) + n * 9, y >> 1), up = hot ? Math.max(0, dy + 0.35) : 0;
    c.fillStyle = `rgb(${(52 + 190 * up) * l | 0},${(42 + 62 * up) * l | 0},${(48 + 4 * up) * l | 0})`;
    c.fillRect(x, y, 1, 1);
  }
});

/** Is this fire's spot in view, not behind something nearer? */
export type Seen = (x: number, y: number, d: number) => boolean;

/** Smoke (with the sprites, at the fire's own depth): under the night's tint, as the land is. */
export function drawForgeSmoke(ctx: CanvasRenderingContext2D, f: Fire, clock: number, W: number, seen: Seen, few: boolean) {
  if (f.kind === 'star') return;
  const crater = f.kind === 'crater', n = few ? 8 : crater ? 16 : 11, rise = crater ? 62 : 34, was = ctx.globalAlpha;
  for (let q = 0; q < n; q++) {
    const a = fract(clock * (crater ? 0.055 : 0.075) + q / n + f.n * 0.37), wob = rnd(q, f.n);
    const r = (f.r * (0.55 + 0.3 * wob) + a * (crater ? 13 : 6.5)) * f.k;
    const x = f.x + (a * a * rise * 0.55 + (wob - 0.5) * f.r + Math.sin(a * 7 + q) * a * 3) * f.k, y = f.y - (a * rise + f.r * 0.3) * f.k;
    if (r < 0.7 || x + r < 0 || x - r > W || y + r < 0 || !seen(x, y, f.d)) continue;
    ctx.globalAlpha = was * 0.78 * Math.min(1, a * 9) * (1 - a) ** 0.8;
    const s = Math.max(2, Math.round(r * 2));
    ctx.drawImage(puff(q & 3, a < 0.3), Math.round(x - r), Math.round(y - r), s, s);
  }
  ctx.globalAlpha = was;
}

/** Light (after the night's tint, added to what is there): glows, the star's beam, burning rocks, sparks, lightning. */
export function drawForgeLight(ctx: CanvasRenderingContext2D, fires: readonly Fire[], clock: number, W: number, H: number, night: number, seen: Seen) {
  if (!fires.length) return;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const ball = (sp: HTMLCanvasElement, x: number, y: number, r: number, a: number) => { if (a > 0.01 && x + r > 0 && x - r < W && y + r > 0 && y - r < H) { ctx.globalAlpha = Math.min(1, a); ctx.drawImage(sp, x - r, y - r, r * 2, r * 2); } };
  const dot = (x: number, y: number, s: number, c: string, a: number) => { ctx.globalAlpha = a; ctx.fillStyle = c; ctx.fillRect(Math.round(x), Math.round(y), s, s); };
  for (const f of fires) {
    const flick = 0.86 + 0.09 * Math.sin(clock * 7.3 + f.n) + 0.05 * Math.sin(clock * 17.1 + f.n * 3), clear = seen(f.x, f.y, f.d);
    if (f.kind === 'stack') { if (clear) ball(glow(255, 96, 24), f.x, f.y, Math.max(3, f.r * 4 * f.k), (0.35 + 0.3 * night) * flick); continue; }
    if (f.kind === 'crater') {
      if (clear) ball(glow(255, 84, 20), f.x, f.y, Math.max(6, f.r * 3.4 * f.k), (0.5 + 0.35 * night) * flick);
      // An eruption every few seconds: rocks flung out of the crater, burning, trailing sparks.
      const T = 6.5 + rnd(f.n, 1) * 2, at = clock / T + rnd(f.n, 2), turn = Math.floor(at), s = (at - turn) * T;
      if (s > 4.4) continue;
      if (clear) ball(glow(255, 170, 60), f.x, f.y, Math.max(6, f.r * 4 * f.k), Math.max(0, 0.9 - s * 1.4));
      for (let q = 0; q < 14; q++) {
        const t = s - rnd(turn + q, f.n) * 0.9, side = (rnd(q, turn + f.n) - 0.5) * 26, up = 17 + 13 * rnd(q + 5, turn);
        for (let tail = 0; tail < 4; tail++) {
          const tt = t - tail * 0.07;
          if (tt < 0) break;
          const h = up * tt - 6.5 * tt * tt;
          if (h < -30) break;
          const x = f.x + side * tt * 0.45 * f.k, y = f.y - h * f.k;
          if (x < 0 || x >= W || y < 0 || y >= H || !seen(x, y, f.d - 14)) continue;
          dot(x, y, Math.max(1, Math.round((tail ? 0.7 : 1.1) * f.k)), tail ? '#d8431a' : '#ffd27a', (tail ? 0.7 - tail * 0.15 : 1) * Math.min(1, (h + 30) / 14));
        }
      }
      continue;
    }
    // The captive star: a pulse, a halo, and its beam up through the clouds.
    if (f.x < -90 || f.x > W + 90 || !clear) continue;
    const pulse = 0.85 + 0.15 * Math.sin(clock * 1.9), R = Math.max(13, f.r * 5.2 * f.k), bw = Math.max(2, f.r * 0.8 * f.k * pulse);
    const top = Math.max(0, f.y);
    for (const [w, a, c] of [[bw * 2.6, 0.1, '255,70,20'], [bw, 0.2, '255,150,60'], [bw * 0.36, 0.42, '255,236,190']] as const) {
      const g = ctx.createLinearGradient(0, 0, 0, Math.max(1, top));
      g.addColorStop(0, `rgba(${c},${a * 0.35})`); g.addColorStop(1, `rgba(${c},${a})`);
      ctx.globalAlpha = flick * (0.75 + 0.25 * night); ctx.fillStyle = g;
      ctx.fillRect(Math.round(f.x - w / 2), 0, Math.max(1, Math.round(w)), top);
    }
    ball(glow(255, 92, 26), f.x, f.y, R * (0.94 + 0.1 * pulse), 0.62 + 0.25 * night);
    ball(glow(255, 214, 130), f.x, f.y, R * 0.42, 0.75 * pulse);
    // Sparks drawn in to it, turning as they rise.
    for (let q = 0; q < 26; q++) {
      const a = fract(clock * (0.12 + 0.1 * rnd(q, 3)) + rnd(q, 4)), t = rnd(q, 5) * TAU + clock * 1.3 + a * 5, r = f.r * (4.2 - 3.4 * a);
      dot(f.x + Math.cos(t) * r * f.k, f.y + (1 - a) * f.r * 5 * f.k + Math.sin(t) * r * 0.3 * f.k, f.k > 1.6 ? 2 : 1, a > 0.6 ? '#ffe9a8' : '#ff8a30', 0.25 + 0.7 * a);
    }
    // Lightning from the star to the claws and towers round it.
    const beat = clock / 3.1, turn = Math.floor(beat), s = (beat - turn) * 3.1;
    if (s < 0.34 && f.k > 0.25) {
      const th = rnd(turn, 11) * TAU, len = (12 + 22 * rnd(turn, 12)) * f.k, ex = f.x + Math.cos(th) * len * 0.9, ey = f.y + (0.5 + 0.7 * rnd(turn, 13)) * len, m = 9;
      let px = f.x, py = f.y;
      ctx.lineWidth = f.k > 1.5 ? 1.5 : 1;
      for (let q = 1; q <= m; q++) {
        const u = q / m, j = u < 1 ? (rnd(turn * 3 + q, 14 + Math.floor(s * 12)) - 0.5) * len * 0.24 : 0;
        const x = f.x + (ex - f.x) * u + j, y = f.y + (ey - f.y) * u + j * 0.6;
        ctx.globalAlpha = 1 - s / 0.4; ctx.strokeStyle = q & 1 ? '#ffb070' : '#fff0d8';
        ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(x, y); ctx.stroke();
        px = x; py = y;
      }
      ball(glow(255, 170, 90), px, py, Math.max(3, 4 * f.k), 0.8 * (1 - s / 0.4));
    }
  }
  ctx.restore();
}

/** Ash and embers on the wind near the forge (k: how near, 0..1). */
export function drawForgeAsh(ctx: CanvasRenderingContext2D, clock: number, W: number, H: number, k: number) {
  const n = Math.round(34 * k), was = ctx.globalAlpha;
  for (let q = 0; q < n; q++) {
    const v = 0.05 + 0.09 * rnd(q, 21), a = fract(clock * v + rnd(q, 22)), hot = q % 3 !== 0;
    const x = fract(rnd(q, 23) + clock * 0.018 * (1 + rnd(q, 24)) + 0.03 * Math.sin(clock * 0.9 + q)) * W;
    const y = hot ? H * (1 - a) : H * a;
    ctx.globalAlpha = was * Math.min(1, a * 6, (1 - a) * 4) * (hot ? 0.55 + 0.4 * Math.sin(clock * 6 + q * 2) : 0.5);
    ctx.fillStyle = hot ? (q & 1 ? '#ff9a3a' : '#e2501e') : '#6a5a60';
    ctx.fillRect(Math.round(x), Math.round(y), q % 7 ? 1 : 2, 1);
  }
  ctx.globalAlpha = was;
}
