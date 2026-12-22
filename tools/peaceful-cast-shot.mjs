// Spells in Peaceful View: boots the real game at phone size, starts a group fight, freezes the game loop and
// steps chosen casts by hand (so a slow machine cannot change the timing), saving the world canvas.
//   PLAYWRIGHT=/path/to/node_modules/playwright node tools/peaceful-cast-shot.mjs [outdir]
//   STOPS=bird,hill,walk,normal  FAMILIES=holy,lightning  LEVEL=6  TIMES=0.3,0.6,0.7  HOUR=13  ROOT=<other checkout>
import { build } from 'esbuild';
import { createServer } from 'node:http';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { extname, resolve } from 'node:path';
import { homedir } from 'node:os';
import { createRequire } from 'node:module';
const out = process.argv[2] ?? `${homedir()}/if-screenshots/peaceful-casts`;
mkdirSync(out, { recursive: true });
const t0 = Date.now(), log = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(1) + 's', ...a);
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? 'playwright');
const list = (k, d) => (process.env[k] ?? d).split(',');
const stops = list('STOPS', 'bird,hill,walk,normal'), families = list('FAMILIES', 'holy,lightning,fire,ice,dark,summon,heal');
const times = list('TIMES', '0.3,0.6,0.7').map(Number), level = Number(process.env.LEVEL ?? 6);
// One bundle, not the dev server's hundreds of modules: much quicker to boot on a busy machine.
const root = resolve(process.env.ROOT ?? new URL('..', import.meta.url).pathname), dist = resolve(out, '.bundle');
await build({
  stdin: { contents: `import './src/main';\nimport * as P from './src/party';\nimport * as V from './src/jobs/vfx/gen';\nObject.assign(window, { P, V });`, resolveDir: root, loader: 'ts' },
  bundle: true, format: 'esm', splitting: true, outdir: dist, entryNames: 'shot', logLevel: 'error',
  loader: { '.png': 'file', '.woff': 'file', '.woff2': 'file', '.ttf': 'file', '.mp3': 'file', '.ogg': 'file' },
  define: { 'import.meta.env.DEV': 'false', 'import.meta.env.PROD': 'true' },
});
log('bundled');
const html = readFileSync(`${root}/index.html`, 'utf8').replace('/src/start.ts', '/shot.js').replace('</head>', '<link rel="stylesheet" href="/shot.css"></head>');
const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml' };
const server = createServer((req, res) => {
  const path = new URL(req.url, 'http://x').pathname;
  if (path === '/') return res.setHeader('Content-Type', 'text/html').end(html);
  for (const dir of [dist, `${root}/public`]) try {
    const body = readFileSync(`${dir}${path}`);
    return res.setHeader('Content-Type', TYPES[extname(path)] ?? 'application/octet-stream').end(body);
  } catch { /* the next folder */ }
  res.statusCode = 404; res.end();
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const browser = await chromium.launch({ channel: 'chromium', args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu'] });   // the GPU, where there is one log('browser up');
try {
  const page = await (await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, hasTouch: true })).newPage();
  page.on('pageerror', e => console.error('page error:', e.message));
  page.on('console', m => m.type() === 'error' && console.error('console:', m.text().slice(0, 300)));
  // The game's own frames are slowed right down: the shots draw every frame they need themselves.
  await page.addInitScript(() => { window.requestAnimationFrame = f => setTimeout(() => f(performance.now()), 1000); });
  await page.goto(`http://127.0.0.1:${server.address().port}/?qa&hour=${process.env.HOUR ?? 23}&weather=clear`, { waitUntil: 'load', timeout: 240000 });
  log('page loaded');
  await page.waitForFunction(() => window.__idle?.world, null, { timeout: 240000, polling: 200 });
  await page.evaluate(async () => {
    const { world: w, game: g } = window.__idle;
    g.introSeen = true; g.hometown = true;
    // The page's own loop stops here; the shots step and draw the world themselves.
    window.__draw = w.draw.bind(w); window.__update = w.update.bind(w);
    w.draw = () => {}; w.update = () => {};
  });
  log('world ready');
  for (const stop of stops) for (const family of families) {
    const shots = await page.evaluate(async ([stop, family, level, times]) => {
      const { world: w, game: g } = window.__idle, P = window.P;
      g.peacefulView = stop !== 'normal';
      w.battle = null; w.defeat = null; w.resting = false; w.chat = null; w.enemy = null;
      w.scout.set(stop === 'normal' ? 'walk' : stop, true);
      const look = (seed, archetype) => ({ archetype, hue: 120 + seed * 60, size: 1, seed });
      const group = [[-0.9, 0], [0, 1], [0.9, 2]].map(([side, a], i) => ({ look: look(i + 1, a), name: `Foe ${i}`, side, fwd: 4.2 + (i % 2) * 0.8 }));
      w.startBattle({ p: w.ahead(3, 0), look: group[0].look, name: 'Foe', boss: false, level: 20, group });
      const b = w.battle;
      w.stageK = stop === 'normal' ? 1 : 0;
      for (let i = 0; i < 4; i++) window.__draw();
      const ally = family === 'heal' || family === 'support';
      const plan = window.V.vfxPlan({ id: family, family, level, seed: 12, ...(family === 'summon' ? { sub: 'ice' } : {}) });
      const splash = plan.sweep && !ally ? [0, 30, 30] : null;
      P.queueTurn(b, 1, ally ? 0 : 60, false, family, null, 0, splash, null, { vfx: plan, support: ally, heals: ally ? [0, 1, 2, 3].map(target => ({ target, amount: 40 })) : undefined });
      const res = [];
      const canvas = w.ctx.canvas; let guard = 0, last = null;
      P.stepTurns(b, 0, () => {});
      for (const t of times) {
        while ((last = P.castScene(180, 320)) && last.t < t && guard++ < 400) P.stepTurns(b, 1 / 60, () => {});
        window.__draw(); window.__draw();   // twice: the spell is placed on the sprites of the frame before
        const o = document.createElement('canvas'); o.width = canvas.width; o.height = canvas.height; o.getContext('2d').drawImage(canvas, 0, 0);
        res.push({ t: last?.t, url: o.toDataURL('image/png') });
      }
      return res;
    }, [stop, family, level, times]);
    shots.forEach((s, i) => writeFileSync(`${out}/${stop}-${family}-${i}.png`, Buffer.from(s.url.split(',')[1], 'base64')));
    log(stop, family, shots.map(s => s.t?.toFixed(2)).join(' '));
  }
} finally { await browser.close(); server.close(); }
