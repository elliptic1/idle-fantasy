// Looking around during a fight (src/bigworld/fight-view.ts): boots the real game at phone size, starts fights on
// open land, a mountainside and at sea, and turns the view: round the fight in the normal view, anywhere in Peaceful
// View. One strip a set: the canvas at each turn (degrees right / up).
//   PLAYWRIGHT=/path/to/node_modules/playwright node tools/fight-look-shot.mjs [outdir]
//   SPOTS=open,uphill,cliff,shore,sea  VIEWS=normal,peaceful  FOES=group,lone,boss  LOOKS=0/0,45/0,90/0  FILM=1 (the fight going on, a row a turn)
import { build } from 'esbuild';
import { createServer } from 'node:http';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { extname, resolve } from 'node:path';
import { homedir } from 'node:os';
import { createRequire } from 'node:module';
const out = process.argv[2] ?? `${homedir()}/if-screenshots/fight-look`;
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
  const found = await page.evaluate(async need => {
    const { world: w, game: g } = window.__idle, { S, G } = window;
    g.introSeen = g.hometown = true;
    window.__draw = w.draw.bind(w); window.__update = w.update.bind(w); w.draw = () => {}; w.update = () => {};
    const want = {
      open: s => s.every(v => !v.bad && Math.abs(v.rel) < 0.6),
      shore: s => s[0].ok && s.filter(v => v.wet).length >= s.length * 0.5 && !s[1].wet,
      cliff: s => s.filter(v => v.rel < -3).length >= s.length * 0.4 && !s.some(v => v.wet),
      uphill: s => s.filter(v => v.rel > 3).length >= s.length * 0.4 && !s.some(v => v.wet),
    };
    const spots = window.__spots = {};
    want.sea = s => s.every(v => v.wet);
    for (const r of G.planet(g.seed).regions.slice(0, 90)) {
      if (need.every(k => spots[k])) break;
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
  }, (process.env.SPOTS ?? 'open,sea').split(',').map(s => s === 'airship' ? 'open' : s));
  console.log('found', found.join(' '));
  const list = (k, d) => process.env[k]?.split(',') ?? d;
  for (const spot of list('SPOTS', ['open', 'sea']).filter(s => found.includes(s))) for (const view of list('VIEWS', ['normal', 'peaceful'])) for (const foes of list('FOES', ['group'])) {
    const looks = list('LOOKS', view === 'normal' ? ['0/0', '45/0', '90/0', '135/0', '180/0', '270/0', '30/-50'] : ['0/0', '20/0', '60/0', '180/0', '270/0', '0/50', '0/-50']).map(s => s.split('/').map(Number));
    const [url, at] = await page.evaluate(([spot, view, foes, looks, film]) => {
      const { world: w, game: g } = window.__idle, { S } = window, q = window.__spots[spot];
      g.peacefulView = view !== 'normal';
      w.battle = w.defeat = w.chat = w.enemy = w.treasure = w.arrival = w.flight = null; w.resting = false; w.stageT = 0; w.fightT = 0; w.look.drop();
      w.jump(q.p, q.f); w.arrival = null; w.camUp = w.bodyUp = q.f; w.h0 = -1;
      w.zoom = w.zoomGoal = 0; w.scout.set('walk', true);
      const tick = n => { for (let i = 0; i < n; i++) { w.clock += 1 / 30; if (spot === 'sea') { w.boat = true; w.boatT = 1; w.vessel = 'ship'; } window.__draw(); } };
      tick(6);
      const look = (archetype, size, seed) => ({ archetype, hue: 20 + seed * 60, size, seed });
      const foe = { p: w.ahead(3, 0), look: look(8, foes === 'boss' ? 3 : 1, 1), name: 'Foe', boss: foes === 'boss', level: film ? 1 : 5 };
      if (foes === 'group') {
        const at = [[90, 182], [48, 182], [132, 182], [70, 152], [110, 152]];
        foe.group = [[2, 2], [8, 1], [3, 1], [1, 1], [4, 1]].map(([a, z], i) => ({ look: look(a, z, i + 1), name: `Foe ${i}`, side: (at[i][0] - 90) / 30, fwd: (248 - at[i][1]) / 36 }));
        foe.look = foe.group[0].look;
      }
      w.startBattle(foe);
      const c = w.ctx.canvas, o = document.createElement('canvas'), out = []; o.width = c.width * looks.length; o.height = c.height;
      tick(26);
      looks.forEach(([yaw, pitch], i) => {
        const l = w.look, D = Math.PI / 180;
        l.drop();
        if (yaw || pitch) { tick(2); l.press(); l.toYaw = l.yaw = yaw * D; l.toPitch = l.pitch = pitch * D; }
        tick(8);
        out.push([yaw, pitch, w.partyAt() && Object.values(w.partyAt()).map(Math.round).join()]);
        o.getContext('2d').drawImage(c, c.width * i, 0);
      });
      if (film) {   // the fight goes on, seen from each side: 12 moments of it
        o.width = c.width * 12; o.height = c.height * (looks.length - 1);
        looks.slice(1).forEach(([yaw], r) => {
          const l = w.look, a = yaw * Math.PI / 180;
          l.drop(); l.press();
          for (let i = 0; i < 12; i++) {
            for (let t = 0; t < 4; t++) { l.held = true; l.toYaw = l.yaw = a; window.__update(1 / 30, null); w.battle && (w.battle.foes.forEach(m => m.hp = Math.max(m.hp, m.max / 2))); window.__draw(); }
            o.getContext('2d').drawImage(c, c.width * i, c.height * r);
          }
        });
      }
      w.look.drop();
      return [o.toDataURL('image/png'), out];
    }, [spot, view, foes, looks, !!process.env.FILM]);
    writeFileSync(`${out}/${spot}-${view}-${foes}.png`, Buffer.from(url.split(',')[1], 'base64'));
    console.log(spot, view, foes, JSON.stringify(at));
  }
} finally { await browser.close(); server.close(); }
