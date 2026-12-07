// Balance check (design §4.5 + FF pacing, Todd 705174a). Run: npx tsx tools/balance.ts [seed] [days]
// 1. A party that never spends: how far and how long until it stalls (first wipe, farm mode)?
// 2. First hour of live play from a new game (target: hero Lv ~5).
// 3. An engaged player: online 30 min twice a day (spending everything: hero levels, Town Armory
//    tiers, gear upgrades, found gear), offline in between. Live play finds gear at the battle drop
//    rate and from chests; offline finds come from idleRewards. Milestone targets: day 1 renown 3,
//    day 7 renown 7, day 14 renown 8-9, day 27 renown 10 (end of the main story).
// 4. Away returns: a 1-day vs a 10-day absence, and whether a 10-day absence "beats the game".
import * as E from '../src/economy';
import { offlineWalk } from '../src/bigworld/offline';
import { danger, planet } from '../src/bigworld/gen';
import { placeForRegion } from '../src/bigworld/place';
import { angle, RADIUS } from '../src/bigworld/sphere';
import { canJobLevel, jobLevelCost, jobLevelUp } from '../src/jobs/progression';
import { jobLevel } from '../src/jobs/state';

const seed = Number(process.argv[2] ?? 7);
const DAYS = Number(process.argv[3] ?? 42);
const FRONTIER = process.argv[4] !== 'walk';
const FRONTIER_GAP = 0;
const pl = planet(seed);
const fresh = () => { const g = E.newGame(0, seed); g.world = { ...placeForRegion(seed, 0) }; return g; };
const dist = (g: E.Game) => Math.round(angle(g.world!.p, pl.spawn) * RADIUS);

/** Live drop and chest rates (world.ts): gear per battle, chests per second, gear share of chests. */
const DROP = (g: E.Game) => (0.75 + 0.5 * E.perk(g, 2)) / 100;
const CHEST_EVERY = (g: E.Game) => 55 / (1 + 0.35 * E.perk(g, 2));
const CHEST_GEAR = 1 / 12;

