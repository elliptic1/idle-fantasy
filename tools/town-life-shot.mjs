// Town life: phone-size shots over a minute of an idle town visit (venue scenes, folk, mini-activities).
//   PLAYWRIGHT=/path node tools/town-life-shot.mjs [outdir]
// Env: SEED (4242), TOWNS (names or indices into the seed's towns and ports, comma separated; default "0,1"),
//      HOUR (12), SHOTS (8), EVERY (ms between shots, 7500), LEVEL (hero level, 40),
//      FIRST (activity:darts | venue:tavern | feature:grave | talk:bard: that stop first, to look at one scene),
//      NOFOLK (1: empty streets, to tell what the wandering folk cost). Each line printed has the visit's clock,
//      the stop, the bubble, the bar's note and a frame rate measured over 0.6 s.
// Each town runs in its own page at the same time, so a run is about a minute whatever the count (keep it to 3).
import { createServer } from 'vite';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { createRequire } from 'node:module';
const out = process.argv[2] ?? homedir() + '/if-screenshots/inside-places/town-life';
mkdirSync(out, { recursive: true });
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT ?? 'playwright');
const server = await createServer({ root: new URL('..', import.meta.url).pathname, server: { port: 0, host: '127.0.0.1', fs: { strict: false } }, logLevel: 'error' });
await server.listen();
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
const seed = Number(process.env.SEED ?? 4242), hour = process.env.HOUR ?? '12';
const towns = (process.env.TOWNS ?? '0,1').split(',').map(s => s.trim()).filter(Boolean).slice(0, 3);
const shots = Number(process.env.SHOTS ?? 8), every = Number(process.env.EVERY ?? 7500), level = Number(process.env.LEVEL ?? 40);

async function visit(want) {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 640 }, deviceScaleFactor: 2, hasTouch: true });
  const page = await ctx.newPage();
  page.on('pageerror', e => console.error(`[${want}] page error:`, e.message));
  page.on('console', m => { if (m.type() === 'error') console.error(`[${want}] console:`, m.text()); });
  await page.goto(url + '?qa&hour=' + hour + '&weather=clear', { waitUntil: 'load', timeout: 240000 });
  await page.waitForFunction(() => window.__idle, null, { timeout: 240000 });
  await page.evaluate(({ seed, level }) => {
    const g = window.__idle.game;
    g.introSeen = true; g.hometown = true; g.seed = seed;
    for (const h of g.heroes ?? []) h.level = Math.max(h.level ?? 1, level);
    window.__idle.save();
  }, { seed, level });
  await page.reload({ waitUntil: 'load', timeout: 240000 });
  await page.waitForFunction(() => window.__idle, null, { timeout: 240000 });
  await page.waitForTimeout(2500);
  await page.mouse.click(180, 220);
  await page.waitForTimeout(2500);
  const t0 = Date.now();
  const r = await page.evaluate(async (want) => {
    const P = await import('/src/bigworld/places.ts');
    const w = window.__idle.world, g = window.__idle.game;
    const list = P.placesOf(g.seed).filter(p => p.kind === 'town' || p.kind === 'port');
    const t = /^\d+$/.test(want) ? list[Number(want) % list.length] : list.find(p => p.name === want) ?? list[0];
    const a = performance.now();
    const ok = w.enterInterior({ id: t.id, kind: t.kind, name: t.name, region: t.region, p: t.p });
    const s = w.inside, m = s?.map;
    return { ok, name: t.name, kind: t.kind, tier: m?.tier, size: m ? `${m.w}x${m.h}` : null, enterMs: Math.round(performance.now() - a), stops: m?.stops.map(x => x.kind).join(' '),
      canon: { buildings: m?.buildings?.length, features: m?.features?.length, npcs: m?.npcs.length, spots: m?.spots?.length }, budget: s?.visitMax, folk: s?.life?.folk.map(f => f.kind).join(' '), acts: s?.life?.acts.map(a => a.name).join(' | ') };
  }, want);
  console.log(`[${want}] enter`, JSON.stringify(r));
  // FIRST=activity:darts | venue:tavern | feature:grave | talk:bard puts that stop first on this visit's walk (to look at one scene).
  if (process.env.FIRST) console.log(`[${want}] first`, await page.evaluate(async (first) => {
    const I = await import('/src/bigworld/interior.ts');
    const s = window.__idle.world.inside, m = s.map, [kind, sub] = first.split(':');
    const canon = I.generateFloor(s.plan, 0, Math.floor(Date.now() / 86_400_000)).stops;
    const k = s.life.acts.findIndex(a => a.kind === sub);
    const st = kind === 'activity' ? (k >= 0 ? { at: s.life.acts[k].at, kind: 'activity', act: k } : null)
      : canon.find(x => x.kind === kind && (kind === 'venue' ? m.buildings[x.building]?.kind === sub : kind === 'feature' ? m.features[x.feature]?.kind === sub : m.npcs[x.npc]?.role === sub));
    if (!st) return `no ${first} here (acts ${s.life.acts.map(a => a.kind)}; buildings ${[...new Set(m.buildings.map(b => b.kind))]}; features ${[...new Set((m.features ?? []).map(f => f.kind))]})`;
    m.stops = [st, ...m.stops.filter(x => !(x.kind === st.kind && x.at.x === st.at.x && x.at.y === st.at.y))];
    s.stop = 0; s.goal = null;
    return `${first} at ${st.at.x},${st.at.y}`;
  }, process.env.FIRST));
  // Debugging aid: NOFOLK=1 empties the streets (to tell what the wandering folk cost).
  if (process.env.NOFOLK) await page.evaluate(() => { window.__idle.world.inside.life.folk.length = 0; });
  const slug = String(r.name ?? want).toLowerCase().replace(/[^a-z0-9]+/g, '-');
  for (let k = 0; k < shots; k++) {
    await page.waitForTimeout(Math.max(0, t0 + 1500 + k * every - Date.now()));
    const st = await page.evaluate(() => {
      const w = window.__idle.world, s = w.inside;
      if (!s) return null;
      const stop = s.map.stops[s.stop];
      return { t: Math.round(s.time), of: Math.round(s.visitMax), stop: `${s.stop}/${s.map.stops.length} ${stop?.kind ?? ''}`, at: `${s.cell.x},${s.cell.y}`, wait: +s.wait.toFixed(1),
        bubble: s.bubble?.lines.join(' ') ?? null, note: s.note?.text ?? null, scene: s.life?.scene ? `${s.life.scene.k + 1}/${s.life.scene.beats.length} ${s.life.scene.fx ?? ''}` : null, play: s.life?.play ? s.life.acts[s.life.play.k].kind : null };
    });
    if (st) st.fps = await page.evaluate(() => new Promise(done => { let n = 0; const t0 = performance.now(); const tick = () => { n++; if (performance.now() - t0 >= 600) done(Math.round(n / 0.6)); else requestAnimationFrame(tick); }; requestAnimationFrame(tick); }));
    const file = `${out}/${slug}-s${seed}-h${hour}-${String(k).padStart(2, '0')}.png`;
    await page.screenshot({ path: file });
    console.log(`[${want}] ${file} ${JSON.stringify(st)}`);
    if (!st) break;
  }
  await ctx.close();
}
try { await Promise.all(towns.map(visit)); } finally { await browser.close(); await server.close(); }
