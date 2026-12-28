// Balance sweep: every job, monster family and stretch of the road through the same seeded fights, to find outliers.
//   node --import tsx tools/balance/sweep.ts [fights per point, default 24] [first seed, default 7]
// Prints one JSON report. Mirrors World.fight's rules (as boss.ts does) for groups as well as bosses, without
// splash damage: a comparison between setups, not a forecast of one fight. tests/balance-sweep.test.ts holds the bounds.
import { pathToFileURL } from 'node:url';
import * as E from '../../src/economy';
import { bossMove, BOSS_ROUNDS, groupHitScale, groupHp, roundSim, turnOrder, type BossMove } from '../../src/combat';
import { ihash } from '../../src/bigworld/noise';
import { dangerForLevel } from '../../src/bigworld/gen';
import { wildPain } from '../../src/bigworld/fight-pace';
import { JobBattle } from '../../src/jobs/battle';
import { clampHit, painScaleClamped, topUp } from '../../src/jobs/balance';
import { JOB_IDS, JOB_INDEX, NEW_PARTY, type JobId } from '../../src/jobs/data';
import { jobsState } from '../../src/jobs/state';
import { WEAKNESS_FAMILIES } from '../../src/jobs/weakness';

/** Stops along the road: hero level, and the gear a casual party wears there (tools/balance, days 3 / 7 / 15 / 28). */
export const STAGES = [
  { level: 12, tier: 2, gear: 3 }, { level: 25, tier: 3, gear: 6 }, { level: 45, tier: 6, gear: 14 }, { level: 60, tier: 7, gear: 26 },
] as const;
export type Stage = { level: number; tier: number; gear: number };

export function party(jobs: readonly JobId[], s: Stage, seed: number) {
  const g = E.newGame(0, seed);
  g.heroes.forEach((h, i) => { h.job = JOB_INDEX[jobs[i]]; h.level = s.level; });
  for (const r of g.gear) { r.tier = s.tier; r.level = s.gear; }
  if (s.level >= 40) jobsState(g).promoted.fill(true);   // the class change (Lv 25, renown 5 and a quest) is behind them
  return g;
}

