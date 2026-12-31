// Travel forecast for local notifications (design §12.5): run the same offline walk the game settles
// on return, ahead of time on a copy of the save, an hour at a time, and note when the party will
// reach a stop, park at a boss door, get stuck, or pass 25/50/75% of the current leg. Recomputed
// on every open and every pause, so it always follows the latest upgrades and destination.
import type { Game } from '../economy';
import { offlineWalk } from '../bigworld/offline';
import { angle, RADIUS, type V3 } from '../bigworld/sphere';
import { LEG_MILESTONES } from '../bigworld/pacing';
import type { ForecastEvent } from './plan';

/** How far ahead to look, and the step. */
export const FORECAST_DAYS = 7;
const STEP = 3600;
/** No closer after this long: the party may be pacing along lands too strong for it, which an hour at a time does not show. */
const NO_GAIN = 12 * STEP;

/** Tiles left along the destination chain (current stop, then the rest in order). */
export function chainLeft(p: V3, d: NonNullable<NonNullable<Game['world']>['dest']>): number {
  let left = angle(p, d.p) * RADIUS, at = d.p;
  for (const s of d.then ?? []) { left += angle(at, s.p) * RADIUS; at = s.p; }
  if (d.back) left += chainLeft(at, d.back);   // the walk a side trip interrupted
  return left;
}

/**
 * Forecast events for a party left alone from `now`. Pure apart from the clock passed in: the
 * save is cloned, nothing on `g` changes. Empty when there is no destination (free roaming).
 */
export function forecast(g: Game, now: number, days = FORECAST_DAYS): ForecastEvent[] {
  const w0 = g.world;
  if (!w0?.dest) return [];
  const c: Game = JSON.parse(JSON.stringify(g));
  const w = c.world!;
  const out: ForecastEvent[] = [];
  // The leg the milestones measure: from here to the end of the chain (the boss door or the last stop).
  let end = w.dest!;
  while (end.back) end = end.back;
  const endName = (end.then?.at(-1) ?? end).name;
  const total = chainLeft(w.p, w.dest!);
  const milestones = total > 20_000 ? [...LEG_MILESTONES] : [];
  let stuck = false, best = total, bestAt = 0;
  for (let t = 0; t < days * 86400; t += STEP) {
    const at = now + (t + STEP) * 1000;
    const r = offlineWalk(c, STEP, now + t * 1000, Infinity, { coarse: true, approach: true });
    const d = w.dest;
    if (d && r.approachAfter !== undefined) {
      // Don't re-announce a stop the player is already walking into on resume.
      if (t + r.approachAfter < 1) break;
      // Keep short walks outside the planner's one-minute cutoff.
      const when = now + Math.max(61, Math.ceil(t + r.approachAfter)) * 1000;
      const boss = d.hold && !d.armory && !d.vehicle;
      out.push({ at: when, kind: boss ? 'boss' : 'arrive', place: d.name });
      break;
    }
    if (r.arrived) {
      // Parked at a boss door (a held destination) or at the end of the walk.
      if (d?.hold && d.name === r.arrived) { out.push({ at, kind: 'boss', place: r.arrived }); break; }
      out.push({ at, kind: 'arrive', place: r.arrived });
      if (!d || d.id.startsWith('explore:')) break;   // reached an area to explore: it roams there from now on
    }
    if (!d) break;
    const done = 1 - chainLeft(w.p, d) / Math.max(1, total);
    while (milestones.length && done >= milestones[0]) out.push({ at, kind: 'milestone', place: endName, pct: milestones.shift()! });
    if (!stuck && (r.stalled ?? 0) > STEP * 0.5) {
      stuck = true;
      out.push({ at, kind: 'stuck', place: r.stuck ?? d.name });
      // Without upgrades it stays stuck: nothing more to forecast.
      break;
    }
    const left = chainLeft(w.p, d);
    if (left < best - 500 || w.flight || w.voyage) { best = Math.min(best, left); bestAt = t; }
    else if (t - bestAt >= NO_GAIN) {
      const long = offlineWalk(c, NO_GAIN, at, Infinity, { coarse: true, approach: true });
      if ((long.stalled ?? 0) > NO_GAIN * 0.5) { out.push({ at, kind: 'stuck', place: long.stuck ?? d.name }); break; }
      t += NO_GAIN; bestAt = t;
      if (!w.dest) break;
    }
    if (d.hold && angle(w.p, d.p) * RADIUS < 5) { out.push({ at, kind: 'boss', place: d.name }); break; }
  }
  return out;
}
