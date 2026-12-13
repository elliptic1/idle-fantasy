// t403u: the wolf is a Shadow Wolf to the player (the internal type stays 'Wolf'), and wild beasts
// dissolve in a poof when beaten.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ARCHETYPES, BEASTS, foeName, wildName } from '../src/art';
import { MOUNTAIN } from '../src/bigworld/fauna';

test('Shadow Wolf: shown names change, the internal type (quests, weaknesses, kill events) does not', () => {
  assert.equal(ARCHETYPES[3], 'Wolf');
  assert.equal(foeName(3), 'Shadow Wolf');
  assert.equal(wildName('Meadow', 3), 'Shadow Wolf');
  assert.equal(wildName('Meadow', 4), 'Meadow Mushroom');
  assert.ok(!MOUNTAIN.some(s => s.name === 'Yeti'));
  assert.ok(MOUNTAIN.some(s => s.name === 'Frost Wolf' && s.archetype === 3));
});

test('Beasts poof; humanoids, undead, spirits and plants keep their own knockout', () => {
  for (const a of [3, 5, 14]) assert.ok(BEASTS.has(a), ARCHETYPES[a]);
  for (const a of [0, 2, 4, 8, 9, 10, 11]) assert.ok(!BEASTS.has(a), ARCHETYPES[a]);
});

test('Hunt quests on the board name Shadow Wolves (and pluralise them right)', async () => {
  const { plural } = await import('../src/quests/generate');
  assert.equal(plural(2, 'Shadow Wolf'), 'Shadow Wolves');
  assert.equal(plural(1, 'Shadow Wolf'), 'Shadow Wolf');
  assert.equal(plural(3, 'Bat'), 'Bats');
});
