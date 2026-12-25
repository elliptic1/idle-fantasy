// Procedural spell VFX generator (docs/jobs-design.md §14). PURE: no DOM, no Math.random. The same
// (spell id, family, level, seed) always gives the same plan; the spell id fixes its identity (which
// shapes, which hue inside the element family, symmetry, motion curve) and the per-cast seed varies
// the details (counts, hue, spread, timing), so a spell is recognizable but never identical.
// Higher levels add scale and layers: secondary shapes, rings, light shafts, scorch decals, a sweep
// across the field and a subtle camera zoom (never a shake).
import type { Element, Spell } from '../../content';
import { isSpell, spellRank, spellTier, type Ability } from '../data';

export type VfxFamily = 'fire' | 'ice' | 'lightning' | 'holy' | 'heal' | 'dark' | 'time' | 'summon' | 'wind' | 'earth' | 'poison' | 'support';
export type Prim = 'flame' | 'column' | 'shard' | 'bolt' | 'ring' | 'spiral' | 'petal' | 'mote' | 'feather' | 'clock' | 'bubble' | 'rock' | 'silhouette' | 'shield' | 'sparkle'
  // set pieces (one big shape a spell is known by): a flying or swelling ball, an explosion, standing crystals / rock spikes, a star of rays, a whirlwind
  | 'orb' | 'blast' | 'crystal' | 'star' | 'twister';
export type Motion = 'rise' | 'fall' | 'burst' | 'implode' | 'orbit' | 'sweep' | 'drift' | 'strike' | 'ground' | 'stay' | 'shot';
export type Origin = 'target' | 'ground' | 'sky' | 'allies';
export type Curve = 'out' | 'inout' | 'back' | 'linear';
export type Scorch = 'burn' | 'frost' | 'crack' | 'stain' | 'glow' | 'none';
export type Creature = 'serpent' | 'bird' | 'fox' | 'bear' | 'stag' | 'giant';

export const VFX_FAMILIES: readonly VfxFamily[] = ['fire', 'ice', 'lightning', 'holy', 'heal', 'dark', 'time', 'summon', 'wind', 'earth', 'poison', 'support'];
export const VFX_LEVEL_MAX = 8;
/** Particle budget per cast (phones); reduced effects use the small one. */
export const VFX_CAP = 220;
export const VFX_CAP_REDUCED = 70;
export const VFX_ZOOM_MAX = 1.06;

export interface Emitter {
  prim: Prim;
  motion: Motion;
  origin: Origin;
  count: number;
  /** Life window inside the effect phase (0..1). */
  t0: number; t1: number;
  /** [light, mid, dark, accent] hex colours, all inside the element's hue family. */
  colors: [string, string, string, string];
  size: number;
  spread: number;
  speed: number;
  sym: number;
  branch: number;
  spin: number;
  curve: Curve;
  form?: Creature;
  seed: number;
}

export interface SpellPlan {
  id: string;
  family: VfxFamily;
  level: number;
  seed: number;
  target: 'foe' | 'ally' | 'party';
  emitters: Emitter[];
  /** Total particles (<= the cap). */
  particles: number;
  rune: { sides: number; rings: number; glyphs: number; spin: number; color: string; accent: string };
  aura: { color: string; radius: number };
  /** Screen dim (0..0.5) and its tint. */
  dim: number; tint: string;
  shafts: number;
  scorch: Scorch;
  zoom: number;
  sweep: boolean;
  /** One soft white flash of the whole screen at the impact (the biggest attack spells; never when reduced). */
  flash: boolean;
  /** 0..1, how much of the screen the effect covers (documentation / gallery). */
  coverage: number;
  reduced: boolean;
}

export interface VfxInput {
  id: string;
  family: VfxFamily;
  level: number;
  seed: number;
  target?: SpellPlan['target'];
  /** Second family layered in (summon element, time-school meteors). */
  sub?: VfxFamily;
  /** Hue override (e.g. haste is gold, protect is blue). */
  hue?: number;
  reduced?: boolean;
}

