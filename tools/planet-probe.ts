// Planet world gen 8 probe: CPU time of the per-seed precompute and of chunks, tile mix in sample areas.
// Run: npx tsx tools/planet-probe.ts [seed]
import { drainOf, generateChunk, planet, Tile, climateNorth } from '../src/bigworld/gen';
import { climate } from '../src/bigworld/climate';
import { tileOf, type V3 } from '../src/bigworld/sphere';
const seed = Number(process.argv[2] ?? 7);
const cpu = () => { const u = process.cpuUsage(); return (u.user + u.system) / 1000; };
let t = cpu();
const pl = planet(seed);
console.log('planet()', (cpu() - t).toFixed(0), 'ms cpu');
t = cpu(); const d = drainOf(seed); console.log('climate+drainage', (cpu() - t).toFixed(0), 'ms cpu');
const names = Object.fromEntries(Object.entries(Tile).filter(([, v]) => typeof v === 'number').map(([k, v]) => [v, k]));
function area(label: string, p: V3, n = 4) {
  const tl = tileOf(p), cx0 = Math.floor(tl.i / 32), cy0 = Math.floor(tl.j / 32);
  const c: Record<string, number> = {};
  const t0 = cpu();
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const ch = generateChunk(seed, tl.face, cx0 + x, cy0 + y);
    for (const v of ch.tiles) c[names[v]] = (c[names[v]] ?? 0) + 1;
  }
  const ms = (cpu() - t0) / (n * n);
  const tot = n * n * 1024;
  console.log(label.padEnd(10), ms.toFixed(1) + 'ms/chunk', Object.entries(c).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${(v / tot * 100).toFixed(0)}%`).join(' '));
}
area('spawn', pl.spawn);
area('spawn2', pl.spawn);
const N3 = climateNorth(seed);
console.log('north', N3.map(v => v.toFixed(2)).join(','));
// Biggest river cells
let best = -1, bi = 0;
for (let k = 0; k < d.acc.length; k++) if (d.line[k] && d.acc[k] > best && !d.lake[k]) { best = d.acc[k]; bi = k; }
const rp: V3 = [d.pts[bi * 3], d.pts[bi * 3 + 1], d.pts[bi * 3 + 2]];
console.log('big river acc', best.toFixed(0), 'width', d.width[bi].toFixed(1), 'at', rp.map(v => v.toFixed(3)).join(','));
area('bigriver', rp, 6);
