// The star globe (Todd, 2026-12-24: "Make the night stars brighter, make the night sky more interesting
// and it should be different as you travel around the globe"): stars, the star river, nebulae, wandering
// lights and constellations at fixed directions on a sphere round the planet. What stands over the
// horizon follows from where the party is on the planet, as on Earth: walk on and new stars come up
// ahead while others sink behind. The globe turns once a day about the planet's own axis (north.ts: home
// is the North Pole), so stars rise in the east and set in the west. Pure math, for tests; nightsky.ts draws it.
//
// Star-globe axes: z toward home (the Home Star), x and y round the equator.

import { tiltPoint, type Tilt } from './celestial';
import { cross, dot, norm, type V3 } from './sphere';

const DEG = Math.PI / 180;

/** Star colours: white, blue, gold, ember, rose. */
export const STAR_COLORS = ['#ffffff', '#b8d4ff', '#ffe7a8', '#ffb98a', '#ffc4ea'];
/** Glow colours of the star river and the nebulae, in order round the river. */
export const GLOW_COLORS = ['#7d6cff', '#4c8dff', '#35c9c0', '#5fd07a', '#ffb45e', '#ff6f8d', '#d565ff'];

/** `b` brightness 0..1, `ph` twinkle phase, `c` STAR_COLORS index; `size` 0 dust, 1 plain, 2 bright (cross), 3 a wanderer's disc. */
export interface GlobeStar { v: V3; b: number; ph: number; c: number; size: 0 | 1 | 2 | 3 }
/** A soft patch of light: `r` radius (degrees), `a` strength, `c` GLOW_COLORS index. */
export interface Glow { v: V3; r: number; a: number; c: number }
export interface Constellation { name: string; at: V3; stars: V3[]; lines: [number, number][] }

/** Constellation figures: points on a 10x10 grid (y up), then strokes through them. */
const FIGURES: [string, [number, number][], number[][]][] = [
  ['The Sword', [[5, 10], [5, 3], [3, 3], [7, 3], [5, 0]], [[0, 1, 4], [2, 1, 3]]],
  ['The Crown', [[0, 2], [0, 7], [3, 4], [5, 8], [7, 4], [10, 7], [10, 2]], [[0, 1, 2, 3, 4, 5, 6, 0]]],
  ['The Dragon', [[0, 8], [2, 9], [3, 7], [2, 4], [5, 2], [8, 3], [9, 6], [7, 7]], [[0, 1, 2, 0], [2, 3, 4, 5, 6, 7]]],
  ['The Ship', [[0, 3], [2, 0], [8, 0], [10, 3], [5, 3], [5, 10], [9, 4]], [[0, 1, 2, 3, 0], [4, 5, 6, 4]]],
  ['The Wolf', [[0, 6], [2, 8], [3, 10], [4, 7], [8, 6], [10, 9], [8, 1], [4, 1]], [[0, 1, 2, 3, 4, 5], [4, 6], [3, 7]]],
  ['The Old Tree', [[5, 0], [5, 4], [2, 6], [8, 6], [1, 9], [5, 10], [9, 9]], [[0, 1, 2, 4, 5, 6, 3, 1]]],
  ['The Hammer', [[5, 0], [5, 7], [1, 7], [1, 10], [9, 10], [9, 7]], [[0, 1], [2, 3, 4, 5, 2]]],
  ['The Chalice', [[1, 10], [9, 10], [7, 5], [5, 4], [3, 5], [5, 1], [2, 0], [8, 0]], [[0, 1, 2, 3, 4, 0], [3, 5], [6, 5, 7]]],
  ['The Key', [[2, 10], [0, 8], [2, 6], [4, 8], [7, 3], [9, 1], [9, 4]], [[0, 1, 2, 3, 0], [3, 4, 5], [4, 6]]],
  ['The Bow', [[2, 0], [6, 2], [8, 5], [6, 8], [2, 10], [0, 5], [10, 5]], [[0, 1, 2, 3, 4, 0], [5, 6]]],
  ['The Serpent', [[0, 1], [2, 3], [4, 1], [6, 3], [5, 6], [7, 8], [10, 9]], [[0, 1, 2, 3, 4, 5, 6]]],
  ['The Moth', [[5, 2], [5, 8], [0, 10], [1, 5], [3, 1], [10, 10], [9, 5], [7, 1]], [[0, 1, 2, 3, 0, 4, 3], [1, 5, 6, 0, 7, 6]]],
  ['The Tower', [[2, 0], [3, 7], [1, 10], [5, 9], [9, 10], [7, 7], [8, 0]], [[0, 1, 2, 3, 4, 5, 6, 0], [1, 5]]],
  ['The Lantern', [[5, 10], [3, 7], [7, 7], [8, 3], [5, 0], [2, 3], [5, 4]], [[0, 1, 5, 4, 3, 2, 0], [1, 2]]],
  ['The Stag', [[1, 10], [3, 8], [5, 10], [4, 6], [9, 5], [9, 0], [4, 0]], [[0, 1, 2], [1, 3, 4, 5], [3, 6]]],
  ['The Harp', [[1, 0], [0, 9], [4, 7], [9, 10], [7, 3], [3, 1]], [[0, 1, 2, 3, 4, 0], [2, 5]]],
  ['The Shield', [[1, 9], [5, 10], [9, 9], [8, 3], [5, 0], [2, 3]], [[0, 1, 2, 3, 4, 5, 0], [1, 4]]],
  ['The Swan', [[5, 0], [5, 5], [4, 9], [6, 10], [0, 6], [10, 6]], [[0, 1, 2, 3], [4, 1, 5]]],
  ['The Fish', [[0, 5], [4, 8], [8, 5], [4, 2], [10, 8], [10, 2]], [[0, 1, 2, 3, 0], [2, 4, 5, 2]]],
  ['The Scythe', [[2, 0], [6, 9], [3, 10], [0, 8], [3, 5]], [[0, 4, 1, 2, 3]]],
  ['The Hourglass', [[1, 10], [9, 10], [5, 5], [1, 0], [9, 0]], [[0, 1, 2, 4, 3, 2, 0]]],
  ['The Giant', [[3, 10], [7, 10], [2, 6], [8, 6], [4, 4], [6, 4], [2, 0], [8, 0]], [[0, 2, 4, 6], [1, 3, 5, 7], [2, 3], [4, 5], [0, 1]]],
  ['The Arrow', [[0, 0], [2, 2], [7, 7], [10, 10], [6, 10], [10, 6]], [[0, 1, 2, 3], [4, 3, 5]]],
  ['The Mountain', [[0, 0], [3, 6], [4, 4], [7, 10], [10, 0]], [[0, 1, 2, 3, 4, 0]]],
];

