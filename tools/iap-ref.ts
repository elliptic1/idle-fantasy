// Prints reference IAP grant sizes at the sim's early/mid/late states (design/05 §8).
import * as E from '../src/economy';
import { PRODUCTS } from '../src/iap/catalog';
const g = E.newGame(0, 7);
let t = 0, lastBuy = 0;
const marks = new Map<number, string>();
while (g.unlocked < 9 && t < 40 * 3600) {
  const r = E.rates(g); const dt = 1 / r.kps; t += dt;
  E.earnXp(g, r.xp * dt); E.earnGold(g, r.gold * dt); E.recordKill(g, 1);
  if (t - lastBuy > 60) { lastBuy = t; E.levelAll(g); E.upgradeBest(g); }
  if (E.bossReady(g)) { if (E.partyDps(g) * E.BOSS_TIME >= E.monsterHp(g.region, 3)) E.defeatBoss(g); else E.bossRetreat(g); }
  if ([1, 4, 7].includes(g.unlocked) && !marks.has(g.unlocked)) {
    const rr = E.rates(g);
    marks.set(g.unlocked, `R${g.unlocked} (${(t / 3600).toFixed(1)}h in): ${rr.xp.toFixed(1)} XP/s, ${rr.gold.toFixed(1)} gold/s | ` +
      PRODUCTS.map(p => `${p.name}: ${E.format(((p.grant.xpHours ?? 0) + (p.grant.skipHours ?? 0)) * 3600 * rr.xp)} XP/${E.format(((p.grant.goldHours ?? 0) + (p.grant.skipHours ?? 0)) * 3600 * rr.gold)} G`).join('; '));
  }
}
console.log([...marks.values()].join('\n'));
