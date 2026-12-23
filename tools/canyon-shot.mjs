// Canyon ramps and walls in headless Chrome (the real World view).
//   PLAYWRIGHT=<playwright pkg> node tools/canyon-shot.mjs [outdir] [tag]    env: SPOTS=seed:face:i:j:degrees,... (tools/canyon-shot/spots.ts)  HOUR=12  WEATHER=snow  CLASSIC=1
import { createServer } from 'vite';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { createRequire } from 'node:module';
const out = process.argv[2] ?? `${homedir()}/if-screenshots`;
const tag = process.argv[3] ?? 'canyon';
mkdirSync(out, { recursive: true });
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT ?? 'playwright');
const server = await createServer({ root: new URL('.', import.meta.url).pathname + '..', server: { port: 0, host: '127.0.0.1' }, logLevel: 'error' });
await server.listen();
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch({ ...(process.env.CHROME ? { executablePath: process.env.CHROME } : {}), args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  await Promise.all((process.env.SPOTS ?? '7:5:573929:739643:90,11:3:189987:89939:-90').split(',').map(async spot => {
    const [seed, face, i, j, deg] = spot.split(':'), page = await browser.newPage();
    const failed = new Promise((_, no) => page.on('pageerror', no));
    await page.goto(`${url}tools/canyon-shot/world.html?seed=${seed}&face=${face}&i=${i}&j=${j}&deg=${deg}&hour=${process.env.HOUR ?? 12}&weather=${process.env.WEATHER ?? 'clear'}${process.env.CLASSIC ? '&classic' : ''}`, { waitUntil: 'commit' });
    await Promise.race([page.waitForFunction(() => window.done === true, null, { timeout: 55000 }), failed]);
    const file = `${out}/${tag}-${spot.replaceAll(':', '_')}.png`;
    await page.locator('#c').screenshot({ path: file });
    console.log(file, JSON.stringify(await page.evaluate(() => window.info)));
  }));
} finally {
  await browser.close();
  await server.close();
}
