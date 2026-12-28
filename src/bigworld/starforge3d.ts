// The Starforge from outside: the last place in the world and the biggest thing on it (Todd 2026-12-28: "It should be
// bigger than the towns, bigger than any of the castles ... a huge, awesome, fiery, evil-looking, bad, dangerous place").
//
// A structure is drawn as blocks only when it lies wholly on the tile chart, so the forge is not one huge
// structure but eight, on ground of its own (forge-ground.ts): the citadel in the middle (it carries the
// place's id: its gate is where the party goes in), and round it the great gate with its two colossi, two blast
// furnaces, two rings of claws and two volcanoes. Together about 200 tiles across; the grandest castle is 68.
//
// The citadel is a black keep in steps with a burning face over a furnace mouth, lava pouring down its front,
// horned towers, chimneys, and four claws at the top round a captive star, a hundred tiles up.
//
// Frame of each part: `a` tiles out from the forge's middle (for the citadel: toward the great gate), `b` to its
// side. What hangs (z0 > 0) is dear to draw, so nearly all is stood on the ground, one piece inside the next.
// structures.ts imports this file: its exports are used inside functions only, never at module load.
import type { ForgeFrame } from './forge-ground';
import { FORGE_R, STARFORGE_ID, STARFORGE_NAME } from './forge-id';
import type { Vent } from './forge-fire';
import { ihash } from './noise';
import { N, tileCenter } from './sphere';
import {
  C_BANNER, C_CRYSTAL, C_GLASS, C_GLOW, C_GOLD, C_IRON, C_ROCK, C_SLIT, C_STONE, C_STONE_TOP, CODE_STREET, CODE_YARD, CONE, CRENEL, DOME, FLAT, HIP,
  PYRAMID, SLOTS, TRUNC, W_BASALT, W_GLOW, W_GLYPH, W_LAVAFALL, W_SMOOTH, W_STONE, W_VOLCANO,
  box, cyl, disc, place, rnd, street, type Ctx, type Elem, type Gate, type StructPlace,
} from './structures';

/** Per part: the radius its walls fill and the half size of its raster (tiles; at most MAX_EXT). */
export const FORGE_PARTS: Record<string, { R: number; ext: number }> = {
  citadel: { R: 37, ext: 41 }, gate: { R: 27, ext: 32 }, furnace: { R: 15, ext: 21 }, claws: { R: 16, ext: 21 }, volcano: { R: 19, ext: 23 },
};
/** Where the parts stand: kind, degrees from the great gate, tiles from the middle. */
const WHERE: [string, number, number][] = [
  ['citadel', 0, 0], ['gate', 0, 76], ['furnace', 67, 80], ['furnace', -67, 80], ['claws', 112, 79], ['claws', -112, 79], ['volcano', 157, 82], ['volcano', -157, 82],
];
/** Walls all round, as the walk and the time away measure it: the whole plateau. */
export const FORGE_WALLS = FORGE_R - 4;
export const isForgePart = (id: string) => id === STARFORGE_ID || id.startsWith('forge:');

export function forgePartsOf(f: ForgeFrame): StructPlace[] {
  // (Beside an edge of the globe's cube, on one world in hundreds, a work that would hang over it is left out.)
  return WHERE.flatMap(([tier, deg, d], k) => {
    const t = deg * Math.PI / 180, a = Math.cos(t) * d, b = Math.sin(t) * d;
    const i = f.i + Math.round(a * f.gx - b * f.gy), j = f.j + Math.round(a * f.gy + b * f.gx);
    const e = FORGE_PARTS[tier].ext;
    if (k && (i < e || j < e || i >= N - e || j >= N - e)) return [];
    return [{ id: k ? `forge:${k}` : STARFORGE_ID, n: 900 + k, kind: 'forge', tier, name: STARFORGE_NAME, p: tileCenter(f.face, i, j) }];
  });
}

