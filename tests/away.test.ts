// "While you were away" Found line (Todd's bug: 15 long Big World names blew out the modal).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { foundSummary } from '../src/ui/away';

const LONG = ['Thistlestead', 'The Weeping Stone', 'Frostford of the Northern Reach', 'The Slag Ashlands Watchtower',
  'Emberfall Crossing', 'Saltmarsh Harbour', 'The Glass Tree', 'Thornhide Boar’s Lair', 'Windholm', 'The Giant’s Chair',
  'The Whale Graveyard', 'The Twin Spires', 'Hollowmere Abbey of Lost Songs', 'Cinderpeak Forge', 'The Sunken Library'];

test('the Found line shows three names and counts the rest', () => {
  const f = foundSummary(LONG);
  assert.equal(f.shown, 'Thistlestead, The Weeping Stone, Frostford of the Northern Reach');
  assert.equal(f.more, 12);
  assert.deepEqual(f.rest, LONG.slice(3));
});

test('short lists show everything with nothing more', () => {
  assert.deepEqual(foundSummary(['A', 'B']), { shown: 'A, B', more: 0, rest: [] });
  assert.deepEqual(foundSummary([]), { shown: '', more: 0, rest: [] });
});
