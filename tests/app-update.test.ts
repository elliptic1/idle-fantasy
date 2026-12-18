// In-game Update pill (Play in-app updates), Todd 2026-12-12.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  UpdateController, decideFromCheck, viewFor, CHECK_EVERY_MS, wrapPlugin,
  type UpdateBridge, type UpdateCheck, type InstallState, type FlowResult, type StartResult, type UpdateView,
} from '../src/appUpdate';

const read = (p: string) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

class FakeBridge implements UpdateBridge {
  calls: string[] = [];
  checkResult: UpdateCheck = { ok: true, availability: 'none', installStatus: 'unknown' };
  flexResult: StartResult = { ok: true, started: true };
  immResult: StartResult = { ok: true, started: true };
  completeResult = { ok: true };
  stateCb?: (s: InstallState) => void;
  flowCb?: (r: FlowResult) => void;
  async check() { this.calls.push('check'); return this.checkResult; }
  async startFlexible() { this.calls.push('flexible'); return this.flexResult; }
  async startImmediate() { this.calls.push('immediate'); return this.immResult; }
  async openStore() { this.calls.push('store'); return { ok: true }; }
  async complete() { this.calls.push('complete'); return this.completeResult; }
  addListener(event: string, cb: any) { if (event === 'state') this.stateCb = cb; else this.flowCb = cb; }
}

function setup(b: UpdateBridge | null = new FakeBridge()) {
  const views: UpdateView[] = [];
  const logs: string[] = [];
  let saves = 0;
  let clock = 1_000_000;
  const order: string[] = [];
  const c = new UpdateController({
    bridge: b, save: () => { saves++; order.push('save'); }, render: v => views.push(v),
    log: (o, s) => logs.push(s ? o + ':' + s : o), now: () => clock,
  });
  if (b instanceof FakeBridge) {
    const orig = b.complete.bind(b);
    b.complete = async () => { order.push('complete'); return orig(); };
  }
  return { c, b: b as FakeBridge, views, logs, order, saves: () => saves, advance: (ms: number) => { clock += ms; } };
}

const AVAILABLE: UpdateCheck = { ok: true, availability: 'available', installStatus: 'unknown', flexibleAllowed: true, immediateAllowed: true, versionCode: 9 };

test('decideFromCheck: only a real Play answer with an allowed update offers it', () => {
  assert.equal(decideFromCheck(null), 'none');
  assert.equal(decideFromCheck({ ok: false, reason: 'InstallException: not owned' }), 'none');
  assert.equal(decideFromCheck({ ok: true, availability: 'none' }), 'none');
  assert.equal(decideFromCheck({ ok: true, availability: 'available', flexibleAllowed: false, immediateAllowed: false }), 'none');
  assert.equal(decideFromCheck(AVAILABLE), 'available');
  assert.equal(decideFromCheck({ ok: true, availability: 'available', flexibleAllowed: false, immediateAllowed: true }), 'available');
  assert.equal(decideFromCheck({ ok: true, availability: 'in_progress', installStatus: 'downloading' }), 'downloading');
  assert.equal(decideFromCheck({ ok: true, availability: 'none', installStatus: 'downloaded' }), 'downloaded');
});

test('pill labels: Update, download %, store', () => {
  assert.equal(viewFor('available', null).label, 'Update');
  assert.equal(viewFor('downloading', 0.426).label, 'Downloading 42%');
  assert.equal(viewFor('downloading', null).label, 'Downloading…');
  assert.equal(viewFor('store', 1).tappable, true);
  assert.equal(viewFor('downloading', 0.5).tappable, false);
  assert.ok(CHECK_EVERY_MS >= 10 * 60 * 1000 && CHECK_EVERY_MS <= 15 * 60 * 1000, 'checks every 10-15 min');
});

test('no bridge (web) or a failing check (.debug build not from Play): never shows, never throws', async () => {
  const s0 = setup(null);
  await s0.c.init();
  await s0.c.tap();
  assert.equal(s0.c.phase, 'hidden');
  const s = setup();
  s.b.check = async () => { throw new Error('plugin missing'); };
  await s.c.init();
  assert.equal(s.c.phase, 'hidden');
  s.b.check = async () => ({ ok: false, reason: 'ERROR_APP_NOT_OWNED' });
  await s.c.check('timer');
  assert.equal(s.c.phase, 'hidden');
  assert.equal(s.views.filter(v => v.phase !== 'hidden').length, 0);
});

