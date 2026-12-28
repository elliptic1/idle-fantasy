// A tap on a landmark at sea takes the ship there (Todd 2026-12-22: "I tap on them to go there but it just
// says Heading for the water"): near ones answer taps, with a finger's room, and the ship goes alongside,
// finds the place, and then sails on with its voyage.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import { floats, alongside } from '../src/bigworld/pilot';
import { unknownName } from '../src/bigworld/known-names';
import { freshWorld } from '../src/bigworld/migrate';
import { generateChunk, type Poi } from '../src/bigworld/gen';
import { angle, RADIUS, tangent, walk, type V3 } from '../src/bigworld/sphere';
import { ISLE_ID, ISLE_NAME, isleOf } from '../src/monsters/isle';

const SEED = 7, tiles = (a: V3, b: V3) => angle(a, b) * RADIUS;
const noop = () => {};
const fakeCtx: unknown = new Proxy({}, {
  get: (_t, k) => k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }) : noop,
  set: () => true,
});
const g0 = globalThis as unknown as { document?: unknown; ImageData?: unknown };
g0.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => fakeCtx }) };
g0.ImageData ??= class { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} };

const found: Poi[] = [];
for (let face = 0; face < 6; face++) for (let cy = 5; cy < 125; cy += 17) for (let cx = 5; cx < 125; cx += 13)
  for (const q of generateChunk(SEED, face, cx, cy).pois) if (['marvel', 'wreck', 'island'].includes(q.kind)) found.push(q);
// Small isles are rare since the coasts were tidied (coast.ts); Mistveil Isle is in every world.
const isle = isleOf(SEED)!;
found.push({ id: ISLE_ID, kind: 'island', p: isle.p, name: ISLE_NAME, region: isle.region });

/** Under way 45 tiles off q, bound for a harbour the other way. */
async function atSea(q: Poi) {
  const { World } = await import('../src/world');
  let p: V3 | null = null, back: V3 = q.p;
  for (let k = 0; k < 8 && !p; k++) {
    const f = tangent(q.p, [Math.sin(k * 0.785), Math.cos(k * 0.785), 0.3]), a = walk(q.p, f, 45).p;
    if (floats(SEED, a)) { p = a; back = walk(q.p, f, 400).p; }
  }
  if (!p) return null;
  const g = E.newGame(0, SEED);
  g.world = freshWorld(SEED);
  Object.assign(g.world, { p, f: tangent(p, back), vehicles: { ship: 1 }, voyage: { from: { h: 'x', p: back }, to: { h: 'y', p: back }, name: 'Testport', route: [back, back] } });
  const toasts: string[] = [];
  const w = new World({ getContext: () => fakeCtx } as never, g, new Proxy({}, { get: (_t, k) => k === 'toast' ? (n: { title: string }) => toasts.push(n.title) : noop }) as never);
  const W = w as unknown as Record<string, any>;
  W.nextChest = W.nextEnemy = 1e9;
  return { g, w, W, toasts };
}

test('a tapped sea landmark: the ship goes alongside, finds it, and sails on with its voyage', async () => {
  for (const kind of ['marvel', 'wreck', 'island']) {
    let done = 0;
    for (const q of found.filter(x => x.kind === kind)) {
      if (done >= 2) break;
      const s = await atSea(q);
      if (!s) continue;
      const { g, w, W, toasts } = s;
      if (!g.world!.voyage) continue;
      w.update(0.1, 0);
      if (!alongside(SEED, g.world!.p, q.p)) continue;
      // The near landmark as drawn, small: a tap a finger's width off it still counts.
      W.marks = [{ lm: q, d: 30, box: { x: 88, y: 100, w: 4, h: 6 } }];
      W.tapBoxes = [];
      assert.equal(W.tapView(98, 108, 2), true);
      assert.equal(toasts.at(-1), `Sailing to ${unknownName(q.kind)}`);   // its name is learned on finding it
      let n = 0;
      for (; n < 1200 && !W.explorer.known(q.id) && !W.inside; n++) w.update(0.1, 0);
      // (A wreck is claimed by what the party does aboard it: here it only has to be gone into.)
      assert.ok(W.explorer.known(q.id) || q.kind === 'wreck' && W.inside?.plan.id === q.id, `${q.kind} ${q.name} found (${tiles(g.world!.p, q.p).toFixed(1)} tiles off)`);
      if (!W.inside) {
        for (let k = 0; k < 5; k++) w.update(0.1, 0);
        assert.equal(W.seaMark, null, 'the errand is done');
        const off = tiles(g.world!.p, q.p);
        for (let k = 0; k < 300; k++) w.update(0.1, 0);
        assert.ok(g.world!.voyage && (W.inside || tiles(g.world!.p, q.p) > off), 'and the voyage goes on');
      }
      done++;
    }
    assert.ok(done >= 1, `${kind}: tried one`);
  }
});

test('steering, or a tap on open water, takes the helm back from a tapped landmark', async () => {
  const q = found.find(x => x.kind === 'marvel')!, { g, w, W } = (await atSea(q))!;
  w.update(0.1, 0);
  w.headToward(q.p, q.name, false, { to: true, sea: q.id });
  assert.equal(W.seaMark.id, q.id);
  w.headToward(walk(g.world!.p, g.world!.f, 50).p, 'the water', false, {});
  assert.equal(W.seaMark, null);
});
