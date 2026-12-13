// Skip the splash after an in-game update (Todd 2026-12-12: "I click the update button, I'm still in
// the game, I'm still playing. It updates and then just reloads the game and just keeps going, so
// there's no splash screen in that case"). Normal cold launches still show "Tap to continue".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  RESUME_KEY, RESUME_WINDOW_MS, bootMode, clearResumeAfterUpdate, consumeResumeAfterUpdate,
  markResumeAfterUpdate, resumeFlagFresh, type FlagStore,
} from '../src/resumeAfterUpdate';
import { UpdateController, type UpdateBridge, type UpdateCheck, type InstallState, type FlowResult, type StartResult } from '../src/appUpdate';

const read = (p: string) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

class MemStore implements FlagStore {
  m = new Map<string, string>();
  getItem(k: string) { return this.m.has(k) ? this.m.get(k)! : null; }
  setItem(k: string, v: string) { this.m.set(k, v); }
  removeItem(k: string) { this.m.delete(k); }
}

const T0 = 1_765_000_000_000;
const PLAYING = { introSeen: true };

/** Boot as main.ts does it: consume the flag, then decide. */
const boot = (s: FlagStore, now: number, game = PLAYING, hometown = false) => bootMode(consumeResumeAfterUpdate(s, now), game, hometown);

test('flag present and recent: no splash, the game resumes', () => {
  const s = new MemStore();
  markResumeAfterUpdate(s, T0);
  assert.equal(boot(s, T0 + 8_000), 'resume');
});

test('no flag: the splash shows (a normal cold launch)', () => {
  assert.equal(boot(new MemStore(), T0), 'splash');
});

test('stale flag (older than the window): the splash shows', () => {
  const s = new MemStore();
  markResumeAfterUpdate(s, T0);
  assert.equal(boot(s, T0 + RESUME_WINDOW_MS + 1), 'splash');
  assert.equal(RESUME_WINDOW_MS, 30 * 60_000);
});

test('the flag is cleared by the boot that reads it, fresh or stale: the next launch shows the splash', () => {
  for (const age of [5_000, RESUME_WINDOW_MS + 60_000]) {
    const s = new MemStore();
    markResumeAfterUpdate(s, T0);
    boot(s, T0 + age);
    assert.equal(s.getItem(RESUME_KEY), null);
    assert.equal(boot(s, T0 + age + 60_000), 'splash');
  }
});

test('a fresh flag on a game still in its opening (prologue / hometown) shows the splash', () => {
  const s = new MemStore();
  markResumeAfterUpdate(s, T0);
  assert.equal(boot(s, T0 + 1000, { introSeen: false }), 'splash');
  markResumeAfterUpdate(s, T0);
  assert.equal(boot(s, T0 + 1000, PLAYING, true), 'splash');
  assert.equal(s.getItem(RESUME_KEY), null, 'consumed anyway');
});

test('garbage or far-future flags never skip the splash; storage errors are harmless', () => {
  const s = new MemStore();
  s.setItem(RESUME_KEY, 'yes');
  assert.equal(boot(s, T0), 'splash');
  s.setItem(RESUME_KEY, String(T0 + 3_600_000));
  assert.equal(boot(s, T0), 'splash');
  assert.ok(resumeFlagFresh(T0 + 30_000, T0), 'a little clock slack is fine');
  const broken: FlagStore = { getItem() { throw new Error('no'); }, setItem() { throw new Error('no'); }, removeItem() { throw new Error('no'); } };
  assert.doesNotThrow(() => markResumeAfterUpdate(broken, T0));
  assert.equal(consumeResumeAfterUpdate(broken, T0), false);
  clearResumeAfterUpdate(broken);
});

// ---- the update flow sets and clears the flag -----------------------------------------

class FakeBridge implements UpdateBridge {
  calls: string[] = [];
  checkResult: UpdateCheck = { ok: true, availability: 'available', installStatus: 'unknown', flexibleAllowed: true, immediateAllowed: true, versionCode: 9 };
  flexResult: StartResult = { ok: true, started: true };
  immResult: StartResult = { ok: true, started: true };
  completeResult: { ok: boolean; reason?: string } = { ok: true };
  stateCb?: (s: InstallState) => void;
  flowCb?: (r: FlowResult) => void;
  async check() { this.calls.push('check'); return this.checkResult; }
  async startFlexible() { this.calls.push('flexible'); return this.flexResult; }
  async startImmediate() { this.calls.push('immediate'); return this.immResult; }
  async complete() { this.calls.push('complete'); return this.completeResult; }
  addListener(event: string, cb: any) { if (event === 'state') this.stateCb = cb; else this.flowCb = cb; }
}

function setup() {
  const b = new FakeBridge();
  const store = new MemStore();
  const order: string[] = [];
  const c = new UpdateController({
    bridge: b,
    save: () => order.push('save'),
    markResume: () => { order.push('mark'); markResumeAfterUpdate(store, T0); },
    clearResume: () => { order.push('clear'); clearResumeAfterUpdate(store); },
    render: () => {},
    now: () => T0,
  });
  const orig = b.complete.bind(b);
  b.complete = async () => { order.push('complete'); return orig(); };
  const flag = () => store.getItem(RESUME_KEY);
  return { b, c, order, flag, store };
}

