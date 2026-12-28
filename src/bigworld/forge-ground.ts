// The ground the Starforge stands on (Todd 2026-12-28: "bigger than the towns, bigger than any of the castles ...
// a whole area where it's just a huge, awesome, fiery, evil-looking, bad, dangerous place").
//
// The site is the land nearest the far side of the world, so on one seed it is a sandbank and on another a
// mountainside. Whatever was there, the Starforge makes its own ground: a black plateau FORGE_R tiles in
// radius melting into the natural land by FORGE_OUT, a hill in the middle for the citadel, a moat of lava
// round it crossed by four causeways, and rivers of lava running out from the moat between them. gen.ts
// lays it over the natural tiles and heights (tileAt, altitudeAt and generateChunk alike), as it does the
// Molten Sea. The buildings are starforge3d.ts. Nothing here cuts the forge off: every quarter of the
// plateau has its own causeway, and a ring road bridges the rivers.
//
// Frame: `a` tiles out toward the great gate, `b` tiles to its side, from the Starforge's own tile. Pure: no DOM.
import { isleCentre } from './ember-isle';
import { FORGE_R } from './forge-id';
import { vnoise3 } from './noise';
import { angle, dot, RADIUS, tileOf, type V3 } from './sphere';

/** The plateau's radius, and where the last of it melts into the natural land (tiles). */
export { FORGE_R };
export const FORGE_OUT = 128;
/** The citadel's hill: level out to HILL_IN, down to the plateau by HILL_OUT, HILL_H tiles high. */
const HILL_IN = 30, HILL_OUT = 38, HILL_H = 4;
/** The moat's shores (each wavers by up to MOAT_WAVE), and how far its lava lies below the banks. */
export const MOAT_IN = 41, MOAT_EDGE = 51;
const MOAT_WAVE = 1.4, SUNK = 0.75;
/** Half widths of the causeway from the great gate and of the other three. */
export const CAUSEWAY = 4.2, SIDE_CAUSEWAY = 2.8;
/** The ring road round the moat. */
export const RING_IN = 53.6, RING_OUT = 57.4;
/** Lava pools standing on the plateau: [degrees from the gate, distance, radius], on both sides of it. */
const POOLS: [number, number, number][] = [[45, 90, 8], [135, 90, 8], [32, 65, 4.5], [57, 64, 4], [123, 65, 4.5], [30, 92, 4]];

export interface ForgeFrame { face: number; i: number; j: number; /** unit vector toward the great gate (tile axes) */ gx: number; gy: number; /** the plateau's height (tiles) */ h: number }

/** The land round it is burnt to ash out to here (tiles), whatever region it lies in. */
export const ASH_IN = 170, ASH_OUT = 330;
const COS = Math.cos((ASH_OUT + 1) / RADIUS);
/** Is p on the forge's ground or the ash round it? Cheap (a chunk's quick skip). */
export function nearForge(seed: number, p: V3) {
  const c = isleCentre(seed);
  return !!c && dot(p, c) > COS;
}
/** How much of the ground's look at p is ash (0..1). */
export function ashShare(seed: number, p: V3) {
  const c = isleCentre(seed);
  return c ? 1 - smooth((angle(p, c) * RADIUS - ASH_IN) / (ASH_OUT - ASH_IN)) : 0;
}
/** The frame's own tile, before its gate and height are known (gen.ts forgeFrame adds them). */
export function forgeTileOf(seed: number) {
  const c = isleCentre(seed);
  return c ? tileOf(c) : null;
}

const smooth = (x: number) => x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x);
/** How much of the ground r tiles from the middle is the forge's (1 on the plateau, 0 past FORGE_OUT). */
export const forgeShare = (r: number) => 1 - smooth((r - FORGE_R) / (FORGE_OUT - FORGE_R));

export const enum Ground { Natural, Ash, Lava, Road }
/** The forge's ground at (a, b): what lies there and its height above the plateau (tiles). */
export const ground = { g: Ground.Natural as Ground, h: 0, share: 0 };
export function forgeGround(a: number, b: number): typeof ground {
  const r = Math.hypot(a, b), aa = Math.abs(a), ab = Math.abs(b);
  ground.g = Ground.Natural; ground.h = 0; ground.share = 0;
  if (r >= FORGE_OUT) return ground;
  ground.share = forgeShare(r);
  ground.h = r <= HILL_IN ? HILL_H : r < HILL_OUT ? HILL_H * (HILL_OUT - r) / (HILL_OUT - HILL_IN) : 0;
  ground.g = Ground.Ash;
  // The four roads: out from the ring wall over the causeways and on past the plateau's edge.
  const main = a > 0 && ab <= aa, across = Math.min(aa, ab), half = main ? CAUSEWAY : SIDE_CAUSEWAY;
  const road = across < half - 0.6 && r > (main ? 4 : 31) && r < FORGE_R + 8;
  const ring = r > RING_IN && r < RING_OUT;
  if (road || ring) { ground.g = Ground.Road; return ground; }
  if (across < half + 0.3) return ground;
  const wave = (k: number) => MOAT_WAVE * Math.sin(Math.atan2(b, a) * k + k);
  let lava = r > MOAT_IN + wave(9) && r < MOAT_EDGE + wave(11);
  // Rivers from the moat between the causeways, winding out to a pool; and a stream down from each volcano.
  if (!lava && r >= MOAT_EDGE - 2 && r < 90) {
    const off = (aa - ab) * Math.SQRT1_2 - 3.2 * Math.sin(r / 8 + (a > 0 ? 0 : 2) + (b > 0 ? 0 : 1)) * Math.min(1, (r - 50) / 12);
    lava = Math.abs(off) < 2 + (r - 50) * 0.04;
    if (!lava && a < 0 && r < 60.5) lava = Math.abs(Math.atan2(ab, -a) - Math.PI / 8) * r < 1.9;
  }
  if (!lava) for (const [deg, d, rad] of POOLS) {
    const t = deg * Math.PI / 180, x = a - Math.cos(t) * d, y = ab - Math.sin(t) * d;
    if (Math.abs(x) > rad + 1 || Math.abs(y) > rad + 1) continue;
    if (Math.hypot(x, y) < rad * (0.86 + 0.14 * Math.sin(Math.atan2(y, x) * 3 + deg))) { lava = true; break; }
  }
  if (lava) { ground.g = Ground.Lava; ground.h = -SUNK; return ground; }
  if (r > RING_OUT + 3 && across > half + 3) ground.h += 0.9 * vnoise3(0xf09e, a * 0.11 + 31, b * 0.11 + 7, 0.5);   // rough ground off the roads
  return ground;
}
