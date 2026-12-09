// Purple Gems (t378u): the premium middle currency. Real money buys gems (IAP gem packs); gems buy
// conveniences: warps, a gem -> gold exchange, Haste, a Rally after a wipe, outfit dyes. Fights and
// quests pay gold only, apart from a one-time starter grant when warping unlocks and one gem per
// main-story chapter boss. Pure: no DOM, no Capacitor, no network.
import { IDLE_PACE } from './bigworld/pacing';
/** Days of walking at idle pace (same as bigworld/travel.ts daysFor, without its terrain imports). */
const daysFor = (tiles: number) => tiles / IDLE_PACE / 86400;

export interface GemState {
  /** Gems on hand (whole, >= 0). */
  n: number;
  /** The one-time starter grant has been paid. */
  starter?: boolean;
  /** Main quests (by number) whose chapter-boss gem has been paid. */
  bosses?: number[];
  /** Haste runs until this time (ms since epoch). */
  boost?: number;
  /** Outfit dye per hero slot (DYES index), null = the job's own colours. */
  dyes?: (number | null)[];
  /** Dyes bought, per hero slot (bit i = DYES[i] owned). */
  owned?: number[];
}

export const GEM_MAX = 1_000_000;
/** t423u (Todd): a new party starts with 3 (older saves get them when warping unlocks). */
export const STARTER_GEMS = 3;
export const BOSS_GEMS = 1;

/** Warp cost tiers by the walking time saved (days at idle pace): under 1 day, 1-3, 3-10, more. */
export const WARP_TIERS = [{ days: 1, gems: 3 }, { days: 3, gems: 6 }, { days: 10, gems: 10 }, { days: Infinity, gems: 15 }] as const;
export const warpGems = (tiles: number) => WARP_TIERS.find(t => daysFor(Math.max(0, tiles)) < t.days)!.gems;

/** Haste: 2x XP and gold for an hour of real time (live and away). */
export const HASTE = { gems: 30, ms: 3600_000, mult: 2 } as const;
/** Rally after a wipe: stand up where the party fell (or finish the camp rest) at full HP. */
export const RALLY_GEMS = 5;
/** Gem -> gold exchange: pack tiers (iap/packs.ts TIERS) with a gem price. */
// t423u: gems never turn into gold cheaply: 110 gems (more than a $0.99 Pouch) buy what a $0.99 Gold Sack does.
export const EXCHANGE = [{ id: 'gems.gold.half', tier: 0 as const, gems: 60, label: 'Half an upgrade of gold' }, { id: 'gems.gold.day', tier: 1 as const, gems: 110, label: 'One upgrade of gold' }];

/** Outfit dyes: main and accent colours (16-bit ramps are derived from these). */
export const DYES = [
  { name: 'Royal Violet', main: '#7a4ad8', accent: '#e0c050' },
  { name: 'Ember Red', main: '#c83a30', accent: '#f0d090' },
  { name: 'Forest Green', main: '#3a8a4a', accent: '#c8a060' },
  { name: 'Midnight', main: '#30406a', accent: '#a8c0e8' },
  { name: 'Rose Gold', main: '#d87890', accent: '#f8e0a0' },
  { name: 'Snow White', main: '#e8ecf4', accent: '#7a9ad8' },
] as const;
export const DYE_GEMS = 20;

const int = (v: unknown, lo: number, hi: number) => typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.floor(v))) : lo;

