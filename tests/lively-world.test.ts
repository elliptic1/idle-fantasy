// The lively overworld (Todd 2026-12-13): wildflowers in patches on grass, working farms by the towns,
// folk who walk, work, chat and turn to the party. These tests hold the rules: flowers never on water,
// lava, rock, roads, under trees, in towns or on farms; farms never overlap roads, water, places or each
// other; the same seed always gives the same flowers and farms (wherever the chart is centred, in
// whatever order the towns are met); folk stay within their leash, stop and face the party when it
// comes close or taps them, chat in pairs, and freeze far from the party.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BIOME, BLOCKED, CHUNK, CHUNKS_PER_FACE, generateChunk, planet, Tile, WATER, type Chunk, type Poi } from '../src/bigworld/gen';
import { Chart } from '../src/bigworld/stream';
import { angle, RADIUS, tileOf, walk, tangent, type V3 } from '../src/bigworld/sphere';
import { canGrow, FLOWER_DENSITY, layoutFlowers, MAX_FLOWERS } from '../src/bigworld/ambient/flowers';
import { chunkSampler, farmBox, farmPoint, farmRing, farmsOf, FARMS_AT, inFarm, PLACE_CLEAR, type Farm } from '../src/bigworld/ambient/farms';
import { Ambient } from '../src/bigworld/ambient/layer';
import { ACTIVE, GREET_R } from '../src/bigworld/ambient/npcBehavior';
import { pot, RoadFolk, stopForTalk, WANDER, type Place } from '../src/bigworld/roadfolk';

const SEEDS = [4242, 7];
const tiles = (a: V3, b: V3) => angle(a, b) * RADIUS;

const chunkCache = new Map<string, Chunk>();
const chunkOf = (seed: number) => (face: number, cx: number, cy: number) => {
  const k = `${seed}:${face}:${cx}:${cy}`;
  let c = chunkCache.get(k);
  if (!c) { c = generateChunk(seed, face, cx, cy); chunkCache.set(k, c); }
  return c;
};

/** Towns and ports in the chunks round the spawn (as the game meets them: chunk places). */
function townsNear(seed: number, r = 3): Poi[] {
  const pl = planet(seed), t = tileOf(pl.spawn), cx = Math.floor(t.i / CHUNK), cy = Math.floor(t.j / CHUNK), out: Poi[] = [];
  for (let y = cy - r; y <= cy + r; y++) for (let x = cx - r; x <= cx + r; x++) {
    if (x < 0 || y < 0 || x >= CHUNKS_PER_FACE || y >= CHUNKS_PER_FACE) continue;
    for (const q of chunkOf(seed)(t.face, x, y).pois) if (q.kind === 'town' || q.kind === 'port') out.push(q);
  }
  return out;
}

/** A chart over the ground near a town, built at once. */
function chartAt(seed: number, p: V3) {
  const c = new Chart(seed, { props: true });
  c.rebuild(p);
  return c;
}

// ---- wildflowers ----------------------------------------------------------------------------------

