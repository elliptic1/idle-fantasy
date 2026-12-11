// Starter-area grind sim (Todd 2026-12-11: "I want to remove the actual level cap"): a party parked
// in the home lands for a long time, playing live (fights, finds, chests) and offline in between,
// spending everything. With no hero level cap, the XP level-gap falloff (economy.gapShare) is what
// makes it plateau. Run: npx tsx tools/plateau.ts [danger] [days]
// tests/level-caps-off.test.ts runs this and checks the plateau.
import * as E from '../src/economy';

/** progress.spendAll, but only the home lands' armory: the party never walks into a farther town. */
export function spendHome(g: E.Game, danger: number) {
  for (const s of E.stashed(g)) E.equipFound(g, s);
  E.levelAll(g);
  const st = E.armoryState(g); st.visited = Math.max(st.visited, E.tierCap(danger));
  E.buyTiers(g);
  E.upgradeBest(g);
}

export interface GrindMark { day: number; lv: number[]; party: number; P: number; enc: number; foe: number; gap: number; share: number; renown: number }

/**
 * `days` of a casual-plus player who never leaves lands of danger `danger` (shown Lv 1-3 at <= 1):
 * `liveMin` minutes of live play a day in 5-minute bites, the rest offline (tapered, capped), every
 * XP and gold spent. Encounters follow the game's rule (economy.encounterLevel: the area's danger,
 * or the party's power - 1.5 once it has outgrown the area), so the foes grow a little with the party.
 */
export function grind(danger: number, days: number, liveMin = 60, seed = 7) {
  const g = E.newGame(0, seed);
  const marks: GrindMark[] = [];
  const enc = () => { g.land = danger; g.level = E.encounterLevel(danger, E.partyPower(g)); return g.level; };
  for (let d = 1; d <= days; d++) {
    const sessions = Math.max(1, Math.round(liveMin / 30));
    for (let s = 0; s < sessions; s++) {
      if (d > 1 || s > 0) {
        enc();
        const away = 24 * 3600 / sessions - liveMin * 60 / sessions;
        const r = E.idleRewards(g, Math.min(E.effectiveSeconds(away), E.awayCap(g)));
        E.earnXp(g, r.xp); E.earnGold(g, E.OFFLINE_CHESTS * E.chestGold(g));
        for (const l of r.loot) E.loot(g, l.slot, l.tier);
      }
      for (let m = 0; m < liveMin / sessions; m += 5) {
        spendHome(g, danger);
        enc();
        const r = E.rates(g);
        E.earnXp(g, r.xp * 300 * E.LIVE_XP_MULT); E.earnGold(g, r.gold * 300 * E.ACTIVE_BONUS);
        E.recordKill(g, g.level);
      }
      spendHome(g, danger);
    }
    enc();
    const party = E.partyLevel(g), foe = E.foeLevel(E.xpFoeLevel(g, g.level));
    marks.push({ day: d, lv: g.heroes.map(h => h.level), party, P: E.partyPower(g), enc: g.level, foe, gap: party - foe, share: E.xpGap(g, g.level), renown: g.renown });
  }
  return marks;
}

if (process.argv[1]?.endsWith('plateau.ts')) {
  const danger = Number(process.argv[2] ?? 1), days = Number(process.argv[3] ?? 60);
  console.log(`Parked at danger ${danger} for ${days} days (1 h live a day)`);
  console.log('  day | hero Lv     | party | power | enc  | foe Lv | gap  | XP share');
  for (const m of grind(danger, days)) {
    if (m.day <= 7 || m.day % 7 === 0 || m.day === days) console.log(`  ${String(m.day).padStart(3)} | ${m.lv.join('/').padEnd(11)} | ${m.party.toFixed(1).padStart(5)} | ${m.P.toFixed(2)} | ${m.enc.toFixed(2)} | ${m.foe.toFixed(1).padStart(6)} | ${m.gap.toFixed(1).padStart(4)} | ${(m.share * 100).toFixed(1)}%`);
  }
}
