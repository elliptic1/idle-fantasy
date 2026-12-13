// Ambient wildlife (Todd 2026-12-13: sheep, cows, deer, rabbits, ducks, birds that move; tiny lizards):
// deterministic per-chunk spawns, terrain rules (never on water, lava, cliffs, mountains or steep ground;
// ducks only on water), hard caps with a fixed pool, off-camera animals frozen, fleeing / taking off /
// darting when the party comes near, and no effect on the party's footing, routes or the save.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CHUNK, generateChunk, Tile, type PoiKind } from '../src/bigworld/gen';
import { ihash3 } from '../src/bigworld/noise';
import {
  AIR_MAX, FLEE_R, GROUND_MAX, KINDS, LIZARD_MAX, PERCHED, REALM, REPICK_MAX, spawnsOf, Terrain, Wildlife,
  type Animal, type ChunkSource, type Kind, type View, type WildChunk,
} from '../src/bigworld/wildlife';

// ---- a synthetic world: every hazard in 4x4 blocks, steep 8x8 terraces, towns, dungeons, coasts --------
const FACE = 4, BASE = 2000;   // chunk coordinates round the middle of a face
function fakeTile(i: number, j: number) {
  const h = ihash3(7, i >> 2, j >> 2, 0) % 100;
  if (h < 8) return Tile.Shallows; if (h < 11) return Tile.Lava; if (h < 14) return Tile.Cliff; if (h < 17) return Tile.Mountain;
  if (h < 19) return Tile.River; if (h < 22) return Tile.Road; if (h < 25) return Tile.Sea; if (h < 27) return Tile.Marsh;
  if (h < 41) return Tile.Forest; if (h < 48) return Tile.Flowers; if (h < 52) return Tile.Sand; if (h < 54) return Tile.Snow;
  return Tile.Ground;
}
/** Altitude in quarter tiles: flat 8x8 terraces, some a cliff-height (12) above their neighbours. */
const fakeAlt = (i: number, j: number) => (ihash3(9, i >> 3, j >> 3, 0) % 5 === 0 ? 12 : 0) + (ihash3(11, i >> 3, j >> 3, 0) % 2);
const PALS = [0, 1, 6, 0, 2, 7, 3, 0, 1];
let made = 0;
function fakeChunk(face: number, cx: number, cy: number): WildChunk {
  made++;
  const tiles = new Uint8Array(CHUNK * CHUNK), alt = new Uint8Array(CHUNK * CHUNK), biome = new Uint8Array(CHUNK * CHUNK);
  const pal = PALS[((cx * 7 + cy * 3) % PALS.length + PALS.length) % PALS.length];
  for (let y = 0; y < CHUNK; y++) for (let x = 0; x < CHUNK; x++) {
    const i = cx * CHUNK + x, j = cy * CHUNK + y, k = y * CHUNK + x;
    const t = fakeTile(i, j);
    // Open sea only in the coast chunks (elsewhere that block is plain ground), as in the real world.
    tiles[k] = t === Tile.Sea && pal !== 6 ? Tile.Ground : t; alt[k] = fakeAlt(i, j); biome[k] = pal;
  }
  const pois: { kind: PoiKind; p: number[] }[] = [];
  if ((cx * 5 + cy) % 3 === 0) pois.push({ kind: 'town', p: [0, 0, 1] });
  if ((cx + cy * 5) % 4 === 0) pois.push({ kind: 'dungeon', p: [0, 0, 1] });
  return { tiles, alt, biome, pois };
}
const cacheOf = (make: (f: number, x: number, y: number) => WildChunk): ChunkSource => {
  const m = new Map<string, WildChunk>();
  return (f, x, y) => { const k = `${f}:${x}:${y}`; let c = m.get(k); if (!c) { c = make(f, x, y); m.set(k, c); } return c; };
};
const fake = cacheOf((f, x, y) => fakeChunk(f, x, y));
const terr = new Terrain(fake);
const SEED = 4242;

/** A view at chunk-ish coordinates, looking along +x (the camera stands a few tiles behind). */
const view = (x: number, y: number, fx = 1, fy = 0): View => ({ face: FACE, x, y, fx, fy, far: 34, behind: 8, spread: 0.55 });
const center = (cx: number, cy: number) => ({ x: cx * CHUNK + CHUNK / 2, y: cy * CHUNK + CHUNK / 2 });