export interface Result { won: boolean; rounds: number; hp: number }
/** One fight from full health: a boss alone, or `n` ordinary foes of a family. */
export function fight(g: E.Game, level: number, o: { boss?: boolean; n?: number; family?: number; seed?: number }): Result {
  const boss = !!o.boss, n = boss ? 1 : o.n ?? 1, fam = o.family ?? 3, seed = ihash(g.seed, o.seed ?? 1, 911);
  const lvl = boss ? level : E.combatLevel(level), size = boss ? 3 : 1, jb = new JobBattle();
  jb.begin(g, { boss, guardian: false, size, level: lvl, seed, family: WEAKNESS_FAMILIES[fam], biome: seed % 10, atSea: false });
  const foes = groupHp(g, lvl, Array(n).fill(size)).map(h => Math.ceil(h * (boss ? 1 : E.homeHp(level))));
  const max = foes.reduce((a, b) => a + b), each = foes[0], dt = roundSim(g, max, boss, E.BOSS_TIME, n), dps = E.partyDps(g);
  const lag = Math.max(...g.heroes.map((_, i) => E.interval(g, i)));
  const cap = E.powerRatio(E.partyPower(g), lvl) >= E.ONE_SHOT_RATIO ? E.ONE_SHOT_CAP : 1;
  const hit = E.livePain(g, lvl, size) * (boss ? 1 : E.normalPain(level) * wildPain(E.homeShare(level)) * groupHitScale(n));
  const order: number[] = [], hurt = (dmg: number) => {
    for (let left = dmg, j = foes.findIndex(h => h > 0); left > 0 && j >= 0; j = foes.findIndex(h => h > 0)) { const d = Math.min(left, foes[j]); foes[j] -= d; left -= d; }
  };
  const alive = () => foes.reduce((a, b) => a + b, 0);
  let last: BossMove | null = null, dealt = 0;
  const end = (won: boolean, rounds: number) => ({ won, rounds, hp: jb.partyHp() });
  const top = boss ? BOSS_ROUNDS : 40;
  for (let round = 1; round <= top; round++) {
    jb.newRound();
    turnOrder(g, Array(n).fill(fam), Math.min(9, lvl), boss, order);
    for (const i of order) {
      if (i < 4) {
        const spells = E.spells(g.heroes[i]), k = foes.findIndex(h => h > 0);
        const a = jb.act(g, i, { atk: E.attack(g, i) * dt * jb.speed() / E.interval(g, i), crit: ihash(seed, round * 7 + i, round * 5) % 10 === 0,
          roll: 0.9 + ihash(seed + i, round, 5) % 21 / 100, special: round % 4 === 0 ? spells.at(-1) ?? null : null, foeGold: 0,
          foeHp: foes[k], foeIndex: k, foeLevel: lvl, foeMemberHpFrac: foes[k] / each }, alive() / max);
        if (a.flee) return end(false, round);
        if (!a.skip && !a.support && a.dmg > 0) { const d = Math.min(foes[k], clampHit(a.dmg, dealt, dps, round * dt)); dealt += d; foes[k] -= d; }
      } else if (foes[i - 4] > 0) {
        const pain = hit * painScaleClamped(jb.painScale());
        if (!boss) jb.foeTurn(g, pain, cap);
        else {
          const mad = foes[0] < max / 2;
          last = bossMove(round - 1, last, mad); jb.telegraph = last === 'windup';
          const p = pain * (mad && last !== 'big' ? E.BOSS_ENRAGE : 1);
          if (last === 'aoe') jb.foeTurnAll(g, p * E.BOSS_AOE, cap);
          else if (last !== 'windup') jb.foeTurn(g, p * (last === 'big' ? E.BOSS_BIG : 1), cap);
        }
      }
      if (alive() <= 0) return end(true, round);
      if (jb.wiped()) return end(false, round);
    }
    jb.step(dt);
    const chip = topUp(dealt, dps, round * dt, lag); hurt(chip); dealt += chip;
    if (alive() <= 0) return end(true, round);
  }
  return end(false, top);
}

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const r3 = (x: number) => Math.round(x * 1000) / 1000;
/** Boss levels tried against the reference party's power: from half a level under it to a level over. */
export const BOSS_STEPS = [-0.4, -0.2, 0, 0.2, 0.4, 0.6, 0.8];

/** How a party does at a stage: share of the boss ladder it beats, and HP left after an even pack of three and an even boss. */
export function rate(jobs: readonly JobId[], s: Stage, fights: number, seed0: number, at: number) {
  const wins: number[] = [], pack: number[] = [], packWin: number[] = [], bossHp: number[] = [], rounds: number[] = [];
  for (let k = 0; k < fights; k++) {
    const fresh = () => party(jobs, s, seed0 + k), fam = k % 16;
    for (const d of BOSS_STEPS) {
      const r = fight(fresh(), at + d, { boss: true, family: fam });
      wins.push(+r.won); if (d === 0) { bossHp.push(r.hp); rounds.push(r.rounds); }
    }
    const p = fight(fresh(), at - 0.3, { n: 3, family: fam });
    pack.push(p.hp); packWin.push(+p.won);
  }
  const g = party(jobs, s, seed0);
  return { power: r3(E.partyPower(g)), ladder: r3(mean(wins)), bossHp: r3(mean(bossHp)), bossRounds: r3(mean(rounds)), packHp: r3(mean(pack)), packWins: r3(mean(packWin)) };
}

/** Each job in turn takes the place of every member of the starting party; the four results are averaged. `team` = four of the same. */
export function sweepJobs(fights: number, seed: number) {
  return STAGES.map(s => {
    const at = E.partyPower(party(NEW_PARTY, s, seed));
    const jobs = Object.fromEntries(JOB_IDS.map(id => {
      const rs = NEW_PARTY.map((_, i) => rate(NEW_PARTY.map((j, k) => k === i ? id : j), s, Math.max(4, fights >> 1), seed, at));
      const avg = Object.fromEntries(Object.keys(rs[0]).map(k => [k, r3(mean(rs.map(r => r[k as keyof typeof r])))])) as ReturnType<typeof rate>;
      return [id, { ...avg, team: rate([id, id, id, id], s, Math.max(4, fights >> 1), seed, at) }];
    })) as Record<JobId, ReturnType<typeof rate> & { team: ReturnType<typeof rate> }>;
    return { ...s, at: r3(at), start: rate(NEW_PARTY, s, fights, seed, at), jobs };
  });
}

