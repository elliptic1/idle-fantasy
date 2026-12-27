// The sun's face (Todd 2026-12-27: "The sun should be bigger and more detailed like the moon"): a ball of
// boiling gas shaded per pixel, with a darker rim, bright grains, spots in pale surrounds and flares off its
// edge, in a corona of slow rays. White-gold when high, deep orange on the hills. The math is pure, for
// tests; SunDisc puts it in the sky (precip.ts drawSkyLayer).

type Ctx = CanvasRenderingContext2D;

/** The sun's radius on screen, in view rows: a little over the moon's (moon.ts MOON_R). */
export const SUN_R = 17;
/** The face's picture reaches this many radii out, to hold the flares. */
export const SUN_REACH = 1.3;

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
/** Dark (spot) to bright (grain), high in the sky and low on the hills. */
const HIGH = [[196, 104, 30], [240, 158, 48], [255, 194, 74], [255, 218, 108], [255, 240, 164], [255, 250, 208], [255, 255, 240]];
const LOW = [[160, 44, 20], [218, 76, 26], [246, 112, 34], [255, 148, 52], [255, 182, 82], [255, 212, 122], [255, 238, 176]];
/** Spots: [x, y, r] on the unit disc, y down; they come in groups along two belts. */
const SPOTS = [[-0.42, -0.26, 0.1], [-0.25, -0.31, 0.06], [-0.55, -0.17, 0.045], [0.34, 0.3, 0.12], [0.53, 0.25, 0.06], [0.2, 0.37, 0.045], [0.5, -0.34, 0.05]];
/** Flares: [bearing (radians), half width, height in radii], over a low fringe of flame all round. */
const FLARES = [[-0.62, 0.15, 0.27], [0.9, 0.1, 0.15], [2.4, 0.17, 0.2], [3.8, 0.12, 0.28], [5.05, 0.09, 0.17]];

const hash = (x: number, y: number) => { const v = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return v - Math.floor(v); };
/** Smooth noise 0..1. */
function noise(x: number, y: number) {
  const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, s = u * u * (3 - 2 * u), t = v * v * (3 - 2 * v);
  return (hash(i, j) * (1 - s) + hash(i + 1, j) * s) * (1 - t) + (hash(i, j + 1) * (1 - s) + hash(i + 1, j + 1) * s) * t;
}

/** Brightness of the face at a spot of the unit disc, about 0 (spot) .. 1 (bright grain). */
function surface(x: number, y: number) {
  const z = Math.sqrt(Math.max(0, 1 - x * x - y * y)), k = 1 / (0.45 + 0.55 * z);   // the grain bunches up toward the rim, as on a ball
  let v = 0.34 + 0.52 * Math.sqrt(z);
  v += (noise(x * k * 5 + 9, y * k * 5 + 3) - 0.5) * 0.3 + (noise(x * k * 12 + 40, y * k * 12 + 17) - 0.5) * 0.24;
  for (const [cx, cy, r] of SPOTS) {
    const d = Math.hypot(x - cx, (y - cy) * 1.15) / r;
    if (d < 0.55) v = 0.02; else if (d < 1) v = Math.min(v, 0.3); else if (d < 1.9) v += 0.13 * (1.9 - d);
  }
  return v;
}

/** RGBA pixels of the sun and its flares, `w` x `h` px over SUN_REACH radii; `low` 0..1: high in the sky .. down on the hills. */
export function sunFace(low: number, w: number, h = w): Uint8ClampedArray {
  const px = new Uint8ClampedArray(w * h * 4), ramp = HIGH.map((c, i) => c.map((v, n) => v + (LOW[i][n] - v) * low));
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const x = ((i + 0.5) * 2 / w - 1) * SUN_REACH, y = ((j + 0.5) * 2 / h - 1) * SUN_REACH, r = Math.hypot(x, y);
    const dither = (BAYER[(j & 3) * 4 + (i & 3)] + 0.5) / 16;
    let v = 0, a = 255;
    if (r <= 1) v = surface(x, y);
    else {
      const b = Math.atan2(y, x), n = noise(x * 11 + 60, y * 11 + 25);
      let top = 0.02 + 0.07 * n * n;   // how high the flame stands here; a flare leans over as it rises
      for (const [at, wide, tall] of FLARES) {
        const d = Math.abs(((b - at - (r - 1) * 0.9) % (Math.PI * 2) + Math.PI * 3) % (Math.PI * 2) - Math.PI) / wide;
        if (d < 1) top = Math.max(top, tall * (1 - d) * (0.75 + 0.5 * n));
      }
      const f = 1 - (r - 1) / top;
      if (f <= dither * 0.7) continue;
      v = 0.12 + 0.28 * f; a = 235;
    }
    const k = Math.max(0, Math.min(ramp.length - 1, Math.floor(v * (ramp.length - 1) + 0.25 + dither / 2)));
    const o = (j * w + i) * 4;
    px.set(ramp[k], o); px[o + 3] = a;
  }
  return px;
}

