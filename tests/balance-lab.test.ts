import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import { BOSS_ROUNDS } from '../src/combat';
import { dangerForLevel } from '../src/bigworld/gen';
import { baseline, example, validate, type Experiment } from '../tools/balance/config';
import { paceRatio, simulate } from '../tools/balance/engine';
import { spendAll } from '../tools/balance/spend';

const short: Experiment = { ...example, parties: 3, days: 3, seed: 0xffffffff, variant: baseline };

test('matched settings produce identical reports, including combat, with repeatable seeded draws', () => {
  const input = structuredClone(short);
  const progress: number[] = [];
  const result = simulate(input, n => progress.push(n));
  assert.deepEqual(progress, [1, 2, 3]);
  assert.deepEqual(result.control, result.variant);
  assert.deepEqual(simulate(input), result);
  assert.deepEqual(input, short);
  assert.deepEqual(JSON.parse(JSON.stringify(result)), result);
});

test('batch averages, percentiles and milestone reach agree with independent single-party runs', () => {
  const all = simulate(short).control;
  const one = [0xffffffff, 0, 1].map(seed => simulate({ ...short, parties: 1, seed }).control);
  for (const [i, day] of all.days.entries()) {
    const levels = one.map(s => s.days[i].level);
    assert.ok(Math.abs(day.level - levels.reduce((a, b) => a + b, 0) / one.length) < 1e-9);
    assert.equal(day.p10, Math.min(...levels));
    assert.equal(day.p90, Math.max(...levels));
    assert.ok(day.spent <= day.gold + 1e-6);
    assert.ok(day.distance > 0 && day.distance <= 100);
    assert.ok(day.xp > (all.days[i - 1]?.xp ?? 0));
  }
  for (const m of all.milestones) {
    assert.equal(m.reached, one.filter(s => s.days.some(d => d.level >= m.level)).length);
    assert.equal(m.medianDay === null, m.reached === 0);
  }
});

test('HP changes apply to the fighting portion of the rate, preserving downtime', () => {
  const g = E.newGame(0, 1);
  const { kps } = E.rates(g);
  assert.equal(paceRatio(g, kps, 100), 1);
  const ratio = paceRatio(g, kps, 200);
  assert.ok(ratio > 0.5 && ratio < 1);
  assert.ok(Math.abs(1 / (ratio * kps) - (2 / kps - E.TRAVEL - 0.6)) < 1e-9);
});

test('zero XP holds all heroes at level 1, a fixed boss stays fixed, every fight has one outcome', () => {
  const r = simulate({ ...short, bossLevel: 60, variant: { ...baseline, xp: 0, jobs: ['sage', 'bard', 'monk', 'thief'] } });
  assert.equal(r.variant.days.at(-1)!.level, 1);
  assert.equal(r.variant.days.at(-1)!.xp, 0);
  assert.ok(r.control.days.at(-1)!.level > 1);
  for (const { boss } of [r.control, r.variant]) {
    assert.equal(boss.win + boss.wipe + boss.timeout + boss.fled, short.parties);
    assert.ok(boss.rounds >= 1 && boss.rounds <= BOSS_ROUNDS);
    assert.ok(Math.abs(boss.power - dangerForLevel(60)) < 1e-9);
  }
});

test('boss damage never changes the preceding simulation, and zero damage costs the starter team no HP', () => {
  const r = simulate({ ...short, variant: { ...baseline, bossDamage: 0 } });
  assert.deepEqual(r.control.days, r.variant.days);
  assert.equal(r.variant.boss.power, r.control.boss.power);
  assert.equal(r.variant.boss.hp, 100);
  assert.ok(r.control.boss.hp < 100);
});

test('bad imported settings fail before a run starts', () => {
  for (const invalid of [{ days: 0 }, { parties: 1001 }, { seed: -1 }, { days: 1.2 }, { schedule: 'constructor' },
    { bossLevel: 61 }, { variant: { ...baseline, jobs: ['warrior'] } }, { variant: { ...baseline, hp: NaN } }]) {
    assert.throws(() => validate({ ...short, ...invalid } as Experiment));
  }
});

test('seed 48 day 7 spends on the first of two trinkets tied to floating-point precision', () => {
  const g = E.newGame(0, 48);
  E.earnXp(g, 37612);
  g.gold = 139.14;
  g.renown = 5;
  g.level = 4.921874794206024;
  g.gear = [[2, 5], [3, 6], [3, 3], [4, 6], [4, 9], [4, 4], [4, 5], [2, 5], [2, 3], [3, 5], [2, 6], [2, 3]]
    .map(([tier, level]) => ({ tier, level }));
  assert.ok(Math.abs(E.upgradeValue(g, 8) - E.upgradeValue(g, 11)) < 1e-13);
  spendAll(g);
  assert.equal(g.gear[8].level, 4);
  assert.equal(g.gear[11].level, 3);
});
