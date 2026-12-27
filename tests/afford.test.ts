// Heroes tab badge vs buttons (Todd, 705174a: "Upgrade!" flashed with nothing affordable).
// afford.ts is the one source for the badge, the panel buttons and Upgrade best.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import { affordable, badgeText } from '../src/afford';

/** A mid-game party with costs that format with a suffix ("382K"): rounding must not matter. */
function party() {
  const g = E.newGame(0, 31);
  g.renown = 8;
  g.heroes.forEach((h, i) => { h.level = 40 + i; });
  g.gear.forEach((r, k) => { r.level = 30 + (k % 5); r.tier = 3; });
  g.gold = 0;
  return g;
}
const cheapestGold = (g: E.Game) => Math.min(...g.gear.map((r, i) => r.level < E.rowCap(g, i) ? E.upgradeCost(i, r) : Infinity));

test('badges: none while gold is below the cheapest cost', () => {
  const g = party();
  g.gold = cheapestGold(g) - 1;
  // t423u: costs are small plain numbers now, so one short and exactly affordable read differently.
  assert.notEqual(E.format(g.gold + 1), E.format(g.gold));
  const a = affordable(g);
  assert.equal(badgeText(a), null);
  assert.equal(E.upgradeBest(g), 0, 'Upgrade best agrees');
});

test('badges: shown with the count when exactly affordable, and the buttons agree', () => {
  const g = party();
  g.gold = cheapestGold(g);
  const a = affordable(g);
  assert.ok(a.gear >= 1);
  assert.equal(badgeText(a), `Upgrade! ${a.gear}`);
  g.gear.forEach((_, i) => assert.equal(a.upgrade[i], E.canUpgrade(g, i)));
  const gold = structuredClone(g);
  assert.ok(E.upgradeBest(gold) >= 1, 'Upgrade best can buy what the badge promised');
});

test('badges: none when everything is capped, however much gold', () => {
  const g = party();
  g.gold = 1e15;
  g.gear.forEach((r, i) => { r.level = E.rowCap(g, i); });
  const a = affordable(g);
  assert.equal(badgeText(a), null);
  // A found better item is free to equip: that alone shows "Equip! 1".
  g.stash = g.gear.map(() => 0); g.stash[4] = g.gear[4].tier + 1;
  assert.equal(badgeText(affordable(g)), 'Equip! 1');
});

