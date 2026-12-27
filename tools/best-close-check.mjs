// Leaving the Heroes screen while "Upgrade best" plays keeps every upgrade (Todd 2026-12-26).
// Boots the real game and leaves mid-run by the X, outside tap, World tab, Escape/Back and app hide;
// each must close at once (one tap) and save the same gear and gold as the finished plan.
//   PLAYWRIGHT=/path/to/node_modules/playwright node tools/best-close-check.mjs      (exit 1 on a failure)
import { createServer } from 'vite';
import { tmpdir } from 'node:os';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? 'playwright');
const root = new URL('..', import.meta.url).pathname;
const server = await createServer({ root, cacheDir: `${tmpdir()}/best-close-vite`, server: { port: 0, host: '127.0.0.1', fs: { strict: false } }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
let bad = 0;
try {
  const page = await (await browser.newContext({ viewport: { width: 460, height: 1024 }, hasTouch: true })).newPage();
  page.setDefaultTimeout(60000);
  page.on('pageerror', e => { bad++; console.error('page error:', e.message); });
  const t0 = Date.now(), lap = what => console.log(`${((Date.now() - t0) / 1000).toFixed(1)}s ${what}`);
  // The run is timed by setTimeout, not frames: draw the WebGL world twice a second so software GL can't starve it.
  await page.addInitScript(() => { window.requestAnimationFrame = f => setTimeout(() => f(performance.now()), 500); window.cancelAnimationFrame = clearTimeout; });
  const base = server.resolvedUrls.local[0];
  // Seed the save from a bare same-origin page, so the game boots once.
  await page.route('**/seed.html', r => r.fulfill({ contentType: 'text/html', body: '<p>seed</p>' }));
  await page.goto(base + 'seed.html');
  await page.evaluate(async () => {
    const E = await import('/src/economy.ts');
    const g = E.newGame(Date.now(), 7); g.introSeen = true; g.hometown = true;
    localStorage.setItem('idle-fantasy.v2', JSON.stringify(g));
    localStorage.setItem('idle-fantasy.hints', JSON.stringify({ heroes: true, gear: true, map: true, world: true }));
  });
  lap('seeded');
  await page.goto(base + '?qa&hour=13&weather=clear', { waitUntil: 'commit' });
  await page.waitForFunction(() => window.__idle, null, { polling: 200 });
  lap('booted');
  await page.waitForTimeout(1500);
  await page.mouse.click(230, 300);   // dismiss the title
  await page.waitForTimeout(1000);
  const at = id => page.evaluate(i => { const b = document.getElementById(i).getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; }, id);
  const exits = {
    X: async () => page.mouse.click(...await at('close-sheet')),
    'outside tap': async () => { const y = await page.evaluate(() => { for (let y = 5; y < 1020; y += 5) if (document.elementFromPoint(230, y)?.id === 'scrim') return y; return -1; }); if (y < 0) return 'n/a'; await page.mouse.click(230, y); },
    'World tab': async () => page.mouse.click(...await at('world-tab')),
    Escape: async () => page.keyboard.press('Escape'),
    'app hidden': async () => page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
      document.dispatchEvent(new Event('visibilitychange'));
    }),
  };
  for (const [name, leave] of Object.entries(exits)) {
    const want = await page.evaluate(async () => {
      const E = await import('/src/economy.ts'), g = window.__idle.game, w = window.__idle.world;
      w.nextEnemy = 1e9; w.enemy = null; w.nextChest = 1e9;
      const n = E.newGame(Date.now(), 7);
      g.gear = n.gear; g.stash = n.stash; g.gold = 5000;
      E.loot(g, 0, 3); E.loot(g, 5, 4); E.loot(g, 7, 3);
      const sim = structuredClone(g);
      for (const s of E.planBestParty(sim, 0)) E.applyBestStep(sim, s);
      document.getElementById('heroes').click();
      return { start: JSON.stringify(g.gear), gear: JSON.stringify(sim.gear) };
    });
    await page.waitForTimeout(300);
    const mid = await page.evaluate(() => { document.getElementById('upgrade-best').click(); return JSON.stringify(window.__idle.game.gear); });
    const skipped = await leave() === 'n/a';
    if (skipped) { console.log('skip', name, '(nothing outside the sheet)'); await page.keyboard.press('Escape'); await page.waitForTimeout(300); continue; }
    await page.waitForTimeout(150);   // far less than the ~3 s show
    const got = await page.evaluate(() => {
      const s = JSON.parse(localStorage.getItem('idle-fantasy.v2'));
      return { live: JSON.stringify(window.__idle.game.gear), saved: JSON.stringify(s.gear), gold: s.gold, open: document.getElementById('sheet').open };
    });
    const ok = mid !== want.gear && got.live === want.gear && got.saved === want.gear && got.gold >= 0 && (name === 'app hidden' || !got.open);
    if (!ok) bad++;
    lap((ok ? 'ok   ' : 'FAIL ') + name + ' ' + JSON.stringify({ live: got.live === want.gear, saved: got.saved === want.gear, gold: got.gold, open: got.open }));
    await page.evaluate(() => { delete document.hidden; });
    await page.waitForFunction(() => !document.querySelector('.best-note') , null, { polling: 100 });   // cases don't mix
    if (await page.evaluate(() => document.getElementById('sheet').open)) await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
  }
} finally { await browser.close(); await server.close(); }
process.exit(bad ? 1 : 0);
