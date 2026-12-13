// Chest gold lands with its coins (Todd 2026-12-12): boots the real game at phone size, opens a gold
// chest in front of the party and screenshots the beats: chest opening (HUD gold not changed yet),
// coins hovering / flying, the gold box pulsing as the new total counts up, and the settled total.
// Also logs the HUD number vs the real total every 100 ms (timeline.txt).
//   PLAYWRIGHT=/path/to/node_modules/playwright node tools/chest-gold-shot.mjs [outdir]
import { createServer } from 'vite';
import { mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { createRequire } from 'node:module';
const out = process.argv[2] ?? `${homedir()}/if-screenshots/chest-gold`;
mkdirSync(out, { recursive: true });
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT ?? 'playwright');
const server = await createServer({ root: new URL('..', import.meta.url).pathname, server: { port: 0, host: '127.0.0.1', fs: { strict: false } }, logLevel: 'error' });
await server.listen();
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, hasTouch: true });
const page = await ctx.newPage();
page.on('pageerror', e => console.error('page error:', e.message));
await page.goto(url + '?qa', { timeout: 180000 });
await page.waitForFunction(() => window.__idle, null, { timeout: 60000 });
await page.evaluate(() => { const g = window.__idle.game; g.introSeen = true; g.hometown = true; g.gold = 1234; window.__idle.save(); });
await page.reload({ timeout: 180000 });
await page.waitForFunction(() => window.__idle, null, { timeout: 60000 });
await page.waitForTimeout(2600);
await page.mouse.click(200, 400);
await page.waitForTimeout(1500);

// The world clock is stepped by hand below (and the machine may be slow): QA only, no timeout backstop.
await page.evaluate(() => { window.__idle.hudGold.timeoutMs = 1e9; });
// Open a gold chest just ahead of the party (gear chests are skipped: reset and try the next one).
const info = await page.evaluate(() => {
  const { world: w, game: g } = window.__idle;
  const hud = () => document.getElementById('gold').textContent;
  for (let i = 0; i < 40; i++) {
    const before = { real: g.gold, hud: hud() };
    w.openChest(1, w.ahead(2, 0));
    if (w.treasureReveal.opts?.reward.kind === 'gold') {
      window.__goldLog = []; const t0 = performance.now();
      setInterval(() => window.__goldLog.push(`${Math.round(performance.now() - t0)} ms  HUD ${hud()}  real ${g.gold}`), 100);
      return { before, after: { real: g.gold, hud: hud() }, text: w.treasureReveal.opts.reward.text };
    }
    w.reset();
  }
  return null;
});
if (!info) throw new Error('no gold chest in 40 tries');
console.log('opened', JSON.stringify(info));
// The world clock is frozen and stepped by hand to each beat of the reveal (treasure.ts: lid pops at
// 0.6 s, the coins rise and hover, then fly in over the last 0.7 s of 2.8 s), so a slow machine still
// gets the right frames. The HUD keeps running on its own (frame loop, wall-clock count-up).
await page.evaluate(() => {
  const w = window.__idle.world, orig = w.update.bind(w);
  w.update = () => {};
  window.__stepTo = t => { const r = w.treasureReveal; let n = 0; while (r.opts && r.t < t && n++ < 2000) orig(1 / 60, 0); };
  window.__finish = () => { const r = w.treasureReveal; let n = 0; while (r.opts && n++ < 2000) orig(1 / 60, 0); };
});
const hudText = () => page.evaluate(() => document.getElementById('gold').textContent);
const frames = () => page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
const snap = async (name, opts = {}) => { await frames(); const t = await hudText(); await page.screenshot({ path: `${out}/${name}.png`, timeout: 180000, ...opts }); console.log(name, 'HUD gold', t); return t; };
const T = {};
await page.evaluate(() => window.__stepTo(0.9)); T.open = await snap('1-chest-opens-hud-unchanged');
await page.evaluate(() => window.__stepTo(1.9)); T.hover = await snap('2-coins-hover-hud-unchanged');
await page.evaluate(() => window.__stepTo(2.35)); T.fly = await snap('3-coins-fly-to-gold-box');
await page.evaluate(() => window.__stepTo(2.7)); T.fly2 = await snap('3b-coins-reach-gold-box');
await page.evaluate(() => window.__finish()); T.pulse = await snap('4-coins-hit-box-pulse');
await page.waitForTimeout(1200);
T.after = await snap('5-after-pulse-new-total');
const log = await page.evaluate(() => window.__goldLog.join('\n'));
writeFileSync(`${out}/timeline.txt`, `chest ${info.text}; before: ${JSON.stringify(info.before)}; right after open: ${JSON.stringify(info.after)}\n${log}\n`);
// Close-up of the gold box as a bigger chest's coins land: frames through the pulse and count-up.
await page.evaluate(() => { const { world: w, game: g } = window.__idle; for (let i = 0; i < 40; i++) { w.openChest(6, w.ahead(2, 0)); if (w.treasureReveal.opts?.reward.kind === 'gold') return; w.reset(); } });
const box = await page.evaluate(() => { const r = document.getElementById('gold').closest('.stat').getBoundingClientRect(); return { x: Math.max(0, r.left - 30), y: Math.max(0, r.top - 20), width: r.width + 60, height: r.height + 40 }; });
await page.evaluate(() => window.__stepTo(3.4));
await snap('6-hud-frame-0-before', { clip: box });
await page.evaluate(() => window.__finish());
for (let i = 1; i < 8; i++) await snap(`6-hud-frame-${i}`, { clip: box });
console.log(JSON.stringify(T));
await browser.close(); await server.close();
