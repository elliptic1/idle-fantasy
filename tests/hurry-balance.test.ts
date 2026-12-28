import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setLedgerSink } from '../src/analytics/ledger';
import { placeThreat } from '../src/bigworld/atlas';
import { danger, planet } from '../src/bigworld/gen';
import { landGapOf, SWAT_GAP } from '../src/bigworld/level-gap';
import { freshWorld } from '../src/bigworld/migrate';
import { bearingTo, walk } from '../src/bigworld/sphere';
import { straightRoute } from '../src/bigworld/story-route';
import * as E from '../src/economy';
import { earnGems } from '../src/gems';
import { applyHurry, hurryQuotes } from '../src/hurry';
import { simulateHurry } from '../tools/hurry-sim';

test('quest replay: spending successive Hurry payouts keeps frontier encounters Fair and active', () => {
  for (const seed of [7, 42, 123]) {
    const rows = simulateHurry(seed);
    assert.equal(rows[0].level, 1);
    const frontier = rows.filter(r => r.level > 4 && r.xp !== undefined);
    assert.ok(frontier.length >= 9);
    assert.ok(frontier.some(r => r.levels && r.upgrades));
    for (const r of frontier) {
      assert.equal(r.label, 'Fair', r.stop);
      assert.ok(r.gap < SWAT_GAP, r.stop);
    }
  }
});

test('Hurry counts savings without spending them, then pays the frozen quote on a real walk', () => {
  const g = E.newGame(0, 7), w = g.world = freshWorld(7);
  const p = straightRoute(7)[7].site, home = planet(7).spawn;
  w.p = walk(p.p, bearingTo(p.p, home), 65000).p;
  w.dest = { id: p.id, name: p.name, p: p.p };
  g.land = g.level = danger(7, w.p, home);
  g.renown = 8;
  g.heroes.forEach(h => h.level = 46);
  g.gear.forEach(r => { r.level = 26; r.tier = 6; });
  earnGems(g, 1000);
  const before = structuredClone(g);
  let writes = 0;
  setLedgerSink(() => writes++);
  let q;
  try { q = hurryQuotes(g).at(-1)!; } finally { setLedgerSink(null); }
  assert.equal(writes, 0);
  assert.deepEqual(g, before);
  assert.ok(q.xp > 0 && q.gold > 0);
  const paid = structuredClone(g);
  E.earnXp(paid, q.xp); paid.gold = q.gold;
  const banked = hurryQuotes(paid).at(-1)!;
  assert.ok(banked.xp < q.xp && banked.gold <= q.gold);
  const result = applyHurry(g, q, 1e12);
  assert.ok(result.ok && result.arrived);
  assert.deepEqual([g.xpTotal, g.gold], [q.xp, q.gold]);
  E.upgradeBest(g);
  const land = danger(7, w.p, home);
  // The destination is still ahead of the party (never Easy). 2026-12-25: "Upgrade best" spends part of the
  // gold on armor now, so this party ends a little lower on offence: Hard where it was just Fair.
  assert.ok(['Fair', 'Hard'].includes(placeThreat(land, E.partyPower(g)).label), placeThreat(land, E.partyPower(g)).label);
  assert.ok(landGapOf(g, land) < 0);
});
