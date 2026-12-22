// The ship keeps to the water (pilot.ts): the coarse sea chart shows no islands, the real tiles do.
import assert from 'node:assert/strict';
import test from 'node:test';
import { rescueParty } from '../src/bigworld/migrate';
import { clearRun, floats, pilot, refloat } from '../src/bigworld/pilot';
import { harbours, seaRoute, voyageOf, harbourAt } from '../src/bigworld/ports';
import { angle, RADIUS, tangent, walk, type V3 } from '../src/bigworld/sphere';

const seed = 77, tiles = (a: V3, b: V3) => angle(a, b) * RADIUS;
const f = (a: V3, b: V3) => tangent(a, [b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
const hs = harbours(seed), a = hs[1];
const b = hs.filter(h => h.sea === a.sea && tiles(harbourAt(seed, h).p, harbourAt(seed, a).p) > 8000)
  .sort((x, y) => tiles(harbourAt(seed, x).p, harbourAt(seed, a).p) - tiles(harbourAt(seed, y).p, harbourAt(seed, a).p))[0];
const route = seaRoute(seed, a, b)!;

test('a voyage is led round the land its route crosses', () => {
  assert.ok(!clearRun(seed, route[0], route[1]), 'the coarse route crosses land');
  let r = route.slice(), p = r.shift()!, hops = 0, led = 0;
  for (let n = 0; n < 400 && r.length > 1; n++) {
    const q = pilot(seed, p, r);
    if (!q) { hops++; const g = refloat(seed, p, r, true); if (!g) break; p = g.p; r = g.route; continue; }
    if (q !== r) led++;
    r = q;
    for (let left = 100; left > 0 && r.length > 1;) {
      const d = tiles(p, r[0]);
      if (d < 1) { p = r.shift()!; continue; }
      p = walk(p, f(p, r[0]), Math.min(4, d)).p; left -= Math.min(4, d);
      if (tiles(p, r[0]) > 4 && r.length > 2) assert.ok(floats(seed, p), 'afloat');
    }
  }
  assert.ok(led > 3, `led round land (${led})`);
  assert.ok(hops <= 6, `few hops over land (${hops})`);
});

test('a save with the ship ashore mid-voyage comes back on the water; one afloat or at its dock stays', () => {
  let ashore: V3 | null = null, k = 0;
  for (; k < route.length - 2 && !ashore; k++) for (let t = 40; t < tiles(route[k], route[k + 1]); t += 20) { const q = walk(route[k], f(route[k], route[k + 1]), t).p; if (!floats(seed, q)) { ashore = q; break; } }
  assert.ok(ashore);
  const voyage = { ...voyageOf(seed, { sail: true, board: a, land: b, route, moved: false }), route: route.slice(k) };
  const w = { p: ashore, f: f(ashore, voyage.route[0]), voyage } as never as Parameters<typeof rescueParty>[1] & { p: V3 };
  assert.ok(rescueParty(seed, w, true));
  assert.ok(floats(seed, w.p));
  assert.ok(w.voyage && w.voyage.route.length, 'the voyage goes on');
  assert.equal(rescueParty(seed, w, true), false);
  w.p = harbourAt(seed, a).p;
  assert.equal(rescueParty(seed, w, true), false);
});
