// Glitch-free rain and music (Todd: "scratchy and jumpy... stopping and starting", "sounds like static").
//  - the rain is long, seamless pre-rendered loops of separate drops, not looping hiss;
//  - the music scheduler survives main-thread stalls (1 s lookahead on the audio clock);
//  - a limiter keeps every sample inside [-1, 1];
//  - the screen-off lifecycle never fires during normal play.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { OfflineAudioContext } from 'node-web-audio-api';
import { renderStem, STEM_SECONDS, type StemId } from '../src/music/rainLoops.ts';
import { buildOutput, softClip, softClipCurve } from '../src/music/mixer.ts';
import { MusicEngine } from '../src/music/engine.ts';
import { RainSound } from '../src/music/rain.ts';
import { AudioLifecycle } from '../src/audioLifecycle.ts';

const SR = 22050;

function stepStats(d: Float32Array) {
  let sum = 0;
  for (let i = 1; i < d.length; i++) sum += Math.abs(d[i] - d[i - 1]);
  return { typical: sum / (d.length - 1), seam: Math.abs(d[0] - d[d.length - 1]) };
}
const lowMean = (d: Float32Array, a: number, b: number) => { let s = 0; for (let i = a; i < b; i++) s += d[((i % d.length) + d.length) % d.length]; return s / (b - a); };

test('rain stems: long loops, continuous across the seam, never near full scale', () => {
  for (const id of ['field', 'heavy', 'roof', 'wind'] as StemId[]) {
    const s = renderStem(id, SR);
    assert.ok(s.left.length / SR >= 20, `${id} loop is ${STEM_SECONDS[id]} s`);
    for (const d of [s.left, s.right]) {
      const st = stepStats(d);
      // The jump from the last sample back to the first is an ordinary step, not a click.
      assert.ok(st.seam < st.typical * 3, `${id} seam step ${st.seam.toFixed(4)} vs typical ${st.typical.toFixed(4)}`);
      // And the low band (what the old 4 s loops jumped in) does not lurch at the seam either.
      let jumps = 0, m = 0;
      for (let i = 128; i < d.length - 128; i += 4999) { jumps += Math.abs(lowMean(d, i, i + 128) - lowMean(d, i - 128, i)); m++; }
      const seamJump = Math.abs(lowMean(d, 0, 128) - lowMean(d, -128, 0));
      assert.ok(seamJump < (jumps / m) * 3, `${id} low band at seam ${seamJump.toFixed(4)} vs ${(jumps / m).toFixed(4)}`);
      let peak = 0; for (const v of d) peak = Math.max(peak, Math.abs(v));
      assert.ok(peak <= 0.9 + 1e-6, `${id} peak ${peak}`);
    }
  }
});

test('rain is drops, not static: the field stem is impulsive where hiss is Gaussian', () => {
  const s = renderStem('field', SR);
  const d = s.left;
  let m2 = 0, m4 = 0;
  for (let i = 1; i < d.length; i++) { const v = d[i] - d[i - 1]; m2 += v * v; m4 += v ** 4; }
  const n = d.length - 1, kurt = (m4 / n) / (m2 / n) ** 2;
  assert.ok(kurt > 6, `kurtosis of the drop band ${kurt.toFixed(1)} (white noise is 3)`);
  // Deterministic: the same stem every time (no surprise differences between launches).
  const again = renderStem('field', SR);
  assert.equal(again.left[12345], s.left[12345]);
});

test('limiter: transparent below 0.7, never reaches 1 for any input', () => {
  for (const x of [0, 0.1, -0.5, 0.69]) assert.equal(softClip(x), x);
  for (const x of [0.8, 1, 2, 10, -3]) assert.ok(Math.abs(softClip(x)) < 1);
  const c = softClipCurve();
  assert.ok(Math.max(...Array.from(c, Math.abs)) < 1);
});

test('limiter: a deliberately overloaded mix comes out with peaks <= 1', async () => {
  const ctx = new OfflineAudioContext(2, SR, SR);
  const out = buildOutput(ctx as unknown as BaseAudioContext, true, false);
  for (const f of [110, 220, 330, 440]) {
    const o = ctx.createOscillator(); o.type = 'square'; o.frequency.value = f;
    const g = ctx.createGain(); g.gain.value = 3;
    o.connect(g); g.connect(out.master as unknown as AudioNode); o.start();
  }
  const buf = await ctx.startRendering();
  let peak = 0;
  for (let ch = 0; ch < 2; ch++) for (const v of buf.getChannelData(ch)) peak = Math.max(peak, Math.abs(v));
  assert.ok(peak <= 1, `peak ${peak.toFixed(3)}`);
});

