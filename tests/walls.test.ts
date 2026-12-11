// Walls and retreat (design-research 01): threat x1.22 and drops ~x1.18 per zone; a wipe at a wall
// (power/threat < 0.8) falls back about two zones, with nothing lost, and the party farms there.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';

test('walls: one zone is threat x1.22 (HP and hits), drops about x1.18, a retreat ~x1.49 easier', () => {
  for (const L of [0.5, 2, 5, 8]) {
    const up = E.uneff(E.eff(L) + E.ZONE);
    assert.ok(Math.abs(E.monsterHp(up, 1) / E.monsterHp(L, 1) - 1.22) < 0.01, `HP x1.22 per zone at L${L}`);
    const g = E.newGame(0, 1);
    const atk = E.foeAttack(up) / E.foeAttack(L);   // attack and HP scale from the same threat
    assert.ok(Math.abs(atk - 1.22) < 0.01, `attack x1.22 per zone at L${L}`);
    assert.ok(E.foePain(g, up, 1) > E.foePain(g, L, 1), `hits grow per zone at L${L}`);
    // t423u: kills pay XP only (gold is chests), so only XP climbs with the zone.
    const xp = E.monsterXp(g, up, 1) / E.monsterXp(g, L, 1);
    if (L >= 2) assert.ok(xp > 1.14 && xp < 1.2, `XP ~x1.17 per zone (${xp.toFixed(3)})`);
  }
  assert.equal(E.powerRatio(3, 3), 1);
  const wallL = E.uneff(E.eff(4) + 1.2 * E.ZONE);   // a fight 1.2 zones above the party's power
  assert.ok(E.powerRatio(4, wallL) < E.WALL_RATIO, 'over a zone above power is a wall');
  assert.ok(E.powerRatio(4, E.uneff(E.eff(4) + 0.5 * E.ZONE)) > E.WALL_RATIO, 'half a zone above is a fair fight');
  const back = E.retreatLevel(4, wallL);
  assert.ok(Math.abs(E.monsterHp(4, 1) / E.monsterHp(back, 1) - 1.22 ** 2) < 0.02, 'retreat: two zones below the party\'s own power');
  assert.ok(E.retreatLevel(0.1, 0.2) === 0, 'never below the start');
});

test('retreat: the camp is about two zones back, and a wipe costs no levels, gear or XP (only 10% of the gold)', async () => {
  const { respawnPoint, offlineWalk } = await import('../src/bigworld/offline');
  const { planet, danger } = await import('../src/bigworld/gen');
  const { tangent, walk } = await import('../src/bigworld/sphere');
  const seed = 2024, pl = planet(seed);
  // Somewhere a level-3 party meets a wall.
  let p = pl.spawn, f = tangent(pl.spawn, [0, 0, 1]);
  for (let k = 0; k < 400 && danger(seed, p, pl.spawn) < 4.2; k++) { const n = walk(p, f, 6000); p = n.p; f = n.f; }   // rev 7: ~1.6M tiles to the antipode
  const L = danger(seed, p, pl.spawn);
  assert.ok(L >= 4, `found a wall (danger ${L.toFixed(2)})`);
  const camp = respawnPoint(seed, { p, f }, 3.6, p, L);
  const d = danger(seed, camp.p, pl.spawn);
  assert.ok(d <= E.retreatLevel(3.6, L) + 1e-9, `camp danger ${d.toFixed(2)} is at or under the retreat level`);
  // Offline: a weak party at the far side wipes repeatedly, but keeps everything it owns.
  const g = E.newGame(0, seed);
  const anti = [-pl.spawn[0], -pl.spawn[1], -pl.spawn[2]] as [number, number, number];
  g.world = { p: anti, f: tangent(anti, [1, 0, 0]) };
  g.gold = 1234; g.xp = 567; g.heroes[1].level = 4; g.gear[3].tier = 2;
  const before = JSON.stringify({ gold: g.gold, xp: g.xp, heroes: g.heroes, gear: g.gear, renown: g.renown });
  const r = offlineWalk(g, 4 * 3600, 1e12);
  assert.ok(r.wipes >= 1);
  // 2026-12-11 (FF rules): a wipe costs WIPE_GOLD (10%) of the carried gold, never levels, gear or XP.
  // (Churches on the way may take a fee too.)
  assert.ok(g.gold < 1234 && g.gold > 0, `gold ${g.gold} after ${r.wipes} wipes`);
  assert.equal(JSON.stringify({ gold: 1234, xp: g.xp, heroes: g.heroes, gear: g.gear, renown: g.renown }), before, 'nothing but gold lost to a wipe');
});
