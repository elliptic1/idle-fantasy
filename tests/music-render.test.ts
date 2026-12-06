// Offline render smoke test: every theme through the real engine and synth
// (node-web-audio-api OfflineAudioContext). Non-silent, no clipping, and
// loudness consistent across themes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { OfflineAudioContext } from 'node-web-audio-api';
import { renderTheme, stats, RAW_SCALE, type OfflineCtor } from '../src/music/offline.ts';
import { THEME_IDS } from '../src/music/themes/index.ts';

const Ctor = OfflineAudioContext as unknown as OfflineCtor;
const SR = 22050;

test('every theme renders: audible, unclipped, loudness within ±3 dB', async () => {
  const levels: Array<[string, number]> = [];
  for (const id of THEME_IDS) {
    const raw = await renderTheme(Ctor, id, { seconds: 10, sampleRate: SR, offset: 6, raw: true });
    const s0 = stats(raw, 0.5);
    const st = { ...s0, peak: s0.peak * RAW_SCALE, rmsDb: s0.rmsDb + 20 * Math.log10(RAW_SCALE) };
    assert.ok(st.silentFraction < 0.25, `${id}: ${(st.silentFraction * 100).toFixed(0)}% silent`);
    assert.ok(st.rmsDb > -40, `${id}: too quiet (${st.rmsDb.toFixed(1)} dB)`);
    // Raw music sum at unity gain stays within 2x full scale; the game mixes
    // it at -18 dB (x0.126) under SFX, so it never reaches the compressor hot.
    assert.ok(st.peak < 2.0, `${id}: raw peak ${st.peak.toFixed(2)}`);
    levels.push([id, st.rmsDb]);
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
