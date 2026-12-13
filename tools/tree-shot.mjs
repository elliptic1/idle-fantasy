// Tree variety screenshots (2026-12-13): boots the real game at phone size (460x1024) with the party
// standing still at named spots of a seed's planet, on a clear day (or at night with NIGHT=1, or a set
// HOUR), and saves <prefix>-<name>.png for each. Works on any checkout (run it from an older one with
// ROOT=/path/to/checkout for "before" shots).
//   PLAYWRIGHT=/path/to/node_modules/playwright node tools/tree-shot.mjs [outdir] [prefix]
//   SPOTS=name:seed:region[:dx:dy[:heading]],...   (regions from tools/tree-spots.ts; region -1: the home town)
import { createServer } from 'vite';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { createRequire } from 'node:module';
const out = process.argv[2] ?? `${homedir()}/if-tree-shots`;
const prefix = process.argv[3] ?? 'shot';
mkdirSync(out, { recursive: true });
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT ?? 'playwright');
const root = process.env.ROOT ?? new URL('..', import.meta.url).pathname;
const server = await createServer({ root, configFile: `${root}/vite.config.ts`, server: { port: 0, host: '127.0.0.1', fs: { strict: false } }, logLevel: 'error' });
await server.listen();
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
const DEFAULT = 'temperate:4242:91,forest:4242:54,hills:4242:92,snow:4242:122,coast:4242:33,swamp:4242:71,desert:4242:81';
const spots = (process.env.SPOTS ?? DEFAULT).split(',').map(s => { const [name, ...n] = s.split(':'); return [name, ...n.map(Number)]; });
const hour = process.env.HOUR !== undefined ? Number(process.env.HOUR) : process.env.NIGHT ? 23 : 12;
try {
  for (const [name, seed, region, dx = 0, dy = 0, heading = 0] of spots) for (let attempt = 1; attempt <= 2; attempt++) try {
    const ctx = await browser.newContext({ viewport: { width: 460, height: 1024 }, deviceScaleFactor: 1, hasTouch: true });
    const page = await ctx.newPage();
    page.on('pageerror', e => console.error('page error:', e.message));
    await page.goto(url + '?qa', { waitUntil: 'load', timeout: 300000 });
    await page.waitForFunction(() => window.__idle, null, { timeout: 300000 });
    await page.evaluate(async ([seed, region, dx, dy, heading, hour]) => {
      const G = await import('/src/bigworld/gen.ts');
      const S = await import('/src/bigworld/sphere.ts');
      const g = window.__idle.game;
      g.introSeen = true; g.hometown = true; g.dragged = true; g.seed = seed;
      const pl = G.planet(seed);
      // Region -1: the home town (places.ts homeOf), for a look at trees beside town art.
      const P = await import('/src/bigworld/places.ts');
      const from = region < 0 ? P.homeOf(seed).p : pl.regions[region].p;
      const p = G.nearestLand(seed, G.offset(from, dx, dy), 400);
      const a = heading * Math.PI / 180, ahead = G.offset(p, Math.cos(a) * 10, Math.sin(a) * 10);
      g.world = { p, f: S.tangent(p, [ahead[0] - p[0], ahead[1] - p[1], ahead[2] - p[2]]), gen: 7, lmNames: 1 };
      for (const h of g.heroes ?? []) h.level = Math.max(h.level ?? 1, 40);
      window.__idle.save();
      localStorage.setItem('idle-fantasy.weather-debug', JSON.stringify({ kind: 'clear', hour }));
      localStorage.setItem('idle-fantasy.zoom', '0');
    }, [seed, region, dx, dy, heading, hour]);
    await page.reload({ waitUntil: 'load', timeout: 300000 });
    await page.waitForFunction(() => window.__idle, null, { timeout: 300000 });
    await page.waitForTimeout(3000);
    await page.mouse.click(230, 420);   // past the title tap
    await page.waitForTimeout(1500);
    // Stand still with no monsters (the autopilot would walk off between runs; banners cover trees).
    await page.evaluate(() => { const w = window.__idle.world, p0 = [...w.game.world.p]; window.__hold = setInterval(() => { w.game.world.p = [...p0]; w.enemy = null; w.nextEnemy = 1e12; w.manualUntil = 0; }, 16); });
    await page.waitForTimeout(Number(process.env.WAIT ?? 12000));
    const file = `${out}/${prefix}-${name}.png`;
    await page.screenshot({ path: file, timeout: 180000 });
    console.log(file, `seed ${seed} region ${region} hour ${hour}`);
    await ctx.close();
    break;
  } catch (e) {
    // A loaded machine can time a step out: try the spot once more, then go on to the next.
    console.error(`${name} attempt ${attempt} failed: ${e.message.split('\n')[0]}`);
  }
} finally {
  await browser.close();
  await server.close();
}