function checkGround(a: Animal, where: string) {
  if (!a.live) return;
  if (REALM[a.kind] === 'water') assert.ok(terr.swimmable(a.face, a.x, a.y), `${a.kind} off the water at ${a.x.toFixed(2)},${a.y.toFixed(2)} (${where})`);
  else if (REALM[a.kind] === 'ground' || (PERCHED.has(a.kind) && a.state !== 'fly'))
    assert.ok(terr.walkable(a.face, a.x, a.y), `${a.kind} (${a.state}) on bad ground: tile ${terr.tile(a.face, Math.floor(a.x), Math.floor(a.y))} at ${a.x.toFixed(2)},${a.y.toFixed(2)} (${where})`);
}

// ---- spawns -------------------------------------------------------------------------------------

test('spawns are deterministic: same seed and chunk give the same animals; other chunks and seeds differ', () => {
  for (let k = 0; k < 12; k++) {
    const cx = BASE + k * 3, cy = BASE + (k * 7) % 11;
    assert.deepEqual(spawnsOf(SEED, FACE, cx, cy, fake), spawnsOf(SEED, FACE, cx, cy, cacheOf(fakeChunk)));
  }
  const sig = (seed: number, cx: number, cy: number) => JSON.stringify(spawnsOf(seed, FACE, cx, cy, fake).map(s => [s.kind, s.pts.map(v => v.toFixed(2))]));
  const chunks = Array.from({ length: 16 }, (_, k) => sig(SEED, BASE + k, BASE));
  assert.ok(new Set(chunks).size >= 12, `neighbouring chunks should mostly differ (${new Set(chunks).size}/16 distinct)`);
  let differ = 0;
  for (let k = 0; k < 16; k++) if (sig(SEED, BASE + k, BASE) !== sig(SEED + 1, BASE + k, BASE)) differ++;
  assert.ok(differ >= 12, `another seed should give other animals (${differ}/16 differ)`);
});

test('spawns on the real generator are deterministic too', () => {
  const real = cacheOf((f, x, y) => generateChunk(77, f, x, y)), again = cacheOf((f, x, y) => generateChunk(77, f, x, y));
  for (const [cx, cy] of [[60, 61], [61, 61]]) assert.deepEqual(spawnsOf(77, 2, cx, cy, real), spawnsOf(77, 2, cx, cy, again));
});

test('every kind turns up, lightly: a few groups per chunk at most', () => {
  const seen = new Set<Kind>();
  let groups = 0, n = 0;
  for (let y = 0; y < 14; y++) for (let x = 0; x < 14; x++) {
    const ss = spawnsOf(SEED, FACE, BASE + x, BASE + y, fake);
    groups += ss.length; n++;
    assert.ok(ss.length <= 9, `chunk holds ${ss.length} groups`);
    for (const s of ss) seen.add(s.kind);
  }
  for (const k of KINDS) assert.ok(seen.has(k), `no ${k} anywhere in 196 chunks`);
  assert.ok(groups / n < 5, `light population: ${(groups / n).toFixed(2)} groups per chunk`);
});

test('spawn points keep to their ground: grazers, deer, rabbits, lizards and perched birds on open land, ducks and swans on water', () => {
  let checked = 0;
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) for (const s of spawnsOf(SEED, FACE, BASE + x, BASE + y, fake)) {
    for (let m = 0; m < s.pts.length; m += 2) {
      const px = s.pts[m], py = s.pts[m + 1];
      if (REALM[s.kind] === 'water') assert.ok(terr.swimmable(FACE, px, py), `${s.kind} spawned off the water`);
      else if (REALM[s.kind] === 'ground' || PERCHED.has(s.kind)) {
        assert.ok(terr.walkable(FACE, px, py), `${s.kind} spawned on tile ${terr.tile(FACE, Math.floor(px), Math.floor(py))}`);
        const t = terr.tile(FACE, Math.floor(px), Math.floor(py));
        assert.ok(t !== Tile.Lava && t !== Tile.Cliff && t !== Tile.Mountain && t !== Tile.Sea && t !== Tile.Shallows && t !== Tile.River);
      }
      checked++;
    }
  }
  assert.ok(checked > 300, `checked ${checked} spawn points`);
});

// ---- the runtime ----------------------------------------------------------------------------------

