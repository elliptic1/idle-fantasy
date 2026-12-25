// Castle rooms in the game itself, at phone size (412x915): the party standing in a room of a castle.
//   PLAYWRIGHT=/path/to/node_modules/playwright node tools/castle-room.mjs [outdir] [query ...]
// A query is "castle=<index>&room=<room kind>", e.g. "castle=3&room=library". With none: a tour of rooms.
import { createServer } from 'vite';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { createRequire } from 'node:module';
const out = process.argv[2] ?? `${homedir()}/if-screenshots/inside-places/castle-build`;
const queries = process.argv.slice(3);
mkdirSync(out, { recursive: true });
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT ?? 'playwright');
const server = await createServer({ root: new URL('.', import.meta.url).pathname + '..', server: { port: 0, host: '127.0.0.1' }, logLevel: 'error' });
await server.listen();
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
const TOUR = ['castle=0&room=throne', 'castle=1&room=hall', 'castle=2&room=courtyard', 'castle=3&room=library', 'castle=4&room=undercroft', 'castle=5&room=hedge-maze', 'castle=6&room=kitchen', 'castle=7&room=rampart'];
try {
  const page = await browser.newPage({ viewport: { width: 412, height: 915 } });
  page.on('pageerror', e => console.error('page error:', e.message));
  for (const query of queries.length ? queries : TOUR) {
    await page.goto(`${url}tools/castle-shot/room.html?${query}`);
    await page.waitForFunction(() => window.done === true, null, { timeout: 120000 });
    const name = `game-${query.replace(/castle=|room=|seed=/g, '').replace(/[^a-z0-9-]+/gi, '-')}`;
    await page.locator('#c').screenshot({ path: `${out}/${name}.png` });
    console.log(`${out}/${name}.png  ${await page.evaluate(() => window.info)}`);
  }
} finally {
  await browser.close();
  await server.close();
}
