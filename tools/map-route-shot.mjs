// 2026-12-13: screenshots of the way ahead on the World Map (bigworld/maproute.ts): the route chip, the route
// line bending round rock or water, the destination flag + label, "You are here", the map framed on open,
// the full-screen globe, and the no-destination state. Phone size (460 x 1024).
//   PLAYWRIGHT=/path/to/node_modules/playwright node tools/map-route-shot.mjs [outdir]
import { createServer } from 'vite';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { createRequire } from 'node:module';
const outDir = process.argv[2] ?? `${homedir()}/if-screenshots/map-route`;
mkdirSync(outDir, { recursive: true });
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT ?? 'playwright');
const server = await createServer({ root: new URL('.', import.meta.url).pathname + '..', server: { port: 0, host: '127.0.0.1' }, logLevel: 'error' });
await server.listen();
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
const W = 460, H = 1024;
try {
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  const seedPage = await ctx.newPage();
  seedPage.setDefaultTimeout(600000);
  await seedPage.goto(url, { waitUntil: 'commit', timeout: 600000 });
  // A start and a destination ~120-220 tiles apart where the straight line crosses rock or sea and the
  // walk's planner goes round (its route at least 1.25x the straight line).
  const cache = `${outDir}/.seed.json`;
  const { existsSync, readFileSync, writeFileSync } = await import('node:fs');
  const found = existsSync(cache) ? JSON.parse(readFileSync(cache, 'utf8')) : await seedPage.evaluate(async () => {
    const E = await import('/src/economy.ts');
    const G = await import('/src/bigworld/gen.ts');
    const S = await import('/src/bigworld/sphere.ts');
    const A = await import('/src/bigworld/atlas.ts');
    const R = await import('/src/bigworld/maproute.ts');
    const seed = 424242;
    const g = E.newGame(Date.now(), seed); g.introSeen = true; g.hometown = true;
    const pl = G.planet(seed), home = pl.spawn;
    const dir = (p, a) => { const e = S.norm(S.cross([0, 0, 1], p)), n = S.cross(p, e); return S.tangent(p, [e[0] * Math.cos(a) + n[0] * Math.sin(a), e[1] * Math.cos(a) + n[1] * Math.sin(a), e[2] * Math.cos(a) + n[2] * Math.sin(a)]); };
    const blockedAlong = (a, b) => { const d = S.angle(a, b) * S.RADIUS, f = S.tangent(a, [b[0] - a[0], b[1] - a[1], b[2] - a[2]]); let n = 0; for (let k = 1; k < 40; k++) { const t = G.baseTerrain(seed, S.walk(a, f, d * k / 40).p); if (G.BLOCKED[t] || t === 3) n++; } return n; };
    let tries = 0;
    for (const r0 of [0, 400, 900, 1500, 2200]) for (let i = 0; i < 8; i++) {
      const start = r0 ? S.walk(home, dir(home, i * Math.PI / 4), r0).p : home;
      if (G.BLOCKED[G.baseTerrain(seed, start)] || G.baseTerrain(seed, start) === 3) continue;
      for (let j = 0; j < 12; j++) for (const d of [140, 190]) {
        const goal = S.walk(start, dir(start, j * Math.PI / 6), d).p;
        const t = G.baseTerrain(seed, goal);
        if (G.BLOCKED[t] || t === 3 || blockedAlong(start, goal) < 4) continue;
        if (++tries > 30) return { none: true, tries };
        const L = R.coarsePlanner(seed);
        L.request(start, goal, 0, true);
        while (!L.step(1000));
        if (L.plan?.kind !== 'goal') continue;
        let len = 0; for (let k = 1; k < L.path.length; k++) len += S.angle(L.path[k - 1], L.path[k]) * S.RADIUS;
        if (len < d * 1.25) continue;
        const spot = A.spotAt(seed, goal, start);
        g.world = { p: start, f: dir(start, j * Math.PI / 6), dest: { id: A.spotId(spot.p), name: A.spotName(spot), p: spot.p } };
        return { json: JSON.stringify(g), start, goal: spot.p, name: A.spotName(spot), d, len: Math.round(len), tries };
      }
      if (!r0) break;
    }
    return { none: true, tries };
  });
  await seedPage.close();
  if (!found.none) writeFileSync(cache, JSON.stringify(found));
  if (found.none) throw new Error(`no bending route found (${found.tries} tries)`);
  console.log('dest', found.name, 'straight', found.d, 'route', found.len, 'tries', found.tries);
  const open = async (json, tag) => {
    const c = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
    await c.addInitScript(([json]) => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.clear(); const g = JSON.parse(json); g.stamp = Date.now(); localStorage.setItem('idle-fantasy.v2', JSON.stringify(g)); localStorage.setItem('idle-fantasy.hints', JSON.stringify({ heroes: true, gear: true, map: true, world: true })); } }, [json]);
    const p = await c.newPage();
    p.setDefaultTimeout(600000);
    p.on('pageerror', e => console.error(tag, 'page error:', e.message));
    await p.goto(url + '?qa&hour=13&weather=clear', { waitUntil: 'load', timeout: 600000 });
    await p.waitForFunction(() => window.__idle, null, { timeout: 600000 });
    await p.evaluate(() => { const w = window.__idle.world; w.nextEnemy = 1e9; w.enemy = null; w.nextChest = 1e9; });
    await p.waitForTimeout(4000);
    await p.mouse.click(230, 300);   // dismiss the title tap
    await p.waitForTimeout(2500);
    await p.evaluate(() => { const w = window.__idle.world; w.nextEnemy = 1e9; w.enemy = null; w.manualUntil = 0; });
    return { c, p };
  };
  const shot = async (p, name) => { const f = `${outDir}/${name}.png`; await p.screenshot({ path: f }); console.log(f); };
  const waitRoute = async p => {
    // The chip shows the route's numbers once planned; give the planner time (a few ms a frame).
    await p.waitForFunction(() => /Heading to/.test(document.querySelector('.map-route-chip')?.textContent ?? ''), null, { timeout: 120000 });
    await p.waitForTimeout(12000);
  };

  // 1. The Map tab, freshly opened: the party and the destination framed, the route, the chip.
  const { c, p } = await open(found.json, 'dest');
  // Walk there, as the place card's button does (a story step would otherwise steer the party).
  await p.evaluate(f => window.__idle.world.walkTo('shot:dest', f.name, f.goal), found);
  await p.waitForTimeout(1500);
  await p.evaluate(() => { const legend = [...document.querySelectorAll('button')].find(b => b.textContent === 'Got it'); legend?.click(); });
  await p.evaluate(() => document.getElementById('map').click());
  await waitRoute(p);
  await p.evaluate(() => { const legend = [...document.querySelectorAll('button')].find(b => b.textContent === 'Got it'); legend?.click(); });
  await p.waitForTimeout(800);
  console.log('chip:', await p.locator('.map-route-chip').first().textContent());
  await shot(p, '1-map-tab-opened-framed');
  // 2. Full screen: the same framing on the whole phone screen.
  await p.locator('.map-full-btn').first().click();
  await p.waitForTimeout(1500);
  // Re-open so the framing on open applies at full-screen size.
  await shot(p, '2-fullscreen-route');
  // 3. Zoomed in on the bend: the route round the rock, chevrons, flag label.
  await p.locator('.map-fab', { hasText: '+' }).first().click();
  await p.waitForTimeout(1600);
  await shot(p, '3-fullscreen-zoomed-in');
  // 4. Panned away, then the chip tapped: it frames the whole way there again.
  await p.locator('.map-fab', { hasText: '−' }).first().click();
  await p.waitForTimeout(1200);
  await p.mouse.move(230, 700); await p.mouse.down();
  for (let i = 1; i <= 20; i++) { await p.mouse.move(230 + i * 8, 700 - i * 25); await p.waitForTimeout(16); }
  await p.waitForTimeout(400); await p.mouse.up();
  await p.waitForTimeout(2000);
  await shot(p, '4a-panned-away-dest-arrow');
  await p.locator('.map-route-chip').first().click();
  await p.waitForTimeout(2200);
  await shot(p, '4b-chip-tapped-reframed');
  await c.close();

  // 5. No destination.
  const g2 = JSON.parse(found.json); delete g2.world.dest;
  const n = await open(JSON.stringify(g2), 'none');
  // As the quest card's Stop does: the story's walk waits, and the party has nowhere set.
  await n.p.evaluate(() => { const g = window.__idle.game; if (g.modules?.quests) g.modules.quests.storyHold = true; window.__idle.world.clearDestination(); });
  await n.p.waitForTimeout(1500);
  await n.p.evaluate(() => document.getElementById('map').click());
  await n.p.waitForTimeout(3000);
  await n.p.evaluate(() => { const legend = [...document.querySelectorAll('button')].find(b => b.textContent === 'Got it'); legend?.click(); });
  await n.p.waitForTimeout(800);
  console.log('chip:', await n.p.locator('.map-route-chip').first().textContent());
  await shot(n.p, '5-no-destination');
  await n.c.close();
} finally {
  await browser.close();
  await server.close();
}
