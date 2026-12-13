// Vehicle quests from a block and the Molten Sea (Todd 2026-12-12): boots the real game at phone size
// (412x915) and saves screenshots of
//   isle      the party on the shore of the Molten Sea round the Starforge's isle (with the airship: no block)
//   lava      the same shore without the airship: the block message and the new "Find the airship" quest
//   quests    the Quests tab after that block (the quest card, Go/Stop)
//   map       the World Map after that block (the quest's flag at the sky captain's town)
//   ocean     the open sea without a ship: the block message (and the new "Find a boat" quest)
//   PLAYWRIGHT=/path/to/node_modules/playwright node tools/vehicle-quests-shot.mjs [outdir] [prefix] [root]
// `root` (default: this checkout) lets the same script shoot another checkout (a "before").
import { createServer } from 'vite';
import { mkdirSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { createRequire } from 'node:module';
const out = process.argv[2] ?? `${homedir()}/if-screenshots/vehicle-quests`;
const prefix = process.argv[3] ?? 'after';
const root = process.argv[4] ?? new URL('..', import.meta.url).pathname;
mkdirSync(out, { recursive: true });
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT ?? 'playwright');
const server = await createServer({ root, cacheDir: `${tmpdir()}/vq-shot-vite-${prefix}`, server: { port: 0, host: '127.0.0.1', fs: { strict: false } }, logLevel: 'error' });
await server.listen();
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
const only = process.env.ONLY ? new Set(process.env.ONLY.split(',')) : null;

/**
 * In the page: a notice lasts ~2.5 s, less than a WebGL screenshot (or the boot's waits) can take. From
 * now on, the first notice whose text matches `src` stays up (no replacement, no retract) until unpin().
 */
const pinWhen = src => {
  const n = document.getElementById('notice');
  const pin = () => {
    if (window.__vqPinned || n.hidden || !new RegExp(src).test(n.textContent ?? '')) return;
    window.__vqPinned = true;
    n.classList.remove('leaving');
    n.replaceChildren = () => {};
    Object.defineProperty(n, 'hidden', { configurable: true, get: () => false, set: () => {} });
    const st = document.createElement('style'); st.id = 'vq-pin';
    st.textContent = '#notice.leaving { animation: none !important; pointer-events: auto !important; }';
    document.head.append(st);
  };
  window.__vqObs?.disconnect();
  window.__vqObs = new MutationObserver(pin);
  window.__vqObs.observe(n, { childList: true, subtree: true, attributes: true });
  pin();
};
/** Boot with a world set up in the page by `setup` (runs with the gen/sphere modules), reload, dismiss the title. */
async function boot(setup, arg, zoom, pinRe) {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 1, hasTouch: true });
  const page = await ctx.newPage();
  page.on('pageerror', e => console.error('page error:', e.message));
  await page.goto(url + '?qa&hour=13&weather=clear', { waitUntil: 'load', timeout: 240000 });
  await page.waitForFunction(() => window.__idle, null, { timeout: 240000 });
  const info = await page.evaluate(setup, arg);
  if (zoom !== undefined) await page.evaluate(z => localStorage.setItem('idle-fantasy.zoom', String(z)), zoom);
  await page.reload({ waitUntil: 'load', timeout: 240000 });
  await page.waitForFunction(() => window.__idle, null, { timeout: 240000 });
  if (pinRe) await page.evaluate(pinWhen, pinRe);
  await page.evaluate(() => { const w = window.__idle.world; w.nextEnemy = 1e9; w.enemy = null; w.nextChest = 1e9; });
  await page.waitForTimeout(2500);
  await page.mouse.click(206, 300);   // dismiss the title tap
  await page.evaluate(() => { const w = window.__idle.world; w.nextEnemy = 1e9; w.enemy = null; w.manualUntil = 0; });
  return { ctx, page, info };
}
/** Wait (up to `ms`) for a toast whose text matches `re`, pinned up (pinWhen); returns its text or null. */
const toastText = async (page, re, ms = 30000) => {
  await page.evaluate(pinWhen, re);
  return page.waitForFunction(src => {
    const n = document.getElementById('notice'), dock = document.querySelector('.notice-dock');
    if (!n || dock?.dataset.held === '1' || !window.__vqPinned) return null;
    const cs = getComputedStyle(n), b = n.getBoundingClientRect(), t = n.textContent ?? '';
    return !n.hidden && cs.display !== 'none' && cs.visibility !== 'hidden' && +cs.opacity > 0.9 && b.height > 4 && new RegExp(src).test(t) ? t : null;
  }, re, { timeout: ms, polling: 100 }).then(async h => { await page.waitForTimeout(400); return h.jsonValue(); }).catch(() => null);
};
const unpin = page => page.evaluate(() => {
  const n = document.getElementById('notice');
  delete n.replaceChildren; delete n.hidden; document.getElementById('vq-pin')?.remove(); window.__vqPinned = false; window.__vqObs?.disconnect(); window.__vqObs = null;
  n.classList.add('leaving'); setTimeout(() => { n.hidden = true; }, 250);
});
const shot = async (page, name) => { const f = `${out}/${prefix}-${name}.png`; await page.screenshot({ path: f }); console.log(f); };