/** Degrees a grid unit of a figure spans: ~10° across, small enough to stand whole over the hills. */
const UNIT = 1.05;

/** Direction at `lon`, `lat` (degrees) in star-globe axes. */
const dir = (lon: number, lat: number): V3 =>
  [Math.cos(lat * DEG) * Math.cos(lon * DEG), Math.cos(lat * DEG) * Math.sin(lon * DEG), Math.sin(lat * DEG)];

/** The spot x° sideways (east) and y° up (toward the Home Star) of `c`. */
function beside(c: V3, x: number, y: number): V3 {
  const e = norm(cross([0, 0, 1], c)), n = cross(c, e), u = Math.tan(x * DEG), v = Math.tan(y * DEG);
  return norm([c[0] + e[0] * u + n[0] * v, c[1] + e[1] * u + n[1] * v, c[2] + e[2] * u + n[2] * v]);
}

/** The star river's own axes: its pole, tilted well over so the river climbs out of the horizon. */
const RIVER_POLE = dir(40, 28), RIVER_X = norm(cross([0, 0, 1], RIVER_POLE)), RIVER_Y = cross(RIVER_POLE, RIVER_X);
const onRiver = (lon: number, lat: number): V3 => {
  const [x, y, z] = dir(lon, lat);
  return [0, 1, 2].map(i => RIVER_X[i] * x + RIVER_Y[i] * y + RIVER_POLE[i] * z) as V3;
};