let rng = seed >>> 0;
const rand = () => { rng = (Math.imul(rng ^ (rng >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0; return rng; };

/** Spend everything like an engaged player: XP on the cheapest hero or job level, then gold on
 *  Armory tiers and upgrades, and equip found gear. */
const JOB_WORTH = 2;
function spend(g: E.Game, stats: { tiers: number; armoryGold: number }) {
  for (const s of E.stashed(g)) E.equipFound(g, s);
  for (let k = 0; k < 10000; k++) {
    let best: { cost: number; buy: () => unknown } | null = null;
    g.heroes.forEach((h, i) => {
      if (E.canLevel(g, i) && (!best || E.levelCost(h.level) < best.cost)) best = { cost: E.levelCost(h.level), buy: () => E.levelUp(g, i) };
      // Job levels teach abilities, so a player buys them at up to JOB_WORTH x a hero level's price.
      const jc = jobLevelCost(h.level, jobLevel(g, i)) / JOB_WORTH;
      if (canJobLevel(g, i) && (!best || jc < best.cost)) best = { cost: jc, buy: () => jobLevelUp(g, i) };
    });
    if (!best) break;
    (best as { buy: () => unknown }).buy();
  }
  const before = g.gold;
  const n = E.buyTiers(g);
  stats.tiers += n; stats.armoryGold += before - g.gold;
  E.upgradeBest(g);
}

/** `sec` seconds of live play: walk toward the frontier, earn the rates, find gear, record renown. */
let acc = { drops: 0, chests: 0 };
function live(g: E.Game, sec: number, now: number, found: number[]) {
  offlineWalk(g, sec, now, Infinity, { seek: true });
  // The planet walk alone stalls at a geographic frontier (danger ~6 near seed 7's spawn); a real
  // player steers there and into dungeons/bosses, so live fights run at the party's frontier:
  // at its own power (an even fight, ratio 1; the boss door allows 0.8), FRONTIER_GAP levels under.
  if (FRONTIER) g.level = Math.max(g.level, E.partyPower(g) - FRONTIER_GAP);
  const r = E.rates(g);
  E.earnXp(g, r.xp * sec * E.ACTIVE_BONUS); E.earnGold(g, r.gold * sec * E.ACTIVE_BONUS);
  acc.drops += r.kps * sec * DROP(g);
  acc.chests += sec / CHEST_EVERY(g) * CHEST_GEAR;
  while (acc.drops >= 1 || acc.chests >= 1) {
    if (acc.drops >= 1) acc.drops--; else acc.chests--;
    const tier = E.lootTier(g.level, rand());
    found.push(tier);
    E.loot(g, rand() % 12, tier);
  }
  E.recordKill(g, g.level);
}

const tierStr = (g: E.Game) => { const t = g.gear.map(r => r.tier); return `${Math.min(...t)}-${Math.max(...t)}`; };

// 1. Never spending: simulate live play in 5-minute steps (no tile cap online).
{
  const g = fresh();
  let t = 0, first = -1, farmAt = -1, maxD = 0, maxDist = 0;
  while (t < 6 * 3600) {
    const r = offlineWalk(g, 300, t * 1000 + 1e12, Infinity);
    t += 300;
    maxDist = Math.max(maxDist, dist(g));
    maxD = Math.max(maxD, danger(seed, g.world!.p, pl.spawn));
    if (r.wipes && first < 0) first = t;
    if (r.farm && farmAt < 0) farmAt = t;
  }
  console.log(`NEVER SPENDS (P ${E.partyPower(g).toFixed(2)}): first wipe ${first < 0 ? 'none' : (first / 60).toFixed(0) + ' min'}, farm mode ${farmAt < 0 ? 'never' : (farmAt / 60).toFixed(0) + ' min'}, max distance ${maxDist}, max danger ${maxD.toFixed(2)}`);
}

// 2. First hour, live from a new game, spending every minute.
{
  const g = fresh();
  const st = { tiers: 0, armoryGold: 0 };
  const rows: string[] = [];
  for (let m = 1; m <= 60; m++) {
    spend(g, st);
    live(g, 60, 1e12 + m * 60_000, []);
    if (m % 15 === 0) rows.push(`${m}m: Lv ${g.heroes.map(h => h.level).join('/')} renown ${g.renown} P ${E.partyPower(g).toFixed(2)} tiers ${tierStr(g)}`);
  }
  console.log('FIRST HOUR (live, target hero Lv ~5):\n  ' + rows.join('\n  '));
}

// 3. Engaged: two 30-minute sessions a day.
const milestones: { day: number; renown: number; lv: string; jl: string; P: number; tiers: string; set: string; target: string }[] = [];
let engagedAt = new Map<number, E.Game>();
{
  const g = fresh();
  const st = { tiers: 0, armoryGold: 0 };
  let liveXp = 0, awayXp = 0, liveGold = 0, awayGold = 0;
  const found: number[] = [];
  const firstAt = new Map<number, number>();
  const target: Record<number, string> = { 1: '3', 7: '7', 14: '8-9', 27: '10' };
  for (let d = 1; d <= DAYS; d++) {
    for (const session of [0, 1]) {
      const start = (d * 86400 + session * 43200) * 1000 + 1e12;
      if (d > 1 || session > 0) {
        // Offline since the last session (~11.5 h): the same simulation, plus offline finds.
        const effSec = Math.min(E.effectiveSeconds(11.5 * 3600), E.awayCap(g));
        offlineWalk(g, effSec, start);
        const away = E.idleRewards(g, effSec);
        E.earnXp(g, away.xp); E.earnGold(g, away.gold); awayXp += away.xp; awayGold += away.gold;
        for (const l of away.loot) { E.loot(g, l.slot, l.tier); found.push(l.tier); }
      }
      for (let m = 0; m < 30; m += 5) {
        spend(g, st);
        const x0 = g.xpTotal, g0 = g.goldTotal;
        live(g, 300, start + m * 60_000, found);
        liveXp += g.xpTotal - x0; liveGold += g.goldTotal - g0;
      }
      spend(g, st);
    }
    if (!firstAt.has(g.renown)) for (let r = 0; r <= g.renown; r++) if (!firstAt.has(r)) firstAt.set(r, d);
    if ([1, 2, 3, 5, 7, 10, 14, 21, 27, 35, 42].includes(d)) {
      // Hours of idle income for the next full Armory set (all 12 rows one tier up), at the frontier.
      const next = Math.min(...g.gear.map(r => r.tier));
      const setGold = g.gear.reduce((t, r, i) => t + E.tierPrice(i, { level: r.level, tier: next }), 0);
      const set = next >= E.MAX_TIER ? 'maxed' : `T${next + 1}: ${(setGold / (E.rates(g).gold * 3600)).toFixed(1)} h`;
      milestones.push({ day: d, renown: g.renown, lv: g.heroes.map(h => h.level).join('/'), jl: g.heroes.map((_, i) => jobLevel(g, i)).join('/'), P: E.partyPower(g), tiers: tierStr(g), set, target: target[d] ?? '' });
      engagedAt.set(d, JSON.parse(JSON.stringify(g)));
    }
  }
  console.log(`ENGAGED (2 x 30 min/day, ${DAYS} days, active bonus x${E.ACTIVE_BONUS}):`);
  console.log('  day | renown | target | hero Lv       | JL      | power | tiers | next Armory set');
  for (const m of milestones) console.log(`  ${String(m.day).padStart(3)} | ${String(m.renown).padStart(6)} | ${m.target.padStart(6)} | ${m.lv.padEnd(13)} | ${m.jl.padEnd(7)} | ${m.P.toFixed(2).padStart(5)} | ${m.tiers.padEnd(5)} | ${m.set}`);
  console.log(`  renown first reached on day: ${[...firstAt].map(([r, d]) => `R${r}:d${d}`).join(' ')}`);
  console.log(`  Armory: ${st.tiers} tiers bought for ${E.format(st.armoryGold)} gold; found gear ${found.length} items (tiers ${[...new Set(found)].sort().join(',')})`);
  const lp = (a: number, b: number) => (100 * a / (a + b)).toFixed(1);
  console.log(`  income share from live play: XP ${lp(liveXp, awayXp)}%, gold ${lp(liveGold, awayGold)}% (1 h live vs ~20 h away a day)`);
  const r = E.rates(g);
  console.log(`  per minute at day ${DAYS}: live ${E.format(r.xp * 60 * E.ACTIVE_BONUS)} XP vs idle ${E.format(r.xp * 60)} XP`);
}

// 4. Away returns at a day-7 save: 1 day vs 10 days, and does 10 days skip content?
{
  const base = engagedAt.get(7)!;
  const away = (hours: number) => {
    const g: E.Game = JSON.parse(JSON.stringify(base));
    g.stamp = 0; g.pending = null;
    E.settleAbsence(g, hours * 3600 * 1000);
    const p = g.pending!;
    E.collect(g);
    const r0 = g.renown;
    spend(g, { tiers: 0, armoryGold: 0 });
    return { p, g, r0 };
  };
  const one = away(24), ten = away(240);
  console.log(`AWAY (day-7 save, renown ${base.renown}):`);
  console.log(`  1 day : ${E.format(one.p.xp)} XP, ${E.format(one.p.gold)} G (${(one.p.effective / 3600).toFixed(1)} h) -> Lv ${one.g.heroes.map(h => h.level).join('/')} P ${E.partyPower(one.g).toFixed(2)}`);
  console.log(`  10 days: ${E.format(ten.p.xp)} XP, ${E.format(ten.p.gold)} G (${(ten.p.effective / 3600).toFixed(1)} h) -> Lv ${ten.g.heroes.map(h => h.level).join('/')} P ${E.partyPower(ten.g).toFixed(2)}`);
  console.log(`  ratio 10d/1d: ${(ten.p.xp / one.p.xp).toFixed(2)}x; renown after 10 days away: ${ten.g.renown} (unchanged: renown is live-only); level cap ${E.levelCap(ten.g)}`);
}
