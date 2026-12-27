// The Heroes screen and a hero's own screen fit without scrolling (Todd 2026-12-27): measured on phone
// sizes from a Pixel 10 Pro XL down to 360x640, system bars included.
//   PLAYWRIGHT=/path/to/node_modules/playwright node tools/heroes-fit.mjs [outdir]
import { createServer } from 'vite';
import { mkdirSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { createRequire } from 'node:module';
const out = process.argv[2] ?? `${homedir()}/if-screenshots/heroes-fit`;
mkdirSync(out, { recursive: true });
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? 'playwright');
const server = await createServer({ root: new URL('..', import.meta.url).pathname, cacheDir: `${tmpdir()}/heroes-fit-vite`, server: { port: 0, host: '127.0.0.1', fs: { strict: false } }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch();
let bad = 0;
// [width, height, status bar, navigation bar] in CSS px.
const SIZES = [[448, 997, 52, 24], [412, 915, 48, 24], [390, 844, 47, 34], [360, 740, 24, 24], [360, 640, 24, 0], [375, 667, 20, 0]];
try {
  const one = async ([width, height, top, bottom]) => {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2 });
    page.on('pageerror', e => { bad++; console.error('page error:', e.message); });
    await page.goto(server.resolvedUrls.local[0] + '?qa&hour=12&weather=clear', { timeout: 240000 });
    await page.waitForFunction(() => window.__idle, null, { timeout: 240000 });
    await page.addStyleTag({ content: `:root { --safe-area-inset-top: ${top}px; --safe-area-inset-bottom: ${bottom}px; }` });
    await page.evaluate(() => {
      const { game: g, world: w } = window.__idle; g.introSeen = true; g.hometown = true; g.peacefulView = true; w.nextEnemy = 1e9;
      g.heroes.forEach(h => { h.level = 14; }); g.gold = 123456; window.__idle.save();
    });
    await page.waitForTimeout(2000); await page.mouse.click(width / 2, height / 3); await page.waitForTimeout(500);
    await page.click('#heroes');
    await page.waitForFunction(() => document.getElementById('notice').hidden || !document.getElementById('notice').offsetHeight, null, { timeout: 30000 }).catch(() => console.log('(a toast is up)'));   // a toast shrinks the panel for a few seconds
    await page.waitForTimeout(300);
    const measure = async (sel, what) => {
      const m = await page.evaluate(s => { const e = document.querySelector(s); return { over: e.scrollHeight - e.clientHeight, wide: e.scrollWidth - e.clientWidth, h: e.clientHeight }; }, sel);
      const ok = m.over <= 0 && m.wide <= 0; if (!ok) bad++;
      if (!ok || process.env.VERBOSE) console.log(ok ? 'ok  ' : 'BAD ', `${width}x${height}`, what, JSON.stringify(m));
    };
    for (let h = 0; h < 4; h++) {
      await page.locator('.doll-tab').nth(h).click(); await page.waitForTimeout(100);
      await measure('#sheet-content', `Heroes, hero ${h}`);
      if (!h) await page.screenshot({ path: `${out}/${width}x${height}-heroes.png` });
    }
    for (let h = 0; h < 4; h++) {
      await page.locator('.doll-tab').nth(h).click(); await page.locator('.hero-card').click(); await page.waitForTimeout(300);
      await measure('.hero-view-body', `details, hero ${h}`);
      if (!h) await page.screenshot({ path: `${out}/${width}x${height}-details.png` });
      await page.click('.hv-back'); await page.waitForTimeout(200);
    }
    // The widest texts: high levels and tiers, big costs, found gear waiting. Found cards may scroll on a short phone.
    await page.evaluate(() => {
      const g = window.__idle.game; g.gold = 123456789;
      g.heroes.forEach(h => { h.level = 128; h.xp = 12345; }); g.gear.forEach(r => { r.tier = 5; r.level = 99; });
      g.stash = g.gear.map((_, i) => i === 1 ? 7 : 0);
    });
    await page.click('#close-sheet'); await page.waitForTimeout(200); await page.click('#heroes'); await page.waitForTimeout(400);
    await page.locator('.doll-tab').nth(0).click(); await page.waitForTimeout(200);
    if (height > 900) await measure('#sheet-content', 'Heroes, late game with found gear');
    for (const sel of ['.doll-tab', '.doll-btn', '.hc-meters', '.hc-line', '.pool-bar']) for (const n of await page.locator(sel).evaluateAll(es => es.filter(e => e.scrollWidth > e.clientWidth + 1).map(e => e.textContent))) { bad++; console.log('BAD ', `${width}x${height}`, sel, 'cut off:', n); }
    await page.screenshot({ path: `${out}/${width}x${height}-late.png` });
    await page.close();
  };
  // Three phones at a time.
  const queue = [...SIZES];
  await Promise.all([1, 2, 3].map(async () => { while (queue.length) await one(queue.shift()); }));
} finally { await browser.close(); await server.close(); }
if (!bad) console.log('ok: every hero, both screens, every size');
process.exitCode = bad ? 1 : 0;
