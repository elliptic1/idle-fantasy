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

export const RESUME_KEY = 'idle-fantasy.resumeAfterUpdate';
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