test('an update shows the pill; tap -> flexible download with progress -> save -> complete', async () => {
  const s = setup();
  s.b.checkResult = AVAILABLE;
  await s.c.init();
  assert.equal(s.c.phase, 'available');
  assert.equal(s.views.at(-1)!.label, 'Update');
  await s.c.tap();
  assert.deepEqual(s.b.calls, ['check', 'flexible']);
  assert.equal(s.c.phase, 'starting');
  s.b.flowCb!({ result: 'ok', type: 'flexible' });
  assert.equal(s.c.phase, 'downloading');
  s.b.stateCb!({ status: 'downloading', bytes: 50, total: 200 });
  assert.equal(s.views.at(-1)!.label, 'Downloading 25%');
  s.b.stateCb!({ status: 'downloaded', bytes: 200, total: 200 });
  await new Promise(r => setTimeout(r, 0));
  assert.deepEqual(s.order, ['save', 'complete'], 'saved before completeUpdate');
  assert.equal(s.saves(), 1);
  assert.ok(s.logs.includes('available:launch') && s.logs.includes('tapped') && s.logs.includes('downloaded:flexible'));
});

test('flexible not allowed: falls back to immediate, saving first', async () => {
  const s = setup();
  s.b.checkResult = { ...AVAILABLE, flexibleAllowed: false };
  s.b.flexResult = { ok: false, reason: 'type_not_allowed', flexibleAllowed: false, immediateAllowed: true };
  await s.c.init();
  await s.c.tap();
  assert.deepEqual(s.b.calls, ['check', 'flexible', 'immediate']);
  assert.deepEqual(s.order, ['save']);
  assert.ok(s.logs.includes('immediate_fallback'));
});

test('canceling the Play dialog snoozes the pill, then it comes back', async () => {
  const s = setup();
  s.b.checkResult = AVAILABLE;
  await s.c.init();
  await s.c.tap();
  s.b.flowCb!({ result: 'canceled', type: 'flexible' });
  assert.equal(s.c.phase, 'hidden');
  s.advance(5 * 60 * 1000);
  await s.c.check('timer');
  assert.equal(s.c.phase, 'hidden', 'still snoozed');
  s.advance(31 * 60 * 1000);
  await s.c.check('timer');
  assert.equal(s.c.phase, 'available');
});

test('a download that finished while the app was away installs on the next check (after saving)', async () => {
  const s = setup();
  s.b.checkResult = { ok: true, availability: 'in_progress', installStatus: 'downloaded' };
  await s.c.init();
  assert.deepEqual(s.order, ['save', 'complete']);
});

test('install failure offers the store and saves before leaving', async () => {
  const s = setup();
  s.b.checkResult = AVAILABLE;
  s.b.completeResult = { ok: false, reason: 'x' };
  await s.c.init();
  await s.c.tap();
  s.b.stateCb!({ status: 'downloaded' });
  await new Promise(r => setTimeout(r, 0));
  assert.equal(s.c.phase, 'store');
  assert.equal(s.c.view.label, 'Open Play Store');
  await s.c.tap();
  assert.equal(s.saves(), 2);
  assert.deepEqual(s.b.calls.slice(-2), ['complete', 'store']);
  s.b.checkResult = { ok: true, availability: 'none' };
  await s.c.check('resume');
  assert.equal(s.c.phase, 'hidden');
});

test('a hung install offers the store, then a late installed event clears it', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const s = setup();
  s.b.complete = () => new Promise(() => {});
  void s.c.install();
  await new Promise<void>(resolve => setImmediate(resolve));
  t.mock.timers.tick(20_000);
  assert.equal(s.c.phase, 'store');
  s.c.onInstallState({ status: 'installed' });
  assert.equal(s.c.phase, 'hidden');
});

test('an installation already underway is never submitted twice', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const s = setup();
  s.b.checkResult = { ok: true, availability: 'in_progress', installStatus: 'installing' };
  await s.c.init();
  assert.equal(s.c.phase, 'installing');
  assert.deepEqual(s.b.calls, ['check']);
  s.c.onInstallState({ status: 'installed' });
  t.mock.timers.tick(20_000);
  assert.equal(s.c.phase, 'hidden');
});

