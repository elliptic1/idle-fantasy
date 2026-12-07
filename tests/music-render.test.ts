// Offline render smoke test: every theme through the real engine and synth
// (node-web-audio-api OfflineAudioContext). Non-silent, no clipping, and
// loudness consistent across themes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { OfflineAudioContext } from 'node-web-audio-api';
import { renderTheme, stats, RAW_SCALE, type OfflineCtor } from '../src/music/offline.ts';
import { THEME_IDS } from '../src/music/themes/index.ts';
import { getScore } from '../src/music/engine.ts';

const Ctor = OfflineAudioContext as unknown as OfflineCtor;
const SR = 22050;

test('every theme renders: audible, unclipped, loudness within ±3 dB', async () => {
  const levels: Array<[string, number]> = [];
  for (const id of THEME_IDS) {
    const sc = getScore(id);
    const loop = sc.totalSteps * sc.stepSec;
    let energy = 0;
    for (const frac of [0.1, 0.45, 0.75]) {
      const raw = await renderTheme(Ctor, id, { seconds: 6, sampleRate: SR, offset: loop * frac, raw: true, energy: 0.3 });
      const s0 = stats(raw, 0.5);
      const peak = s0.peak * RAW_SCALE;
      assert.ok(s0.silentFraction < 0.25, `${id}@${frac}: ${(s0.silentFraction * 100).toFixed(0)}% silent`);
      // Raw music sum at unity gain stays within 2x full scale; the game mixes
      // it at -18 dB (x0.126) under SFX, so it never reaches the compressor hot.
      assert.ok(peak < 2.0, `${id}@${frac}: raw peak ${peak.toFixed(2)}`);
      energy += (s0.rms * RAW_SCALE) ** 2;
    }
    const db = 10 * Math.log10(energy / 3);
    assert.ok(db > -40, `${id}: too quiet (${db.toFixed(1)} dB)`);
    levels.push([id, db]);
  }
  const sorted = levels.map(l => l[1]).sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)];
  for (const [id, db] of levels) {
    assert.ok(Math.abs(db - median) <= 3, `${id}: ${db.toFixed(1)} dB vs median ${median.toFixed(1)} dB`);
  }
});

test('full output chain never clips, including transitions and max danger', async () => {
  const buf = await renderTheme(Ctor, 'meadow', {
    seconds: 14, sampleRate: SR, energy: 1,
    script: [
      { t: 3, theme: 'battle', kind: 'stinger' },
      { t: 7, theme: 'meadow', kind: 'resume', energy: 0.2 },
      { t: 10, theme: 'desert', kind: 'bar' },
    ],
  });
  const st = stats(buf);
  assert.ok(st.peak < 1.0, `peak ${st.peak}`);
  assert.ok(st.silentFraction < 0.2, 'transitions must not drop out');
});
