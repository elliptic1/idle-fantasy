// Todd 2026-12-14: "when I'm in an easy part of the map and I'm not getting experience anymore, I'm still getting
// gold ... I can use that to upgrade all my armor ... [foes on my level] are not doing any damage to me at all ...
// treasure chests are for dungeons and castles and stuff, not just for being out on the land."
// Three fixes (tools/econ-sim.ts prints the before / after tables):
//  - live fights: defence from armor, not weapons; hits below an even match fall off with diminishing returns
//    toward a floor (economy.livePain / threatCurve / defensePower);
//  - gold fades with the level gap as XP does (economy.landGoldShare);
//  - overworld chests only at places that keep treasure (chestSites.ts SITE_CHANCE), wild stashes rare.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import { SITE_CHANCE, siteOfPoi, STASH_CHANCE } from '../src/bigworld/chestSites';
import { dangerForLevel } from '../src/bigworld/gen';
import { saves, fight } from '../tools/econ-sim';

/** A mid-game party: Lv `level` heroes, every row at `tier` / `lv`. */
function party(level = 30, tier = 5, lv = 20) {
  const g = E.newGame(0, 7); g.renown = 6;
  g.heroes.forEach(h => { h.level = level; });
  g.gear.forEach(r => { r.tier = tier; r.level = lv; });
  return g;
}

test('threatCurve: hitCurve at and above an even match, gentler below it with diminishing returns and a floor', () => {
  for (const r of [1, 1.3, 2, 5]) assert.equal(E.threatCurve(r, 1), E.hitCurve(r, 1), `ratio ${r}`);
  assert.ok(Math.abs(E.threatCurve(0.9999, 1) - 1) < 1e-3, 'continuous at an even match');
  let last = 1, lastDrop = Infinity;
  for (let lv = 0.5; lv <= 6; lv += 0.5) {
    const f = E.threatCurve(3.4 ** -lv, 1);
    assert.ok(f < last, `still falls ${lv} levels below`);
    assert.ok(last - f < lastDrop + 1e-12, `each level of defence takes off less than the one before (${lv})`);
    assert.ok(f > E.THREAT_FLOOR, 'never below the floor');
    lastDrop = last - f; last = f;
  }
  // Before: one level of power over a foe cut its hit ~12x (hitCurve's square law); now about 2x at most.
  assert.ok(E.hitCurve(1 / 3.4, 1) < 0.15 && E.threatCurve(1 / 3.4, 1) > 0.6);
});

test('defensePower: armor defends, weapons do not; the game is left untouched', () => {
  const g = party();
  assert.ok(Math.abs(E.defensePower(g) - E.partyPower(g)) < 1e-9, 'armor in step with weapons: the old defence');
  const before = JSON.stringify(g.gear), d0 = E.defensePower(g);
  assert.equal(JSON.stringify(g.gear), before, 'rows restored');
  // (2026-12-27: gear tops out near +60%, so tier 5 to tier 8 is a ninth of a level of power, not a level and a half.)
  for (let h = 0; h < 4; h++) g.gear[h * 3] = { tier: 8, level: 60 };
  assert.ok(E.partyPower(g) > d0 + 0.1, 'weapon upgrades raise power');
  assert.ok(Math.abs(E.defensePower(g) - d0) < 1e-9, '...but not defence');
  for (let h = 0; h < 4; h++) g.gear[h * 3 + 1] = { tier: 8, level: 60 };
  assert.ok(E.defensePower(g) > d0 + 0.1, 'armor upgrades raise defence');
});

test('livePain: a foe of the party\'s level always lands real hits, full armor helps a lot but never makes it free', () => {
  const g = party();
  const L = E.partyPower(g);
  const even = E.livePain(g, L, 1);
  assert.ok(Math.abs(even - E.foePain(g, L, 1)) < 1e-12, 'an even match hits as hard as before');
  // The lifted foes of outgrown lands (power - 1.5) and a well-geared party's own-level foes.
  const lifted = E.livePain(g, E.encounterLevel(0, L), 1);
  assert.ok(lifted > even * 0.4 && lifted < even * 0.7, `lifted foe: ${(lifted / even).toFixed(2)} of an even hit (was ${(E.foePain(g, E.encounterLevel(0, L), 1) / even).toFixed(2)})`);
  // Piling on armor: diminishing, and never under the floor.
  const armored = party(); armored.gear.forEach((r, i) => { if (i % 3 === 1) { r.tier = 8; r.level = 150; } });
  // (Armor is worth up to +60% since 2026-12-27, twice over: as defence, and as HP: economy.armorGuard.)
  const a = E.livePain(armored, L, 1) * E.armorGuard(armored, 0, L) / E.armorGuard(g, 0, L);
  assert.ok(a < even * 0.8, `full armor helps a lot (${(a / even).toFixed(2)})`);
  assert.ok(a >= even * E.THREAT_FLOOR, 'but a level-matched foe is never free');
  // Weapons bought with chest gold no longer shrink the hits.
  const sword = party(); sword.gear.forEach((r, i) => { if (i % 3 === 0) r.level = 150; });
  assert.ok(Math.abs(E.livePain(sword, L, 1) - even) < 1e-12, 'weapon upgrades do not soak hits');
  // (The offline formula used to count weapons: a pile of them made the party nearly immune.)
  assert.ok(Math.abs(E.foePain(sword, L, 1) - even) < 1e-9, 'nor while away');
});

