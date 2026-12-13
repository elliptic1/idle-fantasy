// Root cause of "I still have to tap the splash after updating" (Todd 2026-12-13, 0.0.29 -> 0.0.30):
// a localStorage write is not on disk when setItem returns. Chromium (and so the Android WebView)
// commits localStorage in batches, rate limited to about one commit a minute; a process killed
// before that commit (Play's completeUpdate() kills the app to install) loses the value.
// This sets a value, SIGKILLs the browser N ms later, restarts it on the same profile and reads it.
// Measured 2026-12-13 (Chromium 1200 headless): lost at 300 / 1500 / 8000 / 30000 ms, kept at 70000 ms.
//   PLAYWRIGHT=/path/to/node_modules/playwright node tools/ls-flush-check.mjs [ms,ms,...]
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT ?? 'playwright');
const srv = createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end('<!doctype html><title>t</title>'); }).listen(0, '127.0.0.1');
await new Promise(r => srv.once('listening', r));
const url = `http://127.0.0.1:${srv.address().port}/`;
async function trial(delayMs) {
  const dir = mkdtempSync(tmpdir() + '/lsflush-');
  let ctx = await chromium.launchPersistentContext(dir, { headless: true });
  let page = ctx.pages()[0] ?? await ctx.newPage();
  await page.goto(url);
  await page.evaluate(() => localStorage.setItem('base', 'old'));   // an older value, long committed
  await page.waitForTimeout(8000);
  await page.evaluate(() => { localStorage.setItem('idle-fantasy.resumeAfterUpdate', String(Date.now())); });
  await page.waitForTimeout(delayMs);
  const pid = ctx.browser()?.process?.()?.pid ?? null;
  // Kill the whole browser (like Play killing the app process to install the update).
  const { execSync } = await import('node:child_process');
  const pids = execSync(`pgrep -f -- 'user-data-dir=${dir}' || true`).toString().split(/\s+/).filter(Boolean).map(Number).filter(p => p !== process.pid);
  for (const p of pids) { try { process.kill(p, 'SIGKILL'); } catch {} }
  await new Promise(r => setTimeout(r, 1000));
  ctx = await chromium.launchPersistentContext(dir, { headless: true });
  page = ctx.pages()[0] ?? await ctx.newPage();
  await page.goto(url);
  const v = await page.evaluate(() => ({ base: localStorage.getItem('base'), flag: localStorage.getItem('idle-fantasy.resumeAfterUpdate') }));
  await ctx.close();
  return v;
}
for (const d of (process.argv[2] ?? "300,1500,8000").split(",").map(Number)) console.log(`kill ${d} ms after setItem ->`, JSON.stringify(await trial(d)));
srv.close();
