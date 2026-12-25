// Natural formations (Todd 2026-12-24: "Make the landscape more interesting. Cliffs boulders waterfalls
// valleys quicksand caves hills deserts tundra icebergs"): crags with waterfalls, cliffs, boulder fields,
// caves the party can walk through, rock arches, ice and basalt, and icebergs on the cold seas. Each is built
// from the landmarks' solids (landmark3d.ts, sea3d.ts Sculptor), its hash setting the turn, the proportions
// and the pieces, so no two match. gen.ts formationOfChunk decides where one stands (open level ground, a
// walkable rim all round); the rolling hills, valleys, dunes and quicksand are in the ground itself (gen.ts).
//
// Local frame: tiles, origin at the spot, everything solid within FORM_R less a walkable rim. They have no
// name and are no place: nothing of them is saved.
import { BIOMES } from '../palettes';
import type { LmKit } from './landmark3d';
import type { LandmarkSpec } from './landmarks';
import { Sculptor } from './sea3d';
import {
  C_BARK, C_CRYSTAL, C_DOOR, C_GLOW, C_LEAF, C_LIGHT, C_MOSS, C_ROCK, C_SNOW, C_WATER, CONE, DOME, FLAT, PYRAMID, RUIN, W_BARK, W_BASALT, W_CRAG,
  W_ICE, W_FALL, W_GLOW, W_LEAF, W_ROCK, W_SMOOTH, W_WATER,
} from './structures';

export type Formation = 'boulders' | 'crag' | 'waterfall' | 'cave' | 'arch' | 'ice' | 'icefall' | 'icecave' | 'columns' | 'iceberg';
export const FORMATIONS: Formation[] = ['boulders', 'crag', 'waterfall', 'cave', 'arch', 'ice', 'icefall', 'icecave', 'columns', 'iceberg'];
/** Radius (tiles) of the open level ground a formation needs; its solids stay RIM inside it. */
export const FORM_R = 14;
const RIM = 2.5, REACH = FORM_R - RIM;

/** What stands in each biome palette (gen.ts BIOME order); one listed twice is twice as likely. */
const BY_PAL: Formation[][] = [
  /* Plains */ ['boulders', 'boulders', 'crag', 'waterfall', 'cave'],
  /* Forest */ ['waterfall', 'waterfall', 'crag', 'boulders', 'cave'],
  /* Desert */ ['arch', 'boulders', 'cave', 'crag'],
  /* Swamp */ ['boulders', 'cave', 'crag'],
  /* Tundra */ ['ice', 'ice', 'icefall', 'icecave', 'boulders'],
  /* Lava */ ['columns', 'columns', 'cave'],
  /* Coast */ ['arch', 'boulders', 'cave', 'waterfall'],
  /* Hills */ ['crag', 'crag', 'waterfall', 'boulders', 'cave'],
  /* Mountains */ ['crag', 'waterfall', 'boulders', 'cave'],
  /* Veil */ ['crag', 'boulders', 'cave'],
  /* Jungle */ ['waterfall', 'waterfall', 'cave', 'boulders'],
  /* RedRock */ ['arch', 'arch', 'boulders'],
  /* Canyon */ ['arch', 'boulders'],
  /* Alpine */ ['waterfall', 'crag', 'boulders', 'cave', 'icefall'],
  /* ColdCoast */ ['crag', 'boulders', 'waterfall', 'arch'],
];
/** Sea palettes with icebergs: polar ice and the cold coasts. */
export const SEA_FORM: ReadonlySet<number> = new Set([4, 14]);
export const pickFormation = (pal: number, h: number): Formation => { const l = BY_PAL[pal] ?? BY_PAL[0]; return l[h % l.length]; };

const TAU = Math.PI * 2, { sin, cos, max, min, hypot } = Math;
const ICY: ReadonlySet<Formation> = new Set(['ice', 'icefall', 'icecave', 'iceberg']);
const CRYSTAL_GLOW = [[120, 214, 255], [168, 255, 190], [214, 160, 255], [255, 206, 120]];