class Smith {
  private n = 0;
  readonly gx: number; readonly gy: number;
  constructor(readonly c: Ctx, f: ForgeFrame) {
    const x = c.i0 - f.i, y = c.j0 - f.j, l = Math.hypot(x, y);
    this.gx = l > 1 ? x / l : f.gx; this.gy = l > 1 ? y / l : f.gy;
  }
  u(a: number, b: number) { return this.gx * a - this.gy * b; }
  v(a: number, b: number) { return this.gy * a + this.gx * b; }
  r(k: number) { return rnd(this.c.h, k); }
  private seed() { return ihash(this.c.h, this.n++, 0x5f0); }
  /** Stand e on the ground (left out where lava or a road lies under it). */
  private put(e: Elem, vital = false): Elem | null {
    e.vital = vital;
    return place(this.c, e, 9) ? e : null;
  }
  /** A box: half length hl out along `a`, half width hw along `b`, turned `turn` radians. */
  box(a: number, b: number, hl: number, hw: number, h: number, roof = FLAT, rh = 0, wall = C_STONE, pat = W_STONE, turn = 0, roofc = wall, side = 0): Elem | null {
    return this.put(this.mk(a, b, hl, hw, h, roof, rh, wall, pat, turn, roofc, side));
  }
  private mk(a: number, b: number, hl: number, hw: number, h: number, roof: number, rh: number, wall: number, pat: number, turn: number, roofc: number, side: number) {
    const x = Math.cos(turn), y = Math.sin(turn);
    return box(this.u(a, b), this.v(a, b), this.gx * x - this.gy * y, this.gy * x + this.gx * y, hl, hw, h, roof, rh, wall, roofc, pat, this.seed(), side);
  }
  cyl(a: number, b: number, r: number, h: number, roof = FLAT, rh = 0, wall = C_STONE, pat = W_STONE, roofc = wall): Elem | null {
    return this.put(cyl(this.u(a, b), this.v(a, b), r, h, roof, rh, wall, roofc, pat, this.seed()));
  }
  /** Hang a box from `on`, from z0 up to h. */
  hang(on: Elem | null, a: number, b: number, hl: number, hw: number, z0: number, h: number, wall = C_STONE, pat = W_STONE, roof = FLAT, rh = 0) {
    if (on) this.lift(this.mk(a, b, hl, hw, h, roof, rh, wall, pat, 0, wall, 0), on, z0);
  }
  hangCyl(on: Elem | null, a: number, b: number, r: number, z0: number, h: number, wall: number, pat: number, roof = FLAT, rh = 0) {
    if (on) this.lift(cyl(this.u(a, b), this.v(a, b), r, h, roof, rh, wall, wall, pat, this.seed()), on, z0);
  }
  private lift(e: Elem, on: Elem, z0: number) { e.base = on.base; e.on = on; e.z0 = z0; e.open = true; this.c.elems.push(e); }

  /** Smoke, fire or the star, from here (forge-fire.ts). */
  vent(kind: Vent['kind'], a: number, b: number, h: number, r: number) { this.c.vents.push({ kind, u: this.u(a, b), v: this.v(a, b), h, r }); }

  /** A chimney: a banded stack with fire at its lip. */
  stack(a: number, b: number, r: number, h: number) {
    this.cyl(a, b, r + 0.7, h * 0.3, FLAT, 0, C_ROCK, W_BASALT);
    this.cyl(a, b, r, h);
    this.cyl(a, b, r + 0.35, h * 0.72, FLAT, 0, C_IRON, W_SMOOTH);
    this.cyl(a, b, r * 0.72, h + 0.7, DOME, r * 0.5, C_GLOW, W_GLOW);
    this.vent('stack', a, b, h + 1, r);
  }
  /** A brazier on a post. */
  fire(a: number, b: number, h = 4) {
    this.cyl(a, b, 0.85, h, FLAT, 0, C_IRON, W_SMOOTH);
    this.cyl(a, b, 0.62, h + 0.4, CONE, 2.2, C_GLOW, W_GLOW);
  }
  /** Shards of obsidian leaning on one another. */
  shards(a: number, b: number, h: number, k: number) {
    this.cyl(a, b, h * 0.13, h * 0.35, CONE, h * 0.65, C_ROCK, W_BASALT);
    for (let q = 0; q < 2; q++) {
      const t = this.r(k * 7 + q) * 6.3, d = h * 0.16;
      this.cyl(a + Math.cos(t) * d, b + Math.sin(t) * d, h * 0.09, h * 0.2, CONE, h * (0.3 + 0.2 * this.r(k * 7 + q + 3)), C_ROCK, W_BASALT);
    }
  }
}

