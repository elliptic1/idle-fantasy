// Draws the night sky (starglobe.ts, the moon, northern lights, shooting stars) on a layer of its own.
//
// The night darkening is a multiply over the whole finished frame, which left the stars at a third of
// their brightness. So the sky's light is kept off the frame and laid on after it:
//   open()   after the ground and before anything standing: paints the layer, then cuts the open sky
//            out of the frame (transparent), so whatever is drawn later leaves its mark in the alpha.
//   close()  before the night darkening: cuts those things out of the layer and puts the sky back.
//   shine()  after the darkening: lays the layer over the frame at full brightness.

import { smooth, type DayLight } from './sky';
import { MOON_LOW, moonPosition, skyPoint, type SkyView } from './celestial';
import { moonFace, moonLit, MOON_R } from './moon';
import { wrapDeg, type SunPos } from './rainbow';
import { GLOBE, globePoint, GLOW_COLORS, STAR_COLORS, type GlobeView } from './starglobe';

type Ctx = CanvasRenderingContext2D;

/** Seconds between chances of a shooting star, and how long one lasts. */
const METEOR_EVERY = 7, METEOR_T = 0.7;
const hash = (n: number) => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); };

export interface NightFrame {
  light: DayLight; cloud: number; clock: number;
  /** Skyline row at a column. */
  skyTop: (x: number) => number;
  view: SkyView; globe: GlobeView; sun: SunPos;
  /** The real moon's phase, degrees 0..360 (moon.ts moonPhase). */
  moon: number;
  /** Width over height, in view px, of a shape that looks round on screen (the view is stretched over the phone). */
  round: number;
  /** Climate latitude 0..1 (gen.ts climateLat): northern lights near the cold poles, and the bearing of the nearer one. */
  lat: number; poleAz: number;
}

export class NightSky {
  private layer: HTMLCanvasElement;
  private under: HTMLCanvasElement;
  private glow: HTMLCanvasElement[] = [];
  private curtain: HTMLCanvasElement | null = null;
  private disc: { key: string; img: HTMLCanvasElement } | null = null;
  private on = false;

  /** `q`: canvas pixels per view pixel. */
  constructor(private W: number, private H: number, private q: number) {
    const make = () => Object.assign(document.createElement('canvas'), { width: W * q, height: H * q });
    this.layer = make(); this.under = make();
  }

  open(ctx: Ctx, n: NightFrame) {
    const a = n.light.stars * (1 - n.cloud * 0.9);
    this.on = a > 0.03;
    if (!this.on) return;
    const { W, H, q } = this, tops: number[] = [];
    let low = 0;
    for (let x = 0; x < W; x++) { tops.push(n.skyTop(x)); low = Math.max(low, tops[x]); }
    if (low <= 0) { this.on = false; return; }
    const sky = (c: Ctx) => {
      c.beginPath();
      c.moveTo(0, 0);
      for (let x = 0; x < W; x++) { c.lineTo(x, tops[x]); c.lineTo(x + 1, tops[x]); }
      c.lineTo(W, 0);
      c.closePath();
    };
    const l = this.layer.getContext('2d')!;
    l.setTransform(q, 0, 0, q, 0, 0);
    l.clearRect(0, 0, W, H);
    l.save();
    sky(l); l.clip();
    this.paint(l, n, a, low);
    l.restore();
    const u = this.under.getContext('2d')!;
    u.globalCompositeOperation = 'copy';
    u.drawImage(ctx.canvas, 0, 0);
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.globalAlpha = 1; ctx.fillStyle = '#000';
    sky(ctx); ctx.fill();
    ctx.restore();
  }

  close(ctx: Ctx) {
    if (!this.on) return;
    const l = this.layer.getContext('2d')!;
    l.save();
    l.setTransform(1, 0, 0, 1, 0, 0);
    l.globalCompositeOperation = 'destination-out';
    l.drawImage(ctx.canvas, 0, 0);
    l.restore();
    ctx.save();
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'destination-over';
    ctx.drawImage(this.under, 0, 0, this.W, this.H);
    ctx.restore();
  }

  shine(ctx: Ctx) {
    if (!this.on) return;
    this.on = false;
    ctx.save();
    ctx.globalAlpha = 1;
    ctx.drawImage(this.layer, 0, 0, this.W, this.H);
    ctx.restore();
  }

