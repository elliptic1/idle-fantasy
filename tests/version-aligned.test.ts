// One version for every store (Todd 2026-12-15): package.json "version", the iOS MARKETING_VERSION and the
// Android fallback versionName match. That is the floor: release.yml ships patch + 1 over the newest vX.Y.Z tag on
// every merge to main (scripts/next-version.mjs) and passes the version + build number to both builds.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p: string) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('package.json, iOS and Android share one version', () => {
  const v = JSON.parse(read('package.json')).version;
  const ios = [...read('ios/App/App.xcodeproj/project.pbxproj').matchAll(/MARKETING_VERSION = ([\d.]+);/g)].map(m => m[1]);
  assert.ok(ios.length > 0);
  for (const m of ios) assert.equal(m, v, 'iOS MARKETING_VERSION');
  assert.equal(read('android/app/build.gradle').match(/releaseVersionName"\) \?: "([\d.]+)"/)?.[1], v, 'Android versionName');
  const wf = read('.github/workflows/release.yml');
  assert.match(wf, /node scripts\/next-version\.mjs/);
  assert.match(wf, /-PreleaseVersionCode=\$VERSION_CODE -PreleaseVersionName=\$VERSION_NAME/, 'Android gets the release version');
  assert.match(wf, /MARKETING_VERSION=\$\{\{ needs\.version\.outputs\.version \}\} CURRENT_PROJECT_VERSION=\$\{\{ needs\.version\.outputs\.code \}\}/, 'iOS gets the same version');
  assert.match(read('scripts/store-submit.py'), /tracks\/production/);
});
