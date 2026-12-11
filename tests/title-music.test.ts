// Title music on the splash (Todd 2026-12-10: "there's no music playing on it. The music doesn't
// start until you tap the splash screen"). The boot path starts the title theme with no user
// gesture, respects the Sound / Music settings, retries if the platform holds the context back, and
// the new title theme loops cleanly. Uses a stand-in AudioContext (any node or param is a stub).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { startTitleMusic, type TitleAudio } from '../src/titleMusic';
import { AudioLifecycle } from '../src/audioLifecycle';
import { compileTheme, parseForm, parseLine } from '../src/music/compose';
import { THEMES } from '../src/music/themes/index';
import { MODES } from '../src/music/theory';

function stub(): any {
  const f: any = function () { return stub(); };
  return new Proxy(f, {
    get(_t, k) {
      if (k === 'value') return 0;
      if (k === Symbol.toPrimitive) return () => 0;
      if (k === 'length') return 0;
      return stub();
    },
    set() { return true; },
    apply() { return stub(); },
  });
}

class FakeCtx {
  static last: FakeCtx | null = null;
  /** Like a WebView that still wants a gesture: resume() fails while true. */
  static blocked = false;
  state: 'running' | 'suspended' | 'closed' = FakeCtx.blocked ? 'suspended' : 'running';
  currentTime = 0;
  sampleRate = 8000;
  baseLatency = 0;
  destination = stub();
  resumes = 0;
  private listeners: Array<() => void> = [];
  constructor() { FakeCtx.last = this; }
  suspend() { this.state = 'suspended'; this.listeners.forEach(f => f()); return Promise.resolve(); }
  resume() {
    this.resumes++;
    if (FakeCtx.blocked) return Promise.reject(new Error('NotAllowedError'));
    this.state = 'running'; this.listeners.forEach(f => f()); return Promise.resolve();
  }
  addEventListener(_n: string, f: () => void) { this.listeners.push(f); }
  createBuffer(_ch: number, len: number) { const d = new Float32Array(len); return { getChannelData: () => d, length: len, duration: len / this.sampleRate }; }
  createPeriodicWave() { return stub(); }
}
Object.setPrototypeOf(FakeCtx.prototype, new Proxy({}, { get: () => () => stub() }));
(globalThis as any).AudioContext = FakeCtx;

const audio = await import('../src/audio');
const realAudio: TitleAudio = audio;
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

test('startTitleMusic: settings first, then the title, then the context, with no gesture', () => {
  const calls: string[] = [];
  const spy: TitleAudio = {
    setMuted: m => calls.push(`muted:${m}`),
    setMusicEnabled: on => calls.push(`music:${on}`),
    setMusic: t => calls.push(`track:${t}`),
    initAudio: () => calls.push('init'),
  };
  startTitleMusic(spy, { muted: false, music: true });
  assert.deepEqual(calls, ['muted:false', 'music:true', 'track:title', 'init']);
});