/** The look of formation `kind` on a base look (landmarks.ts landmarkSpec): its colours and builder. `snowy`: under snow. */
export function formationLook(base: LandmarkSpec, kind: Formation, snowy = false): LandmarkSpec {
  const b = BIOMES[base.palette] ?? BIOMES[0], icy = ICY.has(kind), dry = !!b.strata || base.palette === 2;
  const rock = b.rock ?? (base.palette === 2 ? [190, 142, 88] : base.palette === 5 ? [70, 62, 68] : b.path.map((v, i) => Math.round(v * 0.45 + [66, 66, 70][i])));
  const tint: Record<number, number[]> = {
    [C_ROCK]: rock,
    [C_MOSS]: snowy ? [232, 240, 250] : dry ? rock.map(v => min(255, v * 1.12)) : b.turf.map(v => v * 0.94),
    [C_LEAF]: b.turf.map((v, i) => v * [0.62, 0.72, 0.62][i]),
    [C_WATER]: icy ? [150, 206, 236] : b.water,
    [C_CRYSTAL]: [172, 218, 244],
    [C_DOOR]: rock.map(v => v * 0.3),
    [C_GLOW]: icy ? [150, 226, 255] : CRYSTAL_GLOW[(base.hash >>> 9) % CRYSTAL_GLOW.length],
  };
  return { ...base, moss: 0, tint, build: (k, s) => build(k, s, kind, snowy, dry) };
}

function build(k: LmKit, s: LandmarkSpec, kind: Formation, snowy: boolean, dry: boolean) {
  const sea = kind === 'iceberg', b = new Sculptor(k, s, !sea);
  if (!sea) k.ground(0, 0, REACH - 3);
  BUILD[kind](b, snowy, dry);
  if (!sea) k.clear(kind === 'boulders' ? 7 : REACH - 1);
}

/** A mass of layered rock with a turf (or snow) top: a block and a few slabs broken off it at other heights and turns, never round. */
const crag = (b: Sculptor, x: number, y: number, r: number, h: number, wall = C_ROCK) => {
  // Pulled in where a slab would reach the walkable rim.
  const d0 = hypot(x, y), lim = REACH + 0.3 - r * 1.38;
  if (d0 > lim) { x *= lim / d0; y *= lim / d0; }
  const a = b.r() * TAU;
  b.b(x, y, a, r * 0.92, r * 0.78, 0, h, wall, W_CRAG, PYRAMID, b.ab(0.3, 0.8), C_MOSS);
  for (let i = 0, n = r > 1.8 ? 3 : 2; i < n; i++) {
    const q = a + (i + b.ab(-0.25, 0.25)) / n * TAU, d = r * b.ab(0.45, 0.62), k = b.ab(0.5, 0.75);
    b.b(x + cos(q) * d, y + sin(q) * d, q + b.ab(0.3, 1.2), r * k, r * k * 0.8, 0, h * b.ab(0.55, 0.96), wall, W_CRAG, PYRAMID, b.ab(0.3, 0.9), C_MOSS);
  }
};
/** A rounded boulder; z0 above 0: resting on another. */
const boulder = (b: Sculptor, x: number, y: number, r: number, z0 = 0, cap = false) => {
  b.c(x, y, r, z0, z0 + r * 0.75, C_ROCK, W_ROCK, DOME, r * 0.8);
  if (cap) b.open(b.c(x, y, r * 0.72, z0 + r * 1.18, z0 + r * 1.28, C_SNOW, W_SMOOTH, DOME, r * 0.36));
};
const pine = (b: Sculptor, x: number, y: number, z: number, h: number) => {
  b.c(x, y, 0.16, z, z + h * 0.35, C_BARK, W_BARK);
  for (let i = 0; i < 3; i++) b.c(x, y, h * (0.26 - i * 0.06), z + h * (0.22 + i * 0.22), z + h * (0.28 + i * 0.22), C_LEAF, W_LEAF, CONE, h * 0.32);
};
const talus = (b: Sculptor, n: number, at: (i: number) => [number, number]) => {
  for (let i = 0; i < n; i++) { const [x, y] = at(i), r = b.ab(0.35, 0.9); if (hypot(x, y) + r < REACH) boulder(b, x, y, r); }
};
/** A jagged shard of ice, h tall: a block broken to a slanting point, a splinter or two against it. */
const shard = (b: Sculptor, x: number, y: number, r: number, h: number, wall = C_CRYSTAL) => {
  const a = b.r() * TAU, t = b.ab(0.35, 0.6);
  b.b(x, y, a, r, r * b.ab(0.55, 0.85), 0, h * t, wall, W_ICE, PYRAMID, h * (1 - t));
  for (let i = 0; i < 2; i++) {
    const q = a + b.ab(0, TAU), k = b.ab(0.35, 0.7);
    b.b(x + cos(q) * r * 0.7, y + sin(q) * r * 0.7, q, r * 0.6, r * 0.42, 0, h * k * 0.5, wall, W_ICE, PYRAMID, h * k * 0.5);
  }
};
/** Rock, or ice where the formation is of ice. */
const mass = (b: Sculptor, x: number, y: number, r: number, h: number, ice: boolean) => {
  if (ice) { shard(b, x, y, r, h * 1.15); b.b(x, y, b.r() * TAU, r * 0.95, r * 0.8, 0, h * 0.7, C_SNOW, W_SMOOTH, PYRAMID, 0.8); } else crag(b, x, y, r, h); };

