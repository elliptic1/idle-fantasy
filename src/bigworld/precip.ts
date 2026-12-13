// Sky and weather drawing (t389u): a separate pass the 3D renderer's owner calls, so ground3d.ts
// stays untouched. Pooled particles with a hard cap (no allocation per frame), integer-pixel boxes
// only, so it stays cheap on phones.
//
//   drawSkyLayer   behind everything standing (after the ground image): stars, moon, rainbow,
//                  clipped to the open sky above the skyline.
//   Precip.draw    over the scene, before the light tint: rain streaks + splashes, or snow.
//   drawNightLamps after the light tint: warm lit windows that the night darkening doesn't dull.
//   drawFlash      lightning, last.

import { smooth, type DayLight } from './sky';
import { MOON_LOW, moonPosition, SKY_STARS, skyPoint, type SkyView } from './celestial';
import type { BowView, SunPos } from './rainbow';

type Ctx = CanvasRenderingContext2D;

export const RAIN_CAP = 150;
export const SNOW_CAP = 110;
export const SPLASH_CAP = 40;

interface Drop { x: number; y: number; v: number; len: number; life: number; floor: number }

/** Pooled rain or snow; `wet` 0..1 sets how many of the pool are live. */
export class Precip {
  private drops: Drop[] = Array.from({ length: Math.max(RAIN_CAP, SNOW_CAP) }, () => ({ x: 0, y: -1, v: 0, len: 0, life: 0, floor: 0 }));
  private splashes: { x: number; y: number; t: number }[] = Array.from({ length: SPLASH_CAP }, () => ({ x: 0, y: 0, t: 1 }));
  private si = 0;
  private live = 0;
  private seed = 0x2468ace;

  constructor(private W: number, private H: number) {}

  private rnd() { this.seed = (Math.imul(this.seed ^ (this.seed >>> 15), 0x2c1b3c6d) + 0x6d2b79f5) >>> 0; return this.seed / 4294967296; }

  private spawn(d: Drop, snow: boolean, anywhere: boolean) {
    d.x = this.rnd() * (this.W + 40) - 20;
    d.y = anywhere ? this.rnd() * this.H : -6 - this.rnd() * 30;
    d.v = snow ? 14 + this.rnd() * 14 : 230 + this.rnd() * 120;
    d.len = snow ? (this.rnd() < 0.25 ? 2 : 1) : 4 + Math.floor(this.rnd() * 4);
    d.life = this.rnd() * 6.28;
    // Rain lands somewhere on the ground (lower two thirds), splashing there.
    d.floor = this.H * (0.42 + this.rnd() * 0.58);
  }

  /** Advance and draw. `wind` in px/s sideways; `turn` shifts everything when the camera turns. */
  draw(ctx: Ctx, dt: number, kind: 'rain' | 'snow' | null, wet: number, wind: number, turn: number) {
    const cap = kind === 'snow' ? SNOW_CAP : RAIN_CAP;
    const want = kind ? Math.round(cap * Math.min(1, wet)) : 0;
    const snow = kind === 'snow';
    // Grow the live count gradually so a shower starts from the top, not everywhere at once.
    while (this.live < want) this.spawn(this.drops[this.live++], snow, false);
    if (this.live > want) this.live = want;
    if (this.live === 0 && this.splashes.every(s => s.t >= 1)) return;
    ctx.save();
    if (snow) {
      ctx.fillStyle = '#ffffff';
      for (let i = 0; i < this.live; i++) {
        const d = this.drops[i];
        d.life += dt * 1.7;
        d.y += d.v * dt;
        d.x += (wind * 0.4 + Math.sin(d.life) * 9) * dt + turn;
        if (d.y > this.H + 2) this.spawn(d, true, false);
        if (d.x < -24) d.x += this.W + 44; else if (d.x > this.W + 24) d.x -= this.W + 44;
        ctx.globalAlpha = 0.6 + 0.4 * (d.len - 1);
        ctx.fillRect(Math.floor(d.x), Math.floor(d.y), d.len, d.len);
      }
    } else {
      const slant = (wind + 30) / 300;
      ctx.fillStyle = '#c8d8f0';
      for (let i = 0; i < this.live; i++) {
        const d = this.drops[i];
        d.y += d.v * dt;
        d.x += d.v * slant * dt + turn;
        if (d.y > d.floor) {
          const s = this.splashes[this.si];
          this.si = (this.si + 1) % SPLASH_CAP;
          if (this.rnd() < 0.5) { s.x = d.x; s.y = d.floor; s.t = 0; }
          this.spawn(d, false, false);
          continue;
        }
        if (d.x < -24) d.x += this.W + 44; else if (d.x > this.W + 24) d.x -= this.W + 44;
        ctx.globalAlpha = 0.36 + (i % 3) * 0.14;
        // A slanted streak, one pixel wide, stepped so it stays crisp.
        const x0 = Math.floor(d.x), y0 = Math.floor(d.y), sx = slant * d.len;
        ctx.fillRect(x0, y0, 1, Math.ceil(d.len / 2));
        ctx.fillRect(Math.floor(x0 + sx / 2), y0 + Math.ceil(d.len / 2), 1, Math.floor(d.len / 2));
      }
    }
    // Splash rings: a little crown then a flat ripple.
    ctx.fillStyle = '#dce8ff';
    for (const s of this.splashes) {
      if (s.t >= 1) continue;
      s.t += dt * 3.2;
      s.x += turn;
      const k = s.t;
      ctx.globalAlpha = 0.55 * (1 - k);
      const x = Math.floor(s.x), y = Math.floor(s.y);
      if (k < 0.4) { ctx.fillRect(x - 1, y - 1, 1, 1); ctx.fillRect(x + 1, y - 1, 1, 1); ctx.fillRect(x, y - 2, 1, 1); }
      else { const r = 1 + Math.floor(k * 3); ctx.fillRect(x - r, y, 1, 1); ctx.fillRect(x + r, y, 1, 1); }
    }
    ctx.restore();
  }

