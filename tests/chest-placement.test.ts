// Todd (2026-12-13): "I think there are way too many treasure chests just out in the world, on the land and
// in the woods. This is typically not where you find treasure chests, just out in the wilderness."
// Overworld chests now stand beside places (landmarks, ruins, caves, lairs, wrecks...) or, rarely, as a stash
// beside a prop that explains it (chestSites.ts). These tests check where chests are over several seeds,
// that the chest gold over a walk stays about what it was (tools/chest-sim.ts measured the old spawner),
// and that an old save loads with its opened chests, quests and stats intact.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import { WORLD_GEN } from '../src/bigworld/migrate';
import { BLOCKED, CHUNK, generateChunk, planet, terrain, WATER } from '../src/bigworld/gen';
import { angle, RADIUS, tileOf } from '../src/bigworld/sphere';
import {
  markSiteOpened, sanitizeSiteChests, siteEmpty, siteOfPoi, SITE_CHANCE, SITE_GAP, SITE_KEEP, SITE_REFILL, STASH_CELL, STASH_GAP,
  STASH_GROUND, STASH_PROPS, stashInCell, stashesNear, type ChestSite,
} from '../src/bigworld/chestSites';

const SEEDS = [1, 2, 3, 5, 7, 11];

/** Every chest site in a block of chunks round the world start (5x5 chunks) and the stashes of the cells there. */
function sitesAround(seed: number) {
  const pl = planet(seed), t = tileOf(pl.spawn);
  const cx0 = Math.floor(t.i / CHUNK), cy0 = Math.floor(t.j / CHUNK);
  const sites: { s: ChestSite; at: [number, number, number] }[] = [];
  let pois = 0;
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
    for (const q of generateChunk(seed, t.face, cx0 + dx, cy0 + dy).pois) {
      pois++;
      const s = siteOfPoi(seed, q);
      if (s) sites.push({ s, at: q.p });
    }
  }
  // Stash cells over a much wider area (they are rare): 12 x 12 cells round the start.
  const ci = Math.floor(t.i / STASH_CELL), cj = Math.floor(t.j / STASH_CELL);
  let cells = 0;
  const stashes: ChestSite[] = [];
  for (let dj = -6; dj < 6; dj++) for (let di = -6; di < 6; di++) {
    cells++;
    const s = stashInCell(seed, t.face, ci + di, cj + dj);
    if (s) stashes.push(s);
  }
  return { sites, pois, stashes, cells, area: 25 * CHUNK * CHUNK };
}

test('chest sites: only places with a reason (no town, castle, camp or spring has a chest outside)', () => {
  for (const kind of ['town', 'port', 'castle', 'camp', 'spring', 'shrine', 'shard'] as const) {
    assert.equal(SITE_CHANCE[kind], undefined, kind);
    assert.equal(siteOfPoi(1, { id: `x:${kind}`, kind, p: [1, 0, 0], name: 'X' }), null, kind);
  }
  for (const kind of ['ruins', 'dungeon', 'lair'] as const) assert.ok(siteOfPoi(1, { id: `x:${kind}`, kind, p: [1, 0, 0], name: 'X' }), kind);
});

test('chest spread over several seeds: nearly all at places, a few stashes, none alone in the open', () => {
  let atPlaces = 0, stashes = 0, area = 0, stashArea = 0;
  for (const seed of SEEDS) {
    const r = sitesAround(seed);
    area += r.area; stashArea += r.cells * STASH_CELL * STASH_CELL;
    for (const { s, at } of r.sites) {
      assert.equal(s.kind, 'poi');
      // Beside its place: every spot within a few tiles of it, none on top of it.
      for (const p of s.spots) {
        const d = angle(p, at) * RADIUS;
        assert.ok(d >= SITE_GAP - 0.1 && d <= SITE_GAP + 1.6, `seed ${seed} ${s.id}: spot ${d.toFixed(2)} tiles from the place`);
      }
      // ...and at least one of them is open, dry ground (or the sea, for a wreck's crate).
      const wet = s.kind === 'poi' && (s.poiKind === 'wreck' || s.poiKind === 'marvel');
      if (s.spots.some(p => { const tt = terrain(seed, p); return !BLOCKED[tt] && (wet || !WATER[tt]); })) atPlaces++;
    }
    for (const s of r.stashes) {
      assert.equal(s.kind, 'stash');
      if (s.kind !== 'stash') continue;
      // A wild chest always comes with its prop, right beside it.
      assert.ok(STASH_PROPS.includes(s.prop), `seed ${seed} ${s.id}: prop ${s.prop}`);
      assert.ok(STASH_GROUND.has(terrain(seed, s.propP)), `seed ${seed} ${s.id}: out in the open where it shows, not in the woods`);
      for (const p of s.spots) assert.ok(Math.abs(angle(p, s.propP) * RADIUS - STASH_GAP) < 0.1, `seed ${seed} ${s.id}: chest beside its ${s.prop}`);
      stashes++;
    }
  }
  // Per unit of land: stashes are a small share of the chests the party can come across.
  const siteDensity = atPlaces / area, stashDensity = stashes / stashArea;
  const share = stashDensity / (siteDensity + stashDensity);
  console.log(`  ${SEEDS.length} seeds: ${atPlaces} chests at places in ${area} tiles² (1 per ${Math.round(area / atPlaces)}), ${stashes} stashes in ${stashArea} tiles² (1 per ${Math.round(stashArea / Math.max(1, stashes))}); stash share ${(100 * share).toFixed(1)}%, chests with no context 0`);
  // 2026-12-14: only ruins, dungeons, lairs and some caves, towers and wrecks keep a chest outside (was 20+ here).
  assert.ok(atPlaces >= 3, `chests at places (${atPlaces})`);
  assert.ok(stashes >= 3, `a few stashes (${stashes})`);
  assert.ok(share < 0.1, `wild stashes are rare: ${(100 * share).toFixed(1)}% of chests`);
});

