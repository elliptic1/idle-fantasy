// Chest placement (Todd 2026-12-13: "way too many treasure chests just out in the world"): boots the real
// game at phone size on a fixed seed and screenshots the same spots with this tree's chest rules:
//  1. open land near the start after ~16 s of walking (the old spawner put a chest here, in the open);
//  2. a landmark with its chest beside it (walked up to from 9 tiles off);
//  3. a wild stash: the chest beside its prop (cart, campfire, grave or fallen adventurer).
// Run it on the new tree first (it picks the landmark and stash and writes spots.json), then on the old
// tree with SRC=<old tree> TAG=before, so both shoot the same spots.
//   PLAYWRIGHT=/path/to/node_modules/playwright [SRC=dir] [TAG=after] node tools/chest-placement-shot.mjs [outdir]
import { createServer } from 'vite';
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { createRequire } from 'node:module';
const out = process.argv[2] ?? `${homedir()}/if-screenshots/chest-placement`;
const TAG = process.env.TAG ?? 'after', SEED = Number(process.env.SEED ?? 5);
mkdirSync(out, { recursive: true });
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT ?? 'playwright');
const root = process.env.SRC ?? new URL('..', import.meta.url).pathname;
const server = await createServer({ root, server: { port: 0, host: '127.0.0.1', fs: { strict: false } }, logLevel: 'error' });
await server.listen();
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, hasTouch: true });
const page = await ctx.newPage();
page.on('pageerror', e => console.error('page error:', e.message));
await page.goto(url + '?qa&weather=clear&hour=12', { timeout: 300000 });
await page.waitForFunction(() => window.__idle, null, { timeout: 300000 });
await page.evaluate(seed => {
  const g = window.__idle.game; g.introSeen = true; g.hometown = true; g.seed = seed; delete g.world; g.chests = 3; g.totalKills = 40;
  g.heroes.forEach(h => { h.level = 8; });
  window.__idle.save();
}, SEED);
await page.reload({ timeout: 300000 });
await page.waitForFunction(() => window.__idle, null, { timeout: 300000 });
await page.waitForTimeout(3000);
await page.mouse.click(200, 400);
await page.waitForTimeout(1500);
// Freeze the live loop; step the world by hand (no monsters, so nothing but the walk and the chests).
await page.evaluate(() => {
  const w = window.__idle.world, orig = w.update.bind(w);
  w.update = () => {};
  window.__step = secs => { for (let k = 0; k < secs * 30; k++) { w.nextEnemy = 1e12; w.enemy = null; w.folk?.folk?.clear?.(); w.talk = null; orig(1 / 30, 0); } };
  window.__state = () => ({ treasure: w.treasure ? { p: w.treasure.p, site: w.treasure.site?.id ?? null, label: w.cueLabel } : null, pos: w.pos, chests: window.__idle.game.chests });
});
const frames = () => page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
const log = [];
const snap = async name => {
  await frames();
  const st = await page.evaluate(() => window.__state());
  await page.screenshot({ path: `${out}/${TAG}-${name}.png`, timeout: 180000 });
  log.push(`${TAG}-${name}: treasure ${JSON.stringify(st.treasure)}, chests opened ${st.chests}`);
  console.log(log.at(-1));
};
// The spots: picked on the new tree (it knows the chest sites), reused on the old one.
const spotsFile = `${out}/spots-seed${SEED}.json`;
let spots = existsSync(spotsFile) ? JSON.parse(readFileSync(spotsFile, 'utf8')) : null;
// 1. Open land near the start (the same start and heading on both trees).
const start = spots?.start ?? await page.evaluate(() => ({ p: window.__idle.game.world.p, f: window.__idle.game.world.f }));
await page.evaluate(({ p, f }) => { window.__idle.world.jump(p, f); window.__idle.world.nextChest = 14; window.__step(16); }, start);
await snap('1-open-land');
if (!spots) {
  spots = await page.evaluate(async () => {
    const cs = await import('/src/bigworld/chestSites.ts');
    const { world: w, game: g } = window.__idle;
    const ang = (a, b) => Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])));
    const lm = w.walkChart.pois.filter(q => q.kind === 'landmark' && cs.siteOfPoi(g.seed, q)).sort((a, b) => ang(a.p, w.pos) - ang(b.p, w.pos))[0];
    let stash = null;
    for (let r = 200; r <= 3000 && !stash; r += 400) stash = cs.stashesNear(g.seed, w.pos, r).sort((a, b) => ang(a.propP, w.pos) - ang(b.propP, w.pos))[0] ?? null;
    return { landmark: lm ? { id: lm.id, name: lm.name, p: lm.p } : null, stash: stash ? { id: stash.id, prop: stash.prop, p: stash.propP } : null, f: g.world.f };
  });
  spots.start = start;
  writeFileSync(spotsFile, JSON.stringify(spots, null, 1));
}
console.log('spots', JSON.stringify(spots));
// Stand `back` tiles short of p, facing it, and walk on for `secs`.
// On the old tree (TAG=before) the random roadside spawner is held off for shots 2 and 3, so they show what stood
// at the place itself (shot 1 shows that spawner at work).
const visit = async (p, back, secs) => page.evaluate(({ p, back, secs, before }) => {
  const w = window.__idle.world, g = window.__idle.game;
  w.jump(p, g.world.f);
  const at = w.ahead(-back, 0);
  w.jump(at, g.world.f);
  // Every site full again, nothing opened lately (an earlier shot may have opened one); walk on until a
  // chest is spotted (at most `secs`), then a moment more.
  g.world.siteChests = {}; g.openChests = []; w.nextChest = before ? 1e12 : 0;
  for (let k = 0; k < secs * 10 && (before || !w.treasure); k++) window.__step(0.1);
  window.__step(0.3);
}, { p, back, secs, before: TAG === 'before' });
log.push(TAG === 'before' ? 'before: shots 2-3 with the old random spawner held off (shot 1 shows it)' : 'after: chest sites (chestSites.ts)');
if (spots.landmark) { await visit(spots.landmark.p, 9, 3); await snap('2-landmark-chest'); }
if (spots.stash) { await visit(spots.stash.p, 8, 3); await snap('3-stash-with-prop'); }
writeFileSync(`${out}/${TAG}-log.txt`, log.join('\n') + '\n');
await browser.close(); await server.close();
