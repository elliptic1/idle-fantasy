import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  currencyCode, daysBetween, durationBucket, EVENTS, isValidEventName, isValidParamName, isValidUserPropertyName,
  LIMITS, microsToValue, sanitizeParams, sanitizeUserProperty, slug, USER_PROPERTIES,
} from '../src/analytics/taxonomy';
import { AnalyticsCore, MemoryBackend, noopBackend } from '../src/analytics/core';
import { bridgeWorldEvents, EARN_FLUSH_MS, GameAnalytics, memoryStore, type GameLike } from '../src/analytics/game';
import { PRODUCTS } from '../src/iap/catalog';

const setup = (start = 1_000_000) => {
  const mem = new MemoryBackend();
  let t = start;
  const store = memoryStore();
  const a = new GameAnalytics(new AnalyticsCore(mem), store, () => t);
  return { a, mem, store, advance: (ms: number) => { t += ms; } };
};
const game = (over: Partial<GameLike> = {}): GameLike => ({ heroes: [{ level: 1 }, { level: 2 }, { level: 3 }, { level: 4 }], unlocked: 0, xpTotal: 0, goldTotal: 0, iap: { granted: [] }, ...over });

test('every taxonomy event name and user property is valid for GA4', () => {
  for (const name of Object.values(EVENTS)) assert.ok(isValidEventName(name) || name === 'screen_view', name);
  for (const p of USER_PROPERTIES) assert.ok(isValidUserPropertyName(p), p);
});

test('docs/analytics.md documents every event and user property', () => {
  const doc = readFileSync(new URL('../docs/analytics.md', import.meta.url), 'utf8');
  for (const name of Object.values(EVENTS)) assert.ok(doc.includes(`\`${name}\``), `missing ${name}`);
  for (const p of USER_PROPERTIES) assert.ok(doc.includes(`\`${p}\``), `missing ${p}`);
});

test('event name validation rejects bad, long and reserved names', () => {
  assert.ok(isValidEventName('boss_result'));
  assert.ok(!isValidEventName(''));
  assert.ok(!isValidEventName('1st_thing'));
  assert.ok(!isValidEventName('has-dash'));
  assert.ok(!isValidEventName('a'.repeat(LIMITS.eventName + 1)));
  assert.ok(isValidEventName('a'.repeat(LIMITS.eventName)));
  assert.ok(!isValidEventName('session_start'));
  assert.ok(!isValidEventName('first_open'));
  assert.ok(!isValidEventName('firebase_custom'));
  assert.ok(!isValidEventName('ga_custom'));
});

test('param names: PII-looking keys are blocked', () => {
  for (const k of ['email', 'user_id', 'player_id', 'player_name', 'display_name', 'latitude', 'lng', 'location', 'ad_id']) assert.ok(!isValidParamName(k), k);
  for (const k of ['region_id', 'boss_id', 'item_name', 'virtual_currency_name', 'respawn_point', 'value']) assert.ok(isValidParamName(k), k);
});

test('sanitizeParams trims to GA4 limits and normalizes types', () => {
  const many: Record<string, number> = {};
  for (let i = 0; i < 40; i++) many[`p${i}`] = i;
  assert.equal(Object.keys(sanitizeParams(many)).length, LIMITS.paramsPerEvent);
  const c = sanitizeParams({ long: 'x'.repeat(300), yes: true, no: false, nan: NaN, inf: Infinity, nil: null, undef: undefined, email: 'a@b.c', 'bad-key': 1, n: 3.5 });
  assert.equal((c.long as string).length, LIMITS.paramValue);
  assert.equal(c.yes, 'true');
  assert.equal(c.no, 'false');
  assert.deepEqual(Object.keys(c).sort(), ['long', 'n', 'no', 'yes']);
  const items = sanitizeParams({ items: Array.from({ length: 250 }, (_, i) => ({ item_id: `id${i}`, price: 1, item_name: undefined })) }).items as unknown[];
  assert.equal(items.length, LIMITS.items);
  assert.deepEqual(items[0], { item_id: 'id0', price: 1 });
  assert.equal(sanitizeParams({ other: [{ item_id: 'x' }] as never }).other, undefined);
});

