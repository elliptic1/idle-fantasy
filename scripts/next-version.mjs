#!/usr/bin/env node
// The store version for a release (release.yml).
//   - HEAD already has a vX.Y.Z tag (a re-run): that version again.
//   - else: the newest vX.Y.Z tag with patch + 1, or package.json "version" when that is higher
//     (edit package.json to 1.2.0 / 2.0.0 to bump minor / major).
// Build number (Android versionCode = iOS CFBundleVersion):
//   - With --run <n> (or GITHUB_RUN_NUMBER in release.yml): 10_000_000 + n, so every develop and main
//     build gets a strictly increasing code above all earlier store builds without colliding.
//   - Without a run number: major*1e6 + minor*1e4 + patch.
// Prints GitHub output lines: version=1.1.2  code=10000036  prev=v1.1.1
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const parse = (s) => s.replace(/^v/, '').split('.').map(Number);
const cmp = (a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
const SEMVER = /^v\d+\.\d+\.\d+$/;

export const buildNumber = (v, run = 0) => {
  const n = Number(run);
  if (Number.isFinite(n) && n > 0) return 10_000_000 + n;
  const [M, m, p] = parse(v);
  return M * 1_000_000 + m * 10_000 + p;
};

/** floor: package.json version; tags: every tag; headTags: tags on HEAD. Returns { version, prev }. */
export function nextVersion(floor, tags, headTags = []) {
  const sorted = tags.filter((t) => SEMVER.test(t)).sort((a, b) => cmp(parse(a), parse(b)));
  const onHead = headTags.filter((t) => SEMVER.test(t)).sort((a, b) => cmp(parse(a), parse(b))).at(-1);
  if (onHead) return { version: onHead.slice(1), prev: sorted.filter((t) => cmp(parse(t), parse(onHead)) < 0).at(-1) ?? '' };
  const last = sorted.at(-1);
  let v = parse(floor);
  if (last && cmp(v, parse(last)) <= 0) { const [M, m, p] = parse(last); v = [M, m, p + 1]; }
  return { version: v.join('.'), prev: last ?? '' };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const git = (...a) => execFileSync('git', a, { encoding: 'utf8' }).split('\n').filter(Boolean);
  const runIdx = process.argv.indexOf('--run');
  const run = runIdx >= 0 ? process.argv[runIdx + 1] : process.env.GITHUB_RUN_NUMBER;
  const floor = JSON.parse(readFileSync('package.json', 'utf8')).version;
  const { version, prev } = nextVersion(floor, git('tag', '-l', 'v*'), git('tag', '--points-at', 'HEAD'));
  console.log(`version=${version}\ncode=${buildNumber(version, run)}\nprev=${prev}`);
}
