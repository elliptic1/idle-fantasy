// Splash timing (t420u, Todd: "I would like to see that every time I go back to the app for at
// least one second"). Pure, so tests pin the rules:
//  - the title splash shows on every cold launch, and on a resume after more than 5 minutes away;
//  - it stays up at least 1.0 s; taps before that are ignored, after it a tap skips it;
//  - a returning player's splash fades into the world on its own once the art is ready and the
//    hold time is over; a brand-new game still waits for "Tap to begin" before the prologue.
//  - the title music plays from the first frame, before any tap (src/titleMusic.ts).

/** Minimum time on screen; taps before it are ignored. */
export const SPLASH_MIN_MS = 1000;
/** A returning player's splash fades out on its own after this long (art permitting). */
export const SPLASH_HOLD_MS = 2200;
/** Coming back after more than this long away shows the splash again. */
export const RESUME_SPLASH_AFTER_MS = 5 * 60_000;

/** Show the splash again on resume? (hiddenAt = when the app went to the background.) */
export function splashOnResume(hiddenAt: number | null, now: number): boolean {
  return hiddenAt !== null && now - hiddenAt > RESUME_SPLASH_AFTER_MS;
}

/** May a tap dismiss the splash yet? */
export const splashSkippable = (shownMs: number) => shownMs >= SPLASH_MIN_MS;

/**
 * Should the splash fade out on its own now? Only for returning players (`auto`), only once the
 * art has loaded (`ready`), and never before the hold time.
 */
export function splashAutoDone(shownMs: number, ready: boolean, auto: boolean): boolean {
  return auto && ready && shownMs >= Math.max(SPLASH_MIN_MS, SPLASH_HOLD_MS);
}