// ---- deterministic randomness -----------------------------------------------------------------
export function hash32(...n: number[]): number {
  let h = 0x811c9dc5;
  for (const v of n) { h = Math.imul(h ^ (v >>> 0), 0x01000193); h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12; }
  return h >>> 0;
}
export function strHash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return h >>> 0;
}
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** HSL (deg, %, %) to #rrggbb. */
export function hsl(h: number, s: number, l: number): string {
  h = ((h % 360) + 360) % 360; s = clamp(s, 0, 100) / 100; l = clamp(l, 0, 100) / 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))));
  return '#' + [f(0), f(8), f(4)].map(v => v.toString(16).padStart(2, '0')).join('');
}

// ---- family recipes --------------------------------------------------------------------------
interface Tpl {
  prim: Prim | Prim[];
  motion: Motion;
  origin: Origin;
  n: number;
  /** First level that has this layer. */
  min: number;
  t0: number; t1: number;
  spread: number; size: number;
  speed?: number; sym?: [number, number]; branch?: number; spin?: number;
}
interface Recipe {
  /** Hue ranges: the spell id picks one range and a hue inside it (its identity). */
  hues: [number, number][];
  sat: [number, number]; light: [number, number];
  layers: Tpl[];
  scorch: Scorch;
  /** First level with light shafts (99 = never). */
  shafts: number;
  dim: number;
  target: SpellPlan['target'];
}
const T = (prim: Tpl['prim'], motion: Motion, origin: Origin, n: number, min: number, t0: number, t1: number, spread: number, size: number, extra: Partial<Tpl> = {}): Tpl =>
  ({ prim, motion, origin, n, min, t0, t1, spread, size, ...extra });

