// Progress-scaled packs (Todd's IAP design, 2026-12-07): a purchase sells TIME SKIPPED. Each pack
// grants gold and XP in proportion to what the party needs right now, so a pack feels the same
// early (a few hundred) and late (millions). Pure: no DOM, no Capacitor, no network.
//
// unit (one "day" of a pack) = what the party needs next, at least a real day's income and at most
// 2.5 days of it:
//   need = the larger of (a) the gold + XP to reach the power of the current main-quest threat and
//   (b) one level for every hero plus one upgrade for every gear row;
//   a real day's income = a day away (tapered, capped like real time away) plus a 30-minute session.
// A tier grants tier.days x tier.bonus units, split between gold and XP toward the current
// bottleneck. Gold is never more than the party could spend before its caps (Armory tier cap, gear
// upgrade cap). XP has no such limit (Todd 2026-12-11): a pack is a sold product and always grants
// its full stated XP, wherever the party is and however far past its lands' plateau (there is no
// hero level cap; only the engine bound MAX_HERO_LEVEL, never reached). Gem-paid Hurry, a time skip,
// does stop at economy.plateauLevel (hurry.ts). The amounts are frozen into a quote when the
// shop opens and applied exactly on purchase (applyQuote), once per purchase token.
import {
  ACTIVE_BONUS, awayCap, bossGold, chestGold, format, effectiveSeconds, goldUnit, OFFLINE_CHESTS, levelCap, levelCost, loot, MAX_TIER, partyPower, rates,
  LIVE_XP_MULT, rowCap, tierCap, tierPrice, upgradeCost, earnGold, earnXp, type Game, type IapQuote, type PurchaseGrant,
} from '../economy';
import { GOLD_OFFER_MIN_PER_HOUR } from '../gems';

/** Pack sizes in days of need, smallest to largest, with mild volume bonuses. */
export const TIERS = [
  { days: 0.5, bonus: 1 },
  { days: 1, bonus: 1.1 },    // the hero pack: one full "log in and upgrade" cycle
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
  // Same as idleRewards for the away part (which also counts kills, so it is not called here).
  // 2026-12-10: the session earns live rewards (LIVE_XP_MULT x the idle rate), the day away is tapered.
  const r = rates(g), away = Math.min(effectiveSeconds(23.5 * 3600), awayCap(g)) + 1800 * LIVE_XP_MULT;
  // t423u: away time pays XP only; gold is the few chests the walk passes plus the session's chests.
  // Paid XP is sized by the rate before the level gap (economy.xpGap): a purchase never shrinks to 0.
  return { xp: r.xpRaw * away, gold: OFFLINE_CHESTS * chestGold(g) + r.gold * 1800 * ACTIVE_BONUS };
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
 * t423u (Todd): gold packs are sized in gear upgrades, not days of income: a $0.99 Gold Sack is
 * about one upgrade (a few hundred gold mid-game), the bigger packs scale with their price. A pack
 * that leans to XP (or a mix) carries the matching smaller share. One "upgrade" is the cheapest
 * thing the party can buy next (economy.goldUnit, the same yardstick chests use).
 */
export const GOLD_UPGRADES = [1, 3.3, 6, 12] as const;
const LEAN_GOLD: Record<Lean, number> = { gold: 1, mix: 0.6, xp: 0.25 };

/**
 * The pack grant for a tier: tier.days x tier.bonus units of need, split toward the bottleneck
 * (and the pack's lean), capped at what the party can still use.
 */
export function packGrant(s: PackState, tier: Tier, lean: Lean = 'mix', ctx = packContext(s)): Bundle {
  const { day, need: n, cap } = ctx;
  const dx = Math.max(1, day.xp), dg = Math.max(1, day.gold);
  const unit = Math.min(MAX_UNIT_DAYS, Math.max(1, days(n, day)));
  const total = TIERS[tier].days * TIERS[tier].bonus * unit;   // in days of income
  // Bottleneck: the share of the need (in days) that is gold.
  const ng = n.gold / dg, nx = n.xp / dx;
  let share = ng + nx > 0 ? Math.min(0.7, Math.max(0.3, ng / (ng + nx))) : 0.5;
  // Named packs always lean their way (at least 65/35), more so when that side is also the bottleneck.
  if (lean === 'gold') share = Math.min(0.85, Math.max(0.65, share + 0.2));
  if (lean === 'xp') share = Math.max(0.15, Math.min(0.35, share - 0.2));
  let gold = GOLD_UPGRADES[tier] * LEAN_GOLD[lean] * goldUnit(s.game), xp = total * (1 - share) * dx;
  // Gold the Armory cannot use moves to XP. XP is never cut (no level cap, not the plateau): the
  // pack grants its full stated amount (Todd 2026-12-11); only the engine bound could ever bind.
  if (gold > cap.gold) { xp += (gold - cap.gold) / dg * dx; gold = cap.gold; }
  if (xp > cap.xp) xp = cap.xp;
  return { xp: nice(xp), gold: nice(gold) };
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
 * Gem -> gold (Todd, 2026-12-10): the larger of `hours` of the party's live gold income (chests while
 * walking, the same rate Haste doubles) and `bosses` boss fights at the current level, at least
 * GOLD_OFFER_MIN_PER_HOUR an hour, and never more than the Armory can still use beyond the gold on hand.
 * 0 when there is nothing left to buy.
 */
export function goldOffer(s: PackState, offer: { hours: number; bosses: number }, ctx = packContext(s)): GoldOfferQuote {
  const g = s.game, perHour = rates(g).gold * 3600, boss = bossGold(g);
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
