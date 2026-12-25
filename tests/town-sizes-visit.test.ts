// A whole visit, by itself, to a hamlet, a town, a city and a port city of the bigger kind (town-gen.ts): the party
// walks its stops, finds some spots, regroups at the gate and leaves inside the visit's time. (Nothing hangs on a
// stop the world has no scene for, and the leader's route never fails across 64 x 68 tiles.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import { planInterior, type TownTier } from '../src/bigworld/interior';
import { TOWN_SIZE, townTier } from '../src/bigworld/town-gen';

const noop = () => {};
const fakeCtx: unknown = new Proxy({}, {
  get: (_t, k) => k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }) : k === 'measureText' ? () => ({ width: 10 }) : noop,
  set: () => true,
});
const g0 = globalThis as unknown as { document?: unknown };
g0.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => fakeCtx }) };
(globalThis as unknown as { ImageData?: unknown }).ImageData ??= class { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} };
const { World } = await import('../src/world');
const signals = new Proxy({}, { get: () => noop }) as never;
const SEED = 4242, DT = 1 / 20;

/** The first town id of a size in this world. */
function idOf(tier: TownTier, kind: 'town' | 'port') {
  for (let i = 0; i < 400; i++) { const id = `town:v${i}`; if (townTier(planInterior(SEED, { id, kind, name: 'T', region: 0 }, 3, 0)!) === tier) return id; }
  throw new Error(`no ${tier}`);
}

for (const [tier, kind] of [['hamlet', 'town'], ['town', 'town'], ['city', 'town'], ['city', 'port']] as const) {
  test(`a visit to a ${tier}${kind === 'port' ? ' with a harbour' : ''} runs by itself and ends at the gate`, () => {
    const g = E.newGame(0, SEED);
    for (const h of g.heroes) h.level = 40;
    const w = new World({ getContext: () => fakeCtx } as never, g, signals);
    const W = w as unknown as Record<string, any>;
    const id = idOf(tier, kind);
    assert.ok(W.enterInterior({ id, kind, name: 'Testford', region: 0, p: w.pos }), 'entered');
    const m = W.inside.map, cap = W.inside.visitMax;
    assert.deepEqual([m.w, m.h], TOWN_SIZE[tier]);
    let t = 0, regrouped = false, stops = 0, far = 0;
    const seen = new Set<number>();
    while (W.inside && t < cap + 60) {
      w.update(DT, 0);
      if (W.battle) W.battle = null;
      t += DT;
      const s = W.inside;
      if (!s) break;
      if (s.regroup) regrouped = true;
      if (!seen.has(s.stop)) { seen.add(s.stop); stops++; }
      far = Math.max(far, Math.abs(s.cell.x - m.start.x) + Math.abs(s.cell.y - m.start.y));
    }
    assert.equal(W.inside, null, `left after ${t.toFixed(0)} s (cap ${cap})`);
    assert.ok(t <= cap + 30, `no stop held the party: out after ${t.toFixed(0)} s of ${cap}`);
    assert.ok(regrouped, 'everyone met at the gate first');
    assert.ok(stops >= 4, `${stops} stops walked`);
    assert.ok(far >= (tier === 'hamlet' ? 8 : 14), `the leader got ${far} tiles from the gate`);
    assert.ok((g.world!.interiors[id].x ?? 0) > 0, 'spots were found');
  });
}
