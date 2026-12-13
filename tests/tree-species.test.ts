// Tree variety (2026-12-13): which species grows where (tree-species.ts), laid out with the props
// (flora.ts). Pure and deterministic: the same seed and tile give the same species every time.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { layoutProps, Prop, type FloraInput } from '../src/bigworld/flora';
import { Tile } from '../src/bigworld/gen';
import { ihash } from '../src/bigworld/noise';
import { ANCIENT_CLEAR, pickSpecies, SPECIES, SPECIES_LIST, speciesCode, speciesOfCode, type Species, type TreeSite } from '../src/bigworld/tree-species';
import { BIOMES } from '../src/palettes';

const PAL = { Sunpetal: 0, Briarwood: 1, Dunes: 2, Moonfen: 3, Rimecrest: 4, Ember: 5, Coral: 6, Skyspire: 7, Starfall: 8, Veil: 9 };
const site = (o: Partial<TreeSite>): TreeSite => ({
  seed: 4242, face: 2, i: 1000, j: 1000, pal: PAL.Sunpetal, tile: Tile.Ground, prop: 'tree', size: 2,
  water: 0, rock: 0, snow: 0, flowers: 0, gloom: 0, place: Infinity, ...o,
});
/** Species counts over a patch of tiles (big enough to cross many species patches). */
function census(o: Partial<TreeSite>, n = 120, seed = 4242) {
  const out = new Map<Species, number>();
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const sp = pickSpecies(site({ seed, i: 3000 + i * 3, j: 5000 + j * 3, ...o }));
    out.set(sp, (out.get(sp) ?? 0) + 1);
  }
  return out;
}
const share = (m: Map<Species, number>, ...sp: Species[]) => {
  let all = 0, some = 0;
  for (const [k, v] of m) { all += v; if (sp.includes(k)) some += v; }
  return some / all;
};

test('tree species: same seed and tile give the same species, different seeds differ somewhere', () => {
  let differ = 0;
  for (let k = 0; k < 400; k++) {
    const s = site({ i: 77 + k * 13, j: 900 + k * 7, pal: k % 10, water: k % 4, rock: k % 5, flowers: k % 2, gloom: (k % 3) / 2, size: k % 4 });
    assert.equal(pickSpecies(s), pickSpecies({ ...s }), 'deterministic');
    if (pickSpecies(s) !== pickSpecies({ ...s, seed: 7 })) differ++;
  }
  assert.ok(differ > 40, `the world seed matters (${differ})`);
});

test('tree species: codes round-trip', () => {
  for (const sp of SPECIES_LIST) assert.equal(speciesOfCode(speciesCode(sp)), sp);
  assert.equal(speciesOfCode(0), null);
  assert.equal(new Set(SPECIES_LIST).size, SPECIES_LIST.length);
  assert.ok(SPECIES_LIST.length < 255);
});

test('tree species: temperate Sunpetal grows oaks, maples, autumn maples, birches and blossom trees', () => {
  const m = census({ pal: PAL.Sunpetal });
  for (const sp of ['oak', 'maple', 'autumn', 'birch', 'blossom'] as Species[]) assert.ok((m.get(sp) ?? 0) > 100, `${sp}: ${m.get(sp)}`);
  assert.ok(share(m, 'oak', 'maple') > 0.3, 'mostly oak and maple');
  assert.ok(share(m, 'fir', 'spruce', 'palm', 'saguaro', 'twisted', 'dead') === 0, 'nothing out of place');
  // Flower meadows: more blossom trees.
  const f = census({ pal: PAL.Sunpetal, flowers: 3 });
  assert.ok(share(f, 'blossom') > share(m, 'blossom') * 1.8, `blossoms among flowers ${share(f, 'blossom')} vs ${share(m, 'blossom')}`);
});

