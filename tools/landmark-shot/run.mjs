// Headless runner for tools/landmark-shot (real World view, towns and castles far and near).
//   PLAYWRIGHT=/path/to/node_modules/playwright node tools/landmark-shot/run.mjs <outdir> <tag> '<query>' ['<query>' ...]
//   e.g. ... ~/if-screenshots/huge-landmarks before 'seed=7&place=Castle Dawnhold&d=700,300&weather=clear&hour=14'
//   PAGE=ceremony: the first-visit arrival moment, frame by frame (ceremony.ts), e.g.
//   PAGE=ceremony ... ~/if-screenshots/landmark-ceremony tall 'lm=The Twin Spires&view=0' 'lm=The Moon Well&view=120'
import { createServer } from 'vite';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const [out, tag, ...queries] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT ?? 'playwright');
const server = await createServer({ root: new URL('../..', import.meta.url).pathname, server: { port: 0, host: '127.0.0.1', fs: { strict: false } }, logLevel: 'error' });
await server.listen();
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
try {
  const page = await browser.newPage({ viewport: { width: 360, height: 640 } });
  page.on('pageerror', e => console.error('page error:', e.message));
  page.on('console', m => { if (m.type() === 'error' || process.env.VERBOSE) console.log('page:', m.text()); });
  for (const [qi, q] of queries.entries()) {
    await page.goto(`${url}tools/landmark-shot/${process.env.PAGE ?? 'index'}.html?${q}`, { waitUntil: 'commit', timeout: 600000 });
    await page.waitForFunction(() => window.done === true, null, { timeout: 600000, polling: 500 });
    const shots = await page.evaluate(() => window.shots), info = await page.evaluate(() => window.info);
    shots.forEach((s, k) => {
      const i = info[k];
      const file = `${out}/${tag}${queries.length > 1 ? `-q${qi}` : ''}-${String(k).padStart(2, '0')}-${i.t === undefined ? `d${i.d}` : `t${i.t}`}.png`;
      writeFileSync(file, Buffer.from(s.split(',')[1], 'base64'));
      console.log(file, JSON.stringify(i));
    });
  }
} finally {
  await browser.close();
  await server.close();
}
