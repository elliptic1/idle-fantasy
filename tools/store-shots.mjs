// Store listing screenshots (Play + App Store, 2026-12-15): boots the real game with a mid-game save
// (a levelled party, the lands round home explored, places in the journal, a walk under way) and shoots
// the screens a store visitor should see. One pass per target size:
//   ios  : 440 x 956 @3x  = 1320 x 2868 (App Store 6.9" iPhone)
//   play : 360 x 720 @3x  = 1080 x 2160 (Play phone, 2:1)
//   PLAYWRIGHT=/path/to/node_modules/playwright node tools/store-shots.mjs [outdir] [ios|play|both] [only,shots]
//   FRAME=1 ... : skip the shooting and frame the shots already in [outdir]/<target>/ into
//   [outdir]/<target>-store/NN-name.png (a caption over each, in the game's pixel font; battle uses BATTLE_PICK).
import { createServer } from 'vite';
import { mkdirSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { createRequire } from 'node:module';
const outDir = process.argv[2] ?? `${homedir()}/if-screenshots/store`;
const which = process.argv[3] ?? 'both';
const only = process.argv[4] ? new Set(process.argv[4].split(',')) : null;
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT ?? 'playwright');
const server = await createServer({ root: new URL('..', import.meta.url).pathname, server: { port: 0, host: '127.0.0.1' }, logLevel: 'error' });
await server.listen();
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
const SEED = Number(process.env.SEED ?? 424242);
const EXPLORE = Number(process.env.EXPLORE ?? 0.3);   // radians round home the party has explored (~35 regions)
const TARGETS = { ios: { w: 440, h: 956 }, play: { w: 360, h: 720 } };

/** The mid-game save, built in the page from the game's own modules. */
async function buildSave(page) {
  return page.evaluate(async ({ seed, explore, lvs, backTiles }) => {
    const E = await import('/src/economy.ts');
    const G = await import('/src/bigworld/gen.ts');
    const S = await import('/src/bigworld/sphere.ts');
    const P = await import('/src/bigworld/places.ts');
    const g = E.newGame(Date.now() - 9 * 86400e3, seed);
    g.introSeen = true; g.hometown = true; g.renown = 2; g.level = 2;
    const lv = lvs;
    g.heroes.forEach((h, i) => { h.level = lv[i]; });
    g.gear.forEach((s, i) => { s.tier = [4, 3, 4, 3][i % 4]; s.level = 4 + (i % 5); });
    g.gold = 12780; g.xpTotal = 2.4e6; g.goldTotal = 1.1e6; g.totalKills = 1873; g.chests = 214;
    g.distance = 61000;
    const pl = G.planet(seed), home = pl.spawn; explore *= S.RADIUS;
    // Regions within `explore` tiles of home, as the bitset explore.ts keeps.
    const bits = new Uint8Array(Math.ceil(G.REGION_COUNT / 8)), seen = new Set();
    for (const r of pl.regions) if (S.angle(r.p, home) * S.RADIUS < explore) { seen.add(r.id); bits[r.id >> 3] |= 1 << (r.id & 7); }
    // Every catalog place in those lands, found over the last few days.
    const now = Date.now();
    const journal = P.placesOf(seed).filter(q => S.angle(q.p, home) * S.RADIUS < explore * 0.85)
      .map((q, i) => ({ id: q.id, kind: q.kind, name: q.name, region: G.regionAt(seed, q.p), p: q.p, at: now - (i + 1) * 3600e3 }));
    const found = Object.fromEntries(journal.map(j => [j.id, j.at]));
    // Stand in an explored land a little way from home, heading for an unexplored place further out.
    // Stand by a known town about half way out, heading for the nearest place not yet reached.
    const near = journal.filter(j => j.kind === 'town' || j.kind === 'port')
      .sort((a, b) => Math.abs(S.angle(a.p, home) * S.RADIUS - explore * 0.5) - Math.abs(S.angle(b.p, home) * S.RADIUS - explore * 0.5))[0];
    const known = new Set(journal.map(j => j.id));
    const far = P.placesOf(seed).filter(q => !known.has(q.id) && q.kind !== 'volcano')
      .sort((a, b) => S.angle(a.p, near.p) - S.angle(b.p, near.p))[0];
    // A little way past the town on the far side, so walking on toward the goal passes through it.
    const back = backTiles;
    const away = S.tangent(near.p, [near.p[0] - far.p[0], near.p[1] - far.p[1], near.p[2] - far.p[2]]);
    const start = G.nearestLand(seed, S.walk(near.p, away, back).p, 30);
    const f = S.tangent(start, [near.p[0] - start[0], near.p[1] - start[1], near.p[2] - start[2]]);
    // A trail home -> here, every ~2,000 tiles.
    const trail = []; const n = Math.max(2, Math.ceil(S.angle(home, start) * S.RADIUS / 2000));
    for (let k = 0; k <= n; k++) { const t = k / n, v = [home[0] * (1 - t) + start[0] * t, home[1] * (1 - t) + start[1] * t, home[2] * (1 - t) + start[2] * t], m = Math.hypot(...v); trail.push(v.map(x => x / m)); }
    g.world = { p: start, f, gen: 7, lmNames: 1, journal, found, trail, regions: btoa(String.fromCharCode(...bits)), shards: 6, tutorial: 99,
      dest: { id: far.id, name: far.name, p: far.p } };
    return { json: JSON.stringify(g), near: near.name, far: far.name, places: journal.length, regions: seen.size };
  }, { seed: SEED, explore: EXPLORE, lvs: (process.env.LV ?? '16,15,15,14').split(',').map(Number), backTiles: Number(process.env.BACK ?? 22) });
}

