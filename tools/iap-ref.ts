// Prints reference IAP grant sizes at early/mid/late party power (design/05 §8), using the 1.1
// level model from tools/sim.ts. Run: npx tsx tools/iap-ref.ts
import * as E from '../src/economy';
import { PRODUCTS } from '../src/iap/catalog';
const g = E.newGame(0, 7);
let t = 0, lastBuy = 0, dist = 0;
const marks = new Map<number, string>();
const dmax = (d: number) => { const s = Math.min(1, d / 16384); return 11 * s * s * (3 - 2 * s); };
while (marks.size < 3 && t < 60 * 3600) {
  const P = E.partyPower(g);
  g.level = E.encounterLevel(Math.min(P + 0.5, dmax(dist)), P);
  const r = E.rates(g); const dt = 1 / r.kps; t += dt; dist += dt * 0.9;
  E.earnXp(g, r.xp * dt); E.earnGold(g, r.gold * dt); E.recordKill(g, g.level);
  if (t - lastBuy > 60) { lastBuy = t; E.levelAll(g); E.upgradeBest(g); }
  const whole = Math.floor(P);
  if ([2, 5, 8].includes(whole) && !marks.has(whole)) {
    marks.set(whole, `P${whole} (${(t / 3600).toFixed(1)}h in): ${r.xp.toFixed(1)} XP/s, ${r.gold.toFixed(1)} gold/s | ` +
      PRODUCTS.map(p => `${p.name}: ${E.format(((p.grant.xpHours ?? 0) + (p.grant.skipHours ?? 0)) * 3600 * r.xp)} XP/${E.format(((p.grant.goldHours ?? 0) + (p.grant.skipHours ?? 0)) * 3600 * r.gold)} G`).join('; '));
  }
}
console.log([...marks.values()].join('\n'));
