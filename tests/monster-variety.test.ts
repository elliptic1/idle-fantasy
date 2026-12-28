// Monster variety pass (Todd 2026-12-12): new body plans and data-driven spawn rules. Night-only
// monsters never come by day (and day-only never at night); a land's monsters never leave it; sea
// monsters only on or beside the water; lava monsters only by the lava; mountain monsters only high up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canSpawn, everydayOf, HOME, HOME_COUNT, HOMES, homeFamilies, isNight, localsOf, nearKinds, ruleHint, SPECIES, speciesById, type NearKind, type SpawnCtx, type Species } from '../src/monsters/species';
import { COAST_CHANCE, lookOf, memberOf, spawnHome, wildSpecies } from '../src/monsters/spawn';
import { BODIES, BODY_IDS, bodyOf, type BodyMats } from '../src/monsters/bodies';
import { bestiary, seeMonster } from '../src/monsters/bestiary';
import { loadSave, newGame, SAVE_KEY } from '../src/economy';
import { passThrough, SWAT_GAP } from '../src/bigworld/level-gap';
import { pickFauna, type FaunaPick } from '../src/bigworld/fauna';
import { Pix, ramp } from '../src/pix';
import { REGIONS } from '../src/content';
import { rosterTypes } from '../src/quests/generate';
import { ARCHETYPES } from '../src/art';
import { foeBarY } from '../src/party';

const VARIETY = SPECIES.filter(s => s.body);
const KINDS: NearKind[] = ['sea', 'lava', 'forest', 'sand', 'snow'];
const BIOME_HOMES = REGIONS.map((_, i) => i);

/** Every combination of hour, water, terrain near the spawn and a few altitudes. */
function* contexts(): Generator<SpawnCtx> {
  for (const night of [false, true]) for (const sea of [false, true]) for (let m = 0; m < 1 << KINDS.length; m++) for (const alt of [0, 0.3, 0.4, 0.5, 0.8]) {
    if (sea && alt) continue;
    const near: SpawnCtx['near'] = {};
    KINDS.forEach((k, i) => { if (m & (1 << i)) near[k] = true; });
    yield { night, sea, near, alt };
  }
}
const FAUNA: FaunaPick[] = [{ kind: 'biome' },
  pickFauna({ a: 0.7, snow: true, wet: 0, marsh: 0 }, 0.9, 0, 0.5),
  pickFauna({ a: 0.1, snow: false, wet: 1, marsh: 1 }, 0.9, 0.3, 0.2),
  { kind: 'elder', species: { name: 'Frost Titan', archetype: 9, hue: 190, min: 0.65 } }];

/** The full spawn pipeline as world.ts runs it, over many rolls: every species that came out, with its context. */
function sweep(fn: (s: Species, home: number, palette: number, ctx: SpawnCtx, fauna: FaunaPick) => void) {
  let n = 0, c = 0;
  for (const ctx of contexts()) if (++c) for (const palette of BIOME_HOMES) for (const fauna of ctx.sea ? [FAUNA[0]] : FAUNA) for (let k = 0; k < 12; k++) {
    const roll = Math.imul(Math.imul(k + 1, 2654435761) ^ Math.imul(palette + 7, 40503) ^ Math.imul(c, 0x9e3779b1), 0x85ebca6b) >>> 0;
    const rCoast = (k * 0.083) % 1, rRare = k === 5 ? 0.001 : 0.5;
    const home = spawnHome(palette, ctx.sea, false, fauna, ctx, rCoast);
    const w = wildSpecies(home, fauna, rRare, roll, roll, 1, ctx);
    fn(w.species, home, palette, ctx, fauna);
    // Group members follow the same rules.
    const m = memberOf(home, roll >>> 3, roll, ctx);
    if (m) fn(speciesById(m.look.species)!, home, palette, ctx, fauna);
    n++;
  }
  return n;
}

