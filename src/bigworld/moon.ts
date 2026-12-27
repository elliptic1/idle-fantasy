// The moon's face (Todd 2026-12-27: "Make the moon bigger ... give it phases so it's in the same phase as
// in the real world, and make it bigger and more dramatic"). The phase comes from the device's date; the
// face is shaded per pixel as a lit ball with the real moon's seas and bright craters. Pure math, for tests;
// nightsky.ts puts it in the sky.

const DEG = Math.PI / 180;

/** The moon's radius on screen, in view rows (its width is set so it looks round: nightsky.ts NightFrame.round). */
export const MOON_R = 15;

/**
 * The moon's elongation from the sun at a time (ms), degrees 0..360: 0 new, 90 first quarter, 180 full,
 * 270 last quarter. Mean elongation plus the largest periodic terms (Meeus, Astronomical Algorithms,
 * ch. 47-48): within about half a degree, or an hour of the almanac.
 */
export function moonPhase(ms: number): number {
  const T = (ms / 864e5 + 2440587.5 - 2451545) / 36525;
  const D = (297.8501921 + 445267.1114034 * T) * DEG, M = (357.5291092 + 35999.0502909 * T) * DEG, N = (134.9633964 + 477198.8675055 * T) * DEG;
  const e = D / DEG + 6.289 * Math.sin(N) - 2.1 * Math.sin(M) + 1.274 * Math.sin(2 * D - N) + 0.658 * Math.sin(2 * D)
    + 0.214 * Math.sin(2 * N) + 0.11 * Math.sin(D);
  return ((e % 360) + 360) % 360;
}

/** How much of the disc is lit, 0 new .. 1 full. */
export const moonLit = (phase: number) => (1 - Math.cos(phase * DEG)) / 2;

/** The seas: [x, y, rx, ry, depth] on the unit disc, y down, as seen from the northern hemisphere. */
const SEAS = [
  [-0.32, -0.46, 0.33, 0.27, 1],      // Imbrium
  [0.24, -0.42, 0.21, 0.19, 1],       // Serenitatis
  [0.42, -0.12, 0.25, 0.2, 1],        // Tranquillitatis
  [0.8, -0.27, 0.1, 0.14, 1],         // Crisium
  [0.72, 0.1, 0.13, 0.22, 0.8],       // Fecunditatis
  [0.5, 0.25, 0.12, 0.12, 0.8],       // Nectaris
  [-0.68, -0.08, 0.25, 0.46, 0.9],    // Procellarum
  [-0.2, 0.33, 0.25, 0.17, 0.75],     // Nubium
  [-0.6, 0.42, 0.13, 0.12, 0.9],      // Humorum
  [0.0, -0.84, 0.5, 0.06, 0.6],       // Frigoris
];
/** Bright craters: [x, y, r]. Tycho (first) throws rays. */
const CRATERS = [[-0.12, 0.7, 0.07], [-0.34, -0.12, 0.07], [-0.61, -0.14, 0.045], [0.6, 0.55, 0.05], [0.25, 0.5, 0.05], [0.1, 0.15, 0.04]];

/** Shadow (earthshine) to full light. */
const RAMP = [[24, 30, 58], [58, 62, 92], [112, 110, 128], [166, 158, 158], [212, 202, 182], [244, 234, 204], [255, 252, 234]];
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

/** Brightness of the ground at a spot of the unit disc, about 0.6 (sea) .. 1.15 (crater). */
function ground(x: number, y: number) {
  let sea = 0;
  for (const [cx, cy, rx, ry, k] of SEAS) sea = Math.max(sea, k * Math.min(1, Math.max(0, (1.12 - Math.hypot((x - cx) / rx, (y - cy) / ry)) * 3)));
  let v = 0.94 - 0.32 * sea;
  for (const [cx, cy, r] of CRATERS) if (Math.hypot(x - cx, y - cy) < r) v = 1.15;
  const dx = x - CRATERS[0][0], dy = y - CRATERS[0][1], d = Math.hypot(dx, dy);
  if (d < 0.75) v += 0.13 * (1 - d / 0.75) * Math.max(0, Math.cos(Math.atan2(dy, dx) * 7)) ** 6;
  return v;
}

/**
 * RGBA pixels of the moon's disc, `w` x `h` px, at a phase. The lit side is on the right while it waxes
 * and on the left while it wanes, leaning down toward the sun under the hills.
 */
export function moonFace(phase: number, w: number, h = w): Uint8ClampedArray {
  const px = new Uint8ClampedArray(w * h * 4), s = Math.sin(phase * DEG), lean = 0.38;
  const lx = s * Math.cos(lean), ly = Math.abs(s) * Math.sin(lean), lz = -Math.cos(phase * DEG);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const x = (i + 0.5) * 2 / w - 1, y = (j + 0.5) * 2 / h - 1, r2 = x * x + y * y;
    if (r2 > 1) continue;
    const sun = x * lx + y * ly + Math.sqrt(1 - r2) * lz, g = ground(x, y);
    // The moon's dust shines nearly as bright at the rim as in the middle; it only darkens near the shadow line.
    const lit = sun > 0 ? Math.min(1, sun * 2.6) ** 0.55 * g : 0;
    // Earthshine shows the seas faintly on the dark side, and a thin pale rim keeps even a new moon findable.
    const v = Math.max(lit, (g - 0.6) * 0.3 + (r2 > 0.88 ? 0.16 : 0));
    const k = Math.min(RAMP.length - 1, Math.floor(v * (RAMP.length - 1) + 0.25 + (BAYER[(j & 3) * 4 + (i & 3)] + 0.5) / 32));
    const o = (j * w + i) * 4;
    px.set(RAMP[k], o); px[o + 3] = 255;
  }
  return px;
}
