// The audio button's sliders (Todd 2026-12-25): rain, music and battle sounds each have their own volume.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';

function stub(): any {
  return new Proxy(function () {}, {
    get: (_t, k) => k === 'value' || k === 'length' ? 0 : k === Symbol.toPrimitive ? () => 0 : stub(),
    set: () => true, apply: () => stub(),
  });
}
/** Every gain made, in order, with the level it was last told to go to. */
const gains: { level: number }[] = [];
class FakeCtx {
  state = 'running'; currentTime = 0; sampleRate = 8000; destination = stub();
  suspend() { return Promise.resolve(); }
  resume() { return Promise.resolve(); }
  addEventListener() { /* none */ }
  createBuffer(_c: number, n: number) { const d = new Float32Array(n); return { getChannelData: () => d, copyToChannel() {}, length: n, duration: n / 8000 }; }
  createGain() {
    const g = { level: 1 };
    gains.push(g);
    const gain = { get value() { return g.level; }, set value(v) { g.level = v; }, cancelScheduledValues() {}, setValueAtTime() {}, setValueCurveAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {}, setTargetAtTime(v: number) { g.level = v; } };
    return { gain, connect() {}, disconnect() {} };
  }
}
Object.setPrototypeOf(FakeCtx.prototype, new Proxy({}, { get: () => () => stub() }));
(globalThis as any).AudioContext = FakeCtx;
const audio = await import('../src/audio');
const { MUSIC_LEVEL, SFX_LEVEL } = await import('../src/music/mixer');
const { RAIN_LEVEL } = await import('../src/music/rain');

after(() => audio.setAppBackground(true));   // stops the scheduler, or a failed test would never exit

test('cleanMix: missing or broken levels are normal, the rest stay in range', () => {
  assert.deepEqual(audio.cleanMix(undefined), { rain: 1, music: 1, battle: 1 });
  assert.deepEqual(audio.cleanMix({ rain: NaN, music: -3, battle: 99 }), { rain: 1, music: 0, battle: audio.MIX_MAX });
  assert.deepEqual(audio.cleanMix({ rain: '1' as never, music: 0.5 }), { rain: 1, music: 0.5, battle: 1 });
});

test('each slider moves only its own sounds, and a saved mix applies from the first note', () => {
  audio.setMix({ rain: 0.5, music: 1, battle: 1 });   // before the context exists, as at boot
  audio.initAudio();
  const n = gains.length, find = (level: number) => gains.slice(0, n).findIndex(g => Math.abs(g.level - level) < 1e-9);
  const rain = gains[find(RAIN_LEVEL * 0.5)], sfx = gains[find(SFX_LEVEL)];
  const tunes = gains.slice(0, n).filter(g => Math.abs(g.level - MUSIC_LEVEL) < 1e-9);
  assert.ok(rain && sfx);
  assert.equal(tunes.length, 2, 'the music and the far-off fight');
  const [music, farFight] = tunes;
  const levels = () => [rain.level / RAIN_LEVEL, music.level / MUSIC_LEVEL, sfx.level / SFX_LEVEL, farFight.level / MUSIC_LEVEL].map(v => Math.round(v * 100) / 100);
  audio.setMix({ rain: 2, music: 0, battle: 1 });
  assert.deepEqual(levels(), [2, 0, 1, 1]);
  audio.setMix({ rain: 0, music: 2, battle: 0 });     // just the music
  assert.deepEqual(levels(), [0, 2, 0, 0]);
  audio.setMusicEnabled(false);
  assert.deepEqual(levels(), [0, 0, 0, 0]);
  audio.setMusicEnabled(true);                        // Settings > Music keeps the chosen volume
  assert.deepEqual(levels(), [0, 2, 0, 0]);
});

test('the music plays under rain once the player sets the balance, and gives way to it otherwise', () => {
  const rainOn = { precip: 'rain' as const, wet: 1, storm: false, inTown: false, sinceRain: 0, bolts: 0 };
  audio.setMix(null);
  audio.setMusicContext({ scene: 'world', area: 0 });
  audio.setMusic('overworld');
  const dry = gains.map(g => g.level);
  audio.setWeatherAudio(rainOn);
  audio.setMusic('overworld');
  const duck = gains.find((g, i) => dry[i] === 1 && g.level === 0);
  assert.ok(duck, 'normal balance: the area music fades out under rain');
  audio.setMix({ rain: 0 });
  audio.setMusic('overworld');
  assert.equal(duck.level, 1, 'rain turned down: the music is back');
});