test('tree species: Briarwood forest is mostly conifers with oaks, maples and birches', () => {
  const m = census({ pal: PAL.Briarwood });
  assert.ok(share(m, 'fir', 'spruce', 'pine') > 0.45, `conifers ${share(m, 'fir', 'spruce', 'pine')}`);
  for (const sp of ['fir', 'spruce', 'pine', 'oak', 'maple', 'birch', 'autumn'] as Species[]) assert.ok((m.get(sp) ?? 0) > 50, `${sp}: ${m.get(sp)}`);
});

test('tree species: hills and mountains grow pines, firs and spruce; snow grows snow-capped ones', () => {
  const hills = census({ pal: PAL.Skyspire });
  assert.ok(share(hills, 'pine', 'spruce') > 0.5, `hill conifers ${share(hills, 'pine', 'spruce')}`);
  const nearPeaks = census({ pal: PAL.Briarwood, rock: 6 });
  assert.ok(share(nearPeaks, 'fir', 'spruce', 'pine') > 0.85, `conifers by the mountains ${share(nearPeaks, 'fir', 'spruce', 'pine')}`);
  const sunHigh = census({ pal: PAL.Sunpetal, rock: 6 });
  assert.ok(share(sunHigh, 'pine', 'spruce') > 0.3, 'even Sunpetal grows pines below the peaks');
  const snow = census({ pal: PAL.Rimecrest });
  assert.equal(share(snow, 'snowfir', 'snowspruce'), 1, 'only snow-capped conifers in Rimecrest');
  assert.ok((snow.get('snowfir') ?? 0) > 1000 && (snow.get('snowspruce') ?? 0) > 1000);
  const snowEdge = census({ pal: PAL.Briarwood, snow: 3 });
  assert.equal(share(snowEdge, 'snowfir', 'snowspruce'), 1, 'trees beside snowfields are snow-capped');
});

test('tree species: willows by the water, palms on beaches and coasts', () => {
  const lake = census({ pal: PAL.Sunpetal, water: 5 });
  assert.ok(share(lake, 'willow') > 0.4, `willows by the water ${share(lake, 'willow')}`);
  assert.equal(census({ pal: PAL.Sunpetal }).get('willow') ?? 0, 0, 'no willows away from water');
  assert.equal(share(census({ pal: PAL.Sunpetal, prop: 'palm', tile: Tile.Sand, water: 4 }), 'palm'), 1, 'beach palms');
  assert.equal(share(census({ pal: PAL.Coral, water: 3 }), 'palm'), 1, 'coastal palms');
  assert.ok(share(census({ pal: PAL.Coral }), 'palm') > 0.6);
  assert.equal(share(census({ pal: PAL.Rimecrest, prop: 'palm', tile: Tile.Sand, water: 4 }), 'snowfir', 'snowspruce'), 1, 'no palms on a snowy shore');
});

test('tree species: swamps grow willows, cypress, mangroves and twisted trees', () => {
  const m = census({ pal: PAL.Moonfen, water: 1 });
  for (const sp of ['willow', 'cypress', 'mangrove', 'twisted'] as Species[]) assert.ok((m.get(sp) ?? 0) > 200, `${sp}: ${m.get(sp)}`);
  const edge = census({ pal: PAL.Moonfen, water: 6 });
  assert.ok(share(edge, 'mangrove') > 0.4, `mangroves at the water's edge ${share(edge, 'mangrove')}`);
});

test('tree species: deserts grow saguaros and joshua trees', () => {
  const m = census({ pal: PAL.Dunes });
  assert.ok(share(m, 'saguaro', 'joshua') > 0.9);
  assert.ok((m.get('saguaro') ?? 0) > 2000 && (m.get('joshua') ?? 0) > 2000);
  assert.ok(share(census({ pal: PAL.Dunes, prop: 'palm', tile: Tile.Sand }), 'saguaro', 'joshua') === 1, 'open dune sand: cacti, not palms');
  assert.ok(share(census({ pal: PAL.Dunes, prop: 'palm', tile: Tile.Sand, water: 3 }), 'palm') === 1, 'oasis palms');
});

