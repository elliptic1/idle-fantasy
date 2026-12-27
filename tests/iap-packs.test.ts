// Progress-scaled IAP packs (iap/packs.ts): scale with progress, about the stated days of income,
// frozen and applied exactly, once per purchase token, within the caps.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import { PRODUCTS, productById } from '../src/iap/catalog';
import { applyQuote, dayIncome, GOLD_HOURS, goldHour, makeQuote, need, packContext, packGrant, TIERS, toCap, type Tier } from '../src/iap/packs';
import { Shop, type NativePurchase } from '../src/iap/billing';
import { simulate } from '../tools/progress';

const { saves } = simulate(7, 14, [1, 7, 14]);
const at = (d: number) => structuredClone(saves.get(d)!);
const value = (b: { xp: number; gold: number }, g: E.Game) => { const d = dayIncome(g); return b.xp / d.xp + b.gold / d.gold; };

test('the existing product ids are unchanged and each maps to a pack tier', () => {
  assert.deepEqual(PRODUCTS.map(p => p.id), [
    'com.tbse.idlefantasy.gold.sack', 'com.tbse.idlefantasy.gold.chest', 'com.tbse.idlefantasy.gold.vault',
    'com.tbse.idlefantasy.xp.scroll', 'com.tbse.idlefantasy.xp.tome', 'com.tbse.idlefantasy.xp.grimoire',
    'com.tbse.idlefantasy.timeskip.4h', 'com.tbse.idlefantasy.bundle.starter',
  ]);
  assert.deepEqual(PRODUCTS.map(p => TIERS[p.pack.tier].days), [0.5, 1.5, 3, 0.5, 1.5, 3, 1.5, 7]);
  assert.equal(PRODUCTS.filter(p => !p.consumable).map(p => p.id).join(), 'com.tbse.idlefantasy.bundle.starter');
});

test('packs scale with progress: hours of the party\'s gold income and days of its XP, early and two weeks in', () => {
  const fresh = E.newGame(0, 7);
  const early = packGrant({ game: fresh }, 1);
  const late = packGrant({ game: at(14), threat: E.partyPower(at(14)) + 0.5 }, 1);
  assert.ok(early.xp + early.gold > 100 && early.xp + early.gold < 20_000, `early hero pack ${early.gold} G + ${early.xp} XP`);
  assert.ok(late.gold > 2 * early.gold && late.gold < 500_000 && late.xp < 200_000, `day-14 hero pack ${late.gold} G + ${late.xp} XP`);
  for (const t of [0, 1, 2] as Tier[]) {
    const a = packGrant({ game: at(7) }, t), b = packGrant({ game: at(7) }, (t + 1) as Tier);
    assert.ok(value(b, at(7)) > value(a, at(7)), `tier ${t + 1} is bigger than tier ${t}`);
  }
});

