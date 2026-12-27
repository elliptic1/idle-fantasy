import * as E from '../../src/economy';
import { battleHp, bossMove, BOSS_ROUNDS, roundSim, turnOrder, type BossMove } from '../../src/combat';
import { ihash } from '../../src/bigworld/noise';
import { JobBattle } from '../../src/jobs/battle';
import { clampHit, painScaleClamped, topUp } from '../../src/jobs/balance';
import { stealGold } from '../../src/jobs/steal';
import type { Tuning } from './config';

export type Outcome = 'win' | 'wipe' | 'timeout' | 'fled';

// One isolated full-health Beast boss. Mirrors World.fight's single-target rules without
// animation, group targeting or reward side effects. The simulated save is discarded after this.
export function challenge(g: E.Game, level: number, tuning: Tuning) {
  const battle = new JobBattle();
  const seed = ihash(g.seed, 1, 911);
  battle.begin(g, { boss: true, guardian: false, size: 3, level, seed, family: 'Beast', biome: 0, atSea: false });
  const max = Math.ceil(battleHp(g, level, 3) * tuning.hp / 100);
  const dt = roundSim(g, max, true, E.BOSS_TIME);
  const dps = E.partyDps(g), lag = Math.max(...g.heroes.map((_, i) => E.interval(g, i)));
  const cap = E.powerRatio(E.partyPower(g), level) >= E.ONE_SHOT_RATIO ? E.ONE_SHOT_CAP : 1;
  const hit = E.livePain(g, level, 3) * tuning.bossDamage / 100;
  let hp = max, last: BossMove | null = null;
  const order: number[] = [];
  const finish = (outcome: Outcome, rounds: number) => ({ outcome, rounds, hp: battle.partyHp() });
  for (let round = 1; round <= BOSS_ROUNDS; round++) {
    battle.newRound();
    turnOrder(g, 0, Math.min(9, level), true, order);
    for (const i of order) {
      if (i < 4) {
        const spells = E.spells(g.heroes[i]);
        const action = battle.act(g, i, {
          atk: E.attack(g, i) * dt * battle.speed() / E.interval(g, i),
          crit: ihash(g.seed, round * 7 + i, round * 5) % 10 === 0,
          roll: 0.9 + (ihash(i, round, 5) % 21) / 100,
          special: round % 4 === 0 ? spells.at(-1) ?? null : null,
          foeGold: stealGold(g, level, 3) * E.landGoldShare(g),
          foeHp: hp, foeIndex: 0, foeLevel: level, foeMemberHpFrac: hp / max,
        }, hp / max);
        if (action.flee) return finish('fled', round);
        if (!action.skip && !action.support && action.dmg > 0) {
          hp -= clampHit(action.dmg, max - hp, dps, round * dt);
        }
      } else {
        const enraged = hp < max / 2;
        last = bossMove(round - 1, last, enraged);
        battle.telegraph = last === 'windup';
        const pain = hit * painScaleClamped(battle.painScale()) * (enraged && last !== 'big' ? E.BOSS_ENRAGE : 1);
        if (last === 'aoe') battle.foeTurnAll(g, pain * E.BOSS_AOE, cap);
        else if (last !== 'windup') battle.foeTurn(g, pain * (last === 'big' ? E.BOSS_BIG : 1), cap);
      }
      battle.store(g);
      if (hp <= 0) return finish('win', round);
      if (battle.wiped()) return finish('wipe', round);
    }
    battle.step(dt);
    hp -= topUp(max - hp, dps, round * dt, lag);
    if (hp <= 0) return finish('win', round);
  }
  return finish('timeout', BOSS_ROUNDS);
}
