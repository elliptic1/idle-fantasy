// Regenerate the "Themes at a glance" table in docs/music-design.md from theme data.
// Usage: npx tsx tools/music-docs.ts
import { readFileSync, writeFileSync } from 'node:fs';
import { THEMES, THEME_IDS } from '../src/music/themes/index.ts';
import { getScore } from '../src/music/engine.ts';

const WHERE: Record<string, string> = {
  title: 'Title screen', prologue: 'Intro / prologue', camp: '"While you were away" camp',
  meadow: 'Grassland biome (Sunpetal-like)', forest: 'Forest biome (Briarwood-like)', desert: 'Desert biome (Amber Dunes-like)',
  swamp: 'Swamp/fen biome (Moonfen-like)', snow: 'Snow biome (Rimecrest-like)', volcanic: 'Volcanic/ash biome (Ember Ruins-like)',
  shoals: 'Coast/shoals biome (Glasscoral-like)', steppe: 'Highland steppe biome (Skyspire-like)', crater: 'Starfall crater biome',
  veil: 'Veil-like lands near the antipode', dread: 'Dread zones on land', maelstrom: 'Maelstrom waters (Dread at sea)',
  ocean: 'Sailing / ocean regions', town: 'Towns', port: 'Ports', dungeon: 'Dungeon delves',
  battle: 'Long or elite fights on land', seaBattle: 'Long fights with sea monsters', guardian: 'Guardian (boss) fights', seaGuardian: 'Ocean guardians (great sea monsters)',
};
const rows = THEME_IDS.map(id => {
  const d = THEMES[id];
  const s = getScore(id);
  const keys = [...new Set(s.sections.map(x => x.key))].join(' → ');
  const m = d.meter;
  const meter = `${m.beats}/${m.unit}${m.groups && m.groups.length > 1 && m.groups.some(g => g !== m.groups![0]) ? ` (${m.groups.join('+')})` : ''}${d.swing ? ', swing' : ''}`;
  return `| ${d.title} | ${WHERE[id] ?? ''} | ${keys} | ${meter}, ${d.bpm} bpm/${m.unit === 8 ? 'eighth' : 'quarter'}, ~${Math.round(s.totalSteps * s.stepSec)} s loop |`;
});
const doc = readFileSync('docs/music-design.md', 'utf8');
const out = doc.replace(/(\| --- \| --- \| --- \| --- \|\n)([\s\S]*?)(\n\n## Per-theme notes)/, (_, h, _old, tail) => h + rows.join('\n') + tail)
  .replace('<!-- THEME_TABLE -->\n', '');
writeFileSync('docs/music-design.md', out);
console.log(`${rows.length} rows`);
