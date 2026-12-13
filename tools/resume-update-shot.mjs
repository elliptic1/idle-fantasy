// Update relaunch skips the splash (Todd 2026-12-12). Boots the real game at phone size twice from
// the same save: a normal launch (title splash, "Tap to continue") and a relaunch with the one-shot
// resume flag that the in-game Update sets (straight into the game). Saves a screenshot of each.
//   PLAYWRIGHT=/path/to/node_modules/playwright node tools/resume-update-shot.mjs [outdir]
import { createServer } from 'vite';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { createRequire } from 'node:module';
const out = process.argv[2] ?? `${homedir()}/if-screenshots/splash-skip`;
mkdirSync(out, { recursive: true });
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT ?? 'playwright');
const server = await createServer({ root: new URL('..', import.meta.url).pathname, server: { port: 0, host: '127.0.0.1', fs: { strict: false } }, logLevel: 'error' });
await server.listen();
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'], ...(process.env.CHROME ? { executablePath: process.env.CHROME } : {}) });
let failed = false;
try {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 1, hasTouch: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => { errors.push(e.message); console.error('page error:', e.message); });
  const ready = () => page.waitForFunction(() => window.__idle, null, { timeout: 240000 });
  await page.goto(url + '?qa', { waitUntil: 'load', timeout: 240000 });
  await ready();
  // A game past its opening (as Todd's is).
  await page.evaluate(() => { const g = window.__idle.game; g.introSeen = true; g.hometown = true; window.__idle.save(); });

  const state = () => page.evaluate(() => ({
    splash: !!document.querySelector('.intro-title'),
    booting: document.documentElement.classList.contains('booting'),
    flag: localStorage.getItem('idle-fantasy.resumeAfterUpdate'),
  }));

  // 1. Normal launch: splash.
  await page.reload({ waitUntil: 'load', timeout: 240000 });
  await ready();
  await page.waitForTimeout(4000);
  const normal = await state();
  await page.screenshot({ path: `${out}/normal-launch-splash.png` });
  console.log('normal launch', JSON.stringify(normal));
  if (!normal.splash || !normal.booting) { failed = true; console.error('FAIL: a normal launch should show the splash'); }

  // 2. Relaunch after an in-game update: the flag is set just before Play restarts the app.
  await page.evaluate(() => localStorage.setItem('idle-fantasy.resumeAfterUpdate', String(Date.now())));
  await page.reload({ waitUntil: 'load', timeout: 240000 });
  await ready();
  await page.waitForTimeout(4000);
  const resumed = await state();
  await page.screenshot({ path: `${out}/after-update-resume-no-splash.png` });
  console.log('after update', JSON.stringify(resumed));
  if (resumed.splash || resumed.booting || resumed.flag !== null) { failed = true; console.error('FAIL: the update relaunch should go straight into the game and consume the flag'); }

  // 3. The launch after that is normal again (flag consumed).
  await page.reload({ waitUntil: 'load', timeout: 240000 });
  await ready();
  await page.waitForTimeout(3000);
  const next = await state();
  console.log('next launch', JSON.stringify(next));
  if (!next.splash) { failed = true; console.error('FAIL: the next launch should show the splash again'); }
  if (errors.length) { failed = true; console.error('FAIL: page errors', errors); }
  await ctx.close();
} finally {
  await browser.close();
  await server.close();
}
process.exit(failed ? 1 : 0);
