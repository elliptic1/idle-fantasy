// Gear paper doll (t397u): the hero and what they wear. Pure (no DOM), so tests pin what each slot is
// and the upgrade-button states; gearDollView.ts renders it. Three slots per hero (weapon, armor,
// trinket); what each is (a helmet, a shield, a cloak...) depends on the hero's job.
//
// Since armories became town shops (t381u), better tiers are bought in town; the Heroes screen keeps
// the level-ups. So each slot's button is: up arrow + gold cost, with the item's tier ("T3") on
// the slot, greyed when unaffordable, "Max" at the level cap, and "Equip T4" for found loot.
import { canUpgrade, format, gearType, rowCap, slots, upgradeCost, type Game } from '../economy';

export type DollSpot = 'head' | 'torso' | 'back' | 'accessory' | 'weapon' | 'offhand';

/** Where gear row i is worn on the doll. */
export function dollSpot(g: Game, i: number): DollSpot {
  const t = gearType(g, i);
  if (i % 3 === 0) return 'weapon';
  if (t === 'helmet') return 'head';
  if (t === 'shield') return 'offhand';
  if (t === 'armor') return 'torso';
  return t === 'cloak' ? 'back' : 'accessory';
}

export interface SlotButton {
  kind: 'upgrade' | 'max' | 'equip';
  /** Visible text: "120", "Max", "Equip T4". */
  text: string;
  label: string;
  disabled: boolean;
}

export interface DollSlot {
  row: number;
  spot: DollSpot;
  slotName: string;
  /** "T3": the item's tier, shown on the slot. */
  tier: string;
  level: number;
  btn: SlotButton;
}

/** The slot's compact button state (also used by updateGear to grey it out live). */
export function slotButton(g: Game, i: number): SlotButton {
  const row = g.gear[i];
  const name = slots[i % 3].toLowerCase();
  const found = g.stash?.[i] ?? 0;
  if (found > row.tier) return { kind: 'equip', text: `Equip T${found}`, label: `Equip the found Tier ${found} ${name}`, disabled: false };
  if (row.level >= rowCap(g, i)) return { kind: 'max', text: 'Max', label: `${slots[i % 3]} is at its upgrade cap for now`, disabled: true };
  const cost = upgradeCost(i, row);
  return { kind: 'upgrade', text: format(cost), label: `Upgrade ${name} to level ${row.level + 1} for ${format(cost)} gold`, disabled: !canUpgrade(g, i) };
}

export function dollSlots(g: Game, hero: number): DollSlot[] {
  return [0, 1, 2].map(k => {
    const i = hero * 3 + k, row = g.gear[i];
    return { row: i, spot: dollSpot(g, i), slotName: slots[k], tier: `T${row.tier}`, level: row.level, btn: slotButton(g, i) };
  });
}
