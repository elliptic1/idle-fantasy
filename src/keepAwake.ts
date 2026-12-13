// Keep the screen on while the game is in front (Todd, 2026-12-11: "it's an idle game ... once the
// app's running, it'll just stay running"). Native side: KeepAwakePlugin.java ("IdleKeepAwake"),
// which sets FLAG_KEEP_SCREEN_ON on the activity window: no WAKE_LOCK permission, and the system
// drops it by itself whenever the window is not showing. The setting (game.keepAwake, default on)
// and the app lifecycle both feed this controller; the bridge is called only when the wanted state
// changes. On the web, and in tests without a bridge, it is a no-op.
import { Capacitor, registerPlugin } from '@capacitor/core';

export interface KeepAwakeBridge {
  set(o: { on: boolean }): Promise<unknown>;
}

export interface KeepAwake {
  /** The "Keep screen on" setting. Off releases it at once (normal screen timeout). */
  setEnabled(on: boolean): void;
  /** The app came to the front (true) or went to the background (false). */
  setForeground(front: boolean): void;
  /** What the bridge was last told (null: nothing yet). */
  readonly applied: boolean | null;
}

export function createKeepAwake(bridge: KeepAwakeBridge | null, enabled: boolean, foreground: boolean): KeepAwake {
  let applied: boolean | null = null;
  const sync = () => {
    const want = enabled && foreground;
    if (want === applied) return;
    applied = want;
    if (bridge) void bridge.set({ on: want }).catch(() => { /* an older APK without the plugin: nothing to do */ });
  };
  sync();
  return {
    setEnabled(on) { enabled = on; sync(); },
    setForeground(front) { foreground = front; sync(); },
    get applied() { return applied; },
  };
}

/** The native bridge, or null on the web. */
export function keepAwakeBridge(): KeepAwakeBridge | null {
  if (!Capacitor.isNativePlatform()) return null;
  try { return registerPlugin<KeepAwakeBridge>('IdleKeepAwake'); } catch { return null; }
}
