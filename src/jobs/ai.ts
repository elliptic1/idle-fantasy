// Idle auto-battle AI per job (docs/jobs-design.md §5): utility scoring. Every turn each
// available action (plain attack, each ready ability of a kind the job uses) gets a score in
// "plain attacks" (1 = one ordinary hit), the best wins, with a small jitter so turns don't
// look robotic. Pure: a snapshot in, a choice out. Used by every live fight (field, dungeon,
// boss, guardian) through jobs/battle.ts act(); the offline sim has no turns (pool rates).
//
//   heal      missing HP actually restored (overheal is wasted), weighted x3.5 under 50% HP and
//             x6 under 30%, x1.5 when the boss is winding up a big blow; primary healers
//             (White Mage, Sage) at full weight, hybrids (Red Mage, Paladin, ...) only when an
//             ally is under 35% and no primary healer can still act this round, and at x0.6.
//             A target someone already healed this round counts a quarter (intent reservation).
//   buffs     Protect / Haste / Song / Slow: high at the fight's start and against bosses,
//             fading as the foe weakens, 0 while already active (never recast).
//   attack    damage in plain hits (power x hits x magic x weakness), +1.5 for a finishing blow.
import type { Element } from '../content';
import type { Ability, AiRule, Job } from './data';
import { STEAL_SKIP_HP } from './steal';

export interface AllyView { hp: number; down: boolean; airborne: boolean }
export interface BattleSnapshot {
  self: number;
  allies: AllyView[];
  /** Abilities this hero has learned (job milestones reached). */
  learned: Ability[];
  /** Turns left on each ability id (missing = ready). */
  cooldowns: Record<string, number>;
  foe: { hpFrac: number; boss: boolean; weak: Element[]; own: Element; terrain: Element };
  status: { protect: boolean; haste: boolean; slow: boolean; song: boolean; cover: boolean; stolen: boolean };
  /** Expected HP fraction a foe hit takes from an average hero. */
  threat: number;
  /** The boss is winding up a telegraphed big blow (it lands on its next turn). */
  telegraph?: boolean;
  /** Allies someone already healed this round (per-round intent reservation). */
  reserved?: number[];
  /** A primary healer (White Mage / Sage) with a heal ready can still act this round. */
  healerReady?: boolean;
  /** This hero's magic multiplier (job.mag) for heal amounts. */
  mag?: number;
  /** One plain hit as a fraction of the target foe's remaining HP (finishing blows); 0 = unknown. */
  hitFrac?: number;
  /** Jitter seed; absent = no jitter (tests). */
  seed?: number;
}
export interface Choice { rule: AiRule | 'attack'; ability?: Ability; target?: number; element?: Element; score?: number }

export const DEFAULT_HEAL_AT = 0.5;
const THREATENING = 0.08;
/** Jobs whose main role is healing; everybody else with a heal is a hybrid. */
export const PRIMARY_HEALERS: readonly string[] = ['whitemage', 'sage'];
/** Hybrids heal only when an ally is under this HP (and no primary healer can act first). */
export const HYBRID_NEED = 0.35;
const HYBRID_BIAS = 0.6;
const FINISH_BONUS = 1.5;
const JITTER = 0.1;

/** Element an ability would hit with in this fight. */
export function abilityElement(ab: Ability, s: BattleSnapshot): Element | undefined {
  if (ab.kind === 'lore') return s.foe.own;
  if (ab.kind === 'terrain') return s.foe.terrain;
  return ab.element;
}

const MAGIC_KINDS = new Set(['magic', 'summon', 'lore', 'terrain']);
/** Damage of an ability in plain hits. */
function hits(ab: Ability, s: BattleSnapshot) {
  const el = abilityElement(ab, s);
  return ab.power * (ab.hits ?? 1) * (MAGIC_KINDS.has(ab.kind) ? s.mag ?? 1 : 1) * (el && s.foe.weak.includes(el) ? 1.5 : 1);
}

/** Urgency weight of restoring HP to an ally at `hp`. */
export function urgency(hp: number, telegraph = false) {
  const w = hp < 0.3 ? 6 : hp < 0.5 ? 3.5 : 0.6;
  return telegraph ? w * 1.5 : w;
}

/** Score of healing `amount` (fraction of max HP) onto ally t: restored HP only, by urgency. */
function healValue(s: BattleSnapshot, t: number, amount: number) {
  const a = s.allies[t];
  if (!a || a.down || a.airborne) return 0;
  const restored = Math.min(amount, 1 - a.hp);
  const v = restored / 0.3 * urgency(a.hp, s.telegraph);
  return s.reserved?.includes(t) ? v * 0.25 : v;
}

const jitter = (seed: number | undefined, k: number) => {
  if (seed === undefined) return 1;
  let h = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(k + 0x632be5ab, 0xc2b2ae35);
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12;
  return 1 - JITTER + 2 * JITTER * ((h >>> 0) % 1000) / 999;
};

