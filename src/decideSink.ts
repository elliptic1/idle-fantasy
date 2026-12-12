// Where the decision log (bigworld/decide-log.ts) goes on a device. Native side: DecideLogPlugin.java
// ("IdleDecideLog"): new lines to logcat under the tag IFDecide (batched once a second), and the whole
// ring buffer to files/decide-log.txt (every 10 s when something changed, and when the app goes to the
// background). A copy in localStorage brings the last 2000 decisions back after a restart.
// How to pull it off the phone: docs/decision-log.md. On the web there is no bridge: the buffer is
// still kept (localStorage) and readable from the console as `ifDecideLog.text()`.
import { Capacitor, registerPlugin } from '@capacitor/core';
import { decideLog, formatLine, type DecideLog } from './bigworld/decide-log';

export interface DecideBridge {
  log(o: { lines: string[] }): Promise<unknown>;
  save(o: { text: string }): Promise<unknown>;
}

export const DECIDE_KEY = 'if.decideLog.v1';

export interface DecideSink { flush(): void; save(): void }

/**
 * Wire `log` to `bridge` and `store`. Pure enough to test: timers are the caller's (main.ts calls
 * flush every second and save every 10 s).
 */
export function createDecideSink(log: DecideLog, bridge: DecideBridge | null, store: Pick<Storage, 'getItem' | 'setItem'> | null, header: () => string): DecideSink {
  try { log.restore(store?.getItem(DECIDE_KEY)); } catch { /* no storage */ }
  let pending: string[] = [];
  let saved = -1;
  log.onAdd = e => { if (pending.length < 500) pending.push(formatLine(e)); };
  return {
    flush() {
      if (!pending.length) return;
      const lines = pending; pending = [];
      if (bridge) void bridge.log({ lines }).catch(() => { /* an older APK without the plugin */ });
    },
    save() {
      if (log.version === saved) return;
      saved = log.version;
      try { store?.setItem(DECIDE_KEY, log.serialize()); } catch { /* full or unavailable */ }
      if (bridge) void bridge.save({ text: `${header()}\n${log.toText()}` }).catch(() => { /* older APK */ });
    },
  };
}

/** Install on the running app (main.ts). */
export function installDecideLog(version: Promise<string> | string) {
  const bridge = Capacitor.isNativePlatform() ? registerPlugin<DecideBridge>('IdleDecideLog') : null;
  let store: Storage | null = null;
  try { store = globalThis.localStorage ?? null; } catch { /* sandboxed */ }
  const head = (v: string) => `# Idle Fantasy decision log, ${v}. Oldest first; times are the phone's local time.`;
  let header = head('app');
  const sink = createDecideSink(decideLog, bridge, store, () => header);
  void Promise.resolve(version).then(v => { header = head(v); decideLog.add('app', `started ${v}`); });
  setInterval(() => sink.flush(), 1000);
  setInterval(() => sink.save(), 10_000);
  const away = () => { sink.flush(); sink.save(); };
  document.addEventListener('visibilitychange', () => { if (document.hidden) away(); });
  addEventListener('pagehide', away);
  (globalThis as unknown as { ifDecideLog?: unknown }).ifDecideLog = { text: () => decideLog.toText(), log: decideLog, save: away };
  return sink;
}
