// Early-game XP pacing (Todd 2026-12-10: "I just started a brand new game from scratch, and two or
// three minutes in I had enough experience to level up to level five and six for everybody"). The
// old curve's first levels were nearly free (legacyLevelCost's ramp), so once fights and finds paid
// minutes of the idle rate a single Lv 1 fight was worth more than a level. tools/early-xp.ts drives
// the real World headless from a fresh save (fights, finds, quests claimed, XP spent at once) and
// prints XP by source minute by minute.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import { earlyGame } from '../tools/early-xp';

test('a fresh save, 20 minutes of active play: no runaway levels, the target timeline roughly holds', async () => {
  for (const seed of [7, 1337]) {
    const rows = await earlyGame(20, seed);
    const at = (m: number) => rows[m - 1];
    const max = (m: number) => Math.max(...at(m).levels), min = (m: number) => Math.min(...at(m).levels);
    const when = (lv: number) => rows.find(r => Math.min(...r.levels) >= lv)?.minute ?? Infinity;
    const trace = rows.map(r => `${r.minute}:${r.levels.join('/')}`).join(' ');
    // Hard limits (the bug: Lv 5-6 for everyone at 2-3 minutes).
    assert.ok(max(5) <= 3, `seed ${seed}: at most Lv 3 after 5 minutes (${trace})`);
    assert.ok(max(20) <= 6, `seed ${seed}: at most Lv 6 after 20 minutes (${trace})`);
    // Targets, loosely: Lv 2 at ~2-3 min, Lv 3 at ~5-8, Lv 5 at ~25-35 (so not yet by 15 minutes).
    // 2026-12-11 (FF rules, vitals.ts): KO'd heroes earn no XP and ride the sled until revived, so an
    // unlucky start runs a minute or two later (was: Lv 2 within 6, Lv 3 by 12).
    assert.ok(when(2) <= 7, `seed ${seed}: everyone Lv 2 within 7 minutes (${trace})`);
    assert.ok(when(3) >= 3 && when(3) <= 14, `seed ${seed}: everyone Lv 3 at 3-14 minutes (${trace})`);
    assert.ok(min(15) < 5, `seed ${seed}: not everyone Lv 5 by 15 minutes (${trace})`);
    assert.ok(min(20) >= 3, `seed ${seed}: but still moving: everyone Lv 3+ by 20 minutes (${trace})`);
  }
});

test('no one-off reward is worth more than half a party level', () => {
  const g = E.newGame(0, 7);
  const half = Math.ceil(E.ONE_OFF_CAP * E.partyLevelCost(g));
  assert.equal(E.partyLevelCost(g), 4 * E.levelCost(1));
  for (const m of [E.XP_MINUTES.first, E.XP_MINUTES.guardian, E.XP_MINUTES.dungeonBoss, 90]) assert.ok(E.xpMinutes(g, m) <= half, `${m} idle min at Lv 1`);
  // A landmark is still clearly worth more than a fight.
  assert.ok(E.xpMinutes(g, E.XP_MINUTES.first) >= 4 * E.xpMinutes(g, E.XP_MINUTES.fight));
});

test('the idle rate grows with level instead of starting high (HUD XP/min vs the level curve)', () => {
  const g = E.newGame(0, 7);
  const perLevel = (lv: number) => { g.heroes.forEach(h => { h.level = lv; }); return E.levelCost(lv) / E.idleXpPerMin(g); };
  // Idle minutes for one hero level: Lv 1 is no longer ~2 minutes (it was 2.2: +55 XP/min vs 120 XP).
  assert.ok(perLevel(1) >= 8, `Lv 1: ${perLevel(1).toFixed(1)} idle minutes a hero level`);
  for (let lv = 2; lv <= 14; lv++) assert.ok(perLevel(lv) >= perLevel(lv - 1), `idle minutes per level never fall (Lv ${lv})`);
  // Above the damp the rate is untouched.
  assert.equal(E.earlyXp(E.EARLY_XP_LEVEL), 1);
  assert.equal(E.earlyXp(40), 1);
});