const RECIPES: Record<VfxFamily, Recipe> = {
  fire: {
    hues: [[4, 22], [18, 38]], sat: [88, 100], light: [52, 60], scorch: 'burn', shafts: 5, dim: 0, target: 'foe',
    layers: [
      T(['flame', 'petal'], 'rise', 'target', 20, 1, 0.45, 0.95, 11, 4),
      T('orb', 'shot', 'target', 1, 1, 0.02, 0.5, 0, 3),
      T('blast', 'stay', 'target', 1, 1, 0.48, 0.9, 13, 1),
      T('mote', 'rise', 'target', 10, 1, 0.1, 1, 14, 1),
      T('ring', 'stay', 'ground', 1, 2, 0.45, 0.8, 16, 1),
      T(['flame', 'column'], 'rise', 'ground', 4, 3, 0.15, 0.9, 16, 4),
      T('petal', 'burst', 'target', 16, 4, 0.45, 1, 26, 2, { sym: [4, 8] }),
      T('column', 'fall', 'sky', 4, 6, 0, 0.6, 30, 4),
      T('orb', 'fall', 'sky', 2, 6, 0.1, 0.58, 22, 3),
      T('ring', 'stay', 'target', 2, 7, 0.5, 0.95, 30, 1),
    ],
  },
  ice: {
    hues: [[182, 198], [196, 212]], sat: [60, 85], light: [72, 84], scorch: 'frost', shafts: 5, dim: 0, target: 'foe',
    layers: [
      T('shard', 'implode', 'target', 12, 1, 0, 0.7, 18, 3),
      T('crystal', 'stay', 'ground', 1, 1, 0.05, 0.98, 0, 4),
      T('sparkle', 'drift', 'target', 8, 1, 0.2, 1, 16, 1),
      T('blast', 'stay', 'target', 1, 3, 0.55, 0.9, 12, 1),
      T('ring', 'stay', 'ground', 1, 2, 0.5, 0.85, 14, 1),
      T('shard', 'fall', 'sky', 6, 3, 0, 0.6, 20, 4),
      T('shard', 'burst', 'target', 18, 4, 0.5, 1, 24, 2, { sym: [6, 8] }),
      T('column', 'stay', 'ground', 3, 6, 0.3, 0.95, 22, 4),
      T('sparkle', 'burst', 'target', 14, 7, 0.55, 1, 34, 1),
    ],
  },
  lightning: {
    hues: [[48, 60], [200, 222]], sat: [88, 100], light: [68, 80], scorch: 'crack', shafts: 99, dim: 0.05, target: 'foe',
    layers: [
      T('bolt', 'strike', 'sky', 2, 1, 0.2, 0.75, 6, 1, { branch: 1 }),
      T('blast', 'stay', 'target', 1, 1, 0.45, 0.8, 9, 1),
      T('mote', 'burst', 'target', 10, 1, 0.45, 1, 18, 1),
      T('ring', 'stay', 'target', 1, 3, 0.5, 0.8, 18, 1),
      T('bolt', 'strike', 'sky', 2, 4, 0.3, 0.85, 22, 1, { branch: 2 }),
      T('bolt', 'sweep', 'sky', 3, 5, 0.25, 0.9, 40, 1, { branch: 2 }),
      T('sparkle', 'burst', 'target', 12, 6, 0.5, 1, 30, 1),
    ],
  },
  holy: {
    hues: [[40, 52], [50, 60]], sat: [80, 100], light: [76, 88], scorch: 'glow', shafts: 2, dim: 0.03, target: 'foe',
    layers: [
      T('column', 'stay', 'sky', 1, 1, 0.05, 0.8, 2, 5),
      T('star', 'stay', 'target', 1, 1, 0.45, 0.95, 14, 2, { sym: [8, 8] }),
      T('blast', 'stay', 'target', 1, 4, 0.5, 0.9, 13, 1),
      T('sparkle', 'drift', 'target', 10, 1, 0.1, 1, 16, 1),
      T('feather', 'fall', 'sky', 6, 2, 0.1, 1, 22, 2),
      T('ring', 'stay', 'ground', 1, 3, 0.4, 0.85, 16, 1),
      T('column', 'stay', 'sky', 3, 5, 0.2, 0.9, 26, 4),
      T('petal', 'burst', 'target', 16, 6, 0.5, 1, 28, 2, { sym: [6, 8] }),
    ],
  },
  heal: {
    hues: [[96, 128], [128, 152], [44, 54]], sat: [55, 85], light: [62, 76], scorch: 'none', shafts: 4, dim: -0.04, target: 'ally',
    layers: [
      T('mote', 'rise', 'allies', 10, 1, 0, 0.9, 7, 1),
      T('star', 'stay', 'allies', 4, 1, 0.3, 0.9, 9, 1, { sym: [4, 4] }),
      T('sparkle', 'drift', 'allies', 6, 1, 0.2, 1, 9, 1),
      T('ring', 'stay', 'allies', 4, 2, 0.1, 0.7, 8, 1),
      T('feather', 'fall', 'allies', 6, 3, 0.1, 1, 10, 2),
      T('column', 'stay', 'allies', 4, 4, 0.05, 0.8, 2, 3),
      T('petal', 'rise', 'allies', 10, 6, 0.3, 1, 10, 2),
    ],
  },
  dark: {
    hues: [[262, 282], [282, 302]], sat: [40, 70], light: [32, 44], scorch: 'stain', shafts: 99, dim: 0.1, target: 'foe',
    layers: [
      T('spiral', 'implode', 'target', 14, 1, 0, 0.8, 22, 1, { spin: 1.4 }),
      T('orb', 'stay', 'target', 1, 1, 0.05, 0.6, 0, 7),
      T('blast', 'stay', 'target', 1, 2, 0.55, 0.95, 16, 1),
      T('mote', 'implode', 'target', 10, 1, 0.1, 0.9, 26, 1),
      T('ring', 'stay', 'target', 1, 2, 0.5, 0.9, 20, 1),
      T('spiral', 'orbit', 'target', 12, 4, 0.2, 1, 16, 2, { spin: 2 }),
      T('petal', 'burst', 'target', 14, 5, 0.55, 1, 26, 2, { sym: [3, 6] }),
      T('column', 'stay', 'ground', 3, 6, 0.3, 0.95, 24, 3),
    ],
  },
  time: {
    hues: [[192, 214], [214, 240], [40, 50]], sat: [45, 80], light: [66, 80], scorch: 'none', shafts: 6, dim: 0.06, target: 'foe',
    layers: [
      T('clock', 'stay', 'target', 1, 1, 0, 0.85, 0, 10),
      T('ring', 'stay', 'target', 2, 1, 0.2, 0.9, 24, 1),
      T('mote', 'orbit', 'target', 10, 2, 0.1, 1, 16, 1, { spin: 1 }),
      T('ring', 'stay', 'ground', 1, 3, 0.4, 0.85, 18, 1),
      T('clock', 'stay', 'target', 2, 5, 0.15, 0.9, 22, 7),
      T('shard', 'implode', 'target', 12, 6, 0.4, 0.9, 30, 2),
    ],
  },
  summon: {
    hues: [[30, 50]], sat: [40, 70], light: [55, 70], scorch: 'none', shafts: 1, dim: 0.14, target: 'foe',
    layers: [
      T('silhouette', 'stay', 'target', 1, 1, 0, 0.75, 0, 1),
      T('sparkle', 'drift', 'target', 8, 1, 0, 0.6, 30, 1),
      T('ring', 'stay', 'ground', 1, 2, 0.05, 0.5, 30, 1),
    ],
  },
  wind: {
    hues: [[84, 120], [120, 160]], sat: [30, 55], light: [72, 84], scorch: 'none', shafts: 99, dim: 0, target: 'foe',
    layers: [
      T('spiral', 'orbit', 'target', 12, 1, 0, 0.85, 14, 1, { spin: 2.4 }),
      T('twister', 'stay', 'ground', 1, 1, 0.05, 0.95, 0, 4),
      T('petal', 'sweep', 'target', 10, 1, 0.05, 0.95, 18, 2),
      T('ring', 'stay', 'target', 1, 3, 0.4, 0.8, 20, 1),
      T('spiral', 'sweep', 'target', 14, 5, 0.1, 0.95, 30, 1, { spin: 3 }),
      T('petal', 'burst', 'target', 12, 6, 0.5, 1, 28, 2, { sym: [5, 7] }),
    ],
  },
  earth: {
    hues: [[20, 32], [30, 42]], sat: [35, 55], light: [38, 50], scorch: 'crack', shafts: 99, dim: 0.04, target: 'foe',
    layers: [
      T('rock', 'ground', 'ground', 10, 1, 0, 0.9, 12, 2),
      T('crystal', 'stay', 'ground', 1, 1, 0.05, 0.98, 0, 4),
      T('blast', 'stay', 'ground', 1, 4, 0.5, 0.85, 14, 1),
      T('mote', 'rise', 'ground', 8, 1, 0.1, 1, 16, 1),
      T('shard', 'ground', 'ground', 5, 2, 0.05, 0.8, 14, 3),
      T('ring', 'stay', 'ground', 1, 3, 0.3, 0.7, 22, 1),
      T('rock', 'fall', 'sky', 6, 5, 0, 0.6, 26, 3),
      T('column', 'stay', 'ground', 3, 6, 0.2, 0.9, 24, 4),
    ],
  },
  poison: {
    hues: [[86, 116], [276, 300]], sat: [55, 80], light: [46, 60], scorch: 'stain', shafts: 99, dim: 0.06, target: 'foe',
    layers: [
      T('bubble', 'rise', 'target', 10, 1, 0.4, 0.95, 12, 2),
      T('orb', 'shot', 'target', 1, 1, 0.02, 0.45, 0, 3),
      T('blast', 'stay', 'target', 1, 1, 0.45, 0.9, 11, 1),
      T('mote', 'drift', 'target', 10, 1, 0.1, 1, 16, 1),
      T('ring', 'stay', 'ground', 1, 3, 0.3, 0.8, 16, 1),
      T('bubble', 'burst', 'target', 12, 4, 0.4, 1, 22, 2),
      T('spiral', 'orbit', 'target', 8, 6, 0.2, 1, 18, 1, { spin: 1.2 }),
    ],
  },
  support: {
    hues: [[200, 226]], sat: [60, 85], light: [66, 80], scorch: 'none', shafts: 6, dim: -0.04, target: 'party',
    layers: [
      T('shield', 'stay', 'allies', 4, 1, 0.05, 0.95, 0, 9),
      T('sparkle', 'drift', 'allies', 6, 1, 0.1, 1, 10, 1),
      T('ring', 'stay', 'allies', 4, 2, 0.1, 0.7, 8, 1),
      T('mote', 'orbit', 'allies', 8, 4, 0.1, 1, 10, 1, { spin: 1.5 }),
      T('column', 'stay', 'allies', 4, 6, 0.1, 0.8, 2, 3),
    ],
  },
};

