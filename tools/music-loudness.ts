// Measure every theme's raw RMS (several excerpts, energy 0 and 0.6) and write
// src/music/levels.ts with trims that bring them all to TARGET_DB.
// Usage: npx tsx tools/music-loudness.ts [--write]
import { writeFileSync } from 'node:fs';
import { OfflineAudioContext } from 'node-web-audio-api';
import { renderTheme, stats, RAW_SCALE, type OfflineCtor } from '../src/music/offline.ts';
import { THEME_IDS } from '../src/music/themes/index.ts';
import { getScore } from '../src/music/engine.ts';
import { LEVELS } from '../src/music/levels.ts';

const TARGET_DB = -14.5;
const Ctor = OfflineAudioContext as unknown as OfflineCtor;
const out: Record<string, number> = {};
for (const id of THEME_IDS) {
  const loop = getScore(id).totalSteps * getScore(id).stepSec;
  let sum = 0;
  let n = 0;
  for (const frac of [0.1, 0.45, 0.75]) {
    const buf = await renderTheme(Ctor, id, { seconds: 8, sampleRate: 22050, offset: loop * frac, raw: true, energy: 0.3 });
    const st = stats(buf, 0.5);
    sum += (st.rms * RAW_SCALE) ** 2;
    n++;
  }
  const db = 10 * Math.log10(sum / n) ;
  const current = LEVELS[id] ?? 1;
  const unTrimmed = db - 20 * Math.log10(current);
  const trim = Math.min(3, Math.max(0.25, Math.pow(10, (TARGET_DB - unTrimmed) / 20)));
  out[id] = Math.round(trim * 1000) / 1000;
  console.log(`${id.padEnd(12)} ${db.toFixed(1)} dB (untrimmed ${unTrimmed.toFixed(1)}) -> trim ${out[id]}`);
}
if (process.argv.includes('--write')) {
  const body = Object.entries(out).map(([k, v]) => `  ${k}: ${v},`).join('\n');
  writeFileSync('src/music/levels.ts', `// Per-theme loudness trims (linear), measured by tools/music-loudness.ts so
// every theme sits at the same RMS (±1 dB). Regenerate after recomposing.
import type { ThemeId } from './types';

export const LEVELS: Partial<Record<ThemeId, number>> = {
${body}
};
`);
  console.log('wrote src/music/levels.ts');
}