/** Turn the party to face the Starforge's isle and hold that heading (as a drag does): the view looks at the lava. */
const faceIsle = page => page.evaluate(async () => {
  const S = await import('/src/bigworld/sphere.ts');
  const P = await import('/src/bigworld/places.ts');
  const w = window.__idle.world, g = window.__idle.game, c = P.placeById(g.seed, P.STARFORGE_ID).p, p = g.world.p;
  const f = S.tangent(p, [c[0] - p[0], c[1] - p[1], c[2] - p[2]]);
  g.world.f = f; w.pole = S.norm(S.cross(p, f)); g.world.pole = w.pole; w.path = []; w.manualUntil = w.clock + 1e6;
});

/** In the page: the party on the outer shore of the Molten Sea (or where it would be), facing the isle. */
const atShore = async ([seed, vehicles, back, bearing, hold]) => {
  const G = await import('/src/bigworld/gen.ts');
  const S = await import('/src/bigworld/sphere.ts');
  const P = await import('/src/bigworld/places.ts');
  const g = window.__idle.game;
  g.introSeen = true; g.hometown = true; g.seed = seed;
  const c = P.placeById(seed, P.STARFORGE_ID).p;
  const f0 = S.tangent(c, Math.abs(c[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]), s = S.norm(S.cross(c, f0));
  const dir = [0, 1, 2].map(i => f0[i] * Math.cos(bearing) + s[i] * Math.sin(bearing));
  const p = G.nearestLand(seed, S.walk(c, dir, 3640 + back).p, 30);
  g.world = { p, f: S.tangent(p, [c[0] - p[0], c[1] - p[1], c[2] - p[2]]), gen: 7, lmNames: 1, vehicles };
  for (const h of g.heroes ?? []) h.level = Math.max(h.level ?? 1, 70);
  // Hold the story's walk (the Stop button), so the party stands at the shore for the view.
  if (hold && g.modules?.quests) g.modules.quests.storyHold = true;
  window.__idle.save();
  return { tilesToStarforge: Math.round(S.angle(p, c) * S.RADIUS) };
};

try {
  // 1. The isle's shore, with the airship (nothing blocks: just the view), zoomed out.
  if (!only || only.has('isle')) {
    const { ctx, page, info } = await boot(atShore, [4242, { m: 1, canoe: 1, ship: 1, airship: 1 }, 10, 0.4, true], 1);
    await faceIsle(page);
    await page.waitForTimeout(6000);
    console.log('isle', JSON.stringify(info));
    await shot(page, 'isle-shore-zoomed-out');
    await page.evaluate(() => { window.__idle.world.zoomGoal = 0; });
    await page.waitForTimeout(2500);
    await shot(page, 'isle-shore');
    await ctx.close();
  }
  // 2. The same shore without the airship: the block message and the quest; then Quests and the Map.
  if (!only || only.has('lava')) {
    const { ctx, page, info } = await boot(atShore, [4242, { m: 1, canoe: 1, ship: 1 }, 8, 0.4], undefined, 'Molten Sea');
    await faceIsle(page);
    console.log('lava', JSON.stringify(info), 'toast:', await toastText(page, 'Molten Sea'));
    await shot(page, 'lava-block-message');
    await unpin(page);
    await page.evaluate(() => { window.__idle.world.manualUntil = 0; });   // let go: the party sets off for the maker
    const q = await page.evaluate(() => {
      const st = window.__idle.game.modules?.quests;
      return { quests: (st?.quests ?? []).map(q => `${q.id}:${q.title}:${q.state}`), dest: window.__idle.game.world.dest?.name ?? null, tracked: st?.tracked };
    });
    console.log('quests', JSON.stringify(q));
    await page.waitForTimeout(5000);
    await shot(page, 'lava-block-heading-out');
    await page.click('#quests-tab'); await page.waitForTimeout(800);
    await shot(page, 'lava-quests-tab');
    await page.click('#quests-tab'); await page.waitForTimeout(400);
    await page.click('#map', { timeout: 90000 }); await page.waitForTimeout(2500);
    await shot(page, 'lava-map');
    // Zoomed out: the quest's flag at the sky captain's town, far from the isle.
    for (let k = 0; k < 4; k++) { await page.getByRole('button', { name: '−' }).first().click().catch(() => {}); await page.waitForTimeout(500); }
    await page.waitForTimeout(1500);
    await shot(page, 'lava-map-out');
    await ctx.close();
  }
  // 3. The open sea without a ship (seed 7: the main road's stretch over the ocean).
  if (!only || only.has('ocean')) {
    const { ctx, page, info } = await boot(async ([seed]) => {
      const G = await import('/src/bigworld/gen.ts');
      const S = await import('/src/bigworld/sphere.ts');
      const R = await import('/src/bigworld/story-route.ts');
      const W = await import('/src/bigworld/water.ts');
      const g = window.__idle.game;
      g.introSeen = true; g.hometown = true; g.seed = seed;
      const route = R.storyRoute(seed), a = route[3].site.p, b = route[4].giver.p;
      const f = S.tangent(a, b), len = S.angle(a, b) * S.RADIUS;
      let s0 = 0;
      while (s0 < len && !W.oceanAt(seed, S.walk(a, f, s0).p)) s0 += 25;
      const p = G.nearestLand(seed, S.walk(a, f, Math.max(0, s0 - 40)).p, 60);
      g.world = { p, f: S.tangent(p, b), gen: 7, lmNames: 1, vehicles: { m: 1, canoe: 1 } };
      for (const h of g.heroes ?? []) h.level = Math.max(h.level ?? 1, 30);
      window.__idle.save();
      return { b };
    }, [7]);
    await page.waitForTimeout(1500);
    // The party walks into the deep water ahead: the gate's note (world.ts noteGate), as when it presses against it.
    const hit = await page.evaluate(([b]) => {
      const w = window.__idle.world, p = w.pos;
      const S = { d: (a, c) => Math.acos(Math.min(1, a[0] * c[0] + a[1] * c[1] + a[2] * c[2])) };
      for (let k = 1; k <= 160; k++) {
        const t = k / 160 * 160 / 521519, q = p.map((x, i) => x + (b[i] - x) * t);
        const l = Math.hypot(...q), u = q.map(x => x / l);
        if (w.kindAt(u) === 3) { w.noteGate(u); return { at: k, d: S.d(p, u) * 521519 }; }
      }
      return null;
    }, [info.b]);
    console.log('ocean', JSON.stringify(hit), 'toast:', await toastText(page, 'open sea'));
    await shot(page, 'ocean-block-message');
    await ctx.close();
  }
} finally {
  await browser.close();
  await server.close();
}
