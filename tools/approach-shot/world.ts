// Draw distance check (pop-in): walk the chase camera straight at a tall far peak and record, per
// stop, whether the peak is drawn where it should stand, plus frame costs. ?seed=7&n=0 picks the n-th
// tallest peak 1400..2600 tiles from spawn; &stops=1800,1600,... (tiles from the peak); &turn=1 also
// records a fresh look (cold heightfield cache) frame by frame; &bench=N re-renders N times per quality.
import { newGame } from '../../src/economy';
import { World } from '../../src/world';
import { planet, offset } from '../../src/bigworld/gen';
import { Heightfield } from '../../src/bigworld/skyline';
import { angle, cross, norm, sub, tangent, type V3 } from '../../src/bigworld/sphere';
import { RADIUS } from '../../src/bigworld/sphere';
import { rowAt, CX } from '../../src/bigworld/view3d';

const qs = new URLSearchParams(location.search);
const seed = Number(qs.get('seed') ?? 7), pick = Number(qs.get('n') ?? 0);
const g = newGame(0, seed);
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

// Tallest peaks in a ring round spawn (a separate cache, so the World's stays cold).
const spawn = planet(seed).spawn, hs = new Heightfield(seed);
const peaks: { q: V3; h: number }[] = [];
const R0 = Number(qs.get('r0') ?? 1400), R1 = Number(qs.get('r1') ?? 2600);
for (let r = R0; r <= R1; r += 48) for (let a = 0; a < 360; a += 48 / r * 57.3) {
  const q = offset(spawn, Math.cos(a * Math.PI / 180) * r, Math.sin(a * Math.PI / 180) * r);
  const s = hs.sample(q);
  if (s && !s.c.water) peaks.push({ q, h: s.h });
}
peaks.sort((a, b) => b.h - a.h);
const uniq: typeof peaks = [];
for (const p of peaks) if (!uniq.some(u => angle(u.q, p.q) * RADIUS < 300)) uniq.push(p);
const peak = uniq[Math.min(pick, uniq.length - 1)];
// Approach direction: given, or the clearest line of sight (lowest ground between the stops and the peak).
let dirA = Number(qs.get('dir') ?? 0) * Math.PI / 180;
if (qs.get('dir') === 'auto' || !qs.has('dir')) {
  let bestA = 0, bestH = Infinity;
  for (let a = 0; a < 360; a += 10) {
    const ar = a * Math.PI / 180;
    let m = -Infinity;
    for (let D = 120; D <= 2200; D += 24) { const s = hs.sample(offset(peak.q, Math.cos(ar) * D, Math.sin(ar) * D)); m = Math.max(m, s ? (s.c.forest ? s.h + 12 : s.h) : 99); }
    if (m < bestH) { bestH = m; bestA = ar; }
  }
  dirA = bestA;
}
const posAt = (D: number) => offset(peak.q, Math.cos(dirA) * D, Math.sin(dirA) * D);
const place = (p: V3) => {
  const f = tangent(p, sub(peak.q, p));
  g.world!.p = p; g.world!.f = f; W.path = []; W.trail = []; W.talk = null; W.talker = null; W.chat = null;
  W.pole = norm(cross(p, f)); W.camUp = f; W.bodyUp = f;
};
const forceQ = qs.get('q');   // "step,far": pin the quality (no adaptive ladder)
const pin = () => { if (forceQ) { const [s, f] = forceQ.split(',').map(Number); W.perf.step = s; W.perf.far = f; W.perf.at = 1e9; } };
// Count heightfield samples that come back empty (cells not computed yet) during a draw.
const hf = W.hf, sample0 = hf.sample.bind(hf);
let nulls = 0, samples = 0;
hf.sample = (q: V3) => { samples++; const s = sample0(q); if (!s) nulls++; return s; };
const c = document.getElementById('c') as HTMLCanvasElement;
const FW = 360, FH = 640;
c.width = FW; c.height = FH;
const out = c.getContext('2d')!;
const shots: string[] = [], info: any[] = [];
const frame = (label: string) => {
  nulls = 0; samples = 0;
  pin();
  const t1 = performance.now();
  w.draw();
  const ms = performance.now() - t1;
  const g3 = W.g3, inp = g3.input, cam = inp.cam;
  const D = angle(g.world!.p, peak.q) * RADIUS, d = D + cam.dp;
  const want = rowAt(cam, d, peak.h - inp.h0), got = g3.top[CX];
  out.drawImage(wc, 0, 0, FW, FH);
  shots.push(c.toDataURL('image/png'));
  info.push({ label, D: Math.round(D), peakH: +peak.h.toFixed(1), h0: +inp.h0.toFixed(1), peakRow: +want.toFixed(1), topRow: got, far: inp.far, fog: Math.round(inp.fog), step: inp.step,
    hfCells: hf.size, nullSamples: nulls, samples, ms: +ms.toFixed(1), ground: +(W.perf.ema).toFixed(2) });
};
const stops = (qs.get('stops') ?? '2000,1800,1600,1400,1200,1000,900,800,700,600,500,400,300').split(',').map(Number);
// Walking in: the cache warms as it would on the road (a few frames per stop).
for (const D of stops) {
  place(posAt(D)); step(qs.has('fast') ? 2 : 40); place(posAt(D));
  for (let k = 0; k < Number(qs.get('warm') ?? 6); k++) { pin(); w.draw(); }
  frame(`walk-${D}`);
}
// Sub-sample jitter: step a tile at a time and watch the peak's column top.
if (qs.has('jitter')) {
  const D0 = Number(qs.get('jitter'));
  for (let k = 0; k < 12; k++) { place(posAt(D0 - k * 1.5)); step(1); place(posAt(D0 - k * 1.5)); pin(); w.draw(); frame(`jit-${D0}-${k}`); }
}
// Pop-in meter: walk a tile and a half per frame and score skyline rises (rows newly covered,
// weighted by their contrast to the sky behind them). Smooth approach: a sub-row creep per step.
if (qs.has('pop')) {
  const [D0, n, by] = qs.get('pop')!.split(',').map(Number);
  const g3 = W.g3, VWn = 180;
  let prev: Int16Array | null = null, prevImg: string | null = null, total = 0, worst = 0, worstK = -1, worstShot: string[] = [];
  const perStep: number[] = [];
  for (let k = 0; k < n; k++) {
    place(posAt(D0 - k * by)); step(1); place(posAt(D0 - k * by)); pin(); w.draw();
    const top = Int16Array.from(g3.top), px: Uint32Array = g3.px, sky: Uint32Array = g3.skyRow;
    let score = 0;
    if (prev) for (let x = 0; x < VWn; x++) for (let r = top[x]; r < prev[x]; r++) {
      const a = px[r * VWn + x], b = sky[r];
      score += (Math.abs((a & 255) - (b & 255)) + Math.abs((a >> 8 & 255) - (b >> 8 & 255)) + Math.abs((a >> 16 & 255) - (b >> 16 & 255))) / 765;
    }
    out.drawImage(wc, 0, 0, FW, FH);
    const img = c.toDataURL('image/png');
    if (prev) { perStep.push(+score.toFixed(1)); total += score; if (score > worst) { worst = score; worstK = k; worstShot = [prevImg!, img]; } }
    prev = top; prevImg = img;
  }
  shots.push(...worstShot);
  info.push({ label: `pop-worst-before`, k: worstK - 1 }, { label: `pop-worst-after`, k: worstK });
  (window as any).pop = { D0, n, by, total: +total.toFixed(1), worst: +worst.toFixed(1), worstD: D0 - worstK * by, perStep };
}
// Far sweep: one spot drawn at several far-field distances (full cache): what each cut leaves out.
if (qs.has('sweep')) {
  const D = Number(qs.get('sweep'));
  place(posAt(D)); step(2); place(posAt(D));
  for (const far of (qs.get('fars') ?? '380,700,1200,2000').split(',').map(Number)) {
    for (let k = 0; k < 80; k++) { W.perf.far = far; W.perf.at = 1e9; hf.budget = Infinity; W.hf.budget = Infinity; w.draw(); }
    const keep = forceQ; W.perf.far = far; frame(`sweep-${D}-far${far}`);
  }
}
// A fresh look: turn to face the peak from a stop with a cold cache, frame by frame.
if (qs.has('turn')) {
  const D = Number(qs.get('turn'));
  W.hf.cells?.clear?.();
  (W.hf as any).cells = new Map();
  place(posAt(D)); step(2); place(posAt(D));
  for (let k = 1; k <= 64; k++) { if ([1, 2, 4, 8, 16, 32, 64].includes(k)) frame(`cold-${D}-f${k}`); else { pin(); w.draw(); } }
}
// Ground render cost per quality at the last frame: median of N.
const nb = Number(qs.get('bench') ?? 0), bench: Record<string, number> = {};
if (nb) {
  const inp = W.g3.input;
  for (const [st, far] of (qs.get('qs') ?? '1:90,1:380,1:700,1:1200,1:2000,2:380,2:700,2:2000,3:380,3:2000').split(',').map(t => t.split(':').map(Number))) {
    const ts: number[] = [];
    for (let k = 0; k < nb; k++) { hf.budget = Infinity; const a = performance.now(); W.g3.render({ ...inp, step: st, far }); ts.push(performance.now() - a); }
    ts.sort((a, b) => a - b);
    bench[`s${st}f${far}`] = +ts[nb >> 1].toFixed(2);
  }
}
(window as any).shots = shots;
(window as any).info = { pop: (window as any).pop, peak: { dir: Math.round(dirA * 180 / Math.PI), h: peak.h, at: Math.round(angle(spawn, peak.q) * RADIUS) }, frames: info, bench };
(window as unknown as { done: boolean }).done = true;
