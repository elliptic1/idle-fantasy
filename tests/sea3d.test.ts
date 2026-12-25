// Sea landmarks (Todd 2026-12-21: "make all of the landmarks in the ocean look interesting, different and
// unique, and 3D"): every name the sea hands out has a sculpture of its own, built the same way each time,
// inside its raster, clear of an isle's own spot, and drawn only (no tile changes).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateChunk, seaStructure, tileAt, CHUNK, WATER, type Poi } from '../src/bigworld/gen';
import { SEA_FOOT, SEA_KEYS, seaKey, seaOnLand } from '../src/bigworld/sea3d';
import { WRECK_GAP } from '../src/bigworld/chestSites';
import { clearStructures, covers, LM_EXT, structTop, topOut } from '../src/bigworld/structures';
import { tileOf } from '../src/bigworld/sphere';

const SEED = 7;
/** Real sea places of the planet: a sparse sweep of its chunks until there are plenty. */
const found = (() => {
  const out: Poi[] = [];
  for (let face = 0; face < 6 && out.length < 60; face++) for (let cy = 5; cy < 125; cy += 17) for (let cx = 5; cx < 125; cx += 13) {
    for (const q of generateChunk(SEED, face, cx, cy).pois) if (q.kind === 'marvel' || q.kind === 'wreck' || q.kind === 'island') out.push(q);
  }
  return out;
})();
const at = found.find(q => q.kind === 'marvel')!;
const build = (key: string, id: string) => {
  const kind = seaOnLand(key) ? 'island' : key === 'lair' ? 'lair' : 'marvel';
  const region = key === 'lair' ? 0 : at.region, look = { id: `${id}:${key}`, kind, name: key, p: at.p, region } as Poi;
  return key === 'lair' ? null : seaStructure(SEED, look)!;
};
const shape = (s: { elems: { cx: number; cy: number; h: number; z0: number }[] }) => JSON.stringify(s.elems.map(e => [e.cx, e.cy, e.h, e.z0].map(v => +v.toFixed(3))));

test('every sea place in the world has a sculpture, and only drawn: the tiles under it stay as they were', () => {
  assert.ok(found.length > 10, `${found.length} sea places`);
  for (const q of found) {
    const t = tileOf(q.p), before = tileAt(SEED, t.face, t.i, t.j);
    assert.ok(seaKey(q, false), `${q.kind} "${q.name}" has one`);
    const s = seaStructure(SEED, q);
    assert.ok(s && s.elems.length >= 15 && s.top > 2, `${q.name} built`);
    assert.equal(tileAt(SEED, t.face, t.i, t.j), before);
    if (q.kind !== 'island') assert.ok(WATER[before], `${q.name} stands in water`);
  }
  assert.ok(CHUNK > 0);
});

test('each kind is its own shape, the same every time, and two of one kind differ', () => {
  const all = new Set<string>();
  for (const key of SEA_KEYS) {
    if (key === 'lair') continue;
    const a = build(key, 'qa:1'), b = build(key, 'qa:2'), k = shape(a);
    all.add(k);
    assert.notEqual(k, shape(b), `${key}: two of them differ`);
    for (const e of a.elems) {
      assert.ok([e.cx, e.cy, e.h, e.rh, e.z0].every(Number.isFinite) && e.h > e.z0, `${key}: a sound part`);
      assert.ok(Math.hypot(e.cx, e.cy) + e.bound < LM_EXT, `${key}: inside its raster`);
    }
    if (seaOnLand(key)) assert.ok(structTop(a, 0, 0, Infinity, true) < 0, `${key}: the isle's own spot is clear`);
    clearStructures();
    assert.equal(shape(build(key, 'qa:1')), k, `${key}: the same each time`);
  }
  assert.equal(all.size, SEA_KEYS.length - 1);
});

test('a post that touches the roof hanging over it is still there under the roof', () => {
  const s = build('Lantern Isle', 'qa:3');
  // Down through every layer at the pagoda's middle: each lower than the last, to the ground.
  const mid = s.elems.reduce((m, e) => e.h > m.h ? e : m), seen: number[] = [];
  let cap = Infinity;
  for (let k = 0; k < 40; k++) {
    const e = structTop(s, mid.cx, mid.cy, cap);
    if (e < 0) break;
    seen.push(topOut.abs);
    if (s.elems[e].z0 <= 0) break;
    cap = s.elems[e].base * 0.42 + s.elems[e].z0;
  }
  assert.ok(seen.length >= 6, `${seen.length} layers`);
  for (let k = 1; k < seen.length; k++) assert.ok(seen[k] < seen[k - 1] + 1e-9);
});

// Bigger, with stories in them (Todd 2026-12-24: "make all the landmarks castles towns bigger and better with
// more interesting details").
const looks = (key: string, n = 12) => Array.from({ length: n }, (_, k) => build(key, `big:${k}`));
const WRECK = /Gull$|Anchor|Sea Lantern|Promise|Dolphin|Widow/;

test('the ship can go round every one: its solid foot stays within SEA_FOOT, with nothing big hidden from the count', () => {
  for (const key of SEA_KEYS) {
    if (key === 'lair' || seaOnLand(key)) continue;
    for (const s of looks(key)) assert.ok(s.R > 3 && s.R <= SEA_FOOT, `${key}: foot ${s.R.toFixed(1)}`);
  }
});

test("a wreck leaves the ring free where its crate floats", () => {
  for (const key of SEA_KEYS.filter(k => WRECK.test(k) && !seaOnLand(k))) for (const [k, s] of looks(key).entries()) {
    // What is low enough to stand in a crate's way (foam is flat, a bowsprit passes over).
    const low = s.elems.filter(e => e.z0 < 1.2 && e.h + e.rh > 0.3);
    for (let i = 0; i < 180; i++) {
      const a = i / 90 * Math.PI, u = Math.cos(a) * WRECK_GAP, v = Math.sin(a) * WRECK_GAP;
      assert.ok(!low.some(e => covers(e, u, v, 0)), `${key} ${k}: clear at ${(i * 2)} degrees`);
    }
  }
});

test("an isle's spot has room to stand and walk round it", () => {
  for (const key of SEA_KEYS.filter(seaOnLand)) for (const [k, s] of looks(key).entries())
    for (const e of s.elems) if (e.z0 < 2) assert.ok(!covers(e, 0, 0, 1), `${key} ${k}: a tile clear round the spot`);
});

test('they stand taller than they did, tell different stories, and stay light enough to draw', () => {
  const tall: Record<string, number> = { 'Old Lighthouse': 17, 'Sunken Statue': 14, 'Glass Whirl': 13.5, 'Singing Reef': 12, 'Merry Anchor': 11, 'Grey Widow': 12, 'Bell Rock': 9 };
  for (const key of SEA_KEYS) {
    if (key === 'lair') continue;
    const all = looks(key);
    for (const s of all) {
      assert.ok(s.top > (tall[key] ?? 5.5), `${key}: ${s.top.toFixed(1)} high`);
      assert.ok(s.elems.length < 290, `${key}: ${s.elems.length} parts`);
    }
    // Not only other proportions: other things to find (their parts are made of other stuff).
    const kinds = new Set(all.map(s => JSON.stringify([...new Set(s.elems.map(e => `${e.shape}:${e.wall}:${e.pat}:${e.roof}`))].sort())));
    assert.ok(kinds.size >= 2, `${key}: ${kinds.size} stories`);
  }
});