test('flowers grow only on open grass: never on water, lava, rock, roads, under trees, in towns or on farms', () => {
  let total = 0;
  for (const seed of SEEDS) for (const town of townsNear(seed).slice(0, 2)) {
    const chart = chartAt(seed, town.p), amb = new Ambient(seed);
    amb.sync(chart);
    const lay = amb.flowerLayout!, n = chart.n;
    total += lay.count;
    assert.ok(lay.count <= MAX_FLOWERS);
    for (let q = 0; q < lay.count; q++) {
      const x = Math.floor(lay.x[q]), y = Math.floor(lay.y[q]), k = y * n + x;
      const t = chart.tiles[k];
      assert.ok(t === Tile.Ground || t === Tile.Flowers, `flower on tile ${t}`);
      assert.ok(!BLOCKED[t] && !WATER[t]);
      assert.equal(chart.props[k], 0, 'not under a tree or rock');
      assert.equal(chart.path[k], 0, 'not on the road');
      assert.ok(FLOWER_DENSITY[chart.palA[k]] > 0, 'not in the desert or the lava fields');
      assert.notEqual(chart.palA[k], BIOME.Lava);
      for (const o of [-1, 1, -n, n]) assert.ok(!WATER[chart.tiles[k + o]] && chart.tiles[k + o] !== Tile.Lava && chart.tiles[k + o] !== Tile.Road, 'not on a bank or a road edge');
      for (const poi of chart.pois) if (poi.kind === 'town' || poi.kind === 'port') assert.ok(Math.hypot(lay.x[q] - poi.cx, lay.y[q] - poi.cy) > 5, 'not in a town');
    }
    // Not on a farm (its box and a tile round it), in the farm's own field coordinates.
    for (const f of amb.farms) {
      const o = chart.toChart(f.c)!, u = chart.toChart(farmPoint(f, 1, 0))!, v = chart.toChart(farmPoint(f, 0, 1))!;
      const ux = u.x - o.x, uy = u.y - o.y, vx = v.x - o.x, vy = v.y - o.y, det = ux * vy - uy * vx, bx = farmBox(f, 0.9);
      for (let q = 0; q < lay.count; q++) {
        const dx = lay.x[q] - o.x, dy = lay.y[q] - o.y, a = (dx * vy - dy * vx) / det, b = (ux * dy - uy * dx) / det;
        assert.ok(a < bx.a0 || a > bx.a1 || b < bx.b0 || b > bx.b1, 'flower on a farm');
      }
    }
  }
  assert.ok(total > 50, `some flowers near the towns (${total})`);
});

test('flowers are patchy (meadows, not even speckle) and the same for a seed wherever the chart is centred', () => {
  const seed = SEEDS[0], town = townsNear(seed)[0];
  const a = chartAt(seed, town.p), b = chartAt(seed, walk(town.p, tangent(town.p, [0, 0, 1]), 23).p);
  const inp = (c: Chart) => ({ seed, n: c.n, tiles: c.tiles, palA: c.palA, tid: c.tid, cI: c.cI, cJ: c.cJ, alt: c.alt, path: c.path, props: c.props });
  const la = layoutFlowers(inp(a)), lb = layoutFlowers(inp(b)), la2 = layoutFlowers(inp(chartAt(seed, town.p)));
  assert.deepEqual([...la2.spr.slice(0, la2.count)], [...la.spr.slice(0, la.count)], 'same seed, same layout');
  assert.deepEqual([...la2.x.slice(0, la2.count)], [...la.x.slice(0, la.count)]);
  // World-anchored: cells over the same world tile (same tid) carry the same clumps in both charts.
  const byTid = (c: Chart, l: ReturnType<typeof layoutFlowers>) => {
    const m = new Map<number, string>();
    for (let k = 0; k < c.n * c.n; k++) {
      const x = k % c.n, y = (k - x) / c.n;
      if (x < 3 || y < 3 || x > c.n - 4 || y > c.n - 4) continue;
      m.set(c.tid[k], [...l.spr.slice(l.start[k], l.start[k + 1])].join(','));
    }
    return m;
  };
  const ma = byTid(a, la), mb = byTid(b, lb);
  let shared = 0, same = 0;
  for (const [tid, v] of ma) if (mb.has(tid)) { shared++; if (mb.get(tid) === v) same++; }
  assert.ok(shared > 5000, `charts overlap (${shared})`);
  assert.ok(same / shared > 0.995, `same flowers on the same ground (${same}/${shared})`);
  // Patchy: a grass cell next to a flowery cell is far likelier to have flowers than grass at large.
  const c = a, l = la, n = c.n;
  let grass = 0, flowery = 0, nb = 0, nbFlowery = 0;
  const has = (k: number) => l.start[k + 1] > l.start[k];
  for (let y = 2; y < n - 2; y++) for (let x = 2; x < n - 2; x++) {
    const k = y * n + x;
    if (!canGrow(inp(c), x, y)) continue;
    grass++; if (has(k)) flowery++;
    if (has(k - 1)) { nb++; if (has(k)) nbFlowery++; }
  }
  if (flowery > 30) {
    const base = flowery / grass, cond = nbFlowery / Math.max(1, nb);
    assert.ok(base < 0.6, `not everywhere (${base.toFixed(2)})`);
    assert.ok(cond > base * 1.4, `clustered: ${cond.toFixed(2)} next to flowers vs ${base.toFixed(2)} overall`);
  }
});

