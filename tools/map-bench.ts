import { Explorer } from '../src/bigworld/explore';
import { GlobeTerrain } from '../src/bigworld/globe-terrain';
import { renderGlobe, centreGlobe, rotateGlobe, type GlobeView } from '../src/bigworld/mapview';
import { offset, planet } from '../src/bigworld/gen';
const SEED = 1337, pl = planet(SEED), terrain = new GlobeTerrain(SEED);
const ex = new Explorer(SEED, { p: pl.spawn, f: [0, 0, 1] } as never);
const noop = () => {};
const ctx: any = new Proxy({}, { get: (_t, k) => k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }) : k === 'measureText' ? () => ({ width: 10 }) : noop, set: () => true });
const W = 150, H = 330;
for (const zoom of (process.env.ZOOMS ?? '64,256,1024,4096').split(',').map(Number)) {
  const p = offset(pl.spawn, 600, 300), v: GlobeView = { c: p, u: [0, 0, 1], zoom, w: W, h: H }; centreGlobe(v, p);
  const img = ctx.createImageData(W, H);
  let t = 0; const scene = () => ({ explorer: ex, terrain, party: p, heading: [0, 0, 1] as any, pole: [0, 0, 1] as any, spawn: pl.spawn, markers: [], time: (t += 2), regions: [] });
  for (let i = 0; i < 6; i++) { renderGlobe(ctx, img, v, scene()); rotateGlobe(v, 1, 1); }   // warm: terrain cells, hydrology blocks
  const times: number[] = [], acc: any[] = [];
  for (let i = 0; i < 12; i++) { rotateGlobe(v, 1.5, 0.7); const t0 = performance.now(); renderGlobe(ctx, img, v, scene()); times.push(performance.now() - t0); acc.push({...(globalThis as any).PROF}); }
  times.sort((a, b) => a - b);
  console.log(JSON.stringify(Object.fromEntries(Object.keys(acc[0]).map(k => [k, Math.round(acc.reduce((a, x) => a + x[k], 0) / acc.length)]))));console.log('zoom', zoom, 'median ms', times[6].toFixed(1), 'max', times[11].toFixed(1));
}