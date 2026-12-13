// t399u: the party picks its battles. An overpowered party walks past trivial groups, a hurt one
// keeps clear, aggressive monsters give chase and the faster side wins, and the offline
// fast-forward follows the same rules deterministically.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import { ambushed, chase, foeTraits, nextNeed, offlineEncounter, partyPace, pickBattle, provoked, questWants, type FoeTraits } from '../src/bigworld/engage';
import { offlineWalk } from '../src/bigworld/offline';
import { angle, RADIUS } from '../src/bigworld/sphere';
import { openGround } from './open-ground';

const noop = () => {};
const any: unknown = new Proxy(noop, { get: (_t, k) => k === Symbol.toPrimitive ? () => 0 : any, apply: () => any, set: () => true });
const fakeCtx: unknown = new Proxy({}, {
  get: (_t, k) => k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }) : k === 'measureText' ? () => ({ width: 10 }) : any,
  set: () => true,
});
const g0 = globalThis as unknown as { document?: unknown };
g0.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => fakeCtx }) };
(globalThis as unknown as { ImageData?: unknown }).ImageData ??= class { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} };
const { World } = await import('../src/world');
const signals = new Proxy({}, { get: () => noop }) as never;

function strong(level = 30) {
  const g = E.newGame(0, 4242);
  g.heroes.forEach(h => { h.level = level; });
  return g;
}
/** The weakest thing the wilds throw at a party: the encounter floor (power - 1.5), a lone small one. */
function mushroom(g: E.Game, hp = 1) {
  const power = E.partyPower(g);
  return { hp, power, level: E.encounterLevel(0, power), size: 1, count: 1, need: nextNeed(g), urgent: false, behind: false };
}

test('Picking battles: an overpowered party ignores trivial groups, and more so on the way somewhere', () => {
  const g = strong();
  assert.deepEqual(pickBattle(g, mushroom(g)), { choice: 'ignore', why: 'trivial' });
  assert.equal(pickBattle(g, { ...mushroom(g), urgent: true }).choice, 'ignore');
  // A real test is worth a detour, even on a walk.
  const p = E.partyPower(g);
  assert.equal(pickBattle(g, { ...mushroom(g), level: p, urgent: true }).choice, 'fight');
  // Under-levelled for the road ahead: it takes every fight it can win.
  assert.deepEqual(pickBattle(g, { ...mushroom(g), behind: true }), { choice: 'fight', why: 'needed' });
});

test('Picking battles: a kill quest makes even trivial groups worth fighting', () => {
  const g = strong();
  assert.equal(pickBattle(g, { ...mushroom(g), quest: true }).choice, 'fight');
  assert.ok(!questWants(g, ['Slime'], 0, false), 'no quest module: nothing wanted');
  g.modules = { quests: { quests: [
    { state: 'active', step: 0, steps: [{ kind: 'kill', monsterType: 'Slime', family: 0 }] },
    { state: 'claimed', step: 0, steps: [{ kind: 'kill', monsterType: 'Wolf' }] },
  ] } };
  assert.ok(questWants(g, ['Imp', 'Slime'], 0, false));
  assert.ok(!questWants(g, ['Slime'], 4, false), 'wrong lands');
  assert.ok(!questWants(g, ['Wolf'], 0, false), 'claimed quests want nothing');
});

test('Picking battles: a badly hurt party keeps clear, and a fight it would not survive is avoided', () => {
  const g = strong();
  assert.deepEqual(pickBattle(g, mushroom(g, 0.3)), { choice: 'avoid', why: 'hurt' });
  const p = E.partyPower(g);
  assert.deepEqual(pickBattle(g, { ...mushroom(g, 0.6), level: p + 1.2, size: 2, count: 5 }), { choice: 'avoid', why: 'deadly' });
});

test('Chases: the faster side wins; a clearly faster monster ambushes; passive ones never chase', () => {
  const g = strong();
  const pace = partyPace(g);
  const fast: FoeTraits = { temper: 'aggressive', aggro: 12, speed: pace * 1.3 };
  const slow: FoeTraits = { temper: 'aggressive', aggro: 12, speed: pace * 0.8 };
  assert.equal(chase(fast, pace), 'caught');
  assert.ok(ambushed(fast, pace));
  assert.equal(chase(slow, pace), 'escaped');
  assert.ok(!ambushed(slow, pace));
  assert.ok(provoked(fast, 11) && !provoked(fast, 13));
  assert.ok(!provoked({ temper: 'passive', aggro: 0, speed: 2 }, 0));
  // Heavier armour slows the party's run (its slowest hero sets the pace).
  const heavy = strong();
  heavy.heroes[0].level = 1;
  assert.ok(partyPace(heavy) <= pace);
  // Temperament and pace are a pure function of the seed and the roll.
  assert.deepEqual(foeTraits(4242, 99, 5), foeTraits(4242, 99, 5));
});

