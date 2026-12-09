// t378u: Purple Gems, the premium middle currency. Real money buys gems; gems pay for warps, a gem ->
// gold exchange, Haste, Rally and outfit dyes. Fights and quests pay gold only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import * as G from '../src/gems';
import { ALL_PRODUCT_IDS, GEM_PRODUCTS, PRODUCTS, gemProductById } from '../src/iap/catalog';
import { exchangeGold, makeQuote, packContext } from '../src/iap/packs';
import { Shop, type NativePurchase } from '../src/iap/billing';

/** A save from before t423u (no gem block yet): new games now start with STARTER_GEMS already paid. */
const oldSave = (now: number, seed: number) => { const g = E.newGame(now, seed); delete g.gems; return g; };
import { daysFor, IDLE_PACE } from '../src/bigworld/travel';

test('gem pack ids are new, final and separate from the 8 existing products', () => {
  assert.deepEqual(GEM_PRODUCTS.map(p => [p.id, p.gems, p.placeholderUsd]), [
    ['com.tbse.idlefantasy.gems.80', 80, '$0.99'], ['com.tbse.idlefantasy.gems.450', 450, '$4.99'],
    ['com.tbse.idlefantasy.gems.1000', 1000, '$9.99'], ['com.tbse.idlefantasy.gems.2200', 2200, '$19.99'],
  ]);
  assert.equal(PRODUCTS.length, 8);
  assert.equal(new Set(ALL_PRODUCT_IDS).size, 12);
  assert.ok(GEM_PRODUCTS.every(p => p.consumable && !PRODUCTS.some(q => q.id === p.id)));
});

test('save: gems are repaired on load (missing, damaged, clamped) and kept across a reload', () => {
  assert.deepEqual(G.sanitizeGems(undefined), { n: 0 });
  assert.deepEqual(G.sanitizeGems({ n: -5, bosses: [2, 2, 'x', 1], dyes: [9, 1], owned: [3, -1], boost: NaN }),
    { n: 0, bosses: [1, 2], dyes: [null, 1, null, null], owned: [3, 0, 0, 0] });
  assert.equal(G.sanitizeGems({ n: 1e12 }).n, G.GEM_MAX);
  // An older (1.1.1) save has no gems: it loads with 0.
  const g = E.newGame(Date.now(), 7);
  delete (g as { gems?: unknown }).gems;
  const back = E.readSave(JSON.stringify(g), Date.now());
  assert.deepEqual(back.gems, { n: 0 });
  assert.equal(back.version, 4, 'additive: still version 4');
  G.earnGems(back, 42); G.setDye(back, 1, null);
  const again = E.readSave(JSON.stringify(back), Date.now());
  assert.equal(again.gems!.n, 42);
});

test('earning and spending: never negative, a short spend changes nothing', () => {
  const g = oldSave(0, 1);
  G.earnGems(g, 10.9); G.earnGems(g, -4);
  assert.equal(G.gemCount(g), 10);
  assert.equal(G.spendGems(g, 11), false);
  assert.equal(G.gemCount(g), 10);
  assert.equal(G.spendGems(g, 10), true);
  assert.equal(G.gemCount(g), 0);
});

test('starter grant once when warping unlocks; one gem per chapter boss, once each', () => {
  const g = oldSave(0, 1);
  assert.equal(G.grantStarter(g, false), false);
  assert.equal(G.gemCount(g), 0);
  assert.equal(G.grantStarter(g, true), true);
  assert.equal(G.grantStarter(g, true), false);
  assert.equal(G.gemCount(g), G.STARTER_GEMS);
  assert.equal(G.grantBossGem(g, 3), true);
  assert.equal(G.grantBossGem(g, 3), false);
  assert.equal(G.grantBossGem(g, 4), true);
  assert.equal(G.gemCount(g), G.STARTER_GEMS + 2);
  // Survives a reload (no second starter grant).
  const back = E.readSave(JSON.stringify(g), Date.now());
  assert.equal(G.grantStarter(back, true), false);
  assert.equal(G.grantBossGem(back, 3), false);
});

test('warp cost tiers by walking time saved: 3 / 6 / 10 / 15 gems', () => {
  const tiles = (days: number) => days * 86400 * IDLE_PACE;
  assert.equal(daysFor(tiles(2)), 2, 'same day measure as travel.ts');
  assert.equal(G.warpGems(0), 3);
  assert.equal(G.warpGems(tiles(0.5)), 3);
  assert.equal(G.warpGems(tiles(2)), 6);
  assert.equal(G.warpGems(tiles(5)), 10);
  assert.equal(G.warpGems(tiles(30)), 15);
  let prev = 0;
  for (let d = 0; d < 40; d += 0.25) { const c = G.warpGems(tiles(d)); assert.ok(c >= prev); prev = c; }
});

test('Haste: an hour of 2x, extends a running one; away time pays 2x for the covered part only', () => {
  const g = oldSave(0, 1);
  const now = 1_000_000_000;
  assert.equal(G.buyHaste(g, now), false, 'needs gems');
  G.earnGems(g, 100);
  assert.equal(G.buyHaste(g, now), true);
  assert.equal(G.hasteMult(g, now + 10 * 60_000), 2);
  assert.equal(G.hasteMult(g, now + 61 * 60_000), 1);
  G.buyHaste(g, now + 30 * 60_000);
  assert.equal(G.hasteLeft(g, now + 30 * 60_000), 90 * 60_000, 'stacks by an hour');
  assert.equal(G.gemCount(g), 100 - 2 * G.HASTE.gems);
  assert.equal(G.hasteShare(g, now, now + 4 * 3600_000), 0.5, 'two stacked hours cover half of four');
  // Away rewards: the same absence with and without Haste.
  const base = E.newGame(now, 7);
  base.heroes.forEach(h => { h.level = 10; });
  const plain = structuredClone(base), hasted = structuredClone(base);
  G.earnGems(hasted, 30); G.buyHaste(hasted, now);
  E.settleAbsence(plain, now + 3600_000);
  E.settleAbsence(hasted, now + 3600_000);
  assert.ok(plain.pending && hasted.pending);
  const r = hasted.pending!.xp / plain.pending!.xp;
  assert.ok(r > 1.95 && r <= 2.01, `xp ratio ${r}`);
});

