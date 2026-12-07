// Idle auto-battle AI per job (docs/jobs-design.md §5). Pure: a snapshot in, a choice out.
import type { Element } from '../content';
import type { Ability, AiRule, Job } from './data';

export interface AllyView { hp: number; down: boolean; airborne: boolean }
export interface BattleSnapshot {
  self: number;
  allies: AllyView[];
  /** Abilities this hero has learned (job level). */
  learned: Ability[];
  /** Turns left on each ability id (missing = ready). */
  cooldowns: Record<string, number>;
  foe: { hpFrac: number; boss: boolean; weak: Element[]; own: Element; terrain: Element };
  status: { protect: boolean; haste: boolean; slow: boolean; song: boolean; cover: boolean; stolen: boolean };
  /** Expected HP fraction a foe hit takes from an average hero. */
  threat: number;
}
export interface Choice { rule: AiRule | 'attack'; ability?: Ability; target?: number; element?: Element }

export const DEFAULT_HEAL_AT = 0.5;
const THREATENING = 0.08;

/** Element an ability would hit with in this fight. */
export function abilityElement(ab: Ability, s: BattleSnapshot): Element | undefined {
  if (ab.kind === 'lore') return s.foe.own;
  if (ab.kind === 'terrain') return s.foe.terrain;
  return ab.element;
}

function value(ab: Ability, s: BattleSnapshot) {
  const el = abilityElement(ab, s);
  return ab.power * (ab.hits ?? 1) * (el && s.foe.weak.includes(el) ? 1.5 : 1);
}

export function chooseAction(job: Job, s: BattleSnapshot): Choice {
  const me = s.allies[s.self];
  const ready = (kind: string) => s.learned.filter(a => a.kind === kind && (s.cooldowns[a.id] ?? 0) <= 0);
  const best = (list: Ability[]) => list.reduce<Ability | undefined>((b, a) => !b || value(a, s) > value(b, s) ? a : b, undefined);
  const healAt = job.healAt ?? DEFAULT_HEAL_AT;
  const alive = s.allies.map((a, i) => ({ ...a, i })).filter(a => !a.down);
  const avgHp = s.allies.reduce((t, a) => t + (a.down ? 0 : a.hp), 0) / s.allies.length;
  const rules = job.berserk ? job.ai.filter(r => r === 'strike' || r === 'drain') : job.ai;

  for (const rule of rules) {
    const list = ready(rule);
    if (!list.length) continue;
    let target: number | undefined;
    let pick: Ability | undefined;
    switch (rule) {
      case 'raise': {
        const fallen = s.allies.findIndex((a, i) => a.down && i !== s.self);
        if (fallen < 0) continue;
        target = fallen; pick = best(list); break;
      }
      case 'healAll':
        if (alive.filter(a => a.hp < healAt).length < 2) continue;
        pick = best(list); break;
      case 'heal': {
        const low = alive.filter(a => a.hp < healAt && !a.airborne).sort((x, y) => x.hp - y.hp)[0];
        if (!low) continue;
        target = low.i; pick = best(list); break;
      }
      case 'protect':
        if (s.status.protect || s.foe.hpFrac <= 0.3 || !(s.foe.boss || s.threat >= THREATENING)) continue;
        pick = best(list); break;
      case 'haste':
        if (s.status.haste || s.foe.hpFrac <= 0.3) continue;
        pick = best(list); break;
      case 'slow':
        if (s.status.slow || s.foe.hpFrac <= 0.3 || !(s.foe.boss || s.threat >= THREATENING)) continue;
        pick = best(list); break;
      case 'song':
        if (s.status.song || s.foe.hpFrac <= 0.2) continue;
        pick = best(list); break;
      case 'steal':
        if (s.status.stolen) continue;
        pick = best(list); break;
      case 'flee':
        if (s.foe.boss || avgHp >= 0.3 || s.foe.hpFrac <= 0.5) continue;
        pick = list[0]; break;
      case 'cover': {
        if (s.status.cover || me.hp <= 0.5) continue;
        const weak = alive.filter(a => a.i !== s.self && a.hp < 0.35).sort((x, y) => x.hp - y.hp)[0];
        if (!weak) continue;
        target = weak.i; pick = best(list); break;
      }
      case 'chakra':
        if (me.hp >= 0.5) continue;
        pick = best(list); target = s.self; break;
      case 'drain':
        if (me.hp >= 0.6) continue;
        pick = best(list); break;
      case 'sacrifice':
        if (me.hp <= 0.6) continue;
        pick = best(list); break;
      case 'summon':
        if (s.foe.hpFrac <= 0.25) continue;
        pick = best(list); break;
      default: // strike, magic, jump, lore, terrain, dance: best ready one (weakness first)
        pick = best(list);
    }
    if (pick) return { rule, ability: pick, target, element: abilityElement(pick, s) };
  }
  return { rule: 'attack' };
}