/** Every monster family against the starting party: HP a pack of three and a boss take, at an even match. */
export function sweepFamilies(fights: number, seed: number) {
  return STAGES.map(s => ({ level: s.level, families: Object.fromEntries(WEAKNESS_FAMILIES.slice(0, 16).map((name, family) => {
    const pack: Result[] = [], boss: Result[] = [];
    for (let k = 0; k < fights; k++) {
      const g = party(NEW_PARTY, s, seed + k), at = E.partyPower(g);
      pack.push(fight(g, at - 0.3, { n: 3, family }));
      boss.push(fight(party(NEW_PARTY, s, seed + k), at, { boss: true, family }));
    }
    return [name, { packHp: r3(mean(pack.map(r => r.hp))), packWins: r3(mean(pack.map(r => +r.won))), packRounds: r3(mean(pack.map(r => r.rounds))), bossHp: r3(mean(boss.map(r => r.hp))), bossWins: r3(mean(boss.map(r => +r.won))) }];
  })) }));
}

/** The road: a casual party at each hero level against the lands of that level. */
export function sweepRoad(fights: number, seed: number) {
  const gear = [[1, 1, 1], [6, 1, 2], [12, 2, 3], [20, 3, 4], [28, 4, 6], [36, 5, 9], [44, 6, 13], [52, 6, 19], [60, 7, 26], [68, 8, 45]];
  return gear.map(([level, tier, lv]) => {
    const s = { level, tier, gear: lv }, at = dangerForLevel(Math.min(60, level)), n = Math.max(1, Math.min(4, 1 + Math.floor(at / 2)));
    const pack: Result[] = [], boss: Result[] = [];
    for (let k = 0; k < fights; k++) {
      pack.push(fight(party(NEW_PARTY, s, seed + k), at, { n, family: k % 16 }));
      boss.push(fight(party(NEW_PARTY, s, seed + k), at, { boss: true, family: k % 16 }));
    }
    const g = party(NEW_PARTY, s, seed);
    return { level, danger: r3(at), power: r3(E.partyPower(g)), foes: n, packHp: r3(mean(pack.map(r => r.hp))), packWins: r3(mean(pack.map(r => +r.won))), packRounds: r3(mean(pack.map(r => r.rounds))),
      bossHp: r3(mean(boss.map(r => r.hp))), bossWins: r3(mean(boss.map(r => +r.won))), bossRounds: r3(mean(boss.map(r => r.rounds))) };
  });
}

/** What one more level or tier of each slot is worth per 1,000 gold (relative strength, the score Upgrade best uses). */
export function sweepGear(seed: number) {
  const score = (g: E.Game) => Math.log(E.partyDps(g) * E.rewardBonus(g)) + Math.log(3.4) * E.eff(E.defensePower(g));
  return STAGES.map(s => ({ level: s.level, slots: E.slots.map((slot, i) => {
    const g = party(NEW_PARTY, s, seed), row = { ...g.gear[i] }, base = score(g), gain = (f: (r: E.Row) => void) => { f(g.gear[i]); const v = Math.expm1(score(g) - base); g.gear[i] = { ...row }; return v; };
    return { slot, level: r3(gain(r => r.level++) / E.upgradeCost(i, row) * 1000), tier: r3(gain(r => r.tier++) / E.tierPrice(i, row) * 1000) };
  }) }));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const fights = Number(process.argv[2] ?? 24), seed = Number(process.argv[3] ?? 7);
  console.log(JSON.stringify({ fights, seed, jobs: sweepJobs(fights, seed), families: sweepFamilies(fights, seed), road: sweepRoad(fights, seed), gear: sweepGear(seed) }, null, 1));
}
