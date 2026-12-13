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

/** Trilinear value noise with smoothstep fade, range [0, 1). (Hot: the globe map evaluates ~20 per grid point; no closures, hashes inlined.) */
export function vnoise3(seed: number, x: number, y: number, z: number) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const fx = x - xi, fy = y - yi, fz = z - zi;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy), sz = fz * fz * (3 - 2 * fz);
  const x0 = Math.imul(xi | 0, 0x45d9f3b), x1 = Math.imul((xi + 1) | 0, 0x45d9f3b);
  const y0 = Math.imul(yi | 0, 0x27d4eb2d), y1 = Math.imul((yi + 1) | 0, 0x27d4eb2d);
  const z0 = Math.imul(zi | 0, 0x165667b1), z1 = Math.imul((zi + 1) | 0, 0x165667b1);
  const h000 = hash3(seed ^ x0 ^ y0 ^ z0), h100 = hash3(seed ^ x1 ^ y0 ^ z0), h010 = hash3(seed ^ x0 ^ y1 ^ z0), h110 = hash3(seed ^ x1 ^ y1 ^ z0);
  const h001 = hash3(seed ^ x0 ^ y0 ^ z1), h101 = hash3(seed ^ x1 ^ y0 ^ z1), h011 = hash3(seed ^ x0 ^ y1 ^ z1), h111 = hash3(seed ^ x1 ^ y1 ^ z1);
  const a = h000 + (h100 - h000) * sx;
  const b = h010 + (h110 - h010) * sx;
  const c = h001 + (h101 - h001) * sx;
  const d = h011 + (h111 - h011) * sx;
  const e = a + (b - a) * sy;
  const f = c + (d - c) * sy;
  return e + (f - e) * sz;
}
/** ihash3's mixing on the already-combined key, as a unit float (same bits as u01(ihash3(...))). */
function hash3(key: number) {
  let v = key >>> 0;
  v = Math.imul(v ^ v >>> 16, 0x7feb352d);
  v = Math.imul(v ^ v >>> 15, 0x846ca68b);
  return ((v ^ v >>> 16) >>> 0) / 4294967296;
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
