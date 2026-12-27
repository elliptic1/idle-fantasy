// XP levels heroes by itself (Todd 2026-12-27): an older save's pool is shared out with a toast, a won
// fight's XP moves the open Heroes screen's bars and levels a hero, and nothing asks for a level-up tap.
//   PLAYWRIGHT=/path/to/node_modules/playwright node tools/auto-level-shot.mjs [outdir]
import { createServer } from 'vite';
import { mkdirSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { createRequire } from 'node:module';
const out = process.argv[2] ?? `${homedir()}/if-screenshots/auto-level`;
mkdirSync(out, { recursive: true });
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? 'playwright');
const server = await createServer({ root: new URL('..', import.meta.url).pathname, cacheDir: `${tmpdir()}/auto-level-vite`, server: { port: 0, host: '127.0.0.1', fs: { strict: false } }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch();
let bad = 0;
const check = (ok, what) => { if (!ok) bad++; console.log(ok ? 'ok  ' : 'BAD ', what); };
try {
  const page = await browser.newPage({ viewport: { width: 360, height: 740 }, deviceScaleFactor: 2 });
  page.on('pageerror', e => { bad++; console.error('page error:', e.message); });
  await page.goto(server.resolvedUrls.local[0] + '?qa&hour=12&weather=clear', { timeout: 240000 });
  await page.waitForFunction(() => window.__idle, null, { timeout: 240000 });
  await page.evaluate(() => {
    const g = window.__idle.game; g.introSeen = true; g.hometown = true; g.peacefulView = true;
    g.heroes.forEach(h => { h.level = 4; delete h.xp; }); g.xp = 1000; g.xpTotal = 3000;   // an older save: 1,000 XP unspent
    window.__idle.save();
  });
  await page.reload(); await page.waitForFunction(() => window.__idle, null, { timeout: 240000 });
  await page.evaluate(() => { window.__idle.world.nextEnemy = 1e9; });
  await page.waitForTimeout(2500); await page.mouse.click(180, 250);
  await page.waitForFunction(() => /Level up!/.test(document.getElementById('notice').textContent), null, { timeout: 30000 });
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${out}/1-old-pool-toast.png` });
  const state = () => page.evaluate(() => ({ pool: window.__idle.game.xp, heroes: window.__idle.game.heroes.map(h => [h.level, Math.round(h.xp ?? 0)]), text: document.querySelector('#sheet-content')?.textContent ?? '' }));
  let s = await state();
  check(s.pool === 0 && s.heroes.every(([l, x]) => l === 5 && x === 60), `the old pool is shared: ${JSON.stringify(s.heroes)}`);
  await page.evaluate(() => { const w = window.__idle.world; w.nextEnemy = 1e9; });
  await page.click('#heroes'); await page.waitForTimeout(600);
  await page.screenshot({ path: `${out}/2-heroes.png` });
  check(!await page.locator('#level-all, [id^="level-"]').count(), 'no level-up buttons');
  // A fight won with Alden down: XP goes to the other three.
  await page.evaluate(async () => { const E = await import('/src/economy.ts'), V = await import('/src/vitals.ts'), g = window.__idle.game; V.vitalsOf(g).ko[1] = true; V.vitalsOf(g).hp[1] = 0; E.earnXp(g, 300, 'battle', V.livingOf(g)); });
  await page.waitForTimeout(700); s = await state();
  check(JSON.stringify(s.heroes.map(h => h[1])) === '[160,60,160,160]' && s.text.includes('160 / '), `standing heroes share a fight, bars follow: ${JSON.stringify(s.heroes)}`);
  await page.evaluate(async () => { const E = await import('/src/economy.ts'), g = window.__idle.game; E.earnXp(g, 100, 'battle', [0]); });
  await page.waitForTimeout(700); s = await state();
  check(s.heroes[0][0] === 6 && s.text.includes('Lv 6'), `Mira levels by herself, the open screen follows: ${JSON.stringify(s.heroes)}`);
  await page.screenshot({ path: `${out}/3-heroes-after.png` });
  await page.click('#hero-0'); await page.waitForTimeout(1500);
  await page.screenshot({ path: `${out}/4-hero.png` });
} finally { await browser.close(); await server.close(); }
process.exitCode = bad ? 1 : 0;
