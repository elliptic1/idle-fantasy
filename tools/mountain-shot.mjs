// Mountainside close-ups in headless Chrome (the real World view): how slopes and cliff faces read.
//   PLAYWRIGHT=/path/to/node_modules/playwright node tools/mountain-shot.mjs [outdir] [tag]
//   env: SPOTS=seed:n,...  HOUR=12 (clear daylight)  ZOOM=1 (wide camera instead of the chase camera)
import { createServer } from 'vite';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { createRequire } from 'node:module';
const out = process.argv[2] ?? `${homedir()}/if-screenshots`;
const tag = process.argv[3] ?? 'mountain';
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
  page.on('console', m => console.log('page:', m.text()));
  for (const [seed, n] of (process.env.SPOTS ?? '7:0,7:2,11:0').split(',').map(s => s.split(':'))) {
    const extra = (process.env.HOUR ? `&hour=${process.env.HOUR}&weather=clear` : '') + (process.env.ZOOM ? `&zoom=${process.env.ZOOM}` : '');
    await page.goto(`${url}tools/mountain-shot/world.html?seed=${seed}&n=${n}${extra}`, { waitUntil: 'commit', timeout: 240000 });
    await page.waitForFunction(() => window.done === true, null, { timeout: 240000 });
    const info = await page.evaluate(() => window.info);
    const file = `${out}/${tag}-s${seed}-n${n}${process.env.ZOOM ? '-wide' : ''}.png`;
    await page.locator('#c').screenshot({ path: file });
    console.log(file, JSON.stringify(info));
  }
} finally {
  await browser.close();
  await server.close();
}
