// iOS port (ios-port-2, App Store prep): StoreKit product parity with src/iap/catalog.ts, the
// IdleBilling bridge contract implemented by ios/App/App/IdleBillingPlugin.swift, the iOS-only
// "Restore Purchases" control, App Store wording, and the Xcode project's version/identity.
// Runs on Linux (no Xcode): reads the iOS files as text.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ALL_PRODUCT_IDS, GEM_PRODUCTS, PRODUCTS } from '../src/iap/catalog';
import { gemPackView, packUnavailableMessage, setPackStore } from '../src/iap/gempacks';
import { RESTORE_LABEL, restoreAvailable, restoreMessage } from '../src/iap/restore';
import { Shop } from '../src/iap/billing';

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const swift = read('ios/App/App/IdleBillingPlugin.swift');
const storekit = JSON.parse(read('ios/App/App/IdleFantasy.storekit')) as { products: { productID: string; type: string; displayPrice: string; internalID: string }[] };

/** Every product in catalog.ts: id, StoreKit type and USD price. */
const catalog = [
  ...PRODUCTS.map(p => ({ id: p.id, type: p.consumable ? 'Consumable' : 'NonConsumable', usd: p.placeholderUsd.replace('$', '') })),
  ...GEM_PRODUCTS.map(p => ({ id: p.id, type: 'Consumable', usd: p.placeholderUsd.replace('$', '') })),
];

test('IdleFantasy.storekit lists exactly the catalog products, with the same type and USD price', () => {
  assert.equal(catalog.length, 14);
  const sk = storekit.products.map(p => ({ id: p.productID, type: p.type, usd: p.displayPrice }));
  assert.deepEqual([...sk].sort((a, b) => a.id.localeCompare(b.id)), [...catalog].sort((a, b) => a.id.localeCompare(b.id)));
  assert.equal(new Set(storekit.products.map(p => p.internalID)).size, storekit.products.length, 'internal ids unique');
  // Spot checks the App Store listing must match.
  const by = new Map(sk.map(p => [p.id, p]));
  assert.deepEqual(by.get('com.tbse.idlefantasy.bundle.starter'), { id: 'com.tbse.idlefantasy.bundle.starter', type: 'NonConsumable', usd: '4.99' });
  assert.equal(by.get('com.tbse.idlefantasy.gems.2200')?.usd, '19.99');
});