/** The whole globe, the same for every world, seeded once. */
export const GLOBE = (() => {
  let s = 0x9e3779b9;
  const r = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const bell = () => (r() + r() + r() - 1.5) / 1.5;   // -1..1, thick in the middle
  const color = () => { const k = r(); return k < 0.5 ? 0 : k < 0.74 ? 1 : k < 0.9 ? 2 : k < 0.97 ? 3 : 4; };
  const stars: GlobeStar[] = [], glows: Glow[] = [], constellations: Constellation[] = [];

  for (let i = 0; i < 3000; i++) {
    const b = 0.6 + 0.4 * r() ** 2;
    stars.push({ v: dir(r() * 360, Math.asin(r() * 2 - 1) / DEG), b, ph: r() * 6.28, c: color(), size: b > 0.92 ? 2 : 1 });
  }
  // The star river: a band of dust and soft light right round the globe, its colour drifting along it.
  for (let i = 0; i < 3600; i++) stars.push({ v: onRiver(r() * 360, bell() * 13), b: 0.35 + r() * 0.5, ph: r() * 6.28, c: color(), size: 0 });
  for (let i = 0; i < 460; i++) {
    const lon = r() * 360, side = r() < 0.5 ? -1 : 1;   // two banks with a darker rift between them
    glows.push({ v: onRiver(lon, side * (1.5 + r() * 5)), r: 2.5 + r() * 5, a: 0.07 + r() * 0.13, c: Math.floor(lon / 360 * GLOW_COLORS.length + r() * 0.8) % GLOW_COLORS.length });
  }
  // Nebulae: a knot of coloured light round a tight cluster of stars.
  for (let i = 0; i < 26; i++) {
    const c = dir(i * 137.508, Math.asin(1 - 2 * (i + 0.5) / 26) / DEG), hue = Math.floor(r() * GLOW_COLORS.length);
    for (let k = 0; k < 13; k++) glows.push({ v: beside(c, bell() * 7, bell() * 4), r: 1 + r() * 2.6, a: 0.12 + r() * 0.16, c: (hue + (k % 3 === 2 ? 1 : 0)) % GLOW_COLORS.length });
    for (let k = 0; k < 16; k++) stars.push({ v: beside(c, bell() * 3, bell() * 2.2), b: 0.5 + r() * 0.5, ph: r() * 6.28, c: color(), size: k < 4 ? 1 : 0 });
  }
  // Constellations spread evenly, each figure once by the Home Star's half and once, mirrored, by the other.
  for (let i = 0; i < 2 * FIGURES.length; i++) {
    const [name, pts, strokes] = FIGURES[(i * 7) % FIGURES.length], flip = i < FIGURES.length ? 1 : -1;
    const at = dir(i * 137.508 + 60, Math.asin(1 - 2 * (i + 0.5) / (2 * FIGURES.length)) / DEG);
    const vs = pts.map(([x, y]) => beside(at, flip * (x - 5) * UNIT, (y - 5) * UNIT));
    const lines = strokes.flatMap(st => st.slice(1).map((q, k): [number, number] => [st[k], q]));
    constellations.push({ name, at, stars: vs, lines });
    for (const v of vs) stars.push({ v, b: 1, ph: r() * 6.28, c: i % 3, size: 2 });
  }
  // Four wandering lights, and the two pole stars: gold over home, ember over the Starforge.
  ([[20, 12, 2], [118, -16, 3], [205, 20, 1], [300, -8, 4]] as const).forEach(([lon, lat, c]) => stars.push({ v: dir(lon, lat), b: 1, ph: 0, c, size: 3 }));
  stars.push({ v: [0, 0, 1], b: 1, ph: 0, c: 2, size: 3 }, { v: [0, 0, -1], b: 1, ph: 0, c: 3, size: 3 });
  return { stars, glows, constellations };
})();

/** The camera in star-globe axes: `f` ahead along the ground, `r` right, `u` overhead. */
export interface GlobeView { f: V3; r: V3; u: V3 }

/** The view from `p` looking along tangent `fwd` (its right `right`), at local `hour`, on the planet whose North Pole is `home`. */
export function globeView(p: V3, fwd: V3, right: V3, home: V3, hour: number): GlobeView {
  const e1 = norm(cross(Math.abs(home[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], home)), e2 = cross(home, e1);
  const c = Math.cos(hour * 15 * DEG), s = Math.sin(hour * 15 * DEG);
  // The ground turns east under the stars, so they wheel west.
  const to = (v: V3): V3 => { const x = dot(v, e1), y = dot(v, e2); return [x * c - y * s, x * s + y * c, dot(v, home)]; };
  return { f: to(fwd), r: to(right), u: to(p) };
}

/** Screen spot of globe direction `v` (the same pinhole projection as celestial.ts skyPoint), or null when it is behind or well off the side. */
export function globePoint(v: V3, g: GlobeView, f: number, hy: number, cx: number, tilt?: Tilt): { x: number; y: number } | null {
  if (tilt) return tiltPoint(dot(v, g.f), dot(v, g.r), dot(v, g.u), tilt, cx);
  const d = dot(v, g.f);
  if (d < 0.6) return null;
  return { x: cx + f * dot(v, g.r) / d, y: hy - f * dot(v, g.u) / d };
}