/** Walk a view through the fake world: a long loop with turns, `ticks` frames of dt. */
function tour(w: Wildlife, ticks: number, dt: number, each: (v: View, t: number) => void, night = 0) {
  const c0 = center(BASE + 4, BASE + 4);
  for (let t = 0; t < ticks; t++) {
    const a = t * 0.0009, r = 40 + 25 * Math.sin(t * 0.0021);
    const v = view(c0.x + Math.cos(a) * r, c0.y + Math.sin(a) * r, -Math.sin(a + 0.4), Math.cos(a + 0.4));
    w.update(dt, v, night);
    each(v, t);
  }
}

test('over thousands of frames no ground animal stands or steps on water, lava, cliffs, mountains or steep ground; ducks stay on water', () => {
  const w = new Wildlife(SEED, fake);
  let samples = 0;
  const kinds = new Set<Kind>();
  tour(w, 6000, 1 / 20, (_, t) => {
    for (const a of w.pool) { if (!a.live) continue; checkGround(a, `frame ${t}`); samples++; kinds.add(a.kind); }
  });
  assert.ok(samples > 20000, `${samples} animal-frames checked`);
  for (const k of ['sheep', 'cow', 'deer', 'rabbit', 'duck', 'songbird'] as Kind[]) assert.ok(kinds.has(k), `the tour met no ${k}`);
});

test('hard caps hold with many chunks loaded, and the pool never grows (same objects reused)', () => {
  // Crowd the world: every chunk a town with lots of everything (the fake world is dense already).
  const w = new Wildlife(SEED, fake), objs = [...w.pool], size = w.pool.length;
  assert.equal(size, GROUND_MAX + AIR_MAX);
  let maxG = 0, maxA = 0, maxL = 0;
  tour(w, 4000, 1 / 15, () => {
    const s = w.stats;
    maxG = Math.max(maxG, s.ground); maxA = Math.max(maxA, s.air); maxL = Math.max(maxL, s.lizards);
    assert.ok(s.ground <= GROUND_MAX && s.air <= AIR_MAX && s.lizards <= LIZARD_MAX, JSON.stringify(s));
    assert.ok(s.repicks <= REPICK_MAX + 1, `walk choices per frame ${s.repicks}`);
    assert.equal(w.pool.length, size);
  });
  assert.ok(maxG >= 15, `the caps were approached (ground ${maxG}, air ${maxA}, lizards ${maxL})`);
  for (let k = 0; k < size; k++) assert.equal(w.pool[k], objs[k], 'pool slot replaced');
  assert.ok(w.groups.length < 400, `groups kept: ${w.groups.length} (far chunks are dropped)`);
});

test('animals off the camera are not updated (frozen where they were) and only the ones in view count as updated', () => {
  const w = new Wildlife(SEED, fake);
  const c = center(BASE + 4, BASE + 4);
  for (let t = 0; t < 400; t++) w.update(0.05, view(c.x, c.y, 1, 0), 0);
  const live = w.pool.filter(a => a.live);
  assert.ok(live.length > 5, `${live.length} awake`);
  // Turn round: what was in front is now behind and out of the view.
  const back = view(c.x, c.y, -1, 0);
  const off = live.filter(a => !w.inView(back, a.face, a.x, a.y));
  assert.ok(off.length > 0);
  const before = off.map(a => [a.x, a.y, a.state, a.t]);
  for (let t = 0; t < 200; t++) w.update(0.05, back, 0);
  off.forEach((a, k) => { if (a.live) assert.deepEqual([a.x, a.y, a.state, a.t], before[k], `${a.kind} moved off camera`); });
  const inView = w.pool.filter(a => a.live && w.inView(back, a.face, a.x, a.y)).length;
  assert.equal(w.stats.updated, inView);
  assert.equal(w.stats.culled, w.pool.filter(a => a.live).length - inView);
});

/** Find an awake group of `kind` near the tour start and the view that wakes it. */
function awakeOf(kind: Kind, night = 0) {
  for (let y = 0; y < 12; y++) for (let x = 0; x < 12; x++) {
    const s = spawnsOf(SEED, FACE, BASE + x, BASE + y, fake).find(q => q.kind === kind);
    if (!s) continue;
    const w = new Wildlife(SEED, fake);
    // Stand 18 tiles off, looking at it, until it is awake.
    const v = view(s.x - 18, s.y, 1, 0);
    for (let t = 0; t < 120; t++) w.update(0.05, v, night);
    const members = w.pool.filter(a => a.live && a.kind === kind && w.groups[a.g]?.spawn.id === s.id);
    if (members.length) return { w, s, members };
  }
  throw new Error(`no awake ${kind}`);
}