/** A horseshoe of cliffs round a fall (one leap or two) into a pool, its stream running off among stones. */
function fall(b: Sculptor, snowy: boolean, dry: boolean, ice: boolean) {
  const H = b.ab(8.5, 13), lip = b.ab(1.3, 2.0), two = b.r() < 0.55, back = -7;
  // The water comes down the +x side of the middle block; the shoulders reach forward either side of the pool.
  crag(b, back, 0, 3.6, H);
  for (const sd of [-1, 1]) {
    crag(b, back + 0.9, sd * 3.7, 3.1, H + b.ab(0.6, 2.2));
    crag(b, back + 2.8, sd * 6.6, 2.6, H * b.ab(0.62, 0.82));
    crag(b, back + 5.0, sd * 8.0, 1.9, H * b.ab(0.34, 0.5));
    crag(b, back + 0.2, sd * 6.9, 2.4, H * b.ab(0.7, 0.95));
    if (!snowy && !dry) for (let i = 0; i < 2; i++) pine(b, back + 0.6 + b.ab(-1, 1), sd * (3.6 + b.ab(-0.8, 1.2)), H + 0.6, b.ab(2.2, 3.4));
  }
  const face = back + 3.6, wat = ice ? W_ICE : W_FALL, col = ice ? C_CRYSTAL : C_WATER;
  // The stream above, running to the brink.
  b.b(back + 0.6, 0, 0, 3.1, lip, H, H + 0.12, C_WATER, W_WATER);
  let foot = face + 0.25;
  if (two) {
    const mid = H * b.ab(0.42, 0.58);
    b.b(face, 0, Math.PI / 2, lip, 0.3, mid, H + 0.1, col, wat);
    b.b(face + 0.8, 0, Math.PI / 2, lip + 1.5, 1.1, 0, mid - 0.1, C_ROCK, W_CRAG, FLAT, 0, C_ROCK);
    b.b(face + 0.9, 0, 0, 1.1, lip + 0.2, mid - 0.1, mid + 0.06, C_WATER, W_WATER);
    b.b(face + 2.0, 0, Math.PI / 2, lip + 0.25, 0.3, 0, mid + 0.04, col, wat);
    foot = face + 2.25;
  } else b.b(face + 0.1, 0, Math.PI / 2, lip, 0.35, 0, H + 0.1, col, wat);
  if (ice) for (let i = 0; i < 7; i++) b.c(foot + b.ab(-0.1, 0.7), b.ab(-lip, lip) * 1.3, b.ab(0.25, 0.5), 0, b.ab(1, H * 0.45), C_CRYSTAL, W_ICE, CONE, b.ab(0.8, 1.6));
  // The pool: walked through at its edge; white water where the fall lands.
  const px = foot + 2.4, pr = b.ab(3.0, 3.7), pool = ice ? W_SMOOTH : W_WATER;
  b.open(b.c(px, 0, pr, 0, 0.14, C_WATER, pool));
  b.open(b.c(px - 1.2, 0, pr * 0.8, 0, 0.13, C_WATER, pool));
  if (!ice) for (let i = 0; i < 6; i++) b.open(b.c(foot + b.ab(0.1, 0.7), (i - 2.5) / 2.5 * lip, b.ab(0.4, 0.65), 0, b.ab(0.2, 0.45), C_LIGHT, W_SMOOTH, DOME, 0.3));
  for (let i = 0; i < 9; i++) {
    const a = (i / 8 - 0.5) * 4.6;
    if (Math.abs(a) < 0.4) continue;
    const r = b.ab(0.3, 0.75);
    boulder(b, px + cos(a) * (pr + 0.3), sin(a) * (pr + 0.3), r, 0, snowy);
  }
  // The stream away, thinning out among the stones.
  let x = px + pr - 0.3, y = 0;
  for (let i = 0; i < 6 && hypot(x, y) < REACH - 0.6; i++) {
    b.open(b.c(x, y, 0.95 - i * 0.11, 0, 0.11, C_WATER, pool));
    x += 0.95; y += sin(i * 1.1 + b.s.variant) * 0.5;
  }
}

