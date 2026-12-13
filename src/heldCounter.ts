// HeldCounter: a HUD number that lags behind the real total on purpose (Todd 2026-12-12).
//
// A chest's gold is granted at once (game.gold, saves, offline progress and purchases all use the
// real total), but the gold box at the top should only go up when the coins fly in and hit it. So
// each chest's amount is HELD here while its coins are on screen, and the HUD shows
//
//   shown = real - held        (held clamped to 0..real, so it never shows more than real or < 0)
//
// release(token) lets one chest's amount in when its own coins land (the box pulses), with a short
// count-up from the old number. Several chests can be in flight; each has its own token.
// Backstops so the display always settles to the real total: flush() (app backgrounded, reveals
// cancelled) and a per-hold timeout (an animation that never finishes, e.g. a stalled frame loop).
//
// Spending while coins are in flight: real drops, the held amount stays, so the HUD drops by the
// same amount (never inflated). If real falls below what is held, held is clamped to real (shown 0).

/** How long a count-up at the pulse takes (ms). */
export const COUNT_MS = 450;
/** A hold is let go on its own this long after it was last touched (ms): the never-finishes backstop. */
export const HOLD_TIMEOUT_MS = 8_000;

interface Hold { amount: number; until: number }

export class HeldCounter {
  private holds = new Map<number, Hold>();
  private next = 1;
  // Count-up: from `from` at time `at` toward the live target.
  private from = 0;
  private at = -Infinity;
  private last: number | null = null;

  constructor(private readonly countMs = COUNT_MS, private readonly timeoutMs = HOLD_TIMEOUT_MS) {}

  /** Hold `amount` out of the shown total until release(). Returns its token (0: nothing held). */
  hold(amount: number, now: number): number {
    if (!(amount > 0)) return 0;
    const id = this.next++;
    this.holds.set(id, { amount, until: now + this.timeoutMs });
    return id;
  }

  /** Restart a hold's timeout (its reveal just began after waiting in the queue). */
  touch(token: number, now: number) {
    const h = this.holds.get(token);
    if (h) h.until = now + this.timeoutMs;
  }

  /** The coins landed: let this hold in, counting up from what is shown now. Returns the amount. */
  release(token: number, now: number, real: number): number {
    const h = this.holds.get(token);
    if (!h) return 0;
    const before = this.shown(real, now);
    this.holds.delete(token);
    this.countFrom(before, now);
    return h.amount;
  }

  /** Let one hold in at once, no count-up (its reveal was cancelled). */
  drop(token: number) { this.holds.delete(token); }

  /** Let every hold in at once, no count-up (backgrounded, cancelled, skipped wholesale). */
  flush() {
    this.holds.clear();
    this.at = -Infinity;
  }

  /** Drop holds past their timeout (counting up, as if their coins had landed). */
  expire(now: number, real: number) {
    let before: number | null = null;
    for (const [id, h] of this.holds) {
      if (now < h.until) continue;
      if (before === null) before = this.shown(real, now);
      this.holds.delete(id);
    }
    if (before !== null) this.countFrom(before, now);
  }

  /** Total currently held back. */
  get pending(): number {
    let n = 0;
    for (const h of this.holds.values()) n += h.amount;
    return n;
  }

  get holding(): boolean { return this.holds.size > 0; }
  /** True while a count-up is running (the HUD should redraw every frame). */
  counting(now: number): boolean { return now - this.at < this.countMs; }

  /** The number the HUD shows: real minus held, easing up after a release. Never above `real`. */
  shown(real: number, now: number): number {
    const r = Math.max(0, real);
    const target = r - Math.min(r, this.pending);
    let v = target;
    const k = (now - this.at) / this.countMs;
    if (k < 1 && this.from < target) {
      const e = k <= 0 ? 0 : 1 - (1 - k) * (1 - k);   // ease out
      v = Math.floor(this.from + (target - this.from) * e);
    }
    v = Math.min(v, target);
    this.last = v;
    return v;
  }

  /** The last value shown() returned (null before the first call). */
  get lastShown() { return this.last; }

  private countFrom(before: number, now: number) {
    if (this.countMs <= 0) { this.at = -Infinity; return; }
    this.from = before;
    this.at = now;
  }
}
