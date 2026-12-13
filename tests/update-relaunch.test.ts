// Todd 2026-12-13: "I just updated it again [0.0.29 -> 0.0.30] and I still have to tap on the splash
// screen to get started ... It should skip the splash screen if you're upgrading from inside the app."
// Root cause: the resume flag lived only in localStorage, which the WebView commits to disk lazily
// (about once a minute); Play kills the app a moment after completeUpdate(), so the flag was never on
// disk (tools/ls-flush-check.mjs). Also the 20 s "not restarted yet" timer cleared it. Fixed with a
// native flag (SharedPreferences commit(), awaited before completeUpdate), no clearing on the timer,
// and a fallback: versionCode went up right after the last run was being played -> no splash.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  LAST_RUN_KEY, RELAUNCH_WINDOW_MS, RESUME_WINDOW_MS, readLastRun, writeLastRun, upgradedWhilePlaying, resumeReason, type FlagStore,
} from '../src/resumeAfterUpdate';
import { UpdateController, MARK_TIMEOUT_MS, RESTART_OFFER_MS, wrapPlugin, type UpdateBridge, type InstallState, type FlowResult } from '../src/appUpdate';

const read = (p: string) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const T0 = 1_765_000_000_000;

class MemStore implements FlagStore {
  m = new Map<string, string>();
  getItem(k: string) { return this.m.has(k) ? this.m.get(k)! : null; }
  setItem(k: string, v: string) { this.m.set(k, v); }
  removeItem(k: string) { this.m.delete(k); }
}

/** A WebView-like store: writes stay in memory until commit(); a kill loses everything uncommitted. */
class LazyDisk implements FlagStore {
  disk = new Map<string, string>();
  mem = new Map<string, string | null>();
  getItem(k: string) { return this.mem.has(k) ? this.mem.get(k)! : this.disk.get(k) ?? null; }
  setItem(k: string, v: string) { this.mem.set(k, v); }
  removeItem(k: string) { this.mem.set(k, null); }
  commit() { for (const [k, v] of this.mem) { if (v === null) this.disk.delete(k); else this.disk.set(k, v); } this.mem.clear(); }
  kill() { this.mem.clear(); }
}

/** The native SharedPreferences flag: commit() is synchronous, so it is on disk when setResume resolves. */
class NativeBridge implements UpdateBridge {
  prefs: { at?: number } = {};
  vc = 31;
  calls: string[] = [];
  stateCb?: (s: InstallState) => void;
  flowCb?: (r: FlowResult) => void;
  async check() { return { ok: true, availability: 'available' as const, installStatus: 'unknown', flexibleAllowed: true, immediateAllowed: true, versionCode: 31 }; }
  async startFlexible() { this.calls.push('flexible'); return { ok: true, started: true }; }
  async startImmediate() { this.calls.push('immediate'); return { ok: true, started: true }; }
  async complete() { this.calls.push('complete:' + (this.prefs.at ?? 'none')); return { ok: true }; }
  addListener(event: string, cb: any) { if (event === 'state') this.stateCb = cb; else this.flowCb = cb; }
  async setResume(o: { at: number }) { await new Promise(r => setTimeout(r, 5)); this.prefs.at = o.at; this.calls.push('setResume'); return { ok: true }; }
  async clearResume() { delete this.prefs.at; this.calls.push('clearResume'); return { ok: true }; }
  async takeResume() { const at = this.prefs.at ?? 0; delete this.prefs.at; return { ok: true, at, versionCode: this.vc }; }
}

test('root cause: a localStorage-only flag set right before the kill is gone on the relaunch', () => {
  const ls = new LazyDisk();
  ls.setItem('idle-fantasy.resumeAfterUpdate', String(T0));
  ls.kill();   // Play kills the app to install, before the WebView's next commit
  assert.equal(ls.getItem('idle-fantasy.resumeAfterUpdate'), null);
});

