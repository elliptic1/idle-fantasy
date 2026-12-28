// Heroes screen cards (t387u, Todd: "only show this information for each character once").
// One card per hero merges the old level rows and the old Jobs rows: portrait, name, job + level,
// an HP bar and four key stats as icon + number, and a row in plain words: the XP toward the next
// level (heroes level up by themselves since 2026-12-27), and beside it
// the next job ability and the hero level that teaches it ("Lv 10: Brace"). There are no job
// levels (2026-12-10: "Just keep level up and the job happens at certain levels").
// Spells, abilities and the long texts live in the Hero detail sheet (ui/heroView.ts), opened by
// tapping the card. Pure (no DOM): tests check the content; main.ts renders it.
import { format, heroNames, levelCap, levelCost, type Game } from '../economy';
import { jobTitle, nextAbility } from '../jobs/progression';
import { isPromoted } from '../jobs/state';
import { vitalsOf } from '../vitals';
import { heroStats, type StatKey } from './heroStats';
import type { IconName } from './icons';

/** The four stats a card shows (HP has its own bar). */
export const CARD_STATS: readonly { key: Exclude<StatKey, 'HP'>; icon: IconName; name: string }[] = [
  { key: 'ATK', icon: 'gear', name: 'Attack' },
  { key: 'DEF', icon: 'shield', name: 'Defense' },
  { key: 'SPD', icon: 'boot', name: 'Speed' },
  { key: 'MAG', icon: 'crystal', name: 'Magic' },
];

/** A hero's XP toward the next level. */
export interface HeroXp {
  /** "340 / 1,360 XP", or "Max level" at the engine bound. */
  text: string;
  /** What a screen reader hears. */
  label: string;
  frac: number;
}
export function heroXp(g: Game, i: number): HeroXp {
  const h = g.heroes[i], need = levelCost(h.level), have = h.xp ?? 0;
  if (h.level >= levelCap(g)) return { text: 'Max level', label: `${heroNames[i]} is at the highest level.`, frac: 1 };
  return { text: `${format(have)} / ${format(need)} XP`, label: `${format(have)} of ${format(need)} XP to level ${h.level + 1}`, frac: have / need };
}

export interface HeroCardModel {
  i: number;
  name: string;
  job: string;
  level: number;
  /** The next job ability ("Lv 10" / "Brace"), or null when the current form has taught everything. */
  next: { lv: string; name: string; label: string } | null;
  classChangePending: boolean;
  hp: { now: number; max: number; frac: number };
  /** Knocked out (vitals.ts): the card is greyed with a KO badge until the hero is revived. */
  ko: boolean;
  stats: { icon: IconName; text: string; label: string }[];
  xp: HeroXp;
}

export function heroCardModel(g: Game, i: number): HeroCardModel {
  const h = g.heroes[i];
  const name = heroNames[i] ?? `Hero ${i + 1}`;
  const job = jobTitle(g, i);
  const all = heroStats(g, i);
  const hpMax = Math.round(all.find(s => s.key === 'HP')!.value);
  // Each hero's own HP (vitals.ts, 2026-12-11); the KO'd show 0.
  const v = vitalsOf(g), ko = v.ko[i];
  const frac = ko ? 0 : Math.max(0, Math.min(1, v.hp[i]));
  const stats = CARD_STATS.map(c => {
    const s = all.find(x => x.key === c.key)!;
    return { icon: c.icon, text: c.key === 'SPD' ? s.value.toFixed(2) : s.text, label: `${c.name} ${s.text}` };
  });
  const nx = nextAbility(g, i);
  return {
    i, name, job, level: h.level,
    next: nx ? { lv: `Lv ${nx.lv}`, name: nx.name, label: `Next ability: ${nx.name} at level ${nx.lv}` } : null,
    classChangePending: !isPromoted(g, i),
    hp: { now: Math.round(hpMax * frac), max: hpMax, frac }, ko,
    stats,
    xp: heroXp(g, i),
  };
}

export const heroCards = (g: Game) => g.heroes.map((_, i) => heroCardModel(g, i));