/** All scored options for this turn (exported for tests and the debug overlay). */
export function scoreActions(job: Job, s: BattleSnapshot): Choice[] {
  const me = s.allies[s.self];
  const primary = PRIMARY_HEALERS.includes(job.id);
  const alive = s.allies.map((a, i) => ({ ...a, i })).filter(a => !a.down);
  const lowest = alive.filter(a => !a.airborne).reduce((m, a) => Math.min(m, a.hp), 1);
  // Hybrids support only when the need is clearly high and no primary healer can act first.
  const hybridMay = lowest < HYBRID_NEED && !s.healerReady;
  const healBias = primary ? 1 : hybridMay ? HYBRID_BIAS : 0;
  const phase = s.foe.hpFrac > 0.6 ? 1 : s.foe.hpFrac > 0.3 ? 0.6 : 0;
  const dangerous = s.foe.boss || s.threat >= THREATENING;
  const finish = (h: number) => (s.hitFrac ?? 0) > 0 && h * s.hitFrac! >= 1 ? FINISH_BONUS : 0;
  const allowed = new Set<string>(job.berserk ? job.ai.filter(r => r === 'strike' || r === 'drain') : job.ai);
  const mag = s.mag ?? 1;

  const out: Choice[] = [{ rule: 'attack', score: 1 + finish(1) }];
  for (const ab of s.learned) {
    if (ab.alt || !allowed.has(ab.kind) || (s.cooldowns[ab.id] ?? 0) > 0) continue;   // variety spells: battle.ts swaps them in
    const el = abilityElement(ab, s);
    const push = (score: number, target?: number) => { if (score > 0) out.push({ rule: ab.kind, ability: ab, target, element: el, score }); };
    switch (ab.kind) {
      case 'heal': {
        if (!healBias) break;
        let best = -1, v = 0;
        for (const a of alive) { const x = healValue(s, a.i, ab.power * mag); if (x > v) { v = x; best = a.i; } }
        if (best >= 0) push(v * healBias, best);
        break;
      }
      case 'healAll': {
        if (!healBias) break;
        const wounded = alive.filter(a => a.hp < 0.6).length;
        const v = alive.reduce((t, a) => t + healValue(s, a.i, ab.power * mag), 0) * 0.8;
        push(v * healBias * (wounded >= 2 ? 1 : 0.3));
        break;
      }
      case 'raise': {
        const fallen = s.allies.findIndex((a, i) => a.down && i !== s.self);
        if (fallen >= 0 && (primary || hybridMay)) push((s.foe.boss ? 12 : 10) * (primary ? 1 : HYBRID_BIAS), fallen);
        break;
      }
      case 'chakra':
        push(healValue(s, s.self, ab.power + 0.05), s.self);
        break;
      case 'cover': {
        if (s.status.cover || me.hp <= 0.5) break;
        const weak = alive.filter(a => a.i !== s.self && !a.airborne && a.hp < HYBRID_NEED).sort((x, y) => x.hp - y.hp)[0];
        if (weak) push((4 + 4 * (HYBRID_NEED - weak.hp) / HYBRID_NEED) * (s.telegraph ? 1.5 : 1), weak.i);
        break;
      }
      case 'protect':
        if (s.status.protect) break;
        push((s.foe.boss ? 4.5 : dangerous ? 1.5 : 0.3) * phase * (s.telegraph ? 1.6 : 1));
        break;
      case 'haste':
        if (!s.status.haste) push(4.5 * phase);
        break;
      case 'song':
        if (!s.status.song) push(3 * (s.foe.hpFrac > 0.2 ? Math.max(phase, 0.6) : 0));
        break;
      case 'slow':
        if (!s.status.slow && dangerous) push(3.5 * phase);
        break;
      case 'steal':
        // [steal] battle.ts sets `stolen` when there is nothing to steal (or this is not a steal
        // turn, steal.ts STEAL_RATE); never off a foe that is nearly dead.
        if (!s.status.stolen && s.foe.hpFrac > STEAL_SKIP_HP) push(2 + ab.power);
        break;
      case 'flee': {
        const avg = s.allies.reduce((t, a) => t + (a.down ? 0 : a.hp), 0) / s.allies.length;
        if (!s.foe.boss && avg < 0.3 && s.foe.hpFrac > 0.5) push(20);
        break;
      }
      case 'drain': {
        const h = hits(ab, s);
        push(h + finish(h) + healValue(s, s.self, 0.08 + 0.06 * ab.power) * 0.5);
        break;
      }
      case 'sacrifice':
        if (me.hp > 0.6) { const h = hits(ab, s); push(h + finish(h)); }
        break;
      case 'summon':
        if (s.foe.hpFrac > 0.25) { const h = hits(ab, s); push(h + finish(h)); }
        break;
      case 'jump': { const h = hits(ab, s) * 1.1; push(h + finish(h)); break; }   // dodges a turn of hits
      default: { const h = hits(ab, s); push(h + finish(h)); }   // strike, magic, lore, terrain, dance
    }
  }
  out.forEach((c, k) => { c.score = c.score! * jitter(s.seed, k); });
  return out;
}

export function chooseAction(job: Job, s: BattleSnapshot): Choice {
  const options = scoreActions(job, s);
  return options.reduce((b, c) => c.score! > b.score! ? c : b);
}