test('install: the native flag is on disk BEFORE Play is asked to install (completeUpdate)', async () => {
  const b = new NativeBridge();
  const ls = new LazyDisk();
  const c = new UpdateController({
    bridge: b, save: () => b.calls.push('save'), render: () => {}, now: () => T0,
    markResume: async () => { ls.setItem('idle-fantasy.resumeAfterUpdate', String(T0)); await b.setResume({ at: T0 }); },
    clearResume: () => { void b.clearResume(); },
  });
  await c.init();
  await c.tap();
  b.stateCb!({ status: 'downloaded' });
  await new Promise(r => setTimeout(r, 30));
  assert.deepEqual(b.calls.filter(x => x !== 'flexible'), ['setResume', 'save', 'complete:' + T0]);
  // Play kills the app: the localStorage flag is lost, the native one is not; the relaunch resumes.
  ls.kill();
  const nat = await b.takeResume();
  assert.equal(resumeReason({ localFlag: false, nativeAt: nat.at, prev: null, vc: nat.versionCode, now: T0 + 40_000 }), 'native-flag');
  assert.equal((await b.takeResume()).at, 0, 'taken once: the launch after that shows the splash');
});

test('a native write that hangs never blocks the update for long', async () => {
  const b = new NativeBridge();
  const c = new UpdateController({ bridge: b, save: () => b.calls.push('save'), render: () => {}, now: () => T0, markResume: () => new Promise(() => {}) });
  await c.init();
  const t = Date.now();
  await c.install();
  assert.ok(Date.now() - t < MARK_TIMEOUT_MS + 500);
  assert.ok(b.calls.some(x => x.startsWith('complete')));
});

test('immediate update: the native flag is written before Play takes over', async () => {
  const b = new NativeBridge();
  b.startFlexible = async () => { b.calls.push('flexible'); return { ok: false, reason: 'type_not_allowed' } as any; };
  const c = new UpdateController({ bridge: b, save: () => b.calls.push('save'), render: () => {}, now: () => T0, markResume: () => b.setResume({ at: T0 }) });
  await c.init();
  await c.tap();
  assert.deepEqual(b.calls, ['flexible', 'setResume', 'save', 'immediate']);
});

test('Play slower than the Restart timer: the flag is kept (it used to be cleared, so the relaunch showed the splash)', async () => {
  const src = read('src/appUpdate.ts');
  const install = src.slice(src.indexOf('async install()'), src.indexOf('function errText'));
  const timer = install.slice(install.indexOf('setTimeout('));
  assert.match(timer, /RESTART_OFFER_MS/);
  assert.doesNotMatch(timer.slice(0, timer.indexOf('RESTART_OFFER_MS')), /clearResume/);
  assert.equal(RESTART_OFFER_MS, 20_000);
});

test('fallback: versionCode went up right after the last run was being played -> no splash', () => {
  const played = { vc: 30, at: T0, playing: true };
  assert.equal(upgradedWhilePlaying(played, 31, T0 + 60_000), true, 'updated a minute later');
  assert.equal(upgradedWhilePlaying(played, 31, T0 + RELAUNCH_WINDOW_MS), true);
  assert.equal(upgradedWhilePlaying(played, 31, T0 + RELAUNCH_WINDOW_MS + 1), false, 'too long ago: a normal launch');
  assert.equal(upgradedWhilePlaying(played, 30, T0 + 60_000), false, 'same build: a normal launch');
  assert.equal(upgradedWhilePlaying(played, 29, T0 + 60_000), false, 'older build');
  assert.equal(upgradedWhilePlaying({ ...played, playing: false }, 31, T0 + 60_000), false, 'last run was on the splash / opening');
  assert.equal(upgradedWhilePlaying(null, 31, T0), false, 'first run ever');
  assert.equal(upgradedWhilePlaying(played, null, T0 + 60_000), false, 'web: no versionCode');
  assert.equal(upgradedWhilePlaying(played, 31, T0 - 10 * 60_000), false, 'heartbeat far in the future');
  assert.equal(resumeReason({ localFlag: false, nativeAt: 0, prev: played, vc: 31, now: T0 + 60_000 }), 'version-up');
});