/** Any node, param or method is a harmless stub (the engine only needs to place notes). */
function stub(): any {
  const f: any = function () { return stub(); };
  return new Proxy(f, {
    get(_t, k) { if (k === 'value') return 0; if (k === Symbol.toPrimitive) return () => 0; if (k === 'length') return 0; return stub(); },
    set() { return true; },
    apply() { return stub(); },
  });
}

/** Music where the scheduler only gets to run every `stall` seconds (a busy main thread). */
function stalledMusic(lookahead: number, stall: number) {
  const clock = { currentTime: 0, sampleRate: SR, state: 'running' };
  const ctx = new Proxy(clock as any, { get: (t, k) => (k in t ? t[k] : () => stub()) });
  const eng = new MusicEngine(ctx as BaseAudioContext, stub());
  eng.play('meadow', 'cut');
  // Count every note the engine places (voiceEnds gets one entry per note; it is pruned and
  // reassigned now and then, so count pushes rather than its length).
  let notes = 0;
  const e = eng as unknown as { voiceEnds: number[] };
  let arr: number[] = e.voiceEnds;
  const watch = (a: number[]) => { a.push = (...v: number[]) => { notes += v.length; return Array.prototype.push.apply(a, v); }; return a; };
  Object.defineProperty(e, 'voiceEnds', { get: () => arr, set: v => { arr = watch(v); }, configurable: true });
  arr = watch(arr);
  for (let t = 0; t < 16; t += stall) {
    clock.currentTime = t;
    eng.schedule(t + lookahead);
  }
  return notes;
}

test('music: a 1 s lookahead rides out 0.6 s main-thread stalls; the old 0.2 s dropped notes', t => {
  const smooth = stalledMusic(1.0, 0.025);
  const stalledNew = stalledMusic(1.0, 0.6);
  const stalledOld = stalledMusic(0.2, 0.6);
  t.diagnostic(`notes in 16 s: smooth ${smooth}, 0.6 s stalls with 1 s lookahead ${stalledNew}, with 0.2 s lookahead ${stalledOld}`);
  assert.ok(smooth > 20, `reference notes ${smooth}`);
  assert.ok(stalledNew >= smooth * 0.95, `1 s lookahead under stalls kept ${stalledNew}/${smooth} notes`);
  assert.ok(stalledOld < smooth * 0.75, `0.2 s lookahead under stalls kept only ${stalledOld}/${smooth}`);
});

test('rain loops start from stems and need no scheduler to keep going', async () => {
  const ctx = new OfflineAudioContext(2, 6 * SR, SR);
  const out = buildOutput(ctx as unknown as BaseAudioContext, true, false);
  const rain = new RainSound(ctx as unknown as BaseAudioContext, out.master, () => 0.5);
  rain.set({ precip: 'rain', wet: 0.8, storm: false, inTown: false, sinceRain: 0, bolts: 0 });
  assert.deepEqual(rain.playing, ['field', 'heavy']);
  // No schedule() calls at all for 6 s: the rain still plays all the way through.
  const buf = await ctx.startRendering();
  const d = buf.getChannelData(0), w = SR / 4;
  let silent = 0;
  for (let b = 3 * SR; b + w <= d.length; b += w) { let s = 0; for (let i = b; i < b + w; i++) s += d[i] * d[i]; if (Math.sqrt(s / w) < 1e-3) silent++; }
  assert.equal(silent, 0, 'no gaps without a scheduler');
});

test('lifecycle: normal play (visible, taps, foreground events) never silences the game', () => {
  const calls: boolean[] = [];
  const life = new AudioLifecycle(a => calls.push(a));
  for (let i = 0; i < 50; i++) {
    life.foreground();                 // taps
    life.set('hidden', false);         // visibilitychange while visible
    life.set('paused', false);         // App resume
    life.set('inactive', false);       // appStateChange true
    life.set('pagehide', false);       // pageshow
    life.set('frozen', false);         // resume
  }
  assert.deepEqual(calls, []);
});
