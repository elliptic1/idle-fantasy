// Pacing sim for the 1.1 level model: the party explores outward, staying where danger <= P + 0.5.
// Run: npx tsx tools/sim.ts
import * as E from '../src/economy';
const g = E.newGame(0, 7);
let t = 0, lastBuy = 0, chestT = 0, chestN = 0, dist = 0;
const marks = new Map<number, string>();
const dmax = (d: number) => { const s = Math.min(1, d / 16384); return 11 * s * s * (3 - 2 * s); };
while (t < 60 * 3600) {
  const P = E.partyPower(g);
  const D = Math.min(P + 0.5, dmax(dist));
  g.level = E.encounterLevel(D, P);
  const r = E.rates(g);
  const dt = 1 / r.kps; t += dt; dist += dt * 2.25 * 0.4; // ~40% of the time spent walking outward
  E.earnXp(g, r.xp * dt); E.earnGold(g, r.gold * dt); E.recordKill(g, g.level);
  if (t - chestT > 75) { chestT = t; chestN++; if (chestN % 3 === 0) E.loot(g, chestN % 12, E.lootTier(g.level, chestN)); }
  if (t - lastBuy > 60) { lastBuy = t; E.levelAll(g); E.upgradeBest(g); }
  const whole = Math.floor(P);
  if (whole >= 1 && !marks.has(whole)) marks.set(whole, `P${whole} at ${(t / 3600).toFixed(2)}h  L=${g.level.toFixed(2)} renown=${g.renown} lv=${g.heroes.map(h => h.level)} caps=${E.levelCap(g)}/${E.gearCap(g)} dist=${Math.round(dist)} xp/min=${E.format(r.xp * 60)}`);
}
console.log([...marks.values()].join('\n'));
