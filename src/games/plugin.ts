import { ACHIEVEMENTS } from './gamesConfig';
import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';

// Bridge to the native PlayGames plugin (android/app/src/main/java/com/tbse/idlefantasy/PlayGamesPlugin.java),
// following the IdleBilling pattern (src/iap/billing.ts). Every call resolves: outside the native apps, on error, on a
// missing/unconfigured Play Games install, or after a timeout, it resolves with a "not signed in"/ok:false
// result instead of throwing, so callers never need try/catch and the game never waits on Play Games.

export interface PlayerInfo { id: string; name: string; avatar?: string }
export interface SignInResult { signedIn: boolean; available: boolean; reason?: string; player?: PlayerInfo }
export interface Ok { ok: boolean; reason?: string }
export interface LoadResult extends Ok { found?: boolean; data?: string; progressValue?: number; modified?: number; device?: string; description?: string }

interface PlayGamesPlugin {
  isSignedIn(): Promise<SignInResult>;
  signIn(): Promise<SignInResult>;
  getPlayer(): Promise<SignInResult>;
  unlockAchievement(o: { key: string }): Promise<Ok>;
  incrementAchievement(o: { key: string; steps: number }): Promise<Ok>;
  setAchievementSteps(o: { key: string; steps: number; total?: number }): Promise<Ok>;
  submitScore(o: { key: string; score: number }): Promise<Ok>;
  showDashboard(): Promise<Ok>;
  showFriends(): Promise<Ok>;
  showAchievements(): Promise<Ok>;
  showLeaderboards(): Promise<Ok>;
  showLeaderboard(o: { key: string }): Promise<Ok>;
  saveGame(o: { data: string; description: string; progressValue: number; playedTimeMillis?: number }): Promise<Ok>;
  loadGame(): Promise<LoadResult>;
  addListener(event: 'cloudChanged', fn: () => void): Promise<PluginListenerHandle>;
  addListener(event: 'signInChanged', fn: (e: SignInResult) => void): Promise<PluginListenerHandle>;
}

export const platform = Capacitor.getPlatform();
const pluginName = platform === 'ios' ? 'GameCenter' : 'PlayGames';
export const serviceName = platform === 'ios' ? 'Game Center' : 'Google Play Games';
export const gamesAvailable = (platform === 'ios' || platform === 'android') && Capacitor.isPluginAvailable(pluginName);
const Native = registerPlugin<PlayGamesPlugin>(pluginName);
const OFF: SignInResult = { signedIn: false, available: false, reason: 'web' };
const TIMEOUT_MS = 20_000;

async function call<T>(fn: () => Promise<T>, fallback: T, ms = TIMEOUT_MS): Promise<T> {
  if (!gamesAvailable) return fallback;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      fn(),
      new Promise<T>(resolve => { timer = setTimeout(() => resolve(fallback), ms); }),
    ]);
  } catch {
    return fallback;
  } finally {
    clearTimeout(timer);
  }
}

const fail = (reason: string): Ok => ({ ok: false, reason });

export const PlayGames = {
  isSignedIn: () => call(() => Native.isSignedIn(), OFF),
  // The account picker / consent UI may stay open a while: give it longer than a plain call.
  signIn: () => call(() => Native.signIn(), OFF, 120_000),
  getPlayer: () => call(() => Native.getPlayer(), OFF),
  unlockAchievement: (key: string) => call(() => Native.unlockAchievement({ key }), fail('unavailable')),
  incrementAchievement: (key: string, steps: number) => call(() => Native.incrementAchievement({ key, steps }), fail('unavailable')),
  setAchievementSteps: (key: string, steps: number) => call(() => Native.setAchievementSteps({ key, steps, total: ACHIEVEMENTS.find(a => a.key === key)?.steps }), fail('unavailable')),
  submitScore: (key: string, score: number) => call(() => Native.submitScore({ key, score }), fail('unavailable')),
  showDashboard: () => call(() => Native.showDashboard(), fail('unavailable')),
  showFriends: () => call(() => Native.showFriends(), fail('unavailable'), 120_000),
  showAchievements: () => call(() => Native.showAchievements(), fail('unavailable')),
  showLeaderboards: () => call(() => Native.showLeaderboards(), fail('unavailable')),
  showLeaderboard: (key: string) => call(() => Native.showLeaderboard({ key }), fail('unavailable')),
  saveGame: (data: string, description: string, progressValue: number, playedTimeMillis?: number) =>
    call(() => Native.saveGame({ data, description, progressValue, playedTimeMillis }), fail('unavailable'), 45_000),
  loadGame: () => call<LoadResult>(() => Native.loadGame(), fail('unavailable'), 45_000),
  async onCloudChanged(fn: () => void) {
    if (gamesAvailable && platform === 'ios') {
      try { await Native.addListener('cloudChanged', fn); } catch { /* check again on resume */ }
    }
  },
  async onSignInChanged(fn: (e: SignInResult) => void) {
    if (!gamesAvailable) return;
    try { await Native.addListener('signInChanged', fn); } catch { /* no events: state is re-checked on resume */ }
  },
};
