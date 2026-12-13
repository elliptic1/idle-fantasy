import { WALK_COST } from '../src/bigworld/water';

import * as E from '../src/economy';
import { angle, RADIUS } from '../src/bigworld/sphere';
import { DecideLog } from '../src/bigworld/decide-log';
import { walk, turn } from '../src/bigworld/sphere';
import { planRoute } from '../src/bigworld/path';
import { BLOCKED } from '../src/bigworld/gen';
import { placesOf } from '../src/bigworld/places';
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
const seed = +(process.argv[2] ?? 3), secs = +(process.argv[3] ?? 600), lv = +(process.argv[4] ?? 17);
const g = E.newGame(0, seed);
g.heroes.forEach(h => h.level = lv); g.totalKills = 50;
const toasts: string[] = [];
const signals = new Proxy({}, { get: (_t, k) => k === 'toast' ? (n: any) => toasts.push(n.title) : noop });
const w = new World({ width: 0, height: 0, getContext: () => stub } as never, g, signals as never);
const W = w as any;
W.dlog = new DecideLog(20000, () => Math.round(W.clock * 1000));
for (const q of W.chart.pois) if (q.kind === 'lair') W.lairBlock.set(q.id, 1e12);
const towns = placesOf(seed).filter((q: any) => q.kind === 'town' && angle(q.p, W.pos) * RADIUS > 150).sort((a: any, b: any) => angle(a.p, W.pos) - angle(b.p, W.pos));
const minD = +(process.argv[5] ?? 150); const far = placesOf(seed).filter((q: any) => q.kind === 'town' && angle(q.p, W.pos) * RADIUS > minD).sort((a: any, b: any) => angle(a.p, W.pos) - angle(b.p, W.pos)); const t = far[0];
console.log('dest', t.name, (angle(t.p, W.pos) * RADIUS).toFixed(0), 'tiles');
w.walkTo(t.id, t.name, t.p);
const samples: any[] = []; let last = W.pos, walked = 0, prevD = angle(t.p, W.pos) * RADIUS, nchest = 0;
for (let f = 0; f < 30 * secs; f++) {
  w.update(1 / 30, 0); if (f % 2 === 0) w.draw();
  walked += angle(last, W.pos) * RADIUS; last = W.pos;
  if (f % 150 === 0) samples.push({ p: W.pos, w: walked, fight: !!W.battle });
  if (process.env.SD && f % 150 === 0 && W.clock > 60 && W.clock < 160) console.log('S' + W.clock.toFixed(0) + ' lvl ' + W.stuckLevel + ' walkS ' + W.stuckWalk.toFixed(0) + ' walkL ' + W.stuckWalkLong.toFixed(0) + ' netS ' + (angle(W.stuckRef.p, W.pos) * RADIUS).toFixed(1) + ' netL ' + (angle(W.stuckLong.p, W.pos) * RADIUS).toFixed(1) + ' pause ' + (W.clock < W.pauseUntil) + ' chat ' + !!W.chat + ' enemy ' + (W.enemy ? 'y' : 'n') + ' battle ' + !!W.battle);
  if (process.env.PLANX && W.clock >= +process.env.PLANX && f % 6 === 0 && W.longOn) {
    const ch = W.walkChart, way = W.longRoute.waypoint(W.pos);
    const kinds: string[] = [];
    for (const k of [0, 1, 2, 3, 4, 5]) {
      const focus = k === 0 ? W.chartFocus() : walk(W.pos, turn(W.pos, W.game.world.f, k * 1.05), 14).p;
      ch.rebuild(focus);
      const pc = ch.toChart(W.pos), tc = ch.toChart(way);
      if (!pc || !tc) { kinds.push('off'); continue; }
      const r = planRoute(W.waterNow().walk, 96, { x: Math.floor(pc.x), y: Math.floor(pc.y) }, tc, 0, false, 96 * 96, ch.alt, WALK_COST, ch.path);
      kinds.push(r.kind + ':' + r.cells.length + (BLOCKED[ch.tiles[Math.floor(tc.y) * 96 + Math.floor(tc.x)]] ? 'B' : ''));
    }
    console.log('X' + W.clock.toFixed(1) + ' ' + kinds.join(' ') + ' d=' + (angle(way, W.pos) * RADIUS).toFixed(1));
    W.walkChart.rebuild(W.chartFocus());
  }
  if (process.env.ASCII && f === Math.round(+process.env.ASCII * 30)) {
    const ch = W.walkChart, pc = ch.toChart(W.pos), way = W.longOn ? W.longRoute.waypoint(W.pos) : null, wc = way && ch.toChart(way);
    const pathSet = new Set(W.path.map((p: any) => { const c = ch.toChart(p); return c ? Math.floor(c.x) + ',' + Math.floor(c.y) : ''; }));
    const x0 = Math.floor(pc.x) - 30, y0 = Math.floor(pc.y) - 30;
    for (let y = y0; y < y0 + 64; y++) { let row = ''; for (let x = x0; x < x0 + 64; x++) {
      if (x < 0 || y < 0 || x >= 96 || y >= 96) { row += ' '; continue; }
      if (Math.floor(pc.x) === x && Math.floor(pc.y) === y) { row += 'P'; continue; }
      if (wc && Math.floor(wc.x) === x && Math.floor(wc.y) === y) { row += 'W'; continue; }
      if (pathSet.has(x + ',' + y)) { row += '*'; continue; }
      row += ch.tiles[y * 96 + x] ?? '?'; row = row; } console.log('A' + row); }
  }
  if (process.env.TRACE) { const [a, b] = process.env.TRACE.split(',').map(Number); if (W.clock >= a && W.clock <= b && f % 10 === 0) {
    const pc = W.walkChart.toChart(W.pos), way = W.longOn ? W.longRoute.waypoint(W.pos) : null, wc = way && W.walkChart.toChart(way), ac = W.aim && W.walkChart.toChart(W.aim);
    const pa = W.path.length ? W.walkChart.toChart(W.path[W.path.length - 1]) : null;
    const q = (c: any) => c ? c.x.toFixed(1) + ',' + c.y.toFixed(1) : '-';
    console.log('T' + W.clock.toFixed(1) + ' pos ' + q(pc) + ' way ' + q(wc) + ' aim ' + q(ac) + ' pathEnd ' + q(pa) + ' n=' + W.path.length + ' pathFor ' + W.pathFor + ' detour ' + W.detourSide + ' bent ' + W.bent + ' chest ' + (W.treasure ? 'y' : 'n') + ' foe ' + (W.enemy ? W.enemy.name : '-') + ' seek ' + (W.seekTarget ? 'y' : 'n') + ' longOn ' + W.longOn + ' hd ' + (W.pole ? '' : '')); } }
  if (f % (30 * 60) === 0) {
    const d = angle(t.p, W.pos) * RADIUS;
    console.log('t=' + (f / 30) + 's distLeft=' + d.toFixed(0) + ' walked=' + walked.toFixed(0) + ' chests=' + (g.chests) + ' open=' + (g.openChests?.length ?? 0) + ' treasure=' + (W.treasure ? 'y' : 'n') + ' battle=' + (W.battle ? 'y' : 'n') + ' dest=' + (W.game.world.dest?.name ?? '-'));
  }
}
const ents = (W.dlog as DecideLog).entries();
const cnt: Record<string, number> = {}; for (const e of ents) cnt[e.kind + ':' + e.msg.replace(/[0-9.\-]+/g, '#').slice(0, 50)] = (cnt[e.kind + ':' + e.msg.replace(/[0-9.\-]+/g, '#').slice(0, 50)] ?? 0) + 1;
console.log(Object.entries(cnt).sort((a, b) => b[1] - a[1]).slice(0, 15).map(x => x.join(' x')).join('\n'));

if (process.env.DUMP) { const [a, b] = process.env.DUMP.split(',').map(Number); for (const e of ents) if (e.t >= a * 1000 && e.t <= b * 1000) console.log((e.t / 1000).toFixed(1) + ' ' + e.at + ' ' + e.kind + ' ' + e.msg + (e.n > 1 ? ' x' + e.n : '')); }

{ let loops = 0, wins = 0; for (let i = 0; i + 6 < samples.length; i++) { wins++; const a = samples[i], b = samples[i + 6]; const net = angle(a.p, b.p) * RADIUS, wk = b.w - a.w; if (wk > 40 && net < 0.25 * wk) loops++; }
  console.log('LOOPS seed=' + seed + ' lv=' + lv + ' windows=' + wins + ' loopWindows=' + loops + ' walked=' + walked.toFixed(0) + ' chests=' + g.chests + ' maxOpenShown=' + (g.openChests?.length ?? 0)); }
