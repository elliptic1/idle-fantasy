// Town night lighting: phone-size shots inside a town at pinned hours.
//   PLAYWRIGHT=/path node tools/town-night-shot.mjs [outdir] [prefix]
import { createServer } from 'vite';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { createRequire } from 'node:module';
const out = process.argv[2] ?? homedir() + '/if-screenshots/town-night';
const prefix = process.argv[3] ?? 'town';
mkdirSync(out, { recursive: true });
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT ?? 'playwright');
const server = await createServer({ root: new URL('..', import.meta.url).pathname, server: { port: 0, host: '127.0.0.1', fs: { strict: false } }, logLevel: 'error' });
await server.listen();
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
const hours = (process.env.HOURS ?? '12,17.3,0').split(',');
const seed = Number(process.env.SEED ?? 4242);
try {
  for (const hour of hours) {
    const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 1, hasTouch: true });
    const page = await ctx.newPage();
    page.on('pageerror', e => console.error('page error:', e.message));
    page.on('console', m => { if (m.type() === 'error') console.error('console:', m.text()); });
    await page.goto(url + '?qa&hour=' + hour + '&weather=clear', { waitUntil: 'load', timeout: 240000 });
    await page.waitForFunction(() => window.__idle, null, { timeout: 240000 });
    const info = await page.evaluate(async (seed) => {
      const P = await import('/src/bigworld/places.ts');
      const g = window.__idle.game;
      g.introSeen = true; g.hometown = true; g.seed = seed;
      for (const h of g.heroes ?? []) h.level = Math.max(h.level ?? 1, 40);
      const home = P.homeOf(seed);
      window.__idle.save();
      return { home: { id: home.id, kind: home.kind, name: home.name, region: home.region }, towns: P.placesOf(seed).filter(p => p.kind === 'town').slice(0, 5).map(p => p.name) };
    }, seed);
    console.log(JSON.stringify(info));
    await page.reload({ waitUntil: 'load', timeout: 240000 });
    await page.waitForFunction(() => window.__idle, null, { timeout: 240000 });
    await page.waitForTimeout(3000);
    await page.mouse.click(206, 300);
    await page.waitForTimeout(4000);
    const r = await page.evaluate(async (want) => {
      const P = await import('/src/bigworld/places.ts');
      const w = window.__idle.world, g = window.__idle.game;
      const towns = P.placesOf(g.seed).filter(p => p.kind === 'town' || p.kind === 'port');
      const t = want ? towns.find(p => p.name === want) ?? towns[0] : towns[0];
      const ok = w.enterInterior({ id: t.id, kind: t.kind, name: t.name, region: t.region, p: t.p });
      return { ok, name: t.name, kind: t.kind, inside: w.inside?.plan?.kind, roofs: w.inside?.roofs?.length };
    }, process.env.TOWN ?? '');
    console.log('enter', JSON.stringify(r));
    await page.waitForTimeout(Number(process.env.WAIT ?? 8000));
    const st = await page.evaluate(() => { const w = window.__idle.world; return { inside: w.inside?.plan?.kind, name: w.inside?.plan?.name, roofs: w.inside?.roofs?.length, x: w.inside?.x, y: w.inside?.y, light: w.light, tint: w.skyTint }; });
    console.log(JSON.stringify(st));
    const file = out + '/' + prefix + '-h' + hour + '.png';
    await page.screenshot({ path: file });
    console.log(file);
    await ctx.close();
  }
} finally { await browser.close(); await server.close(); }
