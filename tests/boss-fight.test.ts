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

// Job milestones (2026-12-10): a Lv 12 party now has its Lv 5 and Lv 10 job abilities (wards,
// heals, Revive) the way a party that had bought job levels 4-5 did before; measured on the old
// build, that party also won at -30% (6 of 6). Without them it lost there. The losing check is -40%.
test('boss: an even match lasts ~6-10 rounds and costs ~0-1 heroes; +30% is an easy win, -40% loses', () => {
  const even = runs(1), up = runs(1.3), down = runs(0.6);
  assert.ok(even.every(x => x.won), 'even: the party wins');
  const er = avg(even.map(x => x.rounds));
  assert.ok(er >= 6 && er <= 10, `even: ${er.toFixed(1)} rounds`);
  assert.ok(avg(even.map(x => x.down)) <= 1, `even: ${avg(even.map(x => x.down)).toFixed(2)} heroes lost`);
  assert.ok(up.every(x => x.won && x.down === 0), '+30%: easy win, nobody falls');
  assert.ok(avg(up.map(x => x.rounds)) < er, '+30%: faster');
  assert.ok(down.filter(x => x.won).length <= 1, '-40%: the party loses');
  // Variety: every move shows up, and phase 2 starts at half HP.
  for (const m of ['hit', 'aoe', 'windup', 'big'] as const) assert.ok(even.some(x => x.moves.has(m)), `boss uses ${m}`);
  assert.ok(even.every(x => x.enraged), 'phase 2 at 50%');
  // Never a one-shot from full HP at a fair match (power/threat >= 0.6).
  for (const x of [...even, ...up, ...down]) assert.ok(x.maxHit <= E.ONE_SHOT_CAP + 1e-9, `largest hit ${(x.maxHit * 100).toFixed(0)}%`);
});

test('boss: one hit at even takes ~20-35% of a hero; the telegraphed blow ~40-50%; area hits are weaker', () => {
  for (const name of ['Todd, armor caught up', 'mid game (renown 3, Lv 12)', 'early (renown 0, Lv 4)']) {
    const g = PARTIES[name](), hit = expectedFight(g, E.partyPower(g), 'boss').hit;
    // 2026-12-27: HP from armor softens a blow for real (economy.armorGuard). Todd's Tier 5 armor is far more than his
    // lands expect, so he takes a little less than the 20-35% of a party in step with them.
    const armor = 1 / E.armorGuard(g, 0, E.partyPower(g));
    assert.ok(hit * armor >= 0.2 && hit * armor <= 0.35 && hit >= 0.16, `${name}: boss hit ${(hit * 100).toFixed(1)}%`);
    // 2026-12-14: defence comes from armor (economy.livePain), so a party whose armor lags its weapon (the mid-game
    // one: armor 16 vs weapon 20) takes a heavier blow, still well under the one-shot cap.
    const lag = g.gear[1].level < g.gear[0].level || g.gear[1].tier < g.gear[0].tier;
    assert.ok(hit * E.BOSS_BIG >= 0.3 && hit * E.BOSS_BIG <= (lag ? 0.6 : 0.5), `${name}: big ${(hit * E.BOSS_BIG * 100).toFixed(1)}%`);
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

/**
 * Todd (705174a, Cinder Drake): heroes fell one at a time and after TWO the fight ended "The party
 * has fallen" with heroes still up. The defeat check also fired when the shared pool g.hp hit 0, and
 * the pool drained by the full hit, overkill included. Defeat must be every hero down, nothing else.
 */
function downedFight(downed: number, r: number) {
  const g = PARTIES['mid game (renown 3, Lv 12)'](); g.seed = 77;
  const toasts: string[] = [];
  const sig = new Proxy({}, { get: (_t, k) => k === 'toast' ? (n: { title: string }) => toasts.push(n.title) : noop }) as never;
  const w = new World({ getContext: () => fakeCtx } as never, g, sig) as unknown as Record<string, any>;
  w.nextEnemy = 1e9; w.nextChest = 1e9; g.hp = 1;
  w.startBattle({ p: w.ahead(1.2, 0), look: { archetype: 3, hue: 200, size: 3, seed: 9 }, name: 'Cinder Drake', boss: true, level: levelAtRatio(E.partyPower(g), r), interior: 'boss' });
  const b = w.battle, jb = w.jobs;
  // The mages fall first (from the back of the party): since the job milestones (2026-12-10) a Lv 12
  // White Mage knows Revive (Lv 5) and would simply bring the others back.
  for (let i = 0; i < downed; i++) { const k = 3 - i; jb.down[k] = true; jb.hp[k] = 0; }
  g.hp = 0;   // a drained pool (overkill on the two KOs) used to end the fight on its own
  let fallen = false, rounds = 0;
  for (let f = 0; f < 30 * 400 && w.battle; f++) {
    w.update(1 / 30, 0);
    if (!w.battle) break;
    rounds = b.round;
    const allDown = jb.down.every(Boolean);
    if (b.wipe > 0) assert.ok(allDown, `wipe with ${jb.down.filter((d: boolean) => !d).length} heroes standing`);
    if (w.status.label === 'The party has fallen…') { assert.ok(allDown, '"has fallen" shown with heroes standing'); fallen = true; }
  }
  return { won: b.hp <= 0, fallen, rounds, defeat: !!w.defeat, toasts, alive: jb.down.filter((d: boolean) => !d).length };
}

test('defeat: 2 of 4 heroes down, the fight goes on until the boss or the last heroes fall', () => {
  const win = downedFight(2, 2.5);
  assert.ok(win.won && !win.fallen && !win.defeat, 'two heroes beat the boss');
  assert.ok(win.rounds >= 2, `fight continued (${win.rounds} rounds)`);
  // (0.5: two Lv 12 heroes with their Brace / Backstab milestones outlast the 10 rounds at 0.75, and in real armor at 0.6.)
  const lose = downedFight(2, 0.5);
  assert.ok(lose.rounds >= 2, `fight continued (${lose.rounds} rounds)`);
  // Either every hero fell (a real wipe) or the rounds ran out: then it says so honestly.
  if (lose.defeat) assert.ok(lose.fallen);
  else assert.ok(lose.toasts.includes('The party retreated'), `timer end labelled ${lose.toasts.join(', ')}`);
});

test('defeat: 3 down and 1 standing is still a fight', () => {
  const win = downedFight(3, 4);
  assert.ok(win.won && !win.defeat, 'the last hero finishes the boss');
  const lose = downedFight(3, 0.75);
  assert.ok(lose.rounds >= 2, `fight continued (${lose.rounds} rounds)`);
  if (lose.defeat) assert.ok(lose.fallen, 'a real wipe');
});
