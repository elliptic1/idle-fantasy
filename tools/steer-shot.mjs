// Steering hold (Todd 2026-12-12): boots the real game at phone size, steers the party with a real drag
// on the canvas, puts a treasure chest right beside it, and saves screenshots of the party holding the
// heading (the "Heading … 2:58" chip above the tab bar, the chevron on the ground) with the chest left
// behind; then a toast while the chip shows (it must sit above the chip), and the chip gone after a tap.
//   PLAYWRIGHT=/path/to/node_modules/playwright node tools/steer-shot.mjs [outdir]   # default ~/if-screenshots/steering
import { createServer } from 'vite';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { createRequire } from 'node:module';
const out = process.argv[2] ?? `${homedir()}/if-screenshots/steering`;
mkdirSync(out, { recursive: true });
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT ?? 'playwright');
const server = await createServer({ root: new URL('..', import.meta.url).pathname, server: { port: 0, host: '127.0.0.1', fs: { strict: false } }, logLevel: 'error' });
await server.listen();
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
let failed = false;
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed = true; };
try {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, hasTouch: true });
  const page = await ctx.newPage();
  page.on('pageerror', e => { console.error('page error:', e.message); failed = true; });
  await page.goto(url + '?qa', { timeout: 240000 });
  await page.waitForFunction(() => window.__idle, null, { timeout: 240000 });
  await page.evaluate(() => { const g = window.__idle.game; g.introSeen = true; g.hometown = true; g.dragged = true; window.__idle.save(); });
  await page.reload({ timeout: 240000 });
  await page.waitForFunction(() => window.__idle, null, { timeout: 240000 });
  await page.waitForTimeout(2600);
  await page.mouse.click(200, 400);
  await page.waitForTimeout(3000);
  const shot = async name => { const p = `${out}/${name}.png`; await page.screenshot({ path: p }); console.log(p); };
  // No fights in the way of the pictures (the hold itself is covered by tests/steer-hold.test.ts).
  const calm = () => page.evaluate(() => { const w = window.__idle.world; w.enemy = null; w.nextEnemy = 1e12; });
  await calm();
  // A real drag on the field: finger down, sideways, up.
  const box = await page.locator('#world').boundingBox();
  const x0 = box.x + box.width / 2, y0 = box.y + box.height * 0.45;
  await page.mouse.move(x0, y0); await page.mouse.down();
  for (let i = 1; i <= 12; i++) { await page.mouse.move(x0 + i * 5, y0); await page.waitForTimeout(40); }
  await page.waitForTimeout(500);
  await page.mouse.up();
  const held = await page.evaluate(() => window.__idle.world.steerHold);
  check(!!held, `the drag holds the heading (${held?.label} ${held?.time})`);
  // A chest right beside the party, a little behind: the autopilot would turn round for it.
  await page.evaluate(() => { const w = window.__idle.world; w.treasure = { p: w.ahead(1.5, 3.2), tier: 1 }; w.nextChest = 1e12; });
  await page.waitForTimeout(700);
  await calm();
  const chip = await page.evaluate(() => { const c = document.getElementById('steer-hold'); const r = c.getBoundingClientRect(); const t = document.querySelector('.tabs').getBoundingClientRect(); const m = document.querySelector('.masthead').getBoundingClientRect(); return { hidden: c.hidden, text: c.textContent, top: r.top, bottom: r.bottom, tabsTop: t.top, mastBottom: m.bottom }; });
  check(!chip.hidden, `the chip shows: "${chip.text}"`);
  check(chip.bottom <= chip.tabsTop + 1 && chip.top > chip.mastBottom, 'the chip sits above the tab bar, clear of the top bar');
  await shot('1-steered-chest-beside');
  const d0 = await page.evaluate(() => { const w = window.__idle.world, t = w.treasure; return t ? w.local(t.p) : null; });
  await page.waitForTimeout(6000);
  await calm();
  const after = await page.evaluate(() => { const w = window.__idle.world, t = w.treasure; return { hold: w.steerHold, chests: w.game.chests, chest: t ? w.local(t.p) : null }; });
  check(!!after.hold, `still holding after 6 s (${after.hold?.time} left)`);
  check(!after.chest || after.chest.fwd < (d0?.fwd ?? 0) - 3, `the chest was left behind (fwd ${d0?.fwd.toFixed(1)} -> ${after.chest ? after.chest.fwd.toFixed(1) : 'dropped'})`);
  await shot('2-still-heading-chest-left-behind');
  // A toast while the chip shows: the overlay host puts it above the chip.
  await page.evaluate(() => window.__idle.showNotice({ title: 'Discovered Thornwatch', detail: 'Town · +120 XP, +40 gold · fast travel unlocked', tone: 'region' }));
  await page.waitForTimeout(900);
  const lay = await page.evaluate(() => { const n = document.getElementById('notice').getBoundingClientRect(), c = document.getElementById('steer-hold').getBoundingClientRect(); return { n: { top: n.top, bottom: n.bottom }, c: { top: c.top, bottom: c.bottom } }; });
  check(lay.n.bottom <= lay.c.top + 1, `the toast sits above the chip (toast bottom ${lay.n.bottom.toFixed(0)}, chip top ${lay.c.top.toFixed(0)})`);
  await shot('3-toast-above-the-chip');
  await page.waitForTimeout(5000);
  // Tap the chip: the party roams again, the chip goes.
  await page.locator('#steer-hold').tap();
  await page.waitForTimeout(500);
  const gone = await page.evaluate(() => ({ hold: window.__idle.world.steerHold, hidden: document.getElementById('steer-hold').hidden }));
  check(!gone.hold && gone.hidden, 'a tap on the chip lets go');
  await shot('4-after-tap-roaming-again');
} finally {
  await browser.close();
  await server.close();
}
process.exit(failed ? 1 : 0);
