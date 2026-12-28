// Inside the Starforge (Todd 2026-12-28): boots the real game at phone size (412x915) beside the forge, saves the
// gate (the Enter button), then each hall a few seconds in, and the last one at the Heart.
//   PLAYWRIGHT=/path/to/node_modules/playwright node tools/starforge-inside-shot.mjs [outdir]
import { createServer } from 'vite';
import { mkdirSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { createRequire } from 'node:module';
const out = process.argv[2] ?? `${homedir()}/if-screenshots/starforge-inside`;
mkdirSync(out, { recursive: true });
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? 'playwright');
const server = await createServer({ root: new URL('..', import.meta.url).pathname, cacheDir: `${tmpdir()}/sf-shot-vite`, server: { port: 0, host: '127.0.0.1', fs: { strict: false } }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
try {
  const page = await browser.newPage({ viewport: { width: 412, height: 915 }, hasTouch: true });
  page.on('pageerror', e => console.error('page error:', e.message));
  const url = server.resolvedUrls.local[0] + '?qa&hour=13&weather=clear';
  await page.goto(url, { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => window.__idle, null, { timeout: 60000 });
  await page.evaluate(async () => {
    const S = await import('/src/bigworld/sphere.ts'), P = await import('/src/bigworld/places.ts'), G = await import('/src/bigworld/gen.ts');
    const g = window.__idle.game; g.introSeen = true; g.hometown = true; g.seed = 7;
    const q = P.placeById(7, P.STARFORGE_ID);
    let p = null;
    for (let a = 0; a < 24 && !p; a++) { const o = G.offset(q.p, Math.cos(a) * 12, Math.sin(a) * 12), t = G.terrain(7, o); if (!G.BLOCKED[t] && !G.WATER[t]) p = o; }
    g.world = { p, f: S.tangent(p, S.bearingTo(p, q.p)), gen: 7, lmNames: 1, vehicles: { m: 1, canoe: 1 } };
    for (const h of g.heroes) h.level = 70;
    if (g.modules?.quests) g.modules.quests.storyHold = true;
    window.__idle.save();
  });
  await page.reload({ waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => window.__idle, null, { timeout: 60000 });
  const calm = () => page.evaluate(() => { const w = window.__idle.world; w.nextEnemy = w.nextChest = 1e9; w.enemy = null; if (w.inside) w.inside.stepIn = 1e9; });
  await calm(); await page.waitForTimeout(1500); await page.mouse.click(206, 300); await calm(); await page.waitForTimeout(1500);
  const shot = async n => { await page.screenshot({ path: `${out}/${n}.png` }); };
  await shot('gate');
  console.log('door', await page.evaluate(() => { const b = document.getElementById('town-door'); return b.hidden ? null : b.textContent.trim(); }));
  await page.evaluate(() => document.getElementById('town-door').click());
  await page.waitForTimeout(1200); await calm();
  console.log('inside', await page.evaluate(() => JSON.stringify(window.__idle.world.interior)));
  for (let n = 0; n < 9 && !process.env.QUICK; n++) {
    await page.evaluate(k => { const w = window.__idle.world; if (k) w.loadFloor(k); w.inside.stepIn = 1e9; w.inside.fade = null; }, n);
    await page.waitForTimeout(2600);
    await shot(`hall-${n + 1}`);
    // The whole hall, as painted.
    const art = await page.evaluate(() => window.__idle.world.inside.art.toDataURL());
    (await import('node:fs')).writeFileSync(`${out}/map-${n + 1}.png`, Buffer.from(art.split(',')[1], 'base64'));
  }
  await page.evaluate(() => { const w = window.__idle.world, s = w.inside, p = w.progress(); if (s.floor !== 8) w.loadFloor(8); s.fade = null; p.c[8] = 15; (p.lk ??= [])[8] = 7; s.goal = null; s.wait = 0; s.bubble = null; s.squad.reset(s.map, { x: 18, y: 19 }); s.x = 18; s.y = 19; });
  await page.waitForTimeout(1300); await shot('heart');
  await page.waitForTimeout(8000); await shot('heart-fight');
  // A captain and a sight.
  await page.evaluate(() => { const w = window.__idle.world; w.battle = null; w.loadFloor(6); const s = w.inside, p = w.progress(); s.stepIn = 1e9; p.c[6] = 31; p.lk[6] = 6; s.squad.reset(s.map, { x: 18, y: 26 }); s.x = 18; s.y = 26; });
  await page.waitForTimeout(2500); await shot('sight');
} finally { await browser.close(); await server.close(); }
