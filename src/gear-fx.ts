// How gear BEHAVES in battle, derived from the sprite forge so it is as procedural as the looks.
//
// Every item's material (wood, flint, bronze/copper/brass, iron, steel/silver, gold, mithril,
// obsidian/crimson, crystal, or a generated alloy), its element (fire, ice, storm, shadow,
// holy, venom; from level 50) and its type decide:
// - swing: wind-up and strike timing, arc size (heavy wood/axes wind up long, mithril snaps);
// - trail: none (wood, flint), a thin glint (soft metals, iron), a metal arc (steel and up),
//   or an element trail that sheds particles (embers, frost, sparks, wisps, motes, drips);
// - impact: thunk + splinters, dust, sparks, ringing sparks, shards, ember burst with
//   lingering embers, frost shards, crackle, wisps, rays, venom drips;
// - hit-stop (a tiny freeze of the turn at contact, 25-95 ms), damage-number colours, sound.
// Counts, colours and lengths are jittered per level from a seeded hash, and grow with level,
// so no two levels feel exactly alike. Pure functions (no DOM): tests import this file.
import { generate, type GearType } from './sprite-forge.js';

export type MatClass = 'wood' | 'stone' | 'soft' | 'iron' | 'steel' | 'precious' | 'mithril' | 'dark' | 'crystal' | 'alloy';
export type GearEl = 'fire' | 'ice' | 'storm' | 'shadow' | 'holy' | 'venom';
export type Impact = 'thunk' | 'dust' | 'spark' | 'ring' | 'shard' | 'arcane' | GearEl;
export type FeelSfx = 'thunk' | 'hit' | 'clang' | 'chime' | 'sizzle' | 'frost' | 'zap' | 'spell';

export interface Feel {
  type: GearType;
  level: number;
  mat: MatClass;
  el: GearEl | null;
  /** Fractions of the attack animation: wind-up end, strike length. */
  windup: number;
  snap: number;
  /** Multiplier on the swing arc. */
  arc: number;
  /** 0 none, 1 glint, 2 metal arc, 3 element trail. */
  trail: 0 | 1 | 2 | 3;
  trailLen: number;
  trailColor: string;
  trailCore: string;
  impact: Impact;
  sparkColor: string;
  sparkColor2: string;
  sparks: number;
  /** Lingering particles after the burst (embers, frost motes, wisps). */
  linger: number;
  hitStop: number;
  numFill: string;
  numStroke: string;
  sfx: FeelSfx;
  /** Per-level seed for any further procedural choice (rune counts, rotation...). */
  seed: number;
  /** The forge palette (4-shade hex ramps). */
  metal: string[];
  gem: string[];
  cloth: string[];
  /** The forge's silhouette parts (armor style, cloak style...). */
  parts: Record<string, unknown> | undefined;
}

export function hash32(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 13;
  return h >>> 0;
}
const unit = (h: number, k: number) => (hash32(`${h}:${k}`) % 10007) / 10007;

/** Material class of a forge material key (dyed `v_x_n` and generated `p_kind_h_s_l` keys too). */
export function matClass(key: string): MatClass {
  if (key.startsWith('v_')) key = key.slice(2, key.lastIndexOf('_'));
  if (key.startsWith('p_')) return 'alloy';
  switch (key) {
    case 'wood': case 'leather': return 'wood';
    case 'flint': return 'stone';
    case 'bronze': case 'copper': case 'brass': return 'soft';
    case 'iron': case 'darkiron': return 'iron';
    case 'steel': case 'silver': return 'steel';
    case 'gold': case 'rosegold': return 'precious';
    case 'mithril': case 'azure': return 'mithril';
    case 'obsidian': case 'crimson': return 'dark';
    case 'crystal': case 'diamond': return 'crystal';
    default: return 'iron';
  }
}

