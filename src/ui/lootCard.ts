// Item reveal cards (t393u). Todd: "When I open a treasure chest and I get an item ... I want to see
// a big picture of it, and I want it to stay on the screen for a few seconds so I can look at it and
// read the words." A found item gets a centred card (big crisp sprite, name, one stats line, who
// wears it, an Upgrade! tag) that stays about 4 s or until tapped; several play one after another;
// loot found away or while idle is one summary card instead of a chain. Separate from the toast
// queue (notices.ts): its own timing, its own element. Pure: no DOM (main.ts draws the card).
import { gearBonus, partyLuck, gearLevel, gearType, heroNames, type Game } from '../economy';
import { generate } from '../sprite-forge.js';
import { itemBlurb } from './itemBlurbs';
import { jobOf } from '../jobs/data';
import { percent } from './foundGear';
import { rarityOf } from '../treasure';

export interface ItemCard {
  kind: 'item';
  slot: number;
  tier: number;
  name: string;
  rarity: string;
  color: string;
  /** One stats line: the item's bonus to the stat this row drives, before -> after when it is an upgrade: "ATK +17% → +22%". */
  stats: string;
  /** Who can wear it: "Mira · Warrior". */
  who: string;
  /** Beats what that hero wears now. */
  upgrade: boolean;
  /** What happened to it: "Equip it in Heroes", "Sold for 40 gold"... */
  outcome: string;
  /**
   * The reveal card's one stat line, plain and positive (Todd, 2026-12-10): the gain for an
   * upgrade ("Attack +7.4%", "Party luck +1.9%"), otherwise the outcome (spares sold for gold get no card: world.ts).
   */
  line: string;
  /** About five words of flavor ("Light, warm, and lucky."). */
  blurb: string;
}
export interface SummaryCard {
  kind: 'summary';
  title: string;
  count: number;
  /** The best few (highest tier, upgrades first), drawn as small sprites. */
  items: ItemCard[];
  more: number;
  upgrades: number;
}
export type LootCard = ItemCard | SummaryCard;

/** Todd (2026-12-10): long enough to read the card; a tap still closes it at once. */
export const CARD_MS = 5500;
export const SUMMARY_MS = 6000;
/** A tap this soon after a card appears is the tap that was already landing (on the chest): ignored. */
export const CARD_TAP_GRACE_MS = 400;
/** More than this many cards waiting: the waiting ones fold into one summary card. */
export const CARD_QUEUE_MAX = 3;
export const SUMMARY_SHOWN = 3;

const SLOT_STAT = ['ATK', 'DEF', 'LUCK'] as const;
const STAT_WORD = { ATK: 'Attack', DEF: 'Defense', LUCK: 'Luck' } as const;

/** Card for item `slot` at `tier` (the hero currently wears `wornTier` in that row). */
export function itemCard(g: Game, slot: number, tier: number, name: string, outcome: string, wornTier = g.gear[slot].tier): ItemCard {
  const hero = Math.floor(slot / 3), kind = SLOT_STAT[slot % 3];
  const rar = rarityOf(tier);
  // The same bonus the gear sheet shows and fights use, over a plain item (the hero's upgrade level is kept).
  const at = (t: number) => gearBonus({ level: g.gear[slot].level, tier: Math.max(1, t) });
  const show = (v: number) => `+${percent(v)}`;
  const upgrade = tier > wornTier;
  const now = at(tier), was = upgrade ? at(wornTier) : now;
  const stats = upgrade ? `${kind} ${show(was)} → ${show(now)}` : `${kind} ${show(now)}`;
  // What the upgrade does, not the two bonuses subtracted: the hero hits this much harder, the party earns this much more.
  const others = partyLuck(g) - gearBonus(g.gear[slot]) / g.heroes.length;
  const gain = kind === 'LUCK' ? (now - was) / g.heroes.length / (1 + others + was / g.heroes.length) : (1 + now) / (1 + was) - 1;
  const line = !upgrade ? outcome || `${STAT_WORD[kind]} ${show(now)}` : `${kind === 'LUCK' ? 'Party luck' : STAT_WORD[kind]} ${show(gain)}`;
  const type = gearType(g, slot);
  const noun = generate(`${g.seed}:${slot}`, type, gearLevel({ ...g.gear[slot], tier }), tier).noun;
  return {
    kind: 'item', slot, tier, name, rarity: rar.name, color: rar.color, stats,
    who: `${heroNames[hero]} · ${jobOf(g.heroes[hero].job).name}`, upgrade, outcome, line, blurb: itemBlurb(noun, type, slot),
  };
}

/** One card for many items (found while away, idle or in a burst): the best few and a count. */
export function summarize(cards: readonly ItemCard[], title: string): SummaryCard {
  const best = [...cards].sort((a, b) => Number(b.upgrade) - Number(a.upgrade) || b.tier - a.tier);
  return {
    kind: 'summary', title, count: cards.length, items: best.slice(0, SUMMARY_SHOWN),
    more: Math.max(0, cards.length - SUMMARY_SHOWN), upgrades: cards.filter(c => c.upgrade).length,
  };
}

const cardMs = (c: LootCard) => c.kind === 'summary' ? SUMMARY_MS : CARD_MS;

export class LootCards {
  current: LootCard | null = null;
  until = 0;
  shownAt = 0;
  readonly queue: LootCard[] = [];
  private frozenAt: number | null = null;

  /** Offer a card: returned when it should be drawn now, null when it waits its turn. */
  push(c: LootCard, now: number): LootCard | null {
    if (!this.current) return this.show(c, now);
    this.queue.push(c);
    // A burst (a guardian hoard, a run of drops) never becomes a long chain: fold the waiting items.
    if (this.queue.length > CARD_QUEUE_MAX) {
      const items = this.queue.flatMap(q => q.kind === 'item' ? [q] : q.items);
      const count = this.queue.reduce((n, q) => n + (q.kind === 'item' ? 1 : q.count), 0);
      const s = summarize(items, 'Treasure found');
      s.count = count; s.more = Math.max(0, count - s.items.length);
      s.upgrades = this.queue.reduce((n, q) => n + (q.kind === 'item' ? Number(q.upgrade) : q.upgrades), 0);
      this.queue.splice(0, this.queue.length, s);
    }
    return null;
  }

  private show(c: LootCard, now: number) {
    this.current = c;
    this.shownAt = now;
    this.until = now + cardMs(c);
    return c;
  }

  /** The next card when the current one is done, 'hide' when none is left, null when nothing changes. */
  tick(now: number): LootCard | 'hide' | null {
    this.frozenAt = null;
    if (this.current && now < this.until) return null;
    const next = this.queue.shift();
    if (next) return this.show(next, now);
    if (!this.current) return null;
    this.current = null;
    return 'hide';
  }

  /** A panel or window is open: the card waits (its time stops) until the screen is free again. */
  freeze(now: number) {
    if (this.current && this.frozenAt !== null) { const dt = Math.max(0, now - this.frozenAt); this.until += dt; this.shownAt += dt; }
    this.frozenAt = now;
  }

  /** A tap: this card closes now and the next one (if any) shows. */
  dismiss(now: number) {
    if (this.current && now - this.shownAt < CARD_TAP_GRACE_MS) return null;
    if (this.current) this.until = now;
    return this.tick(now);
  }

  clear() { this.current = null; this.queue.length = 0; }
}
