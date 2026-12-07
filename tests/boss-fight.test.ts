// Boss fights (Todd, Slag Ashlands on 705174a: floor monsters tickled, then the final boss
// one-shot every hero in four turns). Boss threat is the final floor's; the boss factor is mostly
// HP (BOSS_HP) and move variety (combat.bossMove: telegraphed big hit, area attack, phase 2), with
// only x1.45 attack. Live fights run through world.ts on stand-in canvases, like world.test.ts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import { bossMove, expectedFight, type BossMove } from '../src/combat';
import { PARTIES, levelAtRatio } from '../tools/combat-parties';

const noop = () => {};
const fakeCtx: unknown = new Proxy({}, {
  get: (_t, k) => k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }) : k === 'measureText' ? () => ({ width: 10 }) : noop,
  set: () => true,
});
const g0 = globalThis as unknown as { document?: unknown };
g0.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => fakeCtx }) };
(globalThis as unknown as { ImageData?: unknown }).ImageData ??= class { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} };
const { World } = await import('../src/world');
const signals = new Proxy({}, { get: () => noop }) as never;

/** One live boss fight at power/threat r: rounds, won, heroes down at the end, the biggest single hit. */
function bossFight(party: string, r: number, seed: number) {
  const g = PARTIES[party](); g.seed = 100 + seed;
  const w = new World({ getContext: () => fakeCtx } as never, g, signals) as unknown as Record<string, any>;
  w.nextEnemy = 1e9; w.nextChest = 1e9; g.hp = 1;
  w.startBattle({ p: w.ahead(1.2, 0), look: { archetype: (seed * 5) % 12, hue: 40, size: 3, seed: 7 + seed }, name: 'Boss', boss: true, level: levelAtRatio(E.partyPower(g), r), interior: 'boss' });
  const b = w.battle, jb = w.jobs, prev = [...jb.hp];
  let down = 0, won = false, maxHit = 0;
  const moves = new Set<BossMove>();
  for (let f = 0; f < 30 * 400 && w.battle; f++) {
    w.update(1 / 30, 0);
    for (let i = 0; i < 4; i++) { maxHit = Math.max(maxHit, prev[i] - jb.hp[i]); prev[i] = jb.hp[i]; }
    if (w.battle) { down = jb.down.filter(Boolean).length; won = b.hp <= 0; if (b.bossLast) moves.add(b.bossLast); }
  }
  return { rounds: b.round as number, won, down, maxHit, moves, enraged: b.enraged as boolean };
}
const PARTY = 'mid game (renown 3, Lv 12)', N = 6;
const runs = (r: number) => Array.from({ length: N }, (_, k) => bossFight(PARTY, r, k));
const avg = (xs: number[]) => xs.reduce((a, v) => a + v, 0) / xs.length;

test('boss: an even match lasts ~6-10 rounds and costs ~0-1 heroes; +30% is an easy win, -30% loses', () => {
  const even = runs(1), up = runs(1.3), down = runs(0.7);
  assert.ok(even.every(x => x.won), 'even: the party wins');
  const er = avg(even.map(x => x.rounds));
  assert.ok(er >= 6 && er <= 10, `even: ${er.toFixed(1)} rounds`);
  assert.ok(avg(even.map(x => x.down)) <= 1, `even: ${avg(even.map(x => x.down)).toFixed(2)} heroes lost`);
  assert.ok(up.every(x => x.won && x.down === 0), '+30%: easy win, nobody falls');
  assert.ok(avg(up.map(x => x.rounds)) < er, '+30%: faster');
  assert.ok(down.filter(x => x.won).length <= 1, '-30%: the party loses');
  // Variety: every move shows up, and phase 2 starts at half HP.
  for (const m of ['hit', 'aoe', 'windup', 'big'] as const) assert.ok(even.some(x => x.moves.has(m)), `boss uses ${m}`);
  assert.ok(even.every(x => x.enraged), 'phase 2 at 50%');
  // Never a one-shot from full HP at a fair match (power/threat >= 0.6).
  for (const x of [...even, ...up, ...down]) assert.ok(x.maxHit <= E.ONE_SHOT_CAP + 1e-9, `largest hit ${(x.maxHit * 100).toFixed(0)}%`);
});

test('boss: one hit at even takes ~20-35% of a hero; the telegraphed blow ~40-50%; area hits are weaker', () => {
  for (const name of ['Todd, armor caught up', 'mid game (renown 3, Lv 12)', 'early (renown 0, Lv 4)']) {
    const g = PARTIES[name](), hit = expectedFight(g, E.partyPower(g), 'boss').hit;
    assert.ok(hit >= 0.2 && hit <= 0.35, `${name}: boss hit ${(hit * 100).toFixed(1)}%`);
    assert.ok(hit * E.BOSS_BIG >= 0.4 && hit * E.BOSS_BIG <= 0.5, `${name}: big ${(hit * E.BOSS_BIG * 100).toFixed(1)}%`);
    assert.ok(hit * E.BOSS_AOE * E.BOSS_ENRAGE < hit, 'area hit is weaker per hero');
  }
  // Attack is only a moderate share of the boss factor (most is HP).
  assert.ok(E.SIZE_ATK[3] >= 1.3 && E.SIZE_ATK[3] <= 1.6);
});

test('boss moves: a wind-up always telegraphs the big blow one turn ahead; phase 2 tightens the cycle', () => {
  const seq = (enraged: boolean) => { const out: BossMove[] = []; let last: BossMove | null = null; for (let t = 0; t < 12; t++) out.push(last = bossMove(t, last, enraged)); return out; };
  for (const enraged of [false, true]) {
    const s = seq(enraged);
    s.forEach((m, i) => { if (m === 'big') assert.equal(s[i - 1], 'windup'); if (m === 'windup') assert.equal(s[i + 1] ?? 'big', 'big'); });
  }
  assert.deepEqual(seq(false).slice(0, 4), ['hit', 'aoe', 'windup', 'big']);
  assert.deepEqual(seq(true).slice(0, 3), ['aoe', 'windup', 'big']);
});

test('boss threat: final-floor threat; the boss door turns back a party under the wall ratio', () => {
  // A 5-floor dungeon's boss sits one zone (x1.05^4 ~ x1.22) above the entrance.
  const P = 5, lv = E.dungeonLevel(P, P, 4, 'boss');
  assert.ok(Math.abs(E.foeAttack(lv) / E.foeAttack(P) - E.FLOOR_THREAT ** 4) < 0.01);
  assert.ok(E.powerRatio(P, lv) >= E.WALL_RATIO, 'entering at even power, the boss is still a fair fight');
  assert.ok(E.powerRatio(P - 0.3, lv) < E.WALL_RATIO, 'a weaker party is turned back at the door');
});
