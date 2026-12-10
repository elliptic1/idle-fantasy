// 2026-12-10 (Todd: "Why aren't the gem packs in the store yet?"): the gem pack ids are not created in
// Play Console yet and the .debug app is not on Play, so Play returned no products and every pack
// was a disabled "Not yet". Debug builds now get a DEV test purchase; release builds always show the
// packs with their catalog price and the reason they cannot be bought, or Play's price to buy.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { GEM_PRODUCTS, ALL_PRODUCT_IDS } from '../src/iap/catalog';
import { DEV_BUY_LABEL, gemPackView, isDevApp, type PackStoreState } from '../src/iap/gempacks';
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
  const row = main.slice(main.indexOf('function gemPackRow('), main.indexOf('function spendRow('));
  assert.match(row, /gemPackView\(p, \{ state: shop\.state, price: shop\.prices\.get\(p\.id\), pending: shop\.pendingIds\.has\(p\.id\), dev: shop\.dev \}\)/);
  assert.match(row, /shop\.devGrantGems\(p\.id\)/);
  assert.doesNotMatch(row, /'Not yet'/);
  const gems = main.slice(main.indexOf('function showGems('), main.indexOf('function gemPackRow('));
  assert.ok(gems.indexOf('HURRY_GET_GEMS.anchor') < gems.indexOf('for (const p of GEM_PRODUCTS) content.append(gemPackRow(p))'), 'the Hurry anchor sits right above the packs');
});
