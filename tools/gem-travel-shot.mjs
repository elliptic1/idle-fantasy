// 2026-12-11: screenshot of the World Map place card with "Walk there" and the gem travel button beside it.
//   PLAYWRIGHT=/path/to/node_modules/playwright CHROME=/usr/bin/google-chrome node tools/gem-travel-shot.mjs [out.png]
import { createServer } from 'vite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { homedir } from 'node:os';
import { createRequire } from 'node:module';
const out = process.argv[2] ?? `${homedir()}/if-screenshots/gem-travel.png`;
mkdirSync(dirname(out), { recursive: true });
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT ?? 'playwright');
const server = await createServer({ root: new URL('.', import.meta.url).pathname + '..', server: { port: 0, host: '127.0.0.1' }, logLevel: 'error' });
await server.listen();
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
try {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 860 }, deviceScaleFactor: 2 });
  const seedPage = await ctx.newPage();
  await seedPage.goto(url, { waitUntil: 'commit', timeout: 240000 });
  const json = await seedPage.evaluate(async () => {
    const E = await import('/src/economy.ts');
    const g = E.newGame(Date.now(), 7); g.introSeen = true; g.hometown = true; g.gems = { n: 20, starter: true };
    return JSON.stringify(g);
  });
  await seedPage.close();
  await ctx.addInitScript(([json]) => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.clear(); localStorage.setItem('idle-fantasy.v2', json); localStorage.setItem('idle-fantasy.hints', JSON.stringify({ heroes: true, gear: true, map: true, world: true })); } }, [json]);
  const p = await ctx.newPage();
  p.on('pageerror', e => console.error('page error:', e.message));
  await p.goto(url, { waitUntil: 'load', timeout: 240000 });
  await p.waitForTimeout(3000);
  await p.click('.intro-hit').catch(() => {});
  await p.waitForTimeout(1500);
  await p.screenshot({ path: out.replace(/\.png$/, '-debug.png') });
  await p.evaluate(() => document.getElementById('map').click());
  await p.waitForTimeout(1500);
  // Pick a listed place that is not here and not warpable: its card shows Walk there + gem travel.
  const rows = p.locator('.map-row');
  const n = await rows.count();
  let picked = '';
  for (let i = 0; i < n && !picked; i++) {
    await rows.nth(i).evaluate(el => el.querySelector('strong').click());
    await p.waitForTimeout(600);
    if (await p.locator('.map-tap .gem-travel-btn').count()) picked = (await p.locator('.map-tap .map-card-head strong').first().textContent()) ?? '?';
  }
  if (!picked) throw new Error(`no card with a gem travel button among ${n} rows`);
  await p.waitForTimeout(800);
  const card = p.locator('.map-tap').first();
  await card.scrollIntoViewIfNeeded();
  const box = async s => (await p.locator(s).first().boundingBox());
  const walkB = await box('.map-tap .map-card-actions .travel-btn'), gemB = await box('.map-tap .gem-travel-btn');
  console.log('place', picked, 'walk', JSON.stringify(walkB), 'gem', JSON.stringify(gemB), 'label', JSON.stringify(await p.locator('.map-tap .gem-travel-btn').first().textContent()));
  const overlap = walkB && gemB && !(walkB.x + walkB.width <= gemB.x || gemB.x + gemB.width <= walkB.x || walkB.y + walkB.height <= gemB.y || gemB.y + gemB.height <= walkB.y);
  console.log('overlap', overlap);
  await p.screenshot({ path: out });
  console.log(out);
} finally {
  await browser.close();
  await server.close();
}
