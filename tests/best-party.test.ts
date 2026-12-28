// "Upgrade best" as an animated run across the party (2026-12-12): the per-hero steps add up to the
// old all-party result, never equip or buy twice, and start where the player is looking.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';

function richGame() {
  const g = E.newGame(0, 7);
  g.gold = 5_000;
  E.loot(g, 0, 3); E.loot(g, 5, 4); E.loot(g, 7, 3);   // found items for heroes 0, 1 and 2
  return g;
}

test('the steps, in any starting hero, give the same party as equip-all + upgradeBest', () => {
  for (const first of [0, 1, 3]) {
    const want = richGame();
    for (const i of E.stashed(want)) E.equipFound(want, i);
    E.upgradeBest(want);
    const got = richGame();
    for (const step of E.planBestParty(got, first)) E.applyBestStep(got, step);
    assert.deepEqual(got.gear, want.gear, 'gear rows (tier and level) match, starting at hero ' + first);
    assert.equal(got.gold, want.gold);
    assert.deepEqual(got.stash?.map(t => t > 0), want.stash?.map(t => t > 0));
  }
});

test('the plan starts at the hero on screen and wraps round the whole party', () => {
  const g = richGame();
  assert.deepEqual(E.planBestParty(g, 2).map(s => s.hero), [2, 3, 0, 1]);
  assert.deepEqual(E.planBestParty(g, 0).map(s => s.hero), [0, 1, 2, 3]);
});

test('planning changes nothing; found items land on the hero whose row they are', () => {
  const g = richGame();
  const snap = JSON.stringify(g);
  const steps = E.planBestParty(g, 0);
  assert.equal(JSON.stringify(g), snap, 'a plan is a dry run');
  assert.deepEqual(steps[0].equips, [0]);
  assert.deepEqual(steps[1].equips, [5]);
  assert.deepEqual(steps[2].equips, [7]);
  assert.deepEqual(steps[3].equips, []);
});

test('applying a step twice (or the whole run twice) never equips or buys twice', () => {
  const g = richGame();
  const steps = E.planBestParty(g, 1);
  const first = E.applyBestStep(g, steps[0]);
  const after = JSON.stringify(g);
  const again = E.applyBestStep(g, steps[0]);
  assert.deepEqual(again, { equipped: [], upgrades: 0, spent: 0 });
  assert.equal(JSON.stringify(g), after);
  assert.ok(first.equipped.length + first.upgrades > 0);
  for (const s of steps) E.applyBestStep(g, s);
  const done = JSON.stringify(g);
  for (const s of steps) E.applyBestStep(g, s);
  assert.equal(JSON.stringify(g), done, 'items are not duplicated, gold is not spent twice');
});

test('item by item gives the same gear and gold as hero by hero', () => {
  for (const first of [0, 1, 2, 3]) {
    const want = richGame(), got = richGame();
    for (const step of E.planBestParty(want, first)) E.applyBestStep(want, step);
    for (const item of E.planBestParty(got, first).flatMap(E.bestItems)) E.applyBestStep(got, item);
    assert.deepEqual(got.gear, want.gear, 'starting at hero ' + first);
    assert.deepEqual(got.stash, want.stash);
    assert.equal(got.gold, want.gold);
  }
});

test('a step splits into one item per row that changes, in row order; found and levelled is one item', () => {
  const step = { hero: 1, equips: [5, 3], levels: [{ slot: 4, to: 6 }, { slot: 5, to: 9 }] };
  assert.deepEqual(E.bestItems(step), [
    { hero: 1, equips: [3], levels: [] },
    { hero: 1, equips: [], levels: [{ slot: 4, to: 6 }] },
    { hero: 1, equips: [5], levels: [{ slot: 5, to: 9 }] },
  ]);
  assert.deepEqual(E.bestItems({ hero: 2, equips: [], levels: [] }), []);
});

test('a hero with nothing to equip or buy gets an empty step ("Already best")', () => {
  const g = E.newGame(0, 7);
  g.gold = 0;
  for (const s of E.planBestParty(g, 0)) { assert.deepEqual(s.equips, []); assert.deepEqual(s.levels, []); }
  g.gold = 5_000;
  const withGold = E.planBestParty(g, 0);
  assert.ok(withGold.some(s => s.levels.length > 0), 'gold buys upgrades');
});

test('gold is never overspent, and the sum of the steps equals what the plan costs', () => {
  const g = richGame();
  const gold0 = g.gold;
  let spent = 0;
  for (const s of E.planBestParty(g, 3)) spent += E.applyBestStep(g, s).spent;
  assert.ok(g.gold >= 0);
  assert.equal(Math.round(gold0 - g.gold), Math.round(spent));
});
