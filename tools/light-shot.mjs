// Party lights and cast shadows: phone-size overworld shots at pinned hours.
//   PLAYWRIGHT=/path HOURS=8,12,18,23 node tools/light-shot.mjs [outdir]
import { createServer } from 'vite';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { createRequire } from 'node:module';
const out = process.argv[2] ?? homedir() + '/if-screenshots/lights';
mkdirSync(out, { recursive: true });
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT ?? 'playwright');
const server = await createServer({ root: new URL('..', import.meta.url).pathname, server: { port: 0, host: '127.0.0.1', fs: { strict: false } }, logLevel: 'error' });
await server.listen();
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
try {
  for (const hour of (process.env.HOURS ?? '8,12,18,23').split(',')) {
    const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 1, hasTouch: true });
    const page = await ctx.newPage();
    page.on('pageerror', e => console.error('page error:', e.message));
    page.on('console', m => { if (m.type() === 'error') console.error('console:', m.text()); });
    await page.goto(url + '?qa&hour=' + hour + '&weather=clear', { waitUntil: 'load', timeout: 240000 });
    await page.waitForFunction(() => window.__idle, null, { timeout: 240000 });
    await page.evaluate(() => { const g = window.__idle.game; g.introSeen = true; window.__idle.save(); });
    await page.reload({ waitUntil: 'load', timeout: 240000 });
    await page.waitForFunction(() => window.__idle, null, { timeout: 240000 });
    await page.waitForTimeout(3000);
    await page.mouse.click(206, 300);
    await page.waitForTimeout(1500);
    await page.mouse.click(360, 34);   // skip the hometown prologue
    await page.waitForTimeout(2500);
    await page.mouse.click(206, 300);
    await page.waitForTimeout(Number(process.env.WAIT ?? 9000));
    const st = await page.evaluate(() => { const w = window.__idle.world; return { sun: w.sun, light: w.light, lv: w.partyLv, kind: w.shadowLight?.kind, casters: w.casters.length }; });
    console.log(hour, JSON.stringify(st));
    const file = `${out}/lights-h${hour}.png`;
    await page.screenshot({ path: file });
    console.log(file);
    await ctx.close();
  }
} finally { await browser.close(); await server.close(); }
