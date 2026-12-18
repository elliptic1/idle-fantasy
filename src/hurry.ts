import { mountainLanding, rescueParty } from './bigworld/migrate';
// Hurry uses the offline walk for travel. Rewards are quoted separately so a party
// spending its savings and the skip together still has room to grow at the next stop.
import { danger, displayLevel, levelOf, planet } from './bigworld/gen';
import { angle, bearingTo, RADIUS, walk } from './bigworld/sphere';
import { landGapOf } from './bigworld/level-gap';
import { offlineWalk } from './bigworld/offline';
import { etaSeconds } from './bigworld/travel';
import { buyTiers, equipFound, levelAll, partyPower, stashed, upgradeBest, awayCap, chestGold, earnGold, earnXp, rates, xpToPlateau, partyLevel, type Game } from './economy';
import { gemCount, hurryOptions, spendGems, type HurryOption } from './gems';

/** At most one chest per rounded hour skipped, up to a day. */
export const HURRY_CHESTS = 24;
/** "Arrive now" walks up to this much longer than the ETA (the ETA is a terrain estimate). */
const ARRIVE_SLACK = 1.5;

export interface HurryQuote extends HurryOption {
  /** The journey this quote is for (a changed or finished journey voids it). */
  destId: string;
  dest: string;
  /** Seconds left on the journey when quoted. */
  eta: number;
  /** Exactly what applyHurry grants. */
  xp: number;
  gold: number;
  chests: number;
}

/** Seconds left on the current "Walk there" journey (0 without one). Same estimate as the HUD bar. */
export function hurryEta(g: Game) {
  const w = g.world, d = w?.dest;
  if (!w || !d || !Array.isArray(d.p)) return 0;
  return etaSeconds(g.seed, w.p, d.p, 12, partyLevel(g));
}

/** Estimate the landing for a partial skip along the same arc as the ETA. */
function landingDanger(g: Game, secs: number, eta: number) {
  const w = g.world, to = w?.dest?.p;
  if (!w || !to) return undefined;
  const p = secs >= eta ? to : walk(w.p, bearingTo(w.p, to), angle(w.p, to) * RADIUS * secs / eta).p;
  return danger(g.seed, p, planet(g.seed).spawn);
}

// A quote must never emit analytics for hypothetical purchases.
const silent = () => {};
/** Level all and Upgrade best on a private copy, with and without buying available tiers first.
 * The map rates 1..4 levels behind as Fair. Also check hero levels independently, since those
 * decide whether a wild encounter is walked past even when the party has poor equipment. */
function fits(g: Game, land: number, xp: number, gold: number) {
  const sim = { ...g, heroes: g.heroes.map(h => ({ ...h })), gear: g.gear.map(r => ({ ...r })),
    stash: g.stash?.slice(), xp: g.xp + xp, gold: g.gold + gold };
  const target = displayLevel(land) - 3;
  for (const i of stashed(sim)) equipFound(sim, i);
  if (levelOf(partyPower(sim)) > target) return false;
  levelAll(sim, silent);
  if (landGapOf(sim, land) > -1 || levelOf(partyPower(sim)) > target) return false;
  const shop = { ...sim, gear: sim.gear.map(r => ({ ...r })) };
  if (buyTiers(shop, silent)) {
    upgradeBest(shop, silent);
    if (levelOf(partyPower(shop)) > target) return false;
  }
  upgradeBest(sim, silent);
  return levelOf(partyPower(sim)) <= target;
}

/** Time and the departure plateau set the maximum. Reduce both currencies together until
 * spending the quote fits the destination. Repeated skips count all unspent rewards. */
export function hurryRewards(g: Game, secs: number, eta = hurryEta(g)) {
  const chests = Math.max(1, Math.min(HURRY_CHESTS, Math.round(secs / 3600)));
  const xp = Math.min(Math.floor(Math.min(Math.max(0, secs), awayCap(g)) * rates(g).xpRaw),
    Math.max(0, Math.floor(xpToPlateau(g) - g.xp)));
  const perChest = chestGold(g);
  const quote = (share: number) => {
    const n = Math.floor(chests * share);
    return { xp: Math.floor(xp * share), gold: n * perChest, chests: n };
  };
  const land = landingDanger(g, secs, eta);
  if (land === undefined || fits(g, land, xp, chests * perChest)) return quote(1);
  if (!fits(g, land, 0, 0)) return quote(0);
  let lo = 0, hi = 1;
  for (let i = 0; i < 12; i++) {
    const mid = (lo + hi) / 2, q = quote(mid);
    if (fits(g, land, q.xp, q.gold)) lo = mid;
    else hi = mid;
  }
  // Hero levels can hit their limit while equipment is still weak. Keep any
  // remaining whole chests that fit, so low gear can catch up independently.
  const reward = quote(lo);
  let max = chests;
  while (reward.chests < max) {
    const n = Math.ceil((reward.chests + max) / 2);
    if (fits(g, land, reward.xp, n * perChest)) reward.chests = n;
    else max = n - 1;
  }
  return { ...reward, gold: reward.chests * perChest };
}

/** The Hurry menu for the current journey, frozen (empty when there is none, or it is an hour or less). */
export function hurryQuotes(g: Game, eta = hurryEta(g)): HurryQuote[] {
  const d = g.world?.dest;
  if (!d) return [];
  return hurryOptions(eta).map(o => ({ ...o, destId: d.id, dest: d.name, eta, ...hurryRewards(g, o.secs, eta) }));
}

