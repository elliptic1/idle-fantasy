// The crew at work afloat (Todd 2026-12-14: "if they're on a big boat like that, then the boat needs
// to be pointed to where they're going, and they should all be doing different jobs on the boat").
//
// The vessel is a small pseudo-3D model drawn in pixels (scanline fills, the pixel language of
// vehicle-art.ts) seen by the chase camera from behind and above, turned by `yaw` (rad, + = bow to the
// right of the view) so it points where the party is going, bobbing, with a wake. The heroes stop
// walking and take stations, each with a looping job:
//   ship  - helm: at the wheel by the stern, turning it with the course; sails: the mainsheet, trimming
//           the boom; ropes: the halyard at the mast, hand over hand; navigator: at the bow, a
//           telescope at the stars by night, a sextant by day.
//   canoe - helm: the steering paddle at the stern; the other three paddle (a pair amidships, the bow).
// Roles come from the heroes' classes (crewRoles) and hold for the whole voyage. Boarding, the heroes
// hop from where they waded in to their stations as the vessel rises; at landfall, back down.
//
// Cost (phones, perf.step 3): the hull, the rigging and the sails are cached pixel images per 5° of
// yaw (and lee / trim for the sails), so a frame is a few drawImage calls, the wake and the four heroes.
import { box, heroDress, heroKit, ink, walker } from '../art';
import { hdFarGrip, hdGrip, POSE, type View } from '../hero-hd';
import { JOB_IDS } from '../jobs/data';
import { isPromoted } from '../jobs/state';
import type { Game } from '../economy';
import { spriteFacing } from './facing';
import { toCardinal, type Facing } from '../walk-facing';
import type { Vessel } from './water';

type Ctx = CanvasRenderingContext2D;
export type Role = 'helm' | 'sails' | 'ropes' | 'nav';
export const ROLES: readonly Role[] = ['helm', 'sails', 'ropes', 'nav'];

// ---- roles -------------------------------------------------------------------------------------------
/** How well each class suits each station (higher is better; unlisted 0). */
const FIT: Partial<Record<typeof JOB_IDS[number], Partial<Record<Role, number>>>> = {
  paladin: { helm: 3 }, knight: { helm: 3, ropes: 1 }, samurai: { helm: 2, ropes: 1 }, redmage: { helm: 1, nav: 2 },
  warrior: { ropes: 3, helm: 1 }, berserker: { ropes: 3 }, monk: { ropes: 3, sails: 1 }, dragoon: { ropes: 2, sails: 2 },
  darkknight: { ropes: 2, helm: 2 },
  thief: { sails: 3 }, ninja: { sails: 3 }, dancer: { sails: 3 }, ranger: { sails: 2, nav: 2 }, bard: { sails: 2, nav: 1 },
  blackmage: { nav: 3 }, whitemage: { nav: 3 }, timemage: { nav: 3 }, summoner: { nav: 3 }, sage: { nav: 3 },
  bluemage: { nav: 2 }, geomancer: { nav: 3 },
};
const PERMS: number[][] = [];
(function perms(a: number[], rest: number[]) {
  if (!rest.length) { PERMS.push(a); return; }
  rest.forEach((r, k) => perms([...a, r], rest.filter((_, j) => j !== k)));
})([], [0, 1, 2, 3]);

/**
 * The station of each of the four heroes, from their classes: the assignment with the best total fit
 * (ties to the first in a fixed order, so it never changes while the jobs stay the same).
 */
export function crewRoles(jobs: readonly number[]): Role[] {
  let best = PERMS[0], score = -1;
  for (const pm of PERMS) {
    let s = 0;
    for (let i = 0; i < 4; i++) s += FIT[JOB_IDS[jobs[i]]]?.[ROLES[pm[i]]] ?? 0;
    if (s > score) { score = s; best = pm; }
  }
  return best.map(r => ROLES[r]);
}

