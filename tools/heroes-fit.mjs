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
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2, reducedMotion: height > 950 ? 'reduce' : 'no-preference' });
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
      if (!h || process.env.ALL) await page.screenshot({ path: `${out}/${width}x${height}-heroes${h || ''}.png` });
    }
    for (let h = 0; h < 4; h++) {
      await page.locator('.doll-tab').nth(h).click(); await page.locator('.hero-card').click(); await page.waitForTimeout(300);
      await measure('.hero-view-body', `details, hero ${h}`);
      if (!h) await page.screenshot({ path: `${out}/${width}x${height}-details.png` });
      await page.click('.hv-back'); await page.waitForTimeout(200);
    }
    // An upgrade shows on the hero: the picked item's bar buys it, its tag and picture change.
    await page.locator('.doll-tab').nth(0).click(); await page.locator('.doll-slot').nth(1).click();
    const lv = () => page.evaluate(() => window.__idle.game.gear[1].level), was = await lv();
    await page.click('#buy-1'); await page.waitForTimeout(200);
    await page.screenshot({ path: `${out}/${width}x${height}-upgraded.png` });
    if (await lv() !== was + 1 || !await page.locator('#row-1.on.just-forged').count()) { bad++; console.log('BAD ', `${width}x${height}`, 'the picked armor was not upgraded'); }
    // The widest texts: high levels and tiers, big costs, found gear waiting. Found cards may scroll on a short phone.
    await page.evaluate(() => {
      const g = window.__idle.game; g.gold = 123456789;
      g.heroes.forEach(h => { h.level = 128; h.xp = 12345; }); g.gear.forEach(r => { r.tier = 5; r.level = 99; });
      g.stash = g.gear.map((_, i) => i === 1 ? 7 : 0);
    });
    await page.click('#close-sheet'); await page.waitForTimeout(200); await page.click('#heroes'); await page.waitForTimeout(400);
    await page.locator('.doll-tab').nth(0).click(); await page.waitForTimeout(200);
    if (height > 950) await measure('#sheet-content', 'Heroes, late game with found gear');
    for (const sel of ['.doll-tab', '.doll-btn', '.hc-meters', '.hc-line', '.pool-bar']) for (const n of await page.locator(sel).evaluateAll(es => es.filter(e => e.scrollWidth > e.clientWidth + 1).map(e => e.textContent))) { bad++; console.log('BAD ', `${width}x${height}`, sel, 'cut off:', n); }
    if (process.env.ALL) for (let h = 1; h < 4; h++) { await page.locator('.doll-tab').nth(h).click(); await page.waitForTimeout(150); await page.screenshot({ path: `${out}/${width}x${height}-late${h}.png` }); }
    await page.locator('.doll-tab').nth(0).click(); await page.waitForTimeout(150);
    await page.screenshot({ path: `${out}/${width}x${height}-late.png` });
    // What they wear is on the picture: another tier of any item changes it (no breathing: reduced motion).
    await page.addStyleTag({ content: '#sheet[data-panel="heroes"] { height: 700px !important; max-height: none !important; }' });
    if (height > 950) for (let i = 0; i < 12; i++) {
      const look = async tier => {
        await page.evaluate(([i, tier]) => { window.__idle.game.gear[i].tier = tier; }, [i, tier]);
        await page.locator('.doll-tab').nth(Math.floor(i / 3)).click(); 
        // Painted (a new canvas is 300 wide until then), at the fixed panel height set above (it moves with the HUD behind it).
        await page.waitForFunction(() => document.querySelector('.hs-scene').width !== 300);
        return page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r(document.querySelector('.hs-scene').toDataURL())))));
      };
      const a = await look(2), same = a === await look(2), b = await look(7);
      if (!same || a === b) { bad++; console.log('BAD ', `gear ${i}: tier 7 looks like tier 2 on the hero`, { same }); }
    }
    await page.close();
  };
  // Three phones at a time.
  const queue = [...SIZES];
  await Promise.all([1, 2, 3].map(async () => { while (queue.length) await one(queue.shift()); }));
} finally { await browser.close(); await server.close(); }
if (!bad) console.log('ok: every hero, both screens, every size');
process.exitCode = bad ? 1 : 0;
