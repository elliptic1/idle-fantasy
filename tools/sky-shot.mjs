// The night sky round the planet (starglobe.ts, nightsky.ts): boots the real game at phone size, stands the
// party on open land at several distances from home on a clear midnight, and saves the view north, east,
// south and west at each. Also logs the time a frame's sky takes.
//   PLAYWRIGHT=/path/to/node_modules/playwright CHROME=<chrome> node tools/sky-shot.mjs [outdir]
//   ZOOM=-1 (the low chase camera, most sky) .. 0 .. 1; KIND=clear|rain|storm; HOUR=0; FAR=5,45,cold (degrees from home, or the coldest land)
import { createServer } from 'vite';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { createRequire } from 'node:module';
const out = process.argv[2] ?? `${homedir()}/if-screenshots/sky`;
mkdirSync(out, { recursive: true });
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? 'playwright');
const server = await createServer({ root: new URL('..', import.meta.url).pathname, server: { port: 0, host: '127.0.0.1', fs: { strict: false } }, logLevel: 'error' });
await server.listen();
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
const env = { zoom: process.env.ZOOM ?? '-1', kind: process.env.KIND ?? 'clear', hour: +(process.env.HOUR ?? 0) };
try {
  // Two places at a time, each in its own browser profile.
  const fars = (process.env.FAR ?? '5,45,90,130').split(',');
  const run = async () => { for (let far; (far = fars.shift()) !== undefined;) await shoot(far); };
  const shoot = async far => {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, hasTouch: true }), page = await ctx.newPage();
  page.on('pageerror', e => console.error('page error:', e.message));
  await page.goto(url + '?qa', { timeout: 240000 });
  {
    await page.waitForFunction(() => window.__idle, null, { timeout: 240000 });
    const lat = await page.evaluate(async ({ far, env }) => {
      const G = await import('/src/bigworld/gen.ts'), S = await import('/src/bigworld/sphere.ts');
      const g = window.__idle.game;
      g.seed = 4242;
      const home = G.planet(g.seed).spawn, rs = G.planet(g.seed).regions.filter(r => { const b = G.biomeAt(g.seed, r.p, home, G.planet(g.seed).seaLevel); return b === 0 || b === 2 || b === 4 || b === 6; });   // open country
      const near = rs.reduce((b, r) => Math.abs(S.angle(r.p, home) * 180 / Math.PI - far) < Math.abs(S.angle(b.p, home) * 180 / Math.PI - far) ? r : b);
      const at = far === 'cold' ? G.planet(g.seed).regions.reduce((b, r) => G.climateLat(g.seed, r.p) > G.climateLat(g.seed, b.p) ? r : b) : near;
      const p = G.nearestLand(g.seed, at.p, 400), ahead = G.offset(p, 10, 0);
      g.world = { p, f: S.tangent(p, ahead.map((v, i) => v - p[i])), gen: 7, lmNames: 1 };
      g.introSeen = g.hometown = g.dragged = true;
      window.__idle.save();
      localStorage.setItem('idle-fantasy.weather-debug', JSON.stringify({ kind: env.kind, hour: env.hour }));
      localStorage.setItem('idle-fantasy.zoom', env.zoom);
      return G.climateLat(g.seed, p);
    }, { far, env });
    await page.reload({ timeout: 240000 });
    await page.waitForFunction(() => window.__idle, null, { timeout: 240000 });
    await page.waitForTimeout(2600);
    await page.mouse.click(200, 400);
    await page.waitForTimeout(1500);
    await page.evaluate(async () => {
      const N = await import('/src/bigworld/north.ts'), S = await import('/src/bigworld/sphere.ts');
      const w = window.__idle.world, p0 = [...w.pos];
      setInterval(() => { w.game.world.p = [...p0]; w.enemy = null; w.nextEnemy = 1e12; }, 16);
      w.cameraUp = function () { return S.turn(this.pos, N.northAt(this.pos, this.planet.spawn), window.__faceAz ?? 0); };
      const n = w.nightSky; window.__sky = [];
      for (const k of ['open', 'close', 'shine']) { const f = n[k].bind(n); n[k] = (...a) => { const t = performance.now(); f(...a); window.__sky.push(performance.now() - t); }; }
    });
    for (const [name, az] of [['n', 0], ['e', 90], ['s', 180], ['w', 270]]) {
      await page.evaluate(a => { window.__faceAz = a * Math.PI / 180; }, az);
      await page.waitForTimeout(1500);
      await page.screenshot({ path: `${out}/${String(far).padStart(3, '0')}-${name}.png`, timeout: 180000 });
    }
    const ms = await page.evaluate(() => window.__sky.reduce((a, b) => a + b, 0) / (window.__sky.length / 3));
    console.log(`${far}° from home, climate latitude ${lat.toFixed(2)}: sky ${ms.toFixed(2)} ms a frame`);
  }
  await ctx.close();
  };
  await Promise.all([run(), run()]);
} finally { await browser.close(); await server.close(); }
