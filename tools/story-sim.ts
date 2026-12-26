// Main story pacing sim (design §12). Run: npx tsx tools/story-sim.ts [seed] [days] [mode]
// A player who checks in once or twice a day (two sessions on odd days, one on even days, ~20
// minutes each): spends everything, claims what is done, fights the leg's boss when the party is at
// its door and strong enough, and lets the party walk the story route between sessions (real
// travel time, stalls when the lands ahead are too strong, farming the last safe zone at
// STALL_RATE). Modes: 'normal' (default), 'nospend' (checks in but never spends), 'idle' (never
// opens the game after day 1). tests/story.test.ts runs this and checks the schedule.
import * as E from '../src/economy';
import { offlineWalk } from '../src/bigworld/offline';
import { danger, planet } from '../src/bigworld/gen';
import { freshWorld } from '../src/bigworld/migrate';
import { LEGS, STALL_RATE, STARFORGE_THREAT } from '../src/bigworld/pacing';
import { legStops, storyRoute, wayRound, type RouteLeg } from '../src/bigworld/story-route';
import { unlock, vehicleQuests } from '../src/bigworld/vehicle-quests';
import { armoryOf, storyArmories } from '../src/bigworld/armories';
import { angle, RADIUS, type V3 } from '../src/bigworld/sphere';
import { MAIN, type StepRole as StoryRole } from '../src/quests/story';
import { REACH_RADIUS } from '../src/quests/types';
import { live, spendAll } from './progress';

/** A story step, or a stop the road adds (engine.ts: a place on the way, an armory, a vehicle's maker). */
type StepRole = StoryRole | 'via';
export type SimMode = 'normal' | 'nospend' | 'idle';
export interface LegDone { n: number; chapter: number; day: number; P: number; renown: number; s: number }
export interface StorySim {
  legs: LegDone[];
  /** Day the final boss fell, or null. */
  finished: number | null;
  /** Checks of "the boss was fought while the player was away" (must stay 0). */
  offlineBossFights: number;
  stalls: number;
  daily: { day: number; P: number; renown: number; s: number; quest: number; role: StepRole | 'claim' }[];
}

/** Boss level and whether the party can take it (the live pre-boss check plus a fight it survives). */
export function bossCheck(g: E.Game, leg: RouteLeg) {
  const P = E.partyPower(g);
  const entrance = leg.spec.site === 'final' ? STARFORGE_THREAT : danger(g.seed, leg.site.p, planet(g.seed).spawn);
  const level = E.dungeonLevel(entrance, P, leg.spec.site === 'final' ? 4 : 3, 'boss');
  const ok = E.powerRatio(P, level) >= E.WALL_RATIO && E.fightDamage(g, level, 3) < 1;
  return { level, ok };
}

