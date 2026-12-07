// Analytics stubs (design §2.10). Idle Fantasy collects no data: there is no network, no storage and
// no identifiers. track() only keeps the last 50 events in memory so QA can read them (window.__idle).
export type TrackEvent = 'dungeon_enter' | 'dungeon_clear' | 'castle_visit';
export const tracked: { name: TrackEvent; props: Record<string, string | number | boolean>; at: number }[] = [];

export function track(name: TrackEvent, props: Record<string, string | number | boolean> = {}) {
  tracked.push({ name, props, at: Date.now() });
  if (tracked.length > 50) tracked.shift();
}
