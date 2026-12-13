// Tree variety (2026-12-13): find spots on a seed's planet where each kind of tree grows near the
// party (screenshot spots for tools/tree-shot.mjs). Builds a real Chart at candidate spots and counts
// species within PROP_FULL tiles of its middle.
//   npx tsx tools/tree-spots.ts [seed] [maxRegionsPerPalette]
import { Chart } from '../src/bigworld/stream';
import { nearestLand, planet } from '../src/bigworld/gen';
import { speciesOfCode } from '../src/bigworld/tree-species';
const seed = Number(process.argv[2] ?? 4242), per = Number(process.argv[3] ?? 6);
const pl = planet(seed);
const byPal = new Map<number, number[]>();
for (const r of pl.regions) if (!r.sea) { const l = byPal.get(r.palette) ?? []; l.push(r.id); byPal.set(r.palette, l); }
for (const [pal, ids] of [...byPal].sort((a, b) => a[0] - b[0])) {
  for (const id of ids.slice(0, per)) {
    const p = nearestLand(seed, pl.regions[id].p, 400);
    const c = new Chart(seed, {});
    c.rebuild(p);
    const n = c.n, m = new Map<string, number>();
    for (let y = n / 2 - 30; y < n / 2 + 30; y++) for (let x = n / 2 - 30; x < n / 2 + 30; x++) {
      const sp = speciesOfCode(c.tspec[y * n + x]);
      if (sp) m.set(sp, (m.get(sp) ?? 0) + 1);
    }
    const dark = c.pois.filter(q => ['dungeon', 'lair', 'cave', 'ruins', 'volcano'].includes(q.kind)).map(q => `${q.kind}@${Math.round(q.cx - n / 2)},${Math.round(q.cy - n / 2)}`);
    console.log(`pal ${pal} region ${id} ${pl.regions[id].name}: ${[...m].sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}:${v}`).join(' ')} ${dark.join(' ')}`);
  }
}
