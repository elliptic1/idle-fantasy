// Planet world-gen screenshots (2026-12-13, planet-worldgen): the real app at phone size, fog of war
// cleared, showing the globe, the World Map at a few zooms and the overworld at chosen spots.
//   PLAYWRIGHT=/path/to/node_modules/playwright CHROME=/usr/bin/google-chrome node tools/planet-shot.mjs [outdir] [tag]
//   env: SEED (default 7), HOUR (fixed hour of day, clear weather), SHOTS (comma list, default 'globe,map16,map256,world'),
//        SPOT=x,y,z (unit vector: put the party there), NAME (file name suffix for world shots)
// Shot names: globe (zoom 1), mapN (World Map at zoom N, centred on the party), world (the overworld).
import { createServer } from 'vite';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { createRequire } from 'node:module';
const out = process.argv[2] ?? `${homedir()}/if-screenshots/planet-worldgen`;
const tag = process.argv[3] ?? 'shot';
mkdirSync(out, { recursive: true });
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT ?? 'playwright');
const SEED = Number(process.env.SEED ?? 7);
const SHOTS = (process.env.SHOTS ?? 'globe,map16,map256,world').split(',');
const SPOT = process.env.SPOT ? process.env.SPOT.split(',').map(Number) : null;
const NAME = process.env.NAME ?? '';
const server = await createServer({ root: new URL('.', import.meta.url).pathname + '..', server: { port: 0, host: '127.0.0.1' }, logLevel: 'error' });
await server.listen();
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
try {
  const ctx = await browser.newContext({ viewport: { width: 460, height: 1024 }, deviceScaleFactor: 1 });
  const seedPage = await ctx.newPage();
  await seedPage.goto(url, { waitUntil: 'commit', timeout: 240000 });
  const json = await seedPage.evaluate(async ([seed, spot]) => {
    const E = await import('/src/economy.ts');
    const M = await import('/src/bigworld/migrate.ts');
    const S = await import('/src/bigworld/sphere.ts');
    const g = E.newGame(Date.now(), seed); g.introSeen = true; g.hometown = true;
    g.world = M.freshWorld(seed);
    g.world.regions = btoa(String.fromCharCode(255).repeat(200));
    if (spot) { g.world.p = S.norm(spot); g.world.f = S.tangent(g.world.p, [0, 0, 1]); }
    g.modules = { ...(g.modules ?? {}), mapui: { version: 1, legend: true } };
    return JSON.stringify(g);
  }, [SEED, SPOT]);
  await seedPage.close();
  await ctx.addInitScript(([json]) => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.clear(); localStorage.setItem('idle-fantasy.v2', json); localStorage.setItem('idle-fantasy.hints', JSON.stringify({ heroes: true, gear: true, map: true, world: true })); } }, [json]);
  const p = await ctx.newPage();
  p.on('pageerror', e => console.error('page error:', e.message));
  // HOUR: a fixed time of day and clear weather (weather.ts ?hour= / ?weather=), so before and after match.
  await p.goto(url + '?qa' + (process.env.HOUR ? `&weather=clear&hour=${process.env.HOUR}` : ''), { waitUntil: 'load', timeout: 240000 });
  // The title screen: wait for it (slow under load), tap through, and wait for the game's Map button.
  await p.waitForSelector('.intro-hit', { timeout: 240000 }).catch(() => {});
  for (let k = 0; k < 10 && await p.locator('.intro-hit').count(); k++) { await p.click('.intro-hit', { timeout: 30000 }).catch(() => {}); await p.waitForTimeout(3000); }
  await p.waitForSelector('#map', { timeout: 240000 });
  await p.waitForTimeout(4000);
  for (const shot of SHOTS) {
    const file = `${out}/${tag}-${shot}${NAME ? '-' + NAME : ''}.png`;
    if (shot === 'world') {
      // Back to the overworld: leave full-screen map and close the sheet (the World tab).
      await p.evaluate(() => { document.querySelector('.map-fab-exit')?.click(); });
      await p.waitForTimeout(800);
      await p.evaluate(() => { document.getElementById('world-tab')?.click(); const b = document.querySelector('.sheet .close, .sheet-close'); if (b) b.click(); });
      await p.waitForTimeout(6000);
      await p.screenshot({ path: file, timeout: 240000 });
      console.log(file);
      continue;
    }
    const zoom = shot === 'globe' ? 1 : Number(shot.replace('map', ''));
    if (!(await p.locator('.planet.globe').count())) {
      await p.evaluate(() => document.getElementById('map').click());
      await p.waitForTimeout(1500);
      await p.evaluate(() => { const b = [...document.querySelectorAll('.map-tools button')].pop(); b?.click(); });
      await p.waitForTimeout(800);
    }
    // Zoom with the − / + buttons (halve / double) from wherever the view is.
    const press = t => p.evaluate(t => [...document.querySelectorAll('.map-fab, .map-tools button')].find(b => b.getAttribute('aria-label') === (t === '+' ? 'Zoom in' : 'Zoom out') || b.textContent === t)?.click(), t);
    if (!globalThis.northed) { globalThis.northed = 1; await p.evaluate(() => document.querySelector('.map-fab-north')?.click()); await p.waitForTimeout(1500); }
    globalThis.mapZ ??= 6;
    for (let k = 0; k < 20; k++) {
      const c = globalThis.mapZ;
      if (zoom < c / 1.4) { await press('−'); globalThis.mapZ = Math.max(1, c / 2); }
      else if (zoom > c * 1.4) { await press('+'); globalThis.mapZ = c * 2; }
      else break;
      await p.waitForTimeout(400);
    }
    const z = globalThis.mapZ;
    // Let the fine terrain cells and the rivers fill in.
    await p.waitForTimeout(9000);
    await p.screenshot({ path: file, timeout: 240000 });
    console.log(file, 'zoom', z);
  }
} finally {
  await browser.close();
  await server.close();
}
