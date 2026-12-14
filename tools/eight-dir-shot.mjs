// Eight-direction contact sheets (tools/eight-dir-shot/main.ts) for every job, saved as PNGs.
//   node tools/eight-dir-shot.mjs [outdir] [--res=3] [--jobs=0,7]   # default ~/if-screenshots
// Needs playwright (an npx cache copy is fine: PLAYWRIGHT=/path/to/node_modules/playwright).
import { createServer } from 'vite';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { createRequire } from 'node:module';
const args = process.argv.slice(2);
const out = args.find(a => !a.startsWith('--')) ?? `${homedir()}/if-screenshots`;
const res = (args.find(a => a.startsWith('--res=')) ?? '--res=2').slice(6);
const jobsArg = args.find(a => a.startsWith('--jobs='));
mkdirSync(out, { recursive: true });
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT ?? 'playwright');
const { JOBS } = await import('../src/jobs/data.ts').catch(() => ({ JOBS: Array.from({ length: 21 }) }));
const jobs = jobsArg ? jobsArg.slice(7).split(',').map(Number) : JOBS.map((_, i) => i);
const server = await createServer({ root: new URL('.', import.meta.url).pathname + '..', server: { port: 0, host: '127.0.0.1' }, logLevel: 'error' });
await server.listen();
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
try {
  const page = await browser.newPage();
  page.on('pageerror', e => console.error('page error:', e.message));
  for (const j of jobs) {
    await page.goto(`${url}tools/eight-dir-shot/index.html?res=${res}&job=${j}&s=${process.env.S ?? 2}`);
    await page.waitForFunction(() => window.done === true, null, { timeout: 60000 });
    const f = `${out}/eight-dir-job${String(j).padStart(2, '0')}-r${res}.png`;
    await page.locator('#c').screenshot({ path: f });
    console.log(f);
  }
} finally {
  await browser.close();
  await server.close();
}
