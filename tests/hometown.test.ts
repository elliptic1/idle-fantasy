import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import {
  armedAt, beatAt, beats, finishHometown, GATE, settleAway, worldRuns, heroAt, hometownPending, MARCH_T0, REVEAL_T0, TOTAL, type TownHero,
} from '../src/hometown/plan';

const HEROES: TownHero[] = E.heroNames.map((name, i) => ({ name, job: i, weapon: `Weapon ${i}` }));

/**
 * A fresh game at the end of the opening. The scene never writes the save: main.ts runs
 * finishHometown once when it ends, whether on its last frame or on Skip (onDone(skipped)).
 */
function endState() {
  const g = E.newGame(1000, 4242);
  const before = JSON.parse(JSON.stringify(g));
  finishHometown(g);
  return { g, before };
}

test('hometown: a fresh save runs the opening; it ends with 4 starter weapons equipped and no XP', () => {
  const g = E.newGame(1000, 4242);
  assert.equal(hometownPending(g), true, 'new game starts in the hometown');
  // Closed mid-opening: the flag survives a reload, so the opening plays again.
  const reloaded = E.readSave(JSON.stringify(g), 2000);
  assert.equal(hometownPending(reloaded), true, 'reload before the gate: still pending');
  const { g: done, before } = endState();
  assert.equal(hometownPending(done), false);
  for (let i = 0; i < 4; i++) {
    const row = done.gear[i * 3];
    assert.ok(row.tier >= 1 && row.level >= 1, `hero ${i} holds a weapon`);
    assert.equal(E.gearType(done, i * 3), E.jobs[done.heroes[i].job].weapon, `hero ${i}: class weapon`);
  }
  for (const k of ['xp', 'xpTotal', 'gold', 'goldTotal', 'level', 'renown'] as const) assert.equal(done[k], before[k], `${k} unchanged`);
  assert.deepEqual(done.heroes, before.heroes, 'no hero levels granted');
  // Saved and loaded again: done for good.
  assert.equal(hometownPending(E.readSave(JSON.stringify(done), 3000)), false);
});

test('hometown: skipping gives the same end state as watching it through', () => {
  const watched = endState().g, skipped = endState().g;
  assert.deepEqual(skipped, watched);
  // A second finish (dev replay) changes nothing.
  const again = JSON.parse(JSON.stringify(watched));
  finishHometown(again);
  assert.deepEqual(again, watched);
});

test('hometown: saves from before it skip it (migration default = already done)', () => {
  const old = E.newGame(1000, 77) as Partial<E.Game>;
  old.introSeen = true;
  delete old.hometown;
  const g = E.readSave(JSON.stringify(old), 2000);
  assert.equal(g.hometown, true);
  assert.equal(hometownPending(g), false);
});

test('hometown: the scene is short, every hero gets a weapon on screen, and the party walks out', () => {
  assert.ok(TOTAL >= 60 && TOTAL <= 90, `about a minute (${TOTAL.toFixed(1)} s)`);
  const list = beats(HEROES, 'Hearthvale');
  for (let i = 0; i < 4; i++) {
    const give = list.find(b => b.give === i);
    assert.ok(give, `hero ${i} has a weapon beat`);
    assert.match(give!.text, new RegExp(`${HEROES[i].name} received the ${HEROES[i].weapon}`));
    assert.ok(list.some(b => b.give === undefined && b.focus.kind === 'hero' && b.focus.i === i && b.text.includes(HEROES[i].name)), `hero ${i} talks to a townsperson`);
    assert.equal(heroAt(i, 0).shown, false, `hero ${i} starts indoors`);
    assert.equal(armedAt(i, 0), false);
    assert.equal(armedAt(i, MARCH_T0), true, `hero ${i} armed before the march`);
    assert.ok(heroAt(i, REVEAL_T0).p.y > GATE.y + 20, `hero ${i} out of the gate by the reveal`);
  }
  // Each hero comes out of their own house, at a different time (staggered).
  const out = [0, 1, 2, 3].map(i => { let t = 0; while (!heroAt(i, t).shown) t += 0.1; return t; });
  for (let i = 1; i < 4; i++) assert.ok(out[i] > out[i - 1] + 5, 'staggered');
  // Lines never overlap and end with the reveal.
  for (let i = 1; i < list.length; i++) assert.ok(list[i].t0 >= list[i - 1].t1, `beat ${i} after beat ${i - 1}`);
  assert.ok(beatAt(list, TOTAL - 0.5)?.text.includes('world'));
});

// ---- the first story freezes a new game (Todd, 2026-12-11) ---------------------------------
const noop = () => {};
const fakeCtx: unknown = new Proxy({}, {
  get: (_t, k) => k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }) : noop,
  set: () => true,
});
const g0 = globalThis as unknown as { document?: unknown };
g0.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => fakeCtx }) };
(globalThis as unknown as { ImageData?: unknown }).ImageData ??= class { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} };

async function newWorld(seed = 7) {
  const { World } = await import('../src/world');
  const g = E.newGame(0, seed);
  const signals = new Proxy({}, { get: () => noop }) as never;
  const w = new World({ getContext: () => fakeCtx } as never, g, signals);
  const W = w as unknown as Record<string, any>;
  W.nextEnemy = 1e9; W.nextChest = 1e9;
  return { g, w, W };
}

for (const how of ['finished', 'skipped'] as const) {
  test(`first story: a new game stands still (position, world clock, offline time) until the story is ${how}`, async () => {
    const { g, w, W } = await newWorld();
    const state = { playing: false, townScene: false };
    // main.ts frame(): the world steps only when worldRuns() says so.
    const run = (seconds: number) => { for (let k = 0; k < seconds * 20; k++) if (worldRuns(g, state)) w.update(0.05, 0); };
    const p0 = [...g.world!.p], c0 = W.clock as number;
    // Title and the first story (with the hometown mounted behind it, held): 40 s of frames.
    state.townScene = true;
    run(40);
    assert.deepEqual(g.world!.p, p0, 'no walking while the story is open');
    assert.equal(W.clock, c0, 'world clock stopped');
    // The app is closed for three hours mid-story: nothing accrues.
    const xp = g.xp, gold = g.gold;
    settleAway(g, g.stamp + 3 * 3600_000);
    assert.equal(hometownPending(E.readSave(JSON.stringify(g), g.stamp + 3 * 3600_000)), true);
    assert.equal(g.pending, null, 'no time away credited');
    assert.equal(g.xp, xp); assert.equal(g.gold, gold);
    assert.deepEqual(g.world!.p, p0);
    // The story ends (${how}: main.ts runs the same onDone) and the hometown scene plays: still frozen.
    g.introSeen = true;
    run(40);
    assert.deepEqual(g.world!.p, p0, 'still at the world start during the hometown scene');
    // The heroes leave town (scene over, played or skipped): the world runs.
    finishHometown(g);
    state.townScene = false; state.playing = true;
    run(20);
    assert.ok((W.clock as number) > c0 + 15, 'world clock runs');
    assert.notDeepEqual(g.world!.p, p0, 'the party walks off');
  });
}

test('first story: an existing game is not frozen by the prologue replay', () => {
  const g = E.newGame(0, 9);
  finishHometown(g);
  assert.equal(worldRuns(g, { playing: false, townScene: false }), true, 'replaying the prologue: world runs as before');
  assert.equal(worldRuns(g, { playing: false, townScene: true }), false, 'replaying the hometown scene holds it');
  assert.equal(worldRuns(g, { playing: true, townScene: false }), true);
});
