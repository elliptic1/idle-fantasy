// Draw distance check: walk at a tall far peak and save a frame per stop (tools/approach-shot/world.ts).
//   PLAYWRIGHT=/path/to/node_modules/playwright node tools/approach-shot.mjs [outdir] [tag] [query]
//   env: THROTTLE=4 (CPU slowdown via CDP)
import { createServer } from 'vite';
import { mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { createRequire } from 'node:module';
const out = process.argv[2] ?? `${homedir()}/if-screenshots`;
const tag = process.argv[3] ?? 'approach';
const query = process.argv[4] ?? 'seed=7&n=0&hour=12&weather=clear';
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
  if (process.env.THROTTLE) { const cdp = await page.context().newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', { rate: Number(process.env.THROTTLE) }); }
  await page.goto(`${url}tools/approach-shot/world.html?${query}`, { waitUntil: 'commit', timeout: 600000 });
  await page.waitForFunction(() => window.done === true, null, { timeout: 900000, polling: 1000 });
  const info = await page.evaluate(() => window.info);
  const shots = await page.evaluate(() => window.shots);
  info.frames.forEach((f, i) => {
    const file = `${out}/${tag}-${String(i).padStart(2, '0')}-${f.label}.png`;
    writeFileSync(file, Buffer.from(shots[i].split(',')[1], 'base64'));
    console.log(file, JSON.stringify(f));
  });
  console.log('pop', JSON.stringify(info.pop));
  console.log('peak', JSON.stringify(info.peak), 'bench', JSON.stringify(info.bench));
} finally {
  await browser.close();
  await server.close();
}