test('user property values are strings capped at 36 chars', () => {
  assert.equal(sanitizeUserProperty(true), 'true');
  assert.equal(sanitizeUserProperty(42), '42');
  assert.equal(sanitizeUserProperty('y'.repeat(50))!.length, LIMITS.userPropValue);
  assert.equal(sanitizeUserProperty(null), null);
  assert.equal(sanitizeUserProperty(NaN), null);
  assert.ok(!isValidUserPropertyName('a_very_long_user_property_name'));
  assert.ok(!isValidUserPropertyName('first_open_time'));
});

test('currency helpers: micros to value, ISO codes', () => {
  assert.equal(microsToValue(990_000), 0.99);
  assert.equal(microsToValue(4_990_000), 4.99);
  assert.equal(microsToValue(1_234_567_890), 1234.57);
  assert.equal(microsToValue(-5), 0);
  assert.equal(microsToValue(NaN), 0);
  assert.equal(currencyCode('usd'), 'USD');
  assert.equal(currencyCode(' eur '), 'EUR');
  assert.equal(currencyCode('dollars'), undefined);
  assert.equal(currencyCode(null), undefined);
});

test('misc helpers: slug, duration buckets, days', () => {
  assert.equal(slug('Ember Wastes'), 'ember_wastes');
  assert.equal(slug("Gloam-Wood's Heart"), 'gloam_woods_heart');
  assert.equal(durationBucket(60), 'lt_15m');
  assert.equal(durationBucket(2 * 3600), '1h_4h');
  assert.equal(durationBucket(30 * 3600), '24h_48h');
  assert.equal(durationBucket(100 * 3600), 'gt_48h');
  assert.equal(daysBetween(0, 86_400_000 * 2.5), 2);
  assert.equal(daysBetween(10, 0), 0);
});

test('core: invalid events are dropped, backend errors never escape, noop is silent', () => {
  const logs: unknown[][] = [];
  const throwing = { name: 'boom', logEvent() { throw new Error('x'); }, setUserProperty() { throw new Error('y'); } };
  const core = new AnalyticsCore(throwing, { debug: true, logger: (...a) => logs.push(a) });
  assert.equal(core.track('session_start'), false);
  assert.equal(core.track('ok_event', { a: 1 }), true);
  core.setUserProperties({ payer: false });
  assert.ok(logs.some(l => String(l[0]).includes('rejected')));
  const quiet = new AnalyticsCore(noopBackend);
  assert.equal(quiet.track('fine'), true);
  quiet.setEnabled(false);
  assert.equal(quiet.track('fine'), false);
});

test('core: user properties are only re-sent when changed and replayed on backend swap', () => {
  const mem = new MemoryBackend();
  const core = new AnalyticsCore(noopBackend);
  core.setUserProperties({ payer: false, hero_total_level: 4 });
  core.setBackend(mem);
  assert.deepEqual(mem.props, { payer: 'false', hero_total_level: '4' });
  const spy: string[] = [];
  core.setBackend({ name: 's', logEvent() {}, setUserProperty: k => void spy.push(k) });
  spy.length = 0;
  core.setUserProperties({ payer: false, hero_total_level: 5 });
  assert.deepEqual(spy, ['hero_total_level']);
});

test('screen_view uses GA4 params and is de-duplicated', () => {
  const { a, mem } = setup();
  a.screen('heroes');
  a.screen('heroes');
  a.screen('world');
  assert.deepEqual(mem.named('screen_view').map(e => e.params), [
    { screen_name: 'heroes', screen_class: 'heroes' }, { screen_name: 'world', screen_class: 'world' },
  ]);
});

test('level ups: one level_up per hero plus one spend_virtual_currency', () => {
  const { a, mem } = setup();
  const g = game();
  const before = g.heroes.map(h => h.level);
  g.heroes[0].level = 3; g.heroes[2].level = 4;
  assert.equal(a.levelUps(before, g, 500, 'all', j => ['Knight', 'Mage'][j] ?? 'x'), 3);
  assert.equal(mem.named('level_up').length, 2);
  assert.deepEqual(mem.named('level_up')[0].params, { character: 'hero_0', level: 3, level_from: 1, levels_gained: 2, method: 'all' });
  assert.deepEqual(mem.named('spend_virtual_currency')[0].params, { virtual_currency_name: 'xp', value: 500, item_name: 'hero_level_all', quantity: 3 });
  assert.equal(mem.props.hero_total_level, String(3 + 2 + 4 + 4));
});

