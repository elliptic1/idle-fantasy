// Ambient wildlife (wildlife.ts): boots the real game at phone size (460x1024) with the party standing
// near a group of animals and saves screenshots, and optionally a frame sequence of the party walking up
// to them (grazing, fleeing, birds taking off, a lizard darting).
//   PLAYWRIGHT=/path/to/node_modules/playwright node tools/wildlife-shot.mjs [outdir]
//   SCENES=name:seed:face:x:y:hour[:frames[:back]];...
//     (x, y): face coordinates of the animals' home (find them with spawnsOf); the party stands `back`
//     tiles (default 11) west of it, facing it. frames > 1: a sequence 0.25 s apart while the party walks
//     up to the animals (the last frame about 2 tiles off).
import { createServer } from 'vite';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { createRequire } from 'node:module';
const out = process.argv[2] ?? `${homedir()}/if-screenshots/wildlife`;
mkdirSync(out, { recursive: true });
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT ?? 'playwright');
const server = await createServer({ root: new URL('..', import.meta.url).pathname, server: { port: 0, host: '127.0.0.1', fs: { strict: false } }, logLevel: 'error' });
await server.listen();
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
const scenes = (process.env.SCENES ?? '').split(';').filter(Boolean).map(s => s.split(':'));
const T = Number(process.env.TIMEOUT ?? 600000);
try {
  for (const [name, seed, face, x, y, hour, framesS = '1', backS = '11'] of scenes) {
    const frames = Number(framesS), back = Number(backS);
    const ctx = await browser.newContext({ viewport: { width: 460, height: 1024 }, deviceScaleFactor: 1, hasTouch: true });
    const page = await ctx.newPage();
    page.setDefaultTimeout(T);
    page.on('pageerror', e => console.error('page error:', e.message));
    await page.goto(url + `?qa&hour=${hour}&weather=clear`, { waitUntil: 'load', timeout: T });
    await page.waitForFunction(() => window.__idle, null, { timeout: T });
    const place = async (dist) => page.evaluate(async ([seed, face, x, y, dist]) => {
      const S = await import('/src/bigworld/sphere.ts');
      const g = window.__idle.game;
      const home = S.fromFace(face, x, y), from = S.fromFace(face, x - dist, y);
      g.world.p = from;
      g.world.f = S.tangent(from, [home[0] - from[0], home[1] - from[1], home[2] - from[2]]);
    }, [Number(seed), Number(face), Number(x), Number(y), dist]);
    await page.evaluate(async ([seed]) => {
      const g = window.__idle.game;
      g.introSeen = true; g.hometown = true; g.seed = seed;
      g.world = g.world ?? { gen: 7, lmNames: 1 };
      for (const h of g.heroes ?? []) h.level = Math.max(h.level ?? 1, 40);
    }, [Number(seed)]);
    await place(back);
    await page.evaluate(() => window.__idle.save());
    await page.reload({ waitUntil: 'load', timeout: T });
    await page.waitForFunction(() => window.__idle, null, { timeout: T });
    const calm = () => page.evaluate(() => { const w = window.__idle.world; w.nextEnemy = 1e9; w.enemy = null; w.treasure = null; w.nextChest = 1e9; });
    await calm();
    await page.waitForTimeout(2500);
    await page.mouse.click(230, 330);   // dismiss the title tap
    await calm();
    await place(back);
    // Let the chart build and the animals wake (the party held in place, facing them).
    for (let k = 0; k < 16; k++) { await place(back); await calm(); await page.waitForTimeout(500); }
    const stats = await page.evaluate(() => JSON.stringify(window.__idle.world.wildOf?.stats ?? null));
    console.log(name, 'stats', stats);
    if (frames <= 1) {
      await place(back);
      await page.waitForTimeout(150);
      const file = `${out}/${name}.png`;
      await page.screenshot({ path: file });
      console.log(file);
    } else {
      for (let f = 0; f < frames; f++) {
        const d = back - (back - 2) * f / (frames - 1);
        // Walk the party in over the frame (several small steps), then shoot.
        for (let s = 0; s < 5; s++) { await place(d + (back - 2) / (frames - 1) * (1 - (s + 1) / 5)); await calm(); await page.waitForTimeout(50); }
        const file = `${out}/${name}-${String(f + 1).padStart(2, '0')}.png`;
        await page.screenshot({ path: file });
        console.log(file);
      }
    }
    await ctx.close();
  }
} finally {
  await browser.close();
  await server.close();
}
