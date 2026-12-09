// Render the rain ambience demos (t390u) with the real engine and levels (node-web-audio-api).
// Usage: npx tsx tools/render-rain.ts <outDir>
// Writes rain-day (meadow music -> rain + a near thunder -> clearing with birds and drips -> music
// back), rain-town (rooftop patter in town) and rain-theme (a rainy day with the soft rain theme),
// as .wav and .mp3 when ffmpeg exists. Not part of the app bundle.
import { mkdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { OfflineAudioContext } from 'node-web-audio-api';
import { renderWeather, stats, toWav, type OfflineCtor, type WeatherCue } from '../src/music/offline.ts';
import type { ThemeId } from '../src/music/types.ts';

const [outDir = 'rain-previews'] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const Ctor = OfflineAudioContext as unknown as OfflineCtor;
let seed = 7;
const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
const ramp = (t: number, a: number, b: number) => Math.max(0, Math.min(1, (t - a) / (b - a)));

/** Mirrors audio.ts: the area music gives way while it rains and for 9 s after. */
function cue(area: ThemeId, wetAt: (t: number) => number, o: { town?: boolean; song?: boolean; bolts?: number[] } = {}): WeatherCue {
  let dryAt = Infinity;
  return t => {
    const wet = wetAt(t);
    if (wet > 0.25) dryAt = Infinity; else if (dryAt === Infinity && t > 1 && wetAt(t - 1) > wet) dryAt = t;
    const sinceRain = dryAt === Infinity ? (wet > 0.25 ? 0 : Infinity) : t - dryAt;
    const rainy = wet > 0.3 || sinceRain < 9;
    const theme: ThemeId = rainy && o.song ? 'rain' : area;
    return {
      rain: { precip: 'rain', wet, storm: !!o.bolts?.length, inTown: !!o.town, sinceRain, bolts: (o.bolts ?? []).filter(b => b <= t).length },
      theme, duck: rainy && theme !== 'rain' ? 0 : 1,
    };
  };
}

const demos: [string, number, WeatherCue][] = [
  ['rain-day', 80, cue('meadow', t => 0.85 * ramp(t, 8, 20) * (1 - ramp(t, 46, 56)), { bolts: [31] })],
  ['rain-town', 30, cue('town', t => 0.8 * ramp(t, 2, 8), { town: true })],
  ['rain-theme', 70, cue('meadow', t => 0.7 * ramp(t, 4, 12), { song: true })],
];
for (const [name, seconds, c] of demos) {
  const t0 = Date.now();
  const buf = await renderWeather(Ctor, { seconds, cue: c, rnd });
  const st = stats(buf, 1);
  const gain = Math.min(3, 0.89 / Math.max(1e-6, st.peak));
  const wav = join(outDir, `${name}.wav`);
  writeFileSync(wav, toWav(buf, gain));
  try { execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', wav, '-codec:a', 'libmp3lame', '-b:a', '160k', join(outDir, `${name}.mp3`)]); } catch { /* wav only */ }
  console.log(`${name.padEnd(11)} peak ${st.peak.toFixed(3)} rms ${st.rmsDb.toFixed(1)} dB  (${Date.now() - t0} ms)`);
}
