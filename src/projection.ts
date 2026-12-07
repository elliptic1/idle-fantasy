// The little-planet camera: world (side, forward from the camera) -> canvas pixels.
// Pure (no DOM) so the battle layout (foe-group.ts) and tests can use the same projection.
export const W = 180;
export const H = 320;
export const R = 34;
export const ALT = 3.7;
export const F = 152;
const PITCH = 0.81;
export const CENTER_Y = 202;
export const SIN = Math.sin(PITCH);
export const COS = Math.cos(PITCH);
/** Camera distance behind the party: lower on screen than 1.0's 2.9. */
export const PARTY_Z = 2.3;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export function project(side: number, fwd: number) {
  const x = Math.tan(side / R);
  const z = Math.tan(fwd / R);
  const y = R / Math.hypot(x, 1, z);
  const v = y - R - ALT;
  const depth = y * z * COS - v * SIN;
  if (depth <= 1 || z < 0 || (R + ALT) * y < R * R) return null;
  const sx = Math.round(W / 2 + F * x * y / depth);
  if (sx < -40 || sx >= W + 40) return null;
  const sy = Math.round(CENTER_Y - F * (v * COS + y * z * SIN) / depth);
  return { x: sx, y: sy, depth, scale: clamp(Math.round(6 / depth * 4) / 4, 0.25, 1.5) };
}

/** Unrounded screen position of a party-relative point (side, fwd from the party). */
export function screenOf(side: number, fwd: number) {
  const x = Math.tan(side / R);
  const z = Math.tan((fwd + PARTY_Z) / R);
  const y = R / Math.hypot(x, 1, z);
  const v = y - R - ALT;
  const depth = y * z * COS - v * SIN;
  return { x: W / 2 + F * x * y / depth, y: CENTER_Y - F * (v * COS + y * z * SIN) / depth, depth };
}

/** Inverse of screenOf: the party-relative ground point drawn at canvas (sx, sy). */
export function groundAt(sx: number, sy: number) {
  let side = 0, fwd = 2;
  for (let k = 0; k < 60; k++) {
    // Newton steps on a numerically differentiated screenOf (it is smooth and monotonic here).
    const p = screenOf(side, fwd), e = 1e-4;
    const px = screenOf(side + e, fwd), pz = screenOf(side, fwd + e);
    const a = (px.x - p.x) / e, b = (pz.x - p.x) / e, c = (px.y - p.y) / e, d = (pz.y - p.y) / e;
    const ex = sx - p.x, ey = sy - p.y, det = a * d - b * c;
    if (Math.abs(ex) < 1e-6 && Math.abs(ey) < 1e-6) break;
    side += (d * ex - b * ey) / det;
    fwd += (a * ey - c * ex) / det;
  }
  return { side, fwd };
}
