// Towns from the inside: whole-town pictures (with roofs and without) of several seeds of every size and a port,
// and phone-size shots of real visits.
//   PLAYWRIGHT=/path/to/node_modules/playwright node tools/town-map-shot.mjs [outdir] [only]
//   only: a substring of the shot names to take (e.g. "city", "game"); default all.
import { createServer } from 'vite';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { createRequire } from 'node:module';
const out = process.argv[2] ?? `${homedir()}/if-screenshots/inside-places/town-build`;
const only = process.argv[3] ?? '';
mkdirSync(out, { recursive: true });
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT ?? 'playwright');
const server = await createServer({ root: new URL('.', import.meta.url).pathname + '..', server: { port: 0, host: '127.0.0.1' }, logLevel: 'error' });
await server.listen();
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
const shots = [];
for (const [tier, k, port] of [['hamlet', 2, 0], ['hamlet', 6, 0], ['town', 5, 0], ['town', 7, 0], ['town', 18, 1], ['city', 3, 0], ['city', 11, 0], ['city', 4, 1]]) {
  for (const roofs of [1, 0]) shots.push([`map-${tier}${port ? '-port' : ''}-${k}-${roofs ? 'roofs' : 'rooms'}`, `mode=map&tier=${tier}&k=${k}&port=${port}&roofs=${roofs}&z=${tier === 'city' ? 2 : 3}`]);
}
// Real towns, outside beside inside.
for (let n = 0; n < 12; n++) shots.push([`pair-${n}`, `mode=pair&n=${n}&hour=12&weather=clear&port=${n % 3 === 2 ? 1 : 0}`]);
shots.push(['pair-dusk', 'mode=pair&n=4&hour=18&weather=clear']);
// A town in every country's look.
for (let pal = 0; pal < 15; pal++) shots.push([`look-${pal}`, `mode=map&tier=town&k=5&pal=${pal}&z=2`]);
for (const [tier, port, t] of [['hamlet', 0, 12], ['town', 0, 14], ['town', 0, 40], ['city', 0, 20], ['city', 0, 55], ['city', 1, 35]]) shots.push([`game-${tier}${port ? '-port' : ''}-${t}s`, `mode=game&tier=${tier}&port=${port}&t=${t}`]);
try {
  const page = await browser.newPage({ viewport: { width: 824, height: 915 } });
  page.on('pageerror', e => console.error('page error:', e.message));
  for (const [name, query] of shots) {
    if (!name.includes(only)) continue;
    await page.goto(`${url}tools/town-map-shot/index.html?${query}`);
    await page.waitForFunction(() => window.done === true, null, { timeout: 120000 });
    await page.locator('#c').screenshot({ path: `${out}/${name}.png` });
    console.log(`${out}/${name}.png`, JSON.stringify(await page.evaluate(() => window.info)));
  }
} finally {
  await browser.close();
  await server.close();
}
