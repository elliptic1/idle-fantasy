// Found-gear cards: who gets the item, what it changes for them (and what it does not), the order,
// and the "show more" collapse. Pure logic (ui/foundGear.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import { FOUND_SHOWN, foundCards, shownCount, statDeltas } from '../src/ui/foundGear';

const game = () => E.newGame(0, 7);

test('a found weapon changes attack (and the armor balance) for its hero only, and the text is signed', () => {
  const g = game();
  const d = statDeltas(g, 0, 3);
  const atk = d.find(x => x.key === 'ATK')!;
  assert.ok(atk && atk.delta > 0 && atk.good);
  assert.match(atk.text, /^ATK \+\d[\d,]*$/);
  assert.ok(!d.some(x => x.key === 'LUCK' || x.key === 'HP'), 'a weapon leaves HP and LUCK alone');
  // A bigger weapon outpaces the armor, so DEF (armor edge) can drop: shown in red, not hidden.
  const def = d.find(x => x.key === 'DEF');
  if (def) { assert.equal(def.good, def.delta > 0); assert.match(def.text, /^DEF [+\u2212]\d/); }
  assert.ok(d.every(x => x.delta !== 0), 'unchanged stats are skipped');
});

test('the diff is the real difference: the hero stat after equipping minus before', () => {
  const g = game();
  const before = E.attack(g, 0);
  const d = statDeltas(g, 0, 3).find(x => x.key === 'ATK')!;
  E.loot(g, 0, 3);
  assert.ok(E.equipFound(g, 0));
  assert.equal(d.delta, Math.round(E.attack(g, 0) - before));
});

test('armor and trinkets: DEF/SPD/HP and LUCK; a worse tier shows red minus values', () => {
  const g = game();
  const armor = statDeltas(g, 1, 3);
  assert.ok(armor.find(x => x.key === 'DEF' && x.good), 'armor raises DEF');
  const ring = statDeltas(g, 2, 3).find(x => x.key === 'LUCK');
  if (ring) assert.match(ring.text, /^LUCK \+\d+%$/);
  g.gear[0].tier = 5;
  const worse = statDeltas(g, 0, 2).find(x => x.key === 'ATK')!;
  assert.equal(worse.good, false);
  assert.match(worse.text, /^ATK \u2212\d/);
});

test('same tier: nothing changes, so no chips', () => {
  const g = game();
  assert.deepEqual(statDeltas(g, 4, g.gear[4].tier), []);
});

test('one card per stashed item, the hero from its row, biggest tier jump first', () => {
  const g = game();
  assert.deepEqual(foundCards(g), []);
  E.loot(g, 0, 2); E.loot(g, 7, 6); E.loot(g, 4, 3);
  const cards = foundCards(g);
  assert.deepEqual(cards.map(c => c.slot), [7, 4, 0]);
  assert.equal(cards[0].hero, 2);
  assert.equal(cards[0].heroName, E.heroNames[2]);
  assert.equal(cards[0].slotName, E.slots[1]);
  assert.equal(cards[0].tier, 6);
  assert.ok(cards[0].color.length > 0 && cards[0].rarity.length > 0);
  E.equipFound(g, 7);
  assert.deepEqual(foundCards(g).map(c => c.slot), [4, 0]);
});

test('a long list collapses after four (a single spare card is not hidden behind "show more")', () => {
  assert.equal(shownCount(3, false), 3);
  assert.equal(shownCount(FOUND_SHOWN, false), FOUND_SHOWN);
  assert.equal(shownCount(FOUND_SHOWN + 1, false), FOUND_SHOWN + 1);
  assert.equal(shownCount(9, false), FOUND_SHOWN);
  assert.equal(shownCount(9, true), 9);
});
