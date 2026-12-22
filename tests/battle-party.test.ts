// t373u (Todd, The Thorn Forest coast): during a sea fight the little party in its boat was still
// drawn behind the big battle party. The boat and its crew fade out while a fight is staged and
// fade back in afterward; interiors hide the little party during a fight.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';

const noop = () => {};
// A stand-in 2D context that accepts every call (gradients and patterns included).
const any: unknown = new Proxy(noop, { get: (_t, k) => k === Symbol.toPrimitive ? () => 0 : any, apply: () => any, set: () => true });
const fakeCtx: unknown = new Proxy({}, {
  get: (_t, k) => k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }) : k === 'measureText' ? () => ({ width: 10 }) : any,
  set: () => true,
});
const g0 = globalThis as unknown as { document?: unknown };
g0.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => fakeCtx }) };
(globalThis as unknown as { ImageData?: unknown }).ImageData ??= class { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} };
const { World } = await import('../src/world');
const signals = new Proxy({}, { get: () => noop }) as never;

test('at sea, the boat and its little crew fade out while a fight is staged and come back after it', () => {
  const g = E.newGame(0, 4242);
  g.heroes.forEach(h => { h.level = 20; });
  const w = new World({ getContext: () => fakeCtx } as never, g, signals) as unknown as Record<string, any>;
  w.nextEnemy = 1e9; w.nextChest = 1e9; g.hp = 1;
  const boats: number[] = [];
  // Record the boat draws (the sprites themselves need real image assets, not in Node).
  w.drawBoat = (_at: unknown, _bs: unknown, _hs: number, alpha: number) => { boats.push(alpha); };
  w.drawBattleStage = noop; // its sprites need real image assets too
  const frame = () => { w.boat = true; w.boatT = 1; w.update(1 / 30, 0); w.draw(); };
  // No fight to begin with (a wild one may be waiting at the start).
  const calm = () => { w.battle = null; w.enemy = null; w.nextEnemy = 1e9; };
  for (let f = 0; f < 40; f++) { calm(); frame(); }
  assert.ok(boats.length > 0 && boats.at(-1)! > 0.99, 'the boat is drawn at sea with no fight');
  // A fight: once the stage is in, no boat (and no little crew) at all.
  w.startBattle({ p: w.ahead(1.2, 0), look: { archetype: 3, hue: 200, size: 2, seed: 9 }, name: 'Great Brine Seahorse', boss: false, level: 0.5 });
  for (let f = 0; f < 60 && w.battle; f++) frame();
  assert.ok(w.battle, 'still fighting');
  assert.ok(w.stageK > 0.99, `stage in (${w.stageK})`);
  boats.length = 0;
  for (let f = 0; f < 5; f++) frame();
  assert.equal(boats.length, 0, 'no boat while the fight is staged');
  // After the fight the boat fades back in (no pop).
  boats.length = 0;
  for (let f = 0; f < 90; f++) { calm(); frame(); }
  assert.ok(boats.length > 3, 'boat back after the fight');
  // Rises steadily (a wild encounter can nudge the stage for a frame in this harness: small dips only).
  for (let k = 1; k < boats.length; k++) assert.ok(boats[k] >= boats[k - 1] - 0.1, `fades back in steadily: ${boats.slice(0, 30).map(b => b.toFixed(2)).join(' ')}`);
  assert.ok(boats[0] < 0.6, `starts faint (${boats[0].toFixed(2)})`);
  assert.ok(boats.at(-1)! > 0.99, 'fully back');
});