test('an XP pack is its stated days of XP, a gold pack its stated hours of gold income, a mix half of each', () => {
  for (const d of [1, 7]) {
    const g = at(d), hour = goldHour(g), day = dayIncome(g);
    g.gold = 0;
    for (const t of [0, 1, 2, 3] as Tier[]) {
      const s = { game: g }, n = need(s);
      const unit = Math.min(2.5, Math.max(1, value(n, g)));
      const want = TIERS[t].days * TIERS[t].bonus * unit;
      const gold = packGrant(s, t, 'gold'), xp = packGrant(s, t, 'xp'), mix = packGrant(s, t, 'mix');
      const hours = Math.min(GOLD_HOURS[t], toCap(g).gold / hour);
      assert.ok(Math.abs(gold.gold / hour - hours) < 0.01 * hours + 0.05, `day ${d} tier ${t}: ${gold.gold} gold is ${hours.toFixed(1)} hours of ${hour.toFixed(0)}`);
      if (hours === GOLD_HOURS[t]) assert.equal(gold.xp, 0, 'a gold pack the Armory can use is all gold');
      const xd = xp.xp / day.xp;
      // A sold product: always its full stated XP (no level cap, no plateau limit; Todd 2026-12-11).
      assert.ok(xd > 0.98 * want && xd <= want * 1.01, `day ${d} tier ${t}: XP pack ${xd.toFixed(2)} of ${want.toFixed(2)} days`);
      assert.ok(xp.gold > 0 && xp.gold < 0.05 * GOLD_HOURS[t] * hour, `day ${d} tier ${t}: an XP pack carries a little gold (${xp.gold})`);
      // A mix is half the XP pack and half the gold pack (one pack's worth): never more XP than the XP pack, nor more gold than the gold pack.
      const half = 0.5 * GOLD_HOURS[t] * hour;
      assert.ok(mix.xp >= 0.49 * xp.xp && mix.xp <= xp.xp, `day ${d} tier ${t}: mix ${mix.xp} XP vs the XP pack's ${xp.xp}`);
      assert.ok(mix.gold >= 0.99 * Math.min(half, toCap(g).gold) - 5 && mix.gold <= 1.01 * half + 5 && mix.gold <= gold.gold, `day ${d} tier ${t}: mix ${mix.gold} G vs half of ${GOLD_HOURS[t]} h`);
    }
  }
  // A stall (the story threat well above the party) makes the unit bigger, up to 2.5 days.
  const g = at(7);
  // (Compared before the caps: a capped stalled pack can come out below an uncapped calm one.)
  const stall = { game: g, threat: E.partyPower(g) + 1 };
  const calmNeed = value(need({ game: g }), g), stuckNeed = value(need(stall), g), stuck = packGrant(stall, 1, 'xp').xp / dayIncome(g).xp;
  assert.ok(stuckNeed > calmNeed, `stalled need ${stuckNeed.toFixed(2)} days vs ${calmNeed.toFixed(2)}`);
  assert.ok(stuck > 0 && stuck <= 2.5 * TIERS[1].days * TIERS[1].bonus * 1.01, `stalled XP Tome ${stuck.toFixed(2)} days`);
  // Leaning: gold-named packs lean gold, XP-named lean XP, at the same total.
  const gold = packGrant({ game: g }, 1, 'gold'), xp = packGrant({ game: g }, 1, 'xp');
  assert.ok(gold.gold > xp.gold && xp.xp > gold.xp);
});

test('gold respects the caps; XP is never cut (packs always grant their full stated XP)', () => {
  // Past the plateau of the lands here (no hero level cap): XP is still paid in full.
  const g = at(7);
  g.heroes.forEach(h => { h.level = E.plateauLevel(g) + 3; });
  const cap = toCap(g), b = packGrant({ game: g }, 3);
  assert.ok(b.xp > 0 && b.gold <= cap.gold, JSON.stringify({ b, cap }));
  const full = at(7);
  full.heroes.forEach(h => { h.level = E.plateauLevel(full); });
  assert.ok(packGrant({ game: full }, 3).xp > 0, 'at the plateau the XP is still there');
  full.gear.forEach((r, i) => { r.tier = Math.max(r.tier, Math.min(E.MAX_TIER, E.tierCap(full.level))); r.level = E.rowCap(full, i); });
  const c1 = toCap(full);
  assert.equal(c1.gold, 0);
  assert.equal(packGrant({ game: full }, 3).gold, 0);
  // Gold the Armory cannot use is paid as XP at the same price: a gold pack at the caps is the XP pack of its size.
  const asXp = packGrant({ game: full }, 2, 'gold').xp, xpPack = packGrant({ game: full }, 2, 'xp').xp;
  assert.ok(asXp > 0.97 * xpPack && asXp <= xpPack, `${asXp} vs the XP pack's ${xpPack}`);
  // Gold already on hand counts: with the Armory's whole room banked, a gold pack is all XP too.
  const rich = at(7);
  rich.gold = toCap(rich).gold;
  assert.equal(packGrant({ game: rich }, 0, 'gold').gold, 0);
  assert.ok(packGrant({ game: rich }, 0, 'gold').xp > 0);
  // Applying a grant never raises renown or the caps; its XP levels the heroes (Todd 2026-12-27).
  const s = at(7), lv = s.heroes.map(h => h.level), renown = s.renown;
  const q = makeQuote({ game: s }, 'x', 3, 'mix', true, 0);
  applyQuote(s, q);
  assert.ok(s.heroes.every((h, i) => h.level > lv[i]), 'the pack\'s XP levels every hero');
  assert.equal(s.renown, renown);
  if (q.gear) assert.ok(q.gear.tier < E.tierCap(s.level) || q.gear.tier === 1, 'gear item a tier under the cap');
});

