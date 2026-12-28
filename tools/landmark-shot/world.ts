// Towns and castles from far away and up close in the real World view (huge landmarks, Todd 2026-12-12):
// the party stands `d` tiles from a place on the line toward home, facing it; one frame per distance.
//   ?seed=7&place=Castle%20Dawnhold&d=700,300,120,40&zoom=0&scout=0  (also &weather=clear&hour=14; &away=1 faces away)
// Frames go to window.shots (data URLs) with per-frame info in window.info.
import { newGame } from '../../src/economy';
import { World } from '../../src/world';
import { CHUNK, CHUNKS_PER_FACE, forgeParts, landmarkOfChunk, planet, structureStep } from '../../src/bigworld/gen';
import { specOfPoi } from '../../src/bigworld/landmarks';
import { tileOf } from '../../src/bigworld/sphere';
import { hasStructure } from '../../src/bigworld/structures';
import { placesOf, homeOf } from '../../src/bigworld/places';
import { angle, RADIUS, tangent, sub, type V3 } from '../../src/bigworld/sphere';

const qs = new URLSearchParams(location.search);
const seed = Number(qs.get('seed') ?? 7);
const g = newGame(0, seed);
g.heroes[0].job = 7; g.heroes[1].job = 0; g.heroes[2].job = 8; g.heroes[3].job = 3;
for (const h of g.heroes) h.level = 30;
const noop = () => {};
const signals = new Proxy({}, { get: () => noop }) as never;
const wc = document.createElement('canvas');
const w = new World(wc, g, signals);
const W = w as unknown as Record<string, any>;
const DT = 1 / 30;
const quiet = () => { W.nextEnemy = 1e9; W.nextChest = 1e9; W.enemy = null; W.treasure = null; };
const step = (n: number) => { for (let k = 0; k < n; k++) { quiet(); w.update(DT, 0); } };
for (let k = 0; k < 4000 && (W.battle || W.inside || k < 30); k++) { step(1); if (W.inside) W.leaveInterior?.(undefined, true); }
const all = placesOf(seed);
const name = qs.get('place') ?? 'Castle Dawnhold';
/**
 * &lm=<archetype>|any (&lmi=k: the k-th nearest): a 3D chunk landmark of that archetype (landmark3d.ts),
 * searched outward from home.
 */