export function forgeLayout(c: Ctx, part: string) {
  const m = new Smith(c, c.raw.forge!()!);
  if (part === 'citadel') citadel(m); else if (part === 'gate') greatGate(m); else if (part === 'furnace') furnace(m); else if (part === 'claws') claws(m); else volcano(m);
  disc(c, 0, 0, c.ext, CODE_YARD);
}

// ---- the citadel ----------------------------------------------------------------------------------
function citadel(m: Smith) {
  const c = m.c, W = 33;
  (c as unknown as { gates: Gate[] }).gates = [[1, 0], [0, 1], [-1, 0], [0, -1]].map(([x, y]) => ({ u: m.u(x * W, y * W), v: m.v(x * W, y * W), dx: m.u(x, y), dy: m.v(x, y) }));
  // The way in from the great gate, broad enough for an army, to the furnace mouth (the place's own spot).
  street(c, 0, 0, m.u(41, 0), m.v(41, 0), 3.2);
  disc(c, 0, 0, 3.4, CODE_STREET, true);
  const X = -19;   // the keep's middle
  // The keep, in steps: each stands on the ground inside the one below.
  const foot = m.box(X, 0, 13.6, 16, 10, FLAT, 0, C_ROCK, W_BASALT);
  m.box(X - 1, 0, 11.2, 13, 24, CRENEL, 0, C_STONE);
  m.box(X - 1.5, 0, 8.6, 10, 40, CRENEL, 0, C_STONE);
  m.cyl(X - 1.5, 0, 8, 47, FLAT, 0, C_IRON, W_GLYPH);
  m.cyl(X - 1.5, 0, 6.8, 58, CRENEL, 0, C_STONE);
  const neck = m.cyl(X - 1.5, 0, 5, 66, FLAT, 0, C_ROCK, W_BASALT);
  // Ribs up its sides.
  for (const s of [-1, 1]) for (const a of [X + 8, X, X - 9]) m.box(a, s * 14.2, 1.1, 2.4, 19, PYRAMID, 7, C_IRON, W_SMOOTH);
  // The captive star, in four claws: each climbs in steps and bends in over it.
  m.cyl(X - 1.5, 0, 1.7, 80, FLAT, 0, C_GLOW, W_GLOW);
  m.hangCyl(neck, X - 1.5, 0, 4.4, 77, 80, C_CRYSTAL, W_GLOW);
  m.hangCyl(neck, X - 1.5, 0, 6, 80, 84.5, C_CRYSTAL, W_GLOW, DOME, 5.4);
  m.vent('star', X - 1.5, 0, 84, 6);
  for (let q = 0; q < 4; q++) {
    const t = Math.PI / 4 + q * Math.PI / 2;
    for (const [d, r, h, rh] of [[11.4, 2, 52, 5], [10.6, 1.7, 68, 5], [9.7, 1.45, 82, 4], [8.4, 1.1, 91, 9]]) m.box(X - 1.5 + Math.cos(t) * d, Math.sin(t) * d, r, r, h, PYRAMID, rh, C_IRON, W_SMOOTH, t);
  }
  // The face: a furnace for a mouth with tusks, slanting eyes under an iron brow, and horns.
  const F = X + 13.6, G = X + 10.2;   // the fronts of the foot and of the main block
  m.box(F + 0.2, 0, 0.5, 4.2, 7.6, FLAT, 0, C_GLOW, W_GLOW);
  for (const s of [-1, 1]) {
    m.box(F + 0.5, s * 5.6, 1, 1.4, 11.5, PYRAMID, 3.5, C_IRON, W_SMOOTH);
    m.box(F + 1, s * 3.6, 0.6, 0.55, 2.2, PYRAMID, 3.6, C_STONE_TOP, W_SMOOTH);
    // Lava from the block's roof to the foot's, and down the foot to the ground.
    m.box(G + 0.3, s * 10.4, 0.45, 1.7, 23, FLAT, 0, C_GLOW, W_LAVAFALL);
    m.box(F + 0.3, s * 10.4, 0.5, 2, 9.4, FLAT, 0, C_GLOW, W_LAVAFALL);
    m.box(X - 3, s * 16.3, 1.8, 0.5, 9.5, FLAT, 0, C_GLOW, W_LAVAFALL);
    for (const [b0, b1, z0, z1] of [[1.7, 3.2, 14.4, 16.4], [3.2, 5, 15, 18.2], [5, 7, 16.2, 19.6]]) m.hang(foot, G + 0.25, s * (b0 + b1) / 2, 0.35, (b1 - b0) / 2, z0, z1, C_GLOW, W_GLOW);
    m.hang(foot, G + 0.5, s * 4.6, 0.6, 3.4, 20, 21.6, C_IRON, W_SMOOTH);
    for (const [b, r, h, rh] of [[8.9, 1.7, 44, 4], [10.5, 1.5, 50, 3], [11.6, 1.2, 55, 10]]) m.box(X + 3, s * b, r, r, h, PYRAMID, rh, C_STONE_TOP, W_SMOOTH);
  }
  m.hang(foot, F + 0.6, 0, 0.7, 4.4, 7.6, 10.6, C_IRON, W_SMOOTH);
  // Towers at its corners, horned, the back pair higher.
  for (const s of [-1, 1]) for (const [a, h, r] of [[X + 11.5, 33, 3.4], [X - 12, 45, 3.8]]) {
    const b = s * 17.6;
    m.cyl(a, b, r + 0.8, 7, FLAT, 0, C_ROCK, W_BASALT);
    m.cyl(a, b, r, h, CRENEL, 0, C_STONE);
    m.cyl(a, b, r * 0.62, h + 2.4, FLAT, 0, C_GLOW, W_GLOW);
    m.cyl(a, b, r * 0.55, h + 3, CONE, h * 0.34, C_BANNER, W_SMOOTH);
    for (let q = 0; q < 4; q++) { const t = q * Math.PI / 2 + Math.PI / 4; m.box(a + Math.cos(t) * r * 0.86, b + Math.sin(t) * r * 0.86, 0.5, 0.5, h + 1, PYRAMID, 5.5, C_IRON, W_SMOOTH, t); }
  }
  // Chimneys behind.
  for (const [b, h] of [[-9.5, 52], [-3.6, 61], [3.6, 57], [9.5, 49]]) if (Math.abs(b) > 4.5 || h > 0) m.stack(X - 14.6 + Math.abs(b) * 0.08, b, 2.1, h);
  // The ring wall, open where the four causeways come in, with a horned tower either side of each and between them.
  for (let k = 0; k < 32; k++) {
    const t0 = k / 32 * Math.PI * 2, t1 = (k + 1) / 32 * Math.PI * 2, t = (t0 + t1) / 2, across = Math.min(Math.abs(Math.cos(t)), Math.abs(Math.sin(t))) * W;
    if (across < 7) continue;
    m.box(Math.cos(t) * W, Math.sin(t) * W, 1.3, W * Math.tan(Math.PI / 32) + 0.35, 9.5, FLAT, 0, C_STONE, W_STONE, t);
    m.box(Math.cos(t) * W, Math.sin(t) * W, 0.55, 0.7, 10, PYRAMID, 5, C_IRON, W_SMOOTH, t);
  }
  for (let q = 0; q < 4; q++) for (const w of [-0.215, 0.215, Math.PI / 4]) {
    const t = q * Math.PI / 2 + w, main = q === 0 && Math.abs(w) < 0.5, h = main ? 25 : w > 0.5 ? 21 : 16, a = Math.cos(t) * W, b = Math.sin(t) * W;
    m.cyl(a, b, main ? 2.9 : 2.5, h, CRENEL, 0, C_STONE);
    m.cyl(a, b, 1.6, h + 0.6, CONE, h * 0.5, w > 0.5 || main ? C_BANNER : C_IRON, W_SMOOTH);
  }
  // Fires along the way in.
  for (const a of [7, 14, 21, 28]) for (const s of [-1, 1]) m.fire(a, s * 5.6, 3.6);
  for (let k = 0; k < 10; k++) { const t = 0.55 + m.r(k + 40) * 1.6, d = 18 + m.r(k + 60) * 9; m.shards(Math.cos(t) * d + 4, (k & 1 ? 1 : -1) * Math.sin(t) * d, 4 + 5 * m.r(k + 80), k); }
}

