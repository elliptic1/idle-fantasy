// Dev tool: print a compiled theme's form, chords and voice-leading report.
// Usage: npx tsx tools/music-inspect.ts <themeId>
import { compileTheme } from '../src/music/compose.ts';
import { THEMES } from '../src/music/themes/index.ts';
import { midiToName, parallelPerfects } from '../src/music/theory.ts';
import type { ThemeId } from '../src/music/types.ts';

const id = (process.argv[2] ?? 'title') as ThemeId;
const s = compileTheme(THEMES[id]);
console.log(`${id}: ${s.totalSteps / s.stepsPerBar} bars, ${(s.totalSteps * s.stepSec).toFixed(1)} s, ${s.events.length} events`);
for (const sec of s.sections) console.log(`  @bar ${sec.t / s.stepsPerBar + 1} ${sec.name} ${sec.key} ${sec.ops.join(',')}`);
let prev: number[] | null = null;
for (const c of s.chords) {
  const v = [c.bass, ...c.voices];
  const par = prev ? parallelPerfects(prev, v) : [];
  if (process.argv.includes('-v') || par.length) console.log(`  bar ${(c.t / s.stepsPerBar + 1).toFixed(2)} ${c.symbol.padEnd(10)} ${v.map(midiToName).join(' ')} ${c.tags.join(',')} ${par.length ? 'PARALLEL ' + JSON.stringify(par) : ''}`);
  prev = v;
}
