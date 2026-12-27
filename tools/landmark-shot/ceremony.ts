// The first-visit arrival moment (bigworld/arrival.ts) played in the real World, one frame per time in `t`.
//   ?seed=7&lm=The%20Moon%20Well  (a name, an archetype or a landmark id) &lmi=k (the k-th nearest home)
//   &bear=deg   the side the party comes from      &view=deg  the camera's heading, turned that far off the landmark
//   &t=0,1,2,4,6,8,10,11.5,12.5   &skip=3  tap at 3 s   &hour=14 &zoom=-1..1
// Frames go to window.shots, with where the party and the camera are in window.info (run.mjs, PAGE=ceremony).
import { newGame } from '../../src/economy';
import { World } from '../../src/world';
import { CHUNK, CHUNKS_PER_FACE, landmarkOfChunk, landmarkStructsOfChunk, type Poi } from '../../src/bigworld/gen';
import { specOfPoi } from '../../src/bigworld/landmarks';
import { homeOf } from '../../src/bigworld/places';
import { peekStructure } from '../../src/bigworld/structures';
import { angle, RADIUS, tangent, tileOf, turn, walk } from '../../src/bigworld/sphere';

const qs = new URLSearchParams(location.search), num = (k: string, d: number) => Number(qs.get(k) ?? d);
const seed = num('seed', 7), want = qs.get('lm') ?? 'any';
const g = newGame(0, seed);
g.heroes[0].job = 7; g.heroes[1].job = 0; g.heroes[2].job = 8; g.heroes[3].job = 3;
const wc = document.createElement('canvas');
const w = new World(wc, g, new Proxy({}, { get: () => () => {} }) as never), W = w as unknown as Record<string, any>;
const DT = 1 / 30;
const step = (n: number) => { for (let k = 0; k < n; k++) { W.nextEnemy = W.nextChest = 1e9; W.enemy = null; W.treasure = null; w.update(DT, 0); } };
for (let k = 0; k < 4000 && (W.battle || W.inside || k < 30); k++) { step(1); if (W.inside) W.leaveInterior?.(undefined, true); }

const fits = (q: Poi | null) => !!q && (want === 'any' || q.name === want || q.id === want || specOfPoi(seed, q).archetype === want);
const find = (): Poi => {
  const at = tileOf(homeOf(seed).p), cx = Math.floor(at.i / CHUNK), cy = Math.floor(at.j / CHUNK);
  let skip = num('lmi', 0);
  if (/^\d+:\d+:\d+:/.test(want)) { const [f, x, y] = want.split(':').map(Number); return landmarkOfChunk(seed, f, x, y)!; }
  for (let r = 0; r < 60; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
    if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
    const q = landmarkOfChunk(seed, at.face, cx + dx, cy + dy);
    if (fits(q) && skip-- <= 0) return q!;
  }
  for (let f = 0; f < 6; f++) for (let y = 1; y < CHUNKS_PER_FACE; y += 41) for (let x = 1; x < CHUNKS_PER_FACE; x += 43) { const q = landmarkOfChunk(seed, f, x, y); if (fits(q) && skip-- <= 0) return q!; }
  throw new Error(`no landmark ${want}`);
};
const q = find(), t0 = tileOf(q.p);
landmarkStructsOfChunk(seed, t0.face, Math.floor(t0.i / CHUNK), Math.floor(t0.j / CHUNK));
const s = peekStructure(seed, q.id), off = (s?.R ?? 0) + 1.3;
const side = turn(q.p, tangent(q.p, [0.3, 0.2, 0.9]), num('bear', 0) * Math.PI / 180);
const at = walk(q.p, side, off).p, f = turn(at, tangent(at, [q.p[0] - at[0], q.p[1] - at[1], q.p[2] - at[2]]), num('view', 0) * Math.PI / 180);
W.checkPlaces = () => {};   // not found while the party is put there, so the moment starts from a settled view
W.zoom = W.zoomGoal = num('zoom', 0);
w.jump(at, f);
Object.defineProperty(W.hf, 'budget', { get: () => Infinity, set: () => {}, configurable: true });
if (W.perf) { W.perf.step = 1; W.tuneFrame = () => {}; }
for (let k = 0; k < 40; k++) { g.world!.p = at; g.world!.f = f; W.camUp = f; W.bodyUp = f; W.pauseUntil = W.clock + 1; step(1); w.draw(); }
delete W.checkPlaces;
for (let k = 0; k < 60 && !W.arrival; k++) { W.pauseUntil = W.clock + 0.2; step(1); }

const c = document.getElementById('c') as HTMLCanvasElement, FW = 360, FH = 640, out = c.getContext('2d')!;
c.width = FW; c.height = FH;
const shots: string[] = [], info: unknown[] = [], skip = num('skip', 1e9), a = W.arrival, start = W.clock;
let tapped = false, n = 0;
const from = g.world!.p, head = g.world!.f;
for (const t of (qs.get('t') ?? '0,1,2,4,6,8,10,11.5,12.5').split(',').map(Number)) {
  while (W.clock - start < t - 1e-6) {
    if (!tapped && W.clock - start >= skip) { tapped = true; w.tap(90, 200); }
    step(1); if (++n % 2) w.draw();
  }
  w.draw();
  out.drawImage(wc, 0, 0, FW, FH);
  shots.push(c.toDataURL('image/png'));
  const p = W.arrival?.pose;
  info.push({ t, name: q.name, id: q.id, arch: specOfPoi(seed, q).archetype, top: s?.top, R: s?.R, on: !!W.arrival, w: p?.w.toFixed(2), yaw: p && (p.yaw * 57.3).toFixed(0), round: p && (p.round * 57.3).toFixed(0),
    sides: a?.shot && [a.shot.first, a.shot.second].map((x: number) => (x * 57.3).toFixed(0)), px: a?.shot && (a.shot.cam.f / a.shot.cam.dp).toFixed(1), hy: a?.shot?.cam.hy, moved: +(angle(from, g.world!.p) * RADIUS).toFixed(2), turned: +(angle(head, g.world!.f) * 57.3).toFixed(1), fight: !!W.battle });
}
(window as any).shots = shots; (window as any).info = info; (window as any).done = true;