export function simulateStory(seed: number, days = 34, mode: SimMode = 'normal', sessionMin = 30): StorySim {
  const route = storyRoute(seed);
  const g = E.newGame(0, seed);
  g.world = freshWorld(seed);
  const out: StorySim = { legs: [], finished: null, offlineBossFights: 0, stalls: 0, daily: [] };
  let k = 0, step = 0;
  // Each quest's steps as the engine lays them: the makers' towns, the stops on the road, the armories by distance.
  const arms = storyArmories(seed, route.map(l => legStops(l).map(q => q.p)));
  type SimStep = { role: StepRole; at: { id: string; name: string; p: V3 } };
  const plan: SimStep[][] = route.map((l, i) => {
    const out: SimStep[] = [...[...l.via, ...(l.ring ?? [])].map(at => ({ role: 'via' as const, at })),
      ...MAIN[i].steps.map(x => ({ role: x.role, at: x.role === 'giver' || x.role === 'return' ? l.giver : l.site }))];
    for (const t of arms[i]) {
      const at = armoryOf(seed, t)!.place;
      let j = out.findIndex(x => x.at.id === at.id);
      if (j < 0) j = out.findIndex(x => wayRound(seed, x.at.p) > wayRound(seed, at.p));
      out.splice(j < 0 ? out.length : j, 0, { role: 'via', at });
    }
    return [...vehicleQuests(seed).filter(v => v.leg === i + 1).map(v => ({ role: 'via' as const, at: v.town })), ...out];
  });
  const steps = () => plan[k] ?? [];
  /** Story "Walk there": chain the walking steps up to the boss door (engine.steerStory). */
  const steer = () => {
    const w = g.world!;
    if (k >= MAIN.length || step >= steps().length) { w.dest = undefined; return; }
    const chain: { id: string; name: string; p: V3; hold?: boolean }[] = [];
    for (let j = step; j < steps().length; j++) {
      const q = steps()[j].at, hold = steps()[j].role === 'boss';
      const last = chain[chain.length - 1];
      if (last?.id === q.id) { if (hold) last.hold = true; } else chain.push({ id: q.id, name: q.name, p: q.p, ...(hold ? { hold } : {}) });
      if (hold) break;
    }
    const here = angle(w.p, chain[0].p) * RADIUS;
    if (!chain[0].hold && here <= REACH_RADIUS / 2) { w.dest = undefined; return; }
    const [first, ...then] = chain;
    w.dest = { ...first, story: true, ...(then.length ? { then } : {}) };
  };
  /** Advance walking steps the party has reached; the boss only when `present`. Returns true if anything moved. */
  const progress = (present: boolean, day: number) => {
    let moved = false;
    const reached = [...(g.world!.reached ?? [])];
    while (k < MAIN.length && step < steps().length) {
      const { role, at: q } = steps()[step];
      const d = angle(g.world!.p, q.p) * RADIUS;
      if (role !== 'boss' && reached.includes(q.id)) { step++; moved = true; continue; }
      if (role === 'boss') {
        if (d > REACH_RADIUS) break;
        if (!present) break;
        if (!bossCheck(g, route[k]).ok) break;
      } else if (d > REACH_RADIUS) break;
      step++; moved = true;
    }
    // The airship's maker has been met: the far walks fly from here on.
    const air = vehicleQuests(seed).find(v => v.id === 'airship')!;
    if (k > air.leg - 1 || (k === air.leg - 1 && step > steps().findIndex(x => x.at.id === air.town.id))) unlock(g.world!.vehicles ??= { m: 1 }, 'airship');
    if (k < MAIN.length && step >= steps().length && present) {
      // Claimed in person: minutes of income at the site's level (engine.rewardFor).
      const r = E.rates(g, Math.max(g.level - 1, danger(seed, route[k].site.p, planet(seed).spawn)));
      E.earnXp(g, r.xp * 60 * MAIN[k].reward.xpMin); E.earnGold(g, r.gold * 60 * MAIN[k].reward.goldMin);
      out.legs.push({ n: MAIN[k].n, chapter: MAIN[k].chapter, day, P: E.partyPower(g), renown: g.renown, s: wayRound(seed, g.world!.p) });
      if (k === MAIN.length - 1) out.finished = day;
      k++; step = 0; moved = true;
    }
    reached.length = 0;
    g.world!.reached = [];
    steer();
    return moved;
  };

  // 'idle': plays day 1, then opens the game once more on the last day (the whole absence settles then).
  const sessionsOn = (d: number) => mode === 'idle' && d > 1 ? (d === days ? [20] : []) : d % 2 ? [8, 20] : [20];
  let lastAt = 1e12 + 8 * 3600_000, liveStalls = 0;
  for (let d = 1; d <= days && out.finished === null; d++) {
    for (const hour of sessionsOn(d)) {
      const at = 1e12 + ((d - 1) * 24 + hour) * 3600_000;
      const away = (at - lastAt) / 1000;
      if (away > 60) {
        // Time away: the real walk (coarse), rewards tapered, stalled time at STALL_RATE.
        const bossStep = k < MAIN.length && steps()[step]?.role === 'boss';
        const r = offlineWalk(g, away, at, Infinity, { coarse: true });
        if (process.env.SIMDBG) console.log('away', d, hour, JSON.stringify({ walked: r.walked, arrived: r.arrived, passed: r.passed, halted: r.halted, stalled: r.stalled, wipes: r.wipes, dest: g.world!.dest?.name, then: g.world!.dest?.then?.length, k, step, left: Math.round(angle(g.world!.p, (steps()[step]?.at ?? route[0].site).p) * RADIUS), journal: r.journal?.map(j => j.text) }));
        if (r.wipes || r.stalled) out.stalls++;
        // The sim walks every leg up to the airship's (it does not model the canoe or ship trips). Only the airship
        // crosses the Molten Sea round the Starforge's isle (ember-isle.ts): when it stops the party,
        // the airship comes (main quest 8's step, or the "Find the airship" errand) and the walk goes on.
        if (r.blocked === 'airship') unlock(g.world!.vehicles ??= { m: 1 }, 'airship');
        const eff = Math.min(E.effectiveSeconds(away), E.awayCap(g)) * (1 - Math.min(1, (r.stalled ?? 0) / away) * (1 - STALL_RATE));
        const rw = E.idleRewards(g, eff);
        E.earnXp(g, rw.xp); E.earnGold(g, rw.gold + Math.min(E.OFFLINE_CHESTS, Math.floor(away / 1800) + (r.chests ?? 0)) * E.chestGold(g));   // t423u: the chests passed
        for (const l of rw.loot) E.loot(g, l.slot, l.tier);
        // The boss step never moves while away (it is the dungeon clear: active only).
        progress(false, d - 1 + hour / 24);
        if (bossStep && k < MAIN.length && steps()[step]?.role !== 'boss') out.offlineBossFights++;
      }
      const day = d - 1 + hour / 24;
      progress(true, day);
      for (let m = 0; m < sessionMin; m += 5) {
        if (mode !== 'nospend') spendAll(g);
        progress(true, day);
        const lr = live(g, 300, at + m * 60_000);
        if (lr.wipes || lr.stalled) liveStalls++;
        progress(true, day);
      }
      if (mode !== 'nospend') spendAll(g);
      progress(true, day);
      lastAt = at + sessionMin * 60_000;
    }
    out.daily.push({ day: d, P: E.partyPower(g), renown: g.renown, s: wayRound(seed, g.world!.p), quest: MAIN[k]?.n ?? 0, role: k < MAIN.length ? steps()[step]?.role ?? 'claim' : 'claim' });
  }
  out.stalls += liveStalls;
  return out;
}

