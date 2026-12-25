// How long a castle's inside takes to build and to draw (castleFloor + renderFloor), in the browser: the first
// `n` intact castles of a seed, `reps` times each, medians. Run by tools/castle-bench.mjs. Uses only what every
// version of the game has, so the same page measures an older checkout.
import { castleOf, REGION_COUNT } from '../../src/bigworld/gen';
import { generateFloor, planInterior } from '../../src/bigworld/interior';
import { renderFloor } from '../../src/bigworld/interior-draw';

const q = new URLSearchParams(location.search);
const seed = Number(q.get('seed') ?? 4242), n = Number(q.get('n') ?? 12), reps = Number(q.get('reps') ?? 5);
const plans = [];
for (let id = 0; id < REGION_COUNT && plans.length < n; id++) {
  const cs = castleOf(seed, id);
  if (cs && !cs.ruined) plans.push(planInterior(seed, { id: `c:${id}`, kind: 'castle', name: cs.name, region: id }, 3, id % 10, cs)!);
}
// ?count: how many rectangles a floor takes (the drawing is nearly all fillRect).
let rects = 0, styles = 0;
if (q.has('count')) {
  const P = CanvasRenderingContext2D.prototype, fr = P.fillRect, d = Object.getOwnPropertyDescriptor(P, 'fillStyle')!;
  P.fillRect = function (...a) { rects++; return fr.apply(this, a); };
  Object.defineProperty(P, 'fillStyle', { get: d.get, set(v) { styles++; d.set!.call(this, v); }, configurable: true });
}
const gen: number[] = [], draw: number[] = [];
let tiles = 0;
for (let rep = 0; rep <= reps; rep++) for (const plan of plans) {
  const t0 = performance.now();
  const f = generateFloor(plan, 0);
  const t1 = performance.now();
  const art = renderFloor(f, plan.theme, 1, false);
  // Read one pixel back, so the browser really paints the floor now (it defers the work otherwise, and a small
  // floor would look free).
  art.getContext('2d')!.getImageData(0, 0, 1, 1);
  const t2 = performance.now();
  if (rep === 0) { tiles += f.w * f.h; continue; }   // the first pass warms up
  gen.push(t1 - t0); draw.push(t2 - t1);
}
const med = (a: number[]) => a.slice().sort((x, y) => x - y)[a.length >> 1], p90 = (a: number[]) => a.slice().sort((x, y) => x - y)[Math.floor(a.length * 0.9)];
const calls = q.has('count') ? `; ${Math.round(rects / (plans.length * (reps + 1)))} rectangles a floor` : '';
const info = `${plans.length} castles x${reps}, ${Math.round(tiles / plans.length)} tiles each: castleFloor median ${med(gen).toFixed(1)} ms (p90 ${p90(gen).toFixed(1)}), renderFloor median ${med(draw).toFixed(1)} ms (p90 ${p90(draw).toFixed(1)})${calls}`;
document.getElementById('o')!.textContent = info;
(window as unknown as { info: string }).info = info;
(window as unknown as { done: boolean }).done = true;
