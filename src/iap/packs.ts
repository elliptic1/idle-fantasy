// Progress-scaled packs (Todd's IAP design, 2026-12-07): a purchase sells TIME SKIPPED. Each pack
// grants gold and XP in proportion to what the party needs right now, so a pack feels the same
// early (a few hundred) and late (millions). Pure: no DOM, no Capacitor, no network.
//
// unit (one "day" of a pack) = what the party needs next, at least a real day's income and at most
// 2.5 days of it:
//   need = the larger of (a) the gold + XP to reach the power of the current main-quest threat and
//   (b) one level for every hero plus one upgrade for every gear row;
//   a real day's income = a day away (tapered, capped like real time away) plus a 30-minute session.
// A tier grants tier.days x tier.bonus units of XP and GOLD_HOURS hours of gold income, each times
// the pack's share of it (LEAN_XP, LEAN_GOLD: an XP pack is all of its XP, a gold pack all of its
// gold, a mixed pack half of each). Gold is never more than the party could spend before its caps
// (Armory tier cap, gear upgrade cap); what it cannot use is paid as XP at the same price. XP has no
// such limit (Todd 2026-12-11): a pack is a sold product and always grants
// its full stated XP, wherever the party is and however far past its lands' plateau (there is no
// hero level cap; only the engine bound MAX_HERO_LEVEL, never reached). Gem-paid Hurry, a time skip,
// does stop at economy.plateauLevel (hurry.ts). The amounts are frozen into a quote when the
// shop opens and applied exactly on purchase (applyQuote), once per purchase token.
//
// One price book (Todd 2026-12-25, docs/purple-gems.md "What a dollar buys", tools/gem-value.ts): a
// bigger pack is never a worse deal per dollar than a smaller one, and a pack's gold is never less
// than its price buys as Purple Gems (gems.ts GOLD_OFFERS).
import {
  ACTIVE_BONUS, awayCap, awayXp, bossGold, chestGold, format, effectiveSeconds, OFFLINE_CHESTS, levelCap, levelCost, loot, MAX_TIER, partyPower, rates,
  LIVE_XP_MULT, PLAY_GOLD, rowCap, tierCap, tierPrice, upgradeCost, earnGold, earnXp, type Game, type IapQuote, type PurchaseGrant,
} from '../economy';
import { GOLD_OFFER_MIN_PER_HOUR } from '../gems';
import { DANGER_MAX } from '../bigworld/gen';
import { dangerLimit } from '../bigworld/offline';

/**
 * Pack sizes in days of need, smallest to largest ($0.99, $2.99, $4.99 and the one-time $4.99 bundle),
 * with mild volume bonuses. Days per dollar rise with the price: 0.51, 0.55, 0.72. (The $2.99 size was
 * 1 day until 2026-12-25: 0.37 days a dollar, so three $0.99 packs beat it.)
 */
export const TIERS = [
  { days: 0.5, bonus: 1 },
  { days: 1.5, bonus: 1.1 },  // the hero pack: one full "log in and upgrade" cycle
  { days: 3, bonus: 1.2 },
  { days: 7, bonus: 1.25 },   // about a whole long leg of the story
] as const;
export type Tier = 0 | 1 | 2 | 3;
/** Which currency a pack leans toward (gold-named and XP-named packs), or the bottleneck alone. */
export type Lean = 'gold' | 'xp' | 'mix';
/** A unit is never more than this many days of income (packs stay honest about their size). */
export const MAX_UNIT_DAYS = 2.5;

export interface Bundle { xp: number; gold: number }
export interface PackState {
  game: Game;
  /** Threat (danger units) of the current main quest's next place or boss; omitted in free roam. */
  threat?: number;
}

/** A real day of income for a player who checks in once a day: a day away plus a 30-minute session. */
export function dayIncome(g: Game): Bundle {
  // The away part pays what a real day away does (economy.awayXp, Todd 2026-12-28), and like it for the lands the walk
  // reaches: the edge of what the party dares (dangerLimit), so a pack's day is never worth less than a free one.
  // 2026-12-10: the session earns live rewards (LIVE_XP_MULT x the idle rate), the day away is tapered.
  const r = rates(g), away = Math.min(effectiveSeconds(23.5 * 3600), awayCap(g)), live = 1800 * LIVE_XP_MULT;
  const reach = Math.max(g.level, Math.min(DANGER_MAX, dangerLimit(partyPower(g), false)));
  // t423u: away time pays XP only; gold is the few chests the walk passes plus the session's chests.
  // Paid XP is sized by the rate before the level gap (economy.xpGap): a purchase never shrinks to 0.
  return { xp: awayXp(g, reach) * away + r.xpRaw * live, gold: OFFLINE_CHESTS * chestGold(g) + r.gold * 1800 * ACTIVE_BONUS };
}

