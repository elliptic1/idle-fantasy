// Volume guard: no event may flood GA. A rolling 60 s window caps all events (MAX_PER_MINUTE) and,
// optionally, each event name (catalog `perMinute`). Critical events (purchases, session_end, quest and
// tutorial milestones...) bypass the cap but still count toward it. Dropped events are counted per name
// and reported in session_end (events_dropped) and in the debug log. Pure; the clock is injected.

export const MAX_PER_MINUTE = 40;
const WINDOW_MS = 60_000;

export class RateLimiter {
  private times: number[] = [];
  private byName = new Map<string, number[]>();
  readonly dropped = new Map<string, number>();

  constructor(private readonly maxPerMinute = MAX_PER_MINUTE, private readonly now: () => number = Date.now) {}

  /** True if the event may be sent now (and records it); false = dropped (counted). */
  allow(name: string, opts: { critical?: boolean; perMinute?: number } = {}): boolean {
    const t = this.now();
    this.times = this.times.filter(x => t - x < WINDOW_MS);
    const mine = (this.byName.get(name) ?? []).filter(x => t - x < WINDOW_MS);
    if (!opts.critical) {
      const over = this.times.length >= this.maxPerMinute || (opts.perMinute !== undefined && mine.length >= opts.perMinute);
      if (over) {
        this.dropped.set(name, (this.dropped.get(name) ?? 0) + 1);
        this.byName.set(name, mine);
        return false;
      }
    }
    this.times.push(t);
    mine.push(t);
    this.byName.set(name, mine);
    return true;
  }

  /** Total drops since the last call; resets the counters (session_end reports it). */
  takeDropped(): number {
    let n = 0;
    for (const v of this.dropped.values()) n += v;
    this.dropped.clear();
    return n;
  }
}
