// Big castles: phone-size (412x915) shots inside three castles and an overview of whole keeps.
//   PLAYWRIGHT=/path/to/node_modules/playwright node tools/castle-shot.mjs [outdir]   # default ~/if-screenshots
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
  const page = await browser.newPage({ viewport: { width: 412, height: 915 } });
  page.on('pageerror', e => console.error('page error:', e.message));
  for (const [name, shot] of [['castle-interiors-throne', 'a'], ['castle-interiors-crypt', 'b'], ['castle-interiors-tower-view', 'c'], ['castle-interiors-bailey', 'd'], ['castle-interiors-overview', 'overview']]) {
    await page.goto(`${url}tools/castle-shot/index.html?shot=${shot}`);
    await page.waitForFunction(() => window.done === true, null, { timeout: 120000 });
    await page.locator('#c').screenshot({ path: `${out}/${name}.png` });
    const info = await page.evaluate(() => window.info ?? '');
    console.log(`${out}/${name}.png${info ? `  (${info})` : ''}`);
  }
} finally {
  await browser.close();
  await server.close();
}