test('deer and rabbits bolt away when the party comes near', () => {
  for (const kind of ['deer', 'rabbit'] as Kind[]) {
    const { w, members } = awakeOf(kind);
    const a = members[0];
    const v = view(a.x - FLEE_R[kind] + 1.5, a.y, 1, 0);
    const d0 = Math.hypot(a.x - v.x, a.y - v.y);
    let fled = false;
    for (let t = 0; t < 60; t++) { w.update(0.05, v, 0); if (a.state === 'flee') fled = true; checkGround(a, 'fleeing'); }
    assert.ok(fled, `${kind} did not flee`);
    assert.ok(Math.hypot(a.x - v.x, a.y - v.y) > d0 + 0.5, `${kind} did not get away (${d0.toFixed(2)} -> ${Math.hypot(a.x - v.x, a.y - v.y).toFixed(2)})`);
  }
});

test('a perched flock takes off together when the party walks near, flies off and stays gone until the party leaves', () => {
  const { w, s, members } = awakeOf('songbird');
  const v = view(s.x - 3, s.y, 1, 0);
  w.update(0.05, v, 0);
  for (const a of members) assert.equal(a.state, 'fly');
  let maxAlt = 0;
  for (let t = 0; t < 140; t++) { w.update(0.05, v, 0); for (const a of members) if (a.live) maxAlt = Math.max(maxAlt, a.alt); }
  assert.ok(maxAlt > 3, `they climbed (${maxAlt.toFixed(1)} tiles)`);
  assert.ok(members.every(a => !a.live || a.kind !== 'songbird' || w.groups[a.g]?.spawn.id !== s.id), 'flown off and gone');
  for (let t = 0; t < 40; t++) w.update(0.05, v, 0);
  assert.ok(!w.pool.some(a => a.live && w.groups[a.g]?.spawn.id === s.id), 'they stay away while the party is here');
});

test('a lizard hides until the party is close, darts a short run over good ground, then hides again; none at night', () => {
  const { w, s, members } = awakeOf('lizard');
  const a = members[0];
  assert.equal(a.state, 'hidden');
  const x0 = a.x, y0 = a.y;
  const v = view(s.x - 4, s.y + 0.5, 1, 0);
  let darted = false;
  for (let t = 0; t < 80 && a.live; t++) { w.update(0.05, v, 0); if (a.state === 'dart') darted = true; checkGround(a, 'darting'); }
  assert.ok(darted, 'the lizard never darted');
  assert.ok(!a.live || a.state === 'hide', 'it hid again');
  if (!a.live) assert.ok(true); else assert.ok(Math.hypot(a.x - x0, a.y - y0) > 1);
  // At night the lizards stay in.
  const night = new Wildlife(SEED, fake);
  for (let t = 0; t < 120; t++) night.update(0.05, view(s.x - 18, s.y, 1, 0), 1);
  assert.equal(night.pool.filter(q => q.live && q.kind === 'lizard').length, 0);
  assert.equal(night.stats.lizards, 0);
});

test('night and day: fireflies and owls only at night, perched and passing birds only by day; grazers both', () => {
  const day = new Wildlife(SEED, fake), dark = new Wildlife(SEED, fake);
  const seen = { day: new Set<Kind>(), night: new Set<Kind>() };
  tour(day, 1500, 1 / 15, () => { for (const a of day.pool) if (a.live) seen.day.add(a.kind); }, 0);
  tour(dark, 1500, 1 / 15, () => { for (const a of dark.pool) if (a.live) seen.night.add(a.kind); }, 1);
  for (const k of ['firefly', 'owl'] as Kind[]) assert.ok(!seen.day.has(k), `${k} by day`);
  assert.ok(seen.night.has('firefly'), 'no fireflies at night');
  // Owls are rare: stand by one's home, by night it is out, by day it is not.
  const owl = awakeOf('owl', 1);
  assert.ok(owl.members.length > 0);
  const byDay = new Wildlife(SEED, fake);
  for (let t = 0; t < 120; t++) byDay.update(0.05, view(owl.s.x - 18, owl.s.y, 1, 0), 0);
  assert.equal(byDay.pool.filter(q => q.live && q.kind === 'owl').length, 0);
  for (const k of ['lizard', 'songbird', 'crow', 'gull', 'flyer'] as Kind[]) assert.ok(!seen.night.has(k), `${k} at night`);
  for (const k of ['sheep', 'deer', 'duck'] as Kind[]) assert.ok(seen.day.has(k) && seen.night.has(k), `${k} by day and night`);
});

