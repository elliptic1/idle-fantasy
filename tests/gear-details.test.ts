// Gear detail sheet: which stats each slot shows, the bonus, what the next level / tier gives. Pure logic (ui/gearDetails.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import { gearDetails } from '../src/ui/gearDetails';
import { statValue } from '../src/ui/heroStats';
import { fine, percent } from '../src/ui/foundGear';

const game = () => E.newGame(0, 7);

test('each slot shows the stats it drives on its hero', () => {
  const g = game();
  assert.deepEqual(gearDetails(g, 3).stats.map(s => s.key), ['ATK', 'MAG']);
  assert.deepEqual(gearDetails(g, 4).stats.map(s => s.key), ['HP', 'DEF']);
  assert.deepEqual(gearDetails(g, 5).stats.map(s => s.key), ['LUCK']);
  const x = gearDetails(g, 4);
  assert.equal(x.heroName, E.heroNames[1]);
  assert.equal(x.slotName, E.slots[1]);
  assert.equal(x.maxLevel, E.rowCap(g, 4));
  assert.equal(x.maxTier, E.MAX_TIER);
  assert.ok(x.kind && x.blurb && x.rarity.name);
});

test('bonus: none for a plain item, otherwise the real difference', () => {
  const g = game();
  for (const i of [0, 1, 2]) assert.ok(gearDetails(g, i).stats.every(s => s.bonus === null));
  const before = E.attack(g, 0), hp = E.heroHp(g, 0);
  g.gear[0] = { level: 6, tier: 3 };
  g.gear[1] = { level: 6, tier: 3 };
  g.gear[2] = { level: 6, tier: 3 };
  const atk = gearDetails(g, 0).stats[0];
  assert.equal(atk.bonus, `+${fine(E.attack(g, 0) - before)} (+15%)`);
  assert.equal(atk.value, E.format(Math.round(E.attack(g, 0))));
  assert.equal(gearDetails(g, 1).stats[0].bonus, `+${fine(E.heroHp(g, 0) - hp)} (+15%)`);
  assert.equal(gearDetails(g, 1).stats[1].bonus!.split(' ')[1], '(+15%)');
  const luck = gearDetails(g, 2).stats[0];
  assert.equal(luck.value, `+${percent(E.luck(g, 0))}`);
  assert.equal(luck.bonus, luck.value);
});

test('next level matches the stat change after raising the level', () => {
  const g = game();
  const next = gearDetails(g, 0).nextLevel!;
  assert.equal(next.level, 2);
  const before = statValue(g, 0, 'ATK');
  g.gear[0].level = 2;
  assert.ok(Math.abs(next.deltas.find(d => d.key === 'ATK')!.delta - (statValue(g, 0, 'ATK') - before)) < 1e-9);
});

test('at the level cap and the top tier there is nothing next', () => {
  const g = game();
  g.gear[0] = { level: E.rowCap(g, 0), tier: E.MAX_TIER };
  const x = gearDetails(g, 0);
  assert.equal(x.nextLevel, null);
  assert.equal(x.nextTier, null);
});

test('a better found tier is the next tier', () => {
  const g = game();
  assert.deepEqual([gearDetails(g, 0).nextTier!.tier, gearDetails(g, 0).nextTier!.found], [2, false]);
  E.loot(g, 0, 4);
  assert.deepEqual([gearDetails(g, 0).nextTier!.tier, gearDetails(g, 0).nextTier!.found], [4, true]);
});

test('reading the details does not change the game', () => {
  const g = game();
  g.gear[1] = { level: 4, tier: 2 };
  E.loot(g, 1, 5);
  const before = JSON.stringify(g);
  for (let i = 0; i < g.gear.length; i++) gearDetails(g, i);
  assert.equal(JSON.stringify(g), before);
});