async function open(t, json, qs = `hour=${process.env.HOUR ?? 11}&weather=clear`) {
  const c = await browser.newContext({ viewport: { width: t.w, height: t.h }, deviceScaleFactor: 3, hasTouch: true, isMobile: true });
  await c.addInitScript(([json]) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1'); localStorage.clear();
    const g = JSON.parse(json); g.stamp = Date.now();
    localStorage.setItem('idle-fantasy.v2', JSON.stringify(g));
    localStorage.setItem('idle-fantasy.hints', JSON.stringify({ heroes: true, gear: true, map: true, world: true, quests: true, shop: true }));
  }, [json]);
  const p = await c.newPage();
  p.setDefaultTimeout(600000);
  p.on('pageerror', e => console.error('page error:', e.message));
  await p.goto(url + '?qa&' + qs, { waitUntil: 'load', timeout: 600000 });
  await p.waitForFunction(() => window.__idle, null, { timeout: 600000 });
  await p.addStyleTag({ content: '#fps,#notice{display:none!important}' });
  // The title's tap (retried: the title can still be fading in on the first one).
  for (let i = 0; i < 20; i++) {
    await p.waitForTimeout(1500);
    if (!(await p.locator('.intro-layer').count())) break;
    await p.mouse.click(t.w / 2, t.h * 0.35);
  }
  await p.waitForTimeout(2500);
  await gotIt(p);
  return { c, p };
}
const top = p => p.evaluate(() => { for (const e of document.querySelectorAll('*')) if (e.scrollTop) e.scrollTop = 0; });
const gotIt = p => p.evaluate(() => { for (const b of document.querySelectorAll('button')) if (/^(Got it|OK|Close)$/.test(b.textContent.trim()) && b.offsetParent) b.click(); });
const calm = p => p.evaluate(() => { const w = window.__idle.world; w.nextEnemy = 1e9; w.enemy = null; w.manualUntil = 0; });

