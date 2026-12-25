import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  TEST_ENV_HEADLESS, TEST_ENV_NONE, TEST_ENV_NODE, TEST_ENV_WEBDRIVER,
  shouldSuppressWebAnalytics, webSuppressReason,
} from '../src/analytics/testEnvironment';

test('webSuppressReason: normal browsers stay open', () => {
  const browser = { hasDocument: true, hasWindow: true } as const;
  assert.equal(webSuppressReason({ webdriver: false, userAgent: 'Mozilla/5.0 (Linux; Android 14) Chrome/120.0.0.0 Mobile' }, browser), TEST_ENV_NONE);
  assert.equal(webSuppressReason({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)' }, browser), TEST_ENV_NONE);
  assert.equal(shouldSuppressWebAnalytics({ webdriver: false, userAgent: 'Mozilla/5.0' }, browser), false);
});

test('webSuppressReason: webdriver and headless are suppressed', () => {
  const browser = { hasDocument: true, hasWindow: true } as const;
  assert.equal(webSuppressReason({ webdriver: true, userAgent: 'Mozilla/5.0' }, browser), TEST_ENV_WEBDRIVER);
  assert.equal(webSuppressReason({ userAgent: 'Mozilla/5.0 HeadlessChrome/120' }, browser), TEST_ENV_HEADLESS);
  assert.equal(webSuppressReason({ userAgent: 'PhantomJS/2.1.1' }, browser), TEST_ENV_HEADLESS);
  assert.ok(shouldSuppressWebAnalytics({ webdriver: true }, browser));
});

test('webSuppressReason: node / no DOM is suppressed', () => {
  assert.equal(webSuppressReason(null, { hasDocument: false, hasWindow: false }), TEST_ENV_NODE);
});
