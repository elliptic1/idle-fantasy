// Monster variety in the world: boots the real game at phone size with the party in a desert, forest,
// lava field, on a mountain, on a coast or at sea, at a forced hour, lets the real spawn tables roll
// (re-rolling until one of the new species comes up), and saves the map view and its battle.
//   PLAYWRIGHT=/path/to/node_modules/playwright node tools/monster-world-shot.mjs [outdir]
//   SCENES=desert-day,lava-night,...  SEED=4242
// Logs every species the spawn tables produced per scene (the rules at work: no night species by day).
import { createServer } from 'vite';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { createRequire } from 'node:module';
const out = process.argv[2] ?? `${homedir()}/if-screenshots/monsters`;
mkdirSync(out, { recursive: true });
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT ?? 'playwright');
const server = await createServer({ root: new URL('..', import.meta.url).pathname, server: { port: 0, host: '127.0.0.1', fs: { strict: false } }, logLevel: 'error' });
await server.listen();
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
const ALL = {
  'desert-day': { where: 'biome', palette: 2, hour: 13 }, 'desert-night': { where: 'biome', palette: 2, hour: 23 },
  'forest-day': { where: 'biome', palette: 1, hour: 11 }, 'forest-night': { where: 'biome', palette: 1, hour: 22 },
  'lava-day': { where: 'lava', palette: 5, hour: 13 }, 'lava-night': { where: 'lava', palette: 5, hour: 23 },
  'lavaflow-day': { where: 'lava', palette: 5, hour: 15, near: 'lava' },
  'mountains-day': { where: 'high', hour: 12 }, 'mountains-night': { where: 'high', hour: 23 },
  'coast-night': { where: 'coast', hour: 23, water: 'shore' }, 'coast-day': { where: 'coast', hour: 12, water: 'shore' },
  'sea-day': { where: 'sea', hour: 13 }, 'sea-night': { where: 'sea', hour: 23 },
  'meadow-night': { where: 'biome', palette: 0, hour: 23 }, 'meadow-day': { where: 'biome', palette: 0, hour: 12 },
  'fen-day': { where: 'biome', palette: 3, hour: 12 }, 'snow-day': { where: 'biome', palette: 4, hour: 12 }, 'shoals-night': { where: 'biome', palette: 6, hour: 23 },
  'steppe-day': { where: 'biome', palette: 7, hour: 12 }, 'crater-night': { where: 'biome', palette: 8, hour: 23 }, 'rim-day': { where: 'biome', palette: 9, hour: 12 },
};
const names = (process.env.SCENES ?? Object.keys(ALL).join(',')).split(',');
const seed = Number(process.env.SEED ?? 4242);
try {
  for (const name of names) try {
    const sc = ALL[name];
    const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 1, hasTouch: true });
    const page = await ctx.newPage();
    page.on('pageerror', e => console.error('page error:', e.message));
    await page.goto(`${url}?qa&hour=${sc.hour}&weather=clear`, { waitUntil: 'load', timeout: 240000 });
    await page.waitForFunction(() => window.__idle, null, { timeout: 240000 });
    const placed = await page.evaluate(async ([sc, seed]) => {
      const G = await import('/src/bigworld/gen.ts');
      const S = await import('/src/bigworld/sphere.ts');
      const g = window.__idle.game;
      g.introSeen = true; g.hometown = true; g.seed = seed; g.totalKills = Math.max(g.totalKills ?? 0, 400);
      const pl = G.planet(seed);
      const land = pl.regions.filter(r => !r.sea);
      const scan = (p, fn, rad = 3) => {
        const t = S.tileOf(p), cx = Math.floor(t.i / G.CHUNK), cy = Math.floor(t.j / G.CHUNK);
        let best = null, bs = -Infinity;
        for (let y = cy - rad; y <= cy + rad; y++) for (let x = cx - rad; x <= cx + rad; x++) {
          const c = G.generateChunk(seed, t.face, x, y);
          for (let k = 0; k < c.tiles.length; k++) {
            const sc2 = fn(c, k);
            if (sc2 > bs) { bs = sc2; best = S.tileCenter(t.face, x * G.CHUNK + (k % G.CHUNK), y * G.CHUNK + Math.floor(k / G.CHUNK)); }
          }
        }
        return { p: best, score: bs };
      };
      let p, label;
      // A spot well inside the biome (no blend with the next land), so its own monsters come.
      const core = (pal) => {
        for (const r of land.filter(r => r.palette === pal)) for (const [dx, dy] of [[0, 0], [30, 0], [-30, 0], [0, 30], [0, -30], [60, 60], [-60, -60]]) {
          const q = G.nearestLand(seed, G.offset(r.p, dx, dy), 200);
          const b = G.paletteBlend(seed, q)[0];
          if (b.pal === pal && b.w > 0.97) return { p: q, name: r.name };
        }
        const r = land.find(r => r.palette === pal); return { p: G.nearestLand(seed, r.p, 400), name: r.name + ' (edge)' };
      };
      if (sc.where === 'biome') { const c = core(sc.palette); p = c.p; label = c.name; }
      else if (sc.where === 'lava') {
        const cc = core(5), r = { name: cc.name };
        const c = cc.p;
        // Ground a few tiles from the nearest lava.
        const lava = scan(c, (ch, k) => ch.tiles[k] === G.Tile.Lava ? 1 : 0).p ?? c;
        p = scan(lava, (ch, k) => G.BLOCKED[ch.tiles[k]] || G.WATER[ch.tiles[k]] || ch.tiles[k] === G.Tile.Lava ? -1e9 : -Math.abs(S.angle(S.tileCenter(ch.face, ch.cx * G.CHUNK + (k % G.CHUNK), ch.cy * G.CHUNK + Math.floor(k / G.CHUNK)), lava) * S.RADIUS - 5), 1).p; label = r.name;
      } else if (sc.where === 'high') {
        let best = null;
        for (const r of land.filter(r => r.palette === 8 || r.palette === 4 || r.palette === 7).slice(0, 8)) {
          const q = scan(G.nearestLand(seed, r.p, 400), (ch, k) => G.BLOCKED[ch.tiles[k]] || G.WATER[ch.tiles[k]] ? -1 : ch.alt[k] / 4 / G.ALT_MAX, 2);
          if (!best || q.score > best.score) best = { ...q, name: r.name };
        }
        p = best.p; label = `${best.name} alt ${best.score.toFixed(2)}`;
      } else if (sc.where === 'coast' || sc.where === 'sea') {
        const r = pl.regions.find(r => r.sea && r.id > 2);
        const shore = G.nearestLand(seed, r.p, 600);
        if (sc.where === 'coast') {
          // Open ground a few tiles up from the sea, found from the land side (coast lands first).
          const N = G.CHUNK, seaAt = (ch, i, j) => i >= 0 && j >= 0 && i < N && j < N && ch.tiles[j * N + i] === G.Tile.Sea;
          const fit = (ch, k) => {
            if (G.BLOCKED[ch.tiles[k]] || G.WATER[ch.tiles[k]]) return -1;
            const i = k % N, j = Math.floor(k / N);
            let sea = 0;
            for (let dj = -4; dj <= 4; dj++) for (let di = -4; di <= 4; di++) if (seaAt(ch, i + di, j + dj)) sea++;
            const near = seaAt(ch, i + 1, j) || seaAt(ch, i - 1, j) || seaAt(ch, i, j + 1) || seaAt(ch, i, j - 1);
            return near ? -1 : Math.min(sea, 20);
          };
          for (const r of [...land.filter(r => r.palette === 6), ...land.filter(r => r.palette !== 6)].slice(0, 12)) {
            const q = scan(G.nearestLand(seed, r.p, 400), fit, 4);
            if (q.score >= 6) { p = q.p; label = `${r.name} shore (${q.score} sea tiles)`; break; }
          }
          if (!p) { p = shore; label = 'coast (fallback)'; }
        }
        else { p = scan(shore, (ch, k) => ch.tiles[k] === G.Tile.Sea ? -Math.abs(S.angle(S.tileCenter(ch.face, ch.cx * G.CHUNK + (k % G.CHUNK), ch.cy * G.CHUNK + Math.floor(k / G.CHUNK)), shore) * S.RADIUS - 25) : -1e9, 2).p; label = 'open sea'; }
      }
      const a = 0.7, ahead = G.offset(p, Math.cos(a) * 10, Math.sin(a) * 10);
      g.world = { p, f: S.tangent(p, [ahead[0] - p[0], ahead[1] - p[1], ahead[2] - p[2]]), gen: 7, lmNames: 1 };
      for (const h of g.heroes ?? []) h.level = Math.max(h.level ?? 1, Number(window.__lvl ?? 60));
      window.__idle.save();
      return label;
    }, [sc, seed]);
    await page.reload({ waitUntil: 'load', timeout: 240000 });
    await page.waitForFunction(() => window.__idle, null, { timeout: 240000 });
    const fresh = () => page.evaluate(async () => { const V = await import('/src/vitals.ts'); if (window.__idle?.game) V.restoreParty(window.__idle.game, { revive: true, mp: true }); if (window.__idle?.world) window.__idle.world.resting = false; });
    for (let i = 0; i < 5; i++) { await fresh(); await page.waitForTimeout(500); }
    await page.mouse.click(206, 300);   // dismiss the title tap
    await page.waitForTimeout(1500);
    await page.waitForFunction(() => window.__idle?.world, null, { timeout: 240000 });
    if (process.env.DEBUG) console.log(name, 'at', JSON.stringify(await page.evaluate(async () => {
      const G = await import('/src/bigworld/gen.ts'); const w = window.__idle.world, g = window.__idle.game;
      return { pos: g.world.p, palette: w.palette, blend: w.chart.blendAt(w.pos), pb: G.paletteBlend(g.seed, g.world.p).slice(0, 2), seed: g.seed, kills: g.totalKills };
    })));
    // The scene's own monsters: the biome's (or the lava land's), the Highlands', the sea's.
    const want = sc.where === 'biome' || sc.where === 'lava' ? [sc.palette] : sc.where === 'high' ? [10] : [12];
    await page.evaluate(w => { window.__want = w; }, want);
    const seen = [];
    let hit = null;
    for (let i = 0; i < (sc.water ? 260 : 160) && !hit; i++) {
      const r = await page.evaluate(async ([night, i, near, water]) => {
        if (!window.__idle?.world) return null;
        const w = window.__idle.world, e = w.enemy;
        // Keep the party fresh: no campfire rests or wipes (they would move it off the spot).
        const V = await import('/src/vitals.ts');
        V.restoreParty(window.__idle.game, { revive: true, mp: true });
        w.resting = false;
        // Stay put: no quest walks, gem travel or camp respawns carrying the party out of the scene.
        const gw = window.__idle.game.world;
        window.__jumps = window.__jumps ?? 0;
        if (!window.__start) window.__start = { p: [...gw.p], f: [...gw.f] };
        gw.dest = undefined; w.travel = null;
        const st = window.__start.p, d = Math.acos(Math.min(1, gw.p[0] * st[0] + gw.p[1] * st[1] + gw.p[2] * st[2])) * (await import('/src/bigworld/sphere.ts')).RADIUS;
        // A stray fight (not the one we want a shot of) or a wipe: called off, back to the spot.
        if (w.battle || w.defeat) { w.battle = null; w.defeat = null; w.enemy = null; w.nextEnemy = 0; }
        if (d > 12) { window.__jumps++; w.enemy = null; w.jump(window.__start.p, window.__start.f); return null; }
        if (w.battle) return { battle: true };
        if (!e) { w.nextEnemy = 0; return null; }
        const out = { name: e.name, body: e.look.body ?? '', species: e.look.species, members: (e.group ?? []).map(m => m.look.species), night: w.light.night };
        const S = window.__idle.species, sp = S.find(x => x.id === e.look.species);
        const want = window.__want;
        out.ok = !!e.look.body && (!want || want.includes(sp?.home)) && (!night || i >= 100 || sp?.rule?.time === 'night') && (!near || i >= 100 || sp?.rule?.near === near) && (!water || i >= 140 || sp?.rule?.water === water);
        if (!out.ok) { w.enemy = null; w.nextEnemy = 0; } else { e.pick = { choice: 'ignore', why: 'trivial' }; window.__hit = e; }
        return out;
      }, [sc.hour >= 20 || sc.hour < 5, i, sc.near, sc.water]);
      if (r && !r.battle) { seen.push(r.name); if (r.ok) hit = r; }
      await page.waitForTimeout(hit ? 1200 : 350);
    }
    console.log(name, `(${placed})`, 'pulled back', await page.evaluate(() => window.__jumps), 'spawned:', [...new Set(seen)].join(', '));
    if (!hit) {
      const why = await page.evaluate(() => { const w = window.__idle.world; return { resting: w.resting, defeat: !!w.defeat, enemy: w.enemy?.name, pos: window.__idle.game.world.p, inTown: w.inTown, inside: !!w.inside, boat: w.boat, battle: !!w.battle, clock: w.clock, next: w.nextEnemy, arrived: w.arrivedAt, dest: !!window.__idle.game.world.dest }; });
      console.log(name, 'no new species came up', JSON.stringify(why));
      await page.screenshot({ path: `${out}/world-${name}-nospawn.png` });
      await ctx.close(); continue;
    }
    // Stop the party walking into it, so the map shot shows it standing there.
    await page.evaluate(() => { const w = window.__idle.world; if (!w.enemy) w.enemy = window.__hit; w.enemy.pick = { choice: 'ignore', why: 'trivial' }; });
    await page.screenshot({ path: `${out}/world-${name}-map.png` });
    // Then the fight: started by hand, caught a moment in (attacks show their wind-up and strike poses).
    await page.evaluate(() => { const w = window.__idle.world; w.battle = null; w.startBattle(w.enemy ?? window.__hit); w.enemy = null; });
    await page.waitForTimeout(3500);
    await page.screenshot({ path: `${out}/world-${name}-battle.png` });
    await page.waitForTimeout(1600);
    await page.screenshot({ path: `${out}/world-${name}-battle2.png` });
    console.log(name, 'shot', JSON.stringify(hit));
    await ctx.close();
  } catch (e) { console.log(name, 'scene failed:', e.message.split('\n')[0]); }
} finally {
  await browser.close();
  await server.close();
}
