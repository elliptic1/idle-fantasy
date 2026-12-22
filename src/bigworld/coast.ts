// Coastlines (Todd 2026-12-21: "simplify the terrain so there are fewer coastlines ... about half water
// half land sometimes and just scattered randomly. Doesn't look like a real planet. I do like having some
// islands but this is too much"). The raw elevation field hovers round sea level over whole countries, so
// its tile-scale noise broke them into specks. coastline() holds it to a smooth outline: land well inside
// the outline, sea well outside, one clean shore between, and a few whole islands out at sea.
//
// Nothing the player knows moves: towns, castles, camps, lairs and regions are still laid out on the raw
// field (gen.ts asLayout), and the outline bends round them. A place left at sea gets an island, a sea
// region left on land a lake or bay, a port its shore. The ground right by a place is kept tile for tile.
import { campsOf } from './camps';
import { planet } from './gen';
import { fbm3 } from './noise';
import { placesOf } from './places';
import { angle, N, RADIUS, tileOf, type V3 } from './sphere';
import { homeSpring } from './springs';

const smooth = (t: number) => { t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); };

/** How sharply the ground leaves sea level at the outline (narrow beaches), and how high / deep that alone takes it. */
const STEEP = 40, LAND_MIN = 0.014, SEA_MIN = -0.035;
/** Outline value a kept land place / sea region has at least. */
const SURE = 0.004;
/** Ground within KEEP_IN tiles of a place stays exactly as it was, blending out by KEEP_OUT. */
const KEEP_IN = 130, KEEP_OUT = 420;

/** The outline bent at p: by `by` within `flat` tiles, fading out at `reach`; `exact`: a place's own ground. */
interface Bend { p: V3; by: number; flat: number; reach: number; exact: boolean; /** Cosine of the reach (a hair wide): the cheap test. */ cos?: number }
const CELLS = 64, REACH = 9000;
/** `cap`: x, y, z and the cosine of the reach (with the cell slack) of each bend, flat: every cell scans them all once. */
interface Bends { all: Bend[]; cap: Float64Array; near: Map<number, Bend[]> }
const bendsOf = new Map<number, Bends>();

/** Outline before the bends: the continents and bays (c, m as in gen.ts elevation) and the islands. */
function base(seed: number, x: number, y: number, z: number, c: number, m: number, sea: number) {
  const b = c * 0.66 + 0.17 + (m - 0.5) * 0.05 - sea;
  const off = smooth((-b - 0.01) / 0.03);
  return off ? b + off * Math.max(0, fbm3(seed ^ 0x15a9d, x / 14000, y / 14000, z / 14000, 3) - 0.7) * 2.4 : b;
}

function build(seed: number): Bends {
  const pl = planet(seed), sea = pl.seaLevel, C = 2600 * (N / 8192), all: Bend[] = [];
  const at = (p: V3) => {
    const x = p[0] * RADIUS, y = p[1] * RADIUS, z = p[2] * RADIUS;
    return base(seed, x, y, z, fbm3(seed ^ 0x1234567, x / C, y / C, z / C, 5), fbm3(seed ^ 0x3c3c3c, x / 9000, y / 9000, z / 9000, 3), sea);
  };
  const land = (p: V3, flat: number, reach: number, exact = false) => { const by = Math.max(0, SURE - at(p)); if (by || exact) all.push({ p, by, flat, reach, exact }); };
  for (const q of placesOf(seed)) {
    if (q.kind === 'port') all.push({ p: q.p, by: -at(q.p), flat: 200, reach: REACH, exact: true });
    // The Starforge's isle (ember-isle.ts, ISLE_R 3,600) is land from shore to shore: the airship sets down on it.
    else if (q.story === 'final') all.push({ p: q.p, by: Math.max(0, 0.03 - at(q.p)), flat: 3700, reach: REACH, exact: true });
    else land(q.p, 600, 4500, true);
  }
  for (const q of campsOf(seed)) land(q.p, 200, 3000, true);
  const spring = homeSpring(seed);
  if (spring) land(spring.p, 100, 2000);
  // Lairs stand within 400 tiles of their region's seed (lairOf).
  for (const g of pl.regions) {
    if (!g.sea) land(g.p, 420, 3500);
    else { const by = Math.min(0, -SURE - at(g.p)); if (by) all.push({ p: g.p, by, flat: 420, reach: 3500, exact: false }); }
  }
  const cap = new Float64Array(all.length * 4);
  // Any point of a cell is within two cell widths of any other (cube cells stretch by less than that).
  all.forEach((q, i) => { q.cos = Math.cos((q.reach + 1) / RADIUS); cap.set(q.p, i * 4); cap[i * 4 + 3] = Math.cos(Math.min(Math.PI, (q.reach + N / CELLS * 2) / RADIUS)); });
  return { all, cap, near: new Map() };
}
function bends(seed: number, p: V3): Bend[] {
  let b = bendsOf.get(seed);
  if (!b) { if (bendsOf.size > 4) bendsOf.clear(); b = build(seed); bendsOf.set(seed, b); }
  const t = tileOf(p), s = N / CELLS, key = (t.face * CELLS + Math.floor(t.j / s)) * CELLS + Math.floor(t.i / s);
  let near = b.near.get(key);
  if (!near) {
    near = [];
    for (let i = 0, c = b.cap; i < c.length; i += 4) if (p[0] * c[i] + p[1] * c[i + 1] + p[2] * c[i + 2] > c[i + 3]) near.push(b.all[i / 4]);
    b.near.set(key, near);
  }
  return near;
}

/**
 * The elevation at p with its coast tidied: `raw` is the field's own value there, c and m its continent
 * and bay noise (0..1). `fine`: with the coves of a real shore (false: the world-scale look).
 */
export function coastline(seed: number, p: V3, raw: number, c: number, m: number, fine: boolean): number {
  const sea = planet(seed).seaLevel, x = p[0] * RADIUS, y = p[1] * RADIUS, z = p[2] * RADIUS;
  let b = base(seed, x, y, z, c, m, sea), up = 0, down = 0, keep = 0;
  for (const q of bends(seed, p)) {
    if (p[0] * q.p[0] + p[1] * q.p[1] + p[2] * q.p[2] < q.cos!) continue;
    const d = angle(p, q.p) * RADIUS;
    if (d >= q.reach) continue;
    const w = q.by * (1 - smooth((d - q.flat) / (q.reach - q.flat)));
    if (w > up) up = w; else if (w < down) down = w;
    if (q.exact && d < KEEP_OUT) keep = Math.max(keep, 1 - smooth((d - KEEP_IN) / (KEEP_OUT - KEEP_IN)));
  }
  if (keep >= 1) return raw;
  b += up + down;
  if (fine && Math.abs(b) < 0.006) b += (fbm3(seed ^ 0xc0a57, x / 1100, y / 1100, z / 1100, 2) - 0.5) * 0.004 + (fbm3(seed ^ 0xc0e, x / 90, y / 90, z / 90, 2) - 0.5) * 0.0006;
  const e = sea + Math.max(Math.min(LAND_MIN, b * STEEP), Math.min(Math.max(SEA_MIN, b * STEEP), raw - sea));
  return keep ? e + (raw - e) * keep : e;
}
