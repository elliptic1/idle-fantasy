import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import { decodeEnvelope, encodeEnvelope, planSync, resolveSaves, type SaveStats } from '../src/games/cloud';
import { progressMetric, saveStats } from '../src/games/snapshot';

// Cloud saves through Play Games Saved Games (src/games/cloud.ts): which save wins, how an existing local
// save moves up on first sign-in, and that the whole save survives the trip.

const stats = (farthest: number, partyLevel: number, earned: number, modified = 0): SaveStats => ({ farthest, partyLevel, earned, modified });

function played(seed: number, { renown = 0, level = 1, gold = 0, xp = 0, stamp = 1000 } = {}) {
  const g = E.newGame(1000, seed);
  g.renown = renown; g.level = renown;
  for (const h of g.heroes) h.level = level;
  g.goldTotal = gold; g.gold = gold; g.xpTotal = xp; g.stamp = stamp;
  return g;
}

test('conflicts: the save that is further along on every count wins without asking', () => {
  assert.equal(resolveSaves(stats(3, 40, 1e6), stats(2, 30, 5e5)), 'upload');
  assert.equal(resolveSaves(stats(2, 30, 5e5), stats(3, 40, 1e6)), 'load-cloud');
  // Ahead on one count and equal on the others is still clearly further along.
  assert.equal(resolveSaves(stats(3, 40, 1e6), stats(3, 40, 9e5)), 'upload');
  assert.equal(resolveSaves(stats(3, 40, 9e5), stats(3, 41, 9e5)), 'load-cloud');
});

test('conflicts: ambiguous saves (each ahead on something) ask the player', () => {
  // A later region on one device, higher levels and earnings on the other.
  assert.equal(resolveSaves(stats(4, 30, 5e5), stats(3, 60, 2e6)), 'ask');
  assert.equal(resolveSaves(stats(3, 60, 1e5), stats(3, 50, 2e5)), 'ask');
});

test('conflicts: equal progress goes to the newer save, identical is in sync', () => {
  assert.equal(resolveSaves(stats(2, 20, 100, 9), stats(2, 20, 100, 5)), 'upload');
  assert.equal(resolveSaves(stats(2, 20, 100, 5), stats(2, 20, 100, 9)), 'load-cloud');
  assert.equal(resolveSaves(stats(2, 20, 100, 5), stats(2, 20, 100, 5)), 'in-sync');
});

test('conflicts: a fresh install picks up the cloud journey; normal play keeps uploading', () => {
  const journey = played(7, { renown: 30, level: 25, gold: 80_000, xp: 200_000, stamp: 5000 });
  const fresh = E.newGame(9000, 42);
  assert.equal(planSync(fresh, JSON.stringify(fresh), true, { save: JSON.stringify(journey) }).verdict, 'load-cloud');
  // The same journey a little later on this device (more gold, same everything else) is ahead of its own upload.
  const later = { ...journey, goldTotal: journey.goldTotal + 10, stamp: 6000 };
  assert.equal(planSync(later, JSON.stringify(later), true, { save: JSON.stringify(journey) }).verdict, 'upload');
  // Exactly what is in the cloud: nothing to do.
  assert.equal(planSync(journey, JSON.stringify(journey), true, { save: JSON.stringify(journey) }).verdict, 'in-sync');
});

test('migration: an existing local save goes up on first sign-in and never loses to an empty cloud', () => {
  const local = played(11, { renown: 12, level: 12, gold: 5_000, xp: 9_000 });
  const plan = planSync(local, JSON.stringify(local), false, null);
  assert.equal(plan.verdict, 'upload');
  assert.deepEqual(plan.local, saveStats(local));
  assert.equal(plan.cloud, null);
  // A brand-new game and an empty cloud slot: the new game is uploaded too.
  assert.equal(planSync(E.newGame(0, 1), null, false, null).verdict, 'upload');
});

test('migration: a cloud save this version cannot read is refused, never overwritten', () => {
  const local = played(3, { renown: 4 });
  // loadGame found data but decodeEnvelope could not read it (e.g. a newer envelope version).
  assert.deepEqual(planSync(local, JSON.stringify(local), true, null), { verdict: 'refuse', local: saveStats(local), cloud: null, reason: 'newer-version' });
  assert.equal(planSync(local, JSON.stringify(local), true, { save: 'not json' }).verdict, 'refuse');
});

test('round trip: the entire save, including fields added later, comes back on another device', async () => {
  const g = played(99, { renown: 41, level: 33, gold: 123_456, xp: 654_321, stamp: 7777 }) as E.Game & Record<string, unknown>;
  g.gear[0].level = 9; g.gear[5].tier = 3;
  // A field the save does not have yet (e.g. a ship's location from another branch) rides along untouched.
  g.ship = { x: 120, y: -45, port: 'Saltmere', docked: false };
  const raw = JSON.stringify(g);
  const text = await encodeEnvelope(raw, progressMetric(g), 7777);
  const back = await decodeEnvelope(text);
  assert.ok(back);
  assert.equal(back.save, raw);
  assert.deepEqual(JSON.parse(back.save), JSON.parse(raw));
  // A second device with a brand-new game takes the cloud journey, and the game reads it intact.
  const other = E.newGame(8000, 5);
  assert.equal(planSync(other, JSON.stringify(other), true, back).verdict, 'load-cloud');
  const loaded = E.readSave(back.save, 7777) as E.Game & Record<string, unknown>;
  assert.equal(loaded.seed, 99);
  assert.equal(loaded.renown, 41);
  assert.equal(saveStats(loaded).farthest, 41);
  assert.deepEqual(loaded.heroes.map(h => h.level), [33, 33, 33, 33]);
  assert.equal(loaded.goldTotal, 123_456);
  assert.equal(loaded.gear[0].level, 9);
  assert.equal(loaded.gear[5].tier, 3);
});
