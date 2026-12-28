// Hero status numbers for the Hero view's stat bars (Todd, t295u: "HP, ATK, DEF, SPD, MAG as pixel
// stat bars"). Pure: every number comes from economy.ts, the same formulas battles use.
//   HP   heroHp
//   ATK  attack (weapon, level, job milestones reached, class change)
//   DEF  100 for plain light armor, more by the armor's bonus (economy.gearBonus, what livePain's defence
//        grows by) and for heavy armor, less for robes (ARMOR_CLASS_DAMAGE)
//   SPD  swings per second (1 / interval: hero level, speed perk, job speed)
//   MAG  spell power: ATK times the job's magic multiplier
// Each bar is filled against the strongest hero in the party for that stat (so roles read at a
// glance: the Knight's DEF bar is long, the Black Mage's MAG bar is), never below a sliver.
import { attack, format, gearBonus, heroHp, interval, type Game } from '../economy';
import { ARMOR_CLASS_DAMAGE, jobOf } from '../jobs/data';

export type StatKey = 'HP' | 'ATK' | 'DEF' | 'SPD' | 'MAG';
export interface HeroStat { key: StatKey; value: number; text: string; frac: number }

export const STAT_KEYS: readonly StatKey[] = ['HP', 'ATK', 'DEF', 'SPD', 'MAG'];
const MIN_FRAC = 0.06;

export function statValue(g: Game, i: number, k: StatKey): number {
  switch (k) {
    case 'HP': return heroHp(g, i);
    case 'ATK': return attack(g, i);
    case 'DEF': return 100 * (1 + gearBonus(g.gear[i * 3 + 1])) / ARMOR_CLASS_DAMAGE[jobOf(g.heroes[i].job).armorClass];
    case 'SPD': return 1 / interval(g, i);
    case 'MAG': return attack(g, i) * jobOf(g.heroes[i].job).mag;
  }
}

export const statText = (k: StatKey, v: number) => k === 'SPD' ? `${v.toFixed(2)}/s` : format(Math.round(v));

export function heroStats(g: Game, i: number): HeroStat[] {
  return STAT_KEYS.map(key => {
    const value = statValue(g, i, key);
    const best = Math.max(...g.heroes.map((_, j) => statValue(g, j, key)));
    return { key, value, text: statText(key, value), frac: Math.max(MIN_FRAC, Math.min(1, best > 0 ? value / best : 0)) };
  });
}

/** Best equipped tier of hero i (sets the rarity glow; 5+ is Epic and shimmers). */
export const bestTier = (g: Game, i: number) => Math.max(...[0, 1, 2].map(k => g.gear[i * 3 + k].tier));

/**
 * Stage layout (device px): the integer scale k (device px per sprite backing px) that makes the
 * hero's drawn bounds ~`widthShare` of the stage width, never taller than `heightShare` of it.
 */
export function stageScale(stageW: number, stageH: number, boxW: number, boxH: number, widthShare = 0.66, heightShare = 0.78, step = 1) {
  const k = step * Math.floor(Math.min(stageW * widthShare / Math.max(1, boxW), stageH * heightShare / Math.max(1, boxH)) / step);
  return Math.max(1, k);
}