const CREATURES: [RegExp, Creature][] = [[/wyrm|drake|dragon/, 'serpent'], [/roc|bird|hawk/, 'bird'], [/fox|wolf/, 'fox'], [/bear/, 'bear'], [/stag|deer/, 'stag'], [/father|giant|titan/, 'giant']];
export function creatureOf(id: string, seed = 0): Creature {
  for (const [re, c] of CREATURES) if (re.test(id)) return c;
  return (['serpent', 'bird', 'fox', 'bear', 'stag', 'giant'] as Creature[])[strHash(id + seed) % 6];
}

/** Display suffix for a level (Fire, Fire II, …). */
export const tierName = (level: number) => ['', '', ' II', ' III', ' IV', ' V', ' VI', ' VII', ' VIII'][clamp(level, 1, VFX_LEVEL_MAX)];

/** Shapes that grow by the full level scale (the rest by its square root, so particles stay small). */
const BIG: ReadonlySet<Prim> = new Set<Prim>(['clock', 'shield', 'orb', 'crystal', 'twister']);

// ---- the generator ---------------------------------------------------------------------------
export function vfxPlan(inp: VfxInput): SpellPlan {
  const level = clamp(Math.round(inp.level), 1, VFX_LEVEL_MAX);
  const reduced = !!inp.reduced;
  const R = RECIPES[inp.family];
  const idSeed = hash32(strHash(inp.id), strHash(inp.family));
  const idr = rng(idSeed);                                      // identity: same for every cast
  const cr = rng(hash32(idSeed, inp.seed >>> 0, level));        // this cast
  const hr = R.hues[Math.floor(idr() * R.hues.length) % R.hues.length];
  const baseHue = inp.hue ?? lerp(hr[0], hr[1], idr());
  const sat = lerp(R.sat[0], R.sat[1], idr());
  const light = lerp(R.light[0], R.light[1], idr());
  const curve = (['out', 'inout', 'back', 'linear'] as Curve[])[Math.floor(idr() * 4)];
  const spinSign = idr() < 0.5 ? -1 : 1;
  const scale = 1 + 0.17 * (level - 1);
  const emitters: Emitter[] = [];

  const add = (tpl: Tpl, hueBase: number, s: number, l: number, tShift = 0) => {
    const prim = Array.isArray(tpl.prim) ? tpl.prim[Math.floor(idr() * tpl.prim.length) % tpl.prim.length] : tpl.prim;
    const symR = tpl.sym ? Math.round(lerp(tpl.sym[0], tpl.sym[1], idr())) : 1;
    const h = hueBase + (cr() - 0.5) * 12;
    const lv = level - tpl.min;
    let count = Math.max(1, Math.round(tpl.n * (1 + 0.5 * lv) * lerp(0.85, 1.15, cr())));
    if (prim === 'bolt') count = Math.min(count, 1 + Math.floor(level / 4));
    if (prim === 'clock' || prim === 'silhouette' || prim === 'column') count = Math.min(count, prim === 'column' ? 2 + level : prim === 'clock' ? 3 : 1);
    if (prim === 'shield' || (tpl.origin === 'allies' && (prim === 'ring' || prim === 'column' || prim === 'star'))) count = 4;
    else if (prim === 'blast' || prim === 'star' || prim === 'twister' || (prim === 'orb' && tpl.motion !== 'fall')) count = 1;
    else if (prim === 'orb') count = Math.min(count, 1 + Math.floor(level / 3));
    else if (prim === 'crystal') count = Math.min(5, 2 + Math.floor(level / 2));
    const t0 = clamp(tShift + tpl.t0 * (1 - tShift) + (cr() - 0.5) * 0.06, 0, 0.9);
    const t1 = clamp(tShift + tpl.t1 * (1 - tShift) + (cr() - 0.5) * 0.04, t0 + 0.1, 1);
    emitters.push({
      prim, motion: tpl.motion, origin: tpl.origin, count, t0, t1,
      colors: [hsl(h, s - 10, l + 16), hsl(h, s, l), hsl(h + 6, s, l - 22), hsl(h + 28 * spinSign, s, Math.min(95, l + 10))],
      size: Math.max(1, Math.round(tpl.size * (BIG.has(prim) ? scale : Math.sqrt(scale)) * lerp(0.9, 1.1, cr()))),
      spread: Math.round(tpl.spread * scale * lerp(0.9, 1.1, cr())),
      speed: (tpl.speed ?? 1) * lerp(0.9, 1.15, cr()),
      sym: symR,
      branch: tpl.branch ? tpl.branch + Math.floor((level - 1) / 2) : 0,
      spin: (tpl.spin ?? 0) * spinSign,
      curve,
      form: prim === 'silhouette' ? creatureOf(inp.id) : undefined,
      seed: hash32(idSeed, inp.seed >>> 0, emitters.length, level),
    });
  };
  for (const tpl of R.layers) if (tpl.min <= level) add(tpl, baseHue, sat, light);
  if (inp.sub && inp.sub !== inp.family && inp.sub !== 'summon') {
    // second family (summon element, meteors for time magic) strikes after the main effect starts
    const S = RECIPES[inp.sub];
    const sh = inp.family === 'summon' ? lerp(S.hues[0][0], S.hues[0][1], idr()) : baseHue;
    for (const tpl of S.layers) if (tpl.min <= Math.max(1, level - 1) && tpl.origin !== 'allies') add(tpl, sh, lerp(S.sat[0], S.sat[1], 0.5), lerp(S.light[0], S.light[1], 0.5), 0.35);
  }

  // particle budget
  const cap = reduced ? VFX_CAP_REDUCED : VFX_CAP;
  if (reduced) emitters.splice(Math.max(3, Math.ceil(emitters.length / 2)));
  let total = emitters.reduce((t, e) => t + e.count, 0);
  if (total > cap) {
    const k = cap / total;
    for (const e of emitters) e.count = Math.max(1, Math.floor(e.count * k));
    total = emitters.reduce((t, e) => t + e.count, 0);
    for (let i = emitters.length - 1; total > cap && i >= 0; i--) if (emitters[i].count > 1) { const cut = Math.min(emitters[i].count - 1, total - cap); emitters[i].count -= cut; total -= cut; }
  }

  const shafts = level >= R.shafts ? Math.min(5, 1 + Math.floor((level - R.shafts) / 2) + (cr() < 0.5 ? 1 : 0)) : 0;
  const zoom = reduced || level < 4 ? 1 : Math.min(VFX_ZOOM_MAX, 1 + 0.012 * (level - 3));
  const dim = clamp((R.dim + 0.12 + 0.045 * level) * (reduced ? 0.5 : 1), 0, 0.5);
  return {
    id: inp.id, family: inp.family, level, seed: inp.seed >>> 0, target: inp.target ?? R.target,
    emitters, particles: total,
    rune: {
      sides: 5 + Math.floor(idr() * 4), rings: reduced ? 1 : 1 + (level >= 3 ? 1 : 0) + (level >= 6 ? 1 : 0), glyphs: reduced ? 6 : 6 + level * 2,
      spin: spinSign * (0.6 + idr() * 0.8), color: hsl(baseHue, sat, Math.min(92, light + 18)), accent: hsl(baseHue + 30 * spinSign, sat, Math.min(95, light + 24)),
    },
    aura: { color: hsl(baseHue, sat, Math.min(90, light + 12)), radius: Math.round(9 + level * 1.2) },
    dim, tint: hsl(baseHue, 45, 7),
    shafts: reduced ? Math.min(1, shafts) : shafts,
    scorch: level >= 3 ? R.scorch : 'none',
    zoom,
    sweep: level >= 5 && !reduced && (inp.target ?? R.target) === 'foe',
    flash: level >= 6 && !reduced && (inp.target ?? R.target) === 'foe',
    coverage: clamp(0.15 + 0.1 * level + (shafts ? 0.1 : 0), 0, 1),
    reduced,
  };
}