/** The confirm step's copy: the exact gem cost, the time saved and what the party gets. */
export function hurryConfirmText(q: HurryQuote, fmt: (n: number) => string, dh: (s: number) => string) {
  return {
    title: `${q.label}: ${q.gems} Purple Gems`,
    detail: q.kind === 'arrive'
      ? `The party arrives at ${q.dest} now, ${dh(q.eta)} early.`
      : `The party walks on ${dh(q.secs)} toward ${q.dest} (${dh(Math.max(0, q.eta - q.secs))} left after).`,
    gain: !q.xp && !q.gold ? 'Travel only. No bonus XP or gold for this area.' : `On the way: +${fmt(q.xp)} XP and +${fmt(q.gold)} gold (${q.chests} chest${q.chests === 1 ? '' : 's'}).`,
  };
}

export type HurryResult =
  | { ok: true; arrived: boolean; walked: number; found: string[]; xp: number; gold: number; gems: number }
  | { ok: false; reason: string; short?: number };

/**
 * Spend the quote's gems and skip the time: the party walks (on a copy first: nothing is spent if it
 * cannot get anywhere, or cannot reach the place for "Arrive now"), then the quoted XP and gold are
 * paid. Does not touch the live World: the caller resyncs it (world.resync()).
 */
export function applyHurry(g: Game, q: HurryQuote, now: number): HurryResult {
  const w = g.world, d = w?.dest;
  if (!w || !d || d.id !== q.destId) return { ok: false, reason: 'The journey has changed. Open Hurry again.' };
  if (w.inside) return { ok: false, reason: 'Head back outside first: Hurry works on the road.' };
  const have = gemCount(g);
  if (have < q.gems) return { ok: false, reason: `Hurry costs ${q.gems} Purple Gems. You have ${have}.`, short: q.gems - have };
  const c: Game = structuredClone(g), cw = c.world!;
  // "Arrive now" stops at the place even on a chained story walk (the next stop is set after).
  const then = q.kind === 'arrive' ? cw.dest!.then : undefined;
  if (then) delete cw.dest!.then;
  // Arrive now parks there (an area to explore: the roaming starts live, as on foot).
  const r = offlineWalk(c, q.kind === 'arrive' ? q.secs * ARRIVE_SLACK + 600 : q.secs, now, Infinity, { park: q.kind === 'arrive' });
  const arrived = r.arrived === q.dest || !!r.passed?.includes(q.dest);
  if (q.kind === 'arrive' && !arrived) return { ok: false, reason: r.halted ? `Not now: ${r.halted}.` : `The party cannot reach ${q.dest} yet.` };
  // A skip that runs into a wall (danger ahead) or gets nowhere is refused: no paying to stand still.
  if (!arrived && (r.halted || r.stuck || r.walked < 1)) return { ok: false, reason: r.halted ? `Not now: ${r.halted}. Grow stronger first.` : 'The party cannot get any further right now.' };
  // Validate the actual landing (including the normal resync correction) before charging.
  if (!arrived && cw.dest && !cw.flight && !cw.voyage) {
    rescueParty(c.seed, cw, true);
    const land = mountainLanding(c.seed, cw);
    if (!land) return { ok: false, reason: 'No safe ground to resume the journey here. Try again further along.' };
    if (land !== cw.p) {
      cw.p = land;
      cw.f = bearingTo(land, cw.dest.p);
      cw.pole = undefined;
    }
  }
  if (then?.length && arrived) {
    const [next, ...rest] = then;
    cw.dest = { ...next, ...(d.story ? { story: true } : {}), ...(rest.length ? { then: rest } : {}) };
  }
  if (!spendGems(g, q.gems, 'hurry')) return { ok: false, reason: 'Not enough Purple Gems.', short: q.gems - gemCount(g) };
  // Keep the save's world object (the live World and Explorer hold it): copy the walked state in.
  for (const k of Object.keys(w) as (keyof typeof w)[]) if (!(k in cw)) delete w[k];
  Object.assign(w, cw);
  g.hp = c.hp;
  if (c.vitals) g.vitals = c.vitals;   // KO and healing on the walk (vitals.ts)
  if (c.bag) g.bag = c.bag;
  g.level = c.level;
  earnXp(g, q.xp, 'hurry_route');
  earnGold(g, q.gold, 'hurry_route');
  return { ok: true, arrived, walked: r.walked, found: r.found, xp: q.xp, gold: q.gold, gems: q.gems };
}

// ---- "+ Get more gems" (Todd, 2026-12-10): the Hurry popup links straight to the gem packs ----------
/** The Hurry popup's shop button: its label, the sheet it opens (Purple Gems) and the section it scrolls to. */
export const HURRY_GET_GEMS = { label: '+ Get more gems', panel: 'gems', anchor: 'gem-packs' } as const;

/** Purple Gems still needed for a Hurry option (0 when it is affordable). */
export const hurryShort = (have: number, q: { gems: number }) => Math.max(0, q.gems - Math.max(0, have));

/** The small hint beside an option the player cannot afford ("Need 13 more"), or null when affordable. */
export function hurryNeedText(have: number, q: { gems: number }) {
  const n = hurryShort(have, q);
  return n ? `Need ${n} more` : null;
}

/**
 * What tapping a Hurry option does: an affordable one goes to the confirm step; an unaffordable one
 * spends nothing and points at "+ Get more gems" instead (the button is highlighted).
 */
export const hurryTap = (have: number, q: { gems: number }): 'confirm' | 'get-gems' => hurryShort(have, q) ? 'get-gems' : 'confirm';
