// One version scheme across stores: package.json "version", iOS MARKETING_VERSION and Android fallback
// versionName match. release.yml sends develop to internal testing (Play internal + TestFlight) and main to
// Play production + App Store Connect.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p: string) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('package.json, iOS and Android share one version and two-branch release tracks', () => {
  const v = JSON.parse(read('package.json')).version;
  const ios = [...read('ios/App/App.xcodeproj/project.pbxproj').matchAll(/MARKETING_VERSION = ([\d.]+);/g)].map(m => m[1]);
  assert.ok(ios.length > 0);
  for (const m of ios) assert.equal(m, v, 'iOS MARKETING_VERSION');
  assert.equal(read('android/app/build.gradle').match(/releaseVersionName"\) \?: "([\d.]+)"/)?.[1], v, 'Android versionName');
  const wf = read('.github/workflows/release.yml');
  assert.match(wf, /branches:\s*\[main,\s*develop\]/);
  assert.match(wf, /node scripts\/next-version\.mjs/);
  assert.match(wf, /-PreleaseVersionCode=\$VERSION_CODE -PreleaseVersionName=\$VERSION_NAME/, 'Android gets the release version');
  assert.match(wf, /MARKETING_VERSION=\$\{\{ needs\.version\.outputs\.version \}\} CURRENT_PROJECT_VERSION=\$\{\{ needs\.version\.outputs\.code \}\}/, 'iOS gets the same version');
  assert.match(wf, /track: internal/);
  assert.match(wf, /track: production/);
  assert.match(wf, /merge-base --is-ancestor HEAD origin\/develop/);   // production only takes what internal testing had
  const am = read('.github/workflows/auto-merge.yml');
  assert.match(am, /base\.ref == 'develop'/);
});
