// Inside landmarks (Todd 2026-12-27, landmark-interior.ts): boots the real game at phone size (412x915), stands the
// party at the door of landmarks near home, lets it walk in by itself, and saves a screenshot of each at its aim.
//   PLAYWRIGHT=/path/to/node_modules/playwright node tools/landmark-interior-shot.mjs [outdir] [kind ...]
// kinds: tower tree gate light shrine temple cave icecave (default: all found within reach of home); or a kind and what claims it (tower-talk)
import { createServer } from 'vite';
import { mkdirSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { createRequire } from 'node:module';
const out = process.argv[2] ?? `${homedir()}/if-screenshots/landmark-interiors`, want = process.argv.slice(3);
mkdirSync(out, { recursive: true });
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? 'playwright');
const server = await createServer({ root: new URL('..', import.meta.url).pathname, cacheDir: `${tmpdir()}/lm-in-shot-vite`, server: { port: 0, host: '127.0.0.1', fs: { strict: false }, watch: null }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
let code = 0;
try {
  const page = await (await browser.newContext({ viewport: { width: 412, height: 915 }, hasTouch: true })).newPage();
  page.on('pageerror', e => { console.error('page error:', e.message); code = 1; });
  const load = () => page.waitForFunction(() => window.__idle, null, { timeout: 240000 });
  await page.goto(server.resolvedUrls.local[0] + '?qa&hour=13&weather=clear', { waitUntil: 'load', timeout: 240000 });
  await load();
  const sites = await page.evaluate(async want => {
    const G = await import('/src/bigworld/gen.ts'), S = await import('/src/bigworld/sphere.ts'), L = await import('/src/bigworld/landmark-interior.ts'), P = await import('/src/bigworld/places.ts');
    const g = window.__idle.game;
    g.introSeen = true; g.hometown = true; g.seed = 7;
    for (const h of g.heroes) h.level = 40;
    if (g.modules?.quests) g.modules.quests.storyHold = true;
    const home = P.homeOf(7).p, at = S.tileOf(home), got = {};
    for (let r = 2; r < 45; r++) for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) {
      if (Math.max(Math.abs(x), Math.abs(y)) !== r) continue;
      const cx = Math.floor(at.i / G.CHUNK) + x, cy = Math.floor(at.j / G.CHUNK) + y;
      for (const q of [L.caveOfChunk(7, at.face, cx, cy), G.landmarkOfChunk(7, at.face, cx, cy)]) {
        const h = q && L.hallFor(7, q), key = h && `${h.kind}-${h.aim}`;
        if (!h || got[key] || want.length && !want.includes(h.kind) && !want.includes(key)) continue;
        const R = q.R ?? G.structureStep(7, q, 1e9)?.R ?? 5;
        for (let a = 0; a < 12; a++) { const p = S.walk(q.p, S.turn(q.p, S.tangent(q.p, [0.3, 0.2, 0.9]), a * Math.PI / 6), R + 1).p, t = G.terrain(7, p); if (!G.BLOCKED[t] && !G.WATER[t]) { got[key] = { id: q.id, name: q.name, p: q.p, door: p }; break; } }
      }
    }
    g.world = { p: home, f: S.tangent(home, [0, 0, 1]), gen: 7, lmNames: 1, vehicles: { m: 1, canoe: 1 } };
    window.__idle.save();
    return got;
  }, want);
  await page.reload({ waitUntil: 'load', timeout: 240000 }); await load();
  await page.waitForTimeout(2500); await page.mouse.click(206, 300); await page.waitForTimeout(1000);
  for (const [key, q] of Object.entries(sites)) {
    await page.evaluate(q => {
      const w = window.__idle.world; w.nextEnemy = w.nextChest = 1e9; w.enemy = null; w.manualUntil = 0; w.arrival = null;
      const f = [0, 1, 2].map(i => q.p[i] - q.door[i]); w.jump(q.door, f); w.nextEnemy = w.nextChest = 1e9; w.pauseUntil = 0;
    }, q);
    try {
      await page.waitForFunction(() => window.__idle.world.inside, null, { timeout: 180000, polling: 100 });
      const aim = key.split('-')[1];
      // Rooms: the third room; anything else: the moment it is claimed.
      await page.waitForFunction(aim => { const w = window.__idle.world, s = w.inside; if (!s) return false; const n = w.progress().hr ?? 0; return aim === 'rooms' ? [0, 1, 2, 3].filter(i => n & 1 << i).length >= 2 && s.wait > 0 : aim === 'chest' ? s.goal?.kind === 'stop' && s.route.length < 3 && s.stop > 0 : s.hall.done && s.bubble; }, aim, { timeout: 60000, polling: 50 });
      await page.waitForTimeout(250);
      const f = `${out}/${key}.png`; await page.screenshot({ path: f }); console.log(f, q.name);
      if (aim === 'chest') {   // and the reveal, its prize showing
        await page.waitForFunction(() => { const w = window.__idle.world; return w.opening && w.treasureReveal.t >= 1.6 && w.treasureReveal.t <= 2; }, null, { timeout: 60000, polling: 30 });
        const o = `${out}/${key}-open.png`; await page.screenshot({ path: o }); console.log(o, q.name);
      }
      await page.waitForFunction(() => !window.__idle.world.inside, null, { timeout: 60000, polling: 200 });
      if (aim === 'map') {   // and the World Map close up: the landmarks the map named (area-map.ts)
        const click = sel => page.evaluate(sel => [...document.querySelectorAll('button')].find(b => b.matches(sel) || b.textContent === sel)?.click(), sel);
        const clean = () => page.evaluate(() => [...document.querySelectorAll('button')].find(b => b.textContent === 'Got it')?.click());
        await page.evaluate(() => document.getElementById('map').click()); await page.waitForTimeout(1500);
        await clean(); await page.waitForTimeout(500);
        await page.evaluate(() => document.querySelector('.map-full-btn')?.click()); await page.waitForTimeout(1500);
        await click('Party'); await page.waitForTimeout(1500);
        for (let k = 0; k < 11; k++) {
          await page.evaluate(() => [...document.querySelectorAll('.map-fab')].find(b => b.textContent.includes('+'))?.click()); await page.waitForTimeout(700);
          if (k > 4) { const o = `${out}/${key}-map-${String(k).padStart(2, '0')}.png`; await page.screenshot({ path: o }); console.log(o); }
        }
        await page.keyboard.press('Escape');
      }
      console.log('  out again, claimed:', await page.evaluate(id => window.__idle.world.explorer.known(id), q.id));
    } catch (e) { code = 1; console.error(key, q.name, e.message.split('\n')[0]); console.error('  ', await page.evaluate(id => { const w = window.__idle.world, s = w.inside; return JSON.stringify({ inside: s?.plan.name, t: s?.time, stop: s?.stop, wait: s?.wait, route: s?.route?.length, goal: s?.goal, done: s?.hall?.done, known: w.explorer.known(id), arrival: w.arrival?.id, arrived: w.arrivedAt, enemy: w.enemy?.name, battle: !!w.battle, resting: w.resting, clock: w.clock, pause: w.pauseUntil }); }, q.id)); await page.evaluate(() => { window.__idle.world.inside = null; window.__idle.game.world.inside = undefined; }); }
  }
} finally { await browser.close(); await server.close(); }
process.exit(code);