const SHOTS = {
  // The overworld: the party on the road.
  async world(t, json, file) {
    const { c, p } = await open(t, json);
    await calm(p); await p.waitForTimeout(6000); await gotIt(p);
    await p.screenshot({ path: file }); await c.close();
  },
  // The World Map, full screen: explored lands, places, the route to the next goal.
  async map(t, json, file) {
    const { c, p } = await open(t, json);
    await calm(p);
    await p.evaluate(() => document.getElementById('map').click());
    await p.waitForTimeout(2500); await gotIt(p);
    await p.locator('.map-full-btn').first().click();
    await p.waitForTimeout(8000);
    for (let i = 0; i < Number(process.env.MAP_OUT ?? 0); i++) { await p.locator('.map-fab', { hasText: '−' }).first().click(); await p.waitForTimeout(900); }
    await p.waitForTimeout(6000); await gotIt(p);
    await p.screenshot({ path: file }); await c.close();
  },
  // Close in on the map: the towns, roads and castles drawn to their real plans.
  async mapzoom(t, json, file) {
    const { c, p } = await open(t, json);
    await calm(p);
    await p.evaluate(() => document.getElementById('map').click());
    await p.waitForTimeout(2500); await gotIt(p);
    await p.locator('.map-full-btn').first().click();
    await p.waitForTimeout(4000);
    await p.locator('.map-fab', { hasText: 'Party' }).first().click(); await p.waitForTimeout(2000);
    for (let i = 0; i < Number(process.env.MAP_IN ?? 7); i++) {
      await p.locator('.map-fab', { hasText: '+' }).first().click(); await p.waitForTimeout(3000);
      if (process.env.MAP_STEPS) { await p.waitForTimeout(5000); await p.screenshot({ path: file.replace('.png', `-in${i + 1}.png`) }); }
    }
    // Nudge the view down a little so the destination's edge label clears the party on a narrow screen.
    const cx = t.w / 2, cy = t.h / 2;
    await p.mouse.move(cx, cy); await p.mouse.down();
    for (let i = 1; i <= 15; i++) { await p.mouse.move(cx - i * 2, cy + i * 8); await p.waitForTimeout(16); }
    await p.waitForTimeout(300); await p.mouse.up();
    await p.waitForTimeout(8000); await gotIt(p);
    await p.screenshot({ path: file }); await c.close();
  },
  // The globe, zoomed out (not in the default set: SHOTS_GLOBE=1): the whole world, clouds over what is still unknown.
  async globe(t, json, file) {
    const { c, p } = await open(t, json);
    await calm(p);
    await p.evaluate(() => document.getElementById('map').click());
    await p.waitForTimeout(2500); await gotIt(p);
    await p.locator('.map-full-btn').first().click();
    await p.waitForTimeout(3000);
    for (let i = 0; i < Number(process.env.GLOBE_OUT ?? 4); i++) { await p.locator('.map-fab', { hasText: '−' }).first().click(); await p.waitForTimeout(700); }
    await p.waitForTimeout(6000); await gotIt(p);
    await p.screenshot({ path: file }); await c.close();
  },
  // A fight: wait for a foe and shoot mid-battle.
  async battle(t, json, file) {
    const { c, p } = await open(t, json);
    await p.evaluate(() => { const w = window.__idle.world; w.nextEnemy = 0; });
    await p.waitForFunction(() => window.__idle.world.enemy, null, { timeout: 120000 });
    // A few frames through the fight: the best one is picked by eye (battle-1..4.png).
    for (let k = 1; k <= 4; k++) { await p.waitForTimeout(1800); await gotIt(p); await p.screenshot({ path: file.replace('.png', `-${k}.png`) }); }
    await c.close();
  },
  // Night on the road: lanterns and lit staffs.
  async night(t, json, file) {
    const { c, p } = await open(t, json, 'hour=21&weather=clear');
    await calm(p); await p.waitForTimeout(7000); await gotIt(p);
    await p.screenshot({ path: file }); await c.close();
  },
  async heroes(t, json, file) {
    const { c, p } = await open(t, json);
    await calm(p);
    await p.evaluate(() => document.getElementById('heroes').click());
    await p.waitForTimeout(2500); await gotIt(p); await top(p); await p.waitForTimeout(500);
    await p.screenshot({ path: file }); await c.close();
  },
  async gear(t, json, file) {
    const { c, p } = await open(t, json);
    await calm(p);
    await p.evaluate(() => document.getElementById('heroes').click());
    await p.waitForTimeout(2500); await gotIt(p); await p.evaluate(() => document.querySelector('.doll').scrollIntoView()); await p.waitForTimeout(500);
    await p.screenshot({ path: file }); await c.close();
  },
  async quests(t, json, file) {
    const { c, p } = await open(t, json);
    await calm(p);
    await p.evaluate(() => document.querySelector('.tabs [aria-label^="Quests"]').click());
    await p.waitForTimeout(2500); await gotIt(p); await top(p); await p.waitForTimeout(500);
    await p.screenshot({ path: file }); await c.close();
  },
};

