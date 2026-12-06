import * as E from '../src/economy';
const g = E.newGame(0, 7);
let t = 0, lastBuy = 0, chestT = 0, chestN = 0;
const log: string[] = [];
while (t < 40 * 3600 && g.unlocked < 9) {
  const r = E.rates(g);
  const dt = 1 / r.kps; t += dt;
  const avg = 1 + E.BIG_CHANCE * (E.SIZE_HP[2] - 1);
  E.earnXp(g, r.xp * dt); E.earnGold(g, r.gold * dt); E.recordKill(g, 1);
  if (t - chestT > 75) { chestT = t; chestN++; if (chestN % 3 === 0) { const s = chestN % 12; E.loot(g, s, E.lootTier(g.region, chestN)); } }
  if (t - lastBuy > 60) { lastBuy = t; E.levelAll(g); E.upgradeBest(g); }
  if (E.bossReady(g)) {
    const need = E.monsterHp(g.region, 3);
    if (E.partyDps(g) * E.BOSS_TIME >= need) { E.defeatBoss(g); log.push(`R${g.unlocked} at ${(t/3600).toFixed(2)}h  lv=${g.heroes.map(h=>h.level)} dps=${E.partyDps(g).toFixed(0)} xp/s=${E.rates(g).xp.toFixed(1)} gold/s=${E.rates(g).gold.toFixed(1)} pool xp=${E.format(g.xp)} gear=${g.gear.map(r=>r.level+'t'+r.tier).slice(0,3)}`); }
    else E.bossRetreat(g);
  }
}
console.log(log.join('\n')); console.log('end', (t/3600).toFixed(1), 'h unlocked', g.unlocked, 'kills/s', E.rates(g).kps.toFixed(2), 'caps', E.levelCap(g), E.gearCap(g));