// ---- farms ----------------------------------------------------------------------------------------

/** Places (every kind) near a town, from its 3 x 3 chunks, as the Ambient gathers them. */
function placesNear(seed: number, town: Poi): Poi[] {
  const t = tileOf(town.p), cx = Math.floor(t.i / CHUNK), cy = Math.floor(t.j / CHUNK), out: Poi[] = [];
  for (let y = cy - 1; y <= cy + 1; y++) for (let x = cx - 1; x <= cx + 1; x++) {
    if (x < 0 || y < 0 || x >= CHUNKS_PER_FACE || y >= CHUNKS_PER_FACE) continue;
    out.push(...chunkOf(seed)(t.face, x, y).pois);
  }
  return out;
}

test('farms sit on flat open ground by the towns: no roads, water, rock, places or other farms under them', () => {
  let farms = 0;
  for (const seed of SEEDS) {
    const sample = chunkSampler(chunkOf(seed));
    const amb = new Ambient(seed), all: Farm[] = [];
    for (const town of townsNear(seed)) {
      const fs = amb.farmsOf(town);
      const others = placesNear(seed, town).filter(o => o.id < town.id && FARMS_AT[o.kind]).flatMap(o => amb.farmsOf(o));
      assert.deepEqual(farmsOf(seed, town, sample, placesNear(seed, town), others).map(f => f.id), fs.map(f => f.id), 'pure placement agrees');
      for (const f of fs) {
        farms++;
        // Near its town: 8-13 tiles out (from a walled town's walls: farmRing).
        const ring = farmRing(seed, town);
        assert.ok(tiles(f.c, ring.c) - ring.r0 >= 7.9 && tiles(f.c, ring.c) - ring.r0 <= 13.1, 'near its town');
        const bx = farmBox(f, 1);
        for (let b = bx.b0; b <= bx.b1; b += 0.5) for (let a = bx.a0; a <= bx.a1; a += 0.5) {
          const g = sample(farmPoint(f, a, b))!;
          assert.ok(g.tile === Tile.Ground || g.tile === Tile.Flowers || g.tile === Tile.Forest, `farm on tile ${g.tile}`);
        }
        for (const q of placesNear(seed, town)) assert.ok(tiles(q.p, f.c) >= PLACE_CLEAR, `clear of ${q.kind}`);
        for (const o of all) {
          if (o.id === f.id) continue;
          // No overlap: no corner of one farm's box lies in the other's.
          const ob = farmBox(o, 0.5);
          for (const [a, b] of [[ob.a0, ob.b0], [ob.a1, ob.b0], [ob.a0, ob.b1], [ob.a1, ob.b1], [0, 0]]) assert.ok(!inFarm(f, farmPoint(o, a, b), 0.5), `${f.id} overlaps ${o.id}`);
        }
        all.push(f);
      }
    }
  }
  assert.ok(farms >= 2, `farms were placed (${farms})`);
});

test('farms are the same for a seed whatever order the towns are met in', () => {
  const seed = SEEDS[0], towns = townsNear(seed);
  const a = new Ambient(seed), b = new Ambient(seed);
  const fa = towns.map(t => a.farmsOf(t));
  const fb = [...towns].reverse().map(t => b.farmsOf(t)).reverse();
  const key = (fs: Farm[][]) => fs.map(list => list.map(f => `${f.id}@${f.c.map(v => v.toFixed(9)).join(',')}:${f.w}x${f.d}:${f.plots.join('/')}`));
  assert.deepEqual(key(fb), key(fa));
  assert.ok(fa.flat().every(f => f.plots.length >= 2 && f.w >= 5 && f.d >= 4));
});

