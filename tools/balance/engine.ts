import * as E from '../../src/economy';
import { dangerAt, dangerForLevel, levelAt, LEVEL_MAX } from '../../src/bigworld/gen';
import { travelSpeedAt } from '../../src/bigworld/level-gap';
import { ihash, u01 } from '../../src/bigworld/noise';
import { dangerLimit } from '../../src/bigworld/offline';
import { IDLE_PACE, SEA_SPEED, STALL_RATE } from '../../src/bigworld/pacing';
import { CIRCUMFERENCE } from '../../src/bigworld/sphere';
import { JOB_INDEX } from '../../src/jobs/data';
import { challenge, type Outcome } from './boss';
import { baseline, schedules, validate, type Experiment, type Tuning } from './config';
import { spendAll } from './spend';

export const targets = [10, 25, 50, 60];
const avgSize = 1 + E.BIG_CHANCE * (E.SIZE_HP[2] - 1);

// Scale only the fighting part of economy.rates' kill cycle. Travel and recovery still cost time.
export function paceRatio(g: E.Game, kps: number, hp: number) {
  if (hp === 100) return 1;
  return 1 / (1 + (hp / 100 - 1) * E.fightSeconds(g, g.level, 1) * avgSize * kps);
}

function daySample(g: E.Game, distance: number, blocked: boolean) {
  return {
    level: E.partyLevel(g), power: E.partyPower(g), dps: E.partyDps(g), renown: g.renown,
    tier: g.gear.reduce((sum, r) => sum + r.tier, 0) / g.gear.length,
    gear: g.gear.reduce((sum, r) => sum + r.level, 0) / g.gear.length,
    gold: g.goldTotal, spent: g.goldTotal - g.gold, xp: g.xpTotal, distance: distance * 100,
    wall: blocked ? 100 : 0, plateau: E.landShare(g) < E.PLATEAU_SHARE ? 100 : 0,
  };
}
export type Metrics = ReturnType<typeof daySample>;
export type Metric = keyof Metrics;
export type Daily = Metrics & { day: number; p10: number; p90: number };
export interface Summary {
  days: Daily[];
  milestones: { level: number; reached: number; medianDay: number | null }[];
  boss: Record<Outcome, number> & { rounds: number; hp: number; power: number };
}
export interface Report { config: Experiment; control: Summary; variant: Summary }

function play(seed: number, c: Experiment, t: Tuning, sample: (day: number, data: Metrics) => void) {
  const g = E.newGame(0, seed);
  g.heroes.forEach((hero, i) => { hero.job = JOB_INDEX[t.jobs[i]]; });
  const { sessions, minutes } = schedules[c.schedule];
  const away = 86400 / sessions - minutes * 60;
  const route = u01(ihash(seed, 0, 101));
  let distance = 0, blocked = false;
  // Approximate free roaming along a radius. Vary the terrain mix and detours by seed,
  // keeping the same route draws for both sides even when they earn different rewards.
  function walk(seconds: number, speed: number) {
    const power = E.partyPower(g);
    const frontier = Math.min(1, (levelAt(dangerLimit(power, false)) - 1) / (LEVEL_MAX - 1));
    const tiles = seconds * IDLE_PACE * speed * travelSpeedAt(g, g.land ?? 0);
    const next = distance + tiles / (CIRCUMFERENCE / 2);
    blocked = frontier < 1 && next > frontier;
    distance = Math.max(distance, Math.min(next, frontier));
    g.land = dangerAt(distance);
    g.level = E.encounterLevel(g.land, power);
  }

  for (let day = 0; day < c.days; day++) {
    let hitWall = false;
    for (let session = 0; session < sessions; session++) {
      const n = day * sessions + session;
      const speed = 0.85 + (SEA_SPEED - 0.85) * (0.65 * route + 0.35 * u01(ihash(seed, n, 102)));
      if (n > 0) {
        walk(away, speed);
        hitWall ||= blocked;
        const eff = Math.min(E.effectiveSeconds(away), E.awayCap(g)) * (blocked ? STALL_RATE : 1);
        // Idle loot is time-based. Keep that clock independent of HP changes.
        const ratio = t.hp === 100 ? 1 : paceRatio(g, E.rates(g).kps, t.hp);
        const idle = E.idleRewards(g, eff);
        const gold = (idle.gold + E.OFFLINE_CHESTS * E.chestGold(g)) * E.landGoldShare(g);
        E.earnXpFrac(g, idle.xp * ratio * t.xp / 100);
        E.earnGold(g, gold * t.gold / 100);
        for (const item of idle.loot) E.loot(g, item.slot, item.tier);
      }
      spendAll(g);
      for (let minute = 0; minute < minutes; minute += 5) {
        walk(300, speed);
        hitWall ||= blocked;
        const r = E.rates(g);
        const xp = r.xp * E.LIVE_XP_MULT * paceRatio(g, r.kps, t.hp);
        const gold = r.gold * E.PLAY_GOLD * E.landGoldShare(g);
        E.earnXpFrac(g, xp * 300 * t.xp / 100);
        E.earnGold(g, gold * 300 * t.gold / 100);
        if ((minute + 5) % 10 === 0) {
          const roll = ihash(seed, n, minute);
          E.loot(g, roll % g.gear.length, E.lootTier(g.level, roll >>> 4));
        }
        E.recordKill(g, g.level);
        spendAll(g);
      }
    }
    sample(day, daySample(g, distance, hitWall));
  }
  return g;
}

