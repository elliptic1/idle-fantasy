import { mountainLanding, rescueParty } from './bigworld/migrate';
// Hurry uses the offline walk for travel. Rewards are quoted separately so a party
// spending its savings and the skip together still has room to grow at the next stop.
import { danger, planet } from './bigworld/gen';
import { angle, bearingTo, RADIUS, walk } from './bigworld/sphere';
import { EXPLORE_GO, exploreDest } from './bigworld/exploremode';
import { nextDest } from './bigworld/side-trip';
import { offlineWalk } from './bigworld/offline';
import { airshipEta, etaSeconds, roadPace } from './bigworld/travel';
import { travelRewards, awayCap, awayXp, chestGold, earnGold, earnXp, encounterLevel, partyPower, waitXp, xpToPlateau, partyLevel, type Game } from './economy';
import { gemCount, hurryOptions, spendGems, type HurryOption } from './gems';

/** At most one chest per rounded hour skipped, up to a day. */
export const HURRY_CHESTS = 24;
/** "Arrive now" walks up to this much longer than the ETA (the ETA is a terrain estimate). */
const ARRIVE_SLACK = 1.5;

/** How much further than its ETA a party may get in the same time. */
const WALK_AHEAD = 1.25;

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
  const level = partyLevel(g);
  return (airshipEta(g.seed, w.p, d.p, w.flight, 12, level) ?? etaSeconds(g.seed, w.p, d.p, 12, level)) / roadPace(d);
}

/** Estimate the landing for a partial skip along the same arc as the ETA. */
function landingDanger(g: Game, secs: number, eta: number) {
  const w = g.world, to = w?.dest?.p;
  if (!w || !to) return undefined;
  const p = secs >= eta ? to : walk(w.p, bearingTo(w.p, to), angle(w.p, to) * RADIUS * secs / eta).p;
  return danger(g.seed, p, planet(g.seed).spawn);
}

/** Time and the departure plateau set the maximum. Reduce both currencies together until
 * spending the quote fits the destination; the XP is never less than the same time away pays (waitXp). Repeated skips count all unspent rewards.
 * An hour pays what an hour of real time away does (economy.awayXp, Todd 2026-12-28), and like it for the lands reached. */
export function hurryRewards(g: Game, secs: number, eta = hurryEta(g)) {
  const chests = Math.max(1, Math.min(HURRY_CHESTS, Math.round(secs / 3600)));
  const land = landingDanger(g, secs, eta);
  const perSec = Math.max(awayXp(g), land === undefined ? 0 : awayXp(g, encounterLevel(land, partyPower(g))));
  const xp = Math.min(Math.floor(Math.min(Math.max(0, secs), awayCap(g)) * perSec),
    Math.floor(xpToPlateau(g)));
  const perChest = chestGold(g);
  const reward = travelRewards(g, land, xp, chests, perChest);
  const paid = { xp: reward.xp, gold: reward.units * perChest, chests: reward.units };
  if (land === undefined) return paid;
  // Never less than walking there for free pays (a party its journey has little left to teach gets a trickle either way).
  // The walk often gets further than the ETA says, so the lands a little further on count too when they are harder.
  const far = Math.max(land, landingDanger(g, Math.min(eta, secs * WALK_AHEAD), eta) ?? land);
  // Time away on a trip to explore has no limit from where it ends (economy.settleAbsence).
  const goal = exploreDest(g.world?.dest?.id) ? undefined : landingDanger(g, eta, eta);
  return { ...paid, xp: Math.max(paid.xp, waitXp(g, secs, far, goal)) };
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
      ? q.destId === EXPLORE_GO ? `The party arrives at ${q.dest} now, ${dh(q.eta)} early.`
        : `The party arrives just outside ${q.dest} now, ${dh(q.eta)} early, and walks in.`
      : `The party walks on ${dh(q.secs)} toward ${q.dest} (${dh(Math.max(0, q.eta - q.secs))} left after).`,
    gain: !q.xp && !q.gold ? 'Travel only. No bonus XP or gold for this area.' : `On the way: +${fmt(q.xp)} XP${q.gold ? ` and +${fmt(q.gold)} gold (${q.chests} chest${q.chests === 1 ? '' : 's'})` : ''}.`,
  };
}

export type HurryResult =
  | { ok: true; arrived: boolean; /** Arrived, but waiting ~30 s of walking outside: live play walks in. */ outside: boolean; walked: number; found: string[]; xp: number; gold: number; gems: number }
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
  const { then, back } = q.kind === 'arrive' ? cw.dest! : {};
  if (q.kind === 'arrive') { delete cw.dest!.then; delete cw.dest!.back; }
  // The party stops ~30 s of walking outside the place, so you see it as you walk up (Todd 2026-12-27);
  // an area to explore has nothing to walk up to: it parks there and the roaming starts live, as on foot.
  const r = offlineWalk(c, q.kind === 'arrive' ? q.secs * ARRIVE_SLACK + 600 : q.secs, now, Infinity, { park: q.kind === 'arrive', approach: true });
  const outside = r.approachAfter !== undefined && cw.dest?.id === q.destId;
  const arrived = outside || r.arrived === q.dest || !!r.passed?.includes(q.dest);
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
  if (then?.length || back) {
    if (outside) Object.assign(cw.dest!, then ? { then } : {}, back ? { back } : {});   // the live arrival sets the next stop
    else nextDest(cw, { ...d, then, back });   // ("Arrive now" got there, or it was refused above)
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
  return { ok: true, arrived, outside, walked: r.walked, found: r.found, xp: q.xp, gold: q.gold, gems: q.gems };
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