// Per-material base behaviour: [windup, snap, arc, trail, impact, sparks, hitStop, sfx]
const MAT: Record<MatClass, [number, number, number, 0 | 1 | 2, Impact, number, number, FeelSfx]> = {
  wood:     [0.30, 0.24, 0.85, 0, 'thunk', 4, 0.055, 'thunk'],
  stone:    [0.31, 0.23, 0.85, 0, 'dust', 5, 0.06, 'thunk'],
  soft:     [0.27, 0.21, 0.95, 1, 'spark', 3, 0.04, 'hit'],
  iron:     [0.26, 0.20, 1.0, 1, 'spark', 5, 0.045, 'clang'],
  steel:    [0.24, 0.18, 1.05, 2, 'spark', 7, 0.04, 'clang'],
  precious: [0.25, 0.19, 1.05, 2, 'ring', 6, 0.04, 'chime'],
  mithril:  [0.21, 0.15, 1.15, 2, 'ring', 8, 0.035, 'chime'],
  dark:     [0.29, 0.19, 1.1, 2, 'spark', 7, 0.065, 'clang'],
  crystal:  [0.23, 0.16, 1.1, 2, 'shard', 8, 0.05, 'chime'],
  alloy:    [0.25, 0.18, 1.05, 2, 'ring', 6, 0.045, 'clang'],
};
// Element colours: [trail, core, spark, spark2, numFill, numStroke, sfx]
const EL: Record<GearEl, [string, string, string, string, string, string, FeelSfx]> = {
  fire:   ['#ff7a2a', '#ffe08a', '#ffb347', '#ff5a1a', '#ffc070', '#5a1400', 'sizzle'],
  ice:    ['#7fe4ff', '#e8fbff', '#bff2ff', '#5ab8ff', '#bff2ff', '#0c2c5a', 'frost'],
  storm:  ['#fff35a', '#ffffff', '#fff7a0', '#a8e8ff', '#fff59a', '#3a3000', 'zap'],
  shadow: ['#9a5aff', '#e0c4ff', '#a070ff', '#5a2aa8', '#d8b4ff', '#1c0c34', 'spell'],
  holy:   ['#fff2a8', '#ffffff', '#fff6c8', '#ffd860', '#fff6c8', '#4a3a00', 'chime'],
  venom:  ['#9dff3a', '#e8ffb0', '#b8ff5a', '#4ac81a', '#c8ff7a', '#143a00', 'sizzle'],
};
const TYPE_FEEL: Partial<Record<GearType, [number, number, number]>> = {
  // [windup x, snap x, arc x]
  axe: [1.15, 1.1, 1.12], dagger: [0.75, 0.8, 0.8], spear: [1.0, 0.85, 1], sword: [1, 1, 1], staff: [1.05, 1.1, 0.9],
};
const HEAVY: Partial<Record<GearType, number>> = { axe: 0.02, spear: 0.005, dagger: -0.01 };

const memo = new Map<string, Feel>();
function remember(key: string, make: () => Feel) {
  const hit = memo.get(key);
  if (hit) return hit;
  const v = make();
  if (memo.size > 96) memo.delete(memo.keys().next().value!);
  memo.set(key, v);
  return v;
}

