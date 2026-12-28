// t423u (Todd): small, readable numbers. Kills pay XP only; gold comes from chests (and small quest
// and boss purses); time away is mostly XP, capped at 8 h of credit with diminishing returns after
// 2 h, and pays at most two chests of gold. New parties start with 3 Purple Gems. Old saves are
// rescaled onto the new curve once, keeping hero levels and gear.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import { simulate } from '../tools/progress';
import { goldOffer, makeQuote } from '../src/iap/packs';
import { GOLD_OFFERS } from '../src/gems';

const noop = () => {};
const fakeCtx: unknown = new Proxy({}, {
  get: (_t, k) => k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }) : noop,
  set: () => true,
});
const g0 = globalThis as unknown as { document?: unknown };
g0.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => fakeCtx }) };
(globalThis as unknown as { ImageData?: unknown }).ImageData ??= class { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} };
const { World } = await import('../src/world');

const { saves } = simulate(7, 7, [7]);
const mid = () => structuredClone(saves.get(7)!);

test('a new game starts with 3 Purple Gems (and the starter grant is spent)', () => {
  const g = E.newGame(0, 1);
  assert.equal(g.gems?.n, 3);
  assert.equal(g.gems?.starter, true);
  assert.equal(g.econ, E.ECON_SCALE);
  const back = E.readSave(JSON.stringify(g), 0);
  assert.equal(back.gems?.n, 3);
});

test('kills give XP and no gold', () => {
  const g = E.newGame(0, 4242);
  g.level = 4;
  // No Thief in the party: Steal is a skill that lifts a few coins, not a kill reward.
  // Lv 12 heroes in the first lands (g.land 0): strong enough for danger 4 foes, and those lands still teach them something.
  for (const h of g.heroes) { h.level = 12; h.job = 0; }
  g.gear.forEach(r => { r.level = 160; r.tier = 6; });
  const signals = new Proxy({}, { get: () => noop }) as never;
  const w = new World({ getContext: () => fakeCtx } as never, g, signals);
  const W = w as unknown as Record<string, any>;
  W.nextEnemy = 1e9; W.nextChest = 1e9;
  const e: any = { p: w.ahead(2, 0), look: { archetype: 2, hue: 120, size: 1, seed: 99 }, name: 'Test Imp', boss: false, level: 4 };
  W.rollGroup(e, 3, 12345, 0, false);
  W.startBattle(e);
  const gold0 = g.goldTotal, xp0 = g.xpTotal, kills0 = g.totalKills;
  for (let f = 0; f < 30 * 400 && W.battle; f++) { g.hp = 1; w.update(1 / 30, 0); }
  assert.equal(W.battle, null, 'the fight ended');
  assert.equal(g.totalKills - kills0, 3);
  assert.ok(g.xpTotal > xp0, 'the kills paid XP');
  assert.equal(g.goldTotal, gold0, 'the kills paid no gold');
});

test('the gear curve is gentle: upgrades in the tens and hundreds, the top in the low thousands', () => {
  const w = (level: number, tier: number) => E.upgradeCost(0, { level, tier });
  assert.deepEqual([1, 2, 3, 4].map(l => w(l, 1)), [50, 85, 115, 140]);
  for (let i = 0; i < 12; i++) {
    const top = E.upgradeCost(i, { level: 142, tier: E.MAX_TIER });
    assert.ok(top >= 2000 && top <= 3300, `row ${i} top upgrade ${top}`);
    assert.ok(E.tierPrice(i, { level: 1, tier: E.MAX_TIER - 1 }) <= 3000);
  }
  // No level cap (Todd 2026-12-11): Lv 100 is past any lands' plateau (the antipode's Lv ~70 foes + 14).
  assert.ok(E.levelCost(100) < 10_000, 'a hero level past any plateau is still a plain number');
  assert.doesNotMatch(E.format(E.levelCost(100)), /[A-Za-z]/);
  assert.ok(Number.isFinite(E.levelCost(E.MAX_HERO_LEVEL)) && E.levelCost(E.MAX_HERO_LEVEL) < 1e6, 'the engine bound is safe');
});

