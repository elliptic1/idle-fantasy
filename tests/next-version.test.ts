// scripts/next-version.mjs: next patch + 1 over newest vX.Y.Z tag, plus monotonic build number across develop and main.
import { test } from 'node:test';
import assert from 'node:assert/strict';
// @ts-ignore plain .mjs
import { nextVersion, buildNumber } from '../scripts/next-version.mjs';

test('patch + 1 over the newest tag; package.json bumps minor/major; re-runs reuse the HEAD tag', () => {
  const tags = ['v1.0.0', 'v1.1.1', 'v1.1.10', 'v1.1.9', 'archive/x', 'v1.1.2-rc'];
  assert.deepEqual(nextVersion('1.1.1', tags), { version: '1.1.11', prev: 'v1.1.10' });
  assert.deepEqual(nextVersion('1.2.0', tags), { version: '1.2.0', prev: 'v1.1.10' });
  assert.deepEqual(nextVersion('1.1.1', tags, ['v1.1.10']), { version: '1.1.10', prev: 'v1.1.9' });
  assert.deepEqual(nextVersion('1.1.1', []), { version: '1.1.1', prev: '' });
});

test('build number only goes up across develop and main runs and is above earlier store builds', () => {
  assert.equal(buildNumber('1.1.2'), 1010002);
  assert.equal(buildNumber('1.1.32', 36), 10000036);
  assert.ok(buildNumber('1.1.32', 36) > 1010031, 'above existing Play/iOS build 1010031');
  assert.ok(buildNumber('1.1.32', 37) > buildNumber('1.1.32', 36));
  assert.ok(buildNumber('1.1.2') > 1069, 'Play versionCode 1069 (1.1.1) and iOS build 6 are taken');
  assert.ok(buildNumber('1.2.0') > buildNumber('1.1.9999'));
  assert.ok(buildNumber('2.0.0') > buildNumber('1.99.9999'));
});
