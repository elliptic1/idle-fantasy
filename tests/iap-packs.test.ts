// Progress-scaled IAP packs (iap/packs.ts): scale with progress, about the stated days of income,
// frozen and applied exactly, once per purchase token, within the caps.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import { PRODUCTS, productById } from '../src/iap/catalog';
import { applyQuote, dayIncome, GOLD_UPGRADES, makeQuote, need, packContext, packGrant, TIERS, toCap, type Tier } from '../src/iap/packs';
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
  assert.deepEqual(PRODUCTS.map(p => TIERS[p.pack.tier].days), [0.5, 1, 3, 0.5, 1, 3, 1, 7]);
  assert.equal(PRODUCTS.filter(p => !p.consumable).map(p => p.id).join(), 'com.tbse.idlefantasy.bundle.starter');
});

test('packs scale with progress, in small numbers (t423u): hundreds at the start, low thousands two weeks in', () => {
  const fresh = E.newGame(0, 7);
  const early = packGrant({ game: fresh }, 1);
  const late = packGrant({ game: at(14), threat: E.partyPower(at(14)) + 0.5 }, 1);
  assert.ok(early.xp + early.gold > 100 && early.xp + early.gold < 20_000, `early hero pack ${early.gold} G + ${early.xp} XP`);
  assert.ok(late.gold > 2 * early.gold && late.gold < 3_000 && late.xp < 100_000, `day-14 hero pack ${late.gold} G + ${late.xp} XP`);
  for (const t of [0, 1, 2] as Tier[]) {
    const a = packGrant({ game: at(7) }, t), b = packGrant({ game: at(7) }, (t + 1) as Tier);
    assert.ok(value(b, at(7)) > value(a, at(7)), `tier ${t + 1} is bigger than tier ${t}`);
  }
});

test('a pack is its stated days of XP (its share of them) plus gold counted in gear upgrades (t423u)', () => {
  for (const d of [1, 7]) {
    const g = at(d), unitG = E.goldUnit(g), day = dayIncome(g);
    for (const t of [0, 1, 2, 3] as Tier[]) {
      const s = { game: g }, n = need(s);
      const unit = Math.min(2.5, Math.max(1, value(n, g)));
      const want = TIERS[t].days * TIERS[t].bonus * unit;
      const gold = packGrant(s, t, 'gold'), xp = packGrant(s, t, 'xp');
      assert.ok(Math.abs(gold.gold / unitG - GOLD_UPGRADES[t]) < 0.1 * GOLD_UPGRADES[t] + 0.05, `day ${d} tier ${t}: ${gold.gold} gold is ${GOLD_UPGRADES[t]} upgrades of ${unitG}`);
      const xd = xp.xp / day.xp, room = toCap(g).xp;
      // (No level cap: paid XP stops at the plateau of the lands the party is in (economy.plateauLevel).)
      assert.ok(xd <= want * 1.01 && (xd > 0.6 * want || xp.xp >= 0.95 * room), `day ${d} tier ${t}: XP pack ${xd.toFixed(2)} of ${want.toFixed(2)} days (room ${room})`);
    }
  }
  // A stall (the story threat well above the party) makes the unit bigger, up to 2.5 days.
  const g = at(7);
  // (Compared before the caps: a capped stalled pack can come out below an uncapped calm one.)
  const stall = { game: g, threat: E.partyPower(g) + 1 };
  const calmNeed = value(need({ game: g }), g), stuckNeed = value(need(stall), g), stuck = value(packGrant(stall, 1), g);
  assert.ok(stuckNeed > calmNeed, `stalled need ${stuckNeed.toFixed(2)} days vs ${calmNeed.toFixed(2)}`);
  assert.ok(stuck > 0 && stuck <= 2.5 * TIERS[1].bonus * 1.01, `stalled hero pack ${stuck.toFixed(2)} days`);
  // Leaning: gold-named packs lean gold, XP-named lean XP, at the same total.
  const gold = packGrant({ game: g }, 1, 'gold'), xp = packGrant({ game: g }, 1, 'xp');
  assert.ok(gold.gold > xp.gold && xp.xp > gold.xp);
});

test('grants respect the caps: never more than the party can still use', () => {
  // Near the plateau of the lands here (no hero level cap): XP is capped, the rest goes to gold.
  const g = at(7);
  g.heroes.forEach(h => { h.level = E.plateauLevel(g) - 1; });
  const cap = toCap(g), b = packGrant({ game: g }, 3);
  assert.ok(b.xp <= cap.xp && b.gold <= cap.gold, JSON.stringify({ b, cap }));
  // Fully capped party (levels, jobs, tiers, upgrades): nothing.
  const full = at(7);
  full.heroes.forEach(h => { h.level = E.plateauLevel(full); });
  const c0 = toCap(full);
  assert.ok(packGrant({ game: full }, 3).xp <= c0.xp);
  full.gear.forEach((r, i) => { r.tier = Math.max(r.tier, Math.min(E.MAX_TIER, E.tierCap(full.level))); r.level = E.rowCap(full, i); });
  const c1 = toCap(full);
  assert.equal(c1.gold, 0);
  assert.equal(packGrant({ game: full }, 3).gold, 0);
  // Applying a grant never raises renown or the caps, and spends nothing.
  const s = at(7), lv = s.heroes.map(h => h.level), renown = s.renown;
  const q = makeQuote({ game: s }, 'x', 3, 'mix', true, 0);
  applyQuote(s, q);
  assert.deepEqual(s.heroes.map(h => h.level), lv);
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
  const xp0 = g.xp, gold0 = g.gold;
  await process(s, [purchase('tok-A', id)]);
  assert.equal(granted.length, 1);
  assert.equal(g.xp - xp0, offer.xp);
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
  const xp0 = g.xp, gold0 = g.gold;
  await process(s, [purchase('tok-B', id)]);
  await process(s, [purchase('tok-B', id)]);
  const back = shop(E.readSave(JSON.stringify(g), Date.now()));
  await process(back.s, [purchase('tok-B', id)]);
  assert.equal(granted.length + back.granted.length, 1, 'granted once');
  assert.ok(g.gold > gold0 || g.xp > xp0);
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
