// The outliers the balance sweep found (Todd 2026-12-27) stay fixed: tools/balance/sweep.ts, same seeds, fewer fights.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import { dangerForLevel, levelAt } from '../src/bigworld/gen';
import { JOB_IDS, NEW_PARTY, type JobId } from '../src/jobs/data';
import { party, rate, STAGES, sweepGear, sweepRoad } from '../tools/balance/sweep';

test('no wall in the middle of the road: a party on level with its lands wins there, all the way', () => {
  for (const r of sweepRoad(16, 7)) {
    assert.ok(r.packWins >= 0.8, `Lv ${r.level}: beats ${Math.round(r.packWins * 100)}% of wild packs (4% at Lv 36 before)`);
    assert.ok(r.bossWins >= 0.8, `Lv ${r.level}: beats ${Math.round(r.bossWins * 100)}% of bosses`);
    if (r.level <= 60) assert.ok(r.danger - r.power < 0.3, `Lv ${r.level}: lands ${r.danger} vs party ${r.power}`);
  }
  // Levels and lands still map one to one, both ways.
  for (let l = 1; l <= 60; l++) assert.ok(Math.abs(levelAt(dangerForLevel(l)) - l) < 1e-9);
});

test('no useless or runaway job: four of a kind stay within reach of each other', () => {
  const four = (id: JobId) => [id, id, id, id];
  for (const s of STAGES) {
    const power = Object.fromEntries(JOB_IDS.map(id => [id, E.eff(E.partyPower(party(four(id), s, 7)))])) as Record<JobId, number>;
    const start = E.eff(E.partyPower(party(NEW_PARTY, s, 7)));   // (eff: one step is x3.4 strength at any level)
    // White Mages trade damage for healing; everyone else hits within ~15% of the starting party, or harder.
    for (const id of JOB_IDS) assert.ok(power[id] - start > (id === 'whitemage' ? -0.25 : -0.12) && power[id] - start < 0.2, `Lv ${s.level} ${id}: ${(power[id] - start).toFixed(2)}`);
  }
  const s = STAGES[3], at = E.partyPower(party(NEW_PARTY, s, 7));
  const ladder = (id: JobId) => rate(four(id), s, 8, 7, at).ladder;
  assert.ok(ladder('summoner') >= 0.38, 'a Summoner team beat 32% of the boss ladder');
  const lead = ladder('berserker') - rate(NEW_PARTY, s, 8, 7, at).ladder;
  assert.ok(lead <= 0.18, `a Berserker team beat 21 points more of it than the starting party (now ${Math.round(lead * 100)})`);
});

test('no useless slot: a level or tier of any gear is worth about the same per gold', () => {
  for (const { level, slots } of sweepGear(7)) for (const k of ['level', 'tier'] as const) {
    const v = slots.map(x => x[k]).filter(x => x >= 0.002);   // (rounded to 0.001: late steps are too small to compare)
    if (v.length === 3) assert.ok(Math.max(...v) / Math.min(...v) < 2.1, `Lv ${level} ${k}: ${v.join(' / ')} (up to 9x before)`);
  }
});