test('boot() starts the title music itself, not only on the splash tap', () => {
  const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
  const boot = main.slice(main.indexOf('function boot()'), main.indexOf('showTitle(', main.indexOf('function boot()')));
  assert.match(boot, /startTitleMusic\(/, 'boot() must start the title music before the splash shows');
  const java = readFileSync(new URL('../android/app/src/main/java/com/tbse/idlefantasy/MainActivity.java', import.meta.url), 'utf8');
  assert.match(java, /setMediaPlaybackRequiresUserGesture\(false\)/, 'the WebView must allow audio before a tap');
});

test('sound off (muted): the context is made but stays suspended, nothing plays', async () => {
  startTitleMusic(realAudio, { muted: true, music: true });
  const c = FakeCtx.last!;
  assert.ok(c, 'context created at boot');
  await sleep(10);
  assert.equal(c.state, 'suspended');
  assert.equal(audio.musicLab.info()?.theme ?? null, null);
});

test('music off: sound on but the title theme is not scheduled', () => {
  startTitleMusic(realAudio, { muted: false, music: false });
  assert.equal(FakeCtx.last!.state, 'running');
  assert.equal(audio.musicLab.info()?.theme ?? null, null);
});

test('sound and music on: the title theme plays on the splash with no tap', () => {
  startTitleMusic(realAudio, { muted: false, music: true });
  assert.equal(FakeCtx.last!.state, 'running');
  assert.equal(audio.musicLab.info()?.theme, 'title');
  assert.equal(audio.musicLab.context().scene, 'title');
});

test('the context held back by the platform is retried until it runs', async () => {
  const c = FakeCtx.last!;
  audio.setAppBackground(true);
  assert.equal(c.state, 'suspended');
  FakeCtx.blocked = true;
  audio.setAppBackground(false);
  audio.initAudio();
  assert.equal(c.state, 'suspended');
  const before = c.resumes;
  await sleep(audio.AUTOPLAY_RETRY_MS * 2 + 50);
  assert.ok(c.resumes > before, 'kept asking');
  FakeCtx.blocked = false;
  await sleep(audio.AUTOPLAY_RETRY_MS * 2 + 50);
  assert.equal(c.state, 'running');
  assert.equal(audio.musicLab.info()?.theme, 'title');
  // Muted while blocked: no retries wake it.
  audio.setMuted(true);
  await sleep(200);
  const n = c.resumes;
  await sleep(audio.AUTOPLAY_RETRY_MS * 2);
  assert.equal(c.resumes, n);
  assert.equal(c.state, 'suspended');
  audio.setAppBackground(true);                 // stop the scheduler so the process exits
});

test('audio focus loss silences the game; a touch does not override it, regaining focus does', () => {
  const calls: boolean[] = [];
  const life = new AudioLifecycle(a => calls.push(a));
  life.set('nofocus', true);
  assert.deepEqual(calls, [true]);
  life.foreground();                            // a tap while a call holds focus
  assert.equal(life.away, true);
  assert.ok(life.has('nofocus'));
  life.set('nofocus', false);
  assert.deepEqual(calls, [true, false]);
});

// ---- the theme itself ------------------------------------------------------------------

const def = THEMES.title;
const score = compileTheme(def);

test('title theme: 60-90 s loop, whole bars, every section line exactly fills its bars', () => {
  const secs = score.totalSteps * score.stepSec;
  assert.ok(secs >= 60 && secs <= 90, `loop ${secs.toFixed(1)} s`);
  assert.equal(score.totalSteps % score.stepsPerBar, 0);
  const spb = score.stepsPerBar;
  const form = parseForm(def.form);
  const bars = form.reduce((a, f) => a + def.sections[f.section].bars, 0);
  assert.equal(score.totalSteps, bars * spb, 'score length = sum of section bars');
  for (const [name, s] of Object.entries(def.sections)) {
    const n = MODES[s.mode ?? def.mode].length;
    for (const part of ['lead', 'counter'] as const) {
      const src = s[part];
      if (!src || /^(guide|thirds|sixths|canon)/.test(src)) continue;
      const line = parseLine(src, n, spb, `${name} ${part}`);
      const len = line.reduce((a, x) => Math.max(a, x.t + x.d), 0);
      assert.equal(len, s.bars * spb, `${name} ${part}: ${len} steps for ${s.bars} bars`);
    }
    const chordBars = s.chords.split('|').length;
    assert.equal(chordBars, s.bars, `${name}: ${chordBars} chord bars for ${s.bars} bars`);
  }
});

test('title theme: the seam is clean (ends on I in D, starts on I in D, nothing rings past the loop)', () => {
  const first = score.chords[0];
  const last = score.chords[score.chords.length - 1];
  assert.equal(first.symbol, 'I');
  assert.equal(last.symbol, 'I');
  assert.equal(first.key, last.key);
  assert.equal(score.sections[0].key, score.sections[score.sections.length - 1].key);
  for (const e of score.events) {
    const end = 'd' in e ? e.t + e.d : e.t;
    assert.ok(end <= score.totalSteps + 1e-6, `event at ${e.t} runs past the loop end`);
  }
  // A prelude: the harp alone opens the theme (no melody in the first bar).
  const lead = def.channels.findIndex(c => c.role === 'lead');
  const arp = def.channels.findIndex(c => c.role === 'arp');
  const bar1 = score.events.filter(e => e.t < score.stepsPerBar);
  assert.ok(!bar1.some(e => e.ch === lead), 'melody waits for the prelude');
  assert.ok(bar1.filter(e => e.ch === arp).length >= 12, 'arpeggio sweeps from the first bar');
});
