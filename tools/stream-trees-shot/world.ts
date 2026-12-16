// Stream view (the World) in a forested spot, for judging trees round the party and out to the horizon
// (Todd 2026-12-13: "no trees are ever drawn that are behind me, and after a certain distance, all the
// colorful trees stop"). ?seed=7&n=0&stop=hill&turn=0 : n-th forest spot, scout stop, heading turned by degrees.
import { newGame } from '../../src/economy';
import { World } from '../../src/world';
import { Tile, planet, tileAt, offset } from '../../src/bigworld/gen';
import { tileOf, tangent, fromFace, sub, type V3 } from '../../src/bigworld/sphere';

const qs = new URLSearchParams(location.search);
const seed = Number(qs.get('seed') ?? 7), pick = Number(qs.get('n') ?? 0);
const stop = (qs.get('stop') ?? 'hill') as 'walk' | 'hill' | 'bird', turn = Number(qs.get('turn') ?? 0) * Math.PI / 180;
const g = newGame(0, seed);
g.heroes[0].job = 7; g.heroes[1].job = 0; g.heroes[2].job = 8; g.heroes[3].job = 3;
for (const h of g.heroes) h.level = 30;
const noop = () => {};
const signals = new Proxy({}, { get: () => noop }) as never;
const wc = document.createElement('canvas');
const w = new World(wc, g, signals);
const W = w as unknown as Record<string, any>;
const DT = 1 / 30;
const step = (n: number) => { for (let k = 0; k < n; k++) { W.nextEnemy = 1e9; W.nextChest = 1e9; w.update(DT, 0); } };
for (let k = 0; k < 4000 && (W.battle || k < 30); k++) step(1);
W.enemy = null; W.opening = null; W.revealQueue = []; W.treasure = null;

// Spots: open ground (not forest itself) with forest tiles all round it within 12 tiles.
const spawn = planet(seed).spawn;
const spots: V3[] = [];
outer: for (let r = 20; r < 3000; r += 30) {
  for (let a = 0; a < 360; a += 360 / Math.max(8, r / 8)) {
    const q = offset(spawn, Math.cos(a * Math.PI / 180) * r, Math.sin(a * Math.PI / 180) * r);
    const t = tileOf(q);
    const t0 = tileAt(seed, t.face, t.i, t.j);
    if (t0 !== Tile.Ground && t0 !== Tile.Road) continue;
    let n = 0, m = 0;
    for (let dj = -12; dj <= 12; dj += 3) for (let di = -12; di <= 12; di += 3) { m++; if (tileAt(seed, t.face, t.i + di, t.j + dj) === Tile.Forest) n++; }
    if (n / m < 0.45) continue;
    spots.push(fromFace(t.face, t.i + 0.5, t.j + 0.5));
    if (spots.length > pick) break outer;
  }
}
const p = spots[Math.min(pick, spots.length - 1)];
const north = tangent(p, sub(fromFace(tileOf(p).face, tileOf(p).i + 0.5, tileOf(p).j - 10), p));
const east = tangent(p, sub(fromFace(tileOf(p).face, tileOf(p).i + 10.5, tileOf(p).j + 0.5), p));
const f: V3 = [north[0] * Math.cos(turn) + east[0] * Math.sin(turn), north[1] * Math.cos(turn) + east[1] * Math.sin(turn), north[2] * Math.cos(turn) + east[2] * Math.sin(turn)];
const hold = () => { g.world!.p = p; g.world!.f = f; g.world!.dest = undefined as never; W.path = []; W.trail = []; };
hold(); step(120);
w.scout.set(stop, true);
hold(); step(3); w.scout.set(stop, true); for (let k = 0; k < 60; k++) { hold(); step(3); w.draw(); } w.scout.set(stop, true); hold(); step(2);
const FW = 360, FH = 640;
const c = document.getElementById('c') as HTMLCanvasElement;
c.width = FW; c.height = FH;
const out = c.getContext('2d')!;
// Frame cost: median of 15 full draws.
const times: number[] = [];
for (let k = 0; k < 41; k++) { const t1 = performance.now(); w.draw(); times.push(performance.now() - t1); }
times.sort((a, b) => a - b);
out.drawImage(wc, 0, 0, FW, FH);
(window as any).info = { props: W.propN, reach: W.propReach === undefined ? null : +W.propReach.toFixed(2), stop, turn: qs.get('turn') ?? 0, drawMs: +times[20].toFixed(1), level: w.scout.level, tile: tileOf(p) };
(window as any).W = W;
(window as unknown as { done: boolean }).done = true;
