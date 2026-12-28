// This visit's walk through a town (like castle-gen.ts castleTour): from the map's canonical list of stops
// (every venue, feature and person worth talking to), choose the ones for THIS visit and put them in a
// sensible walking order. New places first; what a story is waiting on before that; the armory first of all
// in an armory town; old favourites only when there is time. The whole walk (out, the stops, back to the
// gate) is planned to fit the visit's time budget, so the party is never caught at the far end of a city when its
// time runs out. A town with a lot still to see gets a long stay instead (Todd 2026-12-28): all of it in one go,
// then a night at the inn. Pure and seeded.
import { ihash } from './noise';
import { hashId, type Cell, type Floor, type Stop, type TownTier } from './interior';
import type { TownRec } from './town-life';
import { reachMap, stepsFrom, stopSeen, storyCast, storyWants } from './town-venues';

/** How long an idle visit may run, by size (seconds): the low end once everything is seen, more while there are new places. */
export const TOUR_BUDGET: Record<TownTier, [number, number]> = { hamlet: [55, 70], town: [70, 95], city: [85, 112] };
/** The leader's walking speed inside (tiles a second: world.ts IN_SPEED). */
export const TOUR_SPEED = 4;
/** Seconds the party stands at a stop of each kind (world.ts sets the same waits). */
export const DWELL: Partial<Record<Stop['kind'], number>> = {
  talk: 3.4, venue: 5.5, feature: 4.6, inn: 3.8, shop: 3.2, smith: 3.4, merchant: 3.2, church: 2.6, sage: 3.2, board: 3.2, hidden: 1, activity: 12.5, rare: 6.2,
};
/** At least this many places not seen yet: the party stays until it has seen them all. */
export const STAY_MIN = 6;
/** Seconds asleep at the inn, the last stop of a long stay. */
export const NIGHT_SECS = 14;
/** People chatted with on one visit, by size; a town's shows are at most two a visit. */
const TALKS: Record<TownTier, number> = { hamlet: 2, town: 3, city: 4 };
const SHOWS = 2;
/** Story steps (the key's keeper, flowers for the grave...) a visit goes out of its way for. */
const STORY_STOPS = 2;

/** A stop that is not on the map itself: a mini-activity, the rare merchant, the hooded stranger. */
export interface TourExtra {
  stop: Stop; dwell: number;
  /** 3: go there whatever else (the rare merchant); 2.5: before new places (today's shows); 2: as good as a new place; 0: only if there is time. */
  rank: number;
}
export interface TourInput {
  rec: TownRec; seed: number; town: string; day: number;
  /** Monsters slain (for the guild's bounty). */
  kills?: number;
  /** An armory town: its smith is the first stop. */
  armory?: boolean;
  /** A quest visit: the World walks the quest's people itself; the tour is only the armory (if any) and the way out. */
  questOnly?: boolean;
  extras?: TourExtra[];
  /** Changes which old favourites are revisited (per visit). */
  salt?: number;
  /** Where the walk starts (default: the gate). */
  from?: Cell;
  /** Never a long stay (a brand-new party's first stroll). */
  short?: boolean;
}
export interface Tour {
  stops: Stop[];
  /** The visit's time budget, and the planned length of this walk (seconds). */
  budget: number; est: number;
  /** New places on this walk, and new places left for later visits. */
  fresh: number; left: number;
  /** A long stay: everything new is on the walk, and the inn (if there is one) comes last, for the night. */
  stay: boolean;
}

interface Cand { stop: Stop; stand: Cell; dwell: number; rank: number; fresh: boolean; d?: Int16Array }

/** Where the leader stands for a stop: on it, or (a person, a counter) on the open cell beside it nearest the gate. */
function standOf(f: Floor, reach: Int16Array, c: Cell): Cell | null {
  if (c.x < 0 || c.y < 0 || c.x >= f.w || c.y >= f.h) return null;
  if (reach[c.y * f.w + c.x] >= 0) return c;
  let best: Cell | null = null, bd = Infinity;
  for (const [dx, dy] of [[0, 1], [1, 0], [-1, 0], [0, -1]]) {
    const x = c.x + dx, y = c.y + dy;
    if (x < 0 || y < 0 || x >= f.w || y >= f.h) continue;
    const d = reach[y * f.w + x];
    if (d >= 0 && d < bd) { bd = d; best = { x, y }; }
  }
  return best;
}