/** Draws the sun; its pictures are made once and kept. */
export class SunDisc {
  private faces = new Map<string, HTMLCanvasElement>();
  private glows: HTMLCanvasElement[] = [];
  private rays: HTMLCanvasElement | null = null;

  /** `q`: canvas pixels per view pixel. */
  constructor(private q: number) {}

  /** The sun centred at (x, y), `a` its strength, `low` 0..1 as in sunFace, `round` as in nightsky.ts NightFrame. */
  draw(c: Ctx, x: number, y: number, a: number, low: number, round: number, clock: number) {
    const q = this.q, face = this.faceOf(low, round), w = face.width / q, h = face.height / q;
    x = Math.round(x * q) / q; y = Math.round(y * q) / q;
    c.save();
    c.globalCompositeOperation = 'lighter';
    for (const [r, k, i] of [[SUN_R * 4.2, 0.42, 0], [SUN_R * 2, 0.6 + 0.05 * Math.sin(clock * 0.9), 1]]) {
      c.globalAlpha = a * k;
      c.drawImage(this.glowOf(i), x - r * round, y - r, r * round * 2, r * 2);
    }
    // Two fans of rays turning slowly against each other, so the corona shimmers.
    for (const [turn, r, k] of [[clock * 0.02, SUN_R * 2.9, 0.34], [2 - clock * 0.03, SUN_R * 2.3, 0.3]]) {
      c.save();
      c.globalAlpha = a * k;
      c.translate(x, y); c.scale(round, 1); c.rotate(turn);
      c.drawImage(this.rays ??= this.makeRays(), -r, -r, r * 2, r * 2);
      c.restore();
    }
    c.globalCompositeOperation = 'source-over';
    c.globalAlpha = a;
    c.imageSmoothingEnabled = false;
    c.drawImage(face, x - w / 2, y - h / 2, w, h);
    c.restore();
  }

  /** The face in eight steps of colour from high to low. */
  private faceOf(low: number, round: number) {
    const step = Math.round(low * 7), h = Math.round(SUN_R * SUN_REACH * this.q) * 2, w = Math.round(SUN_R * SUN_REACH * round * this.q) * 2, key = `${step},${w}`;
    let img = this.faces.get(key);
    if (!img) {
      if (this.faces.size > 8) this.faces.clear();   // the screen changed shape
      img = Object.assign(document.createElement('canvas'), { width: w, height: h });
      const c = img.getContext('2d')!, d = c.createImageData(w, h);
      d.data.set(sunFace(step / 7, w, h));
      c.putImageData(d, 0, 0);
      this.faces.set(key, img);
    }
    return img;
  }

  /** A smooth round glow: 0 wide, 1 tight. */
  private glowOf(i: number) {
    return this.glows[i] ??= (() => {
      const N = 128, e = Object.assign(document.createElement('canvas'), { width: N, height: N }), c = e.getContext('2d')!;
      const g = c.createRadialGradient(N / 2, N / 2, 0, N / 2, N / 2, N / 2), rgb = i ? '255,214,130' : '255,158,72';
      for (let k = 0; k <= 8; k++) g.addColorStop(k / 8, `rgba(${rgb},${((1 - k / 8) ** 2).toFixed(3)})`);
      c.fillStyle = g; c.fillRect(0, 0, N, N);
      return e;
    })();
  }

  /** The corona's rays: uneven spokes that thin out from the disc. */
  private makeRays() {
    const N = 192, e = Object.assign(document.createElement('canvas'), { width: N, height: N }), c = e.getContext('2d')!;
    const img = c.createImageData(N, N);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const dx = (x + 0.5) * 2 / N - 1, dy = (y + 0.5) * 2 / N - 1, r = Math.hypot(dx, dy), b = Math.atan2(dy, dx), o = (y * N + x) * 4;
      if (r >= 1) continue;
      const reach = 0.62 + 0.2 * Math.sin(b * 5 + 1) + 0.18 * Math.sin(b * 3 + 4);
      const spoke = Math.max(0, Math.cos(b * 9 + 0.6 * Math.sin(b * 2))) ** 3 + 0.6 * Math.max(0, Math.cos(b * 14 + 2)) ** 4;
      img.data.set([255, 206, 128], o);
      img.data[o + 3] = 255 * Math.min(1, spoke) * Math.max(0, 1 - r / reach) ** 0.8;
    }
    c.putImageData(img, 0, 0);
    return e;
  }
}
