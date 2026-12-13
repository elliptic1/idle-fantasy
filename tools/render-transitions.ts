// Render a 60 s demo of transitions: grassland -> forest (pivot bridge),
// danger layers rising, a long fight (stinger) and the return (resume),
// then forest -> desert. Usage: npx tsx tools/render-transitions.ts <out.wav>
import { writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { OfflineAudioContext } from 'node-web-audio-api';
import { renderTheme, stats, toWav, type OfflineCtor } from '../src/music/offline.ts';

const out = process.argv[2] ?? 'transitions.wav';
const buf = await renderTheme(OfflineAudioContext as unknown as OfflineCtor, 'meadow', {
  seconds: 60,
  script: [
    { t: 10, theme: 'forest', kind: 'bar' },
    { t: 18, energy: 0.5 },
    { t: 24, energy: 0.95 },
    { t: 30, theme: 'battle', kind: 'stinger' },
    { t: 42, theme: 'forest', kind: 'resume', energy: 0 },
    { t: 51, theme: 'desert', kind: 'bar' },
  ],
});
const st = stats(buf);
writeFileSync(out, toWav(buf, Math.min(4, 0.89 / st.peak)));
try { execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', out, '-b:a', '160k', out.replace(/\.wav$/, '.mp3')]); } catch { /* wav only */ }
console.log(`peak ${st.peak.toFixed(3)} rms ${st.rmsDb.toFixed(1)} dB`);
