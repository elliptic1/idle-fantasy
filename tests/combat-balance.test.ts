// Symmetric combat model (Todd's dungeon bug: foes hit for ~0 yet took 4-5 rounds to kill).
// Foe attack and HP scale from one threat number; hits use a ratio formula with a floor, so an even
// match kills a foe in ~2-3 rounds and a fresh hero falls in ~6-10 hits. Numbers come from
// combat.expectedFight, the formulas the live battle (world.ts foeAction, jobs land()) runs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import { BOSS_ROUNDS, expectedFight } from '../src/combat';
import { PARTIES, levelAtRatio } from '../tools/combat-parties';

const BALANCED = ['Todd, armor caught up', 'mid game (renown 3, Lv 12)', 'early (renown 0, Lv 4)'];
const fight = (name: string, r: number, kind: 'normal' | 'mini' | 'boss') => {
  const g = PARTIES[name](); return expectedFight(g, levelAtRatio(E.partyPower(g), r), kind);
};

test('combat: overworld rounds at even / +30% / -30% power', () => {
  for (const name of Object.keys(PARTIES)) {
    const [up, even, down] = [1.3, 1, 0.7].map(r => fight(name, r, 'normal').rounds);
    // Todd 2026-12-10: home foes have more HP (economy.homeHp), so fights there run a round or two longer.
    const home = 1.5 * E.homeShare(E.partyPower(PARTIES[name]()));
    assert.ok(even >= 2 && even <= 3 + home, `${name}: even match ${even.toFixed(2)} rounds`);
    assert.ok(up < even && up >= 1.5, `${name}: +30% faster (${up.toFixed(2)})`);
    assert.ok(down > even && down <= 3.5 + home, `${name}: -30% slower (${down.toFixed(2)})`);
  }
});

test('combat: dungeon floors climb gradually; at +-30% power the floor plays like the overworld', () => {
  for (const name of Object.keys(PARTIES)) {
    const g = PARTIES[name](), P = E.partyPower(g), most = 3 + 2 * E.homeShare(P);   // (home foes have more HP)
    let prev = 0;
    for (let f = 0; f < 5; f++) {
      const lv = E.dungeonLevel(P, P, f), x = expectedFight(g, lv, 'normal');
      assert.ok(x.rounds > prev && x.rounds >= 2 && x.rounds <= most, `${name}: floor ${f + 1} ${x.rounds.toFixed(2)} rounds`);
      prev = x.rounds;
    }
    // A floor entered over- or under-powered (entrance level set by power ratio).
    const at = (r: number) => expectedFight(g, E.dungeonLevel(levelAtRatio(P, r), P, 1), 'normal').rounds;
    assert.ok(at(1.3) < at(1) && at(1) < at(0.7), `${name}: dungeon floor follows power`);
    assert.ok(at(1) >= 2 && at(1) <= most && at(1.3) >= 1.5 && at(0.7) <= most + 0.8);
    const mini = expectedFight(g, E.dungeonLevel(P, P, 2, 'mini'), 'mini').rounds;
    const boss = expectedFight(g, E.dungeonLevel(P, P, 4, 'boss'), 'boss').rounds;
    assert.ok(mini > prev && mini < boss, `${name}: mini-boss ${mini.toFixed(2)} between floors and boss`);
    assert.ok(boss <= BOSS_ROUNDS, `${name}: dungeon boss beatable at an even match (${boss.toFixed(2)})`);
  }
});

test('combat: boss rounds at even / +30% / -30% power (10-round limit is the gear check)', () => {
  for (const name of Object.keys(PARTIES)) {
    const [up, even, down] = [1.3, 1, 0.7].map(r => fight(name, r, 'boss').rounds);
    assert.ok(even >= 6 && even <= 9, `${name}: boss at even ${even.toFixed(2)} rounds`);
    assert.ok(up < even && up <= BOSS_ROUNDS * 0.7, `${name}: boss at +30% ${up.toFixed(2)}`);
    assert.ok(down > BOSS_ROUNDS, `${name}: boss at -30% is a wall (${down.toFixed(2)})`);
  }
});

// Todd 2026-12-10 ("the enemies are doing no damage to them"): ordinary foes hit economy.FOE_PAIN x
// harder than the old ~6-10 hits to KO, so an even fight costs the party real HP.
test('combat: hits to KO a fresh hero at even is ~2.5-4.5, fewer underpowered, more overpowered', () => {
  for (const name of BALANCED) {
    const [up, even, down] = [1.3, 1, 0.7].map(r => 1 / fight(name, r, 'normal').hit);
    // In the home lands a foe at the party's own level fights a little above it (economy.combatLevel).
    // 2026-12-14: defence comes from armor (economy.livePain): armor lagging the weapon (mid game) is hit a little harder.
    const g = PARTIES[name](), lag = g.gear[1].level < g.gear[0].level || g.gear[1].tier < g.gear[0].tier;
    const lo = E.homeShare(E.partyPower(g)) > 0 ? 1.5 : lag ? 2 : 2.5;
    assert.ok(even >= lo && even <= 4.5, `${name}: ${even.toFixed(1)} hits to KO at even`);
    assert.ok(up > even && down < even, `${name}: hits follow power (${up.toFixed(1)} / ${down.toFixed(1)})`);
  }
});

test('combat: no normal foe deals < 3% of a hero\'s max HP at an even match', () => {
  for (const name of Object.keys(PARTIES)) {
    const g = PARTIES[name](), P = E.partyPower(g);
    const levels = [P, ...[0, 1, 2, 3, 4].map(f => E.dungeonLevel(P, P, f))];
    for (const lv of levels) {
      const hit = expectedFight(g, lv, 'normal').hit;
      assert.ok(hit >= 0.03, `${name} at Lv ${lv.toFixed(2)}: hit ${(hit * 100).toFixed(1)}%`);
    }
  }
});

test('combat: hit formula is a ratio with a floor; attack and HP share one threat', () => {
  // atk^2/(atk+def) with a min of HIT_MIN_RAW of raw attack: never zero, even far outmatched.
  assert.ok(E.hitCurve(1, 1000) >= 2 * E.HIT_MIN_RAW / 1000 - 1e-12);
  assert.ok(Math.abs(E.hitCurve(5, 5) - 1) < 1e-9, 'even attack vs defense: unit hit');
  for (const L of [1, 4, 7]) {
    const up = E.uneff(E.eff(L) + 0.5);
    const atk = E.foeAttack(up) / E.foeAttack(L), hp = E.monsterHp(up, 1) / E.monsterHp(L, 1);
    assert.ok(Math.abs(atk - hp) < 0.01 * hp, `Lv ${L}: attack x${atk.toFixed(3)} = HP x${hp.toFixed(3)}`);
  }
});
