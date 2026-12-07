// Balance check for design §4.5. Run: npx tsx tools/balance.ts [seed]
// 1. A party that never spends: how far and how long until it stalls (first wipe, farm mode)?
// 2. An engaged player: online 30 min twice a day (spending everything at each login), offline in
//    between. How does the frontier (max danger reached) move over the weeks?
import * as E from '../src/economy';
import { offlineWalk } from '../src/bigworld/offline';
import { danger, planet } from '../src/bigworld/gen';
import { placeForRegion } from '../src/bigworld/place';
import { angle, RADIUS } from '../src/bigworld/sphere';

const seed = Number(process.argv[2] ?? 7);
const pl = planet(seed);
const fresh = () => { const g = E.newGame(0, seed); g.world = { ...placeForRegion(seed, 0) }; return g; };
const dist = (g: E.Game) => Math.round(angle(g.world!.p, pl.spawn) * RADIUS);

// 1. Never spending: simulate live play in 5-minute steps (no tile cap online).
{
  const g = fresh();
  let t = 0, first = -1, farmAt = -1, maxD = 0, maxDist = 0;
  const log: string[] = [];
  while (t < 6 * 3600) {
    const r = offlineWalk(g, 300, t * 1000 + 1e12, Infinity);
    t += 300;
    maxDist = Math.max(maxDist, dist(g));
    maxD = Math.max(maxD, danger(seed, g.world!.p, pl.spawn));
    if (r.wipes && first < 0) first = t;
    if (r.farm && farmAt < 0) farmAt = t;
    if (t % 1800 === 0) log.push(`${(t / 60).toFixed(0)}m: dist ${dist(g)} danger ${danger(seed, g.world!.p, pl.spawn).toFixed(2)} hp ${(g.hp ?? 1).toFixed(2)} farm ${r.farm}`);
  }
  console.log(`NEVER SPENDS (P ${E.partyPower(g).toFixed(2)}): first wipe ${first < 0 ? 'none' : (first / 60).toFixed(0) + ' min'}, farm mode ${farmAt < 0 ? 'never' : (farmAt / 60).toFixed(0) + ' min'}, max distance ${maxDist}, max danger ${maxD.toFixed(2)}`);
  console.log('  ' + log.join('\n  '));
}

// 2. Engaged: two 30-minute sessions a day; spend at the start of each and every 5 minutes, and steer
//    toward the frontier while playing.
{
  const g = fresh();
  let day = 0, maxD = 0;
  const report: string[] = [];
  const spend = () => { E.levelAll(g); E.upgradeBest(g); for (const s of E.stashed(g)) E.equipFound(g, s); };
  for (let d = 1; d <= 42; d++) {
    day = d;
    for (const session of [0, 1]) {
      const start = (d * 86400 + session * 43200) * 1000 + 1e12;
      // Offline since the last session (~11.5 h), the same simulation, capped at 600 tiles.
      offlineWalk(g, 11.5 * 3600, start);
      const away = E.idleRewards(g, E.effectiveSeconds(11.5 * 3600));
      E.earnXp(g, away.xp); E.earnGold(g, away.gold);
      for (let m = 0; m < 30; m += 5) {
        spend();
        offlineWalk(g, 300, start + m * 60_000, Infinity, { seek: true });
        const r = E.rates(g);
        E.earnXp(g, r.xp * 300); E.earnGold(g, r.gold * 300);
        E.recordKill(g, g.level);
        maxD = Math.max(maxD, danger(seed, g.world!.p, pl.spawn));
      }
    }
    if ([1, 2, 3, 5, 7, 10, 14, 21, 28, 35, 42].includes(d)) {
      report.push(`day ${d}: P ${E.partyPower(g).toFixed(2)} T ${E.partyToughness(g).toFixed(2)} renown ${g.renown} lv ${g.heroes.map(h => h.level).join('/')} frontier danger ${maxD.toFixed(2)} dist ${dist(g)} wipes ${(g.world!.wipes ?? []).length}`);
    }
  }
  console.log(`ENGAGED (2 x 30 min/day, ${day} days):`);
  console.log('  ' + report.join('\n  '));
}