test('live fights at the party\'s level hurt: noticeable damage, and a Great foe takes a big bite', () => {
  const [{ g }] = saves([7]);   // the casual player's day-7 save (tools/progress.ts): Lv ~33, tier 5 gear
  const level = dangerForLevel(E.partyLevel(g));
  const small = [0, 1, 2, 3].map(k => fight(g, level, 3, k));
  const great = [0, 1, 2, 3, 4, 5].map(k => fight(g, level, 1, k, 2));
  const avg = (xs: number[]) => xs.reduce((a, v) => a + v, 0) / xs.length;
  const lostSmall = avg(small.map(f => f.lost)), lostGreat = avg(great.map(f => f.lost));
  console.log(`  day-7 party vs Lv ${Math.round(E.partyLevel(g))} foes: x3 lose ${(lostSmall * 100).toFixed(0)}% HP, a Great one ${(lostGreat * 100).toFixed(0)}% (KO in ${great.filter(f => f.ko > 0).length}/6)`);
  assert.ok(small.every(f => f.won) && great.every(f => f.won), 'the party still wins its own-level fights');
  assert.ok(lostSmall > 0.1, `a group of three takes a real bite (${(lostSmall * 100).toFixed(0)}%, was ~8%)`);
  // 2026-12-25: "Upgrade best" keeps the armor in pace with the weapons now, so this save's armor is 5 to 6
  // levels higher: a Great foe takes 16% where it took 20% with the armor behind (a group of three 14%, from 16%).
  // (2026-12-27, XP shared evenly: the save has a tenth of a power level more, and it takes just under 15%.)
  assert.ok(lostGreat > 0.14, `a Great foe hurts (${(lostGreat * 100).toFixed(0)}%)`);
});

test('gold fades with the level gap like XP: full in fitting lands, a sliver in outgrown ones', () => {
  const g = party(30);
  g.land = dangerForLevel(30); g.level = g.land;
  assert.equal(E.landGoldShare(g), 1, 'lands that fit the party pay in full');
  g.land = dangerForLevel(25); g.level = E.encounterLevel(g.land, E.partyPower(g));
  const some = E.landGoldShare(g);
  assert.ok(some < 1 && some > 0.2 && Math.abs(some - Math.max(E.GOLD_GAP_FLOOR, E.landShare(g))) < 1e-12, `5 levels under: ${some.toFixed(2)}`);
  g.land = 0; g.level = E.encounterLevel(0, E.partyPower(g));
  assert.equal(E.landShare(g), 0, 'no XP at home for a Lv 30 party');
  assert.equal(E.landGoldShare(g), E.GOLD_GAP_FLOOR, '...and only a few coins');
});

test('an absence in outgrown lands brings back a sliver of the chest gold', () => {
  const now = 1_800_000_000_000;
  const away = (land: number) => {
    const g = party(30); g.world = undefined; g.land = land; g.level = E.encounterLevel(land, E.partyPower(g)); g.stamp = now;
    E.settleAbsence(g, now + 3 * 3600_000);
    return g.pending!.gold;
  };
  const fit = away(dangerForLevel(30)), home = away(dangerForLevel(21));   // 9 levels under: a trickle of XP, so a summary
  assert.ok(fit > 0 && home > 0, `${fit} / ${home}`);
  assert.ok(home <= Math.ceil(fit * 0.12) + 1, `outgrown lands: ${home} G vs ${fit} G`);
});