/** Battle behaviour of one item at one level (any slot: weapons swing, guards react, trinkets glow). */
export function gearFeel(seed: string, slot: number, type: GearType, level: number, tier: number): Feel {
  level = Math.max(1, Math.floor(level) || 1);
  return remember(`${seed}|${slot}|${type}|${level}|${tier}`, () => {
    const it = generate(`${seed}:${slot}`, type, level, tier);
    const h = hash32(`${seed}|${slot}|${type}|${level}|feel`);
    let mat = matClass(it.material);
    if (type === 'staff') mat = it.tier >= 5 ? matClass(it.material) : 'wood';
    if (type === 'axe' && it.tier === 0) mat = 'stone';
    const el = (it.element as GearEl | null) ?? null;
    const [w0, s0, a0, tr0, imp0, sp0, hs0, sfx0] = MAT[mat];
    const tf = TYPE_FEEL[type] ?? [1, 1, 1];
    const j = (k: number, amt: number) => 1 + (unit(h, k) - 0.5) * 2 * amt;   // ±amt jitter, per level
    const grow = Math.log10(level + 9);                                       // 1 at level 1, 3 near 1000
    const metal = it.palette.metal, gem = it.palette.gem;
    const f: Feel = {
      type, level, mat, el,
      windup: Math.min(0.36, w0 * tf[0] * j(1, 0.08)),
      snap: Math.min(0.26, Math.max(0.1, s0 * tf[1] * j(2, 0.1))),
      arc: a0 * tf[2] * j(3, 0.08),
      trail: el ? 3 : tr0,
      trailLen: Math.min(9, Math.round((tr0 ? 3 : 0) + grow * 1.5 + unit(h, 4) * 2)),
      trailColor: metal[2], trailCore: metal[3],
      impact: el ?? (type === 'staff' ? 'arcane' : imp0),
      sparkColor: mat === 'wood' ? metal[2] : mat === 'stone' ? '#c8c0b0' : mat === 'soft' ? '#ffc070' : mat === 'iron' || mat === 'steel' || mat === 'dark' ? '#ffe9a0' : metal[3],
      sparkColor2: mat === 'wood' ? metal[1] : mat === 'stone' ? '#8e8c98' : mat === 'dark' ? metal[2] : '#ffffff',
      sparks: Math.min(16, Math.round(sp0 * j(5, 0.25) + grow * 1.5)),
      linger: el === 'fire' || el === 'shadow' || el === 'holy' || el === 'ice' ? Math.min(10, 3 + Math.round(grow * 2 * j(6, 0.3))) : 0,
      hitStop: Math.min(0.095, (hs0 + (HEAVY[type] ?? 0) + (el ? 0.015 : 0)) * j(7, 0.15) + 0.004 * grow),
      numFill: mat === 'wood' || mat === 'stone' ? '#f0dcb4' : mat === 'soft' ? '#ffe2b8' : mat === 'precious' ? '#ffeaa0' : mat === 'crystal' ? '#e4f6ff' : '#fff6e0',
      numStroke: mat === 'wood' ? '#3a2414' : mat === 'dark' ? '#2a0c14' : '#1c1830',
      sfx: sfx0, seed: h, metal, gem, cloth: it.palette.cloth, parts: it.parts,
    };
    f.snap = Math.min(f.snap, 0.58 - f.windup);   // the blow always lands inside the attack window
    if (type === 'staff') {
      f.trailColor = gem[2]; f.trailCore = gem[3]; f.sparkColor = gem[2]; f.sparkColor2 = gem[3];
      f.numFill = '#e6d2ff'; f.sfx = 'spell'; f.trail = el ? 3 : 1;
    }
    if (el) {
      const e = EL[el];
      [f.trailColor, f.trailCore, f.sparkColor, f.sparkColor2, f.numFill, f.numStroke, f.sfx] = e;
    }
    return f;
  });
}

/** How a struck hero's guard reacts: 'shield', 'plate', 'chain', 'helm' (metal sparks + glint) or 'cloth' (a puff). */
export interface Guard { kind: 'shield' | 'plate' | 'chain' | 'helm' | 'cloth'; shine: string; spark: string; sparks: number; level: number }
export function guardOf(f: Feel): Guard {
  const style = (f.parts?.style as string | undefined) ?? '';
  const metalish = f.mat !== 'wood' && f.mat !== 'stone';
  const kind: Guard['kind'] = f.type === 'shield' ? 'shield' : f.type === 'helmet' ? (metalish ? 'helm' : 'cloth')
    : style === 'plate' || style === 'scale' ? 'plate' : style === 'chain' ? 'chain' : 'cloth';
  return {
    kind, level: f.level,
    shine: f.el ? f.trailCore : f.metal[3],
    spark: f.el ? f.sparkColor : kind === 'cloth' ? f.cloth[2] : f.mat === 'soft' ? '#ffc070' : '#ffe9a0',
    sparks: kind === 'cloth' ? 3 : Math.min(9, 2 + Math.round(Math.log10(f.level + 9) * 2) + (kind === 'plate' || kind === 'shield' ? 1 : 0)),
  };
}
