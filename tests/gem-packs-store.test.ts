// 2026-12-10 (Todd: "Why aren't the gem packs in the store yet?"): the gem pack ids are not created in
// Play Console yet and the .debug app is not on Play, so Play returned no products and every pack
// was a disabled "Not yet". Debug builds now get a DEV test purchase; release builds always show the
// packs with their catalog price and the reason they cannot be bought, or Play's price to buy.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { GEM_PRODUCTS, ALL_PRODUCT_IDS } from '../src/iap/catalog';
import { DEV_BUY_LABEL, DEV_CONFIRM_LINE, devConfirmView, gemPackView, isDevApp, packUnavailableMessage, type PackStoreState } from '../src/iap/gempacks';
import { Shop } from '../src/iap/billing';
import { gemCount } from '../src/gems';

const pouch = GEM_PRODUCTS[0];
const states: PackStoreState[] = ['web', 'connecting', 'ready', 'unavailable'];

test('gem packs: four products with fixed ids, all queried from Play', () => {
  assert.deepEqual(GEM_PRODUCTS.map(p => p.id), ['com.tbse.idlefantasy.gems.80', 'com.tbse.idlefantasy.gems.450', 'com.tbse.idlefantasy.gems.1000', 'com.tbse.idlefantasy.gems.2200']);
  for (const p of GEM_PRODUCTS) assert.ok(ALL_PRODUCT_IDS.includes(p.id));
});

test('dev app detection: only the .debug app id, never the Play app', () => {
  assert.equal(isDevApp('com.tbse.idlefantasy.debug'), true);
  assert.equal(isDevApp('com.tbse.idlefantasy'), false);
  assert.equal(isDevApp(''), false);
  assert.equal(isDevApp(undefined), false);
  assert.equal(isDevApp('com.tbse.idlefantasy.debugger'), false);
});

test('debug build: every pack offers a DEV test purchase at its catalog price whatever Play says', () => {
  for (const state of states) for (const p of GEM_PRODUCTS) {
    const v = gemPackView(p, { state, pending: false, dev: true });
    assert.equal(v.action, 'dev', state);
    assert.equal(v.label, `${DEV_BUY_LABEL} · ${p.placeholderUsd}`);
    assert.match(v.note!, /no charge/);
  }
  // A real Play listing still wins (a debug build that Play does list buys for real).
  assert.deepEqual(gemPackView(pouch, { state: 'ready', price: '€1.09', pending: false, dev: true }), { label: '€1.09', action: 'buy', note: null });
});

test('release build: never a DEV purchase; Play price buys, otherwise catalog price and the reason', () => {
  assert.deepEqual(gemPackView(pouch, { state: 'ready', price: '$0.99', pending: false, dev: false }), { label: '$0.99', action: 'buy', note: null });
  const why = (state: PackStoreState) => gemPackView(pouch, { state, pending: false, dev: false });
  for (const s of states) {
    const v = why(s);
    assert.equal(v.action, 'none', s);
    assert.equal(v.label, '$0.99', 'the catalog price is shown, not hidden');
    assert.ok(v.note && !/DEV/.test(v.note + v.label), s);
  }
  assert.match(why('unavailable').note!, /Google Play is not available right now/);
  assert.match(why('ready').note!, /Coming soon to Google Play/);
  assert.match(why('connecting').note!, /Connecting/);
  assert.match(why('web').note!, /Android app/);
  assert.equal(gemPackView(pouch, { state: 'ready', price: '$0.99', pending: true, dev: false }).label, 'Pending');
});

test('DEV test purchase grants the gems only when the shop is in dev mode', () => {
  const game = { gems: { n: 3 }, iap: { owned: [], granted: [] } } as never;
  let saved = 0, granted = 0;
  const shop = new Shop(game, { save: () => (saved++, true), gems: () => { granted++; } } as never);
  assert.equal(shop.dev, false, 'off by default (release)');
  assert.equal(shop.devGrantGems(pouch.id), false);
  assert.equal(gemCount(game), 3, 'nothing granted outside dev');
  shop.dev = true;
  assert.equal(shop.devGrantGems(pouch.id), true);
  assert.equal(gemCount(game), 83);
  assert.equal(saved, 1); assert.equal(granted, 1);
  assert.equal(shop.devGrantGems('com.tbse.idlefantasy.gold.sack'), false, 'gem packs only');
});

