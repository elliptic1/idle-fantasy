// Raw headroom report: peak (x full scale), RMS dB and silent fraction per theme at max danger.
// Usage: npx tsx tools/music-peaks.ts
import { OfflineAudioContext } from 'node-web-audio-api';
import { renderTheme, stats, RAW_SCALE } from '../src/music/offline.ts';
import { THEME_IDS } from '../src/music/themes/index.ts';
for (const id of THEME_IDS) {
  const b = await renderTheme(OfflineAudioContext as any, id, { seconds: 10, sampleRate: 22050, offset: 6, raw: true, energy: 1 });
  const s = stats(b, 0.5);
  console.log(id.padEnd(12), (s.peak*RAW_SCALE).toFixed(2), (s.rmsDb + 20*Math.log10(RAW_SCALE)).toFixed(1), s.silentFraction.toFixed(2));
}