// ---- the great gate and its colossi ---------------------------------------------------------------
function greatGate(m: Smith) {
  street(m.c, m.u(-32, 0), m.v(-32, 0), m.u(32, 0), m.v(32, 0), 3.4);
  const A = -8;
  let on: Elem | null = null;
  for (const s of [-1, 1]) {
    on = m.box(A, s * 9.4, 5, 4.9, 20, CRENEL, 0, C_STONE) ?? on;
    m.box(A, s * 9.4, 5.9, 5.7, 5, FLAT, 0, C_ROCK, W_BASALT);
    m.box(A, s * 10, 3.6, 3.6, 31, CRENEL, 0, C_STONE);
    m.box(A, s * 10.4, 2.2, 2.2, 38, PYRAMID, 13, C_IRON, W_GLYPH);
    for (const [b, h, rh] of [[15.4, 17, 4], [17.4, 21, 3], [19, 24, 7]]) m.box(A, s * b, 1.4, 1.3, h, PYRAMID, rh, C_IRON, W_SMOOTH);
    m.box(A + 5.4, s * 9.4, 0.5, 1.5, 14, FLAT, 0, C_GLOW, W_LAVAFALL);
    // The curtain wall from the gate toward the rivers.
    for (const [a, b, t] of [[-10, 23.6, -0.15]]) m.box(a, s * b, 1.4, 4, 11, CRENEL, 0, C_STONE, W_STONE, s * t);
  }
  // Over the road: a horned skull with burning eyes, its teeth hanging in the way.
  m.hang(on, A, 0, 3.4, 4.9, 14, 22, C_STONE_TOP, W_SMOOTH);
  m.hang(on, A + 0.3, 0, 3.5, 3.5, 22, 25, C_STONE_TOP, W_SMOOTH, HIP, 2);
  for (const s of [-1, 1]) {
    m.hang(on, A, s * 2.1, 3.65, 1, 17.6, 19.8, C_GLOW, W_GLOW);
    m.hang(on, A, s * 0.9, 3, 0.35, 11.4, 14, C_STONE_TOP, W_SMOOTH);
    m.hang(on, A, s * 2.7, 3, 0.4, 10.4, 14, C_STONE_TOP, W_SMOOTH);
  }
  for (const s of [-1, 1]) colossus(m, 6, s * 15.5);
  for (const a of [2, 12, 22]) for (const s of [-1, 1]) m.fire(a, s * 5.8, 4.4);
  for (let k = 0; k < 8; k++) m.shards(-20 + m.r(k + 5) * 40, (k & 1 ? 1 : -1) * (22 + m.r(k + 15) * 6), 5 + 7 * m.r(k + 25), k);
}