test('ducks and swans swim, bob and dip but never leave the water', () => {
  const { w, members } = awakeOf('duck');
  const v = view(members[0].x - 12, members[0].y, 1, 0);
  let dipped = false, moved = false;
  const x0 = members.map(a => a.x);
  for (let t = 0; t < 2400; t++) {
    w.update(0.05, v, 0);
    for (const a of members) { if (!a.live) continue; checkGround(a, 'paddling'); if (a.state === 'dip') dipped = true; }
  }
  members.forEach((a, k) => { if (Math.abs(a.x - x0[k]) > 0.1) moved = true; });
  assert.ok(dipped, 'no duck dipped'); assert.ok(moved, 'no duck paddled');
});

// ---- no effect on the party or the save ------------------------------------------------------------

test('wildlife reads the terrain only: chunks are untouched by a long run', () => {
  const store = new Map<string, WildChunk>(), snap = new Map<string, string>();
  const src: ChunkSource = (f, x, y) => { const k = `${f}:${x}:${y}`; let c = store.get(k); if (!c) { c = fakeChunk(f, x, y); store.set(k, c); snap.set(k, Buffer.from(c.tiles as Uint8Array).toString('base64') + Buffer.from(c.alt as Uint8Array).toString('base64')); } return c; };
  const w = new Wildlife(SEED, src);
  tour(w, 1500, 1 / 15, () => {});
  for (const [k, c] of store) assert.equal(Buffer.from(c.tiles as Uint8Array).toString('base64') + Buffer.from(c.alt as Uint8Array).toString('base64'), snap.get(k));
});

test('wildlife never reaches the party footing, routes, fights or the save (source check)', () => {
  const world = readFileSync(new URL('../src/world.ts', import.meta.url), 'utf8');
  // The party's solid footprints, its routes and line of sight, and what is saved never mention wildlife.
  const body = (name: string) => { const i = world.indexOf(`private ${name}(`); assert.ok(i >= 0, name); return world.slice(i, world.indexOf('\n  }\n', i)); };
  for (const fn of ['nearFeet', 'reachable', 'updateRoad', 'explore']) assert.ok(!/wildlife|wildOf|this\.wild\b|Wildlife/.test(body(fn)), `${fn} mentions wildlife`);
  assert.ok(!/game\.(world!?\.)?wild/i.test(world) && !/\bg\.wild/.test(world), 'wildlife stored on the game (saved)');
  // It is ticked from the draw pass only.
  const calls = [...world.matchAll(/\.update\(dt, v, night\)/g)].length;
  assert.equal(calls, 1);
  assert.ok(body('drawWild').includes('wild.update('));
  // The module itself knows nothing of the game, combat, loot or quests.
  const mod = readFileSync(new URL('../src/bigworld/wildlife.ts', import.meta.url), 'utf8');
  for (const word of ['combat', 'loot', 'quest', 'save(', 'localStorage', 'game.']) assert.ok(!mod.includes(`import`) || !new RegExp(`from '[^']*${word.replace(/[.(]/g, '')}`).test(mod), word);
  assert.ok(!/from '\.\.\/(combat|treasure|quests|economy|party)/.test(mod));
});

test('the synthetic world really has every hazard (so the terrain tests mean something)', () => {
  const kinds = new Set<number>();
  for (let j = BASE * CHUNK; j < BASE * CHUNK + 96; j++) for (let i = BASE * CHUNK; i < BASE * CHUNK + 96; i++) kinds.add(terr.tile(FACE, i, j));
  for (const t of [Tile.Lava, Tile.Cliff, Tile.Mountain, Tile.Shallows, Tile.Sea, Tile.River, Tile.Road]) assert.ok(kinds.has(t), `no tile ${t}`);
  let steep = 0;
  for (let j = BASE * CHUNK + 1; j < BASE * CHUNK + 96; j++) for (let i = BASE * CHUNK + 1; i < BASE * CHUNK + 96; i++) if (terr.steep(FACE, i, j)) steep++;
  assert.ok(steep > 200, `${steep} steep tiles`);
  assert.ok(made > 0);
});