test('main.ts: dev mode only from the .debug app id or the dev server; rows use gemPackView; Hurry lands on the packs', () => {
  const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
  assert.match(main, /if \(import\.meta\.env\.DEV\) shop\.dev = true;/);
  assert.match(main, /App\.getInfo\(\)\.then\(i => \{ shop\.dev = isDevApp\(i\.id\);/);
  assert.equal((main.match(/shop\.dev = /g) ?? []).length, 2, 'set nowhere else');
  const row = main.slice(main.indexOf('function gemPackRow('), main.indexOf('function showDevGemConfirm('));
  assert.match(row, /gemPackView\(p, \{ state: shop\.state, price: shop\.prices\.get\(p\.id\), pending: shop\.pendingIds\.has\(p\.id\), dev: shop\.dev \}\)/);
  assert.match(row, /showDevGemConfirm\(p\)/, 'a DEV tap asks first');
  assert.doesNotMatch(row, /devGrantGems/, 'never grants straight from the row');
  assert.doesNotMatch(row, /b\.disabled = /, 'no dead buttons: an unbuyable pack explains itself');
  assert.match(row, /packUnavailableMessage\(p, /);
  assert.doesNotMatch(row, /'Not yet'/);
  const gems = main.slice(main.indexOf('function showGems('), main.indexOf('function gemPackRow('));
  assert.ok(gems.indexOf('HURRY_GET_GEMS.anchor') < gems.indexOf('for (const p of GEM_PRODUCTS) content.append(gemPackRow(p))'), 'the Hurry anchor sits right above the packs');
});

// 2026-12-10 20:13 (Todd: "I still can't buy gems."): confirm sheet for DEV purchases; release never silent.
test('DEV confirm sheet: says dev build, test purchase, no charge; names the pack and its gems', () => {
  assert.equal(DEV_CONFIRM_LINE, 'Dev build - test purchase, no charge');
  for (const p of GEM_PRODUCTS) {
    const v = devConfirmView(p);
    assert.equal(v.line, DEV_CONFIRM_LINE);
    assert.match(v.detail, new RegExp(p.name));
    assert.match(v.detail, new RegExp(`\\+${p.gems.toLocaleString('en-US')} Purple Gems`));
    assert.match(v.confirm, /no charge/);
    assert.equal(v.cancel, 'Cancel');
  }
});

test('main.ts: the confirm sheet grants only on confirm, only in dev mode, then returns to the packs', () => {
  const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
  const fn = main.slice(main.indexOf('function showDevGemConfirm('), main.indexOf('function spendRow('));
  assert.match(fn, /if \(!shop\.dev\) return;/);
  assert.match(fn, /const ok = button\(v\.confirm, [^,]+, \(\) => \{\s*if \(shop\.devGrantGems\(p\.id\)\) openGemPacks\(\);/);
  assert.match(fn, /const cancel = button\(v\.cancel, [^,]+, \(\) => \{ sfx\('select'\); openGemPacks\(\); \}\)/);
  assert.equal((main.match(/devGrantGems\(/g) ?? []).length, 1, 'the confirm button is the only caller');
});

test('DEV grant persists: a failed save rolls the gems back and reports it', () => {
  const game = { gems: { n: 5 }, iap: { owned: [], granted: [] } } as never;
  const errors: string[] = [];
  const shop = new Shop(game, { save: () => false, error: (m: string) => errors.push(m), gems: () => assert.fail('no grant notice') } as never);
  shop.dev = true;
  assert.equal(shop.devGrantGems(pouch.id), false);
  assert.equal(gemCount(game), 5);
  assert.equal(errors.length, 1);
});

test('release: an unbuyable pack always says why (no silent no-op, no dead button)', () => {
  for (const s of states) assert.ok(packUnavailableMessage(pouch, { state: s }).length > 10, s);
  assert.match(packUnavailableMessage(pouch, { state: 'ready' }), /not on Google Play yet/);
  assert.match(packUnavailableMessage(pouch, { state: 'unavailable' }), /not available right now/);
  assert.equal(packUnavailableMessage(pouch, { state: 'ready', price: '$0.99' }), '');
});

test('Shop.buyGems: billing not ready or product not listed -> a clear error, Play is never called', async () => {
  const game = { gems: { n: 0 }, iap: { owned: [], granted: [] } } as never;
  const errors: string[] = [];
  const shop = new Shop(game, { save: () => true, error: (m: string) => errors.push(m) } as never);
  await shop.buyGems(pouch.id);   // node: state 'web'
  assert.match(errors.pop()!, /Android app/);
  shop.state = 'unavailable';
  await shop.buyGems(pouch.id);
  assert.match(errors.pop()!, /not available right now/);
  shop.state = 'ready';   // Play connected but the product is not created in Play Console
  await shop.buyGems(pouch.id);
  assert.match(errors.pop()!, /Pouch of Gems is not on Google Play yet/);
  assert.equal(gemCount(game), 0);
});