/** Everything the party could still spend before its caps: Armory tiers, upgrades, and hero levels up to the engine bound (no level cap). */
export function toCap(g: Game): Bundle {
  let xp = 0, gold = 0;
  const cap = levelCap(g);
  g.heroes.forEach(h => {
    for (let l = h.level; l < cap; l++) xp += levelCost(l);
  });
  const tcap = Math.min(MAX_TIER, tierCap(g.level));
  g.gear.forEach((row, i) => {
    const r = { ...row };
    while (r.tier < tcap) { gold += tierPrice(i, r); r.tier++; }
    for (const top = rowCap(g, i); r.level < top; r.level++) gold += upgradeCost(i, r);
  });
  return { xp, gold };
}

/** The next round: one level for every hero below the cap and one upgrade for every row below its cap. */
export function nextRound(g: Game): Bundle {
  const cap = levelCap(g);
  let xp = 0, gold = 0;
  for (const h of g.heroes) if (h.level < cap) xp += levelCost(h.level);
  g.gear.forEach((r, i) => { if (r.level < rowCap(g, i)) gold += upgradeCost(i, r); });
  return { xp, gold };
}

/**
 * Gold and XP to bring the party's power up to `target` (greedy: the cheapest power per day of
 * income first, within the caps). Stops at the caps if the target is out of reach.
 */
export function toPower(g: Game, target: number, day = dayIncome(g)): Bundle {
  const c: Game = structuredClone(g);
  const out = { xp: 0, gold: 0 };
  const cap = levelCap(c), tcap = Math.min(MAX_TIER, tierCap(c.level));
  const dx = Math.max(1, day.xp), dg = Math.max(1, day.gold);
  for (let step = 0; step < 4000 && partyPower(c) < target; step++) {
    const p0 = partyPower(c);
    let best: { gain: number; apply: () => void } | null = null;
    const consider = (costDays: number, change: () => void, undo: () => void, apply: () => void) => {
      change();
      const gain = (partyPower(c) - p0) / Math.max(1e-12, costDays);
      undo();
      if (gain > 0 && (!best || gain > best.gain)) best = { gain, apply };
    };
    // The cheapest hero level (levels raise power evenly; the lowest hero is cheapest).
    let lo = -1;
    c.heroes.forEach((h, i) => { if (h.level < cap && (lo < 0 || h.level < c.heroes[lo].level)) lo = i; });
    if (lo >= 0) {
      const h = c.heroes[lo], cost = levelCost(h.level);
      consider(cost / dx, () => { h.level++; }, () => { h.level--; }, () => { h.level++; out.xp += cost; });
    }
    c.gear.forEach((r, i) => {
      if (r.tier < tcap) {
        const cost = tierPrice(i, r);
        consider(cost / dg, () => { r.tier++; }, () => { r.tier--; }, () => { r.tier++; out.gold += cost; });
      }
      if (r.level < rowCap(c, i)) {
        const cost = upgradeCost(i, r);
        consider(cost / dg, () => { r.level++; }, () => { r.level--; }, () => { r.level++; out.gold += cost; });
      }
    });
    if (!best) break;
    (best as { apply: () => void }).apply();
  }
  return out;
}

const days = (b: Bundle, day: Bundle) => b.xp / Math.max(1, day.xp) + b.gold / Math.max(1, day.gold);

/** The need baseline: the larger (in days of income) of reaching the story threat and the next round. */
export function need(s: PackState, day = dayIncome(s.game)): Bundle {
  const round = nextRound(s.game);
  const power = s.threat !== undefined && partyPower(s.game) < s.threat ? toPower(s.game, s.threat, day) : { xp: 0, gold: 0 };
  return days(power, day) >= days(round, day) ? power : round;
}

/** What every pack of one shop visit shares (computed once: the greedy power search is the costly part). */
export interface PackContext { day: Bundle; need: Bundle; cap: Bundle }
export function packContext(s: PackState): PackContext {
  const day = dayIncome(s.game);
  return { day, need: need(s, day), cap: toCap(s.game) };
}

