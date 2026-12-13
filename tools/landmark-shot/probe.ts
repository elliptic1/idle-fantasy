import { planet, regionAt } from '../../src/bigworld/gen';
import { placesOf, homeOf } from '../../src/bigworld/places';
import { angle, RADIUS } from '../../src/bigworld/sphere';
for (const seed of (process.argv[2] ?? '3,5,7,4242').split(',').map(Number)) {
  const pl = planet(seed), home = homeOf(seed);
  const all = placesOf(seed);
  const near = all.filter(q => ['town', 'port', 'castle', 'ruins'].includes(q.kind)).map(q => ({ n: q.name, k: q.kind, t: q.tier, d: Math.round(angle(q.p, home.p) * RADIUS), r: pl.regions[q.region].name })).sort((a, b) => a.d - b.d).slice(0, 8);
  console.log(seed, 'home', home.name, home.tier, pl.regions[regionAt(seed, home.p)].name, JSON.stringify(near));
}
