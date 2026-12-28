// talk-zoom (2026-12-13): the World HUD's top-right cluster (the journal and the zoom slider, picked from the ⋯ menu). Boots the real
// game at phone size (412x915) and saves: the HUD, the talk log open, and the view after dragging the slider up
// (zoom out) and down (zoom in).
//   PLAYWRIGHT=/path/to/node_modules/playwright node tools/talk-zoom-shot.mjs [outdir] [prefix]
import { createServer } from 'vite';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { createRequire } from 'node:module';
const out = process.argv[2] ?? `${homedir()}/if-screenshots/talk-zoom`;
const prefix = process.argv[3] ?? 'tz';
mkdirSync(out, { recursive: true });
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT ?? 'playwright');
const server = await createServer({ root: new URL('..', import.meta.url).pathname, server: { port: 0, host: '127.0.0.1', fs: { strict: false } }, logLevel: 'error' });
await server.listen();
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
const shot = async (page, name) => { const f = `${out}/${prefix}-${name}.png`; await page.screenshot({ path: f }); console.log(f); };
try {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 1, hasTouch: true });
  const page = await ctx.newPage();
  page.on('pageerror', e => console.error('page error:', e.message));
  await page.goto(url + '?qa&hour=11&weather=clear', { waitUntil: 'load', timeout: 900000 });
  await page.waitForFunction(() => window.__idle, null, { timeout: 900000 });
  await page.evaluate(() => { const g = window.__idle.game; g.introSeen = true; g.hometown = true; for (const h of g.heroes ?? []) h.level = Math.max(h.level ?? 1, 12); window.__idle.save(); });
  await page.reload({ waitUntil: 'load', timeout: 900000 });
  await page.waitForFunction(() => window.__idle, null, { timeout: 900000 });
  await page.waitForTimeout(3000);
  await page.mouse.click(206, 300);   // dismiss the title tap
  await page.waitForTimeout(1500);
  await page.evaluate(() => { const w = window.__idle.world; w.nextEnemy = 1e9; w.enemy = null; w.zoomGoal = 0; });
  await page.waitForTimeout(Number(process.env.WAIT ?? 6000));
  await shot(page, 'hud');
  const zoom = await page.$('#zoom-knob');
  if (zoom) {
    await page.click('#tools-toggle'); await page.click('#zoom-tool');
    const drag = async (dy) => {
      const b = await zoom.boundingBox(), x = b.x + b.width / 2, y = b.y + b.height / 2;
      await page.mouse.move(x, y); await page.mouse.down();
      for (let k = 1; k <= 12; k++) { await page.mouse.move(x, y + dy * k / 12); await page.waitForTimeout(40); }
      await page.mouse.up();
    };
    await drag(-70);
    await page.waitForTimeout(400);
    await shot(page, 'zoom-dragging-out');
    await page.waitForTimeout(1600);
    console.log('zoom after up-drag', await page.evaluate(() => window.__idle.world.zoomLevel));
    await shot(page, 'zoom-out');
    await drag(140);
    await page.waitForTimeout(2000);
    console.log('zoom after down-drag', await page.evaluate(() => window.__idle.world.zoomLevel), 'saved', await page.evaluate(() => localStorage.getItem('idle-fantasy.zoom')));
    await shot(page, 'zoom-in');
    await page.click('#tool-done');
  }
  const log = await page.$('#talk-log');
  if (log) {
    // Let the party walk on and meet folk for a while (real talks), plus one town chat for the look.
    await page.evaluate(() => { const w = window.__idle.world; w.nextEnemy = 1e9; w.enemy = null; });
    await page.waitForTimeout(Number(process.env.WALK ?? 45000));
    await page.evaluate(async () => {
      const L = await import('/src/bigworld/talk-log.ts');
      const n = L.talkLog(window.__idle.game).length;
      if (n < 3) L.logTalk(window.__idle.game, { name: 'Mira', kind: 'Innkeeper', where: 'Lanternfall', lines: [{ who: 'Mira', text: 'Your usual table is free! Stew is on, and the beds are aired.' }] }, Date.now() - 7 * 60_000);
    });
    await page.click('#tools-toggle'); await log.click();
    await page.waitForTimeout(800);
    await shot(page, 'log-open');
    await page.evaluate(async () => { const B = await import('/src/ui/backstack.ts'); B.handleBack(); });
    await page.waitForTimeout(500);
    console.log('log entries', await page.evaluate(async () => (await import('/src/bigworld/talk-log.ts')).talkLog(window.__idle.game).length), 'log closed by Back:', await page.evaluate(() => !document.querySelector('.talk-log')));
  }
  await ctx.close();
} finally {
  await browser.close();
  await server.close();
}
