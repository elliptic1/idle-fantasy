import type { StatName } from './gamesConfig';

// Game-state snapshot for achievements, leaderboards and cloud-save progress.
//
// Deliberately tolerant: it reads the save object structurally (no imports from economy.ts) so it keeps
// working when fields are added, renamed or missing (e.g. after the Big World merge, where `region`
// becomes a generated region id and towns/shards/oceans appear). Anything it cannot derive from the
// save comes from event counters kept by the games module (gamesServices.onGameEvent).

export type Stats = Record<StatName, number>;
export interface Snapshot extends Stats { biomes: number[] }

/** Event-driven counters and visited biomes kept in the games module's own local state. */
export interface Counters { counters: Partial<Record<StatName, number>>; biomes: number[] }

/** Spell unlock levels per job (min level of the first spell). Matches src/content.ts SPELLS. */
const FIRST_SPELL_LEVEL = [3, 3, 3, 2];

type Loose = Record<string, any>;
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const arr = (v: unknown): any[] => (Array.isArray(v) ? v : []);

export function buildSnapshot(game: unknown, extra: Counters = { counters: {}, biomes: [] }): Snapshot {
  const g = (game && typeof game === 'object' ? game : {}) as Loose;
  const heroes = arr(g.heroes);
  const levels = heroes.map(h => num(h?.level));
  const gear = arr(g.gear);
  const unlocked = Number.isInteger(g.unlocked) ? (g.unlocked as number) : -1;
  const c = extra.counters;
  const biomes = new Set<number>(extra.biomes);
  // 1.0: regions 0..unlocked have all been reached and region index == biome index.
  for (let i = 0; i <= unlocked; i++) biomes.add(i);
  if (Number.isInteger(g.region) && unlocked >= 0) biomes.add(g.region);
  const spellsKnown = heroes.reduce((n, h) => n + (num(h?.level) >= (FIRST_SPELL_LEVEL[num(h?.job)] ?? 3) ? 1 : 0), 0);
  const stats: Stats = {
    totalKills: Math.max(num(g.totalKills), num(c.totalKills)),
    bossesDefeated: Math.max(unlocked, num(g.bossesDefeated), num(c.bossesDefeated), 0),
    towns: Math.max(num(c.towns), arr(g.journal?.towns).length, arr(g.world?.journal).filter(j => j?.kind === 'town' || j?.kind === 'port').length, num(g.towns)),
    maxHeroLevel: levels.length ? Math.max(...levels) : 0,
    partyLevel: levels.reduce((s, l) => s + l, 0),
    oceanCrossings: num(c.oceanCrossings),
    seaMonsterKills: num(c.seaMonsterKills),
    krakenKills: num(c.krakenKills),
    goldTotal: Math.max(num(g.goldTotal), 0),
    gearUpgraded: gear.filter(r => num(r?.level) > 1).length,
    retreats: num(c.retreats),
    offlineCollects: num(c.offlineCollects),
    shards: Math.max(num(c.shards), num(g.world?.shards), typeof g.shards === 'number' ? g.shards : arr(g.shards).length),
    spellsKnown,
    streakDays: num(c.streakDays),
    // 1.0: region number (1-based). Big World (save v4): `renown`, the highest danger level beaten
    // (economy.ts Game.renown), or an event counter / save field.
    farthest: Math.max(unlocked + 1, num(c.farthest), num(g.maxLevel), num(g.world?.maxLevel), Math.floor(num(g.renown)), 0),
  };
  return { ...stats, biomes: [...biomes].sort((x, y) => x - y) };
}

/**
 * Cloud-save progress metric: one monotonic (never decreasing during normal play) integer.
 *   progress = farthest * 1e10 + floor(log10(1 + lifetime XP + lifetime gold) * 1e8)
 * The region/danger reached dominates; lifetime earnings (always growing, log-scaled to stay well
 * inside Number.MAX_SAFE_INTEGER and Play's long progressValue) break ties within a region.
 */
export function progressMetric(game: unknown): number {
  const g = (game && typeof game === 'object' ? game : {}) as Loose;
  const farthest = buildSnapshot(g).farthest;
  const earned = Math.max(0, num(g.xpTotal)) + Math.max(0, num(g.goldTotal));
  return farthest * 1e10 + Math.floor(Math.log10(1 + earned) * 1e8);
}

/** The counts resolveSaves() (cloud.ts) compares, read from a save object. `modified` is the save's stamp. */
export function saveStats(game: unknown): { farthest: number; partyLevel: number; earned: number; modified: number } {
  const g = (game && typeof game === 'object' ? game : {}) as Loose;
  const s = buildSnapshot(g);
  return { farthest: s.farthest, partyLevel: s.partyLevel, earned: Math.max(0, num(g.xpTotal)) + Math.max(0, num(g.goldTotal)), modified: num(g.stamp) };
}

/** Transitions between two consecutive saves that count as game events (no hooks needed). */
export function detectTransitions(prev: unknown, cur: unknown): { retreat: boolean; offlineCollected: boolean } {
  const p = (prev && typeof prev === 'object' ? prev : null) as Loose | null;
  const c = (cur && typeof cur === 'object' ? cur : null) as Loose | null;
  if (!p || !c || p.seed !== c.seed) return { retreat: false, offlineCollected: false };
  // Guardian retreat (economy.ts bossRetreat): the gate drops from full back to 18 in the same region.
  const r = c.region;
  const retreat = Number.isInteger(r) && r === p.region && p.unlocked === c.unlocked &&
    num(arr(p.kills)[r]) >= 24 && num(arr(c.kills)[r]) < num(arr(p.kills)[r]);
  const offlineCollected = !!p.pending && !c.pending;
  return { retreat, offlineCollected };
}

/** Local calendar date (YYYY-MM-DD) for streaks. */
export function dayKey(ms: number) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Consecutive days ending with the most recent day in `days` (sorted or not). */
export function currentStreak(days: string[]): number {
  if (!days.length) return 0;
  const set = new Set(days);
  const last = [...set].sort().at(-1)!;
  const [y, m, d] = last.split('-').map(Number);
  let n = 0;
  for (let t = new Date(y, m - 1, d); set.has(dayKey(t.getTime())); t.setDate(t.getDate() - 1)) n++;
  return n;
}
