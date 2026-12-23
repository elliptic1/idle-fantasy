// 2026-12-22: frames of the zoom out into the World Map and back (bigworld/mapfade.ts), at phone size, with
// what each step cost. The last world frame and the Map's first must show the same ground in the same place.
//   PLAYWRIGHT=/path/to/node_modules/playwright node tools/map-fade-shot.mjs [outdir] [hour] [--wheel | --x]
//   (no pictures: --wheel checks the mouse wheel both ways, --x the close button while the map flies home)
import { createServer } from 'vite';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { createRequire } from 'node:module';
const out = process.argv[2] ?? `${homedir()}/if-screenshots/map-fade`, hour = process.argv[3] ?? '13';
mkdirSync(out, { recursive: true });
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? 'playwright');
const server = await createServer({ root: new URL('..', import.meta.url).pathname, server: { port: 0, host: '127.0.0.1', hmr: false }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
let failed = false;
try {
  const url = server.resolvedUrls.local[0] + `?qa&hour=${hour}&weather=clear`;
  const boot = async () => {
    const page = await (await browser.newContext({ viewport: { width: 412, height: 915 }, hasTouch: true })).newPage();
    page.on('pageerror', e => { failed = true; console.error('page error:', e.message); });
    page.on('console', m => { if (/draw failed/.test(m.text())) { failed = true; console.error(m.text()); } });
    const up = () => page.waitForFunction(() => window.__idle, null, { timeout: 60000 });
    await page.goto(url); await up();
    await page.evaluate(() => { const g = window.__idle.game; g.introSeen = true; g.hometown = true; g.peacefulView = true; window.__idle.save(); });
    await page.reload(); await up();
    await page.waitForTimeout(2500); await page.mouse.click(200, 300); await page.waitForTimeout(800);
    return page;
  };
  const x = process.argv.includes('--x');
  if (x || process.argv.includes('--wheel')) {
    // The wheel out and in again, and X pressed while the map flies home.
    const page = await boot(), full = on => page.waitForFunction(on => document.body.classList.contains('map-full') === on, on, { timeout: 60000 });
    const check = (ok, what) => { console.log(ok ? 'ok' : 'FAILED', what); if (!ok) failed = true; };
    const sheet = () => page.evaluate(() => document.getElementById('sheet').open);
    await page.evaluate(() => { const w = window.__idle.world; w.nextEnemy = 1e9; w.zoomGoal = 1; w.scout.set('high', true); });
    // Sent straight to the page: a slow machine would merge several real notches into one.
    const wheel = (n, dy) => page.evaluate(([n, dy]) => { for (let i = 0; i < n; i++) (document.querySelector('.map-stage .globe') ?? document.getElementById('world')).dispatchEvent(new WheelEvent('wheel', { deltaY: dy, bubbles: true, cancelable: true })); }, [n, dy]);
    const flying = () => page.evaluate(() => !!document.querySelector('.map-homing'));
    await wheel(8, 100);
    await full(true); check(true, 'the wheel opens the map');
    await page.waitForTimeout(1500);
    if (!x) {
    await wheel(4, -100);
    await full(false); await page.waitForFunction(() => !document.getElementById('sheet').open && window.__idle.world.scout.level === 4, null, { timeout: 60000 }); check(!await sheet(), 'the wheel comes back to the world, notches during the flight and all');
    throw null;   // done
    }
    await wheel(2, -100);
    const homing = await flying();
    await page.evaluate(() => document.querySelector('.map-fab-exit').click()); await page.waitForTimeout(1500);
    check(homing && await sheet() && !await page.evaluate(() => document.body.classList.contains('map-full')), 'X during the flight keeps the map, as its panel');
    await page.keyboard.press('Escape'); await page.waitForTimeout(500);
    check(!await sheet() && await page.evaluate(() => getComputedStyle(document.querySelector('.hud')).opacity === '1'), 'Back: the world, its HUD in full');
    throw null;   // done
  }
  const page = await boot();
  const shot = async n => { await page.screenshot({ path: `${out}/${n}.png` }); };
  const state = () => page.evaluate(() => { const s = window.__idle.world.scout; return { level: +s.level.toFixed(3), fade: +s.fade.toFixed(2), full: document.body.classList.contains('map-full') }; });
  await page.evaluate(() => { const w = window.__idle.world; w.nextEnemy = 1e9; w.zoomGoal = 1; w.scout.set('high', true); });
  await page.waitForTimeout(4000);
  await shot('0-high');
  // Hold the pull at points on the way over, as fingers would.
  for (const l of [4.2, 4.35, 4.5, 4.7, 5]) {
    await page.evaluate(l => { const s = window.__idle.world.scout; s.nudge(l - s.goal, true); s.level = l; }, l);
    await page.waitForTimeout(250);
    await shot(`1-world-${l.toFixed(2)}`); console.log(l, JSON.stringify(await state()));
  }
  await page.evaluate(() => window.__idle.world.scout.release());
  await page.waitForFunction(() => document.body.classList.contains('map-full'), null, { timeout: 60000 });
  await page.waitForTimeout(60); await shot('2-map-first');
  await page.waitForTimeout(2500); await shot('3-map-settled');
  // Turn the map with a two-finger twist, then pinch back in: it must fly back and become the world again.
  const touch = async (type, a, r) => page.evaluate(([type, a, r]) => {
    const c = document.querySelector('.map-stage .globe'), x = 206, y = 450;
    c.setPointerCapture = () => {};
    [0, Math.PI].forEach((o, i) => c.dispatchEvent(new PointerEvent(type, { pointerId: 90 + i, clientX: x + Math.cos(a + o) * r, clientY: y + Math.sin(a + o) * r, bubbles: true })));
  }, [type, a, r]);
  await touch('pointerdown', 0, 90);
  for (let k = 1; k <= 12; k++) await touch('pointermove', k * 0.07, 90);
  await page.waitForTimeout(200); await shot('4-map-twisted');
  for (let k = 1; k <= 12; k++) await touch('pointermove', 0.84, 90 + k * 6);
  await touch('pointerup', 0.84, 162);
  for (let i = 0; i < 9; i++) { await page.waitForTimeout(110); await shot(`5-back-${i}`); console.log('back', i, JSON.stringify(await state())); }
  await page.waitForFunction(() => !document.body.classList.contains('map-full') && window.__idle.world.scout.level === 4, null, { timeout: 60000 }).catch(() => {}); await shot('6-world'); const end = await state(); console.log('end', JSON.stringify(end));
  if (end.full || end.level !== 4) { failed = true; console.error('did not come back to the high view'); }
} catch (e) { if (e) { failed = true; console.error(e); } } finally { await browser.close(); await server.close(); }
process.exit(failed ? 1 : 0);
