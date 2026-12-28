// The gear bonus curve (Todd 2026-12-27: near the Starforge gear gave "+500% luck"; top out around +50-60%): its shape,
// that what the sheets print is what fights and rewards use, and that saves from before it load with their strength.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as E from '../src/economy';
import { dangerForLevel } from '../src/bigworld/gen';
import { expectedFight } from '../src/combat';
import { JobBattle } from '../src/jobs/battle';
import { gearDetails } from '../src/ui/gearDetails';
import { percent, statDeltas } from '../src/ui/foundGear';
import { itemCard } from '../src/ui/lootCard';

const near = (a: number, b: number, tol = 1e-9, msg = '') => assert.ok(Math.abs(a - b) <= tol, `${msg} ${a} vs ${b}`);
const bonus = (tier: number, level: number) => E.gearBonus({ tier, level });
/** A party of `level` in gear of one tier and level. */
const party = (level = 30, tier = 1, lv = 1) => {
  const g = E.newGame(0, 7);
  for (const h of g.heroes) h.level = level;
  for (const r of g.gear) { r.tier = tier; r.level = lv; }
  return g;
};
const slot = (g: E.Game, k: number, row: E.Row) => { for (let i = k; i < 12; i += 3) g.gear[i] = { ...row }; return g; };

test('the curve: nothing on a plain item, +50-60% at the end of the game, never more', () => {
  assert.equal(bonus(1, 1), 0);
  near(bonus(2, 5), 0.092, 0.001, 'first lands');
  near(bonus(4, 8), 0.215, 0.001, 'midway');
  near(bonus(6, 14), 0.348, 0.001, 'late');
  // Tier 8 is the last armory's; Lv 31 is what a casual party wears a few weeks after reaching the Starforge, 130 the highest cap there.
  for (const lv of [31, 45, 60, 118, 130]) assert.ok(bonus(8, lv) >= 0.5 && bonus(8, lv) <= 0.6, `T8 Lv ${lv}: ${bonus(8, lv)}`);
  assert.ok(bonus(8, 1000) < 0.6, 'the highest level a save may hold');
});

test('the curve is smooth: every level and tier helps, levels less and less, no step over 5 points', () => {
  for (let t = 1; t <= 8; t++) for (let l = 1; l < 130; l++) {
    const up = bonus(t, l + 1) - bonus(t, l);
    assert.ok(up > 0 && up < 0.0125, `T${t} Lv ${l}: +${up}`);
    if (l > 1) assert.ok(up < bonus(t, l) - bonus(t, l - 1), 'diminishing');
    if (t < 8) near(bonus(t + 1, l) - bonus(t, l), 0.05);
  }
});

test('the bonus is the effect: attack, HP, defence, XP and gold move by exactly the percentage', () => {
  const row = { tier: 8, level: 45 }, k = 1 + E.gearBonus(row), plain = party();
  const sword = slot(party(), 0, row), armor = slot(party(), 1, row), ring = slot(party(), 2, row);
  near(E.partyDps(sword) / E.partyDps(plain), k, 1e-9, 'weapons: damage');
  near(E.heroHp(armor, 2) / E.heroHp(plain, 2), k, 1e-9, 'armor: HP');
  near(3.4 ** (E.eff(E.defensePower(armor)) - E.eff(E.defensePower(plain))), k, 1e-9, 'armor: defence in live fights');
  near(E.partyDefense(armor) / E.partyDefense(plain), k, 1e-9, 'armor: defence while away');
  assert.equal(E.partyDps(armor), E.partyDps(plain), 'armor is not a weapon');
  near(E.rewardBonus(ring), k, 1e-9, 'luck: rewards');
  near(E.monsterXp(ring, 8, 3) / E.monsterXp(plain, 8, 3), k, 0.005, 'luck: XP');   // (a big foe: XP rounds to 0.01)
  near(E.chestBonus(ring) / E.chestBonus(plain), k, 1e-9, 'luck: gold');
  // One lucky hero of four: a quarter of it, which is what the sheet's party line says.
  const one = party(); one.gear[2] = { ...row };
  near(E.rewardBonus(one) - 1, E.gearBonus(row) / 4);
  assert.equal(gearDetails(one, 2).partyLuck, `+${percent(E.rewardBonus(one) - 1)}`);
});

test('HP from armor is real: the same blow takes that much less of the hero', () => {
  const lost = (row: E.Row) => {
    const g = slot(party(), 1, row), b = new JobBattle();
    b.begin(g, { boss: false, guardian: false, size: 1, level: 5, seed: 3, family: 'Wolf', biome: 0, atSea: false });
    return b.foeTurn(g, 0.02)!.frac;
  };
  near(lost({ tier: 1, level: 1 }) / lost({ tier: 8, level: 45 }), 1 + bonus(8, 45));
  // Against the armor expected in its lands a foe hits as it always did.
  assert.equal(E.parArmor(0), 0);
  near(E.parArmor(9), 0.5);
});

