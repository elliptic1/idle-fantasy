// The lava fields from the airship (Todd 2026-12-27: "draw the lavas farther away", "a lattice pattern").
//   PLAYWRIGHT=<playwright pkg> node tools/lava-air-shot.mjs [out.png] ["alts=0,0.5,1&hour=23&weather=clear&spots=seed:region:dx:dy"]
// (Software GL is slow: allow a minute or two a shot.)
import { createServer } from 'vite';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { homedir } from 'node:os';
import { createRequire } from 'node:module';
const file = process.argv[2] ?? `${homedir()}/if-screenshots/lava-air.png`;
mkdirSync(dirname(file), { recursive: true });
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? 'playwright');
const server = await createServer({ root: new URL('..', import.meta.url).pathname, server: { port: 0, host: '127.0.0.1', hmr: false, watch: null }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage();
  page.on('pageerror', e => console.error('page error:', e.message));
  page.on('console', m => console.log(m.text()));
  await page.goto(`${server.resolvedUrls.local[0]}tools/lava-air-shot/index.html?${process.argv[3] ?? 'hour=23&weather=clear'}`, { timeout: 300000 });
  await page.waitForFunction(() => window.done === true, null, { timeout: 900000 });
  writeFileSync(file, Buffer.from((await page.evaluate(() => document.getElementById('c').toDataURL('image/png'))).split(',')[1], 'base64'));
  console.log(file);
} finally {
  await browser.close();
  await server.close();
}