test('gem -> gold exchange is sized in upgrades (t423u): one upgrade is about twice half of one, 0 at the caps', () => {
  const early = oldSave(0, 7);
  const late = oldSave(0, 7);
  late.heroes.forEach(h => { h.level = 40; }); late.renown = 6; late.level = 30; late.gear.forEach(r => { r.level = 60; r.tier = 4; });
  const e0 = exchangeGold({ game: early }, 0), e1 = exchangeGold({ game: early }, 1);
  const l0 = exchangeGold({ game: late }, 0);
  assert.ok(e0 > 0 && e1 > e0 * 1.8 && e1 < e0 * 2.6, `half ${e0} day ${e1}`);
  assert.ok(l0 > e0 * 5 && l0 < 2000, `late ${l0} vs early ${e0}`);
  const ctx = packContext({ game: early });
  assert.equal(exchangeGold({ game: early }, 0, { ...ctx, cap: { xp: ctx.cap.xp, gold: 0 } }), 0);
});

// ---- the purchase flow (Node: the native plugin is unavailable) --------------------------------
function shopFor(g: E.Game, ok = () => true) {
  const gems: number[] = [];
  const s = new Shop(g, {
    granted: () => {}, pending: () => {}, canceled: () => {}, error: () => {}, changed: () => {},
    save: ok, quote: p => makeQuote({ game: g }, p.id, p.pack.tier, p.pack.lean, !!p.pack.gear, 0),
    gems: (_p, n) => gems.push(n),
  });
  (s as unknown as { state: string }).state = 'ready';
  return { s, gems };
}
const buy = (token: string, id: string, state: NativePurchase['state'] = 'purchased'): NativePurchase => ({ token, orderId: 'GPA.9', productIds: [id], state, acknowledged: false, quantity: 1, purchaseTime: 0 });
const run = (s: Shop, l: NativePurchase[], snap = false) => (s as unknown as { process: (l: NativePurchase[], snap: boolean) => Promise<void> }).process(l, snap);

test('gem packs grant exactly once per purchase token (replay, restore snapshot, reload)', async () => {
  const g = E.readSave(null, Date.now()); delete g.gems;
  const { s, gems } = shopFor(g);
  const id = 'com.tbse.idlefantasy.gems.450';
  await run(s, [buy('gem-tok-1', id, 'pending')]);
  assert.equal(G.gemCount(g), 0, 'pending grants nothing');
  assert.ok(s.pendingIds.has(id));
  await run(s, [buy('gem-tok-1', id)]);
  await run(s, [buy('gem-tok-1', id)]);
  await run(s, [buy('gem-tok-1', id)], true);
  assert.equal(G.gemCount(g), 450);
  assert.deepEqual(gems, [450]);
  assert.ok(!s.pendingIds.has(id));
  const back = E.readSave(JSON.stringify(g), Date.now());
  const again = shopFor(back);
  await run(again.s, [buy('gem-tok-1', id), buy('gem-tok-2', 'com.tbse.idlefantasy.gems.80')], true);
  assert.equal(G.gemCount(back), 530, 'only the new token pays');
  assert.ok(gemProductById(id));
});

test('a gem grant that cannot be saved is rolled back and paid on the retry', async () => {
  const g = E.readSave(null, Date.now()); delete g.gems;
  let can = false;
  const { s } = shopFor(g, () => can);
  await run(s, [buy('gem-tok-9', 'com.tbse.idlefantasy.gems.80')]);
  assert.equal(G.gemCount(g), 0);
  assert.ok(!g.iap.granted.includes('gem-tok-9'));
  can = true;
  await run(s, [buy('gem-tok-9', 'com.tbse.idlefantasy.gems.80')]);
  assert.equal(G.gemCount(g), 80);
});

test('existing packs still go through the frozen-quote path untouched', async () => {
  const g = E.readSave(null, Date.now()); delete g.gems;
  const { s } = shopFor(g);
  const gold0 = g.gold, xp0 = g.xp;
  await run(s, [buy('pack-tok', 'com.tbse.idlefantasy.gold.sack')]);
  assert.ok(g.gold > gold0 || g.xp > xp0);
  assert.equal(G.gemCount(g), 0, 'packs never pay gems');
});

test('dyes: bought once per hero, worn for free after; own colours are free', () => {
  const g = oldSave(0, 1);
  assert.equal(G.setDye(g, 0, 2), false, 'needs gems');
  G.earnGems(g, 50);
  assert.equal(G.setDye(g, 0, 2), true);
  assert.equal(G.gemCount(g), 50 - G.DYE_GEMS);
  assert.equal(G.dyeOf(g, 0), 2);
  assert.equal(G.setDye(g, 0, null), true);
  assert.equal(G.setDye(g, 0, 2), true, 'already owned');
  assert.equal(G.gemCount(g), 50 - G.DYE_GEMS);
  assert.equal(G.ownsDye(g, 1, 2), false, 'per hero');
  assert.equal(G.setDye(g, 0, 99), false);
  assert.equal(G.setDye(g, 7, 1), false);
});