/** A hollow hill with a passage right through it (local x), lit inside by glowing crystals. */
function cave(b: Sculptor, snowy: boolean, ice: boolean) {
  const half = b.ab(5.2, 6.6), gap = 1.75, z = b.ab(3.3, 3.9), H = b.ab(6, 8.5);
  for (const sd of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const x = -half + (i + 0.5) / 4 * half * 2, k = 1 - Math.abs(i - 1.5) * 0.16, r = b.ab(2.3, 2.9);
      mass(b, x, sd * (gap + r), r, H * k * b.ab(0.85, 1.05), ice);
      mass(b, x + b.ab(-0.6, 0.6), sd * (gap + r * 2 + 0.7), r * 0.72, H * k * b.ab(0.4, 0.6), ice);
    }
    // The dark walls inside.
    b.b(0, sd * (gap + 0.45), 0, half - 0.5, 0.45, 0, z + 0.4, ice ? C_CRYSTAL : C_DOOR, ice ? W_ICE : W_ROCK);
  }
  // The roof, hanging over the passage, highest in the middle.
  for (let i = 0; i < 5; i++) {
    const x = -half + 0.7 + i / 4 * (half * 2 - 1.4), k = 1 - Math.abs(i - 2) * 0.13;
    const lip = i === 0 || i === 4 ? 0.5 : 0;
    if (ice) b.b(x, 0, b.ab(-0.4, 0.4), 1.5, 2.6, z + lip, H * k * 0.8, i & 1 ? C_CRYSTAL : C_SNOW, W_ICE, PYRAMID, 1.3);
    else b.c(x, 0, 2.7, z + lip, H * k * b.ab(0.95, 1.1), C_ROCK, W_CRAG, FLAT, 0, C_MOSS);
  }
  for (const e of [-1, 1]) {
    // Teeth of rock or ice at each mouth, and a few fallen stones beside it.
    for (let i = 0; i < 3; i++) b.c(e * (half - 0.1), (i - 1) * 1.05, 0.2, z - b.ab(0.3, 0.9), z + 0.6, ice ? C_CRYSTAL : C_ROCK, ice ? W_ICE : W_ROCK);
    talus(b, 3, i => [e * (half + b.ab(0.9, 2.4)), (i % 2 ? 1 : -1) * b.ab(2.4, 4.6)]);
  }
  for (let i = 0; i < 6; i++) {
    const x = -half + 1.2 + i / 5 * (half * 2 - 2.4), sd = i & 1 ? 1 : -1;
    for (let j = 0; j < 2; j++) b.open(b.c(x + b.ab(-0.3, 0.3), sd * (gap - 0.12 - j * 0.12), 0.13, 0, b.ab(0.35, 1.0), C_GLOW, W_GLOW, CONE, 0.35));
  }
  if (!snowy && !ice) for (let i = 0; i < 3; i++) pine(b, b.ab(-half, half) * 0.6, (i & 1 ? 1 : -1) * b.ab(3, 5), H * 0.62, b.ab(1.8, 2.8));
}

