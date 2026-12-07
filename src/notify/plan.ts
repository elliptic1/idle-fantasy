// Local notifications for the main story (design §12.5): pure planning, no platform code.
// A forecast (forecast.ts: the same offline walk run ahead on a copy of the save) says when the
// party will reach a place, wait at a boss door, get stuck, or pass 25/50/75% of a leg; this file
// turns that into at most a few notifications, moved out of quiet hours (10pm-8am local by default)
// and collapsed so the player never gets a burst. Device-local only: no server, no push service.

export type ForecastKind = 'arrive' | 'boss' | 'stuck' | 'milestone';
export interface ForecastEvent { at: number; kind: ForecastKind; place: string; /** milestone: 0.25 / 0.5 / 0.75 */ pct?: number }
export interface NotifySettings { on: boolean; quietFrom: number; quietTo: number }
export const DEFAULT_NOTIFY: NotifySettings = { on: true, quietFrom: 22, quietTo: 8 };
export interface Planned { id: number; at: number; kind: ForecastKind; title: string; body: string }

/** Notification ids (stable, so a re-plan replaces rather than duplicates). */
export const NOTIFY_IDS = { arrive: 7101, boss: 7102, stuck: 7103, milestone: 7110 } as const;
export const ALL_NOTIFY_IDS = [7101, 7102, 7103, 7110, 7111, 7112];
/** Never more than this many pending at once. */
export const MAX_PLANNED = 4;
const PRIORITY: Record<ForecastKind, number> = { boss: 3, stuck: 2, arrive: 1, milestone: 0 };
const MIN = 60_000, HOUR = 3_600_000, DAY = 86_400_000;

/** Minutes east of UTC at a moment (device local time); injectable for tests. */
export type TzOffset = (ms: number) => number;
export const localOffset: TzOffset = ms => -new Date(ms).getTimezoneOffset();

/** Local hour (0-23, fractional) at a moment. */
export function localHour(ms: number, tz: TzOffset = localOffset) {
  const local = ms + tz(ms) * MIN;
  return ((local % DAY) + DAY) % DAY / HOUR;
}

/** Inside quiet hours [from, to) local, wrapping past midnight when from > to. */
export function isQuiet(ms: number, s: Pick<NotifySettings, 'quietFrom' | 'quietTo'>, tz: TzOffset = localOffset) {
  const h = localHour(ms, tz);
  return s.quietFrom > s.quietTo ? h >= s.quietFrom || h < s.quietTo : h >= s.quietFrom && h < s.quietTo;
}

/** The moment quiet hours end after `ms` (local quietTo:00), or `ms` itself when not quiet. */
export function afterQuiet(ms: number, s: Pick<NotifySettings, 'quietFrom' | 'quietTo'>, tz: TzOffset = localOffset) {
  if (!isQuiet(ms, s, tz)) return ms;
  const h = localHour(ms, tz);
  const wait = ((s.quietTo - h) + 24) % 24;
  // Re-anchor on the offset at the target moment (a DST change overnight moves the wall clock).
  const guess = ms + wait * HOUR;
  const drift = (tz(ms) - tz(guess)) * MIN;
  return Math.round(guess + drift);
}

function text(e: ForecastEvent): { title: string; body: string } {
  switch (e.kind) {
    case 'arrive': return { title: `Your party reached ${e.place}`, body: 'Open Idle Fantasy to see what they found on the way.' };
    case 'boss': return { title: `Boss awaits at ${e.place}`, body: 'Your party waits safely at the door. Bosses need you there.' };
    case 'stuck': return { title: `Your party is stuck near ${e.place}`, body: 'The lands ahead are too strong: upgrade heroes and gear to push on.' };
    case 'milestone': return { title: `${Math.round((e.pct ?? 0) * 100)}% of the way to ${e.place}`, body: 'The long road goes on. Check in to spend what they have earned.' };
  }
}

/**
 * Plan notifications from a forecast: off -> none; past events dropped; quiet hours pushed to the
 * morning; at one per moment (the most important), and the earliest MAX_PLANNED kept.
 */
export function planNotifications(events: ForecastEvent[], s: NotifySettings, now: number, tz: TzOffset = localOffset): Planned[] {
  if (!s.on) return [];
  const slots = new Map<number, Planned & { pri: number }>();
  for (const e of [...events].sort((a, b) => a.at - b.at)) {
    if (e.at <= now + MIN) continue;
    const at = afterQuiet(e.at, s, tz);
    const id = e.kind === 'milestone' ? NOTIFY_IDS.milestone + Math.max(0, Math.min(2, Math.round((e.pct ?? 0.25) * 4) - 1)) : NOTIFY_IDS[e.kind];
    const p = { id, at, kind: e.kind, ...text(e), pri: PRIORITY[e.kind] };
    // Several things in the same quarter hour (often the morning after quiet hours): keep the most important.
    const key = Math.floor(at / (15 * MIN));
    const cur = slots.get(key);
    if (!cur || p.pri > cur.pri) slots.set(key, p);
  }
  const out: Planned[] = [];
  const used = new Set<number>();
  for (const p of [...slots.values()].sort((a, b) => a.at - b.at)) {
    if (used.has(p.id)) continue;   // one of each id: the first one
    used.add(p.id);
    const { pri: _p, ...plain } = p;
    out.push(plain);
    if (out.length >= MAX_PLANNED) break;
  }
  return out;
}