test('tree species: dark places grow twisted and dead trees, more toward the door; never by a town', () => {
  const far = census({ pal: PAL.Sunpetal, gloom: 0, place: 30 });
  const mid = census({ pal: PAL.Sunpetal, gloom: 0.5, place: 8 });
  const door = census({ pal: PAL.Sunpetal, gloom: 1, place: 7 });
  const dark = (m: Map<Species, number>) => share(m, 'twisted', 'dead');
  assert.equal(dark(far), 0);
  assert.ok(dark(mid) > 0.3 && dark(door) > 0.75 && dark(door) > dark(mid), `${dark(mid)} ${dark(door)}`);
  assert.ok((door.get('twisted') ?? 0) > (door.get('dead') ?? 0) * 0.8 && (door.get('dead') ?? 0) > 500, 'both twisted and dead');
  // Right by a town or castle (TIDY_R) the trees stay tidy even if a dungeon is near too.
  assert.equal(dark(census({ pal: PAL.Sunpetal, gloom: 1, place: 3 })), 0);
  assert.equal(dark(census({ pal: PAL.Veil, place: 2 })), 0);
});

test('tree species: the ancient giant is rare, old growth only and keeps clear of places', () => {
  const old = census({ pal: PAL.Sunpetal, size: 3 }, 200);
  const n = old.get('ancient') ?? 0;
  assert.ok(n > 200 && n < 40000 * 0.04, `ancient giants ${n} of 40000 old trees`);
  assert.equal(census({ pal: PAL.Sunpetal, size: 2 }, 200).get('ancient') ?? 0, 0, 'only old growth');
  assert.equal(census({ pal: PAL.Sunpetal, size: 3, place: ANCIENT_CLEAR - 1 }, 200).get('ancient') ?? 0, 0, 'never near a place');
  assert.equal(census({ pal: PAL.Dunes, size: 3 }, 200).get('ancient') ?? 0, 0, 'not in the desert');
});

test('tree species: every biome has a typical mix, and its trees come from it or its neighbours', () => {
  for (const b of BIOMES) assert.ok(SPECIES[b.flora]?.length, b.name);
  for (let pal = 0; pal < BIOMES.length; pal++) {
    const m = census({ pal }, 60);
    assert.ok(m.size >= 1);
    if (pal !== PAL.Ember && pal !== PAL.Coral) assert.ok(m.size >= 2, `${BIOMES[pal].name} has variety: ${[...m.keys()]}`);
  }
});

test('tree species: groves cluster (neighbouring trees often share a species) but still mix', () => {
  let same = 0, n = 0;
  for (let j = 0; j < 80; j++) for (let i = 0; i < 80; i++) {
    const a = pickSpecies(site({ i: 4000 + i, j: 7000 + j })), b = pickSpecies(site({ i: 4001 + i, j: 7000 + j }));
    n++; if (a === b) same++;
  }
  const r = same / n;
  // Random picks with the plains' weights would match about a quarter of the time.
  assert.ok(r > 0.4 && r < 0.95, `neighbour agreement ${r.toFixed(2)}`);
});

const W = 140, H = 140;
function grid(seed: number, pal: number, paint?: (x: number, y: number) => number): FloraInput {
  const n = W * H;
  const tiles = new Uint8Array(n), face = new Uint8Array(n).fill(2), I = new Int32Array(n), J = new Int32Array(n), tid = new Uint32Array(n);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const k = y * W + x; I[k] = 6000 + x; J[k] = 3000 + y; tid[k] = ihash(seed, 6000 + x, 3000 + y);
    tiles[k] = paint ? paint(x, y) : Tile.Forest;
  }
  return { seed, w: W, h: H, tiles, face, i: I, j: J, palA: new Uint8Array(n).fill(pal), palB: new Uint8Array(n).fill(pal), mix: new Uint8Array(n), tid };
}

