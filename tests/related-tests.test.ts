// Per-merge test selection for ~/bin/if-integrate.sh (scripts/related-tests.mjs), Todd 2026-12-13:
// merges one at a time, Play builds batched; the full suite runs once per batch in play-internal.yml.
import { test } from 'node:test';
import assert from 'node:assert/strict';
// @ts-ignore plain ESM script, no types
import * as rt from '../scripts/related-tests.mjs';

const { relatedTests, importSpecifiers, resolveSpec, SMOKE } = rt as any;

const sources: Record<string, string> = {
  'src/a.ts': "export const a = 1;",
  'src/b.ts': "import { a } from './a';\nexport const b = a;",
  'src/c.ts': "import { b } from './b.ts';\nexport const c = b;",
  'src/d.ts': "export const d = await import('./c');",
  'tests/a.test.ts': "import { a } from '../src/a';",
  'tests/b.test.ts': "import { b } from '../src/b';",
  'tests/c.test.ts': "import { c } from '../src/c';",
  'tests/d.test.ts': "import '../src/d';",
  'tests/slow.test.ts': "import { c } from '../src/c';",
  'tests/yml.test.ts': "const yml = read('.github/workflows/play-internal.yml');",
  'tests/core.test.ts': "import { a } from '../src/a';",
  'tests/other.test.ts': "export {};",
  'tests/other2.test.ts': "export {};",
  'tests/other3.test.ts': "export {};",
  'tests/other4.test.ts': "export {};",
};

test('import specifiers: static, side-effect, dynamic; only relative ones', () => {
  assert.deepEqual(importSpecifiers("import x from './x';\nimport './y.ts';\nconst z = import('../z');\nimport fs from 'node:fs';"), ['./x', './y.ts', '../z']);
  const files = new Set(['src/x.ts', 'src/y/index.ts', 'scripts/w.mjs']);
  assert.equal(resolveSpec('src/main.ts', './x', files), 'src/x.ts');
  assert.equal(resolveSpec('src/main.ts', './x.js', files), 'src/x.ts');
  assert.equal(resolveSpec('src/main.ts', './y', files), 'src/y/index.ts');
  assert.equal(resolveSpec('tests/w.test.ts', '../scripts/w.mjs', files), 'scripts/w.mjs');
  assert.equal(resolveSpec('src/main.ts', './nope', files), null);
});

test('related tests: importers within the hop limit, the changed test itself, smoke tests', () => {
  const r = relatedTests(['src/a.ts'], sources, { smoke: ['tests/core.test.ts'], slow: [], maxDepth: 2 });
  assert.equal(r.all, false);
  // a.test (1 hop), core (1 hop + smoke), b.test (2 hops); c.test is 3 hops away
  assert.deepEqual(r.tests, ['tests/a.test.ts', 'tests/b.test.ts', 'tests/core.test.ts']);
  const deep = relatedTests(['src/a.ts'], sources, { smoke: [], slow: [], maxDepth: 9 });
  assert.ok(deep.all || deep.tests.includes('tests/d.test.ts'), 'dynamic import chain reaches d.test');
  assert.deepEqual(relatedTests(['tests/other.test.ts'], sources, { smoke: [], slow: [] }).tests, ['tests/other.test.ts']);
});

test('slow simulation tests run per merge only when 1 hop from the change', () => {
  const far = relatedTests(['src/b.ts'], sources, { smoke: [], slow: ['tests/slow.test.ts'], maxDepth: 2 });
  assert.ok(!far.tests.includes('tests/slow.test.ts'), 'slow test 2 hops away is left to the batch run');
  assert.ok(far.tests.includes('tests/c.test.ts'));
  const near = relatedTests(['src/c.ts'], sources, { smoke: [], slow: ['tests/slow.test.ts'], maxDepth: 2 });
  assert.ok(near.tests.includes('tests/slow.test.ts'));
});

test('a test that names a changed non-code file runs (yml, json read as text)', () => {
  const r = relatedTests(['.github/workflows/play-internal.yml'], sources, { smoke: [], slow: [] });
  assert.deepEqual(r.tests, ['tests/yml.test.ts']);
  assert.deepEqual(relatedTests(['docs/notes.md'], sources, { smoke: [], slow: [] }).tests, []);
});

test('the whole suite when package/tsconfig/vite config changes or most tests are related', () => {
  assert.equal(relatedTests(['package-lock.json'], sources).all, true);
  assert.equal(relatedTests(['tsconfig.json'], sources).all, true);
  assert.equal(relatedTests(['vite.config.ts'], sources).all, true);
  // most of a small suite related -> ALL
  const few: Record<string, string> = { 'src/a.ts': '', 'tests/x.test.ts': "import '../src/a';", 'tests/y.test.ts': "import '../src/a';" };
  assert.equal(relatedTests(['src/a.ts'], few, { smoke: [], slow: [] }).all, true);
});

test('smoke tests exist', async () => {
  const { existsSync } = await import('node:fs');
  for (const s of SMOKE) assert.ok(existsSync(new URL('../' + s, import.meta.url)), s);
});

test('CI-env-sensitive tests are smoke tests: they gate every merge on this machine', async () => {
  const { envSensitive } = rt as any;
  const list = envSensitive(new URL('..', import.meta.url).pathname);
  assert.ok(list.includes('tests/mountain-crossing.test.ts'));
  for (const f of list) assert.ok(SMOKE.includes(f), f);
});
