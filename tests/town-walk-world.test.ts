// GB-135b: a real town visit through World's own draw path: the leader, the companions and the
// townsfolk are drawn by the four-direction walker (front, side and back sprites all appear), not
// the old back-view-only avatar.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';

// Always midday here: the strollers on screen follow the hour, and the pilgrims (the one look the priest, sage and
// elder share) are home from 20:00 to 7:00, so by night nobody with that body was in view and this failed.
// Always the same day too: the town's layout changes daily, and on some days nobody with the shopkeeper's body is in view.
const RealDate = Date, noon = new RealDate(2026, 11, 20, 12).getTime() - RealDate.now();
globalThis.Date = class extends RealDate {
  constructor(...a: []) { super(...(a.length ? a : [RealDate.now() + noon]) as []); }
  static now() { return RealDate.now() + noon; }
} as DateConstructor;

const noop = () => {};
const drawn = new Set<unknown>();
let m = [1, 0, 0, 1, 0, 0];
const stack: number[][] = [];
const mul = (a: number[], b: number[]) => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
const api: Record<string, unknown> = {
  canvas: { width: 360, height: 640 },
  save: () => stack.push(m.slice()), restore: () => { m = stack.pop() ?? m; },
  translate: (x: number, y: number) => { m = mul(m, [1, 0, 0, 1, x, y]); },
  scale: (x: number, y: number) => { m = mul(m, [x, 0, 0, y, 0, 0]); },
  setTransform: (a: number, b: number, c: number, d: number, e: number, f: number) => { m = typeof a === 'number' ? [a, b, c, d, e, f] : [1, 0, 0, 1, 0, 0]; },
  resetTransform: () => { m = [1, 0, 0, 1, 0, 0]; },
  getTransform: () => ({ a: m[0], b: m[1], c: m[2], d: m[3], e: m[4], f: m[5] }),
  drawImage: (img: unknown) => { drawn.add(img); },
  createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
  measureText: () => ({ width: 10 }),
};
const fakeCtx: unknown = new Proxy(api, { get: (t, k: string) => k in t ? t[k] : noop, set: () => true });
const g0 = globalThis as unknown as { document?: unknown };
// sprites keep their pixels (Pix.canvas puts its ImageData), so each canvas object is one sprite
g0.document ??= { createElement: () => { const c: any = { width: 0, height: 0, getContext: () => new Proxy({ createImageData: (w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }), putImageData: (img: unknown) => { c.img = img; } }, { get: (t: any, k: string) => k in t ? t[k] : k === 'getTransform' ? () => ({ a: 1, b: 0, c: 0, d: 1 }) : k === 'measureText' ? () => ({ width: 10 }) : noop }) }; return c; } };
(globalThis as unknown as { ImageData?: unknown }).ImageData ??= class { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} };
const { World } = await import('../src/world');
const { walkerSprites, heroDress } = await import('../src/art');
const { NPC_LOOK } = await import('../src/townsfolk');
const { FACINGS } = await import('../src/walk-facing');
const signals = new Proxy({}, { get: () => noop }) as never;

test('a town visit draws everyone with directional sprites (heroes eight ways, townsfolk four)', () => {
  const g = E.newGame(0, 4242);
  for (const h of g.heroes) h.level = 40;
  const w = new World({ getContext: () => fakeCtx } as never, g, signals);
  const W = w as unknown as Record<string, any>;
  assert.ok(W.enterInterior({ id: 'town:testford', kind: 'town', name: 'Testford', region: 0, p: w.pos }), 'entered');
  const views = (job: number, dress?: never) => Object.fromEntries(FACINGS.map(f => [f, [2, 3].flatMap(r => { const s = walkerSprites(job, f, r, dress); return [...s.walk, ...s.idle].map(x => x.c); })]));
  const seenLead = new Set<string>();
  for (let i = 0; i < 600 && W.inside; i++) {
    const lead = views(g.heroes[0].job, heroDress(g, 0) as never);
    // the sprite cache is first-in first-out: build the townsfolk views before the frame draws, so
    // building them cannot evict the very sprites the frame just drew (eight hero facings fill it fast)
    const folk = i === 40 ? (W.inside.map.npcs as { role: keyof typeof NPC_LOOK }[]).map(n => ({ role: n.role, v: views(NPC_LOOK[n.role].job) })) : [];
    const villager = i === 40 ? views(NPC_LOOK.villager.job) : null;
    drawn.clear();
    w.update(1 / 20, 0);
    w.draw();
    for (const f of FACINGS) if (lead[f].some(c => drawn.has(c))) seenLead.add(f);
    if (i === 40) {
      // the townsfolk, standing about: drawn from the front (or turned to the party), never only from behind
      for (const { role, v } of folk) assert.ok(FACINGS.some(f => v[f].some(c => drawn.has(c))), `${role} is drawn by the directional renderer`);
      assert.ok(villager!.down.some(c => drawn.has(c)), 'townsfolk face the camera');
    }
  }
  assert.ok(seenLead.size >= 3, `the leader walks about the town facing several ways (${[...seenLead]})`);
  assert.ok([...seenLead].some(f => f !== 'up' && f !== 'up-left' && f !== 'up-right'), 'not only from behind');
});
