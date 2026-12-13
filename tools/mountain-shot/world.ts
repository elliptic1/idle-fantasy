// Mountainside close-ups in the real World view (chase camera on a climbable slope under rock and
// snow), for judging how slopes and cliff faces read up close. ?seed=7&n=0 picks the n-th spot.
import { newGame } from '../../src/economy';
import { World } from '../../src/world';
import { BLOCKED, WATER, Tile, altitudeAt, planet, tileAt } from '../../src/bigworld/gen';
import { fromFace, tangent, tileOf, sub, type V3 } from '../../src/bigworld/sphere';
import { offset } from '../../src/bigworld/gen';

const qs = new URLSearchParams(location.search);
const seed = Number(qs.get('seed') ?? 7), pick = Number(qs.get('n') ?? 0);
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

// Spots: a walkable tile on a steep flank with impassable rock uphill a few tiles away, high up.
const spawn = planet(seed).spawn;
const spots: { p: V3; up: V3; alt: number }[] = [];
const t0 = performance.now();
outer: for (let r = 40; r < 2400; r += 24) {
  for (let a = 0; a < 360; a += 360 / Math.max(8, r / 6)) {
    const q = offset(spawn, Math.cos(a * Math.PI / 180) * r, Math.sin(a * Math.PI / 180) * r);
    const t = tileOf(q);
    if (tileAt(seed, t.face, t.i, t.j) !== Tile.Mountain) continue;
    const ha = altitudeAt(seed, t.face, t.i, t.j);
    if (ha < 24) continue;
    // A trail or open ground on the flank below the rock, a few tiles off, with the rock uphill.
    let found = false;
    for (let dj = -7; dj <= 7 && !found; dj++) for (let di = -7; di <= 7 && !found; di++) {
      if (Math.abs(di) + Math.abs(dj) < 4) continue;
      const i = t.i + di, j = t.j + dj, tt = tileAt(seed, t.face, i, j);
      if (tt !== (qs.has('open') ? Tile.Ground : Tile.Road)) continue;
      const h = altitudeAt(seed, t.face, i, j);
      if (h < 14 || ha - h < 4) continue;
      const p = fromFace(t.face, i + 0.5, j + 0.5), rock = fromFace(t.face, t.i + 0.5, t.j + 0.5);
      spots.push({ p, up: tangent(p, sub(rock, p)), alt: h });
      found = true;
    }
    if (spots.length > pick) break outer;
  }
}
console.log(`spots ${spots.length} in ${(performance.now() - t0) | 0} ms`);
const s = spots[Math.min(pick, spots.length - 1)];
g.world!.p = s.p; g.world!.f = s.up; g.world!.dest = undefined as never;
W.path = []; W.trail = [];
step(150);
// Hold still and look uphill.
g.world!.p = s.p; g.world!.f = s.up; W.path = []; W.trail = [];
W.talk = null; W.talker = null; W.chat = null;
if (qs.has('zoom')) { W.zoomGoal = W.zoom = Number(qs.get('zoom')); }
step(qs.has('zoom') ? 40 : 2);
g.world!.p = s.p; g.world!.f = s.up; W.path = []; W.trail = []; W.talk = null;
step(1);
const S = 1, FW = 360, FH = 640;
const c = document.getElementById('c') as HTMLCanvasElement;
c.width = FW * S; c.height = FH * S;
const out = c.getContext('2d')!;
w.draw();
out.drawImage(wc, 0, 0, FW * S, FH * S);
// Frame cost of the ground render alone: median of 40 renders of this frame at full (step 1) and
// half (step 2) columns.
const g3 = W.g3, inp = g3.input, cost: Record<string, number> = {};
for (const st of [1, 2]) {
  const times: number[] = [];
  for (let k = 0; k < 40; k++) { const t1 = performance.now(); g3.render({ ...inp, step: st }); times.push(performance.now() - t1); }
  times.sort((a, b) => a - b);
  cost[`step${st}`] = +times[20].toFixed(2);
}
g3.render(inp);
(window as any).info = { alt: +s.alt.toFixed(1), perfStep: W.perf?.step, ms: cost };
(window as unknown as { done: boolean }).done = true;