test('gear_upgrade carries method flags and spends gold', () => {
  const { a, mem } = setup();
  a.gearUpgrade({ slot: 4, item: 'armor', level_from: 3, level_to: 7, cost: 1234, upgrades: 4, method: 'best' });
  const e = mem.named('gear_upgrade')[0].params;
  assert.equal(e.upgrade_best, 'true');
  assert.equal(e.upgrade_all, 'false');
  assert.equal(e.virtual_currency_name, 'gold');
  assert.equal(mem.named('spend_virtual_currency')[0].params.item_name, 'gear_best');
});

test('earnings are batched; offline/iap are tagged and not double counted as adventure', () => {
  const { a, mem, advance } = setup();
  const g = game();
  a.observe(g);
  g.xpTotal += 100; g.goldTotal += 50;          // battles
  a.observe(g);
  g.xpTotal += 1000; g.goldTotal += 400;        // collect offline
  a.sessionReturn({ seconds: 7200, xp: 1000, gold: 400, kills: 9, loot: 1 });
  a.observe(g);
  assert.equal(mem.named('earn_virtual_currency').length, 0);
  advance(EARN_FLUSH_MS);
  g.xpTotal += 1;
  a.observe(g);
  const earn = Object.fromEntries(mem.named('earn_virtual_currency').map(e => [`${e.params.virtual_currency_name}|${e.params.source}`, e.params.value]));
  assert.deepEqual(earn, { 'xp|adventure': 101, 'gold|adventure': 50, 'xp|offline': 1000, 'gold|offline': 400 });
  const ret = mem.named('session_return')[0].params;
  assert.equal(ret.offline_return_duration, 7200);
  assert.equal(ret.duration_bucket, '1h_4h');
  a.flush();
  assert.equal(mem.named('earn_virtual_currency').length, 4);
});

test('purchase: value from micros, currency, transaction id, payer property, time skip', () => {
  const { a, mem } = setup();
  const skip = PRODUCTS.find(p => p.kind === 'time_skip')!;
  a.purchase(skip, { transactionId: 'GPA.1234', priceMicros: 2_990_000, currency: 'usd', xp: 10, gold: 20 });
  const p = mem.named('purchase')[0].params;
  assert.equal(p.value, 2.99);
  assert.equal(p.currency, 'USD');
  assert.equal(p.transaction_id, 'GPA.1234');
  assert.equal((p.items as Record<string, unknown>[])[0].item_id, skip.id);
  assert.equal((p.items as Record<string, unknown>[])[0].item_category, 'time_skip');
  assert.equal(mem.props.payer, 'true');
  assert.equal(mem.named('time_skip_use')[0].params.duration, 86400, 'the hero pack skips a day');
  // No currency -> no value (GA4 would reject value without currency).
  a.purchase(PRODUCTS[0], { priceMicros: 990_000 });
  assert.equal(mem.named('purchase')[1].params.value, undefined);
});

test('shop list / select use GA4 item arrays', () => {
  const { a, mem } = setup();
  a.viewItemList(PRODUCTS, 'ready');
  a.selectItem(PRODUCTS[2], 2);
  assert.equal((mem.named('view_item_list')[0].params.items as unknown[]).length, PRODUCTS.length);
  assert.equal((mem.named('select_item')[0].params.items as Record<string, unknown>[])[0].index, 2);
});

test('region_discovered fires once per region and persists; danger tier only rises', () => {
  const { a, mem, store } = setup();
  a.regionDiscovered(1, { danger: 2, biome: 'forest', name: 'Gloam Wood' });
  a.regionDiscovered(1, { danger: 2 });
  assert.equal(mem.named('region_discovered').length, 1);
  assert.equal(mem.props.furthest_danger_tier, '2');
  a.setFurthestDanger(1);
  assert.equal(mem.props.furthest_danger_tier, '2');
  const again = new GameAnalytics(new AnalyticsCore(new MemoryBackend()), store);
  assert.equal(again.regionDiscovered(1), false);
});

