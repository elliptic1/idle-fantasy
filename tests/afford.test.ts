// Tab badges vs buttons (Todd, 705174a: "Level up!" / "Upgrade!" flashed with nothing affordable).
// afford.ts is the one source for the badges, the panel buttons, Level all and Upgrade best.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import { affordable, badgeText } from '../src/afford';
import { canJobLevel, jobLevelCap, jobLevelCost, jobLevelUp } from '../src/jobs/progression';
import { jobLevel } from '../src/jobs/state';

/** A mid-game party with costs that format with a suffix ("382K"): rounding must not matter. */
function party() {
  const g = E.newGame(0, 31);
  g.renown = 8;
  g.heroes.forEach((h, i) => { h.level = 40 + i; });
  g.gear.forEach((r, k) => { r.level = 30 + (k % 5); r.tier = 3; });
  g.xp = 0; g.gold = 0;
  return g;
}
const cheapestXp = (g: E.Game) => Math.min(...g.heroes.flatMap((h, i) => [
  h.level < E.levelCap(g) ? E.levelCost(h.level) : Infinity,
  jobLevel(g, i) < jobLevelCap(g) ? jobLevelCost(h.level, jobLevel(g, i)) : Infinity,
]));
const cheapestGold = (g: E.Game) => Math.min(...g.gear.map((r, i) => r.level < E.rowCap(g, i) ? E.upgradeCost(i, r) : Infinity));

test('badges: none while both pools are below the cheapest cost', () => {
  const g = party();
  g.xp = cheapestXp(g) - 1; g.gold = cheapestGold(g) - 1;
  assert.notEqual(E.format(g.xp), String(g.xp), 'costs format with a suffix (rounded); the check uses raw numbers');
  assert.equal(E.format(g.xp + 1), E.format(g.xp), 'one short and exactly affordable look the same when formatted');
  const a = affordable(g);
  assert.equal(badgeText('heroes', a), null);
  assert.equal(badgeText('gear', a), null);
  assert.equal(E.levelAll(g), 0, 'Level all agrees: nothing to buy');
  assert.equal(E.upgradeBest(g), 0, 'Upgrade best agrees');
});

test('badges: shown with the count when exactly affordable, and the buttons agree', () => {
  const g = party();
  g.xp = cheapestXp(g); g.gold = cheapestGold(g);
  const a = affordable(g);
  assert.equal(a.heroes, a.level.filter(Boolean).length + a.job.filter(Boolean).length);
  assert.ok(a.heroes >= 1 && a.gear >= 1);
  assert.equal(badgeText('heroes', a), `Level up! ${a.heroes}`);
  assert.equal(badgeText('gear', a), `Upgrade! ${a.gear}`);
  // Each flag is exactly the action's own guard.
  g.heroes.forEach((_, i) => { assert.equal(a.level[i], E.canLevel(g, i)); assert.equal(a.job[i], canJobLevel(g, i)); });
  g.gear.forEach((_, i) => assert.equal(a.upgrade[i], E.canUpgrade(g, i)));
  const gold = structuredClone(g);
  assert.ok(E.upgradeBest(gold) >= 1, 'Upgrade best can buy what the badge promised');
  if (a.level.some(Boolean)) assert.ok(E.levelAll(g) >= 1, 'Level all can buy what the badge promised');
  else { const i = a.job.indexOf(true); assert.ok(jobLevelUp(g, i), 'the job level button can buy it'); }
});

test('badges: none when everything is capped, however full the pools', () => {
  const g = party();
  g.xp = 1e15; g.gold = 1e15;
  g.heroes.forEach((h, i) => { h.level = E.levelCap(g); while (canJobLevel(g, i)) jobLevelUp(g, i); });
  g.gear.forEach((r, i) => { r.level = E.rowCap(g, i); });
  g.xp = 1e15;
  const a = affordable(g);
  assert.equal(badgeText('heroes', a), null);
  assert.equal(badgeText('gear', a), null);
  // A found better item is free to equip: that alone shows "Equip! 1".
  g.stash = g.gear.map(() => 0); g.stash[4] = g.gear[4].tier + 1;
  assert.equal(badgeText('gear', affordable(g)), 'Equip! 1');
});