/** A robed iron giant, its hands on a war hammer with a molten head: forty tiles from its foot to its horns. */
function colossus(m: Smith, a: number, b: number) {
  m.box(a, b, 5.6, 7.2, 3.4, FLAT, 0, C_ROCK, W_BASALT);
  const body = m.box(a, b, 4, 5.4, 13, HIP, 3, C_IRON, W_SMOOTH);
  m.box(a, b, 2.9, 4.4, 27, HIP, 2.4, C_IRON, W_SMOOTH);
  for (const s of [-1, 1]) {
    m.box(a + 0.3, b + s * 5.4, 2.3, 1.7, 25.5, PYRAMID, 5.5, C_STONE_TOP, W_SMOOTH);
    m.box(a - 0.2, b + s * 1.9, 0.8, 0.6, 35, PYRAMID, 7.5, C_STONE_TOP, W_SMOOTH);
    m.hang(body, a + 1.9, b + s * 0.8, 0.35, 0.5, 31.2, 32.1, C_GLOW, W_GLOW);
  }
  m.box(a, b, 1.9, 1.9, 34, PYRAMID, 2.4, C_IRON, W_SMOOTH);
  m.hang(body, a + 2.95, b, 0.3, 1.3, 20, 24, C_GLOW, W_GLOW);
  m.box(a + 5, b, 1.7, 3.6, 6.4, FLAT, 0, C_IRON, W_SMOOTH);
  for (const s of [-1, 1]) m.box(a + 5, b + s * 2.5, 1.95, 0.75, 7, FLAT, 0, C_GLOW, W_LAVAFALL);
  m.box(a + 5, b, 0.5, 0.55, 24, PYRAMID, 1.6, C_STONE_TOP, W_SMOOTH);
  for (const s of [-1, 1]) m.hang(body, a + 4.2, b + s * 1.4, 1.5, 1.1, 20.5, 23, C_STONE_TOP, W_SMOOTH);
}