/** Repair whatever is stored (missing, damaged or from an older version) into a valid GemState. */
export function sanitizeGems(v: unknown): GemState {
  const s = v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {};
  const out: GemState = { n: int(s.n, 0, GEM_MAX) };
  if (s.starter === true) out.starter = true;
  if (Array.isArray(s.bosses)) {
    const b = [...new Set(s.bosses.filter(x => Number.isInteger(x) && (x as number) > 0 && (x as number) < 1000) as number[])];
    if (b.length) out.bosses = b.sort((a, c) => a - c);
  }
  if (typeof s.boost === 'number' && Number.isFinite(s.boost) && s.boost > 0) out.boost = s.boost;
  if (Array.isArray(s.dyes)) out.dyes = [0, 1, 2, 3].map(i => { const d = s.dyes as unknown[]; return Number.isInteger(d[i]) && (d[i] as number) >= 0 && (d[i] as number) < DYES.length ? d[i] as number : null; });
  if (Array.isArray(s.owned)) out.owned = [0, 1, 2, 3].map(i => int((s.owned as unknown[])[i], 0, (1 << DYES.length) - 1));
  return out;
}

interface HasGems { gems?: GemState }
export const gemsOf = (g: HasGems) => (g.gems ??= { n: 0 });
export const gemCount = (g: HasGems) => g.gems?.n ?? 0;

export function earnGems(g: HasGems, n: number) {
  const s = gemsOf(g);
  s.n = Math.min(GEM_MAX, s.n + Math.max(0, Math.floor(n)));
}
/** Spend gems if there are enough; false (and nothing changes) otherwise. */
export function spendGems(g: HasGems, n: number) {
  const s = gemsOf(g), c = Math.max(0, Math.floor(n));
  if (s.n < c) return false;
  s.n -= c;
  return true;
}

/** The one-time starter grant once warping unlocks (any town, port or castle visited). True when paid now. */
export function grantStarter(g: HasGems, warpUnlocked: boolean) {
  const s = gemsOf(g);
  if (s.starter || !warpUnlocked) return false;
  s.starter = true;
  earnGems(g, STARTER_GEMS);
  return true;
}
/** One gem for a main-story chapter boss (main quest n), once. True when paid now. */
export function grantBossGem(g: HasGems, quest: number) {
  const s = gemsOf(g);
  if (!Number.isInteger(quest) || quest <= 0 || s.bosses?.includes(quest)) return false;
  (s.bosses ??= []).push(quest);
  earnGems(g, BOSS_GEMS);
  return true;
}

// ---- Haste ----------------------------------------------------------------------------
export const hasteLeft = (g: HasGems, now: number) => Math.max(0, (g.gems?.boost ?? 0) - now);
export const hasteMult = (g: HasGems, now: number) => hasteLeft(g, now) > 0 ? HASTE.mult : 1;
/** Fraction of [from, to] (ms) covered by Haste: away rewards get (mult - 1) x this extra. */
export function hasteShare(g: HasGems, from: number, to: number) {
  const until = g.gems?.boost ?? 0;
  if (to <= from || until <= from) return 0;
  return Math.min(1, (Math.min(until, to) - from) / (to - from));
}
/** Buy an hour of Haste (extends a running one). */
export function buyHaste(g: HasGems, now: number) {
  if (!spendGems(g, HASTE.gems)) return false;
  const s = gemsOf(g);
  s.boost = Math.max(now, s.boost ?? 0) + HASTE.ms;
  return true;
}

// ---- dyes -----------------------------------------------------------------------------
export const dyeOf = (g: HasGems, hero: number) => g.gems?.dyes?.[hero] ?? null;
export const ownsDye = (g: HasGems, hero: number, dye: number) => ((g.gems?.owned?.[hero] ?? 0) >> dye & 1) === 1;
/** Wear dye `dye` on hero `hero` (null = own colours); buys it first if needed. */
export function setDye(g: HasGems, hero: number, dye: number | null) {
  if (hero < 0 || hero > 3) return false;
  const s = gemsOf(g);
  if (dye !== null) {
    if (!Number.isInteger(dye) || dye < 0 || dye >= DYES.length) return false;
    if (!ownsDye(g, hero, dye)) {
      if (!spendGems(g, DYE_GEMS)) return false;
      const o = s.owned ?? [0, 0, 0, 0];
      o[hero] |= 1 << dye;
      s.owned = o;
    }
  }
  const d = s.dyes ?? [null, null, null, null];
  d[hero] = dye;
  s.dyes = d;
  return true;
}
