// Usage: npx tsx tools/walk-sample-check.ts [seeds=1-4]: how often the long route's tile sample (gen.ts groundSample) differs from the ground walked on (tileAt, altitudeAt), per palette.
import { altitudeAt, BLOCKED, groundSample, planet, regionAt, tileAt, WATER } from '../src/bigworld/gen';
import { placesOf } from '../src/bigworld/places';
import { tileOf } from '../src/bigworld/sphere';
const [a, b] = (process.argv[2] ?? '1-4').split('-').map(Number), o = { tile: 0, alt: 0 };
const by = new Map<string, number[]>(); let ms = 0, n = 0;
for (let seed = a; seed <= b; seed++) {
  const seen = new Map<number, number>();
  for (const q of placesOf(seed)) {
    const pal = planet(seed).regions[regionAt(seed, q.p)]?.palette ?? -1;
    if ((seen.get(pal) ?? 0) >= 4) continue; seen.set(pal, (seen.get(pal) ?? 0) + 1);
    const t = tileOf(q.p), k = String(pal), r = by.get(k) ?? [0, 0, 0, 0]; by.set(k, r);
    for (let y = -90; y <= 90; y += 5) for (let x = -90; x <= 90; x += 5) {
      const i = t.i + x, j = t.j + y, t0 = performance.now(); groundSample(seed, t.face, i, j, o); ms += performance.now() - t0; n++;
      const u = tileAt(seed, t.face, i, j); if (WATER[u]) continue;
      r[0]++; if (BLOCKED[u] && !BLOCKED[o.tile]) r[1]++; if (!BLOCKED[u] && BLOCKED[o.tile]) r[2]++; if (Math.abs(altitudeAt(seed, t.face, i, j) - o.alt) > 0.6) r[3]++;
    }
  }
}
for (const [k, r] of [...by].sort((x, y) => y[1][1] / y[1][0] - x[1][1] / x[1][0])) console.log(`${k.padEnd(16)} tiles ${r[0]}  unseen rock ${(100 * r[1] / r[0]).toFixed(1)}%  phantom rock ${(100 * r[2] / r[0]).toFixed(1)}%  wrong height ${(100 * r[3] / r[0]).toFixed(1)}%`);
console.log(`groundSample ${(ms / n * 1000).toFixed(0)} us each`);