// ---- pixel primitives --------------------------------------------------------------------------------
/** Fill a polygon (flat x,y pairs) in whole pixel rows. */
function poly(ctx: Ctx, c: string, p: number[]) {
  let y0 = Infinity, y1 = -Infinity;
  for (let k = 1; k < p.length; k += 2) { y0 = Math.min(y0, p[k]); y1 = Math.max(y1, p[k]); }
  ctx.fillStyle = c;
  const n = p.length / 2, xs: number[] = [];
  for (let y = Math.round(y0); y < Math.round(y1); y++) {
    const yc = y + 0.5;
    xs.length = 0;
    for (let a = 0, b = n - 1; a < n; b = a++) {
      const ya = p[a * 2 + 1], yb = p[b * 2 + 1];
      if ((ya <= yc) !== (yb <= yc)) xs.push(p[a * 2] + (yc - ya) / (yb - ya) * (p[b * 2] - p[a * 2]));
    }
    xs.sort((u, v) => u - v);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const l = Math.round(xs[k]), r = Math.round(xs[k + 1]);
      if (r > l) ctx.fillRect(l, y, r - l, 1);
    }
  }
}
/** A polygon with a one-pixel ink outline. */
function outlined(ctx: Ctx, c: string, p: number[]) {
  poly(ctx, ink, p);
  let cx = 0, cy = 0;
  for (let k = 0; k < p.length; k += 2) { cx += p[k]; cy += p[k + 1]; }
  cx /= p.length / 2; cy /= p.length / 2;
  poly(ctx, c, p.map((v, k) => v + Math.sign((k & 1 ? cy : cx) - v)));
}
/** A 1-pixel line. */
function line(ctx: Ctx, c: string, x0: number, y0: number, x1: number, y1: number) {
  ctx.fillStyle = c;
  const n = Math.max(1, Math.round(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
  for (let k = 0; k <= n; k++) ctx.fillRect(Math.round(x0 + (x1 - x0) * k / n - 0.5), Math.round(y0 + (y1 - y0) * k / n - 0.5), 1, 1);
}
/** A rope: one stroked path (long and live, so not pixel by pixel). */
function rope(ctx: Ctx, c: string, xy: number[]) {
  ctx.strokeStyle = c; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(xy[0], xy[1]);
  for (let k = 2; k < xy.length; k += 2) ctx.lineTo(xy[k], xy[k + 1]);
  ctx.stroke();
}

/** Cached pixel images (the hull, rigging, sails at one yaw), drawn 1:1 in vessel px; oldest dropped first. */
const CACHE_CAP = 64;
const cache = new Map<string, { c: HTMLCanvasElement; x: number; y: number }>();
function cached(ctx: Ctx, key: string, x: number, y: number, w: number, h: number, draw: (c: Ctx) => void) {
  let e = cache.get(key);
  if (e) { cache.delete(key); cache.set(key, e); }
  else {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const cx = c.getContext('2d', { willReadFrequently: true })!;
    cx.translate(-x, -y);
    draw(cx);
    // cropped to what was drawn: most of the box is empty sky, and every blended pixel costs on phones
    const px = cx.getImageData(0, 0, w, h).data;
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (px[(j * w + i) * 4 + 3]) { if (i < x0) x0 = i; if (i > x1) x1 = i; if (j < y0) y0 = j; if (j > y1) y1 = j; }
    const t = document.createElement('canvas');
    t.width = Math.max(1, x1 - x0 + 1); t.height = Math.max(1, y1 - y0 + 1);
    if (x1 >= 0) t.getContext('2d')!.drawImage(c, -x0, -y0);
    e = { c: t, x: x + Math.max(0, x0), y: y + Math.max(0, y0) };
    cache.set(key, e);
    if (cache.size > CACHE_CAP) cache.delete(cache.keys().next().value!);
  }
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(e.c, e.x, e.y);
}

// ---- the view ----------------------------------------------------------------------------------------
/** Depth foreshortening of the deck (the chase camera looks down on it); heights stay 1:1 like the sprites. */
const K = 0.62;
/** Yaw steps of the cached images (5°). */
const YAW_STEP = Math.PI / 36;
const V = { c: 1, s: 0 };
const P = { x: 0, y: 0, d: 0 };
/** Ship-frame point (x starboard, y forward, z up) to screen offsets from the vessel's origin. */
function pj(x: number, y: number, z: number) {
  const X = x * V.c + y * V.s, Y = -x * V.s + y * V.c;
  P.x = X; P.y = -Y * K - z; P.d = Y;
  return P;
}
function pts(r: number[][], z: number, sx = 1, sy = 1): number[] {
  const o: number[] = [];
  for (const [x, y] of r) { const q = pj(x * sx, y * sy, z); o.push(q.x, q.y); }
  return o;
}
const flat = (...q: { x: number; y: number; z: number }[]) => q.flatMap(v => { const r = pj(v.x, v.y, v.z); return [r.x, r.y]; });

// ---- hulls -------------------------------------------------------------------------------------------
/** Deck outline from half widths along the keel (stern to bow), mirrored into a closed ring. */
const ring = (half: [number, number][]) => [...half.map(([y, x]) => [x, y]), ...half.slice().reverse().map(([y, x]) => [-x, y])].filter((q, k, a) => k === 0 || q[0] !== a[k - 1][0] || q[1] !== a[k - 1][1]);

interface Hull { ring: number[][]; deck: number; rail: number; side: [string, string]; top: string; plank: string; rim: string; under: number; stern: number; bow: number }
const SHIP: Hull = {
  ring: ring([[-52, 20], [-44, 25], [-24, 29], [0, 29], [22, 27], [36, 20], [48, 11], [58, 0]]),
  deck: 12, rail: 16, side: ['#8a5530', '#6a3e20'], top: '#c8955a', plank: '#a87644', rim: '#9a6236', under: 0.84, stern: -52, bow: 58,
};
const CANOE: Hull = {
  ring: ring([[-40, 0], [-34, 8], [-22, 15], [0, 17], [22, 15], [34, 8], [40, 0]]),
  deck: 7, rail: 7, side: ['#d39a5c', '#a8703f'], top: '#6e4426', plank: '#8a5a34', rim: '#f0c286', under: 0.8, stern: -40, bow: 40,
};

/** The wake: foam trailing off the stern quarters and a bow wave under way; foam lapping the waterline. */
function wake(ctx: Ctx, h: Hull, clock: number, moving: boolean) {
  const f = (clock * 2.2) % 1, big = h === SHIP ? 1 : 0.7;
  if (moving) {
    for (let k = 0; k < 7; k++) {
      const t = k + f, y = h.stern + 2 - t * 9, spread = (12 + t * 4.5) * big, a = Math.max(0, 0.8 - t * 0.11);
      ctx.globalAlpha *= a;
      for (const sx of [-1, 1]) { const q = pj(sx * spread, y, 0); box(ctx, '#ffffff', q.x - 3, q.y, 6 - (k >> 2), 1); }
      const m = pj(Math.sin(clock * 3 + k) * 3, y - 2, 0); box(ctx, '#e8f6ff', m.x - 2, m.y, 4, 1);
      ctx.globalAlpha /= Math.max(0.01, a);
    }
    const b = Math.floor(clock * 7) & 1;
    for (const sx of [-1, 1]) { const q = pj(sx * (6 + b) * big, h.bow - 6, 0); box(ctx, '#ffffffcc', q.x - 2, q.y, 4, 1); }
  }
  ctx.globalAlpha *= 0.55;
  const w = pts(h.ring, 0, h.under * 1.1, 1.03), ph = Math.floor(clock * 4);
  for (let k = 0; k < w.length; k += 4) box(ctx, '#ffffff', w[k] - 1, w[k + 1] + ((ph + k / 4) & 1), 3, 1);
  ctx.globalAlpha /= 0.55;
}

/** The hull: the sides that face the camera, the deck (the canoe's open bottom), the rails. */
function hull(ctx: Ctx, h: Hull, lit: boolean) {
  const r = h.ring, n = r.length;
  const top = pts(r, h.deck), low = pts(r, 0, h.under, 0.96), rail = pts(r, h.rail);
  const faces: { d: number; k: number }[] = [];
  for (let k = 0; k < n; k++) {
    const a = r[k], b = r[(k + 1) % n], nx = b[1] - a[1], ny = -(b[0] - a[0]);
    if (-nx * V.s + ny * V.c < 0) faces.push({ d: pj((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 0).d, k });
  }
  faces.sort((u, v) => v.d - u.d);
  for (const { k } of faces) {
    const j = (k + 1) % n, a = r[k], b = r[j];
    const nX = (b[1] - a[1]) * V.c - (b[0] - a[0]) * V.s, sun = nX < -0.2 * Math.hypot(b[0] - a[0], b[1] - a[1]);
    poly(ctx, ink, [rail[k * 2], rail[k * 2 + 1] - 1, rail[j * 2], rail[j * 2 + 1] - 1, low[j * 2], low[j * 2 + 1] + 1, low[k * 2], low[k * 2 + 1] + 1]);
    poly(ctx, sun ? h.side[0] : h.side[1], [rail[k * 2], rail[k * 2 + 1], rail[j * 2], rail[j * 2 + 1], low[j * 2], low[j * 2 + 1], low[k * 2], low[k * 2 + 1]]);
  }
  poly(ctx, h.top, top);
  if (h === SHIP) {
    for (let x = -24; x <= 24; x += 6) { const a = pj(x, -48, h.deck), ax = a.x, ay = a.y, b = pj(x, 44 - Math.abs(x) * 0.9, h.deck); line(ctx, h.plank, ax, ay, b.x, b.y); }
    // hatch amidships
    poly(ctx, ink, flat({ x: -8, y: -16, z: h.deck }, { x: 8, y: -16, z: h.deck }, { x: 8, y: -4, z: h.deck }, { x: -8, y: -4, z: h.deck }));
    poly(ctx, '#7a4a28', flat({ x: -7, y: -15, z: h.deck + 1 }, { x: 7, y: -15, z: h.deck + 1 }, { x: 7, y: -5, z: h.deck + 1 }, { x: -7, y: -5, z: h.deck + 1 }));
  } else {
    for (const y of [-26, -13, 13, 26]) { const w = Math.abs(y) > 20 ? 9 : 14, a = pj(-w, y, h.deck), ax = a.x, ay = a.y, b = pj(w, y, h.deck); line(ctx, h.plank, ax, ay, b.x, b.y); }
  }
  if (h.rail > h.deck) for (let k = 0; k < n; k++) {
    // the bulwarks seen from inside (the near ones lie under the sides already drawn)
    const j = (k + 1) % n;
    poly(ctx, '#7a4a28', [top[k * 2], top[k * 2 + 1], top[j * 2], top[j * 2 + 1], rail[j * 2], rail[j * 2 + 1], rail[k * 2], rail[k * 2 + 1]]);
  }
  for (let k = 0; k < n; k++) { const j = (k + 1) % n; line(ctx, h.rim, rail[k * 2], rail[k * 2 + 1], rail[j * 2], rail[j * 2 + 1]); }
  if (h === SHIP) {
    for (const { k } of faces) { const j = (k + 1) % n, a = pj(r[k][0] * 0.95, r[k][1], 8), ax = a.x, ay = a.y, b = pj(r[j][0] * 0.95, r[j][1], 8); line(ctx, '#ffd34d', ax, ay, b.x, b.y); }
    // the stern: windows (lit at night) and the lantern on its post
    if (V.c > 0.3) for (const x of [-12, -4, 4, 12]) { const q = pj(x, h.stern - 0.5, 5); box(ctx, ink, q.x - 1, q.y - 2, 3, 3); box(ctx, lit ? '#ffe9a6' : '#3a4a66', q.x, q.y - 1, 1, 1); }
    const q = pj(0, h.stern + 1, h.rail), qx = q.x, qy = q.y;
    box(ctx, ink, qx - 1, qy - 7, 2, 7);
    box(ctx, ink, qx - 2, qy - 12, 5, 6); box(ctx, lit ? '#ffd36a' : '#c8a060', qx - 1, qy - 11, 3, 4);
  }
}

// ---- rigging and sails (ship) ------------------------------------------------------------------------
const MAST = { y: 10, top: 118, tack: 40 };
const BOOM = 50;
function mast(ctx: Ctx) {
  const d = SHIP.deck, f = pj(0, MAST.y, d), fx = f.x, fy = f.y, t = pj(0, MAST.y, d + MAST.top), tx = t.x, ty = t.y;
  ctx.globalAlpha *= 0.7;
  for (const sx of [-1, 1]) { const q = pj(sx * 27, MAST.y - 6, SHIP.rail); line(ctx, '#2a2030', tx, ty + 8, q.x, q.y); }
  const fs = pj(0, 74, d + 5); line(ctx, '#2a2030', tx, ty + 4, fs.x, fs.y);
  const bk = pj(0, SHIP.stern + 2, SHIP.rail); line(ctx, '#2a2030', tx, ty + 2, bk.x, bk.y);
  ctx.globalAlpha /= 0.7;
  box(ctx, ink, fx - 2, ty, 4, fy - ty);
  box(ctx, '#8a5a34', fx - 1, ty + 1, 2, fy - ty - 1);
  box(ctx, '#a8703f', fx - 1, ty + 1, 1, fy - ty - 1);
  const n = pj(0, MAST.y, d + MAST.top - 16);
  box(ctx, ink, n.x - 6, n.y - 3, 12, 6); box(ctx, '#8a5a34', n.x - 5, n.y - 2, 10, 4); box(ctx, '#a8703f', n.x - 5, n.y - 2, 10, 1);
}
/** The mainsail, bellied to leeward between the mast and the boom swung out at `beta`, and the boom. */
function mainsail(ctx: Ctx, lee: number, beta: number) {
  const d = SHIP.deck;
  const head = { x: 0, y: MAST.y, z: d + MAST.top - 6 }, tack = { x: 0, y: MAST.y, z: d + MAST.tack };
  const clew = { x: lee * Math.sin(beta) * BOOM, y: MAST.y - Math.cos(beta) * BOOM, z: d + MAST.tack };
  const belly = (u: number, out: number) => ({ x: head.x + (clew.x - head.x) * u + lee * out, y: head.y + (clew.y - head.y) * u - out * 0.4, z: head.z + (clew.z - head.z) * u });
  const edge = [head, belly(0.35, 7), belly(0.7, 6), clew, tack];
  // the leeward face (normal toward leeward and forward) toward the camera is in full sun
  const nY = -lee * Math.cos(beta) * V.s + Math.sin(beta) * V.c;
  outlined(ctx, nY < 0 ? '#f4ecd4' : '#e6dbbd', flat(...edge));
  // seams across the sail and a crimson band, luff to leech
  for (const [u, c] of [[0.25, '#d2c49e'], [0.5, '#c03a34'], [0.53, '#c03a34'], [0.76, '#d2c49e']] as const) {
    const q0 = pj(0, MAST.y, tack.z + (head.z - tack.z) * u), x0 = q0.x, y0 = q0.y;
    const l = belly(1 - u, 6 * Math.sin(u * Math.PI) + 1), q1 = pj(l.x, l.y, l.z), dx = Math.sign(q1.x - x0);
    line(ctx, c, x0 + dx * 2, y0, q1.x - dx * 2, q1.y);
  }
  const b0 = pj(tack.x, tack.y, tack.z), b0x = b0.x, b0y = b0.y, b1 = pj(clew.x, clew.y, clew.z);
  line(ctx, ink, b0x, b0y + 1, b1.x, b1.y + 1); line(ctx, ink, b0x, b0y + 2, b1.x, b1.y + 2); line(ctx, '#8a5a34', b0x, b0y + 1, b1.x, b1.y + 1);
}
/** The jib from the masthead to the bowsprit, sheeted to leeward, and the bowsprit. */
function jib(ctx: Ctx, lee: number) {
  const d = SHIP.deck;
  const bs0 = pj(0, 50, d + 2), b0x = bs0.x, b0y = bs0.y, bs1 = pj(0, 76, d + 6);
  line(ctx, ink, b0x, b0y + 1, bs1.x, bs1.y + 1); line(ctx, '#8a5a34', b0x, b0y, bs1.x, bs1.y);
  outlined(ctx, '#efe6c8', flat({ x: 0, y: MAST.y + 2, z: d + MAST.top - 20 }, { x: lee * 15, y: 40, z: d + 42 }, { x: 0, y: 72, z: d + 22 }));
}

// ---- the crew ----------------------------------------------------------------------------------------
// The balloon is an ellipsoid in the same ship coordinates as the deck. Intersect a
// ray per pixel on cache misses so the bands and compass badges wrap around the silk.
const LIFT = 138;
function envelope(ctx: Ctx) {
  const { c, s } = V;
  const silk = ['#601c37', '#972337', '#c33436', '#ed5340', '#ff9261'];
  const cream = ['#904b45', '#c37850', '#e8a963', '#ffdf98', '#fff5cb'];
  const gold = ['#85422a', '#b86630', '#e69939', '#ffd35c', '#fff3ab'];
  const rx = 56, ry = 96, rz = 38;
  // For screen coordinates (u,v), depth t gives (x,y,z) = (cu-st,su+ct,-v-Kt).
  const a = (s / rx) ** 2 + (c / ry) ** 2 + (K / rz) ** 2;
  for (let v = -72; v <= 72; v++) {
    let start = -97, prev = '';
    for (let u = -97; u <= 97; u++) {
      const b = c * s * u * (1 / ry ** 2 - 1 / rx ** 2) + v * K / rz ** 2;
      const disc = b * b - a * ((c * u / rx) ** 2 + (s * u / ry) ** 2 + (v / rz) ** 2 - 1);
      let color = '';
      if (disc >= 0) {
        const t = (-b - Math.sqrt(disc)) / a;
        const x = c * u - s * t, y = s * u + c * t, z = -v - K * t;
        const nx = x / rx ** 2, ny = y / ry ** 2, nz = z / rz ** 2;
        const light = (0.85 * nz - 0.5 * (c * nx + s * ny)) / Math.hypot(nx, ny, nz);
        const shade = Math.max(0, Math.min(4, Math.floor(2 + 2.7 * light)));
        const r = Math.abs(y), seam = Math.min(Math.abs(r - 32), Math.abs(r - 57), Math.abs(r - 78));
        const ramp = Math.abs(z) < 2 || seam < 1.2 || r > 92 ? gold : r > 57 && r < 78 ? cream : silk;
        color = ramp[shade];
        const dx = Math.abs(r > 50 ? x : y), dz = Math.abs(z - 12), radius = dx * dx + dz * dz;
        if (radius < 19 ** 2) {
          color = radius > 17 ** 2 ? ink : radius > 14 ** 2 ? gold[shade] : '#253661';
          if (Math.max(dx, dz) + Math.min(dx, dz) * 2.4 < 14) color = z > 12 ? '#fff4ac' : '#ffbc43';
          if (radius < 10) color = '#65f7ff';
        }
        if (disc < a * 0.035) color = ink;
      }
      if (color !== prev) {
        if (prev) box(ctx, prev, start, v - LIFT, u - start, 1);
        start = u; prev = color;
      }
    }
  }
}

function airframe(ctx: Ctx) {
  hull(ctx, SHIP, true);
  for (const side of [-1, 1]) {
    // Swept stern vanes and twin engine booms.
    const fin = [[side * 16, -58], [side * 58, -96], [side * 60, -108], [side * 12, -87]];
    outlined(ctx, '#33538b', pts(fin, LIFT));
    const tip = pj(side * 60, -108, LIFT), tx = tip.x, ty = tip.y;
    const root = pj(side * 12, -87, LIFT);
    line(ctx, '#ffcf54', tx, ty, root.x, root.y);
    const p = pj(side * 20, -42, 12), px = p.x, py = p.y;
    const hub = pj(side * 42, -56, 12);
    for (let i = -3; i <= 3; i++) line(ctx, Math.abs(i) === 3 ? ink : i < 0 ? '#be8343' : '#67384a', px, py + i, hub.x, hub.y + i);
    for (const y of [-40, 33]) {
      const base = pj(side * (y < 0 ? 25 : 21), y, SHIP.rail), bx = base.x, by = base.y;
      const top = pj(side * 32, y * 1.4, LIFT);
      line(ctx, ink, bx, by, top.x, top.y);
      line(ctx, '#ac7647', bx + 1, by, top.x + 1, top.y);
      box(ctx, ink, bx - 3, by - 4, 6, 6);
      box(ctx, '#ffcc59', bx - 2, by - 3, 4, 4);
    }
  }
  envelope(ctx);
}

function propellers(ctx: Ctx, clock: number) {
  for (const side of [-1, 1]) {
    const p = pj(side * 42, -56, 12), x = p.x, y = p.y;
    for (let i = 0; i < 3; i++) {
      const angle = side * clock * 12 + i * 2 * Math.PI / 3;
      const blade = pj(side * 42 + 17 * Math.cos(angle), -56, 12 + 17 * Math.sin(angle));
      for (let j = -2; j <= 2; j++) line(ctx, Math.abs(j) === 2 ? ink : '#adcde5', x + j, y, blade.x + j, blade.y);
    }
    box(ctx, ink, x - 5, y - 5, 10, 10);
    box(ctx, '#cc7936', x - 4, y - 4, 8, 8);
    box(ctx, '#ffe286', x - 3, y - 3, 5, 4);
  }
}

export interface DeckScene {
  g: Game;
  kind: Vessel | 'airship';
  /** Bow's angle from the view's up (rad, + = right). */
  yaw: number;
  /** How hard the course is turning (-1 port .. +1 starboard): the helm and the wheel follow it. */
  turn: number;
  /** Which side the wind lays the sails over to (-1 port .. +1 starboard, eased through a jibe). */
  lee: number;
  clock: number;
  moving: boolean;
  night: boolean;
  roles: readonly Role[];
  /** Aboard 0..1 (boatT 0.5..1): the vessel rises from the water and the heroes hop to their stations. */
  aboard: number;
}
interface Spot { x: number; y: number; face: number; z: number }
const spotOut: Spot = { x: 0, y: 0, face: 0, z: 0 };
function spotOf(kind: Vessel | 'airship', role: Role, lee: number, clock: number): Spot {
  const o = spotOut;
  if (kind === 'canoe') {
    o.z = CANOE.deck - 3; o.face = 0;
    if (role === 'helm') { o.x = 0; o.y = -27; }
    else if (role === 'nav') { o.x = 0; o.y = 25; }
    else { o.x = role === 'ropes' ? -8 : 8; o.y = 0; }
    return o;
  }
  o.z = SHIP.deck;
  if (kind === 'airship') {
    o.face = 0;
    if (role === 'helm') { o.x = 0; o.y = -36; }
    else if (role === 'nav') { o.x = -6; o.y = 33; }
    else { o.x = role === 'ropes' ? -17 : 17; o.y = role === 'ropes' ? 6 : -9; o.face = Math.sign(o.x) * 1.2; }
    return o;
  }
  if (role === 'helm') { o.x = 0; o.y = -44; o.face = 0; }
  else if (role === 'nav') { o.x = -lee * 7; o.y = 46; o.face = Math.sin(clock * 0.4) * 0.12; }
  else if (role === 'ropes') { o.x = lee * 6; o.y = 4; o.face = -lee * Math.PI / 2; }
  else { o.x = lee * 17; o.y = -24; o.face = lee * 1.9; }
  return o;
}
/** The seat line the heroes hop from (boarding) and to (landfall): four abreast by the stern. */
const seatX = (i: number) => (i - 1.5) * 13;
const lastFace: Facing[] = ['up', 'up', 'up', 'up'];

function poseOf(kind: Vessel | 'airship', role: Role, s: DeckScene, i: number): number {
  const t = s.clock + i * 0.37;
  if (kind === 'canoe') {
    if (role === 'helm') return POSE.PADDLE + (Math.abs(s.turn) > 0.1 ? (Math.floor(t * 4) % 2 ? 1 : 2) : 1);
    return POSE.PADDLE + (Math.floor(t * (s.moving ? 3.2 : 1)) % 4);
  }
  if (role === 'helm') return s.turn < -0.1 ? POSE.HELM_L : s.turn > 0.1 ? POSE.HELM_R : POSE.HELM;
  if (Math.abs(s.lee) < 0.95) return POSE.WALK + (Math.floor(t * 8) & 7);   // crossing the deck as the boom swings over
  if (role === 'ropes') return POSE.HAUL + (Math.floor(t * 2.6) & 1);
  if (role === 'sails') return POSE.TRIM + (Math.floor(t * 1.3) & 1);
  return s.night ? POSE.SCOPE : POSE.SEXTANT;
}
const ease = (u: number) => u * u * (3 - 2 * u);
/** Hero i's hop progress to its station (0 on the seat line .. 1 at work), staggered one after another. */
const hopOf = (aboard: number, i: number) => Math.min(1, Math.max(0, aboard * 1.9 - i * 0.3));

function setView(s: DeckScene) {
  const y = Math.round(s.yaw / YAW_STEP) * YAW_STEP;
  V.c = Math.cos(y); V.s = Math.sin(y);
}
/** Where each hero's feet are this frame (screen offsets from the vessel's origin, vessel px). */
export function crewSpots(s: DeckScene, out: { x: number; y: number }[]) {
  setView(s);
  const lee = Math.round(s.lee * 6) / 6;
  for (let i = 0; i < 4; i++) {
    const sp = spotOf(s.kind, s.roles[i], lee, s.clock), q = pj(sp.x, sp.y, sp.z), u = ease(hopOf(s.aboard, i));
    out[i] = { x: seatX(i) + (q.x - seatX(i)) * u, y: q.y * u - Math.sin(u * Math.PI) * 12 };
  }
  return out;
}

/** Is a screen offset from the airship's waterline (vessel px, y down) on its deck, or on the crew standing on it? */
export function onShip(yaw: number, x: number, y: number) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  for (let up = 0; up <= 30; up += 6) {
    const Y = -(y + up + SHIP.deck) / K, sx = x * c - Y * s, sy = x * s + Y * c;
    // The hull and its deck reach to the bow; the crew stand further in.
    if (Math.abs(sx) <= (up ? 24 : 31) && sy >= (up ? -44 : SHIP.stern - 6) && sy <= (up ? 38 : SHIP.bow)) return true;
  }
  return false;
}

/** A hand in screen offsets from the hero's feet: the near (weapon) hand or the other one. */
function hand(p: number, f: Facing, adult: boolean, near: boolean): [number, number] {
  const face = toCardinal(f);
  const view: View = face === 'up' ? 'back' : face === 'down' ? 'front' : 'side';
  const h = view === 'side' && !near ? hdFarGrip(p, adult) : hdGrip(p, adult, view);
  const x = view !== 'side' && !near ? -h[0] : h[0];
  return [face === 'left' ? -x : x, h[1]];
}

/** The vessel with its crew at work, at the current origin (the waterline under the party). */
export function drawDeck(ctx: Ctx, s: DeckScene, occupied = true) {
  setView(s);
  const air = s.kind === 'airship', ship = s.kind !== 'canoe', h = ship ? SHIP : CANOE, g = s.g, yb = Math.round(s.yaw / YAW_STEP);
  const lee = Math.round(s.lee * 6) / 6, bob = Math.round(Math.sin(s.clock * (ship ? 1.7 : 2.6)) * (ship ? 1.2 : 0.8));
  const a0 = ctx.globalAlpha, rise = ease(Math.min(1, s.aboard * 1.6)), va = a0 * (0.35 + 0.65 * rise);
  ctx.save();
  ctx.translate(0, bob + Math.round((1 - rise) * 5));
  ctx.globalAlpha = va;
  if (air) {
    cached(ctx, `air|${yb}`, -128, -228, 256, 276, airframe);
    propellers(ctx, s.clock);
  } else {
    wake(ctx, h, s.clock, s.moving && s.aboard > 0.9);
    cached(ctx, `hull|${s.kind}|${yb}|${s.night ? 1 : 0}`, -90, -70, 180, 110, c => hull(c, h, s.night));
  }
  if (!occupied) { ctx.restore(); return; }
  const items: { d: number; draw: () => void }[] = [];
  const trim = Math.floor((s.clock + 0.37 * s.roles.indexOf('sails')) * 1.3) & 1, beta = 0.62 - trim * 0.05;
  if (ship && !air) {
    items.push({ d: pj(0, MAST.y, 0).d, draw: () => {
      ctx.globalAlpha = va;
      cached(ctx, `mast|${yb}`, -90, -150, 180, 150, mast);
      // the pennant streams to leeward from the masthead
      const t = pj(0, MAST.y, SHIP.deck + MAST.top), wv = Math.floor(s.clock * 6) % 3, dir = (lee * V.c) >= 0 ? 1 : -1;
      for (let k = 0; k < 10 - wv; k++) box(ctx, k < 2 ? '#ffd34d' : '#3c6cb8', t.x + dir * (k + 1) - (dir < 0 ? 1 : 0), t.y - 3 + (((k + wv) >> 1) & 1), 1, k > 6 ? 1 : 2);
    } });
    items.push({ d: pj(lee * 8, -4, 0).d, draw: () => { ctx.globalAlpha = va; cached(ctx, `main|${yb}|${lee}|${trim}`, -90, -150, 180, 150, c => mainsail(c, lee, beta)); } });
    items.push({ d: pj(lee * 5, 44, 0).d, draw: () => { ctx.globalAlpha = va; cached(ctx, `jib|${yb}|${lee}`, -90, -150, 180, 150, c => jib(c, lee)); } });
  }
  for (let i = 0; i < 4; i++) {
    const role = s.roles[i], sp = { ...spotOf(s.kind, role, lee, s.clock) }, q = pj(sp.x, sp.y, sp.z);
    const hop = hopOf(s.aboard, i), u = ease(hop), at = hop >= 1;
    const fx = seatX(i) + (q.x - seatX(i)) * u, fy = q.y * u - Math.sin(u * Math.PI) * 12, d = at ? q.d : h.stern - 10 + (q.d - h.stern + 10) * u;
    const face = lastFace[i] = at ? spriteFacing(s.yaw + sp.face, lastFace[i]) : 'up';
    const p = at ? poseOf(s.kind, role, s, i) : hop > 0 ? POSE.CHEER : POSE.WALK + (Math.floor(s.clock * 8 + i) & 7);
    const adult = isPromoted(g, i), job = g.heroes[i].job;
    if (ship && role === 'helm') {
      // the wheel just forward of the helmsman: its spokes turn with the course
      const wy = sp.y + 6, wz = SHIP.deck + 15, spin = Math.round((s.turn * 2.4 + Math.sin(s.clock * 0.7) * 0.25) * 8) / 8;
      items.push({ d: pj(0, wy, 0).d, draw: () => {
        ctx.globalAlpha = va;
        cached(ctx, `wheel|${yb}|${spin}`, -40, -60, 80, 80, c => {
          const w = pj(0, wy, wz), cx = Math.round(w.x), cy = Math.round(w.y), base = pj(0, wy, SHIP.deck);
          box(c, ink, cx - 1, cy, 3, base.y - cy); box(c, '#6e4a2e', cx, cy, 1, base.y - cy);
          const R = 10, rx = Math.abs(V.c);
          for (let k = 0; k < 20; k++) { const a = k * Math.PI / 10; box(c, '#7a4a28', cx + Math.round(Math.cos(a) * (R - 2) * rx), cy + Math.round(Math.sin(a) * (R - 2)), 1, 1); }
          for (let k = 0; k < 4; k++) {
            const a = spin + k * Math.PI / 4, ex = Math.round(Math.cos(a) * R * rx), ey = Math.round(Math.sin(a) * R);
            line(c, '#5e3c22', cx - ex, cy - ey, cx + ex, cy + ey);
            box(c, '#d8a060', cx + ex, cy + ey, 1, 1); box(c, '#d8a060', cx - ex, cy - ey, 1, 1);
          }
          box(c, '#ffd34d', cx, cy, 1, 1);
        });
      } });
    }
    items.push({ d, draw: () => {
      ctx.globalAlpha = a0;
      ctx.save();
      ctx.translate(Math.round(fx), Math.round(fy));
      if (at && ship && role === 'ropes') {
        // the halyard from the masthead block down through both fists, the slack coiled on deck
        const top = air ? pj(-26, 6, LIFT - 40) : pj(0, MAST.y, SHIP.deck + MAST.top - 10), hi = hand(p, face, adult, p === POSE.HAUL + 1), lo = hand(p, face, adult, p === POSE.HAUL);
        box(ctx, '#8a7050', lo[0] - 8, -2, 7, 2); box(ctx, '#d8c08a', lo[0] - 7, -2, 5, 1);
        rope(ctx, '#e8d4a0', [top.x - fx, top.y - fy, hi[0], hi[1], lo[0], lo[1], lo[0] - 4, -1]);
      }
      walker(ctx, job, face, null, { ...heroKit(g, i), dress: heroDress(g, i), adult, pose: p });   // gear stays on at the stations
      if (at && ship && role === 'sails') {
        // the mainsheet from the boom end down to the trimmer's fists and on to its block on deck
        const hn = hand(p, face, adult, true), be = air ? pj(26, -9, LIFT - 40) : pj(lee * Math.sin(beta) * BOOM, MAST.y - Math.cos(beta) * BOOM, SHIP.deck + MAST.tack), blk = pj(lee * 8, sp.y - 10, SHIP.deck);
        rope(ctx, '#e8d4a0', [be.x - fx, be.y - fy + 1, hn[0], hn[1], blk.x - fx, blk.y - fy]);
      }
      if (at && ship && role === 'nav') {
        const r = hand(p, face, adult, true), side = face === 'left' ? -1 : face === 'right' ? 1 : 0;
        if (s.night) {
          // a brass telescope raised at the stars
          const sw = Math.round(Math.sin(s.clock * 0.5) * 2), x0 = r[0] - 1, y0 = r[1] + 1, x1 = x0 + side * 6 + 2 + sw, y1 = y0 - 10;
          line(ctx, ink, x0 - 1, y0, x1 - 1, y1); line(ctx, ink, x0 + 1, y0, x1 + 1, y1);
          line(ctx, '#e0b048', x0, y0, x1, y1);
          box(ctx, '#fff0b0', x1 - 1, y1 - 1, 3, 1);
        } else {
          // a sextant held up to the eye: the brass arc and index arm catch the sun now and then
          // (a brass wedge: the frame from the eyepiece down to the arc, the arc along the bottom)
          const sx = Math.round(r[0] + 1 + side * 2), sy = Math.round(r[1] - 3), tilt = Math.sin(s.clock * 0.9) > 0.6 ? 1 : 0;
          line(ctx, ink, sx - 1, sy, sx + 2, sy + 5); line(ctx, ink, sx + 5, sy - tilt, sx + 2, sy + 5);
          line(ctx, '#e0b048', sx, sy, sx + 2, sy + 4); line(ctx, '#e0b048', sx + 4, sy - tilt, sx + 2, sy + 4);
          box(ctx, ink, sx - 1, sy + 5, 7, 2); box(ctx, '#ffd36a', sx, sy + 5, 5, 1);
          if (Math.floor(s.clock * 2) % 5 === 0) box(ctx, '#ffffff', sx + 4, sy - 1 - tilt, 1, 1);
        }
      }
      if (at && !ship) {
        // the paddle: grip high, blade on the hero's side, swept through the stroke
        const k = p - POSE.PADDLE, side = role === 'helm' ? (lee >= 0 ? 1 : -1) : role === 'ropes' ? -1 : role === 'sails' ? 1 : (Math.floor((s.clock + i) / 6) & 1 ? 1 : -1);
        const stroke = [7, 0, -7, 2][k], wet = k === 1 || k === 2 || role === 'helm';
        const blade = pj(sp.x + side * 13, sp.y + (role === 'helm' ? -7 : stroke), wet ? -1 : 4), bx = blade.x - fx, by = blade.y - fy;
        const grip = pj(sp.x + side * 4, sp.y + stroke * 0.4, sp.z + 16), gx = grip.x - fx, gy = grip.y - fy;
        line(ctx, ink, gx + 1, gy, bx + 1, by);
        line(ctx, '#7a4a28', gx, gy, bx, by);
        box(ctx, ink, bx - 1, by - 1, 3, 5); box(ctx, '#d8a060', bx, by, 1, 3);
        if (wet && s.moving && k === 2) box(ctx, '#ffffffaa', bx - 3, by + 3, 6, 1);
      }
      ctx.restore();
    } });
  }
  items.sort((a, b) => b.d - a.d);
  for (const it of items) it.draw();
  ctx.restore();
  ctx.globalAlpha = a0;
}

// ---- fights afloat -----------------------------------------------------------------------------------
// A fight at sea is fought from the vessel: it lies broadside under the battle party, its far rail to
// the foes in the water. The heroes keep to the deck (a run at a foe ends at the rail), and the near
// side is drawn again over their feet, so they stand in the boat and not on it.
/** Stage placement (canvas px): the waterline's centre, the scale, and the height the feet are at. */
const BERTH = { ship: { x: 86, y: 242, k: 1.4, z: SHIP.deck }, canoe: { x: 90, y: 243, k: 2, z: CANOE.deck - 3 } } as const;
/** Where the vessel's waterline centre lies on the stage (canvas px). */
export const berthAt = (kind: Vessel): { x: number; y: number } => BERTH[kind];
const hullOf = (kind: Vessel) => kind === 'ship' ? SHIP : CANOE;
const fightBob = (kind: Vessel, clock: number) => Math.round(Math.sin(clock * (kind === 'ship' ? 1.7 : 2.6)));
/** The hull's half width at y along the keel. */
function halfAt(h: Hull, y: number) {
  const r = h.ring;
  for (let k = 0; k + 1 < r.length; k++) {
    const [x0, y0] = r[k], [x1, y1] = r[k + 1];
    if (y1 > y0 && y >= y0 && y <= y1) return x0 + (x1 - x0) * (y - y0) / (y1 - y0);
  }
  return 0;
}
/** A battle spot (canvas px) kept on the deck of the vessel, riding its bob. */
export function fightSpot(kind: Vessel, x: number, y: number, clock: number, view?: { yaw: number; x: number; y: number; k: number }): { x: number; y: number; k?: number } {
  const b = BERTH[kind], h = hullOf(kind), end = 9;
  const along = Math.min(h.bow - end, Math.max(h.stern + end, (x - b.x) / b.k));
  const half = Math.max(0, halfAt(h, along) - 3) * K, mid = b.y - b.z * b.k;
  if (view) {   // the deck seen from another side: the same place on it, nearer the middle end-on (clear of the rail)
    const a = (18 - Math.round(view.yaw / YAW_STEP)) * YAW_STEP;
    V.c = Math.cos(a); V.s = Math.sin(a);
    const q = pj(Math.max(-half, Math.min(half, (y - mid) / b.k)) / K * (1 - 0.6 * Math.abs(V.c)), along, b.z), k = b.k * view.k;
    return { x: view.x + q.x * k, y: view.y + q.y * k + fightBob(kind, clock), k: view.k };
  }
  return { x: Math.round(b.x + along * b.k), y: Math.round(Math.min(mid + half * b.k, Math.max(mid - half * b.k, y))) + fightBob(kind, clock) };
}
/** The vessel under the battle party (`near`: only its near side, drawn after the heroes), in canvas px. */
export function drawFightDeck(ctx: Ctx, kind: Vessel, clock: number, night: boolean, near: boolean, view?: { yaw: number; x: number; y: number; k: number }) {
  const b = BERTH[kind], h = hullOf(kind), yb = 18 - (view ? Math.round(view.yaw / YAW_STEP) : 0);
  V.c = 0; V.s = 1;   // broadside, the bow to the right
  if (yb !== 18) { V.c = Math.cos(yb * YAW_STEP); V.s = Math.sin(yb * YAW_STEP); }
  ctx.save();
  ctx.translate(view?.x ?? b.x, (view?.y ?? b.y) + fightBob(kind, clock));
  ctx.scale(b.k * (view?.k ?? 1), b.k * (view?.k ?? 1));
  if (near && yb !== 18) {
    // Turned: everything below the near edge of the rail, whichever side of the hull that is.
    const edge = new Map<number, number>();
    for (let y = h.stern; y <= h.bow; y += 0.5) for (const s of [-1, 1]) { const q = pj(s * halfAt(h, y), y, h.rail + 1), x = Math.round(q.x); edge.set(x, Math.max(edge.get(x) ?? -Infinity, q.y)); }
    for (let t = -1; t <= 1; t += 0.05) { const q = pj(t * halfAt(h, h.stern), h.stern, h.rail + 1), x = Math.round(q.x); edge.set(x, Math.max(edge.get(x) ?? -Infinity, q.y)); }   // the flat stern
    const xs = [...edge.keys()].sort((p, q) => p - q);
    ctx.beginPath();
    ctx.moveTo(xs[xs.length - 1] + 4, 60); ctx.lineTo(xs[0] - 4, 60);
    for (const x of xs) ctx.lineTo(x, edge.get(x)!);
    ctx.closePath(); ctx.clip();
  } else if (near) {
    ctx.beginPath();
    ctx.moveTo(h.bow + 4, 40); ctx.lineTo(h.stern - 4, 40);
    for (let y = h.stern; y <= h.bow; y += 2) ctx.lineTo(y, halfAt(h, y) * K - h.rail - 1);
    ctx.closePath(); ctx.clip();
  } else wake(ctx, h, clock, false);
  cached(ctx, `hull|${kind}|${yb}|${night ? 1 : 0}`, -90, -70, 180, 110, c => hull(c, h, night));
  ctx.restore();
}