// ---- abilities -> plans ----------------------------------------------------------------------
const ELEMENT_FAMILY: Record<Element, VfxFamily> = { fire: 'fire', ice: 'ice', storm: 'lightning', holy: 'holy', shadow: 'dark', earth: 'earth', slash: 'wind' };
/** Explicit families for spells whose look is not their damage element. */
const SPELL_FAMILY: Record<string, VfxFamily> = { tempest: 'wind', learned_lore: 'poison', mimic_roar: 'wind', void_tide: 'dark', miasma: 'poison' };

export function familyOf(ab: Ability, element?: Element | null): { family: VfxFamily; sub?: VfxFamily; hue?: number } {
  if (SPELL_FAMILY[ab.id]) return { family: SPELL_FAMILY[ab.id] };
  switch (ab.kind) {
    case 'heal': case 'healAll': case 'raise': return { family: 'heal' };
    case 'protect': return { family: 'support' };
    case 'haste': return { family: 'support', hue: 48 };
    case 'slow': return { family: 'time' };
    case 'summon': return { family: 'summon', sub: ELEMENT_FAMILY[ab.element ?? 'holy'] };
  }
  const el = element ?? ab.element;
  if (ab.school === 'time') return { family: 'time', sub: el && el !== 'earth' ? ELEMENT_FAMILY[el] : undefined };
  return { family: el ? ELEMENT_FAMILY[el] : ab.school === 'white' ? 'holy' : 'dark' };
}