test('chests outside only where treasure is kept: no landmark, wonder, volcano, island or marvel chest; stashes rare', () => {
  for (const kind of ['landmark', 'wonder', 'volcano', 'island', 'marvel', 'town', 'castle', 'camp', 'spring'] as const) {
    assert.equal(SITE_CHANCE[kind], undefined, kind);
    for (let k = 0; k < 20; k++) assert.equal(siteOfPoi(1, { id: `x:${kind}:${k}`, kind, p: [1, 0, 0], name: 'X' }), null, kind);
  }
  for (const kind of ['ruins', 'dungeon', 'lair'] as const) assert.ok(siteOfPoi(1, { id: `x:${kind}`, kind, p: [1, 0, 0], name: 'X' }), kind);
  const some = (kind: 'cave' | 'tower' | 'wreck') => Array.from({ length: 200 }, (_, k) => siteOfPoi(3, { id: `y:${kind}:${k}`, kind, p: [1, 0, 0], name: 'Y' })).filter(Boolean).length;
  for (const kind of ['cave', 'tower', 'wreck'] as const) { const n = some(kind); assert.ok(n > 20 && n < 140, `${kind}: ${n}/200`); }
  assert.ok(some('wreck') < some('cave'), 'floating crates by wrecks stay rare');
  assert.ok(STASH_CHANCE <= 0.05, 'a hidden cache in the wilds is a rare surprise');
});

// 2026-12-25: "Upgrade best" valued offence and rewards only, so late in the game the button never bought armor,
// although armor is what takes the hits (livePain above).
test('Upgrade best keeps the armor in pace with the weapons', () => {
  const g = party(58, 8, 20); g.renown = 9;
  const dps = E.partyDps(g);
  g.gear[1].level++;
  assert.equal(E.partyDps(g), dps, 'armor adds no offence');
  g.gear[1].level--;
  assert.ok(E.upgradeValue(g, 1) > 0, 'and is still worth buying (defence)');
  g.gold = 200_000;
  assert.ok(E.upgradeBest(g) > 20);
  const armor = [1, 4, 7, 10].map(i => g.gear[i].level), weapons = [0, 3, 6, 9].map(i => g.gear[i].level);
  assert.ok(armor.every(l => l > 25) && weapons.every(l => l > 25), `armor ${armor}, weapons ${weapons}`);
  assert.ok(Math.abs(E.defensePower(g) - E.partyPower(g)) < 0.15, `defence ${E.defensePower(g).toFixed(2)} vs offence ${E.partyPower(g).toFixed(2)}`);
});

test('late game (the casual day-14 save): a boss of the party\'s own power is an even fight, and own-level fights hurt without flooring the party', () => {
  const [{ g }] = saves([14]);
  assert.ok(Math.abs(E.defensePower(g) - E.partyPower(g)) < 0.2, `defence ${E.defensePower(g).toFixed(2)} vs offence ${E.partyPower(g).toFixed(2)} (it was 0.2 to 0.7 behind)`);
  const avg = (xs: number[]) => xs.reduce((a, v) => a + v, 0) / xs.length;
  // A real boss (2026-12-27): it used to be a giant plain foe, which a 30 s limit cut off with a few % of its HP left,
  // so the count said how close to the limit the party was, not whether it could win.
  const boss = Array.from({ length: 12 }, (_, k) => k).map(k => fight(g, E.partyPower(g), 1, k, 3, true));
  const three = Array.from({ length: 12 }, (_, k) => k).map(k => fight(g, dangerForLevel(E.partyLevel(g)), 3, k));
  console.log(`  day-14 party: a guardian at its power takes ${(avg(boss.map(f => f.lost)) * 100).toFixed(0)}% (won ${boss.filter(f => f.won).length}/12), a group of three at its level ${(avg(three.map(f => f.lost)) * 100).toFixed(0)}%`);
  // With the armor behind it lost 75% and two of the four fights, with a KO in every one.
  assert.ok(boss.filter(f => f.won).length >= 9, 'the party wins most even boss fights');
  assert.ok(avg(boss.map(f => f.lost)) > 0.2 && avg(boss.map(f => f.lost)) < 0.55, `it costs a real share of the party's HP (${(avg(boss.map(f => f.lost)) * 100).toFixed(0)}%)`);
  // An ordinary own-level group took 52% a fight; it still has to hurt (Todd 2026-12-14).
  assert.ok(three.every(f => f.won), 'own-level groups are beaten');
  assert.ok(avg(three.map(f => f.lost)) > 0.1 && avg(three.map(f => f.lost)) < 0.4, `a group of three: ${(avg(three.map(f => f.lost)) * 100).toFixed(0)}%`);
});
