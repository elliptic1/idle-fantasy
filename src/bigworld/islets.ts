// Small named isles out at sea (Todd 2026-12-22: "bring back the small isles"). The tidied coasts (coast.ts)
// left the open sea without a speck of land, so Smuggler's Cay, Palm Atoll and the rest had nowhere to be.
// About one open-sea chunk in a hundred now has one islet, about 20 to 28 tiles across, wholly inside its chunk:
// the continents' outline and everything laid out on the raw field stay as they are.
import { inMoat } from './ember-isle';
import { CHUNK, coarseElevation, lairOf, planet, regionAt } from './gen';
import { fbm3, ihash } from './noise';
import { angle, N, RADIUS, tangent, tileCenter, tileOf, walk, type V3 } from './sphere';
import { inIsle } from '../monsters/isle';

/** Radius of the lift (tiles; under half a chunk, so chunks never share one). Land fills most of it. */
const OUTER = 14;
const PER_10000 = 100;
const sites = new Map<number, V3 | null>();
let siteSeed = NaN;

/** The middle of the islet of chunk (face, cx, cy), or null: most have none. */
export function isletAt(seed: number, face: number, cx: number, cy: number): V3 | null {
  const id = face * (N / CHUNK) + cx;
  if (ihash(seed ^ 0x15e7, id, cy) % 10000 >= PER_10000) return null;
  if (seed !== siteSeed || sites.size > 20000) { sites.clear(); siteSeed = seed; }
  const key = id * (N / CHUNK) + cy;
  let p = sites.get(key);
  if (p === undefined) { p = tileCenter(face, cx * CHUNK + CHUNK / 2, cy * CHUNK + CHUNK / 2); if (!open(seed, p)) p = null; sites.set(key, p); }
  return p;
}

/** Open sea all round, clear of the secret isle's mist, the Molten Sea and the sea guardian's lair. */
function open(seed: number, p: V3) {
  const deep = (q: V3) => coarseElevation(seed, q) < planet(seed).seaLevel - 0.03;
  if (!deep(p) || inMoat(seed, p) || inIsle(seed, p) || angle(p, lairOf(seed, regionAt(seed, p))) * RADIUS < 120) return false;
  for (let k = 0; k < 6; k++) if (!deep(walk(p, tangent(p, [Math.cos(k * 1.05), Math.sin(k * 1.05), 0.31]), 250).p)) return false;
  return true;
}

/** gen.ts elevation() hook: `e` is the tidied elevation at p, raised where an islet stands. */
export function isletLift(seed: number, p: V3, e: number) {
  const sea = planet(seed).seaLevel;
  if (e >= sea) return e;
  const t = tileOf(p), c = isletAt(seed, t.face, Math.floor(t.i / CHUNK), Math.floor(t.j / CHUNK));
  if (!c) return e;
  const r = 1 - angle(p, c) * RADIUS / OUTER;
  if (r <= 0) return e;
  const wob = fbm3(seed ^ 0x15e8, p[0] * RADIUS / 9, p[1] * RADIUS / 9, p[2] * RADIUS / 9, 2) - 0.5;
  // Low as the secret isle: beach and grass, never a cliff.
  return Math.max(e, Math.min(sea + 0.02, sea - 0.03 + 0.09 * r + wob * 0.02));
}
