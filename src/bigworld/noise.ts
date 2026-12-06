// Integer hashing and 3D value noise. Pure and deterministic: no Math.random, no clock.

export function ihash(seed: number, x: number, y: number) {
  let v = (seed ^ Math.imul(x | 0, 0x45d9f3b) ^ Math.imul(y | 0, 0x27d4eb2d)) >>> 0;
  v = Math.imul(v ^ v >>> 16, 0x7feb352d);
  v = Math.imul(v ^ v >>> 15, 0x846ca68b);
  return (v ^ v >>> 16) >>> 0;
}

export function ihash3(seed: number, x: number, y: number, z: number) {
  let v = (seed ^ Math.imul(x | 0, 0x45d9f3b) ^ Math.imul(y | 0, 0x27d4eb2d) ^ Math.imul(z | 0, 0x165667b1)) >>> 0;
  v = Math.imul(v ^ v >>> 16, 0x7feb352d);
  v = Math.imul(v ^ v >>> 15, 0x846ca68b);
  return (v ^ v >>> 16) >>> 0;
}

export const u01 = (h: number) => h / 4294967296;

/** Trilinear value noise with smoothstep fade, range [0, 1). */
export function vnoise3(seed: number, x: number, y: number, z: number) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const fx = x - xi, fy = y - yi, fz = z - zi;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy), sz = fz * fz * (3 - 2 * fz);
  const h = (i: number, j: number, k: number) => u01(ihash3(seed, xi + i, yi + j, zi + k));
  const a = h(0, 0, 0) + (h(1, 0, 0) - h(0, 0, 0)) * sx;
  const b = h(0, 1, 0) + (h(1, 1, 0) - h(0, 1, 0)) * sx;
  const c = h(0, 0, 1) + (h(1, 0, 1) - h(0, 0, 1)) * sx;
  const d = h(0, 1, 1) + (h(1, 1, 1) - h(0, 1, 1)) * sx;
  const e = a + (b - a) * sy;
  const f = c + (d - c) * sy;
  return e + (f - e) * sz;
}

/** Fractal value noise (octaves halve in amplitude, ~double in frequency), range ~[0, 1). */
export function fbm3(seed: number, x: number, y: number, z: number, octaves = 3) {
  let sum = 0, amp = 1, norm = 0, f = 1;
  for (let o = 0; o < octaves; o++) {
    sum += vnoise3(seed + o * 1013, x * f, y * f, z * f) * amp;
    norm += amp;
    amp *= 0.5;
    f *= 2.03;
  }
  return sum / norm;
}

/** Ridged noise: 1 at the noise's mid-crossings, falling off to 0. */
export function ridge3(seed: number, x: number, y: number, z: number) {
  return 1 - Math.abs(vnoise3(seed, x, y, z) * 2 - 1);
}
