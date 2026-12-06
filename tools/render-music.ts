// Render theme previews offline with the real engine (node-web-audio-api).
// Usage: npx tsx tools/render-music.ts <outDir> [seconds] [themeId...]
// Writes <id>.wav (and <id>.mp3 if ffmpeg exists). Not part of the app bundle.
import { mkdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { OfflineAudioContext } from 'node-web-audio-api';
import { renderTheme, stats, toWav, type OfflineCtor } from '../src/music/offline.ts';
import { THEME_IDS } from '../src/music/themes/index.ts';
import type { ThemeId } from '../src/music/types.ts';

const [outDir = 'music-previews', secStr = '45', ...ids] = process.argv.slice(2);
const seconds = Number(secStr);
mkdirSync(outDir, { recursive: true });
const list = (ids.length ? ids : THEME_IDS) as ThemeId[];
for (const id of list) {
  const t0 = Date.now();
  const buf = await renderTheme(OfflineAudioContext as unknown as OfflineCtor, id, { seconds, energy: Number(process.env.ENERGY ?? 0) });
  const st = stats(buf, 1);
  // Peak-normalise previews to -1 dBFS so they are comfortable to audition.
  const gain = Math.min(4, 0.89 / Math.max(1e-6, st.peak));
  const wav = join(outDir, `${id}.wav`);
  writeFileSync(wav, toWav(buf, gain));
  try {
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', wav, '-codec:a', 'libmp3lame', '-b:a', '160k', join(outDir, `${id}.mp3`)]);
  } catch { /* no ffmpeg: wav only */ }
  console.log(`${id.padEnd(12)} peak ${st.peak.toFixed(3)} rms ${st.rmsDb.toFixed(1)} dB  (${Date.now() - t0} ms)`);
}