test('resumeReason: local flag, then native flag (fresh only), then the versionCode fallback, else splash', () => {
  assert.equal(resumeReason({ localFlag: true, prev: null, now: T0 }), 'flag');
  assert.equal(resumeReason({ localFlag: false, nativeAt: T0, prev: null, now: T0 + 1000 }), 'native-flag');
  assert.equal(resumeReason({ localFlag: false, nativeAt: T0, prev: null, now: T0 + RESUME_WINDOW_MS + 1 }), null, 'stale native flag');
  assert.equal(resumeReason({ localFlag: false, nativeAt: 0, prev: null, vc: 31, now: T0 }), null);
});

test('the heartbeat survives the lazy disk well enough: written every 15 s, a minute-old copy is still inside the window', () => {
  const s = new MemStore();
  writeLastRun(s, { vc: 30, at: T0, playing: true });
  assert.deepEqual(readLastRun(s), { vc: 30, at: T0, playing: true });
  s.setItem(LAST_RUN_KEY, '{garbage');
  assert.equal(readLastRun(s), null);
  s.setItem(LAST_RUN_KEY, JSON.stringify({ vc: 'x', at: 1 }));
  assert.equal(readLastRun(s), null);
  const broken: FlagStore = { getItem() { throw new Error('no'); }, setItem() { throw new Error('no'); }, removeItem() { throw new Error('no'); } };
  assert.equal(readLastRun(broken), null);
  assert.doesNotThrow(() => writeLastRun(broken, { vc: 1, at: 1, playing: false }));
  assert.ok(upgradedWhilePlaying({ vc: 30, at: T0 - 75_000, playing: true }, 31, T0));
});

test('wrapPlugin passes the native flag calls through', async () => {
  const b = new NativeBridge();
  const w = wrapPlugin(b);
  await w.setResume!({ at: 5 });
  assert.equal(b.prefs.at, 5);
  assert.deepEqual(await w.takeResume!(), { ok: true, at: 5, versionCode: 31 });
  await w.setResume!({ at: 6 }); await w.clearResume!();
  assert.equal(b.prefs.at, undefined);
});

const main = read('src/main.ts');
const bootSrc = main.slice(main.indexOf('async function boot()'), main.indexOf('function enterGame('));

test('main.ts boot: reads the last run BEFORE writing its own heartbeat, takes the native flag, then decides', () => {
  const at = (s: string) => { const i = bootSrc.indexOf(s); assert.ok(i >= 0, s); return i; };
  assert.ok(at('consumeResumeAfterUpdate(') < at('resumeReason('));
  assert.ok(at('readLastRun(localStorage)') < at('heartbeat();'));
  assert.ok(at('await takeNativeResume()') < at('resumeReason('));
  assert.ok(at('resumeReason(') < at('bootMode('));
  assert.ok(at('bootMode(') < at('showTitle('));
  assert.match(main, /setInterval\(heartbeat, HEARTBEAT_MS\)/);
  assert.match(main, /addEventListener\('pagehide', \(\) => \{ heartbeat\(\);/);
  assert.match(main, /\nvoid boot\(\);/);
});

test('main.ts markResume: the native flag write is awaited (it is what survives the kill)', () => {
  const ctl = main.slice(main.indexOf('new UpdateController({'));
  assert.match(ctl, /markResume: async \(\) => \{[\s\S]*?await b\.setResume\(\{ at \}\)/);
});

test('native plugin: SharedPreferences commit() for set, take (read + remove) and clear, with the versionCode', () => {
  const j = read('android/app/src/main/java/com/tbse/idlefantasy/InAppUpdatePlugin.java');
  for (const m of ['setResume', 'clearResume', 'takeResume']) assert.match(j, new RegExp(`@PluginMethod\\s+public void ${m}\\(PluginCall call\\)`));
  assert.match(j, /putLong\(RESUME_AT, v\)\.commit\(\)/);
  assert.match(j, /remove\(RESUME_AT\)\.commit\(\)/);
  assert.match(j, /getLongVersionCode\(\)/);
  assert.doesNotMatch(j, /\.apply\(\)/, 'apply() is asynchronous: commit() only');
});