test('a farm clears trees and rocks off its ground on the chart, and its barn is solid', () => {
  for (const seed of SEEDS) for (const town of townsNear(seed).slice(0, 3)) {
    const chart = chartAt(seed, town.p), amb = new Ambient(seed);
    amb.sync(chart);
    for (const f of amb.farms) {
      const c = chart.toChart(f.c)!;
      for (let b = -f.d / 2; b <= f.d / 2; b += 0.5) for (let a = -f.w / 2; a <= f.w / 2; a += 0.5) {
        const q = chart.toChart(farmPoint(f, a, b))!, k = Math.floor(q.y) * chart.n + Math.floor(q.x);
        assert.equal(chart.props[k], 0, 'no tree in the field');
      }
      const out: { x: number; y: number; r: number }[] = [];
      amb.feet(c, 30, out);
      assert.ok(out.length >= 1, 'the barn is a footprint');
    }
  }
});

// ---- folk ---------------------------------------------------------------------------------------

const base: V3 = (() => { const v = [0.3, 0.5, 0.8], m = Math.hypot(...v); return v.map(x => x / m) as V3; })();
const east = tangent(base, [0.8, -0.48, 0]);
const at = (t: number, side = 0): V3 => { const p = walk(base, east, t).p; return side ? walk(p, tangent(p, [0, 0, 1]), side).p : p; };
const town: Place = { id: 'town-lively', kind: 'town', p: at(0) };
const open = () => false;

/** Folk with a farmer (leash 1) and two gossips a step apart, as the Ambient adds them. */
function lively(seed = 5) {
  const farm = at(9), g0 = at(-6), g1 = at(-6, 1.3);
  return new RoadFolk(seed, () => [
    { id: 'farm#farmer', n: 101, home: farm, leash: 1, role: 'farmer', kind: 'farmer' },
    { id: 'town#gossip0', n: 202, home: g0, leash: 1.6, role: 'gossip' },
    { id: 'town#gossip1', n: 303, home: g1, leash: 1.6, role: 'gossip' },
  ]);
}
const run = (f: RoadFolk, p: V3, secs: number, blocked: (p: V3) => boolean = open, each?: () => void) => { for (let t = 0; t < secs; t += 0.1) { f.update(p, [town], 0.1, blocked); each?.(); } };

test('folk work, carry, chat and walk, and never leave their leash', () => {
  const folk = lively();
  run(folk, at(0, 12), 1);
  const farmer = folk.get('farm#farmer')!, g0 = folk.get('town#gossip0')!, g1 = folk.get('town#gossip1')!;
  assert.equal(farmer.spec.kind, 'farmer');
  assert.match(farmer.name, / the Farmer$/);
  const seen = new Set<string>();
  let chats = 0, far = 0, farG = 0, walked = 0, prev = farmer.p;
  run(folk, at(0, 12), 600, open, () => {
    for (const f of folk.folk.values()) { if (f.act) seen.add(f.act); if (f.carry) seen.add(f.carry); }
    if (g0.act === 'chat' && g1.act === 'chat' && g0.with === g1.id) chats++;
    far = Math.max(far, tiles(farmer.p, farmer.home));
    farG = Math.max(farG, tiles(g0.p, g0.home), tiles(g1.p, g1.home));
    walked += tiles(prev, farmer.p); prev = farmer.p;
  });
  assert.ok(seen.has('hoe'), `the farmer hoes (${[...seen]})`);
  assert.ok(seen.has('chat'), 'the gossips chat');
  assert.ok(chats > 20, `chat frames ${chats}`);
  assert.ok([...seen].some(s => s === 'sweep' || s === 'basket' || s === 'sack' || s === 'crate' || s === 'pray' || s === 'play'), `other work too (${[...seen]})`);
  assert.ok(walked > 1, `the farmer walks the rows (${walked.toFixed(1)})`);
  assert.ok(far <= 1 + 0.5 + 1e-6, `farmer within the leash (${far.toFixed(2)})`);
  assert.ok(farG <= 1.6 + 0.5 + 1e-6, `gossips within the leash (${farG.toFixed(2)})`);
  for (const f of folk.folk.values()) if (!f.role) assert.ok(tiles(f.p, f.home) <= WANDER + 0.5);
});