test('IdleStore.productIDs (Swift) mirrors ALL_PRODUCT_IDS in order; only the Starter Bundle is non-consumable', () => {
  const list = swift.slice(swift.indexOf('productIDs: [String] = ['), swift.indexOf('nonConsumableIDs'));
  assert.deepEqual([...list.matchAll(/"([^"]+)"/g)].map(m => m[1]), ALL_PRODUCT_IDS);
  const nc = swift.match(/nonConsumableIDs: Set<String> = \[([^\]]*)\]/)![1];
  assert.deepEqual([...nc.matchAll(/"([^"]+)"/g)].map(m => m[1]), PRODUCTS.filter(p => !p.consumable).map(p => p.id));
});

test('the Swift plugin implements every IdleBilling method and event billing.ts uses', () => {
  const ts = read('src/iap/billing.ts');
  assert.match(ts, /registerPlugin<IdleBillingPlugin>\('IdleBilling'\)/);
  assert.match(swift, /jsName = "IdleBilling"/);
  const iface = ts.slice(ts.indexOf('interface IdleBillingPlugin'), ts.indexOf('const IdleBilling'));
  const methods = [...iface.matchAll(/^\s+(\w+)\(/gm)].map(m => m[1]).filter(m => m !== 'addListener');
  assert.deepEqual(methods.sort(), ['connect', 'finish', 'getPurchases', 'purchase', 'queryProducts', 'restorePurchases']);
  for (const m of methods) {
    assert.match(swift, new RegExp(`CAPPluginMethod\\(name: "${m}"`), `registered: ${m}`);
    assert.match(swift, new RegExp(`@objc func ${m}\\(_ call: CAPPluginCall\\)`), `implemented: ${m}`);
  }
  assert.match(swift, /notifyListeners\("purchasesUpdated"/);
  // Payload keys the JS reads.
  for (const k of ['available', 'responseCode', 'products', 'launched', 'purchases', 'ok', 'synced', 'canceled', 'error']) assert.match(swift, new RegExp(`"${k}"`), k);
  for (const k of ['token', 'orderId', 'productIds', 'state', 'acknowledged', 'quantity', 'purchaseTime']) assert.match(swift, new RegExp(`"${k}"`), k);
  for (const k of ['id', 'title', 'name', 'description', 'price', 'priceMicros', 'currency']) assert.match(swift, new RegExp(`"${k}"`), k);
  assert.match(swift, /AppStore\.sync\(\)/);
  assert.match(swift, /Transaction\.currentEntitlements/);
  assert.match(read('ios/App/App/MainViewController.swift'), /registerPluginInstance\(IdleBillingPlugin\(\)\)/);
});

test('Restore Purchases: only on iOS; main.ts guards the button with the platform check', () => {
  assert.equal(restoreAvailable('ios'), true);
  assert.equal(restoreAvailable('android'), false);
  assert.equal(restoreAvailable('web'), false);
  const main = read('src/main.ts');
  assert.match(main, /if \(restoreAvailable\(Capacitor\.getPlatform\(\)\) && shop\.state !== 'web'\) \{\n\s+const rb = button\(shop\.restoring \? RESTORING_LABEL : RESTORE_LABEL/);
  assert.equal(RESTORE_LABEL, 'Restore Purchases');
  assert.match(main, /if \(Capacitor\.getPlatform\(\) === 'ios'\) setPackStore\('appstore'\);/);
});

test('restore messages', () => {
  assert.equal(restoreMessage({ kind: 'busy' }), null);
  assert.equal(restoreMessage({ kind: 'unsupported' }), null);
  assert.match(restoreMessage({ kind: 'unavailable' })!.detail, /App Store is not available/);
  assert.match(restoreMessage({ kind: 'failed' })!.detail, /could not be restored/);
  const sb = 'com.tbse.idlefantasy.bundle.starter';
  assert.equal(restoreMessage({ kind: 'done', synced: true, owned: [sb], restored: [sb] })!.detail, 'Restored: Starter Bundle.');
  assert.match(restoreMessage({ kind: 'done', synced: true, owned: [sb], restored: [] })!.detail, /up to date: Starter Bundle/);
  assert.match(restoreMessage({ kind: 'done', synced: true, owned: [], restored: [] })!.detail, /No purchases to restore/);
  assert.match(restoreMessage({ kind: 'done', synced: false, owned: [], restored: [] })!.detail, /could not be reached/);
});

test('Shop.restorePurchases: never on web; a bridge failure is reported, not thrown', async () => {
  const game = { gems: { n: 0 }, iap: { owned: [], granted: [] } } as never;
  let changed = 0;
  const shop = new Shop(game, { save: () => true, error: () => {}, changed: () => { changed++; } } as never);
  assert.deepEqual(await shop.restorePurchases(), { kind: 'unsupported' });   // node: state 'web'
  shop.state = 'ready';   // no native IdleBilling in node: the call rejects
  assert.deepEqual(await shop.restorePurchases(), { kind: 'failed' });
  assert.equal(shop.restoring, false);
  assert.ok(changed >= 2);
});

test('gem pack wording: Google Play by default (Android unchanged), the App Store on iOS', () => {
  const pouch = GEM_PRODUCTS[0];
  assert.equal(gemPackView(pouch, { state: 'ready', pending: false, dev: false }).note, 'Coming soon to Google Play');
  assert.match(packUnavailableMessage(pouch, { state: 'unavailable' }), /Play Store/);
  setPackStore('appstore');
  try {
    for (const state of ['connecting', 'ready', 'unavailable'] as const) {
      const v = gemPackView(pouch, { state, pending: false, dev: false });
      assert.doesNotMatch(v.note!, /Google|Play/, state);
      assert.doesNotMatch(packUnavailableMessage(pouch, { state }), /Google|Play/, state);
    }
    assert.equal(gemPackView(pouch, { state: 'ready', pending: true, dev: false }).note, 'Waiting for the App Store to confirm');
    assert.match(packUnavailableMessage(pouch, { state: 'ready' }), /not on the App Store yet/);
  } finally { setPackStore('play'); }
});

test('Xcode project: com.tbse.idlefantasy 1.1.1 (6), team CTKW36F3GP, iPhone only, portrait, opaque 1024 icon', () => {
  const pbx = read('ios/App/App.xcodeproj/project.pbxproj');
  const appCfgs = pbx.split('buildSettings = {').filter(b => /PRODUCT_BUNDLE_IDENTIFIER = com\.tbse\.idlefantasy;/.test(b));
  assert.equal(appCfgs.length, 2, 'Debug + Release');
  for (const b of appCfgs) {
    assert.match(b, /MARKETING_VERSION = 1\.1\.1;/);
    assert.match(b, /CURRENT_PROJECT_VERSION = 6;/);
    assert.match(b, /DEVELOPMENT_TEAM = CTKW36F3GP;/);
    assert.match(b, /TARGETED_DEVICE_FAMILY = 1;/);
  }
  const plist = read('ios/App/App/Info.plist');
  assert.match(plist, /<key>CFBundleShortVersionString<\/key>\s*<string>\$\(MARKETING_VERSION\)<\/string>/);
  assert.match(plist, /<key>CFBundleVersion<\/key>\s*<string>\$\(CURRENT_PROJECT_VERSION\)<\/string>/);
  assert.match(plist, /<key>UISupportedInterfaceOrientations<\/key>\s*<array>\s*<string>UIInterfaceOrientationPortrait<\/string>\s*<\/array>/);
  assert.doesNotMatch(plist, /armv7/);
  const icon = readFileSync(new URL('../ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png', import.meta.url));
  assert.equal(icon.readUInt32BE(16), 1024);
  assert.equal(icon.readUInt32BE(20), 1024);
  assert.equal(icon[25], 2, 'PNG colour type 2 = RGB, no alpha');
  assert.match(read('ios/App/App/Assets.xcassets/AppIcon.appiconset/Contents.json'), /"size" : "1024x1024"|"size": "1024x1024"/);
});
