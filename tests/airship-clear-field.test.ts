// Todd 2026-12-27: "The airship should only be able to land in a clear field and not in the forest. ...
// make sure it can't land on top of a bunch of rocks, or the side of a mountain slope, or in the water, or on
// lava". Trees and boulders are props on plain Ground tiles, and the landing looked at five tiles only, so
// most landings had trees or rocks in them. Judged here on the chart the map is drawn from.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Prop } from '../src/bigworld/flora';
import { BIOME, biomeAt, planet, Tile } from '../src/bigworld/gen';
import { homeOf, placesOf } from '../src/bigworld/places';
import { angle, RADIUS, tangent, walk, type V3 } from '../src/bigworld/sphere';
import { Chart } from '../src/bigworld/stream';
import { bestLanding, canLand, clearField, stopLanding, STOP_RANGE } from '../src/bigworld/airship';
import { offlineWalk } from '../src/bigworld/offline';
import { freshWorld } from '../src/bigworld/migrate';
import * as E from '../src/economy';

const SEED = 7, N = 48, ALL = { m: 1, canoe: 1, ship: 1, airship: 1 } as const;
const chart = new Chart(SEED, { size: N });
/** What is wrong with the ground within 5 tiles of p, as drawn. */
function trouble(p: V3): string[] {
  chart.rebuild(p);
  const c = chart.toChart(p)!, out = new Set<string>();
  let lo = Infinity, hi = -Infinity;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    if (Math.hypot(x - Math.floor(c.x), y - Math.floor(c.y)) > 5) continue;
    const k = y * N + x, t = chart.tiles[k];
    if (chart.props[k]) out.add(chart.props[k] === Prop.Rock ? 'rock' : 'tree');
    if (t !== Tile.Ground && t !== Tile.Flowers && t !== Tile.Snow) out.add(`tile ${t}`);
    lo = Math.min(lo, chart.alt[k] / 4); hi = Math.max(hi, chart.alt[k] / 4);
  }
  if (hi - lo > 1.5) out.add(`slope ${hi - lo}`);
  return [...out];
}
const places = placesOf(SEED), pl = planet(SEED);

test('every planned landing is a clear, level field: no trees, rocks, water, lava or slope', () => {
  for (const q of places.filter((_, i) => i % 41 === 3).slice(0, 8)) {
    const L = bestLanding(SEED, q.p, ALL);
    assert.ok(L, `somewhere to land for ${q.name}`);
    assert.deepEqual(trouble(L.p), [], `landing for ${q.name}`);
    assert.ok(canLand(SEED, L.p));
  }
});

test('a stop tapped over a wood sets down in a field near by, or not at all', () => {
  let landed = 0, looked = 0;
  for (const q of places) {
    if (looked === 6) break;
    const p = walk(q.p, tangent(q.p, [0.3, 0.2, 0.9]), 3000).p;
    if (biomeAt(SEED, p, pl.spawn, pl.seaLevel) !== BIOME.Forest) continue;
    looked++;
    const land = stopLanding(SEED, p);
    if (!land) continue;
    landed++;
    assert.deepEqual(trouble(land), []);
    assert.ok(canLand(SEED, land), 'and the check on the way down agrees');
    assert.ok(angle(land, p) * RADIUS < STOP_RANGE + 10);
  }
  assert.ok(landed >= 2, `${landed} of ${looked}`);
});

test('one thing in the way spoils a field: a tree, a rock, water, lava, a slope, or woods all round', () => {
  const land = bestLanding(SEED, homeOf(SEED).p, ALL)!.p;
  chart.rebuild(land);
  const c = chart.toChart(land)!, k = (Math.floor(c.y) + 3) * N + Math.floor(c.x) - 3;
  const ok = () => clearField(chart, c.x, c.y);
  assert.ok(ok());
  const spoil = (a: Uint8Array, v: number, what: string) => { const was = a[k]; a[k] = v; assert.ok(!ok(), what); a[k] = was; assert.ok(ok()); };
  spoil(chart.props, Prop.Tree, 'a tree');
  spoil(chart.props, Prop.Rock, 'a rock');
  for (const t of [Tile.Forest, Tile.Mountain, Tile.Cliff, Tile.Shallows, Tile.Sea, Tile.River, Tile.Marsh, Tile.Lava, Tile.Wall]) spoil(chart.tiles, t, `tile ${t}`);
  spoil(chart.alt, chart.alt[k] + 12, 'a slope');
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (Math.hypot(x - Math.floor(c.x), y - Math.floor(c.y)) > 6) chart.props[y * N + x] = Prop.Tree;
  assert.ok(!ok(), 'a gap in a wood');
});

test('offline: a flight saved with its landing in a wood sets down in a field instead', () => {
  const g = E.newGame(0, SEED), w = g.world = freshWorld(SEED);
  const near = bestLanding(SEED, w.p, ALL)!.p;
  let bad = near;
  for (let r = 5; canLand(SEED, bad); r += 5) bad = walk(near, w.f, r).p;
  w.vehicles = { ...ALL };
  w.p = walk(bad, w.f, -200).p;
  w.flight = { to: bad, name: 'Wood', land: bad, route: [bad] };
  w.dest = { id: 'x', name: 'Wood', p: bad };
  offlineWalk(g, 600, 1e12, Infinity, { coarse: true });
  assert.ok(w.airship, 'landed');
  assert.deepEqual(trouble(w.airship.p), []);
  assert.ok(angle(w.airship.p, bad) * RADIUS < STOP_RANGE + 10, 'close by');
});