test('user properties: days_since_install from first run, payer from IAP ledger', () => {
  const { a, mem, advance } = setup();
  advance(3 * 86_400_000 + 5);
  a.syncUserProperties(game({ unlocked: 2, iap: { granted: ['tok'] } }));
  assert.deepEqual(mem.props, { furthest_danger_tier: '3', hero_total_level: '10', payer: 'true', days_since_install: '3' });
});

test('quest API: accept / complete / claim / abandon', () => {
  const { a, mem } = setup();
  const q = { quest_id: 'Slay 10 Wolves', quest_type: 'kill', danger: 3, source: 'board' as const, region_id: 2 };
  a.questAccept(q); a.questComplete(q); a.questClaim({ ...q, reward_gold: 50 }); a.questAbandon(q);
  assert.deepEqual(mem.named('quest_accept')[0].params, { quest_id: 'slay_10_wolves', quest_type: 'kill', danger: 3, source: 'board', region_id: '2' });
  assert.equal(mem.named('quest_complete').length, 1);
  assert.equal(mem.named('quest_claim')[0].params.reward_gold, 50);
  assert.equal(mem.named('quest_abandon').length, 1);
});

test('world bus bridge maps Big World events and unsubscribes', () => {
  const { a, mem } = setup();
  const handlers = new Map<string, Set<(e: Record<string, unknown>) => void>>();
  const bus = {
    on(t: string, fn: (e: Record<string, unknown>) => void) { (handlers.get(t) ?? handlers.set(t, new Set()).get(t)!).add(fn); return () => handlers.get(t)!.delete(fn); },
    emit(t: string, e: Record<string, unknown>) { handlers.get(t)?.forEach(fn => fn(e)); },
  };
  const off = bridgeWorldEvents(a, bus);
  bus.emit('region_entered', { regionId: 7, name: 'Ash Sea', biome: 3, sea: true, level: 5 });
  bus.emit('region_entered', { regionId: 7, name: 'Ash Sea', biome: 3, sea: true, level: 5 });
  bus.emit('boss_defeated', { id: 'g7', name: 'Ash Wyrm', regionId: 7, sea: false, level: 6 });
  bus.emit('town_arrived', { id: 'harbor', name: 'Harbor', regionId: 7, first: true, fastTravel: false });
  bus.emit('town_arrived', { id: 'harbor', name: 'Harbor', regionId: 7, first: false, fastTravel: false });
  bus.emit('port_arrived', { id: 'p2', name: 'P', regionId: 7, first: false, fastTravel: true });
  bus.emit('shard_found', { id: 's1', name: 'S', counted: true, total: 3 });
  bus.emit('ocean_crossed', { distance: 40 });
  bus.emit('kill', { monsterType: 'wolf' });
  assert.equal(mem.named('region_discovered').length, 1);
  assert.equal(mem.named('region_enter').length, 2);
  assert.equal(mem.named('boss_result')[0].params.result, 'win');
  assert.equal(mem.named('town_discovered').length, 1);
  assert.equal(mem.named('fast_travel')[0].params.destination_type, 'port');
  assert.equal(mem.named('ocean_disembark')[0].params.distance, 40);
  assert.equal(mem.props.furthest_danger_tier, '5');
  off();
  bus.emit('boss_defeated', { id: 'g8', regionId: 8 });
  assert.equal(mem.named('boss_result').length, 1);
});

test('usage-stats opt-out stops collection and persists', () => {
  const { a, mem, store } = setup();
  a.setCollectionEnabled(false);
  assert.equal(mem.named('setting_change').at(-1)!.params.enabled, 'false');
  const n = mem.events.length;
  a.track('boss_result', { result: 'win' });
  assert.equal(mem.events.length, n);
  const mem2 = new MemoryBackend();
  const b = new GameAnalytics(new AnalyticsCore(mem2), store);
  assert.equal(b.collectionEnabled, false);
  b.track('boss_result');
  assert.equal(mem2.events.length, 0);
  b.setCollectionEnabled(true);
  assert.equal(mem2.named('setting_change')[0].params.enabled, 'true');
});
