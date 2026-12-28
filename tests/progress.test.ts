// World rev 7 pacing (design §11.7): a casual player (2 x 30 min a day) on the big planet. Renown is
// earned where the party fights, so it follows the distance from home; hero level has no cap (Todd
// 2026-12-11) but plateaus at the antipode's foes (~Lv 65-70) through the XP level-gap falloff; a
// 30-day player is just strong enough for the antipode, and a long absence with a huge bank cannot
// skip the walk. tools/progress.ts prints the full table.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import { dangerAt, DANGER_MAX } from '../src/bigworld/gen';
import { awayThenSpend, simulate } from '../tools/progress';

/** XP two weeks away paid the day-7 save before gear stopped short of +60% (2026-12-27). */
const AWAY_XP_BEFORE: Record<number, number> = { 7: 4974, 1337: 6961 };
for (const seed of [7, 1337]) {
  test(`casual 30 days (seed ${seed}): day 1 / 7 / 14 / 30 milestones`, () => {
    const { milestones, saves } = simulate(seed, 30, [1, 7, 14, 30]);
    const at = (d: number) => milestones.find(m => m.day === d)!;
    const d1 = at(1), d7 = at(7), d14 = at(14), d30 = at(30);
    // Day 1: the home lands. Low renown, low levels, still close to home.
    assert.ok(d1.renown <= 3 && Math.max(...d1.lv) <= 12 && d1.s < 0.05, JSON.stringify(d1));
    // Day 7: a week out, a fifth to over half way round (distance levels, 2026-12-12: the monster level climbs
    // evenly with distance, 1 + 59 s, so the walk is no longer held back early by a steep threat curve).
    assert.ok(d7.renown >= 5 && d7.renown <= 9 && d7.s > 0.15 && d7.s < 0.6, JSON.stringify(d7));
    // (Distance levels, 2026-12-12: a free-roaming casual party now keeps pace with the evenly climbing
    // ring levels and is close to the far side by day 14; the story's day-by-day legs are still tested in story.test.ts.)
    // Day 14: past half way in levels, well out into the world. (s > 0.35: with trails cut through the
    // ranges (mountains pass 4) places and story stops shift and seed 7 is at 37% on day 14, still
    // 100% by day 30; seed 1337 is unchanged in range.)
    // (Renown 7: the lands of Lv 37-54 are up to 0.3 danger milder since the Lv 36 wall came down, 2026-12-27.)
    assert.ok(d14.renown >= 7 && d14.renown <= 10 && d14.s > 0.35 && d14.s < 0.98, JSON.stringify(d14));
    // Day 30: at the antipode, around its foes' level (no cap: the falloff holds it), just strong enough for it.
    assert.ok(d30.s > 0.9, `reached ${(d30.s * 100).toFixed(0)}% of the way`);
    assert.ok(Math.min(...d30.lv) >= 62 && Math.max(...d30.lv) <= 76, `day 30 heroes Lv ${d30.lv.join('/')} (was capped at 65)`);
    // (+1.0: since slopes steeper than ~1 rise per tile became cliff (mountains pass 3) the walk round
    // ranges is longer and a slower seed levels a little more on the way: 10.42 for seed 1337.)
    assert.ok(d30.P >= DANGER_MAX - 0.3 && d30.P <= DANGER_MAX + 1.6, `power ${d30.P.toFixed(2)} vs antipode ${DANGER_MAX}`);
    // Progress never goes backwards (renown and power only rise).
    for (let k = 1; k < milestones.length; k++) assert.ok(milestones[k].renown >= milestones[k - 1].renown && milestones[k].P >= milestones[k - 1].P - 1e-9);
    // 14 days away on the day-7 save, then everything spent: a lot of levels, but renown (live-only)
    // holds, no hero passes the falloff's zero for its lands, and the party is nowhere near the far side.
    const a = awayThenSpend(saves.get(7)!, 14);
    assert.equal(a.g.renown, a.renownBefore, 'renown is earned live, by fighting further out');
    assert.ok(Math.max(...a.g.heroes.map(h => h.level)) <= E.foeLevel(E.xpFoeLevel(a.g, a.g.level)) + E.XP_GAP_ZERO);
    // (2026-12-10 XP rebalance: offline banking is smaller now, exploring pays the bulk, so the bank
    // buys a level or two across the party rather than one for every hero.)
    const lvSum = (g: E.Game) => g.heroes.reduce((t, h) => t + h.level + (h.xp ?? 0) / E.levelCost(h.level), 0);
    assert.ok(lvSum(a.g) > lvSum(saves.get(7)!) + 4, `the bank still buys levels: ${lvSum(saves.get(7)!).toFixed(1)} -> ${lvSum(a.g).toFixed(1)}`);
    // (Todd 2026-12-27: time away has to stay worth it: economy.awayPace.)
    assert.ok(a.p.xp >= 0.9 * AWAY_XP_BEFORE[seed], `two weeks away pay ${a.p.xp} XP, ${AWAY_XP_BEFORE[seed]} before`);
    assert.ok(E.partyPower(a.g) < dangerAt(1) - 1.5, `P ${E.partyPower(a.g).toFixed(2)} cannot take on the antipode`);
    assert.ok(E.partyPower(a.g) < d14.P, 'two weeks away is worth less than a week of play');
  });
}
