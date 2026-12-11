// Todd 2026-12-10: "Is level 18 the maximum level?" The hero level cap (economy.levelCap) is explained
// in words the map uses (the level of the lands), not Renown, which leaves the HUD (GB-122).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import { displayLevel } from '../src/bigworld/gen';
import { levelCapInfo } from '../src/levelcap';
import { heroCardModel } from '../src/ui/heroCards';

test('the level cap says what it is and which lands raise it', () => {
  const g = E.newGame(0, 7);
  g.renown = 1;
  const info = levelCapInfo(g);
  assert.equal(info.cap, 18);
  assert.equal(info.short, 'Max Lv 18');
  assert.equal(info.lands, displayLevel(1.5));
  assert.equal(info.hint, `Heroes can reach Lv 18 for now. Win a fight in Lv ${info.lands}+ lands to raise it.`);
  assert.doesNotMatch(info.hint, /renown/i);
  // A win in those lands really raises it (recordKill rounds the fight's level).
  assert.equal(E.recordKill(g, 1.5), true);
  assert.ok(E.levelCap(g) > 18 && levelCapInfo(g).lands! > info.lands! - 1);
  // Tougher lands each step; at the hard maximum there is nothing to raise.
  let prev = 0;
  for (let r = 0; r < 9; r++) { g.renown = r; const l = levelCapInfo(g).lands!; assert.ok(l >= prev, `renown ${r}: Lv ${l}+ lands`); prev = l; }
  g.renown = 10;
  assert.deepEqual(levelCapInfo(g), { cap: 65, lands: null, short: 'Max level', hint: 'Lv 65 is the highest hero level.' });
});

test('a capped hero card explains the cap', () => {
  const g = E.newGame(0, 7);
  g.renown = 1; g.heroes[0].level = 18;
  const m = heroCardModel(g, 0);
  assert.equal(m.levelBtn.capped, true);
  assert.match(m.levelBtn.label, /Max Lv 18\. Heroes can reach Lv 18 for now\. Win a fight in Lv \d+\+ lands to raise it\./);
});
