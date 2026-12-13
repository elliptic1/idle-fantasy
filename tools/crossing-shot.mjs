// Frames of a mountain crossing in headless Chrome (tools/crossing-shot/cross.ts), one PNG a frame plus a contact sheet.
//   PLAYWRIGHT=/path/to/node_modules/playwright node tools/crossing-shot.mjs [outdir] [tag]    env: C=1 (crossing) BACK=1 EVERY=8 HOUR=12
import { createServer } from 'vite';
import { mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { createRequire } from 'node:module';
const out = process.argv[2] ?? `${homedir()}/if-screenshots`, tag = process.argv[3] ?? 'crossing-seq';
mkdirSync(out, { recursive: true });
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? 'playwright');
const server = await createServer({ root: new URL('.', import.meta.url).pathname + '..', server: { port: 0, host: '127.0.0.1' }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  page.on('pageerror', e => console.error('page error:', e.message));
  const q = `c=${process.env.C ?? 1}&every=${process.env.EVERY ?? 8}${process.env.BACK ? '&back=1' : ''}${process.env.HOUR ? `&hour=${process.env.HOUR}&weather=clear` : ''}`;
  await page.goto(`${server.resolvedUrls.local[0]}tools/crossing-shot/cross.html?${q}`, { waitUntil: 'commit', timeout: 600000 });
  await page.waitForFunction(() => window.done === true, null, { timeout: 1800000, polling: 2000 });
  const shots = await page.evaluate(() => window.shots), info = await page.evaluate(() => window.info);
  shots.forEach((s, k) => writeFileSync(`${out}/${tag}-${String(k).padStart(2, '0')}.png`, Buffer.from(s.split(',')[1], 'base64')));
  // Contact sheet: every frame at half size, five a row.
  const sheet = await page.evaluate(async (urls) => {
    const cols = 5, w = 180, h = 320, rows = Math.ceil(urls.length / cols), c = document.createElement('canvas');
    c.width = cols * w; c.height = rows * h;
    const x = c.getContext('2d');
    for (let k = 0; k < urls.length; k++) { const im = new Image(); im.src = urls[k]; await im.decode(); x.drawImage(im, (k % cols) * w, Math.floor(k / cols) * h, w, h); }
    return c.toDataURL('image/png');
  }, shots);
  writeFileSync(`${out}/${tag}-sheet.png`, Buffer.from(sheet.split(',')[1], 'base64'));
  console.log(JSON.stringify(info));
} finally {
  await browser.close();
  await server.close();
}
