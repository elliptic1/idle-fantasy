// The airship's close zoom (Todd 2026-12-27): boots the real game at phone size, flies, zooms all the way in
// (or to the LEVELS given), by day and by night, and saves each view. Exit 1 on a page error or when
// a hero is off the deck view (behind the top HUD, the tab bar or a screen edge).
//   PLAYWRIGHT=/path/to/node_modules/playwright node tools/airship-deck-shot.mjs [outdir]
//   GL=gl-egl (a real GPU; default: SwiftShader); HOURS=11,0; ZOOMS=-1 (-1 closest .. 1 wide); LEVELS=0 (0 low .. 4 highest); TURN=0 (rad)
import { createServer } from 'vite';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { createRequire } from 'node:module';
const out = process.argv[2] ?? `${homedir()}/if-screenshots/airship-deck`;
mkdirSync(out, { recursive: true });
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? 'playwright');
const server = await createServer({ root: new URL('..', import.meta.url).pathname, server: { port: 0, host: '127.0.0.1', fs: { strict: false } }, logLevel: 'error' });
await server.listen();
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch({ ...(process.env.CHROME ? { executablePath: process.env.CHROME } : {}), args: process.env.GL ? [`--use-angle=${process.env.GL}`, '--ignore-gpu-blocklist'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const list = (v, d) => (v ?? d).split(',').map(Number);
let bad = 0;
try {
  await Promise.all(list(process.env.HOURS, '11,0').map(async hour => {
    const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 1, hasTouch: true }), page = await ctx.newPage();
    page.on('pageerror', e => { bad++; console.error('page error:', e.message); });
    await page.goto(`${url}?qa&hour=${hour}&weather=clear`, { timeout: 240000 });
    await page.waitForFunction(() => window.__idle, null, { timeout: 240000 });
    await page.evaluate(() => { const g = window.__idle.game; g.seed = 4242; g.introSeen = g.hometown = g.dragged = true; window.__idle.save(); });
    await page.reload({ timeout: 240000 });
    await page.waitForFunction(() => window.__idle, null, { timeout: 240000 });
    await page.waitForTimeout(2600);
    await page.mouse.click(200, 400);
    await page.waitForTimeout(1500);
    await page.evaluate(async () => {
      const w = window.__idle.world, Q = await import('/src/bigworld/quality.ts');
      w.tuneFrame = () => {}; w.perf = Q.newQuality();
      const orig = w.update.bind(w);
      w.update = (dt, steer) => { w.enemy = null; w.nextEnemy = 1e12; w.treasure = null; w.nextChest = 1e12; w.wander = null; w.talk = null; w.chat = null; w.arrival = null; orig(dt, steer); };
      // Aloft for good: a fresh trip for every shot (the game clock is stepped by hand, so no waiting).
      w.enterInterior = () => false;   // no wreck or town on the way
      window.__fly = (zoom, level, turn) => {
        const p = w.pos, f = w.heading, to = p.map((v, i) => v * Math.cos(0.4) + f[i] * Math.sin(0.4));
        w.flight = { to, name: 'afar', phase: 1, alt: 1, land: to, route: [to], zoom };
        if (turn && !w.__turned) { w.__turned = true; const d = w.deckScene.bind(w); w.deckScene = dt => { const s = d(dt); s.yaw = turn; return s; }; }
        for (let i = 0; i < 80; i++) { if (i === 40) { w.flight.viewReady = true; w.scout.nudge(level - w.scout.goal, false); w.flight.zoom = zoom; } w.flight.phase = 1; w.flight.alt = 1; w.update(0.1, 0); if (!w.flight) throw new Error('landed'); }
      };
    });
    for (const zoom of list(process.env.ZOOMS, '-1')) for (const alt of list(process.env.LEVELS, '0')) {
      await page.evaluate(a => window.__fly(...a), [zoom, alt, +(process.env.TURN ?? 0)]);
      await page.waitForTimeout(500);   // a few real frames
      const s = await page.evaluate(() => { const w = window.__idle.world, c = w.camera; return { hy: +c.hy.toFixed(1), px: +(c.f / c.dp).toFixed(2), dp: +c.dp.toFixed(1), frame: w.airFrame(), heroes: w.heroAt.map(h => [Math.round(h.x), Math.round(h.y)]) }; });
      const name = `h${hour}-z${zoom}-l${alt}`;
      await page.screenshot({ path: `${out}/${name}.png`, timeout: 180000 });
      console.log(name, JSON.stringify(s));
      if (zoom <= -1 && alt === 0 && s.heroes.some(([x, y]) => x < 15 || x > 165 || y < 110 || y > 282)) { bad++; console.error(`${name}: a hero is out of view`); }
    }
    await ctx.close();
  }));
} finally { await browser.close(); await server.close(); }
process.exit(bad ? 1 : 0);
