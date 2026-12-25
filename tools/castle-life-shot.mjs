// Castle life: frames through whole castle visits (tools/castle-life-shot/main.ts), six to a sheet, and each alone.
//   PLAYWRIGHT=/path/to/node_modules/playwright node tools/castle-life-shot.mjs [outdir] [castle:visit ...] [--frames]
// Default: the first visit of castles 0, 5 and 11 and the third of castle 2 (seed 4242), sheets only.
// --frames also saves every frame by itself (for a close look at one moment).
import { createServer } from 'vite';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { createRequire } from 'node:module';
const args = process.argv.slice(2).filter(a => !a.startsWith('--'));
const each = process.argv.includes('--frames');
const out = args[0] ?? `${homedir()}/if-screenshots/inside-places/castle-life`;
const jobs = (args.length > 1 ? args.slice(1) : ['0:0', '5:0', '11:0', '2:2']).map(a => a.split(':').map(Number));
mkdirSync(out, { recursive: true });
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT ?? 'playwright');
const server = await createServer({ root: new URL('.', import.meta.url).pathname + '..', server: { port: 0, host: '127.0.0.1' }, logLevel: 'error' });
await server.listen();
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
try {
  const page = await browser.newPage({ viewport: { width: 1100, height: 1400 } });
  page.on('pageerror', e => console.error('page error:', e.message));
  for (const [c, v] of jobs) {
    await page.goto(`${url}tools/castle-life-shot/index.html?c=${c}&v=${v}`);
    await page.waitForFunction(() => window.ready === true, null, { timeout: 180000 });
    const labels = [];
    for (;;) {
      const label = await page.evaluate(() => window.next());
      if (!label) break;
      labels.push(label);
      if (each) await page.locator('#c').screenshot({ path: `${out}/c${c}-v${v}-${label}.png` });
    }
    for (let k = 0; await page.evaluate(n => window.sheet(n), k); k++) {
      await page.locator('#c').screenshot({ path: `${out}/c${c}-v${v}-sheet${k}.png` });
      console.log(`${out}/c${c}-v${v}-sheet${k}.png`);
    }
    console.log(await page.evaluate(() => window.info));
    console.log(labels.join(' '));
  }
} finally {
  await browser.close();
  await server.close();
}
