// Lava fields (Todd 2026-12-12: "I'm in the lava fields but there's no lava"): boots the real game at
// phone size (412x915) with the party standing in a lava region and saves screenshots of the World view.
//   PLAYWRIGHT=/path/to/node_modules/playwright node tools/lava-shot.mjs [outdir] [prefix]
//   SPOTS=seed:region:dx:dy[:heading],...  (default: a few lava regions of seeds 4242 and 7)
// Each spot: the party at the walkable tile nearest (dx, dy) tiles from the region's seed point.
import { createServer } from 'vite';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { createRequire } from 'node:module';
const out = process.argv[2] ?? `${homedir()}/if-screenshots/lava-fields`;
const prefix = process.argv[3] ?? 'shot';
mkdirSync(out, { recursive: true });
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT ?? 'playwright');
const server = await createServer({ root: new URL('..', import.meta.url).pathname, server: { port: 0, host: '127.0.0.1', fs: { strict: false } }, logLevel: 'error' });
await server.listen();
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
const spots = (process.env.SPOTS ?? '4242:1169:0:0:0,7:787:0:0:0').split(',').map(s => s.split(':').map(Number));
try {
  for (const [seed, region, dx, dy, heading = 0] of spots) {
    const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 1, hasTouch: true });
    const page = await ctx.newPage();
    page.on('pageerror', e => console.error('page error:', e.message));
    await page.goto(url + '?qa' + (process.env.HOUR ? `&hour=${process.env.HOUR}&weather=clear` : ''), { waitUntil: 'load', timeout: 240000 });
    await page.waitForFunction(() => window.__idle, null, { timeout: 240000 });
    const info = await page.evaluate(async ([seed, region, dx, dy, heading, near, zoom]) => {
      const G = await import('/src/bigworld/gen.ts');
      const S = await import('/src/bigworld/sphere.ts');
      const g = window.__idle.game;
      g.introSeen = true; g.hometown = true; g.seed = seed;
      const pl = G.planet(seed);
      let p = G.nearestLand(seed, G.offset(pl.regions[region].p, dx, dy), 400);
      const a = heading * Math.PI / 180;
      let ahead = G.offset(p, Math.cos(a) * 10, Math.sin(a) * 10);
      if (near) {
        // Face the nearest lava, standing `near` tiles back from it.
        const t = S.tileOf(p), cx = Math.floor(t.i / G.CHUNK), cy = Math.floor(t.j / G.CHUNK);
        let best = null, bd = Infinity;
        for (let y = cy - 3; y <= cy + 3; y++) for (let x = cx - 3; x <= cx + 3; x++) {
          const c = G.generateChunk(seed, t.face, x, y);
          for (let k = 0; k < c.tiles.length; k++) if (c.tiles[k] === G.Tile.Lava) {
            const q = S.tileCenter(t.face, x * G.CHUNK + (k % G.CHUNK), y * G.CHUNK + Math.floor(k / G.CHUNK)), dd = S.angle(q, p);
            if (dd < bd) { bd = dd; best = q; }
          }
        }
        if (best) {
          const back = S.tangent(best, [p[0] - best[0], p[1] - best[1], p[2] - best[2]]);
          const r = S.walk(best, back, near);
          p = G.nearestLand(seed, r.p, 40);
          ahead = best;
        }
      }
      g.world = { p, f: S.tangent(p, [ahead[0] - p[0], ahead[1] - p[1], ahead[2] - p[2]]), gen: 7, lmNames: 1 };
      // Strong heroes, so the shot is not a fight or a wipe.
      for (const h of g.heroes ?? []) { h.level = Math.max(h.level ?? 1, 40); }
      window.__idle.save();
      if (zoom !== undefined) localStorage.setItem('idle-fantasy.zoom', String(zoom));
      return { name: pl.regions[region].name, palette: pl.regions[region].palette };
    }, [seed, region, dx, dy, heading, Number(process.env.NEAR ?? 0), process.env.ZOOM === undefined ? undefined : Number(process.env.ZOOM)]);
    await page.reload({ waitUntil: 'load', timeout: 240000 });
    await page.waitForFunction(() => window.__idle, null, { timeout: 240000 });
    // No monsters for the shot (their banners and fights would cover the ground).
    await page.evaluate(() => { const w = window.__idle.world; w.nextEnemy = 1e9; w.enemy = null; });
    await page.waitForTimeout(3000);
    await page.mouse.click(206, 300);   // dismiss the title tap
    await page.evaluate(() => { const w = window.__idle.world; w.nextEnemy = 1e9; w.enemy = null; w.manualUntil = 0; });
    await page.waitForTimeout(Number(process.env.WAIT ?? 9000));
    const live = await page.evaluate(async () => {
      const G = await import('/src/bigworld/gen.ts');
      const g = window.__idle.game, w = window.__idle.world;
      const p = g.world.p, pl = G.planet(g.seed), r = G.regionAt(g.seed, p);
      return { seed: g.seed, region: r, name: pl.regions[r].name, palette: pl.regions[r].palette, pos: w?.pos };
    });
    console.log('live', JSON.stringify(live));
    const file = `${out}/${prefix}-${process.env.HOUR ? (Number(process.env.HOUR) >= 7 && Number(process.env.HOUR) < 19 ? 'day' : 'night') : 'now'}${process.env.ZOOM ? '-zoom' + process.env.ZOOM : ''}-s${seed}-r${region}-${dx}_${dy}-h${heading}.png`;
    await page.screenshot({ path: file });
    console.log(file, JSON.stringify(info));
    await ctx.close();
  }
} finally {
  await browser.close();
  await server.close();
}
