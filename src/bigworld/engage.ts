// Picking battles (t399u): out in the wild the party weighs a sighted group by value (XP and gold
// for what the party needs), risk (what the fight costs against the HP it has) and urgency (a
// Walk there / story destination), and monsters have a temperament and a pace of their own. All
// of it is a pure function of the seed, the spawn roll and the party, so the live walk and the
// offline fast-forward (and the notifications planned from it) follow the same rules.
import { fightDamage, levelCap, levelCost, monsterXp, powerRatio, REST_AT, type Game } from '../economy';
import { interval } from '../economy';
import { FOE_SPEED } from '../combat';

export type Temper = 'passive' | 'territorial' | 'aggressive';
export interface FoeTraits {
  temper: Temper;
  /** Tiles: how close the party may come before it gives chase (0 = never). */
  aggro: number;
  /** Walking speed relative to a fresh party (1). */
  speed: number;
}
export type Choice = 'fight' | 'ignore' | 'avoid';
export interface Pick { choice: Choice; why: 'challenge' | 'needed' | 'quest' | 'trivial' | 'urgent' | 'hurt' | 'deadly' | 'fair' }

/** Power / threat above which a group is no test at all (encounters floor at power - 1.5: ~6x). */
export const TRIVIAL_RATIO = 4;
/** Power / threat under which a fight is a real challenge worth seeking out. */
export const CHALLENGE_RATIO = 1.6;
/** Aggro radius (tiles) by temperament; the spawn sits ~10-14 tiles ahead of the party. */
export const AGGRO: Record<Temper, number> = { passive: 0, territorial: 6, aggressive: 12 };
/** An ambush (first turn to the foes) when the monster is this much faster than the party. */
export const AMBUSH_EDGE = 1.15;

const mix = (a: number, b: number, c: number) => {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x632be5ab, 0xc2b2ae35) ^ Math.imul(c, 0x27d4eb2f);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  return (h ^ (h >>> 13)) >>> 0;
};

/**
 * Temperament and pace of a group (its leader's kind sets the pace: swift kinds are bolder).
 * Deterministic in (seed, roll). Bosses and guardians are not wild groups and never use this.
 */
export function foeTraits(seed: number, roll: number, archetype: number): FoeTraits {
  const base = FOE_SPEED[archetype] ?? 1;
  const r = mix(seed, roll, 7) % 100;
  // Swift kinds lean aggressive, slow ones passive.
  const bold = Math.round((base - 1) * 40);
  const temper: Temper = r < 40 - bold ? 'passive' : r < 70 - bold ? 'territorial' : 'aggressive';
  const jitter = 0.9 + (mix(seed, roll, 11) % 1000) / 1000 * 0.2;
  return { temper, aggro: AGGRO[temper], speed: base * jitter };
}

/**
 * The party's pace in a chase: its slowest hero (hero level, Knights, job speed and class change all
 * count, as in combat turn order), relative to a fresh party, softened (it is a run, not a turn).
 */
export function partyPace(g: Game) {
  let slow = Infinity;
  for (let i = 0; i < g.heroes.length; i++) slow = Math.min(slow, 1.1 / interval(g, i));
  return Math.max(0.85, Math.min(1.6, Math.sqrt(slow)));
}

/** Who wins a chase that has started: the faster side (ties go to the party). */
export function chase(t: FoeTraits, pace: number): 'caught' | 'escaped' {
  return t.speed > pace ? 'caught' : 'escaped';
}
/** A caught party is ambushed (the foes act first in round one) when the monster is clearly faster. */
export const ambushed = (t: FoeTraits, pace: number) => t.speed > pace * AMBUSH_EDGE;

/** HP fraction a group of `count` (the leader's `size`) costs: group HP grows as n^0.65. */
export const groupRisk = (g: Game, level: number, size: number, count: number) => fightDamage(g, level, size) * Math.max(1, count) ** 0.65;

/**
 * Fight or not. `need`: XP the party's next upgrade costs (the cheapest hero level); `urgent`:
 * walking to a chosen place; `behind`: the party is weaker than where it is headed (or farming),
 * so it needs every fight it can win.
 */
