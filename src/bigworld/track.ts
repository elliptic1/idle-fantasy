// Interior analytics stubs (design §2.10, §2.11): dungeon_enter, dungeon_clear, castle_visit, town_visit, npc_talk.
// Big World itself sends nothing. track() keeps the last 50 events in memory for QA, and forwards to a
// sink only if one is installed: the analytics module (branch `analytics`, src/analytics/) can call
// setTrackSink((name, props) => analytics.track(name, props)) after the merge.
export type TrackEvent = 'dungeon_enter' | 'dungeon_clear' | 'castle_visit' | 'town_visit' | 'npc_talk';
type Props = Record<string, string | number | boolean>;
export const tracked: { name: TrackEvent; props: Props; at: number }[] = [];
let sink: ((name: TrackEvent, props: Props) => void) | null = null;

export function setTrackSink(fn: ((name: TrackEvent, props: Props) => void) | null) { sink = fn; }

export function track(name: TrackEvent, props: Props = {}) {
  tracked.push({ name, props, at: Date.now() });
  if (tracked.length > 50) tracked.shift();
  try { sink?.(name, props); } catch (err) { console.error('track sink failed', err); }
}
