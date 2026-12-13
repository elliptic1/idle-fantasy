// When to silence the game: every signal that can mean "the player can't see the app" (screen off,
// home, app switcher, another activity on top). Android WebViews do not deliver these reliably or in
// a fixed order (the Capacitor `pause` event comes at Activity.onPause, `appStateChange` only at
// onStop, visibilitychange whenever the WebView notices it is hidden), so audio listens to all of
// them and stays silent while ANY says "away". `apply` runs only when the combined answer changes,
// so a burst of events produces one suspend and one resume.

export type AwaySignal =
  | 'hidden'      // document.hidden (visibilitychange)
  | 'inactive'    // Capacitor appStateChange isActive=false (Activity.onStop)
  | 'paused'      // Capacitor App 'pause' (Activity.onPause): screen off, dialogs, recents
  | 'pagehide'    // pagehide (unload / bfcache)
  | 'frozen'      // Page Lifecycle 'freeze'
  | 'nofocus';    // Android audio focus lost (phone call, another app's music); see audioFocus.ts

/** Signals a touch or a visible page does not prove stale: only the source that set them clears them. */
const STICKY: readonly AwaySignal[] = ['nofocus'];

export class AudioLifecycle {
  private readonly on = new Set<AwaySignal>();
  private last: boolean;

  constructor(private readonly apply: (away: boolean) => void, initiallyHidden = false) {
    if (initiallyHidden) this.on.add('hidden');
    this.last = this.away;
    if (this.last) apply(true);
  }

  get away(): boolean { return this.on.size > 0; }

  has(signal: AwaySignal): boolean { return this.on.has(signal); }

  set(signal: AwaySignal, isAway: boolean): void {
    if (isAway) this.on.add(signal); else this.on.delete(signal);
    this.flush();
  }

  /**
   * Clear signals that can go stale (a `pageshow` or `resume` that never arrives): the page is
   * visible again, or the player touched it, so only `keep` signals still count.
   */
  foreground(keep: AwaySignal[] = []): void {
    for (const s of [...this.on]) if (!keep.includes(s) && !STICKY.includes(s)) this.on.delete(s);
    this.flush();
  }

  private flush(): void {
    const now = this.away;
    if (now === this.last) return;
    this.last = now;
    this.apply(now);
  }
}
