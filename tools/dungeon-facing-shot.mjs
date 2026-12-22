// The party's facing inside a wreck and a dungeon (Todd 2026-12-22): boots the real game at phone size, walks
// the squad about and saves a shot whenever a view not yet seen shows, plus crops of the party.
//   PLAYWRIGHT=/path/to/node_modules/playwright node tools/dungeon-facing-shot.mjs [outdir]
import { createServer } from 'vite';
import { mkdirSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { createRequire } from 'node:module';
const out = process.argv[2] ?? `${homedir()}/if-screenshots/dungeon-facing`;
mkdirSync(out, { recursive: true });
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? 'playwright');
const server = await createServer({ root: new URL('..', import.meta.url).pathname, cacheDir: `${tmpdir()}/df-shot-vite`, server: { port: 0, host: '127.0.0.1' }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch();
try {
  for (const kind of ['wreck', 'dungeon']) {
    const page = await (await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, hasTouch: true })).newPage();
    page.on('pageerror', e => { console.error('page error:', e.message); process.exitCode = 1; });
    await page.goto(server.resolvedUrls.local[0] + '?qa&hour=13&weather=clear', { waitUntil: 'load', timeout: 240000 });
    await page.waitForFunction(() => window.__idle, null, { timeout: 240000 });
    await page.evaluate(() => { const g = window.__idle.game; g.introSeen = true; g.hometown = true; g.seed = 7; for (const h of g.heroes) h.level = 70; window.__idle.save(); });
    await page.reload({ waitUntil: 'load', timeout: 240000 });
    await page.waitForFunction(() => window.__idle, null, { timeout: 240000 });
    await page.waitForTimeout(2500);
    await page.mouse.click(206, 300);
    console.log(kind, await page.evaluate(async kind => {
      const P = await import('/src/bigworld/places.ts');
      const w = window.__idle.world, q = P.placesOf(7).find(p => p.kind === kind);
      const ok = w.enterInterior(q ? { id: q.id, kind, name: q.name, region: q.region, p: q.p } : { id: '2:1:5:0', kind, name: 'Old Wreck', region: 2, p: window.__idle.game.world.p });
      return `${ok} ${w.inside?.plan.theme} squad=${!!w.inside?.squad}`;
    }, kind));
    const seen = new Set();
    for (let k = 0; k < 240 && seen.size < 8; k++) {
      await page.waitForTimeout(150);
      const s = await page.evaluate(() => {
        const w = window.__idle.world, i = w.inside;
        if (!i) return null;
        i.stepIn = 99; i.atBoss = false;
        return w.fighting || i.fade ? { f: [] } : { f: i.squad.w.map(h => h.face), at: w.heroAt.map(h => [h.x, h.y]) };
      });
      if (!s) break;
      if (!s.f.some(f => !seen.has(f))) continue;
      s.f.forEach(f => seen.add(f));
      const f = `${out}/${kind}-${seen.size}.png`;
      await page.screenshot({ path: f });
      console.log(f, s.f.join(' '));
    }
    console.log(kind, 'views seen', seen.size);
    await page.close();
  }
} finally { await browser.close(); await server.close(); }