test('sheet, chips and loot card print the effect', () => {
  const g = party(40, 6, 14), pct = percent(bonus(6, 14));
  assert.equal(pct, '34.8%');
  for (const i of [0, 1]) for (const s of gearDetails(g, i).stats) assert.ok(s.bonus!.endsWith(`(+${pct})`), `${s.key}: ${s.bonus}`);
  assert.equal(gearDetails(g, 2).stats[0].value, `+${pct}`);
  assert.equal(itemCard(g, 0, 7, 'Blade', '').stats, 'ATK +34.8% → +39.8%');
  assert.equal(itemCard(g, 1, 7, 'Coat', '').line, 'Defense +3.7%');
  // The card's line is what the upgrade does once worn.
  const sword = itemCard(g, 0, 8, 'Blade', ''), ring = itemCard(g, 2, 8, 'Ring', ''), worn = structuredClone(g);
  worn.gear[0].tier = 8; worn.gear[2].tier = 8;
  assert.equal(sword.line, `Attack +${percent(E.attack(worn, 0) / E.attack(g, 0) - 1)}`);
  assert.equal(ring.line, `Party luck +${percent(E.rewardBonus(worn) / E.rewardBonus(g) - 1)}`);
  // A late upgrade is a small step, but never "Same stats".
  for (const [t, l] of [[1, 1], [8, 60], [8, 129]]) for (const i of [0, 1, 2]) {
    const late = party(t === 1 ? 1 : 65, t, l);
    assert.ok(statDeltas(late, i, t, l + 1).length > 0, `T${t} Lv ${l} row ${i}`);
  }
});

test('heroes grow into the strength gear used to add, steadily, and stay finite at any level', () => {
  assert.equal(E.heroGrowth(1), 1);
  assert.equal(E.heroSpeed(1), 1);
  assert.equal(E.luckPace(1), 1);
  let p = E.partyPower(party(1));
  for (let l = 2; l <= 70; l++) { const q = E.partyPower(party(l)); assert.ok(q > p && q - p < 0.55, `Lv ${l}: ${p} -> ${q}`); p = q; }
  const top = party(E.MAX_HERO_LEVEL, 8, 130);
  for (const v of [E.partyDps(top), E.heroHp(top, 0), E.xpScale(top), E.partyPower(top)]) assert.ok(Number.isFinite(v) && v > 0);
});

test('time away pays for the lands reached, not the length of the fights, but lands far too strong pay no jackpot', () => {
  const g = party(30, 5, 12), P = E.partyPower(g), hour = (level: number) => E.idleRewards(structuredClone(g), 3600, level).xp;
  near(E.awayPace(1 / (E.TRAVEL + E.AWAY_FIGHT + 0.6)), 1);
  assert.equal(E.awayPace(1), 1, 'a party far ahead of its lands earns what it did');
  assert.equal(E.awayPace(1e-6), E.AWAY_PACE_MAX);
  assert.ok(hour(P) > 1.4 * 3600 * E.rates(g, P).xp, 'lands at the party\'s level');
  assert.ok(hour(P + 4) < 1.5 * hour(P + 1.5), `far lands ${hour(P + 4)} vs a stretch ${hour(P + 1.5)}`);
});

test('saves from before the curve load whole: same gear, new bonuses, the party as strong as it was or a little stronger', () => {
  const saves = JSON.parse(readFileSync(new URL('./fixtures/saves-old-gear.json', import.meta.url), 'utf8')) as
    { day: number; before: { power: number; defense: number; luck: number; hit: number; bossHit: number }; save: E.Game }[];
  assert.deepEqual(saves.map(s => s.day), [3, 7, 14, 30, 45]);
  for (const { day, before, save } of saves) {
    const g = E.readSave(JSON.stringify(save), save.stamp);
    for (const k of ['seed', 'gold', 'xpTotal', 'goldTotal', 'renown', 'totalKills', 'level'] as const) assert.equal(g[k], save[k], `day ${day}: ${k}`);
    assert.deepEqual(g.gear, save.gear, `day ${day}: gear kept`);
    assert.deepEqual(g.heroes, save.heroes, `day ${day}: heroes kept`);
    g.gear.forEach((r, i) => assert.ok(gearDetails(g, i).stats.length && E.gearBonus(r) < 0.6));
    for (const [what, now, was] of [['power', E.partyPower(g), before.power], ['defence', E.defensePower(g), before.defense]] as const)
      assert.ok(now > was - 0.1 && now < was + 0.95, `day ${day}: ${what} ${was} -> ${now.toFixed(2)}`);
    // Foes of its lands hit no harder than they did, still hard enough to matter, and never knock a hero out in one blow.
    // (Day 14 stood in the Lv 46 lands, which are danger 7.76 since the Lv 36 wall came down: gen.ts LEVEL_PTS.)
    const land = day === 14 ? dangerForLevel(46.3) : g.level;
    const hit = expectedFight(g, land, 'normal').hit, boss = expectedFight(g, land, 'boss').hit;
    assert.ok(hit < 1 && hit > 0.2 && hit / before.hit < 1.1, `day ${day}: hit ${before.hit} -> ${hit}`);
    assert.ok(boss / before.bossHit > 0.35 && boss / before.bossHit < 1.1, `day ${day}: boss hit ${before.bossHit} -> ${boss}`);
    assert.ok(E.rewardBonus(g) - 1 < 0.6, `day ${day}: luck was +${Math.round(before.luck * 100)}%`);
    // Saved again and loaded again it is the same save.
    assert.deepEqual(JSON.parse(JSON.stringify(E.readSave(JSON.stringify(g), g.stamp))), JSON.parse(JSON.stringify(g)));
  }
  // A save at the highest levels the loader allows still loads (not a new game).
  const top = structuredClone(saves[4].save);
  for (const r of top.gear) { r.level = 1000; r.tier = 8; }
  assert.equal(E.readSave(JSON.stringify(top), 0).gear[0].level, 1000);
});
