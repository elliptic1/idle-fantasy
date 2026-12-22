// Straight back into the game after an in-app update (Todd 2026-12-12: "I click the update button,
// I'm still in the game, I'm still playing. It updates and then just reloads the game and just keeps
// going, so there's no splash screen in that case").
//
// Right before Play installs the update and relaunches the app (appUpdate.ts install(), or the
// immediate flow), the game is saved and a one-shot flag with a timestamp goes into localStorage
// (it survives the app update). The next boot always consumes it, whatever happens: if it is fresh
// (under RESUME_WINDOW_MS old) the title splash is skipped and the game continues from the save,
// exactly as a tap on "Tap to continue" would. A cancelled or failed update clears it at once, so a
// normal launch later still shows the splash.

//
// Why 0.0.29 -> 0.0.30 still showed the splash (Todd 2026-12-13, "I just updated it again and I still
// have to tap on the splash screen"): localStorage is NOT written to disk when setItem returns. The
// WebView (Chromium) keeps changes in memory and commits them in batches, rate limited to about one
// commit a minute once the page writes often (the game saves all the time). Play's completeUpdate()
// kills the process a moment after the flag was set, so the flag never reached the disk and the
// relaunch found nothing. (tools/ls-flush-check.mjs shows it: a value set seconds before the browser
// is killed is gone on the next start.) The 20 s "Play has not restarted yet" timer also cleared the
// flag when Play took longer than that to install.
// Now: (1) the flag is also written natively (InAppUpdatePlugin.setResume: SharedPreferences
// commit(), synchronous, on disk before completeUpdate() is called) and taken back natively at boot;
// (2) the timer no longer clears it; (3) a fallback that needs no flag at all: if the app's
// versionCode went up since the last run, and that run was being played (past the opening, not on
// the splash) within the last RELAUNCH_WINDOW_MS, the splash is skipped too (lastRun heartbeat).

export const RESUME_KEY = 'idle-fantasy.resumeAfterUpdate';
/** The last run's heartbeat: its versionCode, when it was last seen and whether it was being played. */
export const LAST_RUN_KEY = 'idle-fantasy.lastRun';
/** How recent the last played moment must be for a versionCode bump to count as an in-game update. */
export const RELAUNCH_WINDOW_MS = 10 * 60_000;
/** How often the heartbeat is written while the app runs. */
export const HEARTBEAT_MS = 15_000;
/** A flag older than this is stale (the update never restarted the app soon after): splash as usual. */
export const RESUME_WINDOW_MS = 30 * 60_000;
/** Clock slack: a flag stamped slightly in the future (clock adjusted) still counts. */
const FUTURE_SLACK_MS = 60_000;

export interface FlagStore {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
  removeItem(k: string): void;
}

/** The update is about to relaunch the app: resume straight into the game on the next boot. */
export function markResumeAfterUpdate(store: FlagStore, now: number): void {
  try { store.setItem(RESUME_KEY, String(Math.round(now))); } catch { /* best effort: the splash shows */ }
}

/** The update was cancelled, failed or did not restart the app: the next launch is a normal one. */
export function clearResumeAfterUpdate(store: FlagStore): void {
  try { store.removeItem(RESUME_KEY); } catch { /* ignore */ }
}

/** Is a stamp (ms) fresh at `now`? Pure. */
export function resumeFlagFresh(stamp: number, now: number): boolean {
  return Number.isFinite(stamp) && stamp > 0 && now - stamp <= RESUME_WINDOW_MS && stamp - now <= FUTURE_SLACK_MS;
}

/** On boot: read and ALWAYS remove the flag; true when the splash should be skipped. */
export function consumeResumeAfterUpdate(store: FlagStore, now: number): boolean {
  let raw: string | null = null;
  try { raw = store.getItem(RESUME_KEY); } catch { raw = null; }
  clearResumeAfterUpdate(store);
  if (raw === null) return false;
  return resumeFlagFresh(Number(raw), now);
}

/**
 * How boot starts. Pure. 'resume' only for a fresh update flag on a game that is past its opening
 * (a new game's prologue or hometown scene starts from the splash as always).
 */
export function bootMode(flagFresh: boolean, game: { introSeen: boolean }, hometownPending: boolean): 'resume' | 'splash' {
  return flagFresh && game.introSeen && !hometownPending ? 'resume' : 'splash';
}

export interface LastRun { vc: number; at: number; playing: boolean }

/** Read the last run's heartbeat; null when missing or unreadable. */
export function readLastRun(store: FlagStore): LastRun | null {
  try {
    const raw = store.getItem(LAST_RUN_KEY);
    if (!raw) return null;
    const o = JSON.parse(raw) as Partial<LastRun>;
    if (typeof o.vc !== 'number' || typeof o.at !== 'number' || !Number.isFinite(o.vc) || !Number.isFinite(o.at)) return null;
    return { vc: o.vc, at: o.at, playing: o.playing === true };
  } catch { return null; }
}

/** Write this run's heartbeat (best effort). */
export function writeLastRun(store: FlagStore, r: LastRun): void {
  try { store.setItem(LAST_RUN_KEY, JSON.stringify({ vc: r.vc, at: Math.round(r.at), playing: r.playing })); } catch { /* ignore */ }
}

/**
 * The fallback that needs no flag: this launch runs a newer versionCode than the last run, and the
 * last run was being played (not under the splash, past the opening) a moment ago. That is an update
 * from inside the game (or from Play while the game had just been played): no splash. Pure.
 */
export function upgradedWhilePlaying(prev: LastRun | null, vc: number | null | undefined, now: number): boolean {
  if (!prev || !prev.playing || vc === null || vc === undefined || Number.isNaN(vc) || vc <= prev.vc) return false;
  return now - prev.at <= RELAUNCH_WINDOW_MS && prev.at - now <= FUTURE_SLACK_MS;
}

/**
 * Could this boot be an update relaunch, before the native side has answered? Pure. If not, the
 * title picture goes up at once (src/start.ts); if so, it waits for that answer.
 */
export function mayResume(localFlag: boolean, prev: LastRun | null, now: number): boolean {
  return localFlag || upgradedWhilePlaying(prev, Infinity, now);
}

export type ResumeWhy = 'flag' | 'native-flag' | 'version-up' | null;

/** Should this boot skip the splash, and why? Pure (the inputs are read at boot). */
export function resumeReason(i: { localFlag: boolean; nativeAt?: number | null; prev: LastRun | null; vc?: number | null; now: number }): ResumeWhy {
  if (i.localFlag) return 'flag';
  if (i.nativeAt && resumeFlagFresh(i.nativeAt, i.now)) return 'native-flag';
  if (upgradedWhilePlaying(i.prev, i.vc, i.now)) return 'version-up';
  return null;
}
