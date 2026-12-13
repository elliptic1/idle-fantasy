// FF-pacing economy re-tune (Todd, 705174a): ~1 classic-FF play hour per idle day, a Town Armory
// that makes old gear stale, rare found gear, and an early-game cap on time away.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';

test('caps: no hero level cap (Todd 2026-12-11; was 12 + 6/renown, max 65), gear level 10 + 12/renown', () => {
  const g = E.newGame(0, 1);
  for (const r of [0, 3, 7, 10, 20]) {
    g.renown = r;
    assert.equal(E.levelCap(g), E.MAX_HERO_LEVEL);
    assert.equal(E.gearCap(g), 10 + 12 * r);
  }
});

test('costs (t423u): gentle level and upgrade curves in the hundreds and low thousands', () => {
  const lc = (l: number) => Math.round((100 + 20 * l + 0.5 * l * l) / 10) * 10;
  for (const l of [1, 5, 12, 13, 30, 60]) assert.equal(E.levelCost(l), lc(l));
  assert.equal(E.levelCost(1), 120, 'the first level is quick');
  const uc = (i: number, lvl: number, tier: number) => Math.round([50, 45, 55][i % 3] * lvl ** 0.75 * (1 + 0.05 * (tier - 1)) / 5) * 5;
  for (const [i, lvl, tier] of [[0, 1, 1], [1, 7, 2], [2, 20, 5], [5, 90, 8]]) assert.equal(E.upgradeCost(i, { level: lvl, tier }), uc(i, lvl, tier));
  for (let l = 1; l < 80; l++) assert.ok(E.levelCost(l + 1) > E.levelCost(l), `levelCost rises at ${l}`);
});

test('Armory tiers: a gentle ladder, weapon > armor > trinket, keeps the level, sold only by armories visited (t381u)', () => {
  // t423u: a gentle ladder, 200 gold for the first tier up to about 2,400 for the last.
  for (let t = 1; t < 8; t++) {
    assert.equal(E.tierPrice(0, { level: 1, tier: t }), Math.round(200 * t ** 1.2 / 10) * 10);
    if (t > 1) assert.ok(E.tierPrice(0, { level: 1, tier: t }) > E.tierPrice(0, { level: 1, tier: t - 1 }), `rises to tier ${t}`);
  }
  assert.ok(E.tierPrice(0, { level: 1, tier: 7 }) <= 2500);
  assert.equal(E.tierPrice(1, { level: 1, tier: 1 }), 160);
  assert.equal(E.tierPrice(2, { level: 1, tier: 1 }), 120);
  const g = E.newGame(0, 2);
  g.gold = 1e12;
  g.level = 0;
  assert.equal(E.tierCap(0), 1);
  assert.ok(!E.armoryHas(g, 0) && !E.buyTier(g, 0), 'nothing in stock at the start');
  g.level = 4;   // strong lands, but no armory walked into yet: still nothing
  assert.ok(!E.armoryHas(g, 0));
  E.armoryState(g).visited = 4;
  g.gear[0].level = 17;
  const gold = g.gold;
  assert.ok(E.buyTier(g, 0));
  assert.deepEqual(g.gear[0], { level: 17, tier: 2 }, 'tier +1, level kept');
  assert.equal(gold - g.gold, 200);
  while (E.buyTier(g, 0));
  assert.equal(g.gear[0].tier, 4, 'stops at the best armory visited');
  // At armory N's counter a row jumps straight to Tier N, paying every step.
  const row = { ...g.gear[1] }, cost = E.tierCost(1, row, 6), g1 = g.gold;
  assert.ok(E.buyAt(g, 1, 6));
  assert.equal(g1 - g.gold, cost);
  assert.deepEqual(g.gear[1], { level: row.level, tier: 6 });
  assert.ok(!E.buyAt(g, 1, 5), 'never a step down');
  E.armoryState(g).visited = 8;
  while (E.buyTier(g, 0));
  assert.equal(g.gear[0].tier, E.MAX_TIER);
  g.gold = 0;
  assert.ok(!E.canBuyTier(g, 3));
  assert.equal(E.buyTiers(g), 0);
});