// ---- the works ------------------------------------------------------------------------------------
/** A blast furnace: lava over its lip, fire in its mouths, chimneys and a great anvil by it. */
function furnace(m: Smith) {
  m.cyl(0, 0, 9, 11, FLAT, 0, C_ROCK, W_BASALT);
  m.cyl(0, 0, 7.4, 25, CRENEL, 0, C_STONE);
  m.cyl(0, 0, 6, 34, FLAT, 0, C_IRON, W_GLYPH);
  m.cyl(0, 0, 5, 41, CRENEL, 0, C_STONE);
  m.cyl(0, 0, 3.9, 42.4, DOME, 1.4, C_GLOW, W_GLOW);
  m.vent('stack', 0, 0, 43, 3.6);
  for (let q = 0; q < 6; q++) {
    const t = (q + 0.5) * Math.PI / 3, x = Math.cos(t), y = Math.sin(t);
    m.box(x * 9, y * 9, 1.7, 0.8, 17, PYRAMID, 9, C_IRON, W_SMOOTH, t);
    const w = q * Math.PI / 3;
    if (q % 3) m.box(Math.cos(w) * 8.9, Math.sin(w) * 8.9, 0.5, 2, 5.4, FLAT, 0, C_GLOW, W_GLOW, w);
    else { m.box(Math.cos(w) * 7.3, Math.sin(w) * 7.3, 0.5, 1.6, 24.4, FLAT, 0, C_GLOW, W_LAVAFALL, w); m.box(Math.cos(w) * 8.9, Math.sin(w) * 8.9, 0.5, 2, 10.6, FLAT, 0, C_GLOW, W_LAVAFALL, w); }
  }
  const s = m.r(3) < 0.5 ? 1 : -1;
  m.stack(-3, s * 13, 2.1, 46); m.stack(4, s * 13.5, 1.8, 38); m.stack(-7.5, -s * 12, 1.9, 42);
  // The anvil.
  const an = m.box(7, -s * 13, 2, 1.5, 4, FLAT, 0, C_IRON, W_SMOOTH);
  m.box(7, -s * 13, 2.7, 2, 1.2, FLAT, 0, C_IRON, W_SMOOTH);
  m.hang(an, 7, -s * 13, 4.4, 2, 4, 6.2, C_STONE_TOP, W_SMOOTH);
  m.hang(an, 7.5, -s * 13, 1.8, 0.7, 6.2, 6.7, C_GLOW, W_GLOW);
  for (let k = 0; k < 5; k++) { const t = m.r(k + 30) * 6.3; m.shards(Math.cos(t) * 17, Math.sin(t) * 17, 4 + 5 * m.r(k + 50), k); }
}

