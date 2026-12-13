// t397u: Gear paper doll. Items sit where they are worn; each slot's button shows the gold cost
// and the slot the tier, greyed when unaffordable, Max at the cap, Equip for found loot.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import { dollSlots, dollSpot, slotButton, dollLayout } from '../src/ui/gearDoll';

test('every hero shows three slots, each placed by what it is', () => {
  const g = E.newGame(0, 7);
  for (let h = 0; h < g.heroes.length; h++) {
    const s = dollSlots(g, h);
    assert.equal(s.length, 3);
    assert.equal(s[0].spot, 'weapon');
    assert.equal(new Set(s.map(x => x.spot)).size, 3, 'no two items on the same spot');
  }
  // Armor slot by type: helmet on the head, shield in the off hand, armour on the torso.
  const spotFor = (job: number) => { g.heroes[0].job = job; return dollSpot(g, 1); };
  assert.equal(spotFor(0), 'torso');      // Warrior: armour
  assert.equal(spotFor(1), 'offhand');    // Knight: shield
  assert.equal(spotFor(2), 'head');       // Thief: helmet
  // Trinkets: a cloak at the back, a ring as an accessory.
  g.heroes[0].job = 0; assert.equal(dollSpot(g, 2), 'back');
  g.heroes[0].job = 3; assert.equal(dollSpot(g, 2), 'accessory');
});

test('upgrade button: cost text and tier label; greyed when unaffordable', () => {
  const g = E.newGame(0, 7);
  g.gold = 0;
  const poor = dollSlots(g, 0)[0];
  assert.equal(poor.tier, 'T1');
  assert.equal(poor.btn.kind, 'upgrade');
  assert.equal(poor.btn.text, E.format(E.upgradeCost(0, g.gear[0])));
  assert.equal(poor.btn.disabled, true);
  g.gold = 1_000_000;
  assert.equal(slotButton(g, 0).disabled, false);
  g.gear[0].tier = 3;
  assert.equal(dollSlots(g, 0)[0].tier, 'T3');
});

test('Max at the level cap; found loot offers Equip T<n>', () => {
  const g = E.newGame(0, 7);
  g.gold = 1_000_000;
  g.gear[0].level = E.rowCap(g, 0);
  const m = slotButton(g, 0);
  assert.deepEqual([m.kind, m.text, m.disabled], ['max', 'Max', true]);
  g.stash = g.gear.map(() => 0);
  g.stash[1] = 4;
  const e = slotButton(g, 1);
  assert.deepEqual([e.kind, e.text, e.disabled], ['equip', 'Equip T4', false]);
});

test('gear doll: layout packs items beside the hero with no holes', () => {
  // Weapon + armour + ring: weapon alone on the left (full height), two on the right.
  const a = dollLayout(['weapon', 'torso', 'accessory']);
  assert.equal(a.rows, 2);
  assert.deepEqual(a.cells, [{ col: 1, row: 1, span: 2 }, { col: 3, row: 1, span: 1 }, { col: 3, row: 2, span: 1 }]);
  // Weapon + cloak on the left (cloak above), helmet alone on the right.
  const b = dollLayout(['weapon', 'head', 'back']);
  assert.deepEqual(b.cells, [{ col: 1, row: 2, span: 1 }, { col: 3, row: 1, span: 2 }, { col: 1, row: 1, span: 1 }]);
  // Every row of every side is covered exactly once.
  for (const spots of [['weapon', 'offhand', 'back'], ['weapon', 'head', 'torso'], ['weapon', 'offhand', 'accessory']] as const) {
    const { rows, cells } = dollLayout([...spots]);
    for (const col of [1, 3]) {
      const mine = cells.filter(c => c.col === col);
      if (!mine.length) continue;
      assert.equal(mine.reduce((n, c) => n + c.span, 0), rows);
    }
  }
});