function collector(c: Experiment) {
  const sums: Metrics[] = [];
  const levels = Array.from({ length: c.days }, () => [] as number[]);
  const times = targets.map(() => [] as number[]);
  const boss: Summary['boss'] = { win: 0, wipe: 0, timeout: 0, fled: 0, rounds: 0, hp: 0, power: 0 };
  let next = 0;
  function sample(day: number, data: Metrics) {
    if (day === 0) next = 0;
    levels[day].push(data.level);
    while (next < targets.length && data.level >= targets[next]) times[next++].push(day + 1);
    if (!sums[day]) sums[day] = data;
    else for (const k of Object.keys(data) as Metric[]) sums[day][k] += data[k];
  }
  function fight(g: E.Game, power: number, t: Tuning) {
    const result = challenge(g, power, t);
    boss[result.outcome]++;
    boss.rounds += result.rounds;
    boss.hp += result.hp * 100;
    boss.power += power;
  }
  const numeric = (a: number, b: number) => a - b;
  // Drop insignificant floating point noise only when reporting cohort means.
  const mean = (sum: number) => Number((sum / c.parties).toPrecision(12));
  function summary(): Summary {
    const days = sums.map((s, i) => {
      const sorted = levels[i].sort(numeric);
      for (const key of Object.keys(s) as Metric[]) s[key] = mean(s[key]);
      return { ...s, day: i + 1, p10: sorted[Math.ceil(c.parties * 0.1) - 1], p90: sorted[Math.ceil(c.parties * 0.9) - 1] };
    });
    const milestones = times.map((list, i) => {
      list.sort(numeric);
      const n = list.length;
      const medianDay = n ? (list[Math.floor((n - 1) / 2)] + list[Math.floor(n / 2)]) / 2 : null;
      return { level: targets[i], reached: n, medianDay };
    });
    return { days, milestones, boss: { ...boss, rounds: mean(boss.rounds), hp: mean(boss.hp), power: mean(boss.power) } };
  }
  return { sample, fight, summary };
}

export function simulate(config: Experiment, progress?: (done: number) => void): Report {
  validate(config);
  const a = collector(config), b = collector(config);
  for (let i = 0; i < config.parties; i++) {
    const seed = (config.seed + i) >>> 0;
    const control = play(seed, config, baseline, a.sample);
    const variant = play(seed, config, config.variant, b.sample);
    const power = config.bossLevel ? dangerForLevel(config.bossLevel) : E.partyPower(control);
    a.fight(control, power, baseline);
    b.fight(variant, power, config.variant);
    progress?.(i + 1);
  }
  return { config, control: a.summary(), variant: b.summary() };
}