test('time away at mid game: XP with diminishing returns after 2 h, capped at 8 h; gold is at most two chests', () => {
  const away = (hours: number) => {
    const g = mid();
    // The day-7 party (Lv 35) walks into Lv ~27 lands while away, which the level gap pays nothing for;
    // this is about the taper and the caps, so it is held at Lv 25 (no gap wherever the walk goes).
    for (const h of g.heroes) h.level = 25;
    const gold0 = g.gold, xp0 = g.xpTotal;
    g.stamp = 1e12; g.pending = null;
    E.settleAbsence(g, 1e12 + hours * 3600_000);
    const effective = g.pending?.effective ?? 0, chests = g.pending?.gold ?? 0;
    E.collect(g);
    // Chest gold is what the summary pays; found duplicates sell for a little more on collect.
    return { g, gold: g.gold - gold0, xp: g.xpTotal - xp0, effective, chests };
  };
  const h1 = away(1), h8 = away(8), d3 = away(72);
  const chest = E.chestGold(mid());   // (before the found gear is equipped)
  assert.ok(chest >= 50 && chest <= 400, `a mid-game chest holds ${chest} gold`);
  assert.ok(h1.xp > 0 && h8.xp > h1.xp, `1 h ${h1.xp} XP, 8 h ${h8.xp} XP`);
  assert.equal(h1.effective, 3600);
  assert.ok(Math.abs(h8.effective - 4.4 * 3600) < 1e-6, 'after 2 h each hour counts 0.4: 8 h away is 4.4 h of credit');
  assert.equal(d3.effective, h8.effective, '3 days away is credited like 8 h');
  // (The walk goes on for 3 days, so the party may be fighting a little further out by then: with the
  // 2026-12-10 early-XP floor the day-7 save walks 319K tiles to Lv 7.4 lands, 23 vs 14 XP/min.)
  assert.ok(d3.xp <= h8.xp * 1.75, `3 days (${d3.xp} XP) vs 8 h (${h8.xp} XP)`);
  assert.ok(h1.chests <= 2 * chest && d3.chests <= 2 * chest, `chest gold: 1 h ${h1.chests}, 3 days ${d3.chests} (chest ${chest})`);
  assert.ok(d3.gold < 2000, `3 days away paid ${d3.gold} gold`);
  assert.ok(d3.gold > 0, 'the walk passed a chest or two');
});

test('gold packs are hours of gold income (2026-12-25): a $0.99 Gold Sack is many boss fights, and never less than the same dollar of gems', () => {
  const g = mid();
  const unit = E.goldUnit(g);
  assert.ok(unit >= 150 && unit <= 600, `one mid-game upgrade costs ${unit}`);
  const sack = makeQuote({ game: g }, 'com.tbse.idlefantasy.gold.sack', 0, 'gold', false, 0);
  const chest = makeQuote({ game: g }, 'com.tbse.idlefantasy.gold.chest', 1, 'gold', false, 0);
  const vault = makeQuote({ game: g }, 'com.tbse.idlefantasy.gold.vault', 2, 'gold', false, 0);
  // Todd 2026-12-10: "60 gems for 100 gold is a bad deal, I get that from one boss fight". The old sack was a third of one.
  // Four hours of play (2026-12-25: an hour of gold is an hour of play, 3.6 boss fights' worth), so 14 boss fights.
  assert.ok(sack.gold >= 14 * E.bossGold(g), `sack ${sack.gold} vs a boss fight ${E.bossGold(g)}`);
  assert.ok(chest.gold > 3 * sack.gold && vault.gold > 1.6 * chest.gold, `${sack.gold} / ${chest.gold} / ${vault.gold}`);
  // Per real dollar (a $0.99 Pouch is 80 gems) no gem offer beats the $0.99 Gold Sack.
  for (const o of GOLD_OFFERS) {
    const q = goldOffer({ game: g }, o);
    assert.ok(q.gold / o.gems * 80 <= sack.gold * 1.01, `${o.label}: ${q.gold} for ${o.gems} gems vs sack ${sack.gold}`);
  }
});

test('an old-scale save is rescaled once: same levels and gear, gold and XP on the new curve', () => {
  const g = mid();
  const levels = g.heroes.map(h => h.level), gear = JSON.stringify(g.gear);
  // What this party would have banked before t423u: a few days of the old exponential income.
  const was = Math.min(...g.gear.map((r, i) => E.legacyUpgradeCost(i, r)));
  g.gold = was * 40; g.goldTotal = was * 400;
  g.xp = E.legacyLevelCost(E.xpRefLevel(g)) * 3;
  delete g.econ;
  const back = E.readSave(JSON.stringify(g), g.stamp);
  assert.deepEqual(back.heroes.map(h => h.level), levels);
  assert.equal(JSON.stringify(back.gear), gear);
  assert.equal(back.econ, E.ECON_SCALE);
  const unit = E.goldUnit(back);
  assert.ok(Math.abs(back.gold / unit - 40) < 1, `40 old upgrades of gold are 40 new ones (${back.gold} / ${unit})`);
  assert.ok(Math.abs(back.xp / E.levelCost(E.xpRefLevel(back)) - 3) < 0.05, 'three old levels of XP are three new ones');
  // Only once.
  const again = E.readSave(JSON.stringify(back), back.stamp);
  assert.equal(again.gold, back.gold);
});
