// Dungeon arrival (Todd 2026-12-13, The Whispering Crypt): boots the real game at phone size (412x915)
// and saves screenshots of
//   walking   the party on its way to the rockiest dungeon of seed 7 (the story's held walk: the banner)
//   arrived   the moment it is inside (the banner gone: the walk ended at the door)
//   boss      inside, at the boss door, from a save still "walking" there: one prompt (the HUD pill),
//             no full-width band, no travel banner
//   boss-auto a few seconds later with no tap: the boss fight under way on its own
//   PLAYWRIGHT=/path/to/node_modules/playwright node tools/dungeon-arrival-shot.mjs [outdir] [prefix] [root]
// `root` (default: this checkout) lets the same script shoot another checkout (a "before").
import { createServer } from 'vite';
import { mkdirSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { createRequire } from 'node:module';
const out = process.argv[2] ?? `${homedir()}/if-screenshots/dungeon-arrival`;
const prefix = process.argv[3] ?? 'after';
const root = process.argv[4] ?? new URL('..', import.meta.url).pathname;
mkdirSync(out, { recursive: true });
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT ?? 'playwright');
const server = await createServer({ root, cacheDir: `${tmpdir()}/da-shot-vite-${prefix}`, server: { port: 0, host: '127.0.0.1', fs: { strict: false } }, logLevel: 'error' });
await server.listen();
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
const only = process.env.ONLY ? new Set(process.env.ONLY.split(',')) : null;
const shot = async (page, name) => { const f = `${out}/${prefix}-${name}.png`; await page.screenshot({ path: f }); console.log(f); };

/** In the page: seed 7, a strong party `back` tiles from the rockiest dungeon, the story's held walk set to it. */
const nearDungeon = async ([seed, back]) => {
  const G = await import('/src/bigworld/gen.ts');
  const S = await import('/src/bigworld/sphere.ts');
  const P = await import('/src/bigworld/places.ts');
  const { Chart } = await import('/src/bigworld/stream.ts');
  const g = window.__idle.game, chart = new Chart(seed);
  g.introSeen = true; g.hometown = true; g.seed = seed;
  let best = null, rock = -1;
  for (const q of P.placesOf(seed)) {
    if (q.kind !== 'dungeon' || q.story) continue;
    let n = 0;
    for (let a = 0; a < 16; a++) for (const r of [0, 1.5, 3, 5]) if (chart.blocked(G.offset(q.p, Math.cos(a) * r, Math.sin(a) * r))) n++;
    if (n > rock) { rock = n; best = q; }
  }
  let p = null;
  for (let a = 0; a < 64 && !p; a++) { const q = G.offset(best.p, Math.cos(a * 0.7) * back, Math.sin(a * 0.7) * back); if (!chart.blocked(q)) p = q; }
  g.world = { p, f: S.tangent(p, [best.p[0] - p[0], best.p[1] - p[1], best.p[2] - p[2]]), gen: 7, lmNames: 1, vehicles: { m: 1, canoe: 1 },
    dest: { id: best.id, name: best.name, p: best.p, hold: true } };   // a held walk there (as the story's boss step)
  for (const h of g.heroes ?? []) h.level = Math.max(h.level ?? 1, 70);
  if (g.modules?.quests) g.modules.quests.storyHold = true;   // the quests leave this walk alone
  window.__idle.save();
  return { id: best.id, name: best.name, rock, tiles: Math.round(S.angle(p, best.p) * S.RADIUS) };
};

async function boot(setup, arg) {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 1, hasTouch: true });
  const page = await ctx.newPage();
  page.on('pageerror', e => console.error('page error:', e.message));
  await page.goto(url + '?qa&hour=13&weather=clear', { waitUntil: 'load', timeout: 240000 });
  await page.waitForFunction(() => window.__idle, null, { timeout: 240000 });
  const info = await page.evaluate(setup, arg);
  await page.reload({ waitUntil: 'load', timeout: 240000 });
  await page.waitForFunction(() => window.__idle, null, { timeout: 240000 });
  await page.evaluate(() => { const w = window.__idle.world; w.nextEnemy = 1e9; w.enemy = null; w.nextChest = 1e9; });
  await page.waitForTimeout(2500);
  await page.mouse.click(206, 300);   // dismiss the title tap
  await page.evaluate(() => { const w = window.__idle.world; w.nextEnemy = 1e9; w.enemy = null; w.manualUntil = 0; });
  return { ctx, page, info };
}
const state = page => page.evaluate(() => {
  const w = window.__idle.world, g = window.__idle.game, b = document.getElementById('dest'), e = document.getElementById('encounter');
  return { inside: w.interior?.name ?? null, floor: w.interior ? `${w.interior.floor + 1}/${w.interior.floors}` : null, atBoss: w.interior?.atBoss ?? false,
    dest: g.world.dest?.name ?? null, banner: b && !b.hidden ? b.textContent : null, pill: e && !e.hidden ? e.textContent : null, battle: w.fighting };
});

try {
  if (!only || only.has('arrival')) {
    const { ctx, page, info } = await boot(nearDungeon, [7, 22]);
    console.log('arrival', JSON.stringify(info));
    await page.waitForTimeout(3000);
    console.log('walking', JSON.stringify(await state(page)));
    await shot(page, 'walking');
    await page.waitForFunction(() => !!window.__idle.world.interior, null, { timeout: 180000, polling: 200 });
    await page.waitForTimeout(1500);
    console.log('arrived', JSON.stringify(await state(page)));
    await shot(page, 'arrived');
    await ctx.close();
  }
  if (!only || only.has('boss')) {
    const { ctx, page, info } = await boot(nearDungeon, [7, 3]);
    // In, down to the last floor, at the boss door; the save still "walking" there (an old save).
    await page.evaluate(async id => {
      const P = await import('/src/bigworld/places.ts');
      const w = window.__idle.world, g = window.__idle.game, q = P.placeById(g.seed, id);
      w.enterInterior({ id: q.id, kind: q.kind, name: q.name, region: q.region, p: q.p });
      w.loadFloor(w.inside.plan.floors - 1);
      w.inside.fade = null; w.inside.goal = null;
      w.inside.atBoss = true; w.inside.bossWait = 0; w.inside.bossLost = true;   // held for the shot
      g.world.dest = { id: q.id, name: q.name, p: q.p, hold: true };
    }, info.id);
    await page.waitForTimeout(1500);
    console.log('boss', JSON.stringify(await state(page)));
    await shot(page, 'boss-door');
    await page.evaluate(() => { const s = window.__idle.world.inside; s.bossLost = false; s.bossWait = 0; });
    await page.waitForFunction(() => window.__idle.world.fighting, null, { timeout: 30000, polling: 100 });
    await page.waitForTimeout(2000);
    console.log('boss-auto', JSON.stringify(await state(page)));
    await shot(page, 'boss-auto-start');
    await ctx.close();
  }
} finally {
  await browser.close();
  await server.close();
}
