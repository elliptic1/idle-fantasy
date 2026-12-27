// Gear paper doll (t397u, Todd: "show the gear bigger and in the shape of how it's used"). One
// hero per panel: the hero in the middle and each item where it is worn. Pure (no DOM), so tests
// pin the placement and the upgrade-button states; main.ts renders it.
//
// The game has three slots per hero (weapon, armor, trinket). Where each sits depends on what it
// is for this hero's job: the weapon, a shield and a cloak hang on the left of the hero; a helmet,
// body armour and a ring on the right (see dollLayout).
//
// Since armories became town shops (t381u), better tiers are bought in town; the Heroes screen keeps
// the level-ups. So each slot's button is: up arrow + gold cost, with the item's tier ("T3") on
// the slot, greyed when unaffordable, "Max" at the level cap, and "Equip T4" for found loot.
import { canUpgrade, format, gearType, rowCap, slots, upgradeCost, type Game } from '../economy';

export type DollSpot = 'head' | 'torso' | 'back' | 'accessory' | 'weapon' | 'offhand';

/** Which side of the hero each spot hangs on, and its top-to-bottom order there. */
const SIDE: Record<DollSpot, [col: 1 | 3, order: number]> = {
  back: [1, 0], weapon: [1, 1], offhand: [1, 2], head: [3, 0], torso: [3, 1], accessory: [3, 2],
};

export interface DollCell { col: 1 | 3; row: number; span: number }

/**
 * Grid cells for the worn spots: a 3-column grid, the hero in the middle spanning every row, the
 * items packed down the left (back, weapon, off-hand) and right (head, torso, accessory) columns.
 * A lone item on a side spans the full height, so three items never leave holes.
 */
export function dollLayout(spots: DollSpot[]): { rows: number; cells: DollCell[] } {
  const side = (c: 1 | 3) => spots.map((s, k) => ({ s, k })).filter(x => SIDE[x.s][0] === c)
    .sort((a, b) => SIDE[a.s][1] - SIDE[b.s][1]);
  const left = side(1), right = side(3);
  const rows = Math.max(2, left.length, right.length);
  const cells: DollCell[] = new Array(spots.length);
  for (const [c, list] of [[1, left], [3, right]] as const) {
    const span = list.length ? Math.floor(rows / list.length) : rows;
    list.forEach((x, n) => { cells[x.k] = { col: c, row: 1 + n * span, span: n === list.length - 1 ? rows - n * span : span }; });
  }
  return { rows, cells };
}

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