async function toAvailable(c: UpdateController) { await c.init(); assert.equal(c.phase, 'available'); }

test('install: the flag is set, then the game saved, then Play restarts the app', async () => {
  const { b, c, order, flag } = setup();
  await toAvailable(c);
  await c.tap();
  b.stateCb!({ status: 'downloaded' });
  await new Promise(r => setTimeout(r, 0));
  assert.deepEqual(order, ['mark', 'save', 'complete']);
  assert.equal(flag(), String(T0));
});

test('install that fails: the flag is cleared (the game keeps running, the next launch shows the splash)', async () => {
  const { b, c, order, flag } = setup();
  b.completeResult = { ok: false, reason: 'boom' };
  await toAvailable(c);
  await c.install();
  assert.deepEqual(order, ['mark', 'save', 'complete', 'clear']);
  assert.equal(flag(), null);
  assert.equal(c.phase, 'restart');
});

test('flexible update cancelled or failed in Play: the flag is cleared', async () => {
  for (const result of ['canceled', 'failed'] as const) {
    const { b, c, flag, store } = setup();
    await toAvailable(c);
    await c.tap();
    markResumeAfterUpdate(store, T0);   // e.g. left over from an earlier attempt
    b.flowCb!({ result });
    assert.equal(flag(), null, result);
  }
  const { b, c, order, flag, store } = setup();
  await toAvailable(c);
  await c.tap();
  markResumeAfterUpdate(store, T0);
  b.stateCb!({ status: 'failed' });
  assert.equal(flag(), null);
  assert.ok(order.includes('clear'));
});

test('immediate update: flag set before Play takes over; cleared if it does not start or is cancelled', async () => {
  {
    const { b, c, order, flag } = setup();
    b.flexResult = { ok: false, reason: 'type_not_allowed' };
    await toAvailable(c);
    await c.tap();
    assert.deepEqual(order, ['mark', 'save']);
    assert.equal(flag(), String(T0));
    b.flowCb!({ result: 'canceled' });
    assert.equal(flag(), null);
  }
  {
    const { b, c, flag } = setup();
    b.flexResult = { ok: false, reason: 'type_not_allowed' };
    b.immResult = { ok: false, reason: 'nope' };
    await toAvailable(c);
    await c.tap();
    assert.equal(flag(), null);
  }
});

test('a controller with no flag hooks still works (older wiring)', async () => {
  const b = new FakeBridge();
  const c = new UpdateController({ bridge: b, save: () => {}, render: () => {}, now: () => T0 });
  await c.init();
  await c.install();
  assert.ok(b.calls.includes('complete'));
});

// ---- main.ts wiring ---------------------------------------------------------------------

const main = read('src/main.ts');
const bootSrc = main.slice(main.indexOf('function boot()'), main.indexOf('function startAudio'));

test('boot consumes the flag first; the resume path enters the game without the title splash', () => {
  const consumed = bootSrc.indexOf('consumeResumeAfterUpdate(');
  assert.ok(consumed > 0 && consumed < bootSrc.indexOf('showTitle('), 'read before any splash');
  const resumeBranch = bootSrc.slice(bootSrc.indexOf("if (mode === 'resume')"), bootSrc.indexOf('startTitleMusic('));
  assert.match(resumeBranch, /enterGame\(false\)/);
  assert.match(resumeBranch, /return;/);
  assert.doesNotMatch(resumeBranch, /showTitle\(/);
  assert.match(resumeBranch, /setMuted\(game\.muted\)/, 'sound settings applied before audio starts');
});

test('the normal path still shows the tap-to-start splash; the tap and the resume share enterGame', () => {
  assert.match(bootSrc, /showTitle\(root, \{[\s\S]*onStart: \(\) => enterGame\(true\)/);
  const enter = bootSrc.slice(bootSrc.indexOf('function enterGame('));
  assert.match(enter, /splashUp = false/);
  assert.match(enter, /classList\.remove\('booting'\)/);
  assert.match(enter, /startAudio\(\)/);
  assert.match(enter, /startGame\(\)/);
});

test('audio after a splash-less start: the first touch re-wakes it if the WebView held it back', () => {
  const sa = main.slice(main.indexOf('function startAudio'), main.indexOf('let hiddenAt'));
  assert.match(sa, /initAudio\(\)/);
  assert.match(sa, /addEventListener\('pointerdown'[\s\S]*initAudio\(\)[\s\S]*once: true/);
});

test('only an update started from inside the game (not from under the splash) sets the flag', () => {
  const ctl = main.slice(main.indexOf('new UpdateController({'));
  assert.match(ctl, /markResume: async \(\) => \{\s*if \(splashUp \|\| !game\.introSeen\) return;[\s\S]*?markResumeAfterUpdate\(localStorage/);
  assert.match(ctl, /clearResume: \(\) => \{ clearResumeAfterUpdate\(localStorage\)/);
});
