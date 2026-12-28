// Found-gear cards (Todd, 2026-12-12: the "Equip 1 item found" button "isn't fun because I can't see
// what the item is or who gets it or how it changes their stats"). One card per found, not yet worn
// item: the item (name, rarity), the hero who wears it, and what it changes for them against what
// they wear now, e.g. "ATK +4" (green) "DEF −1" (red). Pure (no DOM): foundGearView.ts draws it.
//
// Who gets an item is fixed by its row: gear rows are hero*3 + slot, so a found item belongs to one
// hero (there is no choice of hero to cycle through). The stat changes come from the same formulas
// the Hero view and battles use (heroStats.statValue, economy.luck), by comparing the hero with the
// found tier swapped into that row.
import { format, heroNames, luck, slots, stashed, type Game, type Row } from '../economy';
import { rarityOf } from '../treasure';
import { statValue, type StatKey } from './heroStats';

export type DeltaKey = StatKey | 'LUCK';
export interface StatDelta {
  key: DeltaKey;
  /** After minus before, in the stat's own unit (points, swings/s, luck percent points). */
  delta: number;
  /** "ATK +4", "DEF −1", "SPD +0.05/s", "LUCK +3%". */
  text: string;
  /** Better for the hero (green) or worse (red). Every stat here is better when higher. */
  good: boolean;
}

export interface FoundCard {
  /** Gear row (hero * 3 + slot). */
  slot: number;
  hero: number;
  heroName: string;
  slotName: string;
  tier: number;
  wornTier: number;
  rarity: string;
  color: string;
  deltas: StatDelta[];
}

/** More cards than this start collapsed behind "Show N more". */
export const FOUND_SHOWN = 4;

const MINUS = '\u2212';
const signed = (v: number, body: string) => `${v < 0 ? MINUS : '+'}${body}`;
/** A size with as many decimals as it needs to be seen: "1,240", "8.4", "0.07". One upgrade of late gear is a small step, never "same stats". */
export const fine = (v: number) => v >= 9.95 ? format(Math.round(v)) : v >= 0.095 ? String(Math.round(v * 10) / 10) : String(Math.round(v * 100) / 100);
/** A share as a percentage: 0.524 -> "52.4%". */
export const percent = (share: number) => { const p = Math.abs(share) * 100; return `${p >= 0.095 ? Math.round(p * 10) / 10 : fine(p)}%`; };

/** The stats that change for the hero of row `slot` when it wears `tier` (and `level`), zero changes left out. */
export function statDeltas(g: Game, slot: number, tier: number, level = g.gear[slot].level): StatDelta[] {
  const hero = Math.floor(slot / 3);
  const row: Row = { ...g.gear[slot], tier, level };
  const after = { ...g, gear: g.gear.map((r, i) => i === slot ? row : r) } as Game;
  const out: StatDelta[] = [];
  const add = (key: DeltaKey, delta: number, text: string) => { if (text) out.push({ key, delta, text: `${key} ${text}`, good: delta > 0 }); };
  for (const key of ['HP', 'ATK', 'DEF', 'SPD', 'MAG'] as const) {
    const d = statValue(after, hero, key) - statValue(g, hero, key);
    if (key === 'SPD') { if (Math.abs(d) >= 0.005) add(key, d, signed(d, `${Math.abs(d).toFixed(2)}/s`)); continue; }
    if (Math.abs(d) >= 0.005) add(key, d, signed(d, fine(Math.abs(d))));
  }
  const l = luck(after, hero) - luck(g, hero);
  if (Math.abs(l) >= 0.00005) add('LUCK', l * 100, signed(l, percent(l)));
  return out;
}

/** One card per found item waiting, the biggest jump in tier first (then gear order). */
export function foundCards(g: Game): FoundCard[] {
  return stashed(g).map(slot => {
    const tier = g.stash![slot], hero = Math.floor(slot / 3), rar = rarityOf(tier);
    return {
      slot, hero, heroName: heroNames[hero], slotName: slots[slot % 3], tier, wornTier: g.gear[slot].tier,
      rarity: rar.name, color: rar.color, deltas: statDeltas(g, slot, tier),
    };
  }).sort((a, b) => (b.tier - b.wornTier) - (a.tier - a.wornTier) || a.slot - b.slot);
}

/** How many cards show: all of them, or only the first few until "Show more" is tapped. */
export const shownCount = (total: number, expanded: boolean) => expanded || total <= FOUND_SHOWN + 1 ? total : FOUND_SHOWN;
