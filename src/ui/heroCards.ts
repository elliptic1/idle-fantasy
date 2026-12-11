// Heroes screen cards (t387u, Todd: "only show this information for each character once").
// One card per hero merges the old level rows and the old Jobs rows: portrait, name, job + level,
// an HP bar and four key stats as icon + number, and a row of two buttons in plain words (Todd,
// 2026-12-10: "I don't know what the arrow or star options are"): Level up / Job level up + cost.
// Spells, abilities and the long texts live in the Hero detail sheet (ui/heroView.ts), opened by
// tapping the card. Pure (no DOM): tests check the content; main.ts renders it.
import { canLevel, format, heroNames, levelCap, levelCost, type Game } from '../economy';
import { canJobLevel, jobLevelCap, jobLevelCost, jobTitle } from '../jobs/progression';
import { jobLevel } from '../jobs/state';
import { heroStats, type StatKey } from './heroStats';
import type { IconName } from './icons';

/** The four stats a card shows (HP has its own bar). */
export const CARD_STATS: readonly { key: Exclude<StatKey, 'HP'>; icon: IconName; name: string }[] = [
  { key: 'ATK', icon: 'gear', name: 'Attack' },
  { key: 'DEF', icon: 'shield', name: 'Defense' },
  { key: 'SPD', icon: 'boot', name: 'Speed' },
  { key: 'MAG', icon: 'crystal', name: 'Magic' },
];

export interface CardButton {
  /** What the button does, in plain words ("Level up", "Job level up"). */
  what: string;
  /** The XP cost ("1,360 XP"), or "Max" at the cap. */
  text: string;
  /** What a screen reader hears. */
  label: string;
  disabled: boolean;
  capped: boolean;
}

export interface HeroCardModel {
  i: number;
  name: string;
  job: string;
  level: number;
  jl: number;
  hp: { now: number; max: number; frac: number };
  stats: { icon: IconName; text: string; label: string }[];
  levelBtn: CardButton;
  jobBtn: CardButton;
}

export function heroCardModel(g: Game, i: number): HeroCardModel {
  const h = g.heroes[i];
  const jl = jobLevel(g, i);
  const name = heroNames[i] ?? `Hero ${i + 1}`;
  const job = jobTitle(g, i);
  const all = heroStats(g, i);
  const hpMax = Math.round(all.find(s => s.key === 'HP')!.value);
  const frac = Math.max(0, Math.min(1, g.hp ?? 1));
  const stats = CARD_STATS.map(c => {
    const s = all.find(x => x.key === c.key)!;
    return { icon: c.icon, text: c.key === 'SPD' ? s.value.toFixed(2) : s.text, label: `${c.name} ${s.text}` };
  });
  const lvCapped = h.level >= levelCap(g);
  const lvCost = levelCost(h.level);
  const jlCapped = jl >= jobLevelCap(g);
  const jlCost = jobLevelCost(h.level, jl);
  return {
    i, name, job, level: h.level, jl,
    hp: { now: Math.round(hpMax * frac), max: hpMax, frac },
    stats,
    levelBtn: {
      what: 'Level up',
      text: lvCapped ? 'Max' : `${format(lvCost)} XP`,
      label: lvCapped ? `${name} is at the level cap` : `Level up ${name} to ${h.level + 1} for ${format(lvCost)} XP`,
      disabled: !canLevel(g, i), capped: lvCapped,
    },
    jobBtn: {
      what: 'Job level up',
      text: jlCapped ? 'Max' : `${format(jlCost)} XP`,
      label: jlCapped ? `${name}'s ${job} job level is at the cap` : `Raise ${name}'s ${job} job level to ${jl + 1} for ${format(jlCost)} XP`,
      disabled: !canJobLevel(g, i), capped: jlCapped,
    },
  };
}

export const heroCards = (g: Game) => g.heroes.map((_, i) => heroCardModel(g, i));