/** Round to 3 significant digits (stable, readable numbers on the button). */
const nice = (n: number) => {
  if (n < 1000) return n < 100 ? Math.floor(n) : Math.floor(n / 5) * 5;
  const k = 10 ** (Math.floor(Math.log10(n)) - 2);
  return Math.floor(n / k) * k;
};

/**
 * Gold in a pack, in hours of the party's gold income as it is really earned (goldHour): the yardstick
 * the gem -> gold offers sell (gems.ts GOLD_OFFERS: 80 gems, a $0.99 Pouch, buy four hours). Per dollar
 * a pack is a little better than buying gems for the gold at the same price: 4.0, 4.3 and 5.2 hours a
 * dollar, against 4.0 (Pouch, $0.99) and 5.0 (Bag, $4.99) through gems. Only the gem packs from $9.99
 * up, which no gold pack matches in price, do better (6.0 to 7.0).
 *
 * 2026-12-25 (Todd: "how much time those gems can save you versus how much we're charging"). Until then
 * a gold pack was counted in gear upgrades (t423u: Sack 1, Chest 3.3, Vault 6), which is about one, four
 * and seven minutes of chests: a $0.99 Gold Sack paid a third of one boss fight, and the same dollar as
 * gems paid over a hundred times more.
 */
export const GOLD_HOURS = [4, 13, 26, 96] as const;
/**
 * A pack's share of its tier's gold and XP. Named packs are all one (an XP pack carries a boss fight's
 * worth of gold too); a mix is half of each, so it is one pack's worth and never beats the XP or gold
 * pack of its price at their own game. What a mix adds is its gear item.
 */
const LEAN_GOLD: Record<Lean, number> = { gold: 1, mix: 0.5, xp: 0.02 };
const LEAN_XP: Record<Lean, number> = { gold: 0, mix: 0.5, xp: 1 };
/**
 * One hour of the party's gold as it really earns it while playing (economy.PLAY_GOLD of the old
 * chest-a-minute rate; the gold Haste doubles), at least the early-game floor. Until 2026-12-25 an
 * "hour" was the full chest-a-minute rate: three to four hours of real play.
 */
export const goldHour = (g: Game) => Math.max(rates(g).gold * 3600 * PLAY_GOLD, GOLD_OFFER_MIN_PER_HOUR);

/**
 * The pack grant for a tier: tier.days x tier.bonus units of need as XP and GOLD_HOURS hours of gold,
 * each times the pack's share (LEAN_XP, LEAN_GOLD), the gold capped at what the party can still use.
 */
export function packGrant(s: PackState, tier: Tier, lean: Lean = 'mix', ctx = packContext(s)): Bundle {
  const { day, need: n, cap } = ctx;
  const unit = Math.min(MAX_UNIT_DAYS, Math.max(1, days(n, day)));
  // The whole tier as XP (an XP pack) and as gold (a gold pack): the two are the same money.
  const xpTier = TIERS[tier].days * TIERS[tier].bonus * unit * Math.max(1, day.xp), goldTier = GOLD_HOURS[tier] * goldHour(s.game);
  let gold = goldTier * LEAN_GOLD[lean], xp = xpTier * LEAN_XP[lean];
  // Gold the Armory cannot use (beyond the gold already on hand) is paid as XP at the same price: a
  // gold pack bought at the caps is the XP pack of its size. XP is never cut (no level cap, not the
  // plateau): the pack grants its full stated amount (Todd 2026-12-11); only the engine bound could bind.
  const room = Math.max(0, cap.gold - Math.max(0, s.game.gold));
  if (gold > room) { xp += (gold - room) / goldTier * xpTier; gold = room; }
  if (xp > cap.xp) xp = cap.xp;
  return { xp: nice(xp), gold: nice(gold) };
}

/**
 * The pack that gets the shop's "Best value for your next quest" badge: the cheapest one whose amounts
 * cover the need (a bundle before a single pack of the same price). When none covers it, the pack with
 * the most of whichever side the need is mostly made of.
 */
