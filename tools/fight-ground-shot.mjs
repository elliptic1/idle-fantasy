// Where foes stand in a fight on the map (src/bigworld/fight-ground.ts): boots the real game at phone size,
// takes the party to open land, a shore, a mountainside and a parked airship, and starts the same group fight
// in each, in the normal and the Peaceful view.
//   PLAYWRIGHT=/path/to/node_modules/playwright node tools/fight-ground-shot.mjs [outdir]     ROOT=<other checkout, for a before>
//   SPOTS=open,sea  VIEWS=normal,peaceful-low,peaceful  FILM=1 (the first second, frame by frame)
import { build } from 'esbuild';
import { createServer } from 'node:http';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { extname, resolve } from 'node:path';
import { homedir } from 'node:os';
import { createRequire } from 'node:module';
const out = process.argv[2] ?? `${homedir()}/if-screenshots/fight-ground`;
mkdirSync(out, { recursive: true });
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? 'playwright');
const root = resolve(process.env.ROOT ?? new URL('..', import.meta.url).pathname), dist = resolve(out, '.bundle');
await build({
  stdin: { contents: `import './src/main';\nimport * as S from './src/bigworld/sphere';\nimport * as G from './src/bigworld/gen';\nObject.assign(window, { S, G });`, resolveDir: root, loader: 'ts' },
  bundle: true, format: 'esm', splitting: true, outdir: dist, entryNames: 'shot', logLevel: 'error',
  loader: { '.png': 'file', '.woff': 'file', '.woff2': 'file', '.ttf': 'file', '.mp3': 'file', '.ogg': 'file' },
  define: { 'import.meta.env.DEV': 'false', 'import.meta.env.PROD': 'true' },
});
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
const browser = await chromium.launch({ args: ['--ignore-gpu-blocklist', '--enable-gpu'] });
try {
  const page = await (await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, hasTouch: true })).newPage();
  page.on('pageerror', e => console.error('page error:', e.message));
  page.on('console', m => m.type() === 'error' && console.error('console:', m.text().slice(0, 300)));
  await page.addInitScript(() => { window.requestAnimationFrame = f => setTimeout(() => f(performance.now()), 1000); });
  await page.goto(`http://127.0.0.1:${server.address().port}/?qa&hour=11&weather=clear`, { waitUntil: 'load', timeout: 240000 });
  await page.waitForFunction(() => window.__idle?.world, null, { timeout: 240000, polling: 200 });
  // Find the spots: scan the country round a few regions for each kind of ground, facing the trouble.
  const found = await page.evaluate(async () => {
    const { world: w, game: g } = window.__idle, { S, G } = window;
    g.introSeen = g.hometown = true;
    window.__draw = w.draw.bind(w); w.draw = () => {}; w.update = () => {};
    const want = {
      open: s => s.every(v => !v.bad && Math.abs(v.rel) < 0.6),
      shore: s => s[0].ok && s.filter(v => v.wet).length >= s.length * 0.5 && !s[1].wet,
      cliff: s => s.filter(v => v.rel < -3).length >= s.length * 0.4 && !s.some(v => v.wet),
      uphill: s => s.filter(v => v.rel > 3).length >= s.length * 0.4 && !s.some(v => v.wet),
    };
    const spots = window.__spots = {};
    want.sea = s => s.every(v => v.wet);
    for (const r of G.planet(g.seed).regions.slice(0, 90)) {
      if (Object.keys(want).every(k => spots[k])) break;
      w.jump(r.p, S.tangent(r.p, [0, 0, 1]));
      const c = w.chart, N = Math.round(Math.sqrt(c.alt.length)), m = N >> 1;
      for (let y = m - 24; y < m + 24; y += 3) for (let x = m - 24; x < m + 24; x += 3) {
        const p = c.fromChart(x + 0.5, y + 0.5), a0 = w.g3.altAt(c, x + 0.5, y + 0.5);
        const wet = c.water(p);
        if (!wet && c.partyBlocked(p)) continue;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const s = [];
          for (let u = 1; u <= 13; u += 1.5) for (const l of [-3, 0, 3]) {
            const X = x + 0.5 + dx * u - dy * l, Y = y + 0.5 + dy * u + dx * l, v = c.fromChart(X, Y);
            s.push({ rel: w.g3.altAt(c, X, Y) - a0, wet: c.water(v), bad: c.partyBlocked(v) || c.water(v), ok: true });
          }
          for (const k in want) if (!spots[k] && wet === (k === 'sea') && want[k](s)) { const q = c.fromChart(x + 0.5 + dx * 5, y + 0.5 + dy * 5); spots[k] = { p, f: S.tangent(p, q.map((v, i) => v - p[i])) }; }
        }
      }
    }
    if (spots.open) spots.airship = spots.open;
    return Object.keys(spots);
  });
  console.log('found', found.join(' '));
  const list = (k, d) => process.env[k]?.split(',') ?? d, film = !!process.env.FILM;
  for (const spot of list('SPOTS', found).filter(s => found.includes(s))) for (const view of list('VIEWS', ['normal', 'peaceful-low', 'peaceful'])) {
    const [url, info] = await page.evaluate(([spot, view, film]) => {
      const { world: w, game: g } = window.__idle, { S } = window, q = window.__spots[spot];
      g.peacefulView = view !== 'normal';
      w.battle = w.defeat = w.chat = w.enemy = w.treasure = w.arrival = w.flight = null; w.resting = false; w.stageT = 0; w.fightT = 0;
      if (g.world.airship) g.world.airship.p = undefined;
      w.jump(q.p, q.f); w.arrival = null; w.camUp = w.bodyUp = q.f; w.h0 = -1;
      w.zoom = w.zoomGoal = view === 'peaceful' ? 0 : -1; w.scout.set('walk', true);
      if (spot === 'airship') g.world.airship = { ...g.world.airship, p: w.ahead(7, 0) };
      const tick = n => { for (let i = 0; i < n; i++) { w.clock += 1 / 30; if (spot === 'sea') { w.boat = true; w.boatT = 1; w.vessel = 'ship'; } window.__draw(); } };
      tick(6);
      const look = (archetype, size, seed) => ({ archetype, hue: 20 + seed * 60, size, seed });
      const foe = { p: w.ahead(3, 0), look: look(8, 1, 1), name: 'Foe', boss: false, level: 5 };
      const group = [[2, 2], [8, 1], [3, 1], [1, 1], [4, 1]].map(([a, z], i) => ({ look: look(a, z, i + 1), name: `Foe ${i}`, side: 0, fwd: 0 }));
      const at = [[90, 182], [48, 182], [132, 182], [70, 152], [110, 152]];
      group.forEach((m, i) => { m.side = (at[i][0] - 90) / 30; m.fwd = (248 - at[i][1]) / 36; });
      foe.group = group; foe.look = group[0].look;
      w.startBattle(foe);
      const c = w.ctx.canvas, o = document.createElement('canvas'), n = film ? 6 : 1; o.width = c.width * n; o.height = c.height;
      for (let i = 0; i < n; i++) { tick(film ? (i ? 6 : 1) : 45); o.getContext('2d').drawImage(c, c.width * i, 0); }
      return [o.toDataURL('image/png'), { turnedTo: S.angle(w.camUp, q.f).toFixed(2), foes: w.battle.foes.map((m, j) => { const at = w.fightSpots?.foes[j].at; return { x: Math.round(90 + m.side * 30), y: Math.round(248 - m.fwd * 36), wet: at && w.chart.water(at), blocked: at && w.chart.partyBlocked(at) }; }) }];
    }, [spot, view, film]);
    writeFileSync(`${out}/${spot}-${view}.png`, Buffer.from(url.split(',')[1], 'base64'));
    console.log(spot, view, JSON.stringify(info));
  }
} finally { await browser.close(); server.close(); }
