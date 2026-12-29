// On-screen notices (toasts): one at a time, a short queue behind it. t379u (Todd: a "walk there
// was cancelled" toast stayed up for a really long time and could not be closed): every notice
// times out on its own (2.5 s, 4.2 s for loot and other toned ones), closes on a tap, and the same
// notice is never stacked or repeated within a few seconds, however often its event fires.
// Pure: no DOM (main.ts draws it).

export interface NoticeLike { title: string; detail: string; tone?: string; gear?: number; tap?: boolean; /** Comes from the world (a discovery, a level-up), not from a tap in a panel: waits behind an open panel. */ world?: boolean; /** The only answer to a tap (a note to the developer): shown even when it repeats the last one. */ always?: boolean }

export const NOTICE_MS = 2500;
export const NOTICE_LONG_MS = 3000;   // Todd 2026-12-12: notices retract after about 2.5-3 s
/** A newer notice waits until the current one has been up at least this long. */
export const NOTICE_MIN_MS = 1200;
/** The same notice (title + detail) is not shown again within this long of its last showing. */
export const NOTICE_REPEAT_MS = 4000;
export const QUEUE_MAX = 4;

const keyOf = (n: NoticeLike) => `${n.title}\u0000${n.detail}`;
export const noticeMs = (n: NoticeLike) => n.gear !== undefined || n.tone ? NOTICE_LONG_MS : NOTICE_MS;

export class NoticeQueue<N extends NoticeLike = NoticeLike> {
  current: N | null = null;
  /** When the current notice goes away (ms, same clock as the calls). */
  until = 0;
  private shownAt = 0;
  private frozenAt: number | null = null;
  readonly queue: N[] = [];
  private recent = new Map<string, number>();
  /** World notices waiting behind an open panel (the newest QUEUE_MAX). */
  private behind: N[] = [];
  private covered = false;

  /** Offer a notice. Returns it when it should be drawn now; null when it waits or is a repeat. */
  push(n: N, now: number): N | null {
    const k = keyOf(n);
    if (this.covered && n.world) { this.park(n); return null; }
    if (n.always && this.current && keyOf(this.current) === k) return this.show(n, now);
    if (this.current && keyOf(this.current) === k) return null;
    if (this.queue.some(q => keyOf(q) === k)) return null;
    const last = this.recent.get(k);
    if (!n.always && last !== undefined && now - last < NOTICE_REPEAT_MS) return null;
    if (this.current && now < this.until && now - this.shownAt < NOTICE_MIN_MS) {
      if (this.queue.length >= QUEUE_MAX) this.queue.shift();
      this.queue.push(n);
      return null;
    }
    return this.show(n, now);
  }

  private park(n: N) {
    if (this.behind.some(q => keyOf(q) === keyOf(n))) return;
    if (this.behind.length >= QUEUE_MAX) this.behind.shift();
    this.behind.push(n);
  }

  /**
   * A panel opened over the world (on) or closed again. World notices wait behind it and show once it
   * closes; replies to the panel's own buttons still show. Returns true when the notice on screen was a
   * world one and must be hidden now (it comes back later only if it had barely been seen).
   */
  cover(on: boolean, now: number): boolean {
    if (on === this.covered) return false;
    this.covered = on;
    if (!on) { this.queue.push(...this.behind.splice(0)); this.queue.splice(0, this.queue.length - QUEUE_MAX); return false; }
    const cur = this.current?.world ? this.current : null;
    if (cur) {
      if (now - this.shownAt < NOTICE_MIN_MS) this.park(cur);
      this.current = null;
    }
    for (const q of this.queue.splice(0)) if (q.world) this.park(q); else this.queue.push(q);
    return !!cur;
  }

  private show(n: N, now: number) {
    this.current = n;
    this.shownAt = now;
    this.until = now + noticeMs(n);
    if (this.frozenAt !== null) this.frozenAt = now;   // time frozen before it came is not its own
    this.recent.set(keyOf(n), now);
    if (this.recent.size > 32) for (const [k, t] of this.recent) if (now - t >= NOTICE_REPEAT_MS) this.recent.delete(k);
    return n;
  }

  /**
   * Advance the clock. Returns 'hide' when the notice should be hidden (nothing waiting), the next
   * notice when one takes its place, or null when nothing changes.
   */
  tick(now: number): N | 'hide' | null {
    this.frozenAt = null;
    if (this.current && now < this.until) return null;
    const next = this.queue.shift();
    if (next) return this.show(next, now);
    if (!this.current) return null;
    this.current = null;
    return 'hide';
  }

  /**
   * The screen is covered (a title, cutscene or modal window hides the toasts): stop the clock, so
   * the current notice keeps its remaining time and nothing expires unseen. Call on every tick
   * while covered; the next tick() resumes.
   */
  freeze(now: number) {
    if (this.current && this.frozenAt !== null) { const dt = Math.max(0, now - this.frozenAt); this.until += dt; this.shownAt += dt; }
    this.frozenAt = now;
  }

  /** A tap on the notice: close it now (the next one, if any, shows on the following tick). */
  dismiss(now: number) {
    if (this.current) this.until = Math.min(this.until, now);
    return this.tick(now);
  }
}