/** Claws of the earth closing over a splinter of the star. */
function claws(m: Smith) {
  const n = 6, turn = m.r(1);
  for (let q = 0; q < n; q++) {
    const t = (q + turn) / n * Math.PI * 2, k = 0.8 + 0.4 * m.r(q + 10);
    for (const [d, r, h, rh] of [[14.6, 2.6, 13, 4], [13.4, 2.2, 21, 4], [11.7, 1.8, 28, 4], [9.6, 1.4, 34, 3], [7.8, 1, 37, 9]]) m.box(Math.cos(t) * d, Math.sin(t) * d, r, r, h * k, PYRAMID, rh, C_ROCK, d > 12 ? W_BASALT : W_SMOOTH, t);
  }
  m.cyl(0, 0, 5, 1.6, FLAT, 0, C_GLOW, W_GLOW);
  m.cyl(0, 0, 2.6, 9, CONE, 15, C_GLASS, W_GLOW);
  for (let q = 0; q < 5; q++) { const t = q * 1.257 + turn; m.cyl(Math.cos(t) * 2.9, Math.sin(t) * 2.9, 1.2, 4, CONE, 5 + 5 * m.r(q + 70), C_SLIT, W_GLOW); }
  for (let k = 0; k < 6; k++) { const t = m.r(k + 30) * 6.3; m.shards(Math.cos(t) * 18, Math.sin(t) * 18, 4 + 6 * m.r(k + 50), k); }
}

/** A volcano, lava running down it, a fire in its crater. */
function volcano(m: Smith) {
  const h = 42 + 10 * m.r(2);
  m.cyl(0, 0, 18.6, 0.6, TRUNC, h, C_ROCK, W_VOLCANO);
  m.cyl(0, 0, 4.9, h + 1.6, DOME, 2, C_GLOW, W_GLOW);
  m.vent('crater', 0, 0, h + 2, 5);
  for (let q = 0; q < 7; q++) { const t = (q + m.r(q + 5) * 0.6) / 7 * Math.PI * 2; m.cyl(Math.cos(t) * 5.9, Math.sin(t) * 5.9, 1.5, h - 1, CONE, 3 + 5 * m.r(q + 20), C_ROCK, W_BASALT); }
  for (let k = 0; k < 7; k++) { const t = m.r(k + 30) * 6.3; m.shards(Math.cos(t) * 19.4, Math.sin(t) * 19.4, 5 + 7 * m.r(k + 50), k); }
}

/** The forge's own colours: obsidian, black iron, and everything that burns. */
export function forgeColours(): Float32Array {
  const t = new Float32Array(SLOTS * 3).fill(60);
  const set = (k: number, r: number, g: number, b: number) => { t[k * 3] = r; t[k * 3 + 1] = g; t[k * 3 + 2] = b; };
  set(C_STONE, 74, 58, 66); set(C_STONE_TOP, 104, 86, 88); set(C_ROCK, 66, 48, 50); set(C_IRON, 46, 40, 52);
  set(C_SLIT, 255, 104, 34); set(C_GLASS, 255, 128, 40); set(C_GLOW, 255, 138, 34); set(C_CRYSTAL, 255, 232, 160);
  set(C_BANNER, 168, 26, 26); set(C_GOLD, 196, 128, 52);
  return t;
}
