// npx tsx tools/hurry-sim.ts [seed] [old|offline] [hours away per stop]
// Economy replay, not a navigation test. Assume travel gates and boss fights cleared.
// Between distant stops, model five-minute sessions fighting at the frontier until
// the destination is Fair. Offline runs use the real absence settlement and report
// distance left. Assume the player finishes any remaining travel before the next leg
// without crediting extra income for it. Include each story cash and XP reward.
import { angle, RADIUS } from '../src/bigworld/sphere';
import * as E from '../src/economy';
import { freshWorld } from '../src/bigworld/migrate';
import { danger, planet, levelAt } from '../src/bigworld/gen';
import { placeThreat } from '../src/bigworld/atlas';
import { storyRoute } from '../src/bigworld/story-route';
import { MAIN } from '../src/quests/story';
import { economyAdapter } from '../src/quests/adapter';
import { hurryQuotes, hurryRewards } from '../src/hurry';
import { landGapOf } from '../src/bigworld/level-gap';

export function simulateHurry(seed: number, old = false, offlineHours?: number) {
  const g = E.newGame(0, seed);
  const w = g.world = freshWorld(seed);
  const rows = [];
  const route = storyRoute(seed);
  let last = '';
  for (const [k, quest] of MAIN.entries()) {
    const leg = route[k];
    for (const { role } of quest.steps) {
      const p = role === 'giver' || role === 'return' ? leg.giver : leg.site;
      if (last === p.id) continue;
      last = p.id;
      w.dest = { id: p.id, name: p.name, p: p.p };
      const d = danger(seed, p.p, planet(seed).spawn);
      let sessions = 0;
      while (placeThreat(d, E.partyPower(g)).tier > 1) {
        if (++sessions > 1000) throw new Error('Stalled at ' + p.name);
        g.land = g.level = E.partyPower(g);
        E.recordKill(g, g.level);
        E.armoryState(g).visited = E.tierCap(g.level);
        const r = E.rates(g);
        E.earnXp(g, r.xp * 300 * E.LIVE_XP_MULT);
        g.gold += r.gold * 300 * E.ACTIVE_BONUS;
        E.buyTiers(g);
        E.upgradeBest(g);
      }
      const before = levelAt(E.partyPower(g)), lv0 = E.partyLevel(g);
      let q: { xp: number; gold: number } | undefined;
      let left: number | undefined;
      if (offlineHours) {
        E.settleAbsence(g, g.stamp + offlineHours * 3600000);
        left = Math.round(angle(w.p, p.p) * RADIUS);
        const xp = g.xpTotal, gold = g.gold;
        E.collect(g);
        for (const i of E.stashed(g)) E.equipFound(g, i);
        q = { xp: g.xpTotal - xp, gold: g.gold - gold };
      } else {
        const offer = hurryQuotes(g).at(-1);
        q = old && offer ? hurryRewards({ ...g, world: undefined }, offer.secs) : offer;
        E.earnXp(g, q?.xp ?? 0);
        g.gold += q?.gold ?? 0;
      }
      w.p = p.p;
      g.land = d;
      g.level = E.encounterLevel(d, E.partyPower(g));
      const levels = (E.partyLevel(g) - lv0) * g.heroes.length, tiers = E.buyTiers(g), upgrades = E.upgradeBest(g);
      const { level, party, label } = placeThreat(d, E.partyPower(g));
      rows.push({ ...(left === undefined ? {} : { left }), quest: quest.n, stop: p.name, level, sessions, before: +before.toFixed(1),
        xp: q?.xp, gold: q?.gold, levels, tiers, upgrades, party, label, gap: +landGapOf(g, d).toFixed(1) });
      E.recordKill(g, g.level);
    }
    const pm = economyAdapter.perMinute(g, Math.max(g.level - 1, danger(seed, leg.site.p, planet(seed).spawn)));
    E.earnXp(g, E.capOneOff(g, Math.max(1, Math.floor(pm.xp * E.questXpMinutes(quest.reward.xpMin)))));
    g.gold += Math.max(1, Math.floor(pm.gold * quest.reward.goldMin));
    E.upgradeBest(g);
  }
  return rows;
}
if (process.argv[1]?.endsWith('hurry-sim.ts')) console.table(simulateHurry(Number(process.argv[2] ?? 7), process.argv[3] === 'old',
  process.argv[3] === 'offline' ? Number(process.argv[4] ?? 24) : undefined));
