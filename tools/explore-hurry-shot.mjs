// Explore This Area + Hurry (Todd 2026-12-13): boots the real game at phone size (460x1024), opens the
// World Map, taps a far spot on the globe, presses "Explore this area" on its card, and saves the HUD
// with the trip's "-> Area · ETA" bar and the Hurry button (then the Hurry menu it opens).
//   PLAYWRIGHT=/path/to/node_modules/playwright node tools/explore-hurry-shot.mjs [outdir] [prefix]
import { createServer } from 'vite';
import { mkdirSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { createRequire } from 'node:module';
const out = process.argv[2] ?? `${homedir()}/if-screenshots/explore-hurry`;
const prefix = process.argv[3] ?? 'after';
const root = new URL('..', import.meta.url).pathname;
mkdirSync(out, { recursive: true });
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT ?? 'playwright');
const server = await createServer({ root, cacheDir: `${tmpdir()}/explore-hurry-vite`, server: { port: 0, host: '127.0.0.1', fs: { strict: false } }, logLevel: 'error' });
await server.listen();
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
const W = 460, H = 1024;
try {
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1, hasTouch: true });
  const page = await ctx.newPage();
  page.setDefaultTimeout(600000);   // a loaded machine renders the WebGL world slowly
  page.on('pageerror', e => console.error('page error:', e.message));
  await page.goto(url + '?qa&hour=13&weather=clear', { waitUntil: 'load', timeout: 900000 });
  await page.waitForFunction(() => window.__idle, null, { timeout: 900000 });
  // A seasoned party with some Purple Gems (no danger halts, Hurry affordable).
  await page.evaluate(async () => {
    const E = await import('/src/economy.ts');
    const g = E.newGame(Date.now(), 7); g.introSeen = true; g.hometown = true; g.gems = { n: 60, starter: true };
    for (const h of g.heroes) h.level = 30;
    // The running game saves over localStorage on unload: update the live game and save through it.
    const live = window.__idle.game; Object.assign(live, g); window.__idle.save();
    localStorage.setItem('idle-fantasy.hints', JSON.stringify({ heroes: true, gear: true, map: true, world: true }));
  });
  await page.reload({ waitUntil: 'load', timeout: 900000 });
  await page.waitForFunction(() => window.__idle, null, { timeout: 900000 });
  await page.waitForTimeout(2500);
  await page.mouse.click(W / 2, 300);   // dismiss the title tap
  await page.evaluate(() => { const w = window.__idle.world; w.nextEnemy = 1e9; w.enemy = null; w.nextChest = 1e9; });
  await page.waitForTimeout(1000);
  // The World Map, and a far spot on the globe: tap round the globe's rim until a card offers Explore.
  await page.evaluate(() => document.getElementById('map').click());
  await page.waitForTimeout(2500);
  if (process.env.DEBUG) await page.screenshot({ path: `${out}/debug-map.png` });
  const canvas = await page.locator('.map-stage canvas, .globe canvas, #sheet canvas').filter({ visible: true }).first().boundingBox()
    ?? await page.locator('canvas').filter({ visible: true }).last().boundingBox();
  if (process.env.DEBUG) console.log('canvas', JSON.stringify(canvas), await page.evaluate(() => [...document.querySelectorAll('canvas')].map(c => `${c.className}|${c.parentElement?.className}|${c.getBoundingClientRect().width}x${c.getBoundingClientRect().height}`)));
  let ok = false;
  for (const [fx, fy] of [[0.15, 0.2], [0.85, 0.25], [0.2, 0.75], [0.8, 0.7], [0.3, 0.3], [0.7, 0.35], [0.5, 0.15]]) {
    await page.mouse.click(canvas.x + canvas.width * fx, canvas.y + canvas.height * fy);
    await page.waitForTimeout(900);
    if (process.env.DEBUG) { await page.screenshot({ path: `${out}/debug-tap-${fx}-${fy}.png` }); console.log('tap', fx, fy, await page.locator('.map-tap').count()); }
    const btn = page.locator('.map-tap .explore-btn');
    if (!(await btn.count()) || await btn.first().isDisabled()) continue;
    const name = await page.locator('.map-tap .map-card-head strong').first().textContent().catch(() => '?');
    await btn.first().click();   // the real "Explore this area" button
    await page.waitForTimeout(1500);
    const hud = await page.evaluate(() => ({ dest: document.getElementById('dest')?.textContent, hurry: !document.getElementById('hurry').hidden, id: window.__idle.game.world.dest?.id }));
    console.log('tapped', name, JSON.stringify(hud));
    if (hud.hurry) { ok = true; break; }
    // Too near for Hurry (under an hour): stop and try a farther spot.
    await page.evaluate(() => { window.__idle.world.stopExplore(); document.getElementById('map').click(); });
    await page.waitForTimeout(1500);
  }
  if (!ok) throw new Error('no far spot with Explore this area + Hurry found');
  await page.waitForTimeout(2000);
  const f1 = `${out}/${prefix}-hud.png`;
  await page.screenshot({ path: f1 });
  console.log(f1);
  await page.locator('#hurry').click();
  await page.waitForTimeout(1200);
  const f2 = `${out}/${prefix}-hurry-menu.png`;
  await page.screenshot({ path: f2 });
  console.log(f2);
} finally {
  await browser.close();
  await server.close();
}
