// Todd 2026-12-27: "it seems like I get into a fight every ten seconds or so. There's never just a long
// stretch where I just walk around and explore." After a wild fight the road stays quiet for a good while,
// and the rarer fights hit harder and pay more. tools/fight-pace.ts measures it over longer walks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import { HUNT_LULL, LULL, LULL_GENTLE, LULL_PASSED, lull, WILD_PAIN, wildMore, wildPain } from '../src/bigworld/fight-pace';
import { onHunt } from '../src/bigworld/engage';
import { simulate } from '../tools/progress';

const noop = () => {};
const fakeCtx: unknown = new Proxy({}, {
  get: (_t, k) => k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }) : noop,
  set: () => true,
});
const G = globalThis as Record<string, unknown>;
G.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => fakeCtx }) };
G.ImageData ??= class { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} };
const { World } = await import('../src/world');
const save = simulate(7, 3, [3]).saves.get(3)!;
const world = () => {
  const g = structuredClone(save);
  g.modules = {};   // no quests: nobody is out hunting
  return { g, W: new World({ getContext: () => fakeCtx } as never, g, new Proxy({}, { get: () => noop }) as never) as unknown as Record<string, any> };
};

test('the quiet after a fight is 40 s or more; a hunt halves it; a new party waits less', () => {
  for (let roll = 0; roll < 3000; roll += 7) {
    const f = lull('fight', { roll, gentle: false, hunt: false }), p = lull('passed', { roll, gentle: false, hunt: false });
    assert.ok(f >= LULL[0] && f <= LULL[1] && LULL[0] >= 40);
    assert.ok(p >= LULL_PASSED[0] && p <= LULL_PASSED[1]);
    assert.equal(lull('fight', { roll, gentle: false, hunt: true }), f * HUNT_LULL);
    const n = lull('fight', { roll, gentle: true, hunt: true });
    assert.ok(n >= LULL_GENTLE[0] && n <= LULL_GENTLE[1]);
  }
});

test('only a quest for a kind of monster from here, or for sea monsters at sea, is a hunt', () => {
  const on = (step: object, sea = false, state = 'active') => onHunt({ modules: { quests: { quests: [{ state, step: 0, steps: [step] }] } } } as unknown as E.Game, 3, sea);
  assert.ok(on({ kind: 'kill', monsterType: 'Wisp', family: 3 }));
  assert.ok(!on({ kind: 'kill', monsterType: 'Wisp', family: 4 }), 'other lands');
  assert.ok(!on({ kind: 'kill' }), 'the daily "defeat 30 foes" is no hunt');
  assert.ok(!on({ kind: 'kill', monsterType: 'Wisp' }, false, 'done'));
  assert.ok(on({ kind: 'sea_kill' }, true) && !on({ kind: 'sea_kill' }));
  assert.ok(!onHunt({} as E.Game, 3, false));
});

test('World: a won wild fight leaves the road quiet; resting does not use the quiet up', () => {
  const { W } = world();
  for (let f = 0; f < 30 * 120 && !(W.battle && !W.battle.foe.interior && !W.battle.foe.boss); f++) W.update(1 / 30, 0);
  assert.ok(W.battle, 'a wild fight');
  W.finish(true);
  assert.ok(W.nextEnemy - W.clock >= LULL[0], `${(W.nextEnemy - W.clock).toFixed(0)} s of quiet`);
  const left = W.nextEnemy - W.clock;
  W.pauseUntil = W.clock + 5;
  for (let f = 0; f < 60; f++) W.update(1 / 30, 0);
  assert.ok(Math.abs(W.nextEnemy - W.clock - left) < 0.05, 'a stop leaves the quiet as it was');
});

test('World: a wild fight pays more than a dungeon fight with the same foes', () => {
  const pay = (interior: boolean) => {
    const { g, W } = world();
    g.level = 3; for (const h of g.heroes) h.level = 10;
    const look = { archetype: 0, hue: 0, size: 1, seed: 1 };
    W.interiorWon = noop;
    W.startBattle({ p: W.pos, look, name: 'Test Slime', boss: false, level: g.level });
    if (interior) W.battle.foe.interior = 'room';
    const x0 = g.xpTotal;
    W.finish(true);
    return g.xpTotal - x0;
  };
  const dungeon = pay(true), wild = pay(false);
  assert.ok(dungeon > 0 && wild > 2 * dungeon, `wild ${wild}, dungeon ${dungeon}`);
});

test('the home lands stay as they were: no harder hits and no extra monster until the party is out of them', () => {
  for (const danger of [0, 0.1, 0.5, 0.86]) { const h = E.homeShare(danger); assert.equal(wildPain(h), 1); assert.equal(wildMore(h), 0); }
  assert.equal(wildPain(E.homeShare(3)), WILD_PAIN);
  assert.equal(wildMore(E.homeShare(3)), 1);
});