// ---- the purchase flow (Shop with the native plugin unavailable: Node) ------------------------
function shop(g: E.Game) {
  const granted: E.PurchaseGrant[] = [];
  const s = new Shop(g, {
    granted: (_p, r) => granted.push(r), pending: () => {}, canceled: () => {}, error: () => {}, changed: () => {},
    save: () => true,
    quote: p => makeQuote({ game: g }, p.id, p.pack.tier, p.pack.lean, !!p.pack.gear, 0),
  });
  // Pretend Play is connected so buy() runs (the native call itself fails harmlessly in Node).
  (s as unknown as { state: string }).state = 'ready';
  return { s, granted };
}
const purchase = (token: string, id: string): NativePurchase => ({ token, orderId: 'GPA.1', productIds: [id], state: 'purchased', acknowledged: false, quantity: 1, purchaseTime: 0 });
const process = (s: Shop, list: NativePurchase[]) => (s as unknown as { process: (l: NativePurchase[], snap: boolean) => Promise<void> }).process(list, false);

test('the amount frozen when the shop opened is applied exactly, even if the party changed since', async () => {
  const g = at(7);
  const { s, granted } = shop(g);
  const id = 'com.tbse.idlefantasy.xp.tome', p = productById(id)!;
  const ctx = packContext({ game: g });
  const offer = makeQuote({ game: g }, id, p.pack.tier, p.pack.lean, false, 123, ctx);
  s.setOffers([offer]);
  await s.buy(id);
  assert.deepEqual(g.iap.quotes?.[id], offer, 'frozen into the save before Play opens');
  // The party changes a lot before Play confirms.
  g.heroes.forEach(h => { h.level += 5; });
  g.renown += 1;
  const xp0 = g.xpTotal, gold0 = g.gold;
  await process(s, [purchase('tok-A', id)]);
  assert.equal(granted.length, 1);
  assert.equal(g.xpTotal - xp0, offer.xp);
  assert.equal(g.gold - gold0, offer.gold);
  assert.equal(g.iap.quotes?.[id], undefined, 'the frozen offer is used up');
  // The frozen offer survives a reload (a purchase confirmed after a restart).
  const h = at(7);
  const sh = shop(h);
  sh.s.setOffers([offer]);
  await sh.s.buy(id);
  const back = E.readSave(JSON.stringify(h), Date.now());
  assert.deepEqual(back.iap.quotes?.[id], offer);
});

test('no double grant on token replay; a purchase without a frozen offer gets a fresh quote once', async () => {
  const g = at(7);
  const { s, granted } = shop(g);
  const id = 'com.tbse.idlefantasy.gold.vault';
  const xp0 = g.xpTotal, gold0 = g.gold;
  await process(s, [purchase('tok-B', id)]);
  await process(s, [purchase('tok-B', id)]);
  const back = shop(E.readSave(JSON.stringify(g), Date.now()));
  await process(back.s, [purchase('tok-B', id)]);
  assert.equal(granted.length + back.granted.length, 1, 'granted once');
  assert.ok(g.gold > gold0 || g.xpTotal > xp0);
  // The one-time bundle grants once and shows as owned.
  await process(s, [purchase('tok-C', 'com.tbse.idlefantasy.bundle.starter')]);
  await process(s, [purchase('tok-C', 'com.tbse.idlefantasy.bundle.starter')]);
  assert.equal(granted.length, 2);
  assert.ok(g.iap.owned.includes('com.tbse.idlefantasy.bundle.starter'));
});

test('quotes in a damaged save are dropped, valid ones kept', () => {
  const g = E.newGame(0, 7);
  (g.iap as Record<string, unknown>).quotes = {
    'com.tbse.idlefantasy.gold.sack': { id: 'com.tbse.idlefantasy.gold.sack', xp: 10, gold: 20, at: 1, gear: { slot: 3, tier: 2 } },
    bad: { id: 'bad', xp: -1, gold: 'x', at: 0 },
    mismatch: { id: 'other', xp: 1, gold: 1, at: 0 },
  };
  const back = E.readSave(JSON.stringify(g), 0);
  assert.deepEqual(Object.keys(back.iap.quotes ?? {}), ['com.tbse.idlefantasy.gold.sack']);
  assert.deepEqual(back.iap.quotes!['com.tbse.idlefantasy.gold.sack'].gear, { slot: 3, tier: 2 });
});
