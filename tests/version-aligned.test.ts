// One version for every store (Todd 2026-12-15): package.json "version", the iOS MARKETING_VERSION and the
// Android fallback versionName match; Play internal builds are "<that>.<run number>", production releases the bare version (play-internal.yml).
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
  const wf = read('.github/workflows/play-internal.yml');
  assert.match(wf, /VERSION_NAME=\$\(node -p "require\('\.\/package\.json'\)\.version"\)\n/);
  assert.match(wf, /\[ "\$PRODUCTION" = true \] \|\| VERSION_NAME=\$VERSION_NAME\.\$GITHUB_RUN_NUMBER/, 'internal builds get .<run>; production is the bare version');
});
