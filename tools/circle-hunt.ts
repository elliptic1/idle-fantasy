// Usage: npx tsx tools/circle-hunt.ts <seedA-seedB> [secs=900] [level=20] [minTiles=250]
//   env SHIP=1 (the party has the ship; the town is on another landmass), TRACE_D=1 (distance left every 20 s),
//   RANGE=a,b (the decision log between a and b s), DUMP=1 LOOP=n (the log round the n-th loop), INFO=1 (landmasses only).
// Hunt for circling: many seeds, a far town as destination, headless; report 60 s windows walking >40 tiles
// with net < 25% of that (not in battle), and dump the decision log around the first one.
import * as E from '../src/economy';
import { angle, RADIUS } from '../src/bigworld/sphere';
import { DecideLog } from '../src/bigworld/decide-log';
import { placesOf } from '../src/bigworld/places';
import { unlock } from '../src/bigworld/vehicle-quests';
import { landOf, harbours } from '../src/bigworld/ports';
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
g0.DOMMatrix ??= class { a=1;b=0;c=0;d=1;e=0;f=0; };
g0.OffscreenCanvas ??= class { constructor(public width: number, public height: number) {} getContext() { return stub; } };
const { World } = await import('../src/world');
const seeds = (process.argv[2] ?? '1-8').split('-').map(Number), secs = +(process.argv[3] ?? 900), lv = +(process.argv[4] ?? 20), minD = +(process.argv[5] ?? 250);
for (let seed = seeds[0]; seed <= (seeds[1] ?? seeds[0]); seed++) {
  const g = E.newGame(0, seed);
  g.heroes.forEach(h => h.level = lv); g.totalKills = 50;
  const w = new World({ width: 0, height: 0, getContext: () => stub } as never, g, new Proxy({}, { get: () => noop }) as never);
  const W = w as any;
  W.dlog = new DecideLog(40000, () => Math.round(W.clock * 1000));
  if (process.env.SHIP) { unlock(g.world!.vehicles ??= { m: 1 } as any, 'ship'); }
  const home = landOf(seed, W.pos);
  const far = placesOf(seed).filter((q: any) => q.kind === 'town' && angle(q.p, W.pos) * RADIUS > minD && (!process.env.SHIP || landOf(seed, q.p) !== home)).sort((a: any, b: any) => angle(a.p, W.pos) - angle(b.p, W.pos));
  const t = far[+(process.env.PICK ?? 0)]; if (!t) { console.log('seed', seed, 'no far town'); continue; }
  if (process.env.INFO) { const hs = harbours(seed), ld = landOf(seed, t.p); console.log(`seed ${seed} party land ${home} (${hs.filter(h => h.land === home).length} harbours), dest ${t.name} land ${ld} (${hs.filter(h => h.land === ld).length} harbours), ${hs.length} in all`); if (process.env.INFO === '1') continue; }
  w.walkTo(t.id, t.name, t.p);
  const samples: any[] = []; let last = W.pos, walked = 0;
  for (let f = 0; f < 15 * secs; f++) {
    w.update(1 / 15, 0);
    const s = angle(last, W.pos) * RADIUS; if (s < 20) walked += s; last = W.pos;
    if (f % 75 === 0) samples.push({ p: W.pos, w: walked, t: W.clock, busy: !!(W.battle || W.inside || W.aboard || W.resting), d: angle(t.p, W.pos) * RADIUS });
  }
  const loops: number[] = [];
  for (let i = 0; i + 12 < samples.length; i++) { const a = samples[i], b = samples[i + 12]; if (samples.slice(i, i + 13).some(x => x.busy)) continue; const net = angle(a.p, b.p) * RADIUS, wk = b.w - a.w; if (wk > 40 && net < 0.25 * wk) { loops.push(a.t); i += 12; } }
  if (process.env.TRACE_D) console.log(samples.filter((_, i) => i % 4 === 0).map(x => `${x.t.toFixed(0)}:${x.d.toFixed(0)}${x.busy ? "b" : ""}`).join(" "));
  console.log(`seed ${seed} dest ${t.name} start ${samples[0].d.toFixed(0)} end ${samples.at(-1).d.toFixed(0)} walked ${walked.toFixed(0)} loops ${loops.length} at ${loops.map(x => x.toFixed(0)).join(',')}`);
  if (process.env.RANGE) { const [ra, rb] = process.env.RANGE.split(",").map(Number); for (const e of (W.dlog as DecideLog).entries()) if (e.t >= ra * 1000 && e.t <= rb * 1000) console.log("  " + (e.t / 1000).toFixed(1) + " " + e.at + " " + e.kind + " " + e.msg + (e.n > 1 ? " x" + e.n : "")); }
  if (loops.length && process.env.DUMP) {
    const a = loops[+(process.env.LOOP ?? 0)];
    for (const e of (W.dlog as DecideLog).entries()) if (e.t >= (a - 20) * 1000 && e.t <= (a + 70) * 1000) console.log('  ' + (e.t / 1000).toFixed(1) + ' ' + e.at + ' ' + e.kind + ' ' + e.msg + (e.n > 1 ? ' x' + e.n : ''));
  }
}
