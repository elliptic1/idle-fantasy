// Lively world (Todd 2026-12-13: wildflowers, farms by the towns, villagers who walk, work and chat):
// boots the real game at phone size (412x915) with the party a few tiles from a town and saves
// screenshots of the World view.
//   PLAYWRIGHT=/path/to/node_modules/playwright node tools/lively-shot.mjs [outdir] [prefix]
//   SEEDS=4242,7 (default)   BACK=9 (tiles from the farm)   HOUR=11 (clear day)   WAIT=8000 (ms)
//   SPOTS_OUT=spots.json (save the views)   SPOTS_IN=spots.json (shoot saved views: the "before" checkout)
// Each seed: the first two farms by the towns nearest the spawn; the party stands BACK tiles off one,
// looking across the field.
import { createServer } from 'vite';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { createRequire } from 'node:module';
const out = process.argv[2] ?? `${homedir()}/if-screenshots/lively-world`;
const prefix = process.argv[3] ?? 'shot';
mkdirSync(out, { recursive: true });
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT ?? 'playwright');
const server = await createServer({ root: new URL('..', import.meta.url).pathname, server: { port: 0, host: '127.0.0.1', fs: { strict: false } }, logLevel: 'error' });
await server.listen();
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
const seeds = (process.env.SEEDS ?? '4242,7').split(',').map(Number);
const hour = process.env.HOUR ?? '11';
// SPOTS_OUT=file: work out the spots (a farm by the town nearest the spawn; needs the lively code) and save them.
// SPOTS_IN=file: shoot saved spots (so a checkout without the lively code shoots the same "before" views).
import { readFileSync, writeFileSync } from 'node:fs';
const spotsIn = process.env.SPOTS_IN ? JSON.parse(readFileSync(process.env.SPOTS_IN, 'utf8')) : null;
const spotsOut = [];
const jobs = spotsIn ?? seeds.flatMap(seed => [0, 1].map(k => ({ seed, k })));
try {
  for (const job of jobs) {
    const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 1, hasTouch: true });
    const page = await ctx.newPage();
    page.on('pageerror', e => console.error('page error:', e.message));
    await page.goto(url + `?qa&hour=${hour}&weather=clear`, { waitUntil: 'load', timeout: 900000 });
    await page.waitForFunction(() => window.__idle, null, { timeout: 900000 });
    const info = await page.evaluate(async (job) => {
      const G = await import('/src/bigworld/gen.ts');
      const S = await import('/src/bigworld/sphere.ts');
      const g = window.__idle.game;
      g.introSeen = true; g.hometown = true; g.seed = job.seed;
      let spot = job.p ? job : null;
      if (!spot) {
        const A = await import('/src/bigworld/ambient/layer.ts');
        const pl = G.planet(job.seed), t0 = S.tileOf(pl.spawn), amb = new A.Ambient(job.seed);
        const cx0 = Math.floor(t0.i / G.CHUNK), cy0 = Math.floor(t0.j / G.CHUNK), towns = [];
        for (let y = cy0 - 3; y <= cy0 + 3; y++) for (let x = cx0 - 3; x <= cx0 + 3; x++) {
          if (x < 0 || y < 0 || x >= G.CHUNKS_PER_FACE || y >= G.CHUNKS_PER_FACE) continue;
          for (const q of G.generateChunk(job.seed, t0.face, x, y).pois) if (q.kind === 'town' || q.kind === 'port') towns.push(q);
        }
        towns.sort((a, b) => S.angle(a.p, pl.spawn) - S.angle(b.p, pl.spawn));
        const farms = towns.flatMap(q => amb.farmsOf(q).map(f => ({ f, q })));
        const pick = farms[job.k];
        if (!pick) return null;
        // Stand off the farm's corner on the town's side, looking across the field toward the barn.
        const { f, q } = pick;
        const sideV = f.ay.map(v => v * f.gate.side), endV = f.ax.map(v => v * -Math.sign(f.barn.a));
        const dir = S.tangent(f.c, [sideV[0] * 0.8 + endV[0] * 0.6, sideV[1] * 0.8 + endV[1] * 0.6, sideV[2] * 0.8 + endV[2] * 0.6]);
        const p = G.nearestLand(job.seed, S.walk(f.c, dir, job.back).p, 20);
        const fwd = S.tangent(p, [f.c[0] - p[0], f.c[1] - p[1], f.c[2] - p[2]]);
        spot = { seed: job.seed, k: job.k, p, f: fwd, town: q.name, farm: f.id };
      }
      g.world = { p: spot.p, f: spot.f, gen: 7, lmNames: 1 };
      for (const h of g.heroes ?? []) { h.level = Math.max(h.level ?? 1, 40); }
      window.__idle.save();
      return spot;
    }, { ...job, back: Number(process.env.BACK ?? 9) });
    if (!info) { console.log('no farm', JSON.stringify(job)); await ctx.close(); continue; }
    spotsOut.push(info);
    await page.reload({ waitUntil: 'load', timeout: 900000 });
    await page.waitForFunction(() => window.__idle, null, { timeout: 900000 });
    await page.evaluate(() => { const w = window.__idle.world; w.nextEnemy = 1e9; w.enemy = null; });
    await page.waitForTimeout(3000);
    await page.mouse.click(206, 300);   // dismiss the title tap
    // Hold the party still (the shot is of the scene, not the walk) and keep monsters away.
    // Hold the party on the spot, looking the saved way (the shot is of the scene, not the walk).
    await page.evaluate((spot) => {
      const w = window.__idle.world, g = window.__idle.game;
      w.nextEnemy = 1e9; w.enemy = null; w.manualUntil = 0; w.nextChest = 1e9; w.treasure = null;
      setInterval(() => { w.pauseUntil = w.clock + 60; g.world.f = spot.f; w.nextEnemy = 1e9; w.enemy = null; }, 50);
    }, info);
    await page.waitForTimeout(Number(process.env.WAIT ?? 8000));
    const file = `${out}/${prefix}-s${info.seed}-farm${info.k}${Number(hour) >= 19 || Number(hour) < 6 ? '-night' : ''}.png`;
    await page.screenshot({ path: file });
    console.log(file, JSON.stringify(info));
    await ctx.close();
  }
} finally {
  if (process.env.SPOTS_OUT) writeFileSync(process.env.SPOTS_OUT, JSON.stringify(spotsOut));
  await browser.close();
  await server.close();
}