  private paint(c: Ctx, n: NightFrame, a: number, low: number) {
    const { W } = this, { view: v, globe: g, clock } = n;
    const at = (d: [number, number, number]) => globePoint(d, g, v.f, v.hy, v.cx, v.tilt);
    const pxDeg = (v.tilt?.f ?? v.f) * Math.PI / 180;
    c.imageSmoothingEnabled = false;
    for (const p of GLOBE.glows) {
      const s = at(p.v), r = p.r * pxDeg;
      if (!s || s.x < -r || s.x > W + r || s.y < -r || s.y > low + r) continue;
      c.globalAlpha = a * p.a;
      c.drawImage(this.glowOf(p.c), Math.round(s.x - r), Math.round(s.y - r), Math.round(r * 2), Math.round(r * 2));
    }
    this.aurora(c, n, a);
    c.lineWidth = 0.5; c.strokeStyle = '#a9c4ff';
    for (const k of GLOBE.constellations) {
      if (!at(k.at)) continue;
      const pts = k.stars.map(at);
      c.globalAlpha = a * 0.34;
      c.beginPath();
      for (const [i, j] of k.lines) { const s = pts[i], t = pts[j]; if (s && t) { c.moveTo(Math.floor(s.x) + 0.5, Math.floor(s.y) + 0.5); c.lineTo(Math.floor(t.x) + 0.5, Math.floor(t.y) + 0.5); } }
      c.stroke();
    }
    for (const s of GLOBE.stars) {
      const p = at(s.v);
      if (!p || p.x < -2 || p.x >= W + 2 || p.y < -2 || p.y >= low + 2) continue;
      const x = Math.floor(p.x), y = Math.floor(p.y), t = a * s.b;
      c.fillStyle = STAR_COLORS[s.c];
      if (s.size === 0) { c.globalAlpha = t; c.fillRect(Math.floor(p.x * 2) / 2, Math.floor(p.y * 2) / 2, 0.5, 0.5); continue; }
      if (s.size === 3) {   // a wanderer: a steady little disc in a glow
        c.globalAlpha = a * 0.3; c.fillRect(x - 2, y - 1, 5, 3); c.fillRect(x - 1, y - 2, 3, 5);
        c.globalAlpha = a; c.fillRect(x - 1, y, 3, 1); c.fillRect(x, y - 1, 1, 3);
        continue;
      }
      const tw = 0.84 + 0.16 * Math.sin(clock * 1.3 + s.ph);
      c.globalAlpha = t * tw;
      c.fillRect(x, y, 1, 1);
      if (s.size === 2) { c.globalAlpha = t * tw * tw * 0.5; c.fillRect(x - 1, y, 3, 1); c.fillRect(x, y - 1, 1, 3); }
    }
    this.meteor(c, clock, a, low);
    this.moon(c, n, a);
  }

  /** The moon in its real phase, opposite the sun's arc (celestial.ts moonPosition); it rises from and sets behind the hills. */
  private moon(c: Ctx, n: NightFrame, a: number) {
    const m = moonPosition(n.sun), ma = Math.min(1, a * 1.2) * smooth(MOON_LOW - 4, MOON_LOW, m.elev);
    const p = ma > 0.02 ? skyPoint(m.az, m.elev, n.view) : null, lit = moonLit(n.moon), R = MOON_R;
    const disc = this.discOf(n.moon, n.round), rx = disc.width / this.q / 2, wide = rx / R;
    const glow = R * (2.2 + 1.8 * lit);
    if (!p || p.x < -glow * wide || p.x > this.W + glow * wide || p.y < -glow || p.y > this.H + glow) return;
    const x = Math.round(p.x * 2) / 2, y = Math.round(p.y * 2) / 2;
    c.save();
    // Its light drowns the stars close by.
    c.globalCompositeOperation = 'destination-out';
    c.globalAlpha = ma * (0.4 + 0.6 * lit);
    for (let i = 0; i < 2; i++) c.drawImage(this.bloomOf(1), x - glow * wide, y - glow, glow * wide * 2, glow * 2);
    // Moonlight on the air: a wide cool bloom and a tight warm one, both stronger the fuller it is.
    c.globalCompositeOperation = 'lighter';
    for (const [r, k, i] of [[glow, 0.2 + 0.4 * lit, 0], [R * 1.7, 0.12 + 0.5 * lit, 1]]) {
      c.globalAlpha = ma * k;
      c.drawImage(this.bloomOf(i), x - r * wide, y - r, r * wide * 2, r * 2);
    }
    // No stars show through its dark side.
    c.globalAlpha = 1;
    c.globalCompositeOperation = 'destination-out';
    c.beginPath(); c.ellipse(x, y, rx - 0.5, R - 0.5, 0, 0, Math.PI * 2); c.fill();
    c.globalCompositeOperation = 'source-over';
    c.globalAlpha = ma;
    c.drawImage(disc, x - rx, y - R, rx * 2, R * 2);
    c.restore();
  }

  /** The moon's face, drawn again only when the phase has moved a degree (about two hours). */
  private discOf(phase: number, round: number) {
    const deg = Math.round(phase), h = MOON_R * 2 * this.q, w = Math.round(MOON_R * round * this.q) * 2, key = `${deg},${w}`;
    if (this.disc?.key !== key) {
      const img = Object.assign(document.createElement('canvas'), { width: w, height: h });
      const c = img.getContext('2d')!, d = c.createImageData(w, h);
      d.data.set(moonFace(deg, w, h));
      c.putImageData(d, 0, 0);
      this.disc = { key, img };
    }
    return this.disc.img;
  }