const lmPlace = (() => {
  const want = qs.get('lm');
  if (!want) return null;
  const t = tileOf(homeOf(seed).p ?? planet(seed).spawn), cx0 = Math.floor(t.i / CHUNK), cy0 = Math.floor(t.j / CHUNK);
  let skip = Number(qs.get('lmi') ?? 0);
  for (let r = 0; r < 40; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
    if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
    const cx = cx0 + dx, cy = cy0 + dy;
    if (cx < 0 || cy < 0 || cx >= CHUNKS_PER_FACE || cy >= CHUNKS_PER_FACE) continue;
    const q = landmarkOfChunk(seed, t.face, cx, cy);
    if (!q) continue;
    const sp = specOfPoi(seed, q);
    if (want !== 'any' && sp.archetype !== want) continue;
    if (skip-- > 0) continue;
    console.log(`landmark ${q.name} (${sp.archetype}) ${q.id}`);
    return { ...q, kind: 'landmark', n: 0, arch: sp.archetype } as never as typeof all[number] & { arch: string };
  }
  // None near home (a coast's, the mountains' or the lava's own): any face, a sparse sweep.
  for (let face = 0; face < 6; face++) for (let cy = 1; cy < CHUNKS_PER_FACE; cy += 5) for (let cx = 1; cx < CHUNKS_PER_FACE; cx += 5) {
    const q = landmarkOfChunk(seed, face, cx, cy);
    if (!q) continue;
    const sp = specOfPoi(seed, q);
    if (want !== 'any' && sp.archetype !== want) continue;
    if (skip-- > 0) continue;
    console.log(`landmark ${q.name} (${sp.archetype}) ${q.id}`);
    return { ...q, kind: 'landmark', n: 0, arch: sp.archetype } as never as typeof all[number] & { arch: string };
  }
  return null;
})();
const place = lmPlace ?? all.find(q => q.name === name) ?? all.find(q => q.id === name) ?? all.find(q => q.kind === 'castle')!;
const from0 = qs.get('from') ? all.find(q => q.name === qs.get('from'))!.p : homeOf(seed).p ?? planet(seed).spawn;
/** &bear=deg: approach along a line turned that far round the place from the line toward `from`. */
const from = ((): V3 => {
  const b = Number(qs.get('bear') ?? 0) * Math.PI / 180;
  if (!b) return from0;
  const k = place.p, c = Math.cos(b), s = Math.sin(b), d = k[0] * from0[0] + k[1] * from0[1] + k[2] * from0[2];
  const x: V3 = [k[1] * from0[2] - k[2] * from0[1], k[2] * from0[0] - k[0] * from0[2], k[0] * from0[1] - k[1] * from0[0]];
  return [from0[0] * c + x[0] * s + k[0] * d * (1 - c), from0[1] * c + x[1] * s + k[1] * d * (1 - c), from0[2] * c + x[2] * s + k[2] * d * (1 - c)];
})();
const total = angle(place.p, from);
/** The point `d` tiles from the place toward `from` along the great circle. */
const toward = (d: number): V3 => {
  const t = Math.min(1, d / RADIUS / total), a = total;
  const s0 = Math.sin((1 - t) * a) / Math.sin(a), s1 = Math.sin(t * a) / Math.sin(a);
  const q: V3 = [place.p[0] * s0 + from[0] * s1, place.p[1] * s0 + from[1] * s1, place.p[2] * s0 + from[2] * s1];
  const l = Math.hypot(...q); return [q[0] / l, q[1] / l, q[2] / l];
};
const ds = (qs.get('d') ?? '700,400,200,120,70,40,20').split(',').map(Number);
const zoom = Number(qs.get('zoom') ?? 0), scout = Number(qs.get('scout') ?? 0);
const shots: string[] = [], info: unknown[] = [];
const FW = 360, FH = 640;
const c = document.getElementById('c') as HTMLCanvasElement;
c.width = FW; c.height = FH;
const out = c.getContext('2d')!;
for (const d of ds) {
  // &away=1: face away from the place (it stands between the camera and the party).
  const p = toward(d), f = tangent(p, qs.get('away') ? sub(p, place.p) : sub(place.p, p));
  // The game lays far towns out a chunk per drawn frame; this tool draws once per shot, so lay out those in sight now.
  if (!qs.get('lazy')) for (const q of [...all, ...forgeParts(seed).slice(1)]) if (hasStructure(q) && angle(q.p, p) * RADIUS < 950) structureStep(seed, q, 1e9);
  w.jump(p, f);
  W.zoom = W.zoomGoal = zoom;
  if (scout) { W.scout.goal = scout; W.scout.level = scout; }
  for (let k = 0; k < 90; k++) {
    g.world!.p = p; g.world!.f = f; W.camUp = f; W.path = []; W.trail = []; g.world!.dest = undefined;
    if (scout) { W.scout.goal = scout; W.scout.level = scout; W.scout.idle = 0; }
    step(1);
    if (W.inside) W.leaveInterior?.(undefined, true);
  }
  // &pstep=N: the adaptive column step to draw at (a struggling phone runs 3); default full columns.
  if (W.perf && !qs.get('perf')) { W.perf.step = Number(qs.get('pstep') ?? 1); W.tuneFrame = () => {}; }
  // &mode=0|1|2: towns and castles off / far pass only / normal (Ground3D.structMode).
  W.g3.structMode = Number(qs.get('mode') ?? 2);
  // &warm=N (default 2): the game fills the far heightfield a budget of cells per drawn frame, so a
  // player sees it complete within a second or so; this tool draws once per shot, so lift the budget
  // and draw N frames first to show what a player sees after that.
  const warm = Number(qs.get('warm') ?? 2);
  if (warm) Object.defineProperty(W.hf, 'budget', { get: () => Infinity, set: () => {}, configurable: true });
  for (let k = warm; k > 0; k--) { g.world!.p = p; g.world!.f = f; w.draw(); }
  const t1 = performance.now();
  w.draw();
  const ms = performance.now() - t1;
  // &bench=N: re-render this frame's ground N times per mode, median ms (structures off vs on).
  const bench: Record<string, number> = {};
  const nb = Number(qs.get('bench') ?? 0);
  if (nb) {
    const inp = W.g3.input;
    for (const m of [0, 2, 0, 2]) {
      W.g3.structMode = m;
      const ts: number[] = [], fs: number[] = [], hs: number[] = [];
      for (let k = 0; k < nb; k++) { const a = performance.now(); W.g3.render({ ...inp, step: Number(qs.get('pstep') ?? 1) }); ts.push(performance.now() - a); fs.push(W.g3.farMs); hs.push(W.g3.hiMs ?? 0); }
      // The fastest run: the machine's other load only ever adds time.
      ts.sort((a, b) => a - b); fs.sort((a, b) => a - b); hs.sort((a, b) => a - b);
      bench['m' + m] = Math.min(bench['m' + m] ?? 1e9, +ts[0].toFixed(2));
      if (m) bench.far = Math.min(bench.far ?? 1e9, +fs[0].toFixed(2));
      if (m) bench.hi = Math.min(bench.hi ?? 1e9, +hs[0].toFixed(2));
    }
    W.g3.structMode = Number(qs.get('mode') ?? 2);
  }
  out.drawImage(wc, 0, 0, FW, FH);
  shots.push(c.toDataURL('image/png'));
  info.push({ d, place: place.name, kind: place.kind, arch: (place as { arch?: string }).arch, ms: +ms.toFixed(1), at: angle(g.world!.p, place.p) * RADIUS | 0, perfStep: W.perf?.step, bench, farMs: +(W.g3.farMs ?? 0).toFixed(2), far: (W.g3.farBoxes ?? []).map((b: any) => `${b.id}:${b.x0}-${b.x1}/${b.y0}-${b.y1}@${b.d | 0}`), voxel: [...(W.g3.voxel ?? [])] });
}
(window as any).shots = shots;
(window as any).info = info;
(window as unknown as { done: boolean }).done = true;
