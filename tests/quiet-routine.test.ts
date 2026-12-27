// Todd: "I'm tired of reading the pool's refilled message." Routine things (collecting the away
// haul, passing a town, castle or shrine you already know) change the counters and float +XP / +G,
// but put up no text popup. A first discovery, or a shrine with news, still gets its words.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as E from '../src/economy';
import { campsOf } from '../src/bigworld/camps';

const noop = () => {};
const fakeCtx: unknown = new Proxy({}, {
  get: (_t, k) => k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }) : noop,
  set: () => true,
});
const g0 = globalThis as unknown as { document?: unknown };
g0.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => fakeCtx }) };
(globalThis as unknown as { ImageData?: unknown }).ImageData ??= class { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} };
const { World } = await import('../src/world');

function world(seed = 7) {
  const g = E.newGame(0, seed);
  const toasts: { title: string; detail: string }[] = [];
  const signals = new Proxy({}, { get: (_t, k) => k === 'toast' ? (n: { title: string; detail: string }) => toasts.push(n) : noop }) as never;
  const w = new World({ getContext: () => fakeCtx } as never, g, signals);
  const W = w as unknown as Record<string, any>;
  W.nextEnemy = 1e9; W.nextChest = 1e9;
  return { g, w, W, toasts };
}

const POIS = {
  town: (W: any) => W.chart.pois.find((p: { kind: string }) => p.kind === 'town'),
  shrine: (W: any) => ({ id: 'qa-shrine', kind: 'shrine', name: 'Quiet Shrine', region: 0, p: W.pos }),
  camp: (W: any, seed: number) => { const c = campsOf(seed).find(c => c.ring === 1)!; return { id: c.id, kind: 'camp', name: c.name, region: 0, p: c.p }; },
};
for (const kind of ['town', 'shrine', 'camp'] as const) {
  test(`a ${kind}: news the first time, no text popup on a routine revisit (rewards still paid)`, () => {
    const { g, W, toasts } = world();
    const q = POIS[kind](W, 7);
    assert.ok(q, `a ${kind}`);
    W.lastTownVisit = W.clock;   // no interior visit: just passing by
    const t0 = Date.now();
    W.discover(q, t0);
    assert.ok(toasts.length > 0, 'the first visit says something');
    const n = toasts.length, xp = g.xpTotal;
    g.hp = 0.5;
    W.discover(q, t0 + 31 * 60_000);   // past the 30 min window: the rest / prayer pays again
    assert.ok(g.xpTotal > xp || (g.hp ?? 1) === 1, 'the revisit still pays');
    const extra = toasts.slice(n);
    assert.ok(!extra.some(t => /^(Rested|Prayed) at /.test(t.title) && !/heard of/.test(t.detail)), JSON.stringify(extra));
    assert.ok(!extra.some(t => t.title === q.name), 'no name card either');
  });
}

test('collecting the away haul puts up no "Pools refilled" notice', () => {
  const src = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
  assert.ok(!/title: 'Pools refilled'/.test(src));
  // No XP total on the HUD any more (Todd 2026-12-27): the gold counter pulses instead.
  assert.match(src, /pulseStat\('gold'\)/, 'the gold counter pulses instead');
});