/** A world with a strong party and the wilds quiet, so the test places its own group. */
function quietWorld(g: E.Game) {
  const w = new World({ getContext: () => fakeCtx } as never, g, signals) as unknown as Record<string, any>;
  w.nextChest = 1e12; w.enemy = null; w.battle = null; w.treasure = null;
  w.update(1 / 30, 0);
  w.enemy = null; w.battle = null; w.treasure = null;
  return w;
}
/** Let one wild group spawn, then hand back the world with it. */
function spawnOne(w: Record<string, any>) {
  w.nextEnemy = w.clock;
  for (let f = 0; f < 30 * 30 && !w.enemy; f++) { w.battle = null; w.update(1 / 30, 0); w.treasure = null; }
  assert.ok(w.enemy, 'a group spawned');
  w.nextEnemy = 1e12;
  return w.enemy as Record<string, any>;
}

test('World: an overpowered party walks past the mushrooms instead of detouring to fight them', () => {
  const g = strong();
  // On open ground (open-ground.ts), as the chase test below: by home the wander spot picked next can lie
  // right beside the group (the goal-beside-it rule then walks up to it), which depends on the land round home.
  openGround(g);
  const w = quietWorld(g);
  const e = spawnOne(w);
  assert.equal(e.pick.choice, 'ignore');
  e.swat = false;   // [level-gap] the step-round rule for groups near the party's level (far below: swatted, level-gap.test.ts)
  e.traits = { temper: 'passive', aggro: 0, speed: 0.6 };
  const floats: string[] = [], seen: string[] = [];
  w.events.on('encounter', (x: { outcome: string }) => seen.push(x.outcome));
  let closest = Infinity;
  for (let f = 0; f < 30 * 40 && w.enemy === e && !e.left; f++) {
    w.update(1 / 30, 0); w.treasure = null;
    closest = Math.min(closest, angle(e.p, w.pos) * RADIUS);
    for (const x of w.heroFloats) if (!floats.includes(x.text)) floats.push(x.text);
  }
  assert.ok(!w.battle, 'no fight');
  assert.ok(e.left, 'left behind');
  // Walking past is silent on screen (Todd: no "ignored" bubble every time); the log still has it.
  assert.ok(!floats.includes('ignored'), `bubbles: ${floats.join(', ')}`);
  assert.deepEqual(seen, ['ignored']);
  assert.ok(closest > 1.5, `kept a berth of ${closest.toFixed(1)} tiles`);
});

test('World: a fast aggressive monster runs the party down and strikes first; a slow one is outrun', () => {
  const g = strong();
  openGround(g);
  const pace = partyPace(g);
  // Fast: caught, ambushed, battle with the foes first in round one.
  let w = quietWorld(g);
  let e = spawnOne(w);
  e.swat = false;   // [level-gap] chases are for groups near the party's level (far below ones never chase)
  e.traits = { temper: 'aggressive', aggro: 30, speed: pace * 1.4 };
  const seen: string[] = [];
  w.events.on('encounter', (x: { outcome: string }) => seen.push(x.outcome));
  for (let f = 0; f < 30 * 30 && !w.battle; f++) { w.update(1 / 30, 0); w.treasure = null; }
  assert.ok(w.battle, 'caught: a fight');
  assert.ok(w.battle.ambush, 'ambushed');
  assert.deepEqual(seen, ['ambushed']);
  for (let f = 0; f < 30 * 5 && w.battle.round < 1; f++) w.update(1 / 30, 0);
  const foes = w.battle.order.filter((a: number) => a >= 4).length;
  assert.ok(w.battle.order.slice(0, foes).every((a: number) => a >= 4), `round one order ${w.battle.order}`);

  // Slow: the party turns away and outruns it.
  const g2 = strong();
  openGround(g2);
  w = quietWorld(g2);
  e = spawnOne(w);
  e.swat = false;
  e.traits = { temper: 'aggressive', aggro: 30, speed: pace * 0.7 };
  const floats: string[] = [], fled: string[] = [];
  w.events.on('encounter', (x: { outcome: string }) => fled.push(x.outcome));
  for (let f = 0; f < 30 * 20 && !e.left; f++) {
    w.update(1 / 30, 0); w.treasure = null;
    for (const x of w.heroFloats) if (!floats.includes(x.text)) floats.push(x.text);
  }
  assert.ok(!w.battle, 'no fight');
  assert.equal(e.chase?.outcome, 'escaped');
  assert.ok(!floats.includes('fled!'), `bubbles: ${floats.join(', ')}`);
  assert.deepEqual(fled, ['fled']);
});

test('Offline: the same absence plays out the same way, and easy groups cost no fights', () => {
  const run = () => {
    const g = strong();
    quietWorld(g);
    const r = offlineWalk(g, 3600, 1_000_000_000_000, 400);
    return { r, hp: g.hp, p: g.world!.p };
  };
  const a = run(), b = run();
  assert.deepEqual(a, b);
  assert.ok((a.r.skipped ?? 0) + (a.r.fled ?? 0) > 0, 'some groups passed up');
  const g = strong();
  const o = { seed: g.seed, cycle: 7, hp: 1, power: E.partyPower(g), level: E.encounterLevel(0, E.partyPower(g)), size: 1, urgent: false, behind: false };
  assert.deepEqual(offlineEncounter(g, o), offlineEncounter(g, o));
});