test('variety roster: 30+ new species with unique ids and names, render data, and a spread of categories', () => {
  assert.ok(VARIETY.length >= 30, `${VARIETY.length} new species`);
  assert.ok(SPECIES.length >= 384, `${SPECIES.length} species (Todd 2026-12-27: 384)`);
  assert.equal(new Set(SPECIES.map(s => s.id)).size, SPECIES.length, 'ids unique');
  assert.equal(new Set(SPECIES.map(s => s.name)).size, SPECIES.length, 'names unique');
  for (const s of VARIETY) {
    assert.ok(bodyOf(s.body), `${s.name}: no body plan ${s.body}`);
    assert.ok(s.note.length > 10 && s.attack, `${s.name}: note and attack`);
    assert.ok(Number.isFinite(s.hue) && Number.isFinite(s.hue2!), `${s.name}: colours`);
    assert.ok(ARCHETYPES[s.family], `${s.name}: family`);
    assert.equal(lookOf(s, 1).body, s.body);
  }
  // Every body plan is used, and there are many of them (new silhouettes, not recolours).
  const used = new Set(VARIETY.map(s => s.body));
  assert.ok(BODY_IDS.length >= 20);
  for (const id of BODY_IDS) assert.ok(used.has(id), `body ${id} unused`);
  // No two species share a body, palette and trait.
  const looks = VARIETY.map(s => `${s.body}|${Math.round(s.hue / 10)}|${s.trait ?? ''}`);
  assert.equal(new Set(looks).size, looks.length);
  const count = (p: (s: Species) => boolean) => VARIETY.filter(p).length;
  assert.ok(count(s => s.rule?.time === 'night') >= 5, 'night only');
  assert.ok(count(s => s.rule?.time === 'day') >= 5, 'day only');
  assert.ok(count(s => s.home === 2) >= 4, 'desert');
  assert.ok(count(s => s.home === 1) >= 4, 'forest');
  assert.ok(count(s => s.home === HOME.Sea) >= 4, 'ocean');
  assert.ok(count(s => s.home === 5) >= 4 && count(s => s.rule?.near === 'lava') >= 3, 'lava');
  assert.ok(count(s => s.home === HOME.Highlands && s.rule?.minAlt !== undefined) >= 4, 'mountains');
  assert.ok(count(s => !!s.rule?.solo) >= 3, 'giants');
  for (const s of VARIETY) if (s.rule && (s.rule.time && s.rule.time !== 'any' || s.rule.near || s.rule.water || s.rule.minAlt)) assert.ok(ruleHint(s).length > 4, `${s.name} hint`);
});

