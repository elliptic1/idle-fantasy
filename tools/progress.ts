// World rev 7 progression sim (design §11.7). Run: npx tsx tools/progress.ts [seed] [days]
// A casual player on the big planet: two 30-minute sessions a day (spending everything each time),
// offline in between, the party walking outward on its own (real travel at the idle pace, turning
// aside from lands it cannot handle). Renown comes from where the party actually fights, so it is
// gated by distance from home. Also: a 14-day absence on a day-7 save, then spend everything.
// tests/progress.test.ts runs this and checks the targets.
import * as E from '../src/economy';
import { offlineWalk } from '../src/bigworld/offline';
import { danger, dangerAt, displayLevel, planet } from '../src/bigworld/gen';
import { freshWorld } from '../src/bigworld/migrate';
import { angle, RADIUS } from '../src/bigworld/sphere';
import { canJobLevel, jobLevelCost, jobLevelUp } from '../src/jobs/progression';
import { jobLevel } from '../src/jobs/state';

export interface Milestone { day: number; renown: number; cap: number; lv: number[]; P: number; s: number; danger: number; tiers: string; wipes: number }

const JOB_WORTH = 2;
/** Spend everything like an engaged player: XP on the cheapest hero or job level, gold on Armory tiers and upgrades. */
export function spendAll(g: E.Game) {
  for (const s of E.stashed(g)) E.equipFound(g, s);
  for (let k = 0; k < 20000; k++) {
    let best: { cost: number; buy: () => unknown } | null = null;
    g.heroes.forEach((h, i) => {
      if (E.canLevel(g, i) && (!best || E.levelCost(h.level) < best.cost)) best = { cost: E.levelCost(h.level), buy: () => E.levelUp(g, i) };
      const jc = jobLevelCost(h.level, jobLevel(g, i)) / JOB_WORTH;
      if (canJobLevel(g, i) && (!best || jc < best.cost)) best = { cost: jc, buy: () => jobLevelUp(g, i) };
    });
    if (!best) break;
    (best as { buy: () => unknown }).buy();
  }
  // t381u: armories are town shops; the party walks into armory N as it reaches the tier-N lands
  // (bigworld/armories.ts puts it there, on the way out), so the sim marks it visited then.
  const st = E.armoryState(g); st.visited = Math.max(st.visited, E.tierCap(g.level));
  E.buyTiers(g);
  E.upgradeBest(g);
}

/** Live XP per minute, in idle minutes (economy.LIVE_XP_MULT; re-exported for the tests). */
export const LIVE_XP_MULT = E.LIVE_XP_MULT;

/** Live play for `sec`: walk on (coarse, real pace), earn live rewards, renown where it fights. */
export function live(g: E.Game, sec: number, now: number) {
  const r0 = offlineWalk(g, sec, now, Infinity, { coarse: true });
  const r = E.rates(g);
  E.earnXp(g, r.xp * sec * LIVE_XP_MULT); E.earnGold(g, r.gold * sec * E.ACTIVE_BONUS);
  // Found gear: about one item per 10 minutes live, at the local loot tier.
  for (let k = 0; k < Math.floor(sec / 600); k++) E.loot(g, (k * 5 + Math.floor(now / 1000)) % 12, E.lootTier(g.level, (now >>> 3) + k));
  E.recordKill(g, g.level);
  return r0;
}

export function simulate(seed: number, days: number, marks = [1, 7, 14, 30]) {
  const pl = planet(seed);
  const g = E.newGame(0, seed);
  g.world = freshWorld(seed);
  const out: Milestone[] = [];
  const saves = new Map<number, E.Game>();
  let wipes = 0;
  for (let d = 1; d <= days; d++) {
    for (const session of [0, 1]) {
      const start = (d * 86400 + session * 43200) * 1000 + 1e12;
      if (d > 1 || session > 0) {
        // ~11.5 h away: the walk takes real time, the rewards are tapered and capped.
        const away = 11.5 * 3600;
        const eff = Math.min(E.effectiveSeconds(away), E.awayCap(g));
        wipes += offlineWalk(g, away, start, Infinity, { coarse: true }).wipes;
        const r = E.idleRewards(g, eff);
        E.earnXp(g, r.xp); E.earnGold(g, r.gold + E.OFFLINE_CHESTS * E.chestGold(g));   // t423u: the chests the walk passed
        for (const l of r.loot) E.loot(g, l.slot, l.tier);
      }
      for (let m = 0; m < 30; m += 5) { spendAll(g); wipes += live(g, 300, start + m * 60_000).wipes; }
      spendAll(g);
    }
    if (marks.includes(d)) {
      const s = angle(g.world!.p, pl.spawn) / Math.PI;
      out.push({
        day: d, renown: g.renown, cap: E.levelCap(g), lv: g.heroes.map(h => h.level), P: E.partyPower(g), s,
        danger: danger(seed, g.world!.p, pl.spawn), tiers: `${Math.min(...g.gear.map(r => r.tier))}-${Math.max(...g.gear.map(r => r.tier))}`, wipes,
      });
      saves.set(d, JSON.parse(JSON.stringify(g)));
    }
  }
  return { milestones: out, saves };
}

/** A save left alone for `days` (real offline settle, away rewards collected), then everything spent. */
export function awayThenSpend(base: E.Game, days: number) {
  const g: E.Game = JSON.parse(JSON.stringify(base));
  g.stamp = 1e12; g.pending = null;
  E.settleAbsence(g, 1e12 + days * 86400_000);
  const p = g.pending!;
  E.collect(g);
  const renownBefore = g.renown;
  spendAll(g);
  return { g, p, renownBefore };
}

if (process.argv[1]?.endsWith('progress.ts')) {
  const seed = Number(process.argv[2] ?? 7), days = Number(process.argv[3] ?? 30);
  const { milestones, saves } = simulate(seed, days, [1, 2, 3, 5, 7, 10, 14, 21, 24, 27, 30].filter(d => d <= days));
  console.log(`CASUAL (2 x 30 min/day, seed ${seed}); antipode danger ${dangerAt(1)} = Lv ${displayLevel(dangerAt(1))}`);
  console.log('  day | renown | cap | hero Lv     | power | way round | local Lv | tiers | wipes');
  for (const m of milestones) console.log(`  ${String(m.day).padStart(3)} | ${String(m.renown).padStart(6)} | ${String(m.cap).padStart(3)} | ${m.lv.join('/').padEnd(11)} | ${m.P.toFixed(2).padStart(5)} | ${(m.s * 100).toFixed(0).padStart(8)}% | ${String(displayLevel(m.danger)).padStart(8)} | ${m.tiers.padEnd(5)} | ${m.wipes}`);
  const d7 = saves.get(7);
  if (d7) {
    const a = awayThenSpend(d7, 14);
    console.log(`14 DAYS AWAY on the day-7 save: +${E.format(a.p.xp)} XP, +${E.format(a.p.gold)} G (${(a.p.effective / 3600).toFixed(1)} effective h), walked ${a.p.walked} tiles`);
    console.log(`  then spend: Lv ${a.g.heroes.map(h => h.level).join('/')} (cap ${E.levelCap(a.g)}), renown ${a.renownBefore} -> ${a.g.renown}, P ${E.partyPower(a.g).toFixed(2)} vs antipode ${dangerAt(1)}`);
  }
}