test('wiring: plugin registered, dependency added, pill styled clear of toolbar and travel row, checks on resume and timer', () => {
  assert.match(read('android/app/src/main/java/com/tbse/idlefantasy/MainActivity.java'), /registerPlugin\(InAppUpdatePlugin\.class\)/);
  assert.match(read('android/app/build.gradle'), /com\.google\.android\.play:app-update:/);
  const css = read('src/style.css');
  const rule = css.slice(css.indexOf('.app-update {'));
  assert.match(rule.slice(0, 600), /position:\s*absolute/);
  assert.match(rule.slice(0, 600), /top:\s*calc\(100%/);
  const main = read('src/main.ts');
  assert.match(main, /appUpdate\.check\('resume'\)/);
  assert.match(main, /setInterval\(\(\) => \{ if \(active\) void appUpdate\.check\('timer'\); \}, CHECK_EVERY_MS\)/);
});


test('Play check every 10 minutes, on launch and on every resume', () => {
  assert.equal(CHECK_EVERY_MS, 10 * 60 * 1000);
});

test('a failing or hanging Play check shows nothing, is logged, and shows in the Settings readout', async () => {
  const s = setup();
  (s.b as any).check = async () => { throw new Error('Play Store not available'); };
  await s.c.init();
  assert.equal(s.c.phase, 'hidden');
  assert.ok(s.logs.some(l => l.startsWith('check_failed:Play Store not available')), s.logs.join());
  assert.match(s.c.debugLines()[0], /failed, Play Store not available/);
  (s.b as any).check = async () => ({ ok: false, reason: 'ERROR_API_NOT_AVAILABLE' });
  await s.c.check('timer');
  assert.equal(s.c.phase, 'hidden');
  assert.match(s.c.debugLines()[0], /ERROR_API_NOT_AVAILABLE/);
});

test('the first check does not wait for listener registration', async () => {
  const s = setup();
  s.b.checkResult = AVAILABLE;
  (s.b as any).addListener = () => new Promise(() => { /* never answers */ });
  await s.c.init();
  assert.equal(s.c.phase, 'available');
});

test('the Settings readout says what Play answered', async () => {
  const s = setup();
  s.b.checkResult = AVAILABLE;
  assert.match(s.c.debugLines()[0], /waiting/);
  await s.c.init();
  assert.match(s.c.debugLines()[0], /newer build \d+ is available/);
  s.b.checkResult = { ok: true, availability: 'none', installStatus: 'unknown' };
  await s.c.check('manual');
  assert.match(s.c.debugLines()[0], /newest build/);
  assert.match(s.c.debugLines()[1], /checks this session: 2/);
});

test('every check writes a diagnostic line for logcat', async () => {
  const lines: string[] = [];
  const b = new FakeBridge(); b.checkResult = AVAILABLE;
  const c = new UpdateController({ bridge: b, save: () => {}, render: () => {}, trace: l => lines.push(l) });
  await c.init();
  assert.match(lines[0], /IdleUpdate check\(launch\): availability=available availableVersionCode=\d+ installStatus=\S+ flexible=true/);
});


test('wrapPlugin: a Capacitor-style plugin proxy (every property, then included, is a native-method wrapper) no longer hangs an async return', async () => {
  const calls: string[] = [];
  // Mimics @capacitor/core's registerPlugin proxy: any property is a function returning a promise;
  // "then" never calls its resolve/reject (the native side has no such method).
  const proxy = new Proxy({}, {
    get(_t, prop) {
      return (...args: unknown[]) => {
        calls.push(String(prop));
        if (prop === 'then') return Promise.reject(new Error('"IdleAppUpdate.then()" is not implemented on android')).catch(() => {});
        return Promise.resolve(prop === 'check' ? AVAILABLE : { ok: true, args: args.length });
      };
    },
  }) as unknown as UpdateBridge;
  const timedOut = Symbol('timeout');
  const race = (p: Promise<unknown>) => Promise.race([p, new Promise(r => setTimeout(() => r(timedOut), 200))]);
  const viaAsync = async () => proxy;
  assert.equal(await race(viaAsync()), timedOut, 'the raw proxy hangs when returned from an async function (the 0.0.11-0.0.15 bug)');
  const wrapped = async () => wrapPlugin(proxy);
  const b = await race(wrapped());
  assert.notEqual(b, timedOut, 'the wrapped bridge resolves');
  const c = new UpdateController({ bridge: b as UpdateBridge, save: () => {}, render: () => {} });
  await c.init();
  assert.equal(c.phase, 'available');
  assert.ok(calls.includes('check'));
});

test('main.ts and appUpdate.ts only hand out the wrapped plugin', () => {
  const src = read('src/appUpdate.ts');
  assert.match(src, /return wrapPlugin\(core\.registerPlugin<UpdateBridge>\('IdleAppUpdate'\)\)/);
  assert.ok(!/return core\.registerPlugin/.test(src));
});
