// Shared fixtures for tools/combat-dump.ts and tests/combat-balance.test.ts: parties at Todd's
// stage and the encounters to measure, run through combat.expectedFight (the live formulas).
import * as E from '../src/economy';
import { expectedFight } from '../src/combat';

type Party = { levels: number[]; jobs?: number[]; gear: [number, number][]; renown: number };
function party(p: Party) {
  const g = E.newGame(0, 777);
  g.renown = p.renown;
  g.heroes.forEach((h, i) => { h.level = p.levels[i]; if (p.jobs) h.job = p.jobs[i]; });
  // gear rows: [weapon, armor, trinket] per hero, as [level, tier]
  g.gear.forEach((r, k) => { const [lv, t] = p.gear[k % 3]; r.level = Math.max(1, lv - (Math.floor(k / 3) * 2)); r.tier = t; });
  return g;
}

export const PARTIES: Record<string, () => E.Game> = {
  // Todd: renown ~7, heroes Lv 5-20, weapons ahead of armor (he did not over-upgrade armor).
  'Todd (renown 7, Lv 20/15/10/5)': () => party({ renown: 7, levels: [20, 15, 10, 5], gear: [[40, 5], [24, 4], [18, 3]] }),
  'Todd, armor caught up': () => party({ renown: 7, levels: [20, 15, 10, 5], gear: [[40, 5], [40, 5], [18, 3]] }),
  'mid game (renown 3, Lv 12)': () => party({ renown: 3, levels: [12, 12, 12, 12], gear: [[20, 3], [16, 3], [10, 2]] }),
  'early (renown 0, Lv 4)': () => party({ renown: 0, levels: [4, 4, 4, 4], gear: [[5, 1], [4, 1], [3, 1]] }),
};

/** Encounter level for a power ratio r (party power / threat): threat = power / r in 3.4^eff space. */
export const levelAtRatio = (power: number, r: number) => E.uneff(E.eff(power) - Math.log(r) / Math.log(3.4));

export interface Row { label: string; level: number; ratio: number; rounds: number; hit: number }
export function combatRow(g: E.Game): Row[] {
  const P = E.partyPower(g);
  const rows: Row[] = [];
  const add = (label: string, level: number, kind: 'normal' | 'mini' | 'boss') => {
    const f = expectedFight(g, level, kind);
    rows.push({ label, level, ratio: E.powerRatio(P, level), rounds: f.rounds, hit: f.hit });
  };
  for (const [r, name] of [[1.3, '+30%'], [1, 'even'], [0.7, '-30%']] as const) add(`overworld ${name}`, levelAtRatio(P, r), 'normal');
  // A dungeon whose entrance sits at the party's power (world.ts interiorLevel: floors climb).
  for (let f = 0; f < 5; f++) add(`dungeon floor ${f + 1}`, E.dungeonLevel(P, P, f), 'normal');
  add('dungeon mini-boss (fl 3)', E.dungeonLevel(P, P, 2, 'mini'), 'mini');
  add('dungeon boss (fl 5)', E.dungeonLevel(P, P, 4, 'boss'), 'boss');
  // The same 5-floor dungeon entered one zone lower, so its final floor (the boss) is an even match.
  const low = E.uneff(E.eff(P) - 4 * Math.log(E.FLOOR_THREAT) / Math.log(3.4));
  add('dungeon boss, fl 5 = even', E.dungeonLevel(low, low, 4, 'boss'), 'boss');
  for (const [r, name] of [[1.3, '+30%'], [1, 'even'], [0.7, '-30%']] as const) add(`boss ${name}`, levelAtRatio(P, r), 'boss');
  // A dungeon found in a calm region (entrance 2 levels under the party): encounterLevel's
  // P - 1.5 floor sets every fight (Todd's case: weak foes that still take rounds to kill).
  add('calm-region dungeon fl 1', E.dungeonLevel(P - 2, P, 0), 'normal');
  return rows;
}
