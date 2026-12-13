// Thief Steal (Todd, 2026-12-11): odds by level gap, ~30% of turns, once per foe (a miss leaves it,
// at most two tries), never off a nearly-dead foe, modest gold.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import { JOB_INDEX } from '../src/jobs/data';
import { JobBattle, type ActInput } from '../src/jobs/battle';
import { STEAL_MAX, STEAL_MIN, STEAL_RATE, STEAL_TRIES, stealChance, stealGold } from '../src/jobs/steal';

function thiefFight(seed: number, heroLevel = 10, foeLevel = 10) {
  const g = E.newGame(0, 42);
  g.heroes[0].job = JOB_INDEX.thief;
  for (const h of g.heroes) h.level = heroLevel;
  const b = new JobBattle();
  b.begin(g, { boss: false, guardian: false, size: 1, family: 'Slime', level: foeLevel, seed, biome: 0, atSea: false });
  return { g, b };
}
const input = (over: Partial<ActInput> = {}): ActInput => ({ atk: 10, crit: false, roll: 1, special: null, foeGold: 40, ...over });

test('steal odds: 50-60% at even levels, scale with the level gap, clamped', () => {
  for (const lv of [1, 10, 40]) {
    const p = stealChance(lv, lv);
    assert.ok(p >= 0.5 && p <= 0.6, `even levels ${lv}: ${p}`);
  }
  assert.ok(stealChance(13, 10) > stealChance(10, 10), 'outlevelling the foe helps');
  assert.ok(stealChance(7, 10) < stealChance(10, 10), 'a higher-level foe is harder');
  for (let d = -20; d < 20; d++) assert.ok(stealChance(10 + d + 1, 10) >= stealChance(10 + d, 10), 'monotonic');
  assert.equal(stealChance(50, 1), STEAL_MAX);
  assert.equal(stealChance(1, 50), STEAL_MIN);
  assert.ok(stealChance(10, 10, 1.1) > stealChance(10, 10), 'speed helps');
});

test('steal: chosen on about STEAL_RATE of turns while there is something to steal', () => {
  let steals = 0;
  const N = 400;
  for (let s = 0; s < N; s++) {
    const { g, b } = thiefFight(s * 7919 + 1);
    if (b.act(g, 0, input(), 1).choice === 'steal') steals++;
  }
  const rate = steals / N;
  assert.ok(Math.abs(rate - STEAL_RATE) < 0.08, `first-turn steal rate ${rate}`);
});

test('steal: each foe robbed at most once, at most STEAL_TRIES attempts, others still stealable', () => {
  let hits = 0, attempts = 0;
  for (let s = 0; s < 60; s++) {
    const { g, b } = thiefFight(s + 100);
    const per = [0, 0];
    const got = [0, 0];
    for (let k = 0; k < 60; k++) {
      const foe = k < 30 ? 0 : 1;
      const r = b.act(g, 0, input({ foeIndex: foe }), 1);
      if (r.choice !== 'steal') continue;
      per[foe]++;
      assert.ok(got[foe] === 0, 'never a second steal after a success');
      if (r.steal === 'hit') { got[foe]++; assert.equal(r.gold, 60); hits++; }
      else { assert.equal(r.steal, 'miss'); assert.equal(r.gold, 0); }
      assert.equal(r.dmg, 0, 'a steal deals no damage');
    }
    for (const n of per) assert.ok(n <= STEAL_TRIES, `attempts ${n}`);
    attempts += per[0] + per[1];
    assert.equal(b.robbed[0], got[0] === 1);
    assert.equal(b.robbed[1], got[1] === 1);
  }
  assert.ok(hits > 0 && hits < attempts, 'some hits, some misses');
  const ratio = hits / attempts;
  assert.ok(ratio > 0.4 && ratio < 0.7, `even-level success ${ratio}`);
});

test('steal: a miss does not use up the foe (second try allowed)', () => {
  let sawRetry = false;
  for (let s = 0; s < 200 && !sawRetry; s++) {
    const { g, b } = thiefFight(s + 5000, 1, 30);   // far over-levelled foe: mostly misses
    let misses = 0;
    for (let k = 0; k < 60; k++) {
      const r = b.act(g, 0, input(), 1);
      if (r.choice !== 'steal') continue;
      if (r.steal === 'miss') misses++;
      if (misses === 1 && k > 0 && b.stealTries[0] === 2) sawRetry = true;
    }
  }
  assert.ok(sawRetry, 'a missed foe gets a second attempt');
});

test('steal: skipped when the foe (or the group) is nearly dead', () => {
  for (let s = 0; s < 200; s++) {
    const { g, b } = thiefFight(s + 9000);
    assert.notEqual(b.act(g, 0, input({ foeMemberHpFrac: 0.2 }), 1).choice, 'steal', 'member nearly dead');
    assert.notEqual(b.act(g, 0, input(), 0.25).choice, 'steal', 'group nearly dead');
  }
});

test('steal gold: about a quarter of a chest (one fight of walking gold), more for big foes', () => {
  for (const lv of [1, 10, 30]) {
    const g = E.newGame(0, 1);
    g.level = lv;
    for (const h of g.heroes) h.level = lv;
    const pilfer = stealGold(g, lv, 1) * 1.5;
    const chest = E.chestGold(g);
    assert.ok(pilfer > 0.1 * chest && pilfer < 0.6 * chest, `lv ${lv}: pilfer ${pilfer} vs chest ${chest}`);
    assert.ok(stealGold(g, lv, 2) > stealGold(g, lv, 1));
    assert.ok(stealGold(g, lv + 5, 1) > stealGold(g, lv, 1), 'tougher foes carry more');
    assert.ok(stealGold(g, lv, 3) <= stealGold(g, lv, 1) * 2.5 + 1e-9, 'bosses capped');
  }
});
