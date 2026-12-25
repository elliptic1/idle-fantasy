// Natural formations, hills, dunes and quicksand in headless Chrome (the real World view).
//   PLAYWRIGHT=<playwright pkg> node tools/landscape-shot.mjs <outdir> <tag> seed:face:i:j[:deg[:dist]] ...   (spots: tools/landscape-stats.ts; one seed per run)
//   HOUR=23 WEATHER=clear SCOUT=0..4 (0 walking, 1 hill, 2 bird, 3 sky, 4 high)
import { createServer } from 'vite';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const [out, tag, ...spots] = process.argv.slice(2), PAGES = 4;
mkdirSync(out, { recursive: true });
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? 'playwright');
const server = await createServer({ root: new URL('..', import.meta.url).pathname, server: { port: 0, host: '127.0.0.1' }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  await Promise.all(Array.from({ length: Math.min(PAGES, spots.length) }, async (_, k) => {
    const mine = spots.map((s, n) => [s, n]).filter(([, n]) => n % PAGES === k), page = await browser.newPage();
    const failed = new Promise((_, no) => page.on('pageerror', no));
    await page.goto(`${server.resolvedUrls.local[0]}tools/landscape-shot/index.html?spots=${mine.map(m => m[0]).join(',')}`.replace("?", `?hour=${process.env.HOUR ?? 13}&weather=${process.env.WEATHER ?? "clear"}&scout=${process.env.SCOUT ?? 0}&`));
    await Promise.race([page.waitForFunction(() => window.done === true, null, { timeout: 100000 }), failed]);
    const { shots, info } = await page.evaluate(() => ({ shots: window.shots, info: window.info }));
    shots.forEach((s, m) => { const f = `${out}/${tag}-${String(mine[m][1]).padStart(2, '0')}.png`; writeFileSync(f, Buffer.from(s.split(',')[1], 'base64')); console.log(f, mine[m][0], JSON.stringify(info[m])); });
  }));
} finally { await browser.close(); await server.close(); }
