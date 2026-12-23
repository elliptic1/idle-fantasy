#!/usr/bin/env node
// The test files a change can affect, for `npm test` and scripts/ship.sh (Todd 2026-12-13, 2026-12-22).
// The FULL suite runs in scripts/promote.sh, before anything reaches the stores.
//
//   node scripts/related-tests.mjs --base <sha> [--head <ref> | --worktree] [--explain]
//
// --worktree: everything since this branch left <sha>, uncommitted and untracked files included.
//
// Related = a changed test, a test within IF_RELATED_DEPTH (default 2) import hops of a changed file
// (long simulation tests in SLOW: 1 hop), a test whose text names a changed file, plus the SMOKE tests.
//
// Prints one test file per line, or the single word ALL when the whole suite should run. A test is related
// when it is a changed test file, when it imports (directly or through other src/tests/scripts/tools modules)
// a changed file, or when its text names a changed file ("economy.ts", "play-internal.yml": tests that read
// files as text). Smoke tests always run. ALL when: package/tsconfig/vite config changed, the diff cannot be
// read, or the related set is most of the suite anyway.
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { basename, dirname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

// Smoke tests run on every merge, plus the CI-env-sensitive ones (tests/ci-env-sensitive.txt): CI only warns on
// those, so the per-merge check on this machine is where they gate.
export function envSensitive(root = '.') {
  try {
    return readFileSync(join(root, 'tests/ci-env-sensitive.txt'), 'utf8')
      .split('\n')
      .map((l) => l.replace(/#.*/, '').trim())
      .filter((l) => /^tests\/[^/]+\.test\.ts$/.test(l));
  } catch {
    return [];
  }
}
export const SMOKE = ['tests/core.test.ts', 'tests/whatsnew.test.ts', ...envSensitive(fileURLToPath(new URL('..', import.meta.url)))];
// Long simulation tests (a single test of 40 s up to 10+ min in the 2026-12-13 full runs on the AOSP machine):
// per merge they run only when they directly import / name / are a changed file (1 hop), not through
// longer import chains. The full suite in scripts/promote.sh still runs them for every store release.
export const SLOW = [
  'tests/boss-fight.test.ts', 'tests/campfire.test.ts', 'tests/chest-loop.test.ts', 'tests/chest-solid.test.ts',
  'tests/combat-feel.test.ts', 'tests/early-xp.test.ts', 'tests/haul.test.ts', 'tests/level-gap.test.ts',
  'tests/map-detail.test.ts', 'tests/music-render.test.ts', 'tests/planet.test.ts', 'tests/sidestep.test.ts',
  'tests/sled-framing.test.ts', 'tests/spin.test.ts',
];
const GRAPH_DIRS = ['src', 'tests', 'scripts', 'tools'];
const CODE = /\.(?:ts|tsx|mts|js|mjs|cjs)$/;
const FULL_TRIGGERS = /^(?:package(?:-lock)?\.json|tsconfig[^/]*\.json|vite\.config\.[a-z]+|\.nvmrc|\.node-version)$/;
const MOSTLY = 0.7;
const MAX_DEPTH = Number(process.env.IF_RELATED_DEPTH || 2); // import hops between a test and a changed file // related set >= 70% of the suite: run it all

function walk(root, dir, out) {
  let entries = [];
  try {
    entries = readdirSync(join(root, dir));
  } catch {
    return out;
  }
  for (const name of entries) {
    if (name === 'node_modules' || name.startsWith('.')) continue;
    const rel = dir + '/' + name;
    let st;
    try {
      st = statSync(join(root, rel));
    } catch {
      continue;
    }
    if (st.isDirectory()) walk(root, rel, out);
    else if (CODE.test(name)) out.push(rel);
  }
  return out;
}

const SPEC = /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+|\brequire\s*\(\s*)['"]([^'"]+)['"]/g;

/** Relative import specifiers of a source text. */
export function importSpecifiers(text) {
  const out = [];
  for (const m of String(text).matchAll(SPEC)) if (m[1].startsWith('.')) out.push(m[1].replace(/\?.*$/, ''));
  return out;
}

/** Resolve a relative specifier from `fromFile` (repo-relative) to a repo-relative file in `files`, or null. */
export function resolveSpec(fromFile, spec, files) {
  const base = normalize(join(dirname(fromFile), spec)).replace(/\\/g, '/');
  const stem = base.replace(/\.(?:js|mjs|cjs)$/, '');
  const candidates = [base, stem + '.ts', stem + '.tsx', stem + '.mts', base + '.ts', base + '.tsx', base + '.js', base + '.mjs', base + '/index.ts', base + '/index.js'];
  for (const c of candidates) if (files.has(c)) return c;
  return null;
}

/** Map file -> set of files that import it (reverse edges), over the given sources. */
export function reverseGraph(sources) {
  const files = new Set(Object.keys(sources));
  const rev = new Map();
  for (const [file, text] of Object.entries(sources)) {
    for (const spec of importSpecifiers(text)) {
      const dep = resolveSpec(file, spec, files);
      if (!dep) continue;
      if (!rev.has(dep)) rev.set(dep, new Set());
      rev.get(dep).add(file);
    }
  }
  return rev;
}

/**
 * Related test files for `changed` (repo-relative paths), given `sources` {file: text} of every
 * graph file. Returns {all: true, why} or {all: false, tests: [...], why}.
 */
export function relatedTests(changed, sources, { smoke = SMOKE, slow = SLOW, maxDepth = MAX_DEPTH } = {}) {
  const isSlow = new Set(slow);
  const tests = Object.keys(sources).filter((f) => /^tests\/[^/]+\.test\.ts$/.test(f)).sort();
  const isTest = new Set(tests);
  const trigger = changed.find((f) => FULL_TRIGGERS.test(f));
  if (trigger) return { all: true, why: trigger + ' changed' };
  const rev = reverseGraph(sources);
  const hit = new Set();
  // depth 0: the changed files themselves (a changed test runs; a changed module is a seed)
  const depth = new Map();
  for (const f of changed) if (f in sources) depth.set(f, 0);
  // Tests that name a changed file in their text (files read with readFileSync, yml, fixtures).
  for (const f of changed) {
    const name = basename(f);
    if (name.length < 4) continue;
    for (const t of tests) if (t !== f && sources[t].includes(name)) hit.add(t);
  }
  // Breadth-first up the importers, at most maxDepth import hops from a changed file.
  let frontier = [...depth.keys()];
  for (let d = 0; frontier.length; d++) {
    const next = [];
    for (const f of frontier) {
      if (isTest.has(f) && (d <= 1 || !isSlow.has(f))) hit.add(f);
      if (d >= maxDepth) continue;
      for (const importer of rev.get(f) || []) if (!depth.has(importer)) {
        depth.set(importer, d + 1);
        next.push(importer);
      }
    }
    frontier = next;
  }
  for (const s of smoke) if (isTest.has(s)) hit.add(s);
  const list = [...hit].sort();
  if (tests.length && list.length >= tests.length * MOSTLY) return { all: true, why: `${list.length}/${tests.length} test files related` };
  return { all: false, tests: list, why: `${list.length}/${tests.length} test files within ${maxDepth} import hop(s) of ${changed.length} changed file(s)` };
}

export function loadSources(root) {
  const sources = {};
  for (const d of GRAPH_DIRS) for (const f of walk(root, d, [])) {
    try {
      sources[f] = readFileSync(join(root, f), 'utf8');
    } catch {
      /* unreadable: not part of the graph */
    }
  }
  return sources;
}

function parseArgs(argv) {
  const o = { base: '', head: 'HEAD', explain: false, worktree: false };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--explain') o.explain = true;
    else if (argv[i] === '--worktree') o.worktree = true;
    else if (argv[i] === '--base') o.base = argv[++i] || '';
    else if (argv[i] === '--head') o.head = argv[++i] || 'HEAD';
  }
  return o;
}

export function main(argv = process.argv.slice(2)) {
  const o = parseArgs(argv);
  const root = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
  let r;
  try {
    if (!o.base) throw new Error('no --base');
    const git = (...a) => execFileSync('git', a, { encoding: 'utf8', cwd: root });
    const changed = (o.worktree
      ? git('diff', '--name-only', git('merge-base', o.base, 'HEAD').trim()) + git('ls-files', '--others', '--exclude-standard')
      : git('diff', '--name-only', o.base, o.head))
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    r = relatedTests(changed, loadSources(root));
    if (o.explain) console.error('related-tests: changed: ' + changed.join(' '));
  } catch (e) {
    r = { all: true, why: 'could not read the diff (' + (e && e.message ? e.message.split('\n')[0] : e) + ')' };
  }
  console.error('related-tests: ' + (r.all ? 'ALL: ' : '') + r.why);
  console.log(r.all ? 'ALL' : r.tests.join('\n'));
  return r;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try {
    main();
  } catch (e) {
    console.error('related-tests: ' + (e && e.message));
    console.log('ALL');
  }
}

