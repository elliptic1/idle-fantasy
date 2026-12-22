// Scout camera shots in headless Chrome (the real World view from up high): how clean the land reads.
//   PLAYWRIGHT=/path/to/node_modules/playwright node tools/scout-shot.mjs [outdir] [tag]
//   env: SPOTS=seed:n:kind[:level],...  (kind snow|forest|coast; level 0 walking .. 2 bird's-eye)  HOUR=12  Q=0..3  CLASSIC=1
import { createServer } from 'vite';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { createRequire } from 'node:module';
const out = process.argv[2] ?? `${homedir()}/if-screenshots`, tag = process.argv[3] ?? 'scout';
mkdirSync(out, { recursive: true });
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? 'playwright');
const server = await createServer({ root: new URL('.', import.meta.url).pathname + '..', server: { port: 0, host: '127.0.0.1' }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch({ ...(process.env.CHROME ? { executablePath: process.env.CHROME } : {}), args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage({ viewport: { width: 720, height: 1280 } });
  page.on('pageerror', e => console.error('page error:', e.message));
  for (const [seed, n, kind = 'snow', level = '2'] of (process.env.SPOTS ?? '7:0:snow,7:0:forest,7:0:coast').split(',').map(s => s.split(':'))) {
    const extra = `&hour=${process.env.HOUR ?? 12}&weather=clear` + (process.env.CLASSIC ? '&classic' : '') + (process.env.Q ? `&q=${process.env.Q}` : '');
    await page.goto(`${server.resolvedUrls.local[0]}tools/scout-shot/world.html?seed=${seed}&n=${n}&kind=${kind}&level=${level}${extra}`, { waitUntil: 'commit', timeout: 240000 });
    await page.waitForFunction(() => window.done === true, null, { timeout: 240000 });
    const file = `${out}/${tag}-${kind}-s${seed}-n${n}-l${level}.png`;
    await page.locator('#c').screenshot({ path: file });
    console.log(file, JSON.stringify(await page.evaluate(() => window.info)));
  }
} finally { await browser.close(); await server.close(); }
