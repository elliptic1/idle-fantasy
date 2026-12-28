// Looking around (Todd 2026-12-26, lookaround.ts): boots the real game at phone size, picks Look around from the
// ⋯ menu, drags the world, and saves the view turned, tilted up to the zenith and down, by night and
// by day, on foot and in the airship, and after Done (which must be the view it started from).
// Prints each shot's yaw, pitch and heading, and what a frame costs at rest and while spinning; exit 1 on a
// page error or a view that does not come back.
//   PLAYWRIGHT=/path/to/node_modules/playwright node tools/look-around-shot.mjs [outdir]
//   GL=gl-egl (a real GPU; default: SwiftShader, slow with the 3D lighting);
//   ZOOM=0 (-1 low chase .. 1 wide); SETS=night,day,walk,flight,flight-night,sail,hills,scout,high; SEED=4242; FAR=20 (degrees from home)
import { createServer } from 'vite';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { createRequire } from 'node:module';
const out = process.argv[2] ?? `${homedir()}/if-screenshots/look-around`;
mkdirSync(out, { recursive: true });
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? 'playwright');
const server = await createServer({ root: new URL('..', import.meta.url).pathname, server: { port: 0, host: '127.0.0.1', fs: { strict: false } }, logLevel: 'error' });
await server.listen();
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch({ ...(process.env.CHROME ? { executablePath: process.env.CHROME } : {}), args: process.env.GL ? [`--use-angle=${process.env.GL}`, '--ignore-gpu-blocklist'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const env = { zoom: process.env.ZOOM ?? '0', seed: +(process.env.SEED ?? 4242), far: +(process.env.FAR ?? 20) };
let bad = 0;
const SETS = {
  night: { hour: 0, shots: [['rest'], ['yaw90', -90], ['yaw180', -180], ['yaw270', -270], ['up45', 0, 45], ['up90', 0, 90], ['yaw90-up45', -90, 45], ['down', 0, -50], ['after']] },
  day: { hour: 11, shots: [['rest'], ['yaw90', -90], ['yaw180', -180], ['yaw270', -270], ['up20', 0, 20], ['up45', 0, 45], ['up90', 0, 90], ['down25', 0, -25], ['down', 0, -50], ['yaw180-down', -180, -50], ['after']] },
  walk: { hour: 11, walk: true, shots: [['rest'], ['yaw90', -90], ['yaw180-up20', -180, 20], ['down', 0, -50], ['after']] },
  sail: { hour: 11, sail: true, shots: [['rest'], ['yaw90', -90], ['yaw180', -180], ['up30', 0, 30], ['down', 0, -50], ['after']] },
  flight: { hour: 11, flight: true, shots: [['rest'], ['yaw90', -90], ['yaw180', -180], ['up30', 0, 30], ['up60', 0, 60], ['down', 0, -50], ['after']] },
  'flight-night': { hour: 0, flight: true, shots: [['rest'], ['yaw90', -90], ['yaw90-up45', -90, 45], ['up90', 0, 90], ['after']] },
  hills: { hour: 11, hills: true, shots: [['rest'], ['yaw90', -90], ['yaw180', -180], ['yaw270', -270], ['yaw180-up30', -180, 30], ['yaw180-down', -180, -50], ['up45', 0, 45], ['after']] },
  high: { hour: 11, scout: 'high', shots: [['rest'], ['yaw90', -90], ['up30', 0, 30], ['down', 0, -50], ['after']] },
  scout: { hour: 11, scout: 'bird', shots: [['rest'], ['yaw90', -90], ['up30', 0, 30], ['up90', 0, 90], ['down', 0, -50], ['after']] },
};
try {
  for (const set of (process.env.SETS ?? 'night,day,flight').split(',')) {
    const { hour, shots, flight, scout, hills, walk, sail } = SETS[set];
    const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 1, hasTouch: true }), page = await ctx.newPage();
    page.on('pageerror', e => { bad++; console.error('page error:', e.message); });
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) { bad++; console.error('console error:', m.text().slice(0, 300)); } });
    await page.goto(`${url}?qa&hour=${hour}&weather=clear`, { timeout: 240000 });
    await page.waitForFunction(() => window.__idle, null, { timeout: 240000 });
    // Open country well away from home (as sky-shot.mjs does).
    await page.evaluate(async env => {
      const G = await import('/src/bigworld/gen.ts'), S = await import('/src/bigworld/sphere.ts');
      const g = window.__idle.game;
      g.seed = env.seed;
      const P = G.planet(g.seed), deg = r => S.angle(r.p, P.spawn) * 180 / Math.PI;
      const near = P.regions.filter(r => [0, 2, 4, 6].includes(G.biomeAt(g.seed, r.p, P.spawn, P.seaLevel))).reduce((b, r) => Math.abs(deg(r) - env.far) < Math.abs(deg(b) - env.far) ? r : b);
      const p = G.nearestLand(g.seed, G.offset(near.p, 45, 30), 400), ahead = G.offset(p, 10, 0);
      g.world = { p, f: S.tangent(p, ahead.map((v, i) => v - p[i])), gen: 7, lmNames: 1 };
      g.introSeen = g.hometown = g.dragged = true;
      window.__idle.save();
      localStorage.setItem('idle-fantasy.zoom', env.zoom);
    }, env);
    await page.reload({ timeout: 240000 });
    await page.waitForFunction(() => window.__idle, null, { timeout: 240000 });
    await page.waitForTimeout(2600);
    await page.mouse.click(200, 400);
    await page.waitForTimeout(1500);
    // No fights, chests or folk in the way, and the party holds its heading (steerhold.ts).
    await page.evaluate(async ({ flight, scout, hills, walk, sail }) => {
      const w = window.__idle.world, Q = await import('/src/bigworld/quality.ts');
      w.tuneFrame = () => {}; w.perf = Q.newQuality();   // full quality, however slow this machine is
      const orig = w.update.bind(w);
      window.__still = !walk;
      w.clearDestination?.();
      w.update = (dt, steer) => {
        w.enemy = null; w.nextEnemy = 1e12; w.treasure = null; w.nextChest = 1e12; w.wander = null; w.talk = null; w.chat = null; w.arrival = null;
        if (!w.flight && !w.aboard) { w.hold = { pole: [...w.pole], left: 600, total: 600 }; if (window.__still) w.pauseUntil = 1e12; else if (w.pauseUntil > 1e11) w.pauseUntil = 0; }
        orig(dt, steer);
      };
      if (scout) w.scout.set(scout, true);
      if (hills) {   // stand at the foot of a mountainside, facing it: looking back swings the lens into it
        const { planet } = await import('/src/bigworld/gen.ts'), S = await import('/src/bigworld/sphere.ts');
        const { clearance } = await import('/src/bigworld/lookaround.ts');
        let best = { k: 1 };
        for (const r of planet(w.game.seed).regions.slice(0, 80)) {
          w.jump(r.p, S.tangent(r.p, [0, 0, 1]));
          const c = w.chart, N = Math.round(Math.sqrt(c.alt.length)), cam = w.chaseCamera;
          for (let y = 24; y < N - 24; y += 3) for (let x = 24; x < N - 24; x += 3) {
            const p = c.fromChart(x + 0.5, y + 0.5), h0 = c.alt[y * N + x];
            if (h0 < 0 || c.partyBlocked(p)) continue;
            for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
              const k = clearance(cam, Math.PI, d => { const t = Math.round(cam.dp - d); return w.g3.altAt(c, x + dx * t + 0.5, y + dy * t + 0.5) - w.g3.altAt(c, x + 0.5, y + 0.5); });
              if (k > best.k && k < 2.2) best = { k, p, to: c.fromChart(x + 0.5 + dx * 5, y + 0.5 + dy * 5) };
            }
          }
          if (best.k > 1.5) break;
        }
        window.__hill = best.k;
        w.jump(best.p, S.tangent(best.p, best.to.map((v, i) => v - best.p[i])));
      }
      w.enterInterior = () => false;   // no wreck or town on the way
      if (sail) {   // out at sea on the way between two far harbours
        const P = await import('/src/bigworld/ports.ts'), S = await import('/src/bigworld/sphere.ts'), seed = w.game.seed, hs = P.harbours(seed), save = w.game.world;
        for (const a of hs) {
          const b = hs.find(h => h !== a && h.sea === a.sea && S.angle(P.harbourAt(seed, h).p, P.harbourAt(seed, a).p) > 0.3), route = b && P.seaRoute(seed, a, b);
          if (!route || route.length < 4) continue;
          save.vehicles = { ...save.vehicles, ship: 1 };
          save.voyage = { from: P.berth(seed, a), to: P.berth(seed, b), name: b.name, route: route.slice(2) };
          save.ship = undefined; w.pauseUntil = 0;
          w.jump(route[1], S.tangent(route[1], route[2].map((v, i) => v - route[1][i])));
          break;
        }
      }
      if (flight) {
        const p = w.pos, f = w.heading, a = 0.25, to = p.map((v, i) => v * Math.cos(a) + f[i] * Math.sin(a));
        w.flight = { to, name: 'afar', phase: 1, alt: 1, land: to, route: [to] };
      }
    }, { flight, scout, hills, walk, sail });
    // Waits run on the game's own clock: a busy machine may draw a few frames a second.
    const game = async secs => { const t = await page.evaluate(() => window.__idle.world.clock); await page.waitForFunction(t => window.__idle.world.clock > t, t + secs, { timeout: 240000 }); };
    await game(8);
    const x0 = 400, y0 = 450, pick = async () => { await page.click('#tools-toggle'); await page.click('#look-around'); }, done = () => page.click('#tool-done');
    const state = () => page.evaluate(() => {
      const w = window.__idle.world, c = w.camera, deg = r => Math.round(r * 1800 / Math.PI) / 10;
      return { yaw: deg(w.look.yaw), pitch: deg(w.look.pitch), lift: +w.look.lift.toFixed(2), body: deg(w.bodyRel), face: w.partyFace, deck: w.deck ? deg(w.deck.yaw) : undefined, hy: Math.round(c.hy), f: Math.round(c.f), party: Math.round(w.feetRow()), heading: [...w.heading], camUp: [...w.camUp], pos: [...w.pos], notice: !document.getElementById('notice').hidden };
    });
    const angle = (a, b) => Math.acos(Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])) * 180 / Math.PI;
    let rest;
    for (const [name, yaw = 0, pitch = 0] of shots) {
      const looks = !!(yaw || pitch);
      if (looks) {
        await pick();
        await page.mouse.move(x0, y0); await page.mouse.down();
        await page.mouse.move(x0 + yaw / 0.8, y0 - pitch / 0.7, { steps: 12 });
      }
      await game(looks ? 2 : 1.5);
      const s = await state();
      rest ??= s;
      await page.screenshot({ path: `${out}/${set}-${name}.png`, timeout: 180000 });
      if (looks && (Math.abs(((s.yaw - yaw + 540) % 360) - 180) > 1 || Math.abs(s.pitch - pitch) > 1)) { bad++; console.error(`${set}-${name}: asked ${yaw}/${pitch}, got ${s.yaw}/${s.pitch}`); }
      const turned = angle(s.heading, rest.heading).toFixed(2), cam = angle(s.camUp, rest.camUp).toFixed(2);
      console.log(`${set}-${name}`, JSON.stringify({ ...s, heading: undefined, camUp: undefined, pos: undefined }), `heading moved ${turned}°, chase camera ${cam}°`);
      if (looks) { await page.mouse.up(); await done(); await game(1.2); }
      if (!looks && (s.yaw || s.pitch || s.lift !== 1 || s.hy !== rest.hy || s.f !== rest.f)) { bad++; console.error(`${set}-${name}: not at rest`, JSON.stringify(s)); }
    }
    // What a frame costs: drawing only, at rest and with the thumb going round and up and down.
    const cost = async spin => {
      await page.evaluate(() => { const w = window.__idle.world; if (!window.__cost) { const d = w.draw.bind(w); w.draw = () => { const t = performance.now(); d(); window.__cost.push(performance.now() - t); }; } window.__cost = []; });
      if (spin) { await pick(); await page.mouse.move(x0, y0); await page.mouse.down(); }
      const t0 = Date.now();
      for (let i = 0; Date.now() - t0 < 6000; i++) { if (spin) await page.mouse.move(x0 - 150 + 150 * Math.cos(i / 9), y0 + 70 * Math.sin(i / 13)); await page.waitForTimeout(16); }
      if (spin) { await page.mouse.up(); await done(); }
      return page.evaluate(() => { const c = window.__cost.sort((a, b) => a - b); return `median ${c[c.length >> 1].toFixed(1)} ms, p95 ${c[Math.floor(c.length * 0.95)].toFixed(1)} ms (${c.length} frames, quality ${window.__idle.world.quality.lvl})`; });
    };
    console.log(`${set} frame at rest: ${await cost(false)}`);
    console.log(`${set} frame spinning: ${await cost(true)}`);
    await ctx.close();
  }
} finally { await browser.close(); await server.close(); }
process.exit(bad ? 1 : 0);