// The store frames: caption on top, the shot below in a gold-edged window, the game's night-blue behind.
const FRAMES = [
  ['battle', 'Your heroes fight on their own'],
  ['map', 'Explore a whole world, cloud by cloud'],
  ['world', 'Roam towns, roads and forests'],
  ['mapzoom', 'Every river and forest on your map'],
  ['heroes', 'Level up your party of four'],
  ['night', 'Lanterns light the road at night'],
  ['gear', 'Forge better gear as you go'],
  ['quests', 'Quests, rumours and a story to follow'],
];
async function frame(tn, t) {
  const dir = `${outDir}/${tn}-store`; mkdirSync(dir, { recursive: true });
  const c = await browser.newContext({ viewport: { width: t.w, height: t.h }, deviceScaleFactor: 3 });
  const p = await c.newPage();
  await p.goto(url + 'index.html?frame', { waitUntil: 'commit' });
  let n = 0;
  for (const [name, caption] of FRAMES) {
    const src = `${outDir}/${tn}/${name === 'battle' ? `battle-${process.env[`BATTLE_PICK_${tn.toUpperCase()}`] ?? process.env.BATTLE_PICK ?? 3}` : name}.png`;
    if (!existsSync(src)) { console.log('missing', src); continue; }
    const img = 'data:image/png;base64,' + readFileSync(src).toString('base64');
    const cap = Math.round(t.h * 0.15), k = (t.h - cap - 18) / t.h, sw = Math.round(t.w * k), sh = Math.round(t.h * k);
    await p.setContent(`<!doctype html><style>
      @font-face { font-family: P; src: url(${url}src/ui/fonts/idle-pixel-bold.woff2) format('woff2'); }
      html,body{margin:0;width:${t.w}px;height:${t.h}px;overflow:hidden}
      body{background:radial-gradient(120% 70% at 50% 0%, #3a3478 0%, #1d1a4a 55%, #10102a 100%);font-family:P,monospace;color:#f4f4ff}
      .cap{height:${cap}px;display:flex;align-items:center;justify-content:center;text-align:center;padding:0 ${Math.round(t.w * 0.07)}px;box-sizing:border-box;
        font-size:${Math.round(t.w * 0.074)}px;line-height:1.15;letter-spacing:.5px;text-shadow:0 3px 0 #10102a, 0 0 18px rgba(248,208,88,.25)}
      .cap b{color:#f8d058;font-weight:inherit}
      .win{position:absolute;left:${(t.w - sw) / 2 - 3}px;top:${cap}px;width:${sw}px;height:${sh}px;border:3px solid #f8d058;border-radius:14px;overflow:hidden;
        box-shadow:0 0 0 3px #10102a, 0 10px 30px rgba(0,0,0,.55)}
      .win img{width:100%;height:100%;display:block;image-rendering:auto}
    </style><div class="cap"><span>${caption.replace(/^(\S+ \S+)/, '<b>$1</b>')}</span></div><div class="win"><img src="${img}"></div>`);
    await p.evaluate(() => document.fonts.ready);
    await p.waitForTimeout(300);
    const file = `${dir}/${String(++n).padStart(2, '0')}-${name}.png`;
    await p.screenshot({ path: file }); console.log(file);
  }
  await c.close();
}

mkdirSync(outDir, { recursive: true });
if (process.env.FRAME) {
  try { for (const [tn, t] of Object.entries(TARGETS)) if (which === 'both' || which === tn) await frame(tn, t); }
  finally { await browser.close(); await server.close(); }
  process.exit(0);
}
try {
  const seedPage = await (await browser.newContext()).newPage();
  await seedPage.goto(url, { waitUntil: 'commit', timeout: 600000 });
  const cache = `${outDir}/.save-${SEED}-${EXPLORE}.json`;
  const save = existsSync(cache) ? JSON.parse(readFileSync(cache, 'utf8')) : await buildSave(seedPage);
  writeFileSync(cache, JSON.stringify(save));
  console.log('save: near', save.near, '-> heading for', save.far, '|', save.places, 'places,', save.regions, 'regions');
  for (const [tn, t] of Object.entries(TARGETS)) {
    if (which !== 'both' && which !== tn) continue;
    mkdirSync(`${outDir}/${tn}`, { recursive: true });
    for (const [name, fn] of Object.entries(SHOTS)) {
      if (only ? !only.has(name) : name === 'globe' && !process.env.SHOTS_GLOBE) continue;
      const file = `${outDir}/${tn}/${name}.png`;
      await fn(t, save.json, file); console.log(file);
    }
  }
} finally {
  await browser.close();
  await server.close();
}
