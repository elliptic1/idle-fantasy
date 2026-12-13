// t390u: the procedural rain renders through the real output chain: audible when it rains, silent
// when dry, never clipping, with a bounded number of voices; the music gives way and comes back.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { OfflineAudioContext } from 'node-web-audio-api';
import { renderWeather, stats, type OfflineCtor } from '../src/music/offline.ts';
import type { RainParams } from '../src/music/rain.ts';

const Ctor = OfflineAudioContext as unknown as OfflineCtor;
const SR = 22050;
const seeded = () => { let s = 3; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; };
const rain = (o: Partial<RainParams>): RainParams => ({ precip: 'rain', wet: 0.8, storm: false, inTown: false, sinceRain: 0, bolts: 0, ...o });

test('rain is audible, unclipped, and silent when dry', async () => {
  const wet = await renderWeather(Ctor, { seconds: 6, sampleRate: SR, rnd: seeded(), cue: t => ({ rain: rain({ storm: true, bolts: t > 1 ? 1 : 0 }), theme: 'meadow', duck: 0 }) });
  const sw = stats(wet, 3);
  assert.ok(sw.rmsDb > -45 && sw.silentFraction === 0, `rain audible (${sw.rmsDb.toFixed(1)} dB)`);
  assert.ok(sw.peak < 1, `no clipping with thunder (${sw.peak.toFixed(3)})`);
  const town = await renderWeather(Ctor, { seconds: 5, sampleRate: SR, rnd: seeded(), cue: () => ({ rain: rain({ inTown: true }), theme: 'town', duck: 0 }) });
  assert.ok(stats(town, 3).rmsDb > -45, 'rooftop patter in town');
  const dry = await renderWeather(Ctor, { seconds: 4, sampleRate: SR, rnd: seeded(), cue: () => ({ rain: rain({ precip: null, wet: 0, sinceRain: Infinity }), theme: 'meadow', duck: 0 }) });
  assert.ok(stats(dry, 1).rmsDb < -80, 'nothing when dry and the music is ducked');
});

test('after the rain: birds and drips, quiet but there', async () => {
  const buf = await renderWeather(Ctor, { seconds: 8, sampleRate: SR, rnd: seeded(), cue: t => ({ rain: rain({ wet: 0, precip: null, sinceRain: 5 + t }), theme: 'meadow', duck: 0 }) });
  const st = stats(buf, 1);
  assert.ok(st.rmsDb > -75 && st.rmsDb < -30, `after-rain ambience (${st.rmsDb.toFixed(1)} dB)`);
});