  private blooms: HTMLCanvasElement[] = [];
  /** A smooth round glow: 0 cool and wide, 1 warm and tight. */
  private bloomOf(i: number) {
    return this.blooms[i] ??= (() => {
      const N = 128, e = Object.assign(document.createElement('canvas'), { width: N, height: N }), c = e.getContext('2d')!;
      const g = c.createRadialGradient(N / 2, N / 2, 0, N / 2, N / 2, N / 2), rgb = i ? '255,236,190' : '120,150,230';
      for (let k = 0; k <= 8; k++) g.addColorStop(k / 8, `rgba(${rgb},${((1 - k / 8) ** 2).toFixed(3)})`);
      c.fillStyle = g; c.fillRect(0, 0, N, N);
      return e;
    })();
  }

  /** Northern lights: slow curtains over the bearing of the nearer cold pole. */
  private aurora(c: Ctx, n: NightFrame, a: number) {
    const k = a * smooth(0.68, 0.86, n.lat);
    if (k < 0.02) return;
    const { view: v, clock: t } = n, deg = v.f * Math.PI / 180;
    for (let x = 0; x < this.W; x += 2) {
      const rel = wrapDeg(v.az + Math.atan((x - v.cx) / v.f) * 180 / Math.PI - n.poleAz);
      const wide = 1 - smooth(60, 110, Math.abs(rel));
      if (wide <= 0) continue;
      for (let i = 0; i < 2; i++) {
        const w = rel * (0.11 + i * 0.05) + i * 2.1;
        const fold = 0.55 + 0.45 * Math.sin(w * 3.1 + t * 0.25 + 1.5 * Math.sin(w + t * 0.11));
        const base = v.hy - deg * (1 + i * 3 + 1.8 * Math.sin(w + t * 0.13));
        const h = deg * (7 + 5 * fold);
        c.globalAlpha = k * wide * fold * (i ? 0.45 : 0.7);
        c.drawImage(this.curtainOf(), i, 0, 1, 32, x, Math.round(base - h), 2, Math.round(h));
      }
    }
  }

  private meteor(c: Ctx, clock: number, a: number, low: number) {
    const slot = Math.floor(clock / METEOR_EVERY), k = (clock - slot * METEOR_EVERY) / METEOR_T;
    if (k >= 1 || hash(slot) > 0.6) return;
    const s = hash(slot + 0.3) < 0.5 ? -1 : 1, x0 = this.W * (0.2 + 0.6 * hash(slot + 0.5)), y0 = low * (0.35 + 0.35 * hash(slot + 0.7));
    for (let i = 0; i < 16; i++) {
      const d = k * 60 - i;
      if (d < 0) break;
      c.globalAlpha = a * (1 - i / 16) * (1 - k * k);
      c.fillStyle = i < 3 ? '#ffffff' : '#a8ccff';
      c.fillRect(Math.round(x0 + s * d), Math.round(y0 + d * 0.4), 1, 1);
    }
  }

  /** A soft round patch in a few dithered steps, so it sits with the pixel art. */
  private glowOf(i: number) {
    return this.glow[i] ??= (() => {
      const N = 48, e = Object.assign(document.createElement('canvas'), { width: N, height: N }), c = e.getContext('2d')!;
      const img = c.createImageData(N, N), rgb = [1, 3, 5].map(k => parseInt(GLOW_COLORS[i].slice(k, k + 2), 16));
      const bayer = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const d = Math.max(0, 1 - Math.hypot(x - 23.5, y - 23.5) / 24), o = (y * N + x) * 4;
        img.data.set(rgb, o);
        img.data[o + 3] = Math.floor(d * d * (3 - 2 * d) * 6 + (bayer[(y & 3) * 4 + (x & 3)] + 0.5) / 16) / 6 * 255;
      }
      c.putImageData(img, 0, 0);
      return e;
    })();
  }

  /** Two 1px wide curtains, bright at the hem: green under violet, and teal under rose. */
  private curtainOf() {
    return this.curtain ??= (() => {
      const e = Object.assign(document.createElement('canvas'), { width: 2, height: 32 }), c = e.getContext('2d')!;
      [['#b070ff', '#4dffa0'], ['#ff6fc0', '#40e8e0']].forEach(([top, hem], i) => {
        const g = c.createLinearGradient(0, 0, 0, 32);
        g.addColorStop(0, `${top}00`); g.addColorStop(0.45, `${top}70`); g.addColorStop(0.85, hem); g.addColorStop(1, `${hem}00`);
        c.fillStyle = g; c.fillRect(i, 0, 1, 32);
      });
      return e;
    })();
  }
}
