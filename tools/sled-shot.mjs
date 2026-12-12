// 2026-12-11: screenshot of the KO sled (survivors hauling the KO'd) from the real World in headless Chrome.
//   PLAYWRIGHT=/path/to/node_modules/playwright node tools/sled-shot.mjs [out.png] [query]
import { createServer } from 'vite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { homedir } from 'node:os';
import { createRequire } from 'node:module';
const out = process.argv[2] ?? `${homedir()}/if-screenshots/ko-sled-drag.png`;
const qs = process.argv[3] ?? 'ko=1,3&frames=240';
mkdirSync(dirname(out), { recursive: true });
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT ?? 'playwright');
const server = await createServer({ root: new URL('.', import.meta.url).pathname + '..', server: { port: 0, host: '127.0.0.1' }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
try {
  const page = await browser.newPage();
  page.on('pageerror', e => console.error('page error:', e.message));
  await page.goto(`${server.resolvedUrls.local[0]}tools/sled-shot/index.html?${qs}`, { waitUntil: 'commit', timeout: 240000 });
  await page.waitForFunction(() => window.done === true, null, { timeout: 300000 });
  await page.locator('#c').screenshot({ path: out });
  console.log('sled box', JSON.stringify(await page.evaluate(() => window.sled)), 'lift', await page.evaluate(() => window.lift));
  console.log(out);
} finally {
  await browser.close();
  await server.close();
}
