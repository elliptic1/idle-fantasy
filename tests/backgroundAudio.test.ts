// Screen off / app in the background: music and sound effects stop, and come back on return only if
// sound was on. Uses a stand-in AudioContext (any node, param or method is a harmless stub).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AudioLifecycle } from '../src/audioLifecycle';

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
  state: 'running' | 'suspended' | 'closed' = 'running';
  currentTime = 0;
  sampleRate = 8000;
  baseLatency = 0;
  destination = stub();
  suspends = 0;
  resumes = 0;
  private listeners: Array<() => void> = [];
  constructor() { FakeCtx.last = this; }
  suspend() { this.suspends++; this.state = 'suspended'; this.listeners.forEach(f => f()); return Promise.resolve(); }
  resume() { this.resumes++; this.state = 'running'; this.listeners.forEach(f => f()); return Promise.resolve(); }
  addEventListener(_n: string, f: () => void) { this.listeners.push(f); }
  createBuffer(_ch: number, len: number) { const d = new Float32Array(len); return { getChannelData: () => d, length: len, duration: len / this.sampleRate }; }
  createPeriodicWave() { return stub(); }
}
// Anything the graph builder asks for that FakeCtx lacks (createGain, createOscillator, ...) is a stub.
Object.setPrototypeOf(FakeCtx.prototype, new Proxy({}, { get: () => () => stub() }));
(globalThis as any).AudioContext = FakeCtx;

const audio = await import('../src/audio');

test('AudioLifecycle: one apply per real change, away while any signal is set', () => {
  const calls: boolean[] = [];
  const life = new AudioLifecycle(a => calls.push(a));
  life.set('paused', true);       // Activity.onPause (screen off)
  life.set('hidden', true);       // visibilitychange
  life.set('inactive', true);     // appStateChange false (onStop)
  assert.deepEqual(calls, [true]);
  life.set('hidden', false);      // visible again, but the activity has not resumed yet
  assert.deepEqual(calls, [true]);
  life.set('paused', false);
  life.set('inactive', false);
  assert.deepEqual(calls, [true, false]);
  life.set('inactive', false);    // repeated events: no double resume
  assert.deepEqual(calls, [true, false]);
});

test('AudioLifecycle: starts away when the page loads hidden; a touch clears stale signals', () => {
  const calls: boolean[] = [];
  const life = new AudioLifecycle(a => calls.push(a), true);
  assert.deepEqual(calls, [true]);
  life.set('hidden', false);
  assert.deepEqual(calls, [true, false]);
  life.set('pagehide', true);
  life.set('frozen', true);
  life.foreground(['frozen']);
  assert.equal(life.away, true);
  life.foreground();
  assert.deepEqual(calls, [true, false, true, false]);
});

test('background suspends the AudioContext; return resumes it when sound is on', () => {
  audio.setMuted(false);
  audio.initAudio();
  const c = FakeCtx.last!;
  assert.ok(c, 'context created');
  assert.equal(c.state, 'running');
  audio.setAppBackground(true);
  assert.equal(c.state, 'suspended');
  assert.equal(audio.audioInBackground(), true);
  const s = c.suspends;
  audio.setAppBackground(true);                 // second event (e.g. visibilitychange after pause)
  assert.equal(c.state, 'suspended');
  assert.equal(c.suspends, s, 'already suspended: no extra suspend');
  // Nothing wakes it while away: a stray initAudio (tap handler), unmuting, sfx.
  audio.initAudio();
  audio.setMuted(false);
  audio.sfx('select');
  assert.equal(c.state, 'suspended');
  // Something else (the OS) resumes it while away: it is put back to sleep.
  void c.resume();
  assert.equal(c.state, 'suspended');
  const r = c.resumes;
  audio.setAppBackground(false);
  assert.equal(c.state, 'running');
  assert.equal(c.resumes, r + 1);
  audio.setAppBackground(false);                // duplicate resume event
  assert.equal(c.resumes, r + 1, 'no double resume');
});

test('muted stays muted: returning to the game does not resume the context', async () => {
  const c = FakeCtx.last!;
  audio.setMuted(true);
  await new Promise(r => setTimeout(r, 150));   // setMuted suspends after its fade
  assert.equal(c.state, 'suspended');
  audio.setAppBackground(true);
  audio.setAppBackground(false);
  assert.equal(c.state, 'suspended');
  assert.equal(audio.audioInBackground(), false);
  audio.setMuted(false);                        // turning sound on later still works
  assert.equal(c.state, 'running');
  audio.setAppBackground(true);
  assert.equal(c.state, 'suspended');
  audio.setAppBackground(false);
  assert.equal(c.state, 'running');
  audio.setAppBackground(true);                 // leave the timer stopped so the test process exits
});