if (process.argv[1]?.endsWith('story-sim.ts')) {
  const seed = Number(process.argv[2] ?? 7), days = Number(process.argv[3] ?? 34), mode = (process.argv[4] ?? 'normal') as SimMode;
  const t0 = Date.now();
  const r = simulateStory(seed, days, mode);
  console.log(`STORY (${mode}, seed ${seed}, 1-2 check-ins a day), ${Date.now() - t0} ms`);
  console.log('  quest | ch | target day | done day | power | renown | way round');
  for (const l of r.legs) console.log(`  ${String(l.n).padStart(5)} | ${String(l.chapter).padStart(2)} | ${String(LEGS[l.n - 1].day).padStart(10)} | ${l.day.toFixed(1).padStart(8)} | ${l.P.toFixed(2).padStart(5)} | ${String(l.renown).padStart(6)} | ${(l.s * 100).toFixed(0).padStart(8)}%`);
  console.log(`  finished: ${r.finished ?? 'no'}; stalled sessions: ${r.stalls}; offline boss fights: ${r.offlineBossFights}`);
  for (const x of r.daily) console.log(`   day ${x.day}: quest ${x.quest} (${x.role}) P ${x.P.toFixed(2)} R ${x.renown} s ${(x.s * 100).toFixed(1)}%`);
}
