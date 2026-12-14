// Talk sim (talk-zoom, 2026-12-13): walk the party on autopilot for MINS minutes per seed and list every
// person it came within 5 tiles of, and whether it stopped to talk (if not: the state at the closest
// approach). Run: SEEDS=7,4242 MINS=30 npx tsx tools/talk-sim.ts
import { newGame } from '../src/economy';
import { angle, RADIUS, type V3 } from '../src/bigworld/sphere';
import { talkedTo } from '../src/bigworld/npc-talk';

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

const seeds = (process.env.SEEDS ?? '7,4242,99').split(',').map(Number);
const MINS = Number(process.env.MINS ?? 8);
const { World } = await import('../src/world');
for (const seed of seeds) {
  const g = newGame(0, seed);
  const w = new World({ width: 0, height: 0, getContext: () => stub } as never, g, new Proxy({}, { get: () => () => {} }) as never);
  const W = w as any; W.manualUntil = 0;
  const near = new Map<string, { d: number; snap: string; talked: boolean; role?: string }>();
  const talks: string[] = [];
  let chatOn: string | null = null, frames = MINS * 60 * 20;
  const t0 = Date.now();
  for (let f = 0; f < frames; f++) {
    w.update(1 / 20, 0);
    if (W.chat && W.chat.id !== chatOn) { chatOn = W.chat.id; talks.push(`${(f / 20).toFixed(0)}s ${chatOn}`); }
    if (!W.chat) chatOn = null;
    for (const n of W.folk.folk.values()) {
      const d = angle(n.p, W.pos) * RADIUS;
      if (d > 5) continue;
      const r = near.get(n.id) ?? { d: 99, snap: '', talked: false, role: n.role };
      if (W.chat?.id === n.id) r.talked = true;
      if (d < r.d) {
        const l = W.local(n.p);
        r.d = d;
        r.snap = [`bear=${(Math.atan2(l.side, l.fwd) * 57.3).toFixed(0)}`, talkedTo(g, n.id) && !r.talked ? 'MET-BEFORE' : '', W.foeBusy ? "foeBusy" : "", W.dlog.latest()?.msg, W.treasure ? ("chest"+(W.treasure.tapped?"T":"")) : "", W.healGoal ? "heal" : "", W.campDetour ? "camp":"", W.battle ? 'battle' : '', W.hold ? 'hold' : '', W.pathHold ? 'climb' : '', W.travel ? 'travel' : '', W.chat ? `chat:${W.chat.id}` : '', W.npcUnreachable.has(n.id) ? 'unreach' : '', W.clock < W.manualUntil ? 'manual' : '', `why=${W.aimWhy}`, W.boat ? 'boat' : '', W.inside ? 'inside' : '', W.arrival ? 'arrival' : ''].filter(Boolean).join(' ');
      }
      near.set(n.id, r);
    }
  }
  console.log(`seed ${seed}: ${MINS} min in ${((Date.now() - t0) / 1000).toFixed(0)}s, talks ${talks.length}: ${talks.join(', ')}`);
  for (const [id, r] of near) if (!r.talked) console.log(`  PASSED ${id} role=${r.role ?? '-'} closest=${r.d.toFixed(1)} ${r.snap}`);
  console.log(`  talked-to near: ${[...near].filter(([, r]) => r.talked).length}, passed: ${[...near].filter(([, r]) => !r.talked).length}`);
}
process.exit(0);