export function bestPackFor(n: Bundle, day: Bundle, offers: { id: string; usd: number; bundle: boolean; xp: number; gold: number }[]) {
  const covers = offers.filter(o => o.xp >= n.xp && o.gold >= n.gold).sort((a, b) => a.usd - b.usd || Number(b.bundle) - Number(a.bundle));
  if (covers.length) return covers[0].id;
  const goldSide = n.gold / Math.max(1, day.gold) >= n.xp / Math.max(1, day.xp);
  return [...offers].sort((a, b) => goldSide ? b.gold - a.gold : b.xp - a.xp)[0]?.id ?? '';
}

/** What a gem -> gold offer pays (gems.ts GOLD_OFFERS), and which yardstick set the amount. */
export interface GoldOfferQuote {
  gold: number;
  /** income: hours x the live gold rate; boss: N boss fights; min: the early-game floor; cap: all the Armory can still use. */
  basis: 'income' | 'boss' | 'min' | 'cap';
  /** Live gold per hour and one boss fight's gold at the current level (for the card and the tests). */
  perHour: number;
  boss: number;
}

/**
 * Gem -> gold (Todd, 2026-12-10): the larger of `hours` of the party's gold income as it is really
 * earned (goldHour, the gold Haste doubles) and `bosses` boss fights at the current level, at least
 * GOLD_OFFER_MIN_PER_HOUR an hour, and never more than the Armory can still use beyond the gold on hand.
 * 0 when there is nothing left to buy.
 */
export function goldOffer(s: PackState, offer: { hours: number; bosses: number }, ctx = packContext(s)): GoldOfferQuote {
  const g = s.game, perHour = rates(g).gold * 3600 * PLAY_GOLD, boss = bossGold(g);
  const income = perHour * offer.hours, fights = boss * offer.bosses, floor = GOLD_OFFER_MIN_PER_HOUR * offer.hours;
  let gold = Math.max(income, fights, floor);
  let basis: GoldOfferQuote['basis'] = gold === income ? 'income' : gold === fights ? 'boss' : 'min';
  const room = Math.max(0, ctx.cap.gold - Math.max(0, g.gold));
  if (gold > room) { gold = room; basis = 'cap'; }
  return { gold: nice(gold), basis, perHour, boss };
}

/** The card line: "+12.4K gold (4 h of income, 48 boss fights)". */
export function goldOfferText(q: GoldOfferQuote, offer: { hours: number }) {
  if (q.gold <= 0) return 'Your Armory is at its caps: nothing to buy';
  const h = `${offer.hours} h of income`;
  const fights = Math.floor(q.gold / Math.max(1, q.boss));
  const why = q.basis === 'cap' ? 'all your Armory can still use' : `${h}, ${fights} boss fight${fights === 1 ? '' : 's'}`;
  return `+${format(q.gold)} gold (${why})`;
}

/** A frozen offer: shown on the button when the shop opens, applied exactly on purchase. */
export type PackQuote = IapQuote;

/** Freeze a pack for `id` (gear: time skip and starter bundle also hand over one item a tier under the cap). */
export function makeQuote(s: PackState, id: string, tier: Tier, lean: Lean, gear: boolean, now: number, ctx = packContext(s)): PackQuote {
  const b = packGrant(s, tier, lean, ctx);
  const q: PackQuote = { id, xp: b.xp, gold: b.gold, at: now };
  if (gear) {
    const g = s.game, t = Math.max(1, tierCap(g.level) - 1);
    let slot = -1;
    g.gear.forEach((r, i) => { if (r.tier < t && (slot < 0 || r.tier < g.gear[slot].tier)) slot = i; });
    if (slot >= 0) q.gear = { slot, tier: t };
  }
  return q;
}

/** True when the pack would give nothing (the party is at its caps). */
export const emptyQuote = (q: PackQuote) => q.xp <= 0 && q.gold <= 0 && !q.gear;

/** Apply a frozen quote exactly (into the pools: nothing is spent). Idempotency is the caller's (purchase token). */
export function applyQuote(g: Game, q: PackQuote): PurchaseGrant {
  const out: PurchaseGrant = { xp: Math.max(0, Math.floor(q.xp)), gold: Math.max(0, Math.floor(q.gold)), kills: 0, loot: [] };
  earnXp(g, out.xp, 'iap');
  earnGold(g, out.gold, 'iap');
  if (q.gear && g.gear[q.gear.slot]) out.loot.push({ ...q.gear, ...loot(g, q.gear.slot, q.gear.tier, true) });
  return out;
}
