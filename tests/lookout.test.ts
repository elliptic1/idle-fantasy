// The first steps outside the hometown (Todd, 2026-12-11): a look-around with no fights, no guardian
// on the world start, and a fresh party's first fight a plain one after some walking.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import {
  FIRST_FIGHT_TILES, GUARDIAN_KILLS, guardianAllowed, LAIR_SAFE, lookoutEmote, lookoutYaw, LOOKOUT_SECONDS, START_SAFE, startCalm,
} from '../src/bigworld/lookout';
import { lairOf, planet, regionAt } from '../src/bigworld/gen';
import { angle, RADIUS } from '../src/bigworld/sphere';
import { finishHometown } from '../src/hometown/plan';

const noop = () => {};
const fakeCtx: unknown = new Proxy({}, {
  get: (_t, k) => k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }) : k === 'measureText' ? () => ({ width: 4 }) : noop,
  set: () => true,
});
const g0 = globalThis as unknown as { document?: unknown };
g0.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => fakeCtx }) };
(globalThis as unknown as { ImageData?: unknown }).ImageData ??= class { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} };

async function freshWorld(seed: number) {
  const { World } = await import('../src/world');
  const g = E.newGame(0, seed);
  finishHometown(g);
  const toasts: string[] = [];
  const signals = new Proxy({}, { get: (_t, k) => k === 'toast' ? (n: { title: string }) => toasts.push(n.title) : noop }) as never;
  const w = new World({ getContext: () => fakeCtx } as never, g, signals);
  return { g, w, W: w as unknown as Record<string, any>, toasts };
}
const tilesFromStart = (w: { pos: number[]; planet: { spawn: number[] } }) => angle(w.pos as never, w.planet.spawn as never) * RADIUS;

test('look-around: the view pans left and right and comes back to the road; the heroes react', () => {
  assert.equal(lookoutYaw(0), 0);
  assert.ok(Math.abs(lookoutYaw(LOOKOUT_SECONDS)) < 1e-9, 'ends facing the road ahead');
  const ys = Array.from({ length: 91 }, (_, k) => lookoutYaw(k / 10));
  assert.ok(Math.min(...ys) < -0.8 && Math.max(...ys) > 0.8, 'looks both ways');
  assert.ok([0, 1, 2, 3].every(h => ys.some((_, k) => lookoutEmote(k / 10)?.hero === h)), 'each hero reacts');
});

test('look-around: the party stands still outside town, no monster, no fight, no guardian; then walks on', async () => {
  const { g, w, W } = await freshWorld(7);
  const p0 = [...g.world!.p];
  w.lookAround();
  assert.equal(w.lookingAround, true);
  for (let k = 0; k < LOOKOUT_SECONDS * 20 - 2; k++) {
    W.nextEnemy = 0; W.nextChest = 0;          // anything that could start, tries every frame
    w.update(0.05, 0);
    assert.equal(w.fighting, false, 'no fight during the look-around');
    assert.equal(W.enemy, null, 'no monster appears');
  }
  assert.deepEqual(g.world!.p, p0, 'the party does not move');
  for (let k = 0; k < 20 * 20; k++) w.update(0.05, 0);
  assert.equal(w.lookingAround, false);
  assert.notDeepEqual(g.world!.p, p0, 'then it walks on');
});

test('no guardian at the world start: every lair keeps clear of it (the Thornhide Boar fight was on the spawn)', () => {
  for (const seed of [7, 1337, 4242, 99, 2026]) {
    const pl = planet(seed);
    const home = regionAt(seed, pl.spawn);
    const near = pl.regions.filter(r => angle(r.p, pl.spawn) * RADIUS < 160).map(r => r.id);
    assert.ok(near.includes(home));
    for (const id of near) assert.ok(angle(lairOf(seed, id), pl.spawn) * RADIUS >= LAIR_SAFE, `seed ${seed}: lair ${id} ${(angle(lairOf(seed, id), pl.spawn) * RADIUS).toFixed(1)} tiles from the start`);
  }
  assert.equal(guardianAllowed(START_SAFE - 1, 999), false, 'never right outside the hometown, however strong (returning players)');
  assert.equal(guardianAllowed(START_SAFE + 50, GUARDIAN_KILLS - 1), false, 'never as a new party\'s first fights');
  assert.equal(guardianAllowed(START_SAFE + 50, GUARDIAN_KILLS), true);
  assert.equal(startCalm(0, 0), true);
  assert.equal(startCalm(0, FIRST_FIGHT_TILES), false);
  assert.equal(startCalm(1, 0), false);
});

for (const seed of [7, 1337, 4242]) {
  test(`fresh game (seed ${seed}): the first monster is a plain low-tier one, after some walking, never a guardian`, async () => {
    const { w, W, toasts } = await freshWorld(seed);
    w.lookAround();
    let first: any = null, at = 0;
    for (let k = 0; k < 20 * 240 && !first; k++) {
      w.update(0.05, 0);
      if (w.fighting && W.battle?.foe?.guardian) assert.fail('a guardian fight at the start');
      if (W.enemy || W.battle) { first = W.enemy ?? W.battle.foe; at = tilesFromStart(w as never); }
    }
    assert.ok(first, 'a monster appears within four minutes');
    assert.equal(first.boss, false, 'not a boss');
    assert.ok(!first.guardian, 'not a guardian');
    assert.ok(!first.rare, 'not a rare');
    assert.equal(first.look.size, 1, 'not a Great monster');
    assert.ok(at >= FIRST_FIGHT_TILES, `met ${at.toFixed(1)} tiles out`);
    assert.ok(!toasts.some(t => t.endsWith('awakens!')), 'no guardian awakened');
  });
}

test('the home armory armed the heroes: the first story step does not send them back into town', async () => {
  const { armoryVisited, newGame } = await import('../src/economy');
  const { armoriesOf } = await import('../src/bigworld/armories');
  const { homeOf } = await import('../src/bigworld/places');
  for (const seed of [7, 1337, 4242, 99]) {
    const g = newGame(0, seed);
    assert.equal(armoryVisited(g), 0);
    finishHometown(g);
    const homeIsT1 = armoriesOf(seed)[0]?.place.id === homeOf(seed).id;
    assert.equal(armoryVisited(g), homeIsT1 ? 1 : 0, `seed ${seed}`);
  }
});

test('a new party\'s first (gentle) fights pay extra XP, then the usual', async () => {
  const { firstFightXp, FIRST_FIGHT_XP, GENTLE_KILLS } = await import('../src/bigworld/lookout');
  assert.equal(firstFightXp(0), FIRST_FIGHT_XP);
  assert.equal(firstFightXp(GENTLE_KILLS - 1), FIRST_FIGHT_XP);
  assert.equal(firstFightXp(GENTLE_KILLS), 1);
});