const BUILD: Record<Formation, (b: Sculptor, snowy: boolean, dry: boolean) => void> = {
  // A field of great rounded boulders, one balanced on another.
  boulders(b, snowy) {
    const n = b.int(6, 9), a0 = b.r() * TAU;
    const R = b.ab(1.9, 2.8);
    boulder(b, 0, 0, R, 0, false);
    boulder(b, b.ab(-0.3, 0.3), b.ab(-0.3, 0.3), R * b.ab(0.8, 1.1), R * 1.4, snowy);   // the balanced one
    for (let i = 0; i < n; i++) {
      const a = a0 + (i + b.ab(-0.25, 0.25)) / n * TAU, r = b.ab(0.8, 2.1), d = b.ab(4.6, 8.6);
      boulder(b, cos(a) * d, sin(a) * d, r, 0, snowy);
      if (b.r() < 0.6) boulder(b, cos(a + 0.24) * (d + r * 0.7), sin(a + 0.24) * (d + r * 0.7), r * 0.5, 0, snowy);
    }
  },
  // A long cliff in steps, sheer on one side and stepping down on the other, stones fallen at its foot.
  crag(b, snowy, dry) {
    const n = 6, H = b.ab(7.5, 12), bend = b.ab(-0.05, 0.05), peak = b.ab(1.2, 3.8);
    for (let i = 0; i < n; i++) {
      const x = (i - (n - 1) / 2) * 3.0, y = bend * x * x, k = 1 - Math.abs(i - peak) * 0.17, r = b.ab(2.0, 2.5);
      const h = H * max(0.25, k) * b.ab(0.9, 1.1);
      crag(b, x, y, r, h);
      if (i > 0 && i < n - 1) {
        crag(b, x + b.ab(-0.7, 0.7), y - 2.5, 1.9, h * b.ab(0.5, 0.68));
        if (b.r() < 0.7) crag(b, x + b.ab(-0.7, 0.7), y - 4.5, 1.5, h * b.ab(0.2, 0.36));
      }
      if (!dry && !snowy && b.r() < 0.75) pine(b, x + b.ab(-0.8, 0.8), y + b.ab(-0.8, 0.6), h, b.ab(2.2, 3.6));
    }
    talus(b, 9, i => [(i - 4) * 1.7 + b.ab(-0.5, 0.5), bend * ((i - 4) * 1.7) ** 2 + b.ab(3.0, 5.4)]);
  },
  waterfall: (b, snowy, dry) => fall(b, snowy, dry, false),
  icefall: (b, _s, dry) => fall(b, true, dry, true),
  cave: (b, snowy) => cave(b, snowy, false),
  icecave: b => cave(b, true, true),
  // A natural arch of rock worn through by the wind, sometimes a second beside it.
  arch(b) {
    const span = b.ab(6.5, 9), H = b.ab(7.5, 10.5), n = 13, half = span / 2;
    for (const sd of [-1, 1]) {
      crag(b, sd * (half + 1.6), 0, 2.0, H * b.ab(0.42, 0.55));
      crag(b, sd * (half + 1.2), b.ab(-0.5, 0.5), 1.5, H * b.ab(0.66, 0.78));
      crag(b, sd * (half + 3.3), b.ab(-0.8, 0.8), 1.5, H * b.ab(0.18, 0.32));
    }
    for (let i = 0; i < n; i++) {
      const u = (i / (n - 1) * 2 - 1), x = u * (half + 0.6), rise = Math.sqrt(max(0, 1 - u * u * 0.9));
      b.c(x, 0.25 * sin(i * 1.7), 1.15 - 0.2 * rise + b.ab(0, 0.12), H * (0.3 + 0.52 * rise), H * (0.62 + 0.4 * rise), C_ROCK, W_CRAG, DOME, 0.35);
    }
    if (b.s.variant & 1) { const y = b.ab(5.5, 7); crag(b, half * 0.6, y, 1.6, H * 0.8); b.c(half * 0.6, y, 2.0, H * 0.8, H * 0.95, C_ROCK, W_CRAG, DOME, 0.6); }   // a hoodoo with its cap
    talus(b, 6, () => { const a = b.r() * TAU, d = b.ab(7.5, 10); return [cos(a) * d, sin(a) * d * 0.6]; });
  },
  // Pressure ridges and spires of blue ice round a frozen pool.
  ice(b) {
    const pr = b.ab(2.8, 3.8), n = b.int(9, 13), a0 = b.r() * TAU;
    b.open(b.c(0, 0, pr, 0, 0.1, C_WATER, W_SMOOTH));
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1), a = a0 + u * 4.4, d = pr + b.ab(1.2, 2.6), h = b.ab(1.6, 3.4) + 5.5 * sin(u * Math.PI) ** 2, r = b.ab(0.7, 1.25);
      shard(b, cos(a) * d, sin(a) * d, r, h * 1.1);
      b.b(cos(a + 0.12) * (d + 1.5), sin(a + 0.12) * (d + 1.5), a + b.ab(0.7, 1.6), b.ab(0.8, 1.5), 0.45, 0, h * b.ab(0.25, 0.5), C_CRYSTAL, W_ICE, PYRAMID, 0.7);
      if (i % 3 === 0) boulder(b, cos(a) * (d + 3), sin(a) * (d + 3), b.ab(0.6, 1.1), 0, true);
    }
  },
  // Basalt columns, packed like organ pipes, glowing in the cracks.
  columns(b) {
    const H = b.ab(6, 10), lean = b.r() * TAU;
    for (let q = -5; q <= 5; q++) for (let w = -5; w <= 5; w++) {
      const x = (q + w / 2) * 1.5, y = w * 1.3, d = hypot(x, y * 1.25);
      if (d > 7 || b.r() < 0.07) continue;
      const k = 0.62 + 0.38 * cos(Math.atan2(y, x) - lean) * d / 7;
      b.c(x, y, 0.82, 0, max(0.5, H * k * (1 - (d / 8.6) ** 2) * b.ab(0.85, 1.12)), C_ROCK, b.r() < 0.35 ? W_BASALT : W_ROCK);
    }
    talus(b, 7, i => [cos(i * 0.9) * b.ab(8.4, 10), sin(i * 0.9) * b.ab(8, 9.6)]);
  },
  // An iceberg: a tall broken peak and a tabular shelf on one footing, blue at the waterline, brash ice round it.
  iceberg(b) {
    const H = b.ab(7, 13), L = b.ab(4.5, 6.5), W = L * b.ab(0.5, 0.7);
    for (let i = 0; i < 9; i++) {
      const a = i / 9 * TAU, x = cos(a) * L * 0.72, y = sin(a) * W * 0.72;
      b.b(x, y, a + b.ab(0, 1), b.ab(1.7, 2.4), 1.5, 0, b.ab(0.5, 1.4), C_CRYSTAL, W_ICE);
      b.b(x * 0.9, y * 0.9, a + b.ab(0, 1), b.ab(1.4, 2.0), 1.3, 0, b.ab(1.6, 3.2), C_SNOW, W_ICE, PYRAMID, 0.7);
    }
    b.b(-L * 0.35, 0, b.ab(-0.2, 0.2), L * 0.5, W * 0.62, 0, H * 0.4, C_SNOW, W_ICE, RUIN);
    for (let i = 0; i < 6; i++) {
      const k = 1 - i * 0.14, x = L * 0.28 + b.ab(-1.2, 1.2) * (i ? 1 : 0), y = b.ab(-1, 1) * (i ? W * 0.35 : 0), h = H * k;
      shard(b, x, y, b.ab(1.5, 2.3), h, i & 1 ? C_CRYSTAL : C_SNOW);
    }
    for (let i = 0, n = b.int(9, 14); i < n; i++) {
      const a = b.r() * TAU, d = L + b.ab(1.6, 4.6), r = b.ab(0.3, 1.0);
      b.c(cos(a) * d, sin(a) * d * 0.85, r, 0, b.ab(0.15, 0.5), i % 3 ? C_SNOW : C_CRYSTAL, i % 3 ? W_SMOOTH : W_ICE, DOME, r * 0.3);
    }
    b.foam(26, L + 1.5, W + 1.7);
  },
};