  /** Live particle count (tests). */
  get count() { return this.live; }
}

/**
 * Stars, the sun, the moon and the rainbow in the open sky. Each is fixed to a world direction and put
 * on screen through the camera (celestial.ts skyPoint, `view`), so they all turn together with the
 * land; the sun and moon follow the day (`sun`, rainbow.ts sunPosition). The rainbow (`bow`) is placed
 * by the caller the same way; `bowA` is its 0..1 strength. `skyTop(x)` is the skyline row.
 */
export function drawSkyLayer(ctx: Ctx, W: number, L: DayLight, cloud: number, bow: BowView | null, bowA: number, clock: number, skyTop: (x: number) => number, view: SkyView, sun: SunPos) {
  const starA = L.stars * (1 - cloud * 0.9);
  const tops: number[] = [];
  for (let x = 0; x < W; x += 4) tops.push(skyTop(x));
  const topAt = (x: number) => tops[Math.max(0, Math.min(tops.length - 1, Math.floor(x / 4)))];
  ctx.save();
  // The sun: a low sun sits on the hills at dawn and dusk; at midday it is above the view.
  const sunA = smooth(-4, 1, sun.elev) * (1 - cloud * 0.85);
  const sp = sunA > 0.02 ? skyPoint(sun.az, sun.elev, view) : null;
  if (sp && sp.x > -16 && sp.x < W + 16 && sp.y > -16) {
    clipSky(ctx, W, topAt);
    const warm = Math.max(L.warm, 1 - smooth(4, 14, sun.elev));
    const glow = ctx.createRadialGradient(sp.x, sp.y, 3, sp.x, sp.y, 16);
    glow.addColorStop(0, warm > 0.5 ? 'rgba(255,190,120,0.55)' : 'rgba(255,244,200,0.5)');
    glow.addColorStop(1, 'rgba(255,220,160,0)');
    ctx.globalAlpha = sunA;
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(sp.x, sp.y, 16, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = warm > 0.5 ? '#ffc070' : '#fff4c8';
    ctx.beginPath(); ctx.arc(Math.round(sp.x), Math.round(sp.y), 4.5, 0, Math.PI * 2); ctx.fill();
    ctx.restore(); ctx.save();
  }
  if (starA > 0.03) {
    ctx.fillStyle = '#fff8e8';
    for (const s of SKY_STARS) {
      const q = skyPoint(s.az, s.elev, view, 40);
      if (!q || q.x < 0 || q.x >= W || q.y < 0) continue;
      const x = Math.floor(q.x), y = Math.floor(q.y);
      if (y >= topAt(x) - 1) continue;
      ctx.globalAlpha = starA * s.b * (0.65 + 0.35 * Math.sin(clock * 1.3 + s.ph));
      ctx.fillRect(x, y, 1, 1);
      if (s.b > 0.93) { ctx.globalAlpha *= 0.4; ctx.fillRect(x - 1, y, 3, 1); ctx.fillRect(x, y - 1, 1, 3); }
    }
  }
  // A crescent moon, opposite the sun's arc (celestial.ts moonPosition); it sets behind the hills.
  const moon = moonPosition(sun);
  const moonA = Math.min(1, starA * 1.2) * smooth(MOON_LOW - 4, MOON_LOW, moon.elev);
  const mp = moonA > 0.02 ? skyPoint(moon.az, moon.elev, view) : null;
  if (mp && mp.x > -8 && mp.x < W + 8 && mp.y > -8) {
    const mx = Math.round(mp.x), my = Math.round(mp.y);
    clipSky(ctx, W, topAt);
    ctx.globalAlpha = moonA;
    ctx.fillStyle = '#fff2c8';
    ctx.beginPath(); ctx.arc(mx, my, 6, 0, Math.PI * 2); ctx.clip();
    ctx.beginPath(); ctx.arc(mx, my, 6, 0, Math.PI * 2); ctx.moveTo(mx + 8.4, my - 2); ctx.arc(mx + 3, my - 2, 5.4, 0, Math.PI * 2); ctx.fill('evenodd');
    ctx.restore(); ctx.save();
  }
  if (bow && bowA > 0.01) drawBow(ctx, W, bow, bowA, topAt);
  ctx.restore();
}

/** Clip to the open sky above the skyline. */
function clipSky(ctx: Ctx, W: number, topAt: (x: number) => number) {
  ctx.beginPath();
  ctx.moveTo(0, 0);
  for (let x = 0; x <= W; x += 4) ctx.lineTo(x, topAt(x));
  ctx.lineTo(W, 0);
  ctx.closePath();
  ctx.clip();
}

// Primary bow colours, inside (violet) to outside (red); the secondary reverses them.
const BOW = ['#8a5cf0', '#4a7cff', '#3ec8e0', '#62dc6a', '#ffe45a', '#ffa040', '#ff4e4e'];

/** One soft ring of colour, `w` px wide, its outer edge at radius r. */
function ring(ctx: Ctx, cx: number, cy: number, r: number, w: number, cols: string[], a: number) {
  const g = ctx.createRadialGradient(cx, cy, r - w, cx, cy, r);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  cols.forEach((c, i) => g.addColorStop(0.1 + 0.8 * i / (cols.length - 1), c));
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.globalAlpha = a;
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.arc(cx, cy, r - w, 0, Math.PI * 2, true);
  ctx.fill();
}

/**
 * The rainbow: primary (red outside), a faint secondary outside it with the colours reversed, and
 * the sky a touch brighter inside the primary (darker between the two, Alexander's band). Clipped
 * to the open sky above the skyline.
 */
function drawBow(ctx: Ctx, W: number, b: BowView, a: number, topAt: (x: number) => number) {
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(0, 0);
  for (let x = 0; x <= W; x += 4) ctx.lineTo(x, topAt(x));
  ctx.lineTo(W, 0);
  ctx.closePath();
  ctx.clip();
  const glow = ctx.createRadialGradient(b.cx, b.cy, b.r1 * 0.55, b.cx, b.cy, b.r1 - 9);
  glow.addColorStop(0, 'rgba(255,255,255,0)');
  glow.addColorStop(1, 'rgba(255,255,255,0.10)');
  ctx.globalAlpha = a;
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(b.cx, b.cy, b.r1 - 9, 0, Math.PI * 2); ctx.fill();
  ring(ctx, b.cx, b.cy, b.r1 + 1, 11, BOW, a * 0.5);
  ring(ctx, b.cx, b.cy, b.r2 + 2, 13, [...BOW].reverse(), a * 0.17);
  ctx.restore();
}

/** Lit windows: warm squares and a soft halo, drawn after the night tint (screen spots, scale k). */
export function drawNightLamps(ctx: Ctx, lamps: { x: number; y: number; k: number }[], L: DayLight, clock: number) {
  const a = Math.max(L.night, L.warm * 0.5 * (L.morning ? 0 : 1));
  if (a < 0.05 || lamps.length === 0) return;
  ctx.save();
  for (let i = 0; i < lamps.length; i++) {
    const l = lamps[i];
    const flick = 0.85 + 0.15 * Math.sin(clock * 5 + i * 1.7);
    const s = Math.max(1, Math.round(2 * l.k));
    ctx.globalAlpha = a * 0.22 * flick;
    ctx.fillStyle = '#ffb85c';
    ctx.fillRect(Math.round(l.x - s * 1.5), Math.round(l.y - s * 1.5), s * 4, s * 4);
    ctx.globalAlpha = a * flick;
    ctx.fillStyle = '#ffe9a0';
    ctx.fillRect(Math.round(l.x), Math.round(l.y), s, s);
  }
  ctx.restore();
}

/** Lightning: a quick white-blue flash over the whole view. */
export function drawFlash(ctx: Ctx, W: number, H: number, flash: number) {
  if (flash <= 0.02) return;
  ctx.save();
  // Double flicker: bright, dip, bright.
  const k = flash > 0.7 ? 1 : flash > 0.55 ? 0.3 : flash;
  ctx.globalAlpha = 0.55 * k;
  ctx.fillStyle = '#e8f0ff';
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
}
