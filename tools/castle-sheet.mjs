// Castle generator sheets: whole keeps of several castles and all six styles, drawn with the real renderFloor.
//   PLAYWRIGHT=/path/to/node_modules/playwright node tools/castle-sheet.mjs [outdir] [prefix] [query ...]
// With no query: one sheet per style (3 castles each, half size). A query is a sheet.html query string,
// e.g. "one=4&style=2&k=1" (one keep, full size) or "one=4&style=2&k=2&crop=10,20,30,40" (a close look, in tiles).
import { createServer } from 'vite';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { createRequire } from 'node:module';
const out = process.argv[2] ?? `${homedir()}/if-screenshots/inside-places/castle-build`;
const prefix = process.argv[3] ?? 'sheet';
const queries = process.argv.slice(4);
mkdirSync(out, { recursive: true });
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT ?? 'playwright');
const server = await createServer({ root: new URL('.', import.meta.url).pathname + '..', server: { port: 0, host: '127.0.0.1' }, logLevel: 'error' });
await server.listen();
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
const STYLES = ['stone', 'elven', 'sand', 'dark', 'ice', 'sea'];
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
  page.on('pageerror', e => console.error('page error:', e.message));
  page.on('console', m => { if (m.text().startsWith('prof')) console.log(m.text()); });
  const jobs = queries.length ? queries.map((q, i) => [`${prefix}-${i}`, q]) : STYLES.map((s, i) => [`${prefix}-${s}`, `style=${i}&from=${i * 3}&n=3&k=0.5`]);
  for (const [name, query] of jobs) {
    await page.goto(`${url}tools/castle-shot/sheet.html?${query}`);
    await page.waitForFunction(() => window.done === true, null, { timeout: 120000 });
    await page.locator('#c').screenshot({ path: `${out}/${name}.png` });
    console.log(`${out}/${name}.png\n${await page.evaluate(() => window.info)}`);
  }
} finally {
  await browser.close();
  await server.close();
}
