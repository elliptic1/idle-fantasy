import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  currencyCode, isValidEventName, isValidParamName, isValidUserPropertyName,
  LIMITS, microsToValue, sanitizeParams, sanitizeUserProperty, slug,
} from '../src/analytics/taxonomy';
import { AnalyticsCore, MemoryBackend, noopBackend } from '../src/analytics/core';

// Module-level GA4 plumbing (taxonomy + core). The game API: tests/analytics-ga4.test.ts; the catalog: tests/analytics-catalog.test.ts.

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

test('misc helpers: slug', () => {
  assert.equal(slug('Ember Wastes'), 'ember_wastes');
  assert.equal(slug("Gloam-Wood's Heart"), 'gloam_woods_heart');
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