test('stashesNear finds the stash of a cell from right beside it, and only within the range', () => {
  for (const seed of SEEDS) {
    const t = tileOf(planet(seed).spawn);
    let s: ChestSite | null = null;
    for (let k = 0; k < 400 && !s; k++) s = stashInCell(seed, t.face, Math.floor(t.i / STASH_CELL) + (k % 20) - 10, Math.floor(t.j / STASH_CELL) + Math.floor(k / 20) - 10);
    assert.ok(s && s.kind === 'stash', `seed ${seed}: a stash near the start`);
    if (!s || s.kind !== 'stash') continue;
    assert.ok(stashesNear(seed, s.spots[0], 10).some(x => x.id === s!.id));
    assert.ok(!stashesNear(seed, s.spots[0], 0.5).some(x => x.id === s!.id) || angle(s.propP, s.spots[0]) * RADIUS <= 0.5);
  }
});

test('an opened site stays empty for SITE_REFILL, then fills again; the memory is bounded', () => {
  const w: { siteChests?: Record<string, number> } = {};
  markSiteOpened(w, 'poi:a', 1000);
  assert.ok(siteEmpty(w, 'poi:a', 1000 + 60_000));
  assert.ok(!siteEmpty(w, 'poi:a', 1000 + SITE_REFILL + 1));
  assert.ok(!siteEmpty(w, 'poi:b', 1000));
  for (let k = 0; k < SITE_KEEP + 50; k++) markSiteOpened(w, `stash:${k}`, 2000 + k);
  assert.equal(Object.keys(w.siteChests!).length, SITE_KEEP);
  assert.ok(!('poi:a' in w.siteChests!), 'the oldest is forgotten first');
  assert.deepEqual(sanitizeSiteChests({ 'poi:x': 5, 'stash:1:2:3': 6, junk: 1, 'poi:y': 'no', 'poi:z': -1, 'poi:w': Infinity }), { 'poi:x': 5, 'stash:1:2:3': 6 });
  assert.deepEqual(sanitizeSiteChests(undefined), {});
  assert.deepEqual(sanitizeSiteChests([1, 2]), {});
});

// ---- the real World (headless) --------------------------------------------------------------------
const noop = () => {};
const stub: any = new Proxy(function () {}, {
  get: (_t, k) => k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h })
    : k === 'getTransform' ? () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 })
    : k === 'measureText' ? (t: string) => ({ width: String(t).length * 4 })
    : k === 'getImageData' ? (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(Math.max(1, w * h * 4)), width: w, height: h })
    : k === Symbol.toPrimitive ? () => 0 : stub,
  apply: () => stub, set: () => true,
});
const g0 = globalThis as any;
g0.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => stub }) };
g0.ImageData ??= class { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} };
g0.DOMMatrix ??= class { a = 1; b = 0; c = 0; d = 1; e = 0; f = 0; };
g0.OffscreenCanvas ??= class { constructor(public width: number, public height: number) {} getContext() { return stub; } };
const { World } = await import('../src/world');
const { simulate } = await import('../tools/chest-sim');

/**
 * The old spawner (a chest ahead of the party every ~55 s, wherever it was), measured with tools/chest-sim.ts
 * on origin/big-world c67ca7e (6 seeds x 10 min, Lv 8 party): 70 chests, 1.167 chests/min, 1.26 chest-units
 * of gold a minute, 1.61 per 100 tiles walked; all 70 out in the open (38 on bare ground, 17 in forest).
 */
const BEFORE = { chestsPerMin: 1.167, unitsPerMin: 1.26, unitsPer100: 1.609 };

