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
const shot = async (name, at) => { await page.waitForTimeout(at); await page.screenshot({ path: `${out}/${name}.png` }); const t = await page.evaluate(() => document.getElementById('gold').textContent); console.log(name, 'HUD gold', t); return t; };
const T = { open: await shot('1-chest-opens-hud-unchanged', 700) };
T.hover = await shot('2-coins-hover-hud-unchanged', 900);
T.fly = await shot('3-coins-fly-to-gold-box', 750);
T.pulse = await shot('4-coins-hit-box-pulse-counting', 330);
T.after = await shot('5-after-pulse-new-total', 900);
const log = await page.evaluate(() => window.__goldLog.join('\n'));
writeFileSync(`${out}/timeline.txt`, `chest ${info.text}; before: ${JSON.stringify(info.before)}; right after open: ${JSON.stringify(info.after)}\n${log}\n`);
// Count-up close-up: frames of the HUD box around the pulse, from a second chest.
await page.evaluate(() => { const { world: w } = window.__idle; for (let i = 0; i < 40; i++) { w.openChest(1, w.ahead(2, 0)); if (w.treasureReveal.opts?.reward.kind === 'gold') return; w.reset(); } });
const box = await page.evaluate(() => { const r = document.getElementById('gold').closest('.stat').getBoundingClientRect(); return { x: Math.max(0, r.left - 30), y: Math.max(0, r.top - 20), width: r.width + 60, height: r.height + 40 }; });
await page.waitForTimeout(2350);
for (let i = 0; i < 8; i++) { await page.screenshot({ path: `${out}/6-hud-frame-${i}.png`, clip: box }); await page.waitForTimeout(90); }
console.log(JSON.stringify(T));
await browser.close(); await server.close();
