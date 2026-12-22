// A night fight in the real game: lanterns down and shields out, the ground lit, and the win.
//   PLAYWRIGHT=/path [CHROME=/path] node tools/lantern-shot.mjs [outdir]
import { createServer } from 'vite';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { createRequire } from 'node:module';
const out = process.argv[2] ?? homedir() + '/if-screenshots/lantern';
mkdirSync(out, { recursive: true });
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? 'playwright');
const server = await createServer({ root: new URL('..', import.meta.url).pathname, server: { port: 0, host: '127.0.0.1', fs: { strict: false } }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
try {
  const page = await (await browser.newContext({ viewport: { width: 412, height: 915 }, hasTouch: true })).newPage();
  page.on('pageerror', e => console.error('page error:', e.message));
  await page.goto(server.resolvedUrls.local[0] + '?qa&hour=23&weather=clear', { timeout: 40000 });
  await page.waitForFunction(() => window.__idle, null, { timeout: 40000 });
  await page.evaluate(() => { const g = window.__idle.game; g.introSeen = true; [1, 7, 3, 2].forEach((j, i) => { g.heroes[i].job = j; }); window.__idle.save(); });   // two shields, a mage, a thief
  await page.reload({ timeout: 40000 });
  await page.waitForFunction(() => window.__idle, null, { timeout: 40000 });
  await page.waitForTimeout(2000);
  await page.mouse.click(206, 300);
  await page.waitForTimeout(1200);
  await page.mouse.click(360, 34);   // skip the hometown prologue
  await page.waitForFunction(() => window.__idle.world.partyLv > 0 && !window.__idle.world.lookout, null, { timeout: 30000 });
  await page.waitForTimeout(1500);
  const snap = async n => {
    console.log(n, JSON.stringify(await page.evaluate(async () => { const P = await import('/src/party.ts'), w = window.__idle.world, b = w.battle; return { swap: P.lanternState(0).k, busy: b && P.turnsBusy(b), clock: w.clock, lookout: !!w.lookout, defeat: !!w.defeat, vscene: !!w.vscene, opening: !!w.opening, b: b && { pause: b.pause, elapsed: b.elapsed, round: b.round, done: b.done, hp: b.hp } }; })));
    await page.screenshot({ path: `${out}/${n}.png` });
  };
  const until = f => page.waitForFunction(f, null, { timeout: 25000, polling: 30 });
  await snap('0-walk');
  await page.evaluate(async () => {
    const w = window.__idle.world;
    window.__swap = (await import('/src/party.ts')).lanternState;
    w.battle = null;
    w.startBattle({ p: w.ahead(1.2, 0), look: { archetype: 3, hue: 200, size: 2, seed: 9 }, name: 'Wolf', boss: false, level: 3 });
  });
  await until(() => window.__swap(0).k > 0.15); await snap('1-kneel');
  await until(() => window.__swap(0).k >= 1); await snap('2-shields');
  await until(() => !window.__idle.world.battle || window.__idle.world.battle.round > 0); await snap('3-fighting');
  await page.evaluate(() => { const b = window.__idle.world.battle; if (b) { b.hp = 0; for (const f of b.foes) f.hp = 0; window.__idle.world.won(b); } });
  await until(() => window.__swap(0).k < 0.6); await snap('4-pick-up');
  await until(() => !window.__idle.world.battle); await snap('5-after');
} finally { await browser.close(); await server.close(); }