test('chatting folk face each other and take turns with speech bubbles', () => {
  const folk = lively();
  let faced = 0, bubbles = 0;
  run(folk, at(0, 12), 400, open, () => {
    const a = folk.get('town#gossip0')!, b = folk.get('town#gossip1')!;
    if (a.act === 'chat' && b.act === 'chat' && !a.to && !b.to) {
      assert.equal(a.look, b.p); assert.equal(b.look, a.p);
      assert.ok(tiles(a.p, b.p) < 4.6);
      faced++;
      if (a.emote?.t === 1.6 || b.emote?.t === 1.6) bubbles++;
    }
  });
  assert.ok(faced > 20, `they stood and talked (${faced})`);
  assert.ok(bubbles > 0, 'with bubbles');
});

test('folk stop and face the party when it comes close, and when tapped', () => {
  const folk = lively();
  run(folk, at(0, 12), 2);
  const f = folk.get('town#gossip0')!;
  // The party walks right up to them.
  const party = walk(f.p, east, 1.5).p;
  run(folk, party, 0.5);
  assert.equal(f.to, null, 'stopped');
  assert.equal(f.look, party, 'facing the party');
  assert.equal(f.act, 'greet');
  {
    // Held while the party stays near; it goes back to its life after the party leaves.
    run(folk, party, 5);
    assert.equal(f.look, party);
    assert.ok(tiles(party, f.p) < GREET_R);
    const away = at(0, 15);
    run(folk, away, 3);
    assert.notEqual(f.act, 'greet');
  }
  // A tap: stops a walk, drops the load, ends a chat, faces the party for a while.
  const g = folk.get('farm#farmer')!;
  g.to = walk(g.home, east, 0.8).p; g.carry = 'basket';
  stopForTalk(g, party);
  assert.equal(g.to, null); assert.equal(g.carry, null); assert.equal(g.look, party); assert.equal(g.act, 'greet');
  pot(5, g, 0.1, open);
  assert.equal(g.to, null, 'still stopped while talking');
});

test('folk far from the party are frozen; near ones stay on walkable ground', () => {
  const folk = lively();
  run(folk, at(0, 12), 2);
  // Party 28 tiles from the farmer's field but within LOAD of the town: loaded, frozen.
  const party = walk(at(9), tangent(at(9), [0, 0, 1]), ACTIVE + 2).p;
  run(folk, party, 0.5);
  const f = folk.get('farm#farmer');
  if (f) {
    const p0 = f.p, act0 = f.act, t0 = f.actT;
    run(folk, party, 20);
    assert.equal(f.p, p0, 'not moved');
    assert.equal(f.act, act0); assert.equal(f.actT, t0);
  }
  // Walls everywhere but home: nobody walks into them.
  const walls = new RoadFolk(5, () => [{ id: 'w#0', n: 77, home: at(-7), leash: 2, role: 'gossip' }]);
  const home = at(-7);
  run(walls, at(-7, 5), 60, p => tiles(p, home) > 0.05);
  const w = walls.get('w#0')!;
  assert.ok(tiles(w.p, home) <= 0.11);
});

test('folk without the extras live as before (tests elsewhere pin the homes)', () => {
  const folk = new RoadFolk(31);
  run(folk, at(3), 2);
  assert.deepEqual([...folk.folk.keys()].sort(), ['town-lively#0', 'town-lively#1']);
});