export function townTour(f: Floor, inp: TourInput): Tour {
  const tier = f.tier ?? 'town', [lo, hi] = TOUR_BUDGET[tier];
  const exit: Stop = f.stops.find(s => s.kind === 'exit') ?? { at: f.start, kind: 'exit' };
  const reach = reachMap(f);
  const h = ihash(inp.seed ^ 0x70c2, hashId(inp.town), inp.day * 31 + (inp.salt ?? 0));
  const wants = storyWants(f, { seed: inp.seed, town: inp.town, day: inp.day, kills: inp.kills ?? 0, rec: inp.rec });
  const cands: Cand[] = [], spare: Cand[] = [];
  const all = f.stops.filter(s => s.kind !== 'exit');
  const seenN = all.filter(s => stopSeen(f, inp.rec, s) && s.kind !== 'hidden' && s.kind !== 'board' && s.kind !== 'inn').length;
  // Old favourites: about five of them a visit, a different handful each time.
  const keep = Math.max(15, Math.min(100, Math.round(500 / Math.max(1, seenN))));
  // A story's next step: one stop for each need (the flower seller nearest the gate, not all of them), and two
  // needs a visit at most: a town with fifty places unseen is not a round of errands.
  const needs = new Map<string, { k: number; d: number }>();
  all.forEach((stop, k) => {
    const n = wants(stop), stand = n ? standOf(f, reach, stop.at) : null;
    if (!n || !stand) return;
    const d = reach[stand.y * f.w + stand.x], had = needs.get(n);
    if (!had || d < had.d) needs.set(n, { k, d });
  });
  const service = { inn: false, sage: false };
  const story = new Set([...needs.values()].sort((a, b) => a.d - b.d).slice(0, STORY_STOPS).map(o => o.k));
  all.forEach((stop, k) => {
    const stand = standOf(f, reach, stop.at);
    if (!stand) return;
    const fresh = !stopSeen(f, inp.rec, stop);
    let rank = fresh ? 2 : 0;
    if (inp.armory && stop.kind === 'smith') rank = 5;
    else if (story.has(k)) rank = 3;
    // What a visit is for comes before sightseeing, every time: a bed at the inn (the first one), and the
    // library on a day its shelves have something new.
    else if (stop.kind === 'inn' && !service.inn) { service.inn = true; rank = 2.5; }
    else if (stop.kind === 'sage' && !service.sage && inp.rec.bk !== inp.day) { service.sage = true; rank = 2.5; }
    else if (!fresh) {
      if (stop.kind === 'hidden' || stop.kind === 'inn') rank = 1;
      else if (stop.kind === 'board') rank = ihash(h, k, 5) % 2 ? 1 : -1;
      else if (ihash(h, k, 7) % 100 >= keep) rank = -1;
    }
    (rank < 0 ? spare : cands).push({ stop, stand, dwell: DWELL[stop.kind] ?? 3, rank, fresh });
  });
  for (const e of inp.extras ?? []) {
    const stand = standOf(f, reach, e.stop.at);
    if (stand) cands.push({ stop: e.stop, stand, dwell: e.dwell, rank: e.rank, fresh: false });
  }
  const unseen = cands.filter(c => c.fresh).length;
  const stay = !inp.questOnly && !inp.short && unseen >= STAY_MIN;
  const budget = stay ? Infinity : inp.questOnly ? lo : Math.max(lo, Math.min(hi, lo + 5 * unseen));
  const begin = inp.from ? stepsFrom(f, inp.from) : reach;
  const at = (c: Cand | null, to: Cell) => { const d = c ? (c.d ??= stepsFrom(f, c.stand)) : begin, v = d[to.y * f.w + to.x]; return v < 0 ? 999 : v; };
  const leg = (a: Cand | null, b: Cand | null) => at(a, b ? b.stand : f.start) / TOUR_SPEED;
  const route: Cand[] = [];
  let fixed = 0;
  const smith = cands.find(c => c.rank === 5);
  if (smith) { route.push(smith); fixed = 1; }
  const night = stay ? cands.find(c => c.stop.kind === 'inn' && c.rank === 2.5) : undefined;
  if (night) { night.dwell = NIGHT_SECS; route.push(night); }
  const length = (r: Cand[]) => { let t = 0; for (let i = 0; i <= r.length; i++) t += leg(r[i - 1] ?? null, r[i] ?? null) + (r[i]?.dwell ?? 0); return t; };
  let est = length(route);
  if (!inp.questOnly) {
    const count = (kind: Stop['kind']) => route.filter(c => c.stop.kind === kind).length;
    const sameKind = (c: Cand) => c.stop.kind !== 'feature' ? 0 : route.filter(r => r.stop.kind === 'feature' && f.features?.[r.stop.feature!]?.kind === f.features?.[c.stop.feature!]?.kind).length;
    const full = (c: Cand) => !stay && ((c.stop.kind === 'talk' && c.rank < 3 && count('talk') >= TALKS[tier]) || (c.stop.kind === 'activity' && count('activity') >= SHOWS) || (c.rank < 3 && sameKind(c) >= 2));
    for (const rank of stay ? [3, 2.5, 2, 1] : [3, 2.5, 2, 1, 0]) {
      const pool = cands.filter(c => c.rank === rank && !route.includes(c));
      while (pool.length) {
        // Cheapest insertion: the stop and the place in the walk that add the least time.
        let bc = -1, bp = 0, bd = Infinity;
        for (let k = 0; k < pool.length; k++) {
          const c = pool[k];
          if (full(c)) continue;
          for (let p = fixed; p <= route.length - (night ? 1 : 0); p++) {
            const a = route[p - 1] ?? null, b = route[p] ?? null;
            const add = leg(a, c) + c.dwell + leg(c, b) - leg(a, b);
            if (add < bd) { bd = add; bc = k; bp = p; }
          }
        }
        // What a story is waiting on may run a little over; nothing else may.
        if (bc < 0 || est + bd > budget + (rank === 3 ? 10 : 0)) break;
        route.splice(bp, 0, pool[bc]);
        pool.splice(bc, 1);
        est += bd;
      }
    }
    // An errand is run there and back in one go: the shop that asked comes before the one that has the parcel,
    // and is called at again afterwards (when the walk has room for it).
    const er = storyCast(f, inp.seed, inp.town).errand, w = inp.rec.st?.w ?? 0, wd = inp.rec.st?.wd ?? 0;
    if (er && (w === 0 || w === 1 || (w >= 3 && inp.day - wd >= 3))) {
      const from = [...cands, ...spare].find(c => c.stop.kind === 'venue' && c.stop.building === er.fromB), to = route.find(c => c.stop.kind === 'venue' && c.stop.building === er.toB);
      if (from && to) {
        const before = route.slice();
        let fi = route.indexOf(from), ti = route.indexOf(to);
        if (w !== 1 && fi > ti && fi >= fixed && ti >= fixed) { route[fi] = to; route[ti] = from; [fi, ti] = [ti, fi]; }
        if (w === 1 || fi >= 0) {
          const again = [...route.slice(0, ti + 1), { ...from, dwell: 4.5 }, ...route.slice(ti + 1)], t2 = length(again);
          if (t2 <= budget + 12) { route.splice(0, route.length, ...again); est = t2; } else est = length(route);
        }
        // The swap may have made the walk longer: the last ordinary stops wait for another day; if that is not
        // enough the errand is run as the walk happens to pass (as it was).
        for (let i = route.length - 1; i >= fixed && est > budget + 10; i--) {
          if (route[i].rank >= 3 || route[i].stop === from.stop || route[i].stop === to.stop) continue;
          route.splice(i, 1); est = length(route);
        }
        if (est > budget + 12) { route.splice(0, route.length, ...before); est = length(route); }
      }
    }
  }
  const stops = [...route.map(c => c.stop), exit];
  const on = new Set(route.map(c => c.stop));
  return { stops, stay, budget: stay ? Math.ceil(est) : budget, est: Math.round(est * 10) / 10, fresh: route.filter(c => c.fresh).length, left: cands.filter(c => c.fresh && !on.has(c.stop)).length };
}
