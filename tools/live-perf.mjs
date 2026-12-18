// Live frame rate and the adaptive quality ladder in the real game loop (boots the app at phone size).
//   PLAYWRIGHT=/path/to/node_modules/playwright node tools/live-perf.mjs [outdir] [tag]
//   env: THROTTLE=4 (CPU slowdown via CDP)  SECS=20 (how long to watch)
import { createServer } from 'vite';
import { mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { createRequire } from 'node:module';
const out = process.argv[2] ?? `${homedir()}/if-screenshots/live-perf`;
const tag = process.argv[3] ?? 'live';
mkdirSync(out, { recursive: true });
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT ?? 'playwright');
const server = await createServer({ root: new URL('..', import.meta.url).pathname, server: { port: 0, host: '127.0.0.1', fs: { strict: false } }, logLevel: 'error' });
await server.listen();
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2.625, hasTouch: true });
const page = await ctx.newPage();
page.on('pageerror', e => console.error('page error:', e.message));
if (process.env.ENHANCED) await page.addInitScript(() => localStorage.setItem('idle-fantasy.graphics','enhanced'));
await page.goto(url + '?qa', { timeout: 180000 });
await page.waitForFunction(() => window.__idle, null, { timeout: 120000 });
await page.evaluate(() => { const g = window.__idle.game; g.introSeen = true; g.hometown = true; window.__idle.save(); });
if (process.env.SEED) await page.evaluate(async seed => {
  const g = window.__idle.game, G = await import('/src/bigworld/gen.ts'), S = await import('/src/bigworld/sphere.ts');
  const p = G.nearestLand(seed,G.planet(seed).regions[54].p,400), q = G.offset(p,10,0);
  g.seed = seed; g.dragged = true;
  g.world = {p,f:S.tangent(p,q.map((v,i)=>v-p[i])),gen:7,lmNames:1};
  localStorage.setItem('idle-fantasy.weather-debug',JSON.stringify({kind:'clear',hour:12}));
  window.__idle.save();
},Number(process.env.SEED));
await page.reload({ timeout: 180000 });
await page.waitForFunction(() => window.__idle, null, { timeout: 120000 });
await page.waitForTimeout(2600);
await page.mouse.click(200, 400);
await page.waitForTimeout(3000);
// Out of the starting town onto the open road (the ray-marched overworld is what we measure).
for (let i = 0; i < 6 && await page.evaluate(() => !!window.__idle.world.interior); i++) {
  const r = await page.evaluate(() => window.__idle.leaveRect());
  if (r) await page.mouse.click((r.left + r.right) / 2, (r.top + r.bottom) / 2);
  await page.waitForTimeout(4000);
}
// Stay on the overworld while measuring (no walking into the next town).
await page.evaluate(() => { window.__idle.world.enterInterior = () => false; });
console.log('outside:', await page.evaluate(() => !window.__idle.world.interior));
if (process.env.WALK) await page.waitForTimeout(Number(process.env.WALK) * 1000);
if (process.env.THROTTLE) { const cdp = await ctx.newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', { rate: Number(process.env.THROTTLE) }); }
const secs = Number(process.env.SECS ?? 20);
const log = await page.evaluate(secs => new Promise(done => {
  const w = window.__idle.world, rows = [];
  let frames = 0, last = performance.now(), t0 = last, worst = 0;
  const tick = now => {
    frames++; worst = Math.max(worst, now - last); last = now;
    if (now - t0 >= 1000 * (rows.length + 1)) {
      const p = w.perf;
      rows.push({ t: rows.length + 1, fps: frames, worstMs: +worst.toFixed(1), step: p.step, far: Math.round(p.far), ema: +p.ema.toFixed(2), lvl: p.lvl });
      frames = 0; worst = 0;
    }
    if (now - t0 < secs * 1000) requestAnimationFrame(tick); else done(rows);
  };
  requestAnimationFrame(tick);
}), secs);
if (process.env.ENHANCED && !await page.evaluate(async () => !!(await import('/src/dimensional/mode.ts')).lighting())) throw Error('Enhanced graphics unavailable');
for (const r of log) console.log(JSON.stringify(r));
await page.screenshot({ path: `${out}/${tag}.png` });
writeFileSync(`${out}/${tag}.json`, JSON.stringify(log));
console.log(`${out}/${tag}.png`);
await browser.close(); await server.close();
