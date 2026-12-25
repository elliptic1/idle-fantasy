// What real money buys, in play time (Todd 2026-12-25: "how much time those gems can save you versus how much
// we're charging"). On the casual-player saves of tools/progress.ts: the party's income, what its next level and
// upgrade cost, and for every paid thing (packs, gem offers, Haste, Hurry) the hours of play it stands for and
// the dollars per hour saved.   npx tsx tools/gem-value.ts [seed=7]
import * as E from '../src/economy';
import * as G from '../src/gems';
import { GEM_PRODUCTS, PRODUCTS } from '../src/iap/catalog';
import { dayIncome, goldOffer, makeQuote, packContext, toCap } from '../src/iap/packs';
import { simulate } from './progress';

const usd = (s: string) => Number(s.replace('$', ''));
/** Dollars per gem at each pack, and the best rate (the big pack). */
export const gemUsd = GEM_PRODUCTS.map(p => usd(p.placeholderUsd) / p.gems);
const f = (n: number, d = 1) => n.toFixed(d);
const pad = (s: string | number, n: number) => String(s).padStart(n);

export function stage(g: E.Game) {
  const r = E.rates(g), day = dayIncome(g);
  const idleXpH = r.xpRaw * 3600, liveXpH = idleXpH * E.LIVE_XP_MULT, liveGoldH = r.gold * 3600 * E.ACTIVE_BONUS;
  return {
    lv: E.partyLevel(g), renown: g.renown, idleXpH, liveXpH, liveGoldH, day,
    level: E.partyLevelCost(g), unit: E.goldUnit(g), chest: E.chestGold(g), boss: E.bossGold(g), room: toCap(g).gold,
  };
}

if (process.argv[1]?.endsWith('gem-value.ts')) {
  const seed = Number(process.argv[2] ?? 7), days = [1, 3, 7, 14, 21, 27];
  const { saves } = simulate(seed, 27, days);
  console.log('GEM PACKS  ' + GEM_PRODUCTS.map((p, i) => `${p.gems} for ${p.placeholderUsd} = ${f(gemUsd[i] * 100, 2)}c/gem (${f(gemUsd[0] / gemUsd[i] * 100 - 100, 0)}% bonus)`).join(' | '));
  console.log(`HURRY  ` + [1, 4, 24, 72, 192].map(h => `${h}h ${G.hurryGems(h * 3600)}g`).join(', ') + `   HASTE ${G.HASTE.gems}g/h   RALLY ${G.RALLY_GEMS}g   WARP ${G.WARP_TIERS.map(t => t.gems).join('/')}g`);
  for (const d of days) {
    const g = saves.get(d)!, s = stage(g), ctx = packContext({ game: g });
    console.log(`\nDAY ${d}: hero Lv ${f(s.lv)}, renown ${s.renown} | XP/h idle ${E.format(s.idleXpH)}, live ${E.format(s.liveXpH)} | gold/h live ${E.format(s.liveGoldH)}`);
    console.log(`  a level for all four ${E.format(s.level)} XP = ${f(s.level / s.idleXpH)} h idle, ${f(s.level / s.liveXpH * 60, 0)} min live | cheapest upgrade ${s.unit} g = ${f(s.unit / s.liveGoldH * 60)} min live | chest ${s.chest} g, boss ${s.boss} g | Armory can still use ${E.format(s.room)} g`);
    console.log(`  a casual day (23.5 h away + 30 min): ${E.format(s.day.xp)} XP, ${E.format(s.day.gold)} g`);
    console.log('  product            price |      XP  (h idle, days) |    gold (upgrades, h live) | $ per casual day');
    for (const p of PRODUCTS) {
      const q = makeQuote({ game: g }, p.id, p.pack.tier, p.pack.lean, !!p.pack.gear, 0, ctx);
      const dd = q.xp / s.day.xp + q.gold / s.day.gold;
      console.log(`  ${p.name.padEnd(16)} ${pad(p.placeholderUsd, 6)} | ${pad(E.format(q.xp), 7)} (${pad(f(q.xp / s.idleXpH), 5)}, ${pad(f(q.xp / s.day.xp, 2), 5)}) | ${pad(E.format(q.gold), 7)} (${pad(f(q.gold / s.unit), 5)}, ${pad(f(q.gold / s.liveGoldH, 2), 5)}) | ${pad('$' + f(usd(p.placeholderUsd) / dd, 2), 6)}`);
    }
    for (const o of G.GOLD_OFFERS) {
      const q = goldOffer({ game: g }, o, ctx), cost = o.gems * gemUsd[0];
      console.log(`  ${o.label.padEnd(16)} ${pad(o.gems + 'g', 6)} | ${' '.repeat(23)} | ${pad(E.format(q.gold), 7)} (${pad(f(q.gold / s.unit), 5)}, ${pad(f(q.gold / s.liveGoldH, 2), 5)}) | $${f(cost, 2)} at the Pouch rate, basis ${q.basis}`);
    }
    console.log(`  Haste ${G.HASTE.gems}g = $${f(G.HASTE.gems * gemUsd[0], 2)}: +${E.format(s.liveXpH)} XP, +${E.format(s.liveGoldH)} g if played for the hour; +${E.format(s.idleXpH)} XP if away`);
  }
}
