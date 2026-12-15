// Draw crash sim (2026-12-14, Todd: "image frozen but I still hear them walking"): world.update runs but
// world.draw throws every frame. Autopilot for MINS minutes per seed, drawing every DRAW frames; print
// the first throw from draw() (and update()) with its stack.  Run: SEEDS=1,2 MINS=10 npx tsx tools/draw-crash-sim.ts
import { newGame } from '../src/economy';
import { placesOf } from '../src/bigworld/places';

const stub: any = new Proxy(function () {}, {
  get: (_t, k) => k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(Math.max(4, w * h * 4)), width: w, height: h })
    : k === 'getTransform' ? () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 })
    : k === 'measureText' ? (t: string) => ({ width: String(t).length * 4, actualBoundingBoxAscent: 6, actualBoundingBoxDescent: 2 })
    : k === 'getImageData' ? (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(Math.max(4, w * h * 4)), width: w, height: h })
    : k === 'width' ? 390 : k === 'height' ? 844
    : k === Symbol.toPrimitive ? () => 0 : stub,
  apply: () => stub, set: () => true,
});
const g0 = globalThis as any;
g0.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => stub }) };
g0.ImageData ??= class { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} };
g0.DOMMatrix ??= class { a = 1; b = 0; c = 0; d = 1; e = 0; f = 0; };
g0.OffscreenCanvas ??= class { constructor(public width: number, public height: number) {} getContext() { return stub; } };
g0.Path2D ??= class { moveTo() {} lineTo() {} closePath() {} rect() {} arc() {} };
g0.devicePixelRatio = 3;

const seeds = (process.env.SEEDS ?? '7').split(',').map(Number);
const MINS = Number(process.env.MINS ?? 10), DRAW = Number(process.env.DRAW ?? 10), LEVEL = Number(process.env.LEVEL ?? 11), HZ = 20;
const { World } = await import('../src/world');
for (const seed of seeds) {
  const g = newGame(0, seed);
  for (const h of g.heroes) h.level = LEVEL;
  let depth = 0;
  const main: any = new Proxy(function () {}, { get: (_t, k) => k === 'save' ? () => { depth++; } : k === 'restore' ? () => { depth--; } : stub[k as any], set: () => true });
  const canvas = { width: 1080, height: 2404, clientWidth: 390, clientHeight: 844, getContext: () => main, getBoundingClientRect: () => ({ left: 0, top: 0, width: 390, height: 844 }) };
  const w = new World(canvas as never, g, new Proxy({}, { get: () => () => {} }) as never);
  const W = w as any; W.manualUntil = 0;
  if (process.env.LVL) { const { newQuality } = await import('../src/bigworld/quality'); W.perf = newQuality(Number(process.env.LVL)); }
  let clock = 0;
  const seen = new Set<string>();
  const towns = placesOf(seed).filter(q => q.kind === 'town' || q.kind === 'castle' || q.kind === 'port' || q.kind === 'dungeon');
  for (let f = 0; f < MINS * 60 * HZ; f++) {
    if (process.env.TOWNS && !W.inside && f % (HZ * 60) === HZ * 30) { const q = towns[(f / (HZ * 60)) | 0]; if (q) { W.jump(q.p, W.game.world.f); W.enterInterior({ id: q.id, kind: q.kind, name: q.name, region: q.region, p: q.p }); } }
    for (const [what, fn] of [['update', () => w.update(1 / HZ, 0)], ['draw', () => { if (f % DRAW === 0) { const d0 = depth; w.draw(); if (depth !== d0) { const key = 'depth' + (W.inside ? 'in' : 'out'); if (!seen.has(key)) { seen.add(key); console.log(`seed ${seed} t=${(f / HZ).toFixed(0)}s SAVE/RESTORE IMBALANCE ${depth - d0} ${W.inside ? 'inside ' + W.inside.plan.id : 'outside'} battle=${!!W.battle} chat=${!!W.chat} talk=${!!W.talk} boat=${!!W.boat} scout=${W.scout?.up} camp=${W.campScene?.shown} opening=${!!W.opening}`); } depth = d0; } if (process.env.TUNE) w.tuneFrame(Number(process.env.TUNE), clock); } clock += 1 / HZ; }]] as const) {
      try { fn(); } catch (e) {
        const key = what + (e as Error).message;
        if (seen.has(key)) continue;
        seen.add(key);
        console.log(`seed ${seed} t=${(f / HZ).toFixed(0)}s ${what} THROW ${W.inside ? 'inside ' + W.inside.plan.id : 'outside'}${W.boat ? ' boat' : ''}: ${(e as Error).stack?.split('\n').slice(0, 6).join('\n   ')}`);
      }
    }
  }
  console.log(`seed ${seed}: done, ${seen.size} distinct throws`);
}
process.exit(0);
