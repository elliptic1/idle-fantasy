// Natural formations and rolling ground in the real World view, one frame per spot (tools/landscape-shot.mjs).
//   ?spots=seed:face:i:j[:deg[:dist]],...  A formation's spot without deg is seen from its front.
import { newGame } from '../../src/economy';
import { World } from '../../src/world';
import { CHUNK, formationOfChunk, paletteBlend } from '../../src/bigworld/gen';
import { landmarkSpec } from '../../src/bigworld/landmarks';
import { ihash, u01 } from '../../src/bigworld/noise';
import { fromFace, sub, tangent } from '../../src/bigworld/sphere';
const qs = new URLSearchParams(location.search), shots: string[] = [], info: unknown[] = [];
const spots = qs.get('spots')!.split(',').map(s => s.split(':').map(Number)), seed = spots[0][0], scout = Number(qs.get('scout') ?? 0);
const g = newGame(0, seed);
for (const h of g.heroes) h.level = 30;
const wc = document.createElement('canvas'), w = new World(wc, g, new Proxy({}, { get: () => () => {} }) as never), W = w as unknown as Record<string, any>;
const step = (n: number) => { for (let k = 0; k < n; k++) { W.nextEnemy = 1e9; W.nextChest = 1e9; W.enemy = null; W.treasure = null; w.update(1 / 30, 0); } };
for (let k = 0; k < 4000 && (W.battle || k < 30); k++) step(1);
const mode = await import('../../src/dimensional/mode');
for (let k = 0; k < 200 && !mode.lighting(); k++) await new Promise(r => setTimeout(r, 50));
W.perf.step = 1; W.tuneFrame = () => {};
Object.defineProperty(W.hf, 'budget', { get: () => Infinity, set: () => {}, configurable: true });
const c = document.getElementById('c') as HTMLCanvasElement, out = c.getContext('2d')!;
c.width = 540; c.height = 960; out.imageSmoothingEnabled = false;
for (const [, face, i, j, deg, dist] of spots) {
  const f = formationOfChunk(seed, face, Math.floor(i / CHUNK), Math.floor(j / CHUNK));
  let a = (deg || 0) * Math.PI / 180;
  if (deg === undefined) {
    const h = f ? landmarkSpec(seed, f.id, '', paletteBlend(seed, f.p)[0].pal).hash : 0;
    a = u01(ihash(h, 0, 0x3d3d)) * Math.PI * 2 + (f?.name === 'crag' || f?.name === 'arch' ? Math.PI / 2 : 0) + 0.25;
  }
  const d = dist || (f ? 21 : 0), x = i + 0.5 + Math.cos(a) * d, y = j + 0.5 + Math.sin(a) * d;
  const p = fromFace(face, x, y), dir = tangent(p, sub(fromFace(face, x - Math.cos(a) * 4, y - Math.sin(a) * 4), p));
  w.jump(p, dir);
  for (let k = 0; k < 60; k++) { Object.assign(g.world!, { p, f: dir, dest: undefined }); W.camUp = dir; W.path = []; W.trail = []; W.talk = null; W.chat = null; step(1); }
  g.world!.p = p; g.world!.f = dir; W.camUp = dir;
  if (scout) { W.scout.goal = scout; W.scout.level = scout; }
  w.draw(); w.draw();
  out.drawImage(wc, 0, 0, 540, 960);
  shots.push(c.toDataURL('image/png')); info.push({ name: f?.name, top: f?.top, elems: f?.elems.length, tile: W.chart.tileAt(p), wade: W.wade });
}
Object.assign(window, { shots, info, done: true });
