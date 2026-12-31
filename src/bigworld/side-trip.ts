// Side trips (Todd 2026-12-30: "a queue of destinations and if you tap a landmark, it'll just put it at the top of
// the queue ... after you go there, continue on with where you were going to go previously"). The walk a tapped place
// interrupts is kept whole in `dest.back` (a story chain, an area being explored, another tapped place with its own
// `back`), and taken up again on arrival, live and away.
import type { WorldSave } from './explore';
import { exploreDest } from './exploremode';
import type { V3 } from './sphere';

export type Dest = NonNullable<WorldSave['dest']>;
type Walk = Pick<WorldSave, 'dest' | 'explore'>;

/** The walk the party is on, as it is to be taken up again after a side trip. */
function currentWalk(w: Walk): Dest | undefined {
  const d = w.dest;
  if (!d) return undefined;
  if (exploreDest(d.id)) return !w.explore ? undefined : w.explore.done ? w.explore.after : { ...d, exploring: w.explore };
  // Ashore from the airship: the look round is over, the flight's own destination is what is left.
  if (d.stop) return d.stop.walk === undefined ? d.stop.onward : { id: d.id, name: d.name, p: d.p, back: d.stop.onward };
  return d;
}

/** Go to a tapped place first, then on with the current walk. A place already in the queue is skipped to, not added again. */
export function sideTrip(w: Walk, to: { id: string; name: string; p: V3 }) {
  const now = currentWalk(w);
  for (let b = now?.back; b; b = b.back) if (b.id === to.id) { w.explore = undefined; resume(w, b); return; }
  const back = now?.id === to.id ? now.back : now;
  w.explore = undefined;
  w.dest = { ...to, ...(back ? { back } : {}) };
}

function resume(w: Walk, b: Dest | undefined) {
  if (!b) { w.dest = undefined; return; }
  const { exploring, ...dest } = b;
  w.dest = dest;
  if (exploring) w.explore = exploring;
}

/** `d` is given up (no way to it, too dangerous): back to the walk it interrupted, or none. */
export const dropDest = (w: Walk, d: Dest) => resume(w, d.back);

/** `d` is reached: the chained walk's next place, else the walk it interrupted, else none. */
export function nextDest(w: Walk, d: Dest) {
  const [next, ...rest] = d.then ?? [];
  if (!next) { resume(w, d.back); return; }
  w.dest = { ...next, ...(d.story ? { story: true } : {}), ...(rest.length ? { then: rest } : {}), ...(d.back ? { back: d.back } : {}) };
}

/** Where the party goes after `d`, nearest first: "Brookmere", "exploring Ashen Reach". */
export function queued(d: Dest | null | undefined): string[] {
  const out: string[] = [];
  for (let b = d?.back; b; b = b.back) out.push(b.exploring ? `exploring ${b.exploring.name}` : b.name);
  return out;
}