/**
 * Visual level 1-8 for a spell: its tier (a Fire-, Fira- or Firaga-class spell starts at 1, 3 or 5), its own
 * rank (II and III are each two levels bigger: data.ts spellRank) and the class change.
 */
export function abilityLevel(ab: Ability, promoted: boolean, heroLevel = ab.lv): number {
  const t = Math.max(1, spellTier(ab)), r = Math.max(1, spellRank(ab, heroLevel));
  return clamp(t * 2 - 1 + (r - 1) * 2 + (promoted ? 1 : 0), 1, VFX_LEVEL_MAX);
}

export interface CastCtx { /** Job mastery rank 1-8 (state.jobRank). */ rank: number; /** Caster's hero level: the spell's own rank (I-III). */ heroLevel?: number; promoted: boolean; seed: number; element?: Element | null; reduced?: boolean }

/** Plan for a job ability, or null when it is not a spell (weapon skills never get a cast). */
export function vfxForAbility(ab: Ability, c: CastCtx): SpellPlan | null {
  if (!isSpell(ab)) return null;
  const f = familyOf(ab, c.element);
  const target = ab.kind === 'heal' || ab.kind === 'raise' ? 'ally' : ab.kind === 'healAll' || ab.kind === 'protect' || ab.kind === 'haste' ? 'party' : 'foe';
  return vfxPlan({ id: ab.id, family: f.family, sub: f.sub, hue: f.hue, level: abilityLevel(ab, c.promoted, c.heroLevel), seed: c.seed, target, reduced: c.reduced });
}

/** Plan for a mage's hero-level skill (the 1.0 spell list, index 0-4). */
export function vfxForSkill(s: Spell, index: number, c: CastCtx): SpellPlan {
  const id = s.name.toLowerCase().replace(/[^a-z]+/g, '_');
  return vfxPlan({ id, family: SPELL_FAMILY[id] ?? ELEMENT_FAMILY[s.element], level: clamp(index + 1 + (c.promoted ? 1 : 0), 1, VFX_LEVEL_MAX), seed: c.seed, target: 'foe', reduced: c.reduced });
}