test('lootTier: 3% cap+1, 10% cap, 32% cap-1, 55% cap-2 (within 2%), clamped to 1..8', () => {
  const region = 4, cap = E.tierCap(region);
  assert.ok(cap >= 3 && cap <= 7, 'a region without clamping');
  const n = 20000, hist = new Map<number, number>();
  let x = 12345;
  for (let k = 0; k < n; k++) {
    x = (Math.imul(x ^ (x >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0;
    const t = E.lootTier(region, x);
    hist.set(t - cap, (hist.get(t - cap) ?? 0) + 1);
  }
  const share = (d: number) => (hist.get(d) ?? 0) / n;
  assert.ok(Math.abs(share(1) - 0.03) < 0.02, `cap+1 ${share(1)}`);
  assert.ok(Math.abs(share(0) - 0.10) < 0.02, `cap ${share(0)}`);
  assert.ok(Math.abs(share(-1) - 0.32) < 0.02, `cap-1 ${share(-1)}`);
  assert.ok(Math.abs(share(-2) - 0.55) < 0.02, `cap-2 ${share(-2)}`);
  for (let r = 0; r < 100; r++) {
    const lo = E.lootTier(0, r), hi = E.lootTier(60, r);
    assert.ok(lo >= 1 && lo <= 8 && hi >= 1 && hi <= 8);
  }
});

test('offline (t423u): 10 days away pays the same as one (8 h of credit); early game caps at 4 effective hours', () => {
  const H = 3600, day = 86_400_000;
  const pay = (renown: number, ms: number) => {
    const g = E.newGame(0, 9);
    g.renown = renown;
    g.heroes.forEach(h => { h.level = 3; });   // at the start area's level: no level gap
    E.settleAbsence(g, ms);
    return g.pending!;
  };
  const one = pay(4, day), ten = pay(4, 10 * day);
  assert.equal(ten.effective, one.effective);
  assert.equal(one.effective, E.MAX_EFFECTIVE_HOURS * H);
  assert.ok(Math.abs(ten.xp / one.xp - 1) < 0.05, `ratio ${ten.xp / one.xp}`);
  assert.ok(ten.gold <= E.OFFLINE_CHESTS * E.chestGold(E.newGame(0, 9)) * 2, `gold ${ten.gold}: at most two chests`);
  const early = pay(2, day);
  assert.equal(early.effective, E.EARLY_MAX_HOURS * H);
  assert.ok(early.capped, 'the early cap is shown as a limit');
  assert.equal(pay(2, 2 * H * 1000).effective, 2 * H, 'short absences are not affected');
  assert.ok(E.ACTIVE_BONUS > 1, 'live play beats idle per minute');
});

test('drops: battle gear 0.75% + 0.5% per loot perk, chests 1 in 12, site chests 1 in SITE_GEAR (world.ts)', async () => {
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('../src/world.ts', import.meta.url), 'utf8');
  assert.match(src, /% 1000 < 10 \* \(0\.75 \+ 0\.5 \* perk\(g, 2\)\)/);
  assert.match(src, /hash\(g\.seed, g\.chests, 5\) % \(site \? SITE_GEAR : 12\) === 0/);
});

test('afford (t381u): Armory tiers never badge the Gear tab (they are bought in the armory towns)', async () => {
  const { affordable, badgeText } = await import('../src/afford');
  const g = E.newGame(0, 3);
  g.level = 4; g.gold = 1e9;
  E.armoryState(g).visited = 8;
  g.gear.forEach((r, i) => { r.level = E.rowCap(g, i); });   // no upgrades possible
  assert.equal(affordable(g).gear, 0);
  assert.equal(badgeText('gear', affordable(g)), null);
});
