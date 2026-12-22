// Canyon ramps in the real World view: the party on a crossing's ramp with stepped cliffs close beside it.
// ?seed, face, i, j: the tile; deg: the heading (degrees in face axes). tools/canyon-shot/spots.ts finds some.
import { newGame } from '../../src/economy';
import { World } from '../../src/world';
import { fromFace, sub, tangent } from '../../src/bigworld/sphere';

const qs = new URLSearchParams(location.search);
const seed = Number(qs.get('seed') ?? 7);
const g = newGame(0, seed);
for (const h of g.heroes) h.level = 30;
const wc = document.createElement('canvas');
const w = new World(wc, g, new Proxy({}, { get: () => () => {} }) as never);
const W = w as unknown as Record<string, any>;
const step = (n: number) => { for (let k = 0; k < n; k++) { W.nextEnemy = 1e9; W.nextChest = 1e9; w.update(1 / 30, 0); } };
for (let k = 0; k < 4000 && (W.battle || k < 30); k++) step(1);
W.enemy = null; W.opening = null; W.revealQueue = []; W.treasure = null;

const [face, i, j, deg] = ['face', 'i', 'j', 'deg'].map(k => Number(qs.get(k)));
const p = fromFace(face, i + 0.5, j + 0.5), a = deg * Math.PI / 180;
const s = { p }, f = tangent(p, sub(fromFace(face, i + 0.5 + Math.cos(a) * 4, j + 0.5 + Math.sin(a) * 4), p));
const hold = () => { g.world!.p = s.p; g.world!.f = f; g.world!.dest = undefined as never; W.path = []; W.trail = []; W.talk = null; W.talker = null; W.chat = null; };
hold(); step(150); hold(); step(2); hold(); step(1);
const mode = await import('../../src/dimensional/mode');
if (qs.has('classic')) mode.fallback('classic');
else for (let k = 0; k < 200 && !mode.lighting(); k++) await new Promise(r => setTimeout(r, 50));
w.draw();
const c = document.getElementById('c') as HTMLCanvasElement;
c.width = 720; c.height = 1280;
const out = c.getContext('2d')!;
out.imageSmoothingEnabled = false;
out.drawImage(wc, 0, 0, 720, 1280);
const g3 = W.g3, inp = g3.input, times: number[] = [];
for (let k = 0; k < 40; k++) { const t = performance.now(); g3.render(inp); times.push(performance.now() - t); }
times.sort((a, b) => a - b);
(window as any).info = { start: g3.marchStart, step: inp.step, ms: +times[20].toFixed(2) };
(window as any).done = true;