const mats = (b: Pix): BodyMats => ({
  A: b.mat(ramp(30, 0.6, 0.5)), B: b.mat(ramp(40, 0.5, 0.7)), D: b.mat(ramp(250, 0.4, 0.3)), G: b.mat(ramp(60, 0.9, 0.6)),
  bone: b.mat(ramp(40, 0.3, 0.8)), eye: b.mat(ramp(0, 0.9, 0.5)), metal: b.mat(ramp(210, 0.2, 0.6)), white: b.mat(ramp(0, 0, 0.95)),
  red: b.mat(ramp(0, 0.8, 0.45)), dark: b.mat(ramp(270, 0.3, 0.15)),
});
function raster(id: string, f: number, act: number) {
  const k = 2, W = 120 * k, H = 80 * k;
  const b = new Pix(W, H, W / 2, H - 20 * k, k);
  let n = 0;
  BODIES[id].draw(b, mats(b), f, act, () => (n = (n * 9301 + 49297) % 233280) / 233280);
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, px = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (b.data[y * W + x] >= 0) { px++; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  return { data: b.data, px, x0: (x0 - W / 2) / k, x1: (x1 + 1 - W / 2) / k, y0: (y0 - (H - 20 * k)) / k, y1: (y1 + 1 - (H - 20 * k)) / k };
}

test('variety bodies: every body draws idle, walk and attack frames that differ, and fits its canvas', () => {
  for (const id of BODY_IDS) {
    const body = BODIES[id], w = body.w ?? 32, h = body.h ?? 28;
    const idle = raster(id, 0, 0), strike = raster(id, 0, 3), wind = raster(id, 0, 2);
    assert.ok(idle.px > 60, `${id} idle drew ${idle.px}px`);
    assert.notDeepEqual(strike.data, idle.data, `${id}: the strike looks like idle`);
    assert.notDeepEqual(wind.data, idle.data, `${id}: the wind-up looks like idle`);
    let moved = false;
    const walk0 = raster(id, 0, 1).data;
    for (const f of [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5]) {
      for (const act of [0, 1, 2, 3]) {
        const r = raster(id, f, act);
        // The canvas (art.ts buildBody) is w x h units round the feet, 2 units of margin below; the
        // trait headroom on top is extra. Generous by a unit for outlines.
        assert.ok(r.x0 >= -w / 2 - 2 && r.x1 <= w / 2 + 2, `${id} f${f} act${act}: x ${r.x0}..${r.x1} outside ${w}`);
        assert.ok(r.y0 >= -h - 3 && r.y1 <= 3, `${id} f${f} act${act}: y ${r.y0}..${r.y1} outside ${h}`);
      }
      if (f && !moved) { const d = raster(id, f, 1).data; moved = d.some((v, i) => v !== walk0[i]); }
    }
    assert.ok(moved, `${id}: the walk never moves`);
  }
});

test('spawn rules: night-only never by day, day-only never at night', () => {
  let nightSeen = 0, daySeen = 0;
  const n = sweep((s, _h, _p, ctx) => {
    if (s.rule?.time === 'night') { assert.ok(ctx.night, `${s.name} by day`); nightSeen++; }
    if (s.rule?.time === 'day') { assert.ok(!ctx.night, `${s.name} at night`); daySeen++; }
  });
  assert.ok(n > 10000 && nightSeen > 100 && daySeen > 100, `${n} spawns, ${nightSeen} night, ${daySeen} day`);
  assert.equal(isNight({ night: 0.9 }), true);
  assert.equal(isNight({ night: 0.1 }), false);
});

test('spawn rules: a land\'s monsters never leave it; sea monsters only on or by the water; lava, forest, sand and mountain ones only there', () => {
  const met = new Set<string>();
  sweep((s, home, palette, ctx, fauna) => {
    met.add(s.id);
    if (s.home < REGIONS.length) {
      // Biome species: only from the land they belong to, never at sea.
      assert.equal(s.home, palette, `${s.name} (${HOMES[s.home].name}) spawned in ${HOMES[palette].name}`);
      assert.ok(!ctx.sea, `${s.name} at sea`);
    }
    if (s.home === HOME.Sea) assert.ok(ctx.sea || (s.rule?.water === 'shore' && ctx.near.sea), `${s.name} inland`);
    if (s.rule?.water === 'sea') assert.ok(ctx.sea, `${s.name} on land`);
    if (s.rule?.near) assert.ok(ctx.near[s.rule.near], `${s.name} away from ${s.rule.near}`);
    if (s.rule?.near === 'lava') assert.equal(palette, 5);
    if (s.rule?.minAlt !== undefined) assert.ok(ctx.alt >= s.rule.minAlt && fauna.kind !== 'biome', `${s.name} at altitude ${ctx.alt}`);
    if (s.home === HOME.Highlands) assert.ok(fauna.kind === 'mountain' || fauna.kind === 'elder');
    if (s.home === HOME.Riverbanks) assert.equal(fauna.kind, 'water');
    assert.notEqual(s.rank, 'boss');
    void home;
  });
  // And every new species does turn up where its rule is met.
  for (const s of VARIETY) assert.ok(met.has(s.id), `${s.name} never spawns`);
});

test('all sea species give their habitat and stay out of freshwater at a river mouth', () => {
  const freshwater: SpawnCtx = { night: true, sea: false, freshwater: true, near: { sea: true }, alt: 0 };
  const fauna = pickFauna({ a: 0, snow: false, wet: 0.1, marsh: 0, freshwater: true }, 1, 1, 0.5);
  assert.equal(spawnHome(HOME.Shoals, false, false, fauna, freshwater, 0), HOME.Riverbanks);
  for (const s of SPECIES.filter(s => s.home === HOME.Sea)) {
    assert.equal(canSpawn(s, freshwater), false, s.name);
    assert.match(ruleHint(s), /open sea/, s.name);
    assert.equal(ruleHint(s).includes('coast'), s.rule?.water === 'shore', s.name);
  }
});

test('spawn rules: canSpawn is the rule, coast spawns are shore-goers, giants come alone and big', () => {
  const ctx = (o: Partial<SpawnCtx>): SpawnCtx => ({ night: false, sea: false, near: {}, alt: 0, ...o });
  const titan = speciesById('shell-titan')!, reefjaw = speciesById('reefjaw')!, kraken = speciesById('kraken')!, brute = speciesById('magma-brute')!;
  assert.ok(canSpawn(titan, ctx({ near: { sea: true } })) && !canSpawn(titan, ctx({})) && canSpawn(titan, ctx({ sea: true })));
  assert.ok(!canSpawn(reefjaw, ctx({ near: { sea: true } })) && canSpawn(reefjaw, ctx({ sea: true })));
  assert.ok(!canSpawn(kraken, ctx({ near: { sea: true } })));
  assert.ok(canSpawn(brute, ctx({ near: { lava: true } })) && !canSpawn(brute, ctx({})));
  // Coast: about COAST_CHANCE of land spawns by the sea are the sea's, never inland.
  let sea = 0;
  for (let i = 0; i < 1000; i++) if (spawnHome(0, false, false, { kind: 'biome' }, ctx({ near: { sea: true } }), i / 1000) === HOME.Sea) sea++;
  assert.ok(Math.abs(sea / 1000 - COAST_CHANCE) < 0.01);
  for (let i = 0; i < 100; i++) assert.equal(spawnHome(0, false, false, { kind: 'biome' }, ctx({}), i / 100), 0);
  // At night by the sea, Moon Jellies come ashore; by day they do not.
  const got = (c: SpawnCtx) => new Set(Array.from({ length: 400 }, (_, i) => wildSpecies(HOME.Sea, { kind: 'biome' }, 0.5, i * 7919, 1, 1, c).species.id));
  assert.ok(got(ctx({ near: { sea: true }, night: true })).has('moon-jelly'));
  assert.ok(!got(ctx({ near: { sea: true } })).has('moon-jelly'));
  // Giants: size 2 at least, never "Great", never in a group.
  for (const s of SPECIES.filter(x => x.rule?.solo)) {
    assert.equal(lookOf(s, 1, 1).size, 2);
    for (let i = 0; i < 3000; i++) {
      const m = memberOf(s.home, i * 31, i, ctx({ near: { sea: true, lava: true, forest: true, sand: true, snow: true }, alt: 0.9, night: i % 2 === 0 }));
      assert.notEqual(m?.look.species, s.id);
    }
  }
  const maw = wildSpecies(2, { kind: 'biome' }, 0.5, 1, 1, 1, ctx({ near: { sand: true } }));
  for (let r = 0; r < 200 && maw.species.id !== 'sandmaw'; r++) Object.assign(maw, wildSpecies(2, { kind: 'biome' }, 0.5, r * 104729, 1, 2, ctx({ near: { sand: true } })));
  assert.equal(maw.species.id, 'sandmaw');
  assert.equal(maw.name, 'Sandmaw');
  assert.equal(maw.look.size, 2);
  // Terrain thresholds.
  assert.deepEqual(nearKinds({ n: 289, sea: 3, lava: 1, forest: 40, sand: 60, snow: 50 }), { sea: true, lava: true, forest: true, sand: true, snow: true });
  assert.deepEqual(nearKinds({ n: 289, sea: 2, lava: 0, forest: 20, sand: 40, snow: 30 }), { sea: false, lava: false, forest: false, sand: false, snow: false });
});

test('spawn rules: quest families stay fulfillable at any hour; no context keeps the everyday roster', () => {
  for (const h of BIOME_HOMES) {
    assert.deepEqual(rosterTypes(h), homeFamilies(h).map(f => ARCHETYPES[f]));
    for (const night of [false, true]) {
      const fams = new Set<number>();
      for (let i = 0; i < 2000; i++) fams.add(wildSpecies(h, { kind: 'biome' }, 0.5, i * 7919, 1, 1, { night, sea: false, near: {}, alt: 0 }).species.family);
      for (const f of homeFamilies(h)) assert.ok(fams.has(f), `${HOMES[h].name} ${night ? 'night' : 'day'}: no ${ARCHETYPES[f]}`);
    }
    for (const s of everydayOf(h)) assert.ok(!s.rule?.time || s.rule.time === 'any');
    // Without a spawn context (dungeons, lair escorts) only everyday locals come.
    for (let i = 0; i < 300; i++) { const m = memberOf(h, i * 13, i); assert.ok(m && everydayOf(h).some(s => s.id === m.look.species)); }
  }
  assert.ok(localsOf(2).length > everydayOf(2).length);
});

test('level gap: swatting monsters far below the party works the same for the new species', () => {
  for (const s of VARIETY) {
    const look = lookOf(s, 1);
    assert.ok(look.archetype >= 0 && look.archetype < 16);
    assert.equal(passThrough({ gap: SWAT_GAP + 1, rare: s.rank === 'rare' }), s.rank !== 'rare');
    assert.equal(passThrough({ gap: SWAT_GAP - 1 }), false);
    assert.equal(passThrough({ gap: SWAT_GAP + 3, quest: true }), false);
  }
});

const OLD_IDS = ['dewdrop-jelly', 'puffcap', 'petalwing', 'shadow-wolf', 'golden-jelly', 'thornhide-boar', 'mossback', 'thorn-beetle', 'hollow-bat', 'lantern-cap', 'briar-wolf', 'silverbark', 'elder-barkwalker', 'dune-stinger', 'sand-hermit', 'dust-adder', 'sunbaked-ooze', 'glass-scorpion', 'dunestinger-matriarch', 'will-o-lantern', 'fen-eel', 'dusk-moth', 'bog-gloop', 'murk-imp', 'moonlit-moth', 'gloom-moth-queen', 'snowmane', 'rime-shard', 'glacier-golem', 'icewing', 'aurora-shard', 'frostbound-colossus', 'cinder-wisp', 'ash-imp', 'slag-golem', 'ember-drakeling', 'coal-beetle', 'phoenix-wisp', 'cinderwing-drake', 'coral-crab', 'tide-jelly', 'reef-eel', 'sea-glass', 'spray-moth', 'pearl-crab', 'tidecrown-crab', 'gale-bat', 'steppe-wolf', 'kite-imp', 'plains-boar', 'zephyr-wisp', 'thunder-boar', 'skyhorn-charger', 'star-shardling', 'comet-moth', 'glint-wisp', 'meteor-golem', 'nova-drake', 'prismatic-drake', 'prism-heart', 'veil-imp', 'gloam-drake', 'hollow-crystal', 'aurora-moth', 'mistwood', 'void-treant', 'veil-warden', 'jade-frog', 'kraken', 'ghost-ship', 'sea-serpent', 'giant-crab', 'drift-jelly', 'storm-ray', 'reef-golem', 'brine-drake', 'abyssal-ray', 'sea-guardian', 'opal-slime', 'totem-golem', 'sunfeather-drake', 'mist-moth', 'isle-sovereign',
  'harpy', 'rock-golem', 'mountain-troll', 'frost-wolf', 'griffon', 'wyvern', 'giant-frog', 'lizardfolk', 'shore-crab', 'water-serpent', 'bog-wraith', 'elder-wyvern', 'storm-griffon', 'frost-titan'];

const REDRAWN = ['harpy', 'mountain-troll', 'griffon', 'storm-griffon', 'giant-frog', 'jade-frog', 'lizardfolk', 'bog-wraith'];

test('old saves: every species id from before the pass still exists, unchanged in home and rank; a saved bestiary keeps its counts', () => {
  for (const id of OLD_IDS) {
    const s = speciesById(id);
    assert.ok(s, `${id} is gone`);
    // The sea's own were redrawn as sea creatures (Todd 2026-12-21), and the ones whose family body did not match
    // their name as what they are called (Todd 2026-12-25); the rest look as they did.
    assert.ok((!s!.body || s!.home === HOME.Sea || REDRAWN.includes(id)) && !s!.rule, `${id} changed`);
  }
  const store = new Map<string, string>();
  const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); } };
  const old = newGame(Date.now(), 4242) as any;
  // A save from before the pass: a bestiary of old ids with a completed page and the book flag, plus an id from some future version.
  old.modules = { ...(old.modules ?? {}), bestiary: { version: 1, seen: { puffcap: 4, 'shadow-wolf': 2, kraken: 1, 'not-yet-invented': 3 }, won: { puffcap: 3 }, paid: [0], all: false } };
  store.set(SAVE_KEY, JSON.stringify(old));
  const g = loadSave(storage, Date.now());
  const st = bestiary(g);
  assert.deepEqual(st.seen, { puffcap: 4, 'shadow-wolf': 2, kraken: 1 });
  assert.deepEqual(st.won, { puffcap: 3 });
  assert.deepEqual(st.paid, [0]);
  // Meeting a new monster on a page already paid does not pay it again.
  const r = seeMonster(g, 'glowmite-swarm')!;
  assert.ok(r.first && !r.page);
  store.set(SAVE_KEY, JSON.stringify(g));
  assert.equal(bestiary(loadSave(storage, Date.now())).seen['glowmite-swarm'], 1);
  // A look saved without a body (or with one this version does not know) draws its family.
  assert.equal(bodyOf(undefined), undefined);
  assert.equal(bodyOf('from-the-future'), undefined);
  assert.ok(HOME_COUNT === HOMES.length);
});

test('health bars: above the head of a tall body, unchanged for the rest', () => {
  assert.equal(foeBarY(2, false), -38);
  assert.equal(foeBarY(2, false, 'cat'), -38);
  assert.ok(foeBarY(2, false, 'hydra') <= -50 && foeBarY(2, false, 'cyclops') <= -50);
});