export function pickBattle(g: Game, o: { hp: number; power: number; level: number; size: number; count: number; need: number; urgent: boolean; behind: boolean; quest?: boolean }): Pick {
  const risk = groupRisk(g, o.level, o.size, o.count);
  // Badly hurt, or a fight it would not walk away from: keep clear.
  if (o.hp < REST_AT + 0.1) return { choice: 'avoid', why: 'hurt' };
  if (risk >= o.hp - 0.1) return { choice: 'avoid', why: 'deadly' };
  const ratio = powerRatio(o.power, o.level);
  const value = monsterXp(g, o.level, o.size) * Math.max(1, o.count) ** 0.65 / Math.max(1, o.need);
  // Under-levelled for the way ahead: fight whatever it can win, or progress stalls.
  if (o.behind) return { choice: 'fight', why: 'needed' };
  // A kill quest wants these: trivial or not, they are what the party came for.
  if (o.quest) return { choice: 'fight', why: 'quest' };
  // A real test (and a good haul): worth a detour even on the way somewhere.
  if (ratio < CHALLENGE_RATIO || value >= 0.05) return { choice: 'fight', why: 'challenge' };
  // Little guys who are no test and pay next to nothing: walk on by.
  if (ratio >= TRIVIAL_RATIO && risk < 0.08) return { choice: 'ignore', why: 'trivial' };
  // On the way somewhere: only fights worth having.
  if (o.urgent) return { choice: 'ignore', why: 'urgent' };
  return { choice: 'fight', why: 'fair' };
}

/** XP the party's next upgrade costs: the cheapest hero level still under the cap. */
export function nextNeed(g: Game) {
  let need = Infinity;
  for (const h of g.heroes) if (h.level < levelCap(g)) need = Math.min(need, levelCost(h.level));
  return Number.isFinite(need) ? need : levelCost(Math.max(...g.heroes.map(h => h.level)));
}

/** Whether a monster gives chase at `dist` tiles (passive ones never do). */
export const provoked = (t: FoeTraits, dist: number) => t.temper !== 'passive' && dist <= t.aggro;


/**
 * The same call for one offline encounter cycle (the fast-forward has no live spawn): a pure
 * function of (seed, cycle) and the party, so a replay gives the same walk. A passive or out-of-range
 * group the party passes up costs nothing; a provoked one chases, and the faster side wins.
 */
export function offlineEncounter(g: Game, o: { seed: number; cycle: number; hp: number; power: number; level: number; size: number; urgent: boolean; behind: boolean }) {
  const roll = mix(o.seed, o.cycle, 0x5ee);
  const traits = foeTraits(o.seed, roll, roll % FOE_SPEED.length);
  const count = 1 + (roll >>> 8) % 3;
  const pick = pickBattle(g, { hp: o.hp, power: o.power, level: o.level, size: o.size, count, need: nextNeed(g), urgent: o.urgent, behind: o.behind });
  if (pick.choice === 'fight') return { fight: true, pick, outcome: 'fought' as const };
  // The walk passes a territorial group inside its range about half the time; aggressive ones always notice.
  const noticed = traits.temper === 'aggressive' || (traits.temper === 'territorial' && (roll >>> 16) % 2 === 0);
  if (!noticed) return { fight: false, pick, outcome: pick.choice === 'avoid' ? 'fled' as const : 'ignored' as const };
  const pace = partyPace(g);
  if (chase(traits, pace) === 'escaped') return { fight: false, pick, outcome: 'fled' as const };
  return { fight: true, pick, outcome: ambushed(traits, pace) ? 'ambushed' as const : 'caught' as const };
}

/**
 * Whether an active kill quest's current step wants a monster of these types (in biome family
 * `family`, at sea or not). Reads the quest module's save loosely, so the module stays optional.
 */
export function questWants(g: Game, types: string[], family: number, atSea: boolean) {
  const qs = (g.modules as Record<string, { quests?: unknown }> | undefined)?.quests?.quests;
  if (!Array.isArray(qs)) return false;
  for (const q of qs as { state?: string; step?: number; steps?: { kind?: string; monsterType?: string; family?: number }[] }[]) {
    const o = q?.state === 'active' ? q.steps?.[q.step ?? 0] : undefined;
    if (!o || (o.kind !== 'kill' && o.kind !== 'sea_kill') || (o.kind === 'sea_kill' && !atSea)) continue;
    if (o.family !== undefined && o.family !== family) continue;
    if (!o.monsterType || types.includes(o.monsterType)) return true;
  }
  return false;
}

/**
 * [fight-pace] Whether the party is out hunting: an active quest step names a kind of monster from these
 * lands, or wants sea monsters while at sea. "Defeat 30 foes" is no hunt: any fight on the way counts.
 */
export function onHunt(g: Game, family: number, atSea: boolean) {
  const qs = (g.modules as Record<string, { quests?: unknown }> | undefined)?.quests?.quests;
  return Array.isArray(qs) && (qs as { state?: string; step?: number; steps?: { kind?: string; monsterType?: string; family?: number }[] }[]).some(q => {
    const o = q?.state === 'active' ? q.steps?.[q.step ?? 0] : undefined;
    return !!o && (o.kind === 'sea_kill' ? atSea : o.kind === 'kill' && !!o.monsterType && (o.family === undefined || o.family === family));
  });
}
