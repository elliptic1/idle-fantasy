// Everything the gear detail sheet says about one worn item (Todd: tap a weapon or armor and see all
// the details). Pure (no DOM): gearDetailsView.ts draws it. Stats come from the same formulas battles use.
import { gearLevel, gearType, heroNames, luck, MAX_TIER, partyLuck, rowCap, slots, type Game } from '../economy';
import { generate } from '../sprite-forge.js';
import { rarityOf } from '../treasure';
import { fine, percent, statDeltas, type DeltaKey, type StatDelta } from './foundGear';
import { statText, statValue, type StatKey } from './heroStats';
import { itemBlurb } from './itemBlurbs';

/** `bonus`: what the item adds over a plain one, in the stat's units and as a share of it: "+1,240 (+52.4%)". */
export interface GearStat { key: DeltaKey; label: string; value: string; bonus: string | null }

export interface GearDetails {
  tier: number;
  level: number;
  maxTier: number;
  maxLevel: number;
  rarity: { name: string; color: string };
  slotName: string;
  heroName: string;
  /** "Longsword", "Saber (sword)". */
  kind: string;
  /** The item's element, if it has one. Looks only: it changes no numbers. */
  glow: string | null;
  blurb: string;
  stats: GearStat[];
  /** Trinkets: what the four heroes' luck comes to for the party, as earned in XP and gold (economy.partyLuck). */
  partyLuck: string | null;
  nextLevel: { level: number; deltas: StatDelta[] } | null;
  nextTier: { tier: number; found: boolean; deltas: StatDelta[] } | null;
}

/** The stats each slot drives on its hero. */
const SLOT_STATS: readonly (readonly DeltaKey[])[] = [['ATK', 'MAG'], ['HP', 'DEF'], ['LUCK']];
const LABEL: Record<DeltaKey, string> = { ATK: 'Attack', MAG: 'Magic', HP: 'HP', DEF: 'Defense', SPD: 'Speed', LUCK: 'Luck' };

export function gearDetails(g: Game, i: number): GearDetails {
  const row = g.gear[i], hero = Math.floor(i / 3), type = gearType(g, i);
  const { noun, element } = generate(`${g.seed}:${i}`, type, gearLevel(row), row.tier);
  const plain = { ...g, gear: g.gear.map((r, n) => n === i ? { level: 1, tier: 1 } : r) } as Game;
  const signed = (v: number, body: string) => `${v < 0 ? '\u2212' : '+'}${body}`;
  const stat = (key: DeltaKey): GearStat => {
    let value: string, bonus: string | null;
    if (key === 'LUCK') {
      const now = luck(g, hero), d = now - luck(plain, hero);
      value = `+${percent(now)}`;
      bonus = d ? signed(d, percent(d)) : null;
    } else {
      const k: StatKey = key, now = statValue(g, hero, k), base = statValue(plain, hero, k), d = now - base;
      value = statText(k, now);
      bonus = Math.abs(d) < 0.005 ? null : `${signed(d, fine(Math.abs(d)))} (${signed(d, percent(d / base))})`;
    }
    return { key, label: LABEL[key], value, bonus };
  };
  const maxLevel = rowCap(g, i), found = g.stash?.[i] ?? 0;
  const next = found > row.tier ? found : row.tier + 1;
  const rar = rarityOf(row.tier);
  return {
    tier: row.tier, level: row.level, maxTier: MAX_TIER, maxLevel,
    rarity: { name: rar.name, color: rar.color },
    slotName: slots[i % 3], heroName: heroNames[hero],
    kind: noun.toLowerCase().includes(type) ? noun : `${noun} (${type})`,
    glow: element ? element[0].toUpperCase() + element.slice(1) : null,
    blurb: itemBlurb(noun, type, i),
    stats: SLOT_STATS[i % 3].map(stat),
    partyLuck: i % 3 === 2 ? `+${percent(partyLuck(g))}` : null,
    nextLevel: row.level >= maxLevel ? null : { level: row.level + 1, deltas: statDeltas(g, i, row.tier, row.level + 1) },
    nextTier: row.tier >= MAX_TIER ? null : { tier: next, found: found > row.tier, deltas: statDeltas(g, i, next) },
  };
}