test('tree species: the layout writes a species for every tree and palm, and nothing else; props and sizes are unchanged', () => {
  const inp = grid(31, PAL.Sunpetal, (x, y) => (x - 70) ** 2 + (y - 70) ** 2 < 100 ? Tile.Shallows : x > 120 ? Tile.Mountain : Tile.Forest);
  inp.places = [{ x: 20, y: 20, dark: true }, { x: 120, y: 20, dark: false }];
  const props = new Uint8Array(W * H), sizes = new Uint8Array(W * H), spec = new Uint8Array(W * H);
  layoutProps(inp, props, sizes, spec);
  // The same layout without species: identical props and sizes (collision and pathing unchanged).
  const p0 = new Uint8Array(W * H), s0 = new Uint8Array(W * H);
  layoutProps(inp, p0, s0);
  assert.deepEqual(props, p0); assert.deepEqual(sizes, s0);
  let trees = 0;
  const seen = new Set<Species>();
  for (let k = 0; k < W * H; k++) {
    const isTree = props[k] === Prop.Tree || props[k] === Prop.Palm;
    assert.equal(spec[k] > 0, isTree, `cell ${k}`);
    if (isTree) { trees++; seen.add(speciesOfCode(spec[k])!); }
  }
  assert.ok(trees > 1000, `${trees} trees`);
  for (const sp of ['willow', 'twisted', 'oak', 'pine'] as Species[]) assert.ok(seen.has(sp), `${sp} in ${[...seen]}`);
  // Right at the dark place's door the woods are mostly twisted and dead (it is not a tidy town).
  let door = 0, gnarled = 0;
  for (let k = 0; k < W * H; k++) {
    const sp = speciesOfCode(spec[k]);
    if (!sp || Math.hypot(k % W + 0.5 - 20, Math.floor(k / W) + 0.5 - 20) > 5) continue;
    door++; if (sp === 'twisted' || sp === 'dead') gnarled++;
  }
  assert.ok(door > 5 && gnarled / door > 0.6, `by the dark door: ${gnarled}/${door} gnarled`);
  // Twisted trees only near the dark place.
  for (let k = 0; k < W * H; k++) if (speciesOfCode(spec[k]) === 'twisted') assert.ok(Math.hypot(k % W - 20, Math.floor(k / W) - 20) < 15);
  // Deterministic: a second layout is identical.
  const again = new Uint8Array(W * H); layoutProps(inp, new Uint8Array(W * H), new Uint8Array(W * H), again);
  assert.deepEqual(spec, again);
});

test('tree species: a tree keeps its species however the chart is cut', () => {
  // The same world tiles laid out in two charts offset by 16 tiles: trees well inside both agree.
  const a = grid(57, PAL.Briarwood), b = grid(57, PAL.Briarwood);
  for (let k = 0; k < W * H; k++) { b.i[k] = (a.i[k] as number) + 16; b.j[k] = (a.j[k] as number) + 16; (b.tid as Uint32Array)[k] = ihash(57, b.i[k] as number, b.j[k] as number); }
  const sa = new Uint8Array(W * H), sb = new Uint8Array(W * H), pa = new Uint8Array(W * H), pb = new Uint8Array(W * H);
  layoutProps(a, pa, new Uint8Array(W * H), sa); layoutProps(b, pb, new Uint8Array(W * H), sb);
  let n = 0;
  for (let y = 30; y < H - 30; y++) for (let x = 30; x < W - 30; x++) {
    const ka = y * W + x, kb = (y - 16) * W + (x - 16);
    if (pa[ka] !== pb[kb]) continue;   // the props' own thinning is checked in flora tests
    if (!sa[ka]) continue;
    assert.equal(sa[ka], sb[kb], `tile ${a.i[ka]},${a.j[ka]}`); n++;
  }
  assert.ok(n > 300, `${n} trees compared`);
});
