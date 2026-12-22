// Splash timing (t420u, Todd: "I would like to see that every time I go back to the app for at
// least one second"). Pure, so tests pin the rules:
//  - the title splash shows on every cold launch, and on a resume after more than 5 minutes away;
//  - it never leaves on its own: it says "Tap to ..." and waits for a real tap by the player
//    (Todd: "it says tap to start, but then it immediately goes to the next thing. So I want it to
//    wait until you actually tap"). It used to fade out by itself after 2.2 s for returning players;
//  - a tap only counts once the splash is armed: at least SPLASH_MIN_MS on screen, then
//    SPLASH_ARM_MS more, and again SPLASH_ARM_MS after the page comes back into view. It must be a
//    pointerdown AND its pointerup on the splash, both after arming, so the touch that reopened the
//    app (or any touch that began before the splash could be tapped) never starts the game;
//  - only after that tap does the "While you were away" summary show (src/main.ts);
//  - the title music plays from the first frame, before any tap (src/titleMusic.ts).

/** Minimum time on screen before the splash can be tapped at all. */
export const SPLASH_MIN_MS = 1000;
/** Taps are ignored for this long after the splash becomes tappable (or comes back into view). */
export const SPLASH_ARM_MS = 300;
/** Coming back after more than this long away shows the splash again. */
export const RESUME_SPLASH_AFTER_MS = 5 * 60_000;

/** Show the splash again on resume? (hiddenAt = when the app went to the background.) */
export function splashOnResume(hiddenAt: number | null, now: number): boolean {
  return hiddenAt !== null && now - hiddenAt > RESUME_SPLASH_AFTER_MS;
}

/** Is the splash tappable yet (the earliest moment, before the arm delay)? */
export const splashSkippable = (shownMs: number) => shownMs >= SPLASH_MIN_MS;

/**
 * The splash's tap gate. Time only arms it; nothing but a genuine tap (pointerdown then pointerup
 * of the same pointer, both after arming) or a fresh Enter/Space key passes it. Times are
 * performance.now() milliseconds.
 */
export class SplashGate {
  private readonly minAt: number;
  private armAt: number;
  private downId: number | null = null;
  private visible: boolean;
  passed = false;

  /** shownAt: when the title picture went up; now: when taps can first be heard (later on a cold start). */
  constructor(shownAt: number, visible = true, now = shownAt) {
    this.visible = visible;
    this.armAt = visible ? Math.max(shownAt + SPLASH_MIN_MS, now) + SPLASH_ARM_MS : Infinity;
    this.minAt = shownAt + SPLASH_MIN_MS;
  }

  /** Taps count from now on (the "Tap to ..." prompt shows from this moment). */
  armed(now: number): boolean {
    return this.visible && now >= this.armAt;
  }

  /** The page went to the background: nothing counts until it is back and re-armed. */
  hide(): void {
    this.visible = false;
    this.armAt = Infinity;
    this.downId = null;
  }

  /** The page is visible again: arm SPLASH_ARM_MS from now (and never before the minimum time). */
  show(now: number): void {
    if (this.visible) return;
    this.visible = true;
    this.armAt = Math.max(this.minAt, now) + SPLASH_ARM_MS;
    this.downId = null;
  }

  /** A pointer went down on the splash. Remembered only if the gate was already armed. */
  pointerDown(id: number, now: number): void {
    if (this.passed) return;
    this.downId = this.armed(now) ? id : null;
  }

  /** A pointer came up on the splash. True (once) when it completes a genuine tap. */
  pointerUp(id: number, now: number): boolean {
    const ok = !this.passed && this.downId === id && this.armed(now);
    this.downId = null;
    if (ok) this.passed = true;
    return ok;
  }

  /** The pointer was cancelled or left the splash: its tap no longer counts. */
  pointerCancel(id: number): void {
    if (this.downId === id) this.downId = null;
  }

  /** Enter/Space (or an assistive-tech activation). Key repeats never count. */
  key(now: number, repeat = false): boolean {
    const ok = !this.passed && !repeat && this.armed(now);
    if (ok) this.passed = true;
    return ok;
  }
}