test('the party walks to chests at places and stashes only, and far fewer of them than the old roadside chests', async () => {
  let chests = 0, units = 0, walked = 0, secs = 0, open = 0;
  for (const seed of [2, 5, 7]) {
    const r = await simulate(seed, 6);
    chests += r.chests; units += r.gold / r.unit; walked += r.walked; secs += r.secs; open += r.open;
    console.log(`  seed ${seed}: ${r.chests} chests (${r.site} at places, ${r.stash} stashes, ${r.open} in the open), ${(r.gold / r.unit).toFixed(1)} chest-units, ${r.walked.toFixed(0)} tiles`);
  }
  const perMin = units / (secs / 60), per100 = 100 * units / walked;
  console.log(`  after: ${(chests / (secs / 60)).toFixed(2)} chests/min (before ${BEFORE.chestsPerMin}), ${perMin.toFixed(2)} chest-units/min (before ${BEFORE.unitsPerMin}), ${per100.toFixed(2)} per 100 tiles (before ${BEFORE.unitsPer100})`);
  assert.equal(open, 0, 'no chest out in the open');
  assert.ok(chests / (secs / 60) < BEFORE.chestsPerMin * 0.8, 'fewer chests than before');
  assert.ok(chests >= 1, `chests were still found (${chests})`);
  // Seeds 2, 5 and 7 have more places near the start than most (about 0.75 chests/min here vs 0.55 over 8 seeds
  // x 10 min in tools/chest-sim.ts, where the gold comes out at about the old rate), and with only a few chests a
  // run, the first chest of a new game always holding gear swings the gold a lot: hence the wide band.
  // 2026-12-14 (Todd: "treasure chests are for dungeons and castles and stuff, not just for being out on the land"):
  // overworld chests are rare now, and their gold with them; dungeons and castles keep theirs (tools/econ-sim.ts).
  assert.ok(chests / (secs / 60) < BEFORE.chestsPerMin * 0.4, 'far fewer chests than the old roadside ones');
  assert.ok(perMin < BEFORE.unitsPerMin * 0.8, `chest gold per minute well under the old (${perMin.toFixed(2)} vs ${BEFORE.unitsPerMin})`);
});

test('an old save (before chest sites) loads with its chests, opened chests, quests and stats intact', () => {
  const seed = 4242, now = 1_800_000_000_000;
  const g = E.newGame(now, seed);
  // A World places the party (g.world); then make the save look like one from before 2026-12-13.
  new World({ width: 0, height: 0, getContext: () => stub } as never, g, new Proxy({}, { get: () => noop }) as never);
  g.chests = 37; g.totalKills = 120; g.goldTotal = 54321; g.gold = 1234;
  g.openChests = [{ p: g.world!.p, tier: 2, age: 5 }, { p: g.world!.p, tier: 1 } as never];   // one fresh, one old-style (no age)
  g.world!.interiors = { 'pl:12': { f: 2, c: [3, 1], at: now - 1000 } };   // dungeon chests opened per floor
  g.modules = { ...(g.modules ?? {}), quests: { active: [{ id: 'q1', progress: 2, goal: 3 }], done: ['q0'] } };
  const raw = JSON.parse(JSON.stringify(g));
  delete raw.world.siteChests;
  raw.world.gen = WORLD_GEN;   // a current world from just before chest sites (not one that is re-laid on load)
  raw.stamp = now;
  const back = E.readSave(JSON.stringify(raw), now);
  assert.equal(back.seed, seed, 'the same game, not a new one');
  assert.equal(back.chests, 37);
  assert.equal(back.totalKills, 120);
  assert.equal(back.goldTotal, 54321);
  assert.equal(back.world!.siteChests, undefined, 'no site opened yet: every place has its chest');
  assert.deepEqual(back.world!.interiors!['pl:12'].c, [3, 1], 'dungeon chests stay opened');
  assert.deepEqual((back.modules as any).quests, raw.modules.quests, 'quest progress untouched');
  assert.equal(back.openChests!.length, 1, 'the old-style opened chest (no age) is culled, the fresh one kept');
  // A save with sites opened keeps them (bad entries dropped).
  raw.world.siteChests = { 'poi:pl:3': now - 5000, bogus: 3 };
  const again = E.readSave(JSON.stringify(raw), now);
  assert.deepEqual(again.world!.siteChests, { 'poi:pl:3': now - 5000 });
  // The World built from the old save picks no chest out in the open: whatever it spots belongs to a site.
  const w = new World({ width: 0, height: 0, getContext: () => stub } as never, back, new Proxy({}, { get: () => noop }) as never);
  const W = w as unknown as Record<string, any>;
  for (const q of W.chart.pois) if (q.kind === 'lair') W.lairBlock.set(q.id, 1e12);
  for (let f = 0; f < 60 * 30; f++) {
    back.hp = Math.max(back.hp ?? 1, 0.5);
    w.update(1 / 30, 0);
    if (W.treasure) assert.ok(W.treasure.site, 'a chest spotted after loading belongs to a place or stash');
  }
});
