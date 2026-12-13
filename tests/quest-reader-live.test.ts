// The quest story scroll in the real game (Todd 2026-12-13): boots the game in headless Chrome at phone
// size, queues two story scenes and checks in the real DOM that a tap finishes the typing and the next
// tap turns the page, Done on the last page reads the scene and opens the next (then closes), Skip reads
// only the open scene, and Back closes the scroll without reading (tools/quest-reader-shot.mjs --check).
// Needs Playwright + Chrome, which the repo does not depend on: it runs when PLAYWRIGHT points at a
// playwright package (optionally CHROME at a browser), and is skipped otherwise.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';

const playwright = process.env.PLAYWRIGHT;

test('story scroll: reveal, page turns, Done, Skip and Back in the real game (phone size)', { skip: !playwright && 'set PLAYWRIGHT=/path/to/playwright to run the browser check', timeout: 25 * 60_000 }, () => {
  const r = spawnSync(process.execPath, ['tools/quest-reader-shot.mjs', '--check'], { encoding: 'utf8', env: process.env, timeout: 24 * 60_000, maxBuffer: 16 << 20 });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /CHECK OK/);
});
