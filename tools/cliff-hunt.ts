// Usage: npx tsx tools/cliff-hunt.ts <seedA-seedB> [perSeed=4] [start tiles=140]
// Navigation hunt in cliff country: walk (headless, no fights) to places ringed by cliffs or canyons and report
// every trip that does not arrive, was helped over more than once, or walked far more than the way there.
//   env ONLY=<n-th trip of the seed>, LOG=a,b (decision log between a and b s), DUMP=t (the chart at t s), QUIET=1 (failures only), PAL=<region palette, e.g. 12: canyons> (only places there), CACHE=<dir> (keep the trips picked), FOES=1 (fights won at once, chests).
import * as fs from 'node:fs';
import * as E from '../src/economy';
import { angle, RADIUS, walk, turn, tileOf, tangent, type V3 } from '../src/bigworld/sphere';
import { DecideLog } from '../src/bigworld/decide-log';
import { placesOf } from '../src/bigworld/places';
import { altitudeAt, BLOCKED, planet, regionAt, tileAt, Tile, WATER } from '../src/bigworld/gen';
import { LongRoute } from '../src/bigworld/route';
import { landOf } from '../src/bigworld/ports';
const noop = () => {};
const stub: any = new Proxy(function () {}, {
  get: (_t, k) => k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h })
    : k === 'measureText' ? (t: string) => ({ width: String(t).length * 4 }) : k === Symbol.toPrimitive ? () => 0 : stub,
  apply: () => stub, set: () => true,
});
const g0 = globalThis as any;
g0.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => stub }) };
g0.ImageData ??= class { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} };
g0.DOMMatrix ??= class { a = 1; b = 0; c = 0; d = 1; e = 0; f = 0; };
const { World } = await import('../src/world');
// The planner works to a wall-clock budget a frame: a fixed number of cells here, so a busy machine does not change the walk.
const step = LongRoute.prototype.step;
LongRoute.prototype.step = function (this: InstanceType<typeof LongRoute>) { return step.call(this, 1e9, !(this as any).refining ? 40 : (this as any).again ? 3000 : 600); };
const [a, b] = (process.argv[2] ?? '1-8').split('-').map(Number), per = +(process.argv[3] ?? 4), D = +(process.argv[4] ?? 140);
const tile = (seed: number, p: V3) => { const t = tileOf(p); return tileAt(seed, t.face, t.i, t.j); };
const height = (seed: number, p: V3) => { const t = tileOf(p); return altitudeAt(seed, t.face, t.i, t.j); };
const env = process.env;
let trips = 0, bad = 0, hops = 0, tiles = 0;
const T0 = performance.now(), clock = (m: string) => { if (env.TIME) console.log(`  [${((performance.now() - T0) / 1000).toFixed(1)} s] ${m}`); };
for (let seed = a; seed <= (b ?? a); seed++) {
  const cand: { q: any; from: V3; k: number }[] = [];
  // CACHE=<dir>: the trips picked for a seed (slow to find; they depend on the land alone).
  const cache = env.CACHE ? `${env.CACHE}/${seed}-${D}${env.PAL ? `-pal${env.PAL}` : ''}.json` : '';
  if (cache && fs.existsSync(cache)) cand.push(...JSON.parse(fs.readFileSync(cache, 'utf8')));
  else for (const q of placesOf(seed)) {
    if (q.kind === 'port' || !['ruins', 'dungeon', 'cave', 'tower', 'town'].includes(q.kind)) continue;
    if (env.PAL && planet(seed).regions[regionAt(seed, q.p)]?.palette !== +env.PAL) continue;
    const f = tangent(q.p, [0.3, 0.5, 0.8]);
    const from = walk(q.p, turn(q.p, f, (q.n * 2.4) % 6.283), D).p, t = tile(seed, from);
    if (BLOCKED[t] || WATER[t]) continue;
    const back = tangent(from, [q.p[0] - from[0], q.p[1] - from[1], q.p[2] - from[2]]);
    let cliff = 0, wet = 0, was = height(seed, from);
    for (let s = 4; s < D; s += 4) for (const w of [-8, 0, 8]) { const m = walk(from, back, s).p, u = tile(seed, walk(m, turn(m, back, Math.PI / 2), w).p); if (u === Tile.Cliff) cliff++; if (env.PAL && w === 0) { const h = height(seed, m); if (Math.abs(h - was) > 3) cliff += 3; was = h; } if (u === Tile.Sea) wet++; }
    if (cliff >= 6 && wet < 3) cand.push({ q, from, k: cliff });
  }
  clock(`${cand.length} candidates`);
  cand.sort((x, y) => y.k - x.k);
  if (cache) fs.writeFileSync(cache, JSON.stringify(cand.slice(0, 40)));
  let n = 0;
  for (const c of cand) {
    if (n >= per) break;
    if (landOf(seed, c.from) !== landOf(seed, c.q.p)) continue;
    if (env.ONLY && n !== +env.ONLY) { n++; continue; }
    n++; trips++; clock('trip');
    const g = E.newGame(0, seed);
    g.heroes.forEach(h => h.level = 40);
    const w = new World({ width: 0, height: 0, getContext: () => stub } as never, g, new Proxy({}, { get: () => noop }) as never), W = w as any;
    W.dlog = new DecideLog(40000, () => Math.round(W.clock * 1000));
    W.folk.update = noop;
    let warps = 0; w.events.on('party_unstuck', () => warps++);
    w.jump(c.from, tangent(c.from, c.q.p)); w.walkTo(c.q.id, c.q.name, c.q.p);
    // The shortest way there is (every tile of 480 x 480 round the start known): what the walk is measured against.
    const best0 = new LongRoute(seed); best0.request(c.from, c.q.p, 0, true, [], W.routeWater(c.q.p)); while (!best0.step());
    const kind = best0.plan!.kind, way = kind === 'goal' ? best0.remaining(c.from) : 0;
    let last = W.pos, walked = 0, best = D, done = 0, noWay = '';
    const secs = Math.max(D * 4, way * 1.2);
    for (let f = 0; f < 15 * secs; f++) {
      w.update(1 / 15, 0); W.battle = null;
      if (!env.FOES) { W.enemy = null; W.nextEnemy = 1e9; W.treasure = null; W.nextChest = 1e9; }
      const s = angle(last, W.pos) * RADIUS; if (s < 5) walked += s; last = W.pos;
      const d = angle(c.q.p, W.pos) * RADIUS; if (d < best) best = d;
      if (env.DUMP && Math.abs(W.clock - +env.DUMP) < 1 / 30) {
        const ch = W.walkChart, pc = ch.toChart(W.pos), on = new Set(W.path.map((p: V3) => { const q = ch.toChart(p); return q ? `${Math.floor(q.x)},${Math.floor(q.y)}` : ''; }));
        for (let y = 0; y < 96; y++) console.log(Array.from({ length: 96 }, (_, x) => x === Math.floor(pc.x) && y === Math.floor(pc.y) ? '@' : on.has(`${x},${y}`) ? '*' : BLOCKED[ch.tiles[y * 96 + x]] ? '#' : (ch.alt[y * 96 + x] / 4 | 0).toString(36)).join(''));
      }
      if (d < 6 || W.inside || !g.world!.dest) { done = W.clock; if (d > 20 && !W.inside) noWay = `gave up ${d.toFixed(0)} off`; break; }
    }
    const fail = !done || noWay || warps > 1 || walked > Math.max(way * 1.5 + 40, way ? 0 : D * 5);
    if (fail) bad++;
    hops += warps; tiles += walked;
    if (fail || !env.QUIET) console.log(`${fail ? 'BAD ' : 'ok  '} seed ${seed} #${n - 1} ${c.q.name} (${c.q.kind}) cliff ${c.k}: ${W.dlog.entries().filter((e: any) => /helped over/.test(e.msg)).map((e: any) => e.msg).join("; ")} ${done ? `done ${done.toFixed(0)} s` : `not there after ${secs} s`} walked ${walked.toFixed(0)} (shortest ${way ? way.toFixed(0) : kind}) nearest ${best.toFixed(0)} warps ${warps} ${noWay}`);
    if (env.LOG) { const [x, y] = env.LOG.split(',').map(Number); for (const e of (W.dlog as DecideLog).entries()) if (e.t >= x * 1000 && e.t <= y * 1000) console.log(`  ${(e.t / 1000).toFixed(1)} ${e.at} ${e.kind} ${e.msg}${e.n > 1 ? ' x' + e.n : ''}`); }
  }
}
console.log(`trips ${trips}, bad ${bad}, helped over ${hops}, tiles ${tiles.toFixed(0)}`);
