// The party's lanterns and staffs at night, standing beside, under and right on top of trees and bushes:
// their shadows must run out from each light, never fill the screen (Todd 2026-12-24).
//   REGION=<region of seed 4242> (54, a forest) QUALITY=0..3 OPEN=1 (open ground only) ZOOM=<0..1> PLAYWRIGHT=/path ROOT=<checkout, for before shots> node tools/lamp-shadow-shot.mjs [outdir] [prefix]
import { createServer } from 'vite';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { createRequire } from 'node:module';
const out = process.argv[2] ?? homedir() + '/if-screenshots/lamp-shadows', prefix = process.argv[3] ?? 'after';
mkdirSync(out, { recursive: true });
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? 'playwright');
const root = process.env.ROOT ?? new URL('..', import.meta.url).pathname;
const server = await createServer({ root, cacheDir: `${out}/.vite-${prefix}`, optimizeDeps: { include: ["three"] }, configFile: `${root}/vite.config.ts`, server: { port: 0, host: '127.0.0.1', fs: { strict: false } }, logLevel: 'error' });
await server.listen();
const url = server.resolvedUrls.local[0], browser = await chromium.launch({ args: process.platform === 'darwin' ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] : [], ...(process.env.CHROME && { executablePath: process.env.CHROME }) });
try {
  const page = await (await browser.newContext({ viewport: { width: 460, height: 1024 }, hasTouch: true })).newPage();
  page.on('pageerror', e => console.error('page error:', e.message));
  page.on('console', m => { if (m.type() === 'error' || m.text().includes('Enhanced graphics')) console.error('console:', m.text()); });
  const ready = () => page.waitForFunction(() => window.__idle, null, { timeout: 240000 });
  await page.goto(url + '?qa', { timeout: 240000 }); await ready();
  await page.evaluate(async ([region, zoom]) => {
    const G = await import('/src/bigworld/gen.ts'), S = await import('/src/bigworld/sphere.ts'), g = window.__idle.game;
    g.introSeen = g.hometown = g.dragged = true; g.seed = 4242;
    const p = G.nearestLand(4242, G.planet(4242).regions[+region].p, 400), a = G.offset(p, 10, 0);
    g.world = { p, f: S.tangent(p, a.map((v, i) => v - p[i])), gen: 7, lmNames: 1 };
    window.__idle.save();
    localStorage.setItem('idle-fantasy.weather-debug', JSON.stringify({ kind: 'clear', hour: 23 }));
    localStorage.setItem('idle-fantasy.zoom', zoom);
  }, [process.env.REGION ?? 54, process.env.ZOOM ?? '0']);
  await page.reload({ timeout: 240000 }); await ready();
  await page.waitForTimeout(3000); await page.mouse.click(230, 420); await page.waitForTimeout(1500);
  await page.evaluate(LVL => {
    const w = window.__idle.world;
    w.tuneFrame = () => {}; w.perf.lvl = LVL; w.perf.step = LVL ? 2 : 1;
    window.__at = [...w.game.world.p];
    setInterval(() => { if (!window.__walk) w.game.world.p = [...window.__at]; w.enemy = null; w.nextEnemy = 1e12; w.manualUntil = 0; }, 16);
  }, Number(process.env.QUALITY ?? 0));
  await page.waitForTimeout(6000);
  if (!await page.evaluate(async () => !!(await import('/src/dimensional/mode.ts')).lighting())) throw Error('no WebGL: these shots would show the 2D fallback');
  await page.screenshot({ path: `${out}/${prefix}-open.png` });
  // Open ground (the nearest spot with nothing standing within 5 tiles): standing, then walking on.
  const open = await page.evaluate(async () => {
    const w = window.__idle.world, c = w.chart, N = Math.sqrt(c.props.length), pc = c.toChart(w.pos);
    let best = null;
    for (let y = 8; y < N - 8; y++) for (let x = 8; x < N - 8; x++) {
      const d = Math.hypot(x - pc.x, y - pc.y);
      if (best && d >= best.d) continue;
      let clear = true;
      for (let v = -5; v <= 5 && clear; v++) for (let u = -5; u <= 5; u++) if (c.props[(y + v) * N + x + u] || c.blocked(c.fromChart(x + u, y + v))) { clear = false; break; }
      if (clear) best = { d, p: c.fromChart(x + .5, y + .5) };
    }
    return best?.p;
  });
  if (open) {
    await page.evaluate(p => { window.__at = p; }, open);
    await page.waitForTimeout(2500);
    await page.screenshot({ path: `${out}/${prefix}-clear.png` });
    await page.evaluate(() => { window.__walk = true; });
    await page.waitForTimeout(1200);
    await page.screenshot({ path: `${out}/${prefix}-clear-walk.png` });
    await page.evaluate(() => { window.__walk = false; window.__at = [...window.__idle.world.game.world.p]; });
    if (process.env.OPEN) {
      await page.evaluate(() => { const w = window.__idle.world; w.startBattle({ p: w.ahead(1.2, 0), look: { archetype: 15, hue: 200, size: 3, seed: 9 }, name: 'Cinder Drake', boss: true, level: 3 }); });
      await page.waitForTimeout(1800); await page.screenshot({ path: `${out}/${prefix}-clear-battle.png` });
      process.exitCode = 0; await browser.close(); await server.close(); process.exit();
    }
  }
  // The nearest small and grown tree: stand 1.2, 0.5 and 0 tiles from its trunk.
  const spots = await page.evaluate(async () => {
    const F = await import('/src/bigworld/flora.ts'), w = window.__idle.world, c = w.chart, N = Math.sqrt(c.props.length), pc = c.toChart(w.pos), r = {};
    for (let y = 2; y < N - 2; y++) for (let x = 2; x < N - 2; x++) {
      const i = y * N + x, h = c.tid[i];
      if (c.props[i] !== F.Prop.Tree) continue;
      const px = x + .25 + ((h >>> 9) & 7) / 14, py = y + .35 + ((h >>> 12) & 7) / 14, d = Math.hypot(px - pc.x, py - pc.y), k = c.tsize[i] > 1 ? 'tree' : 'bush';
      if (d < (r[k]?.d ?? 1e9)) r[k] = { d, px, py };
    }
    return Object.entries(r).flatMap(([k, t]) => [1.2, .5, 0].map(o => [`${k}-${o}`, c.fromChart(t.px + o, t.py)]));
  });
  for (const [name, p] of spots) {
    await page.evaluate(p => { window.__at = p; }, p);
    await page.waitForTimeout(2500);
    await page.screenshot({ path: `${out}/${prefix}-${name}.png` });
    console.log(name, JSON.stringify(await page.evaluate(() => { const w = window.__idle.world; return { kind: w.shadowLight?.kind, lit: w.lastLit?.map(l => [Math.round(l.x), Math.round(l.y), l.kind]) }; })));
  }
  // A fight there: lanterns on the ground, staffs in hand.
  await page.evaluate(() => { const w = window.__idle.world; w.startBattle({ p: w.ahead(1.2, 0), look: { archetype: 15, hue: 200, size: 3, seed: 9 }, name: 'Cinder Drake', boss: true, level: 3 }); });
  for (const t of [1800, 1500]) { await page.waitForTimeout(t); await page.screenshot({ path: `${out}/${prefix}-battle-${t}.png` }); }
} finally { await browser.close(); await server.close(); }
