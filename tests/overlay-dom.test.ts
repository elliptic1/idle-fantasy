// The real-DOM overlay check: boots the game in headless Chrome at phone size, opens the Quests,
// Heroes, Gear, Shop and Settings panels, the hero screen, the full-screen map and modal windows,
// fires claim / level-up toasts, item cards and monster banners, and fails when any message covers
// a panel, a button, the tab bar, the hint or another message (tools/overlay-shot/run.mjs; Todd
// 2026-12-12: "these pop-up messages are always covering up something").
// Needs Playwright + Chrome, which the repo does not depend on: it runs when PLAYWRIGHT points at a
// playwright package (optionally CHROME at a browser), and is skipped otherwise.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';

const playwright = process.env.PLAYWRIGHT;

test('no message ever covers a panel, a button or another message (real DOM, phone size)', { skip: !playwright && 'set PLAYWRIGHT=/path/to/playwright to run the browser check', timeout: 15 * 60_000 }, () => {
  const r = spawnSync(process.execPath, ['tools/overlay-shot/run.mjs', '--check'], { encoding: 'utf8', env: process.env, timeout: 14 * 60_000, maxBuffer: 16 << 20 });
  assert.equal(r.status, 0, r.stdout + r.stderr);
});

