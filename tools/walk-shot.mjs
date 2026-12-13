// GB-135: render the four-direction walk contact sheets in headless Chrome (real canvas, the game's
// own walker()) and save them as PNGs.
//   node tools/walk-shot.mjs [outdir]       # default ~/if-screenshots
// Needs playwright (an npx cache copy is fine: PLAYWRIGHT=/path/to/node_modules/playwright).
import { createServer } from 'vite';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { createRequire } from 'node:module';
const out = process.argv[2] ?? `${homedir()}/if-screenshots`;
mkdirSync(out, { recursive: true });
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT ?? 'playwright');
const server = await createServer({ root: new URL('.', import.meta.url).pathname + '..', server: { port: 0, host: '127.0.0.1' }, logLevel: 'error' });
await server.listen();
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
try {
  const page = await browser.newPage();
  page.on('pageerror', e => console.error('page error:', e.message));
  for (const [name, qs] of [['walk-4dir-heroes-town', 'res=2'], ['walk-4dir-heroes-chase', 'res=3'], ['walk-4dir-townsfolk-town', 'res=2&folk']]) {
    await page.goto(`${url}tools/walk-shot/index.html?${qs}`);
    await page.waitForFunction(() => window.done === true, null, { timeout: 60000 });
    await page.locator('#c').screenshot({ path: `${out}/${name}.png` });
    console.log(`${out}/${name}.png`);
  }
} finally {
  await browser.close();
  await server.close();
}
