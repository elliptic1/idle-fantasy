// Castle build and draw times in the browser (tools/castle-shot/bench.ts).
//   PLAYWRIGHT=/path/to/node_modules/playwright node tools/castle-bench.mjs [query, e.g. "n=12&reps=5"]
import { createServer } from 'vite';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT ?? 'playwright');
const server = await createServer({ root: new URL('.', import.meta.url).pathname + '..', server: { port: 0, host: '127.0.0.1' }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
try {
  const page = await browser.newPage({ viewport: { width: 800, height: 200 } });
  page.on('pageerror', e => console.error('page error:', e.message));
  await page.goto(`${server.resolvedUrls.local[0]}tools/castle-shot/bench.html?${process.argv[2] ?? ''}`);
  await page.waitForFunction(() => window.done === true, null, { timeout: 120000 });
  console.log(await page.evaluate(() => window.info));
} finally {
  await browser.close();
  await server.close();
}
