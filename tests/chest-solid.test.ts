// Todd (2026-12-12): "Sometimes after they open a treasure chest, they'll just walk right through it.
// Can you make them walk around it?" Opened chests stay on the ground as scenery (openChests.ts) but
// were never footprints, so the heroes walked through them. A chest waiting to be opened is solid
// (world.ts nearFeet, sidestep.ts CHEST_R) and the party still reaches one to open it. (Later the same
// day opened chests piled up and were made scenery that fades away, never solid: tests/open-chests.test.ts.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import { CHEST_R, HERO_R } from '../src/bigworld/sidestep';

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
g0.DOMMatrix ??= class { a: number; b: number; c: number; d: number; e: number; f: number; constructor(m: number[] = [1, 0, 0, 1, 0, 0]) { [this.a, this.b, this.c, this.d, this.e, this.f] = m; } };
g0.OffscreenCanvas ??= class { constructor(public width: number, public height: number) {} getContext() { return stub; } };
const { World } = await import('../src/world');

type P = { x: number; y: number };

/** Let the party roam for secs seconds, drawing every frame; report chests opened and feet inside a chest. */
function roam(seed: number, secs: number) {
  const g = E.newGame(0, seed);
  const w = new World({ width: 0, height: 0, getContext: () => stub } as never, g, new Proxy({}, { get: () => noop }) as never);
  const W = w as unknown as Record<string, any>;
  for (const q of W.chart.pois) if (q.kind === 'lair') W.lairBlock.set(q.id, 1e12);
  W.nextEnemy = 1e9;
  let insideOpened = 0, insideClosed = 0, minD = Infinity, near = 0;
  const openAt: number[] = [];
  for (let f = 0; f < 30 * secs; f++) {
    w.update(1 / 30, 0); w.draw();
    const feet = W.stepAt as P[];
    if (feet.length !== 4) continue;
    for (const c of (g.openChests ?? []) as { p: unknown }[]) {
      const cc = W.chart.toChart(c.p) as P | null;
      if (!cc) continue;
      for (const h of feet) {
        const d = Math.hypot(h.x - cc.x, h.y - cc.y);
        if (d < 4) near++;
        minD = Math.min(minD, d);
        if (d < CHEST_R + HERO_R - 1e-3) insideOpened++;   // (counted only: an opened chest is not solid any more)
      }
    }
    if (W.treasure) {
      const cc = W.chart.toChart(W.treasure.p) as P | null;
      if (cc) for (const h of feet) if (Math.hypot(h.x - cc.x, h.y - cc.y) < CHEST_R + HERO_R - 1e-3) insideClosed++;
    }
    const pc = W.chart.toChart(W.pos) as P | null;
    while (openAt.length < (g.openChests?.length ?? 0)) {
      const cc = W.chart.toChart(g.openChests![openAt.length].p) as P | null;
      openAt.push(cc && pc ? Math.hypot(cc.x - pc.x, cc.y - pc.y) : -1);
    }
  }
  return { opened: g.chests as number, insideOpened, insideClosed, minD, near, openAt };
}

test('chests: a waiting chest is solid: no hero walks through it, and the party still opens it from beside it', () => {
  let opened = 0;
  for (const seed of [4242, 1, 7]) {
    const r = roam(seed, 120);
    // Chests stand at places now (chestSites.ts, 2026-12-13), and since 2026-12-14 only at places that keep
    // treasure: two minutes may pass none on a seed, so the opening is counted over all three.
    opened += r.opened;
    assert.equal(r.insideClosed, 0, 'seed ' + seed + ': hero feet never inside a closed chest');
    for (const d of r.openAt) assert.ok(d < 0 || d > CHEST_R, 'seed ' + seed + ': opened from beside the chest, not inside it (' + d.toFixed(2) + ')');
  }
  assert.ok(opened >= 1, `the party opened chests (${opened})`);
});
