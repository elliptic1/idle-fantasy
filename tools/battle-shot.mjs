// GB-136: render the battle-turns contact sheet in headless Chrome (real canvas, the game's
// own walker()) and save them as PNGs.
//   node tools/battle-shot.mjs [outdir]       # default ~/if-screenshots
//   SHEET=turn node tools/battle-shot.mjs     # GB-136b: the short turn home, left and right heroes
//   SHEET=lantern node tools/battle-shot.mjs  # night: lanterns down, shields out, and back after the win
//   SHEET=ready node tools/battle-shot.mjs    # weapons held ready beside the body, and the swings
// Needs playwright (an npx cache copy is fine: PLAYWRIGHT=/path/to/node_modules/playwright).
import { createServer } from 'vite';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { createRequire } from 'node:module';
const out = process.argv[2] ?? `${homedir()}/if-screenshots`;
mkdirSync(out, { recursive: true });
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT ?? 'playwright');
const server = await createServer({ root: new URL('.', import.meta.url).pathname + '..', server: { port: 0, host: '127.0.0.1' }, logLevel: 'error' });
await server.listen();
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
try {
  const page = await browser.newPage();
  page.on('pageerror', e => { console.error('page error:', e.message); process.exit(1); });
  for (const [name, qs] of (process.env.SHEET === 'lantern' ? [['lantern-swap', 'sheet=lantern']] : process.env.SHEET === 'ready' ? [['battle-ready', 'sheet=ready']] : process.env.SHEET === 'turn' ? [['battle-turn-short', 'sheet=turn']] : [['battle-turns-sheet', '']])) {
    await page.goto(`${url}tools/battle-shot/index.html?${qs}`);
    await page.waitForFunction(() => window.done === true, null, { timeout: 60000 });
    await page.locator('#c').screenshot({ path: `${out}/${name}.png` });
    console.log(`${out}/${name}.png`);
  }
} finally {
  await browser.close();
  await server.close();
}
