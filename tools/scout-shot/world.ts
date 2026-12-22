// The real World view from the scout camera (bird's-eye by default), for judging how clean the land reads
// from up high. ?seed=7&n=0 picks the n-th best spot of a kind (?kind=snow|forest|coast), ?level= the scout level.
import { newGame } from '../../src/economy';
import { newQuality } from '../../src/bigworld/quality';
import { World } from '../../src/world';
import { BLOCKED, WATER, offset, planet, skyCell, SKY_CELL, tileAt } from '../../src/bigworld/gen';
import { groveOf } from '../../src/bigworld/skyline';
import { tangent, tileOf, sub, type V3 } from '../../src/bigworld/sphere';

const qs = new URLSearchParams(location.search);
const seed = Number(qs.get('seed') ?? 7), pick = Number(qs.get('n') ?? 0), kind = qs.get('kind') ?? 'snow', level = Number(qs.get('level') ?? 2);
const g = newGame(0, seed);
g.heroes[0].job = 7; g.heroes[1].job = 0; g.heroes[2].job = 8; g.heroes[3].job = 3;
for (const h of g.heroes) h.level = 30;
const noop = () => {};
const wc = document.createElement('canvas');
const w = new World(wc, g, new Proxy({}, { get: () => noop }) as never);
const W = w as unknown as Record<string, any>;
const step = (n: number) => { for (let k = 0; k < n; k++) { W.nextEnemy = 1e9; W.nextChest = 1e9; w.update(1 / 30, 0); } };
for (let k = 0; k < 4000 && (W.battle || k < 30); k++) step(1);
W.enemy = null; W.opening = null; W.revealQueue = []; W.treasure = null;

// Spots: open ground whose view ahead mixes groves with snow and rock (snow), water (coast) or more groves (forest).
const t00 = performance.now();
const spawn = planet(seed).spawn, spots: { p: V3; score: number; pal: number }[] = [];
for (let r = 60; r < 6000; r += 220) for (let a = 0; a < 16; a++) {
  const p = offset(spawn, Math.cos(a * Math.PI / 8) * r, Math.sin(a * Math.PI / 8) * r), t0 = tileOf(p);
  const t = tileAt(seed, t0.face, t0.i, t0.j);
  if (BLOCKED[t] || WATER[t]) continue;
  let grove = 0, other = 0, n = 0, pal = 0;
  for (let y = -20; y <= 140; y += 40) for (let x = -40; x <= 40; x += 40) {
    const q = tileOf(offset(p, x, -y)), ci = Math.floor(q.i / SKY_CELL), cj = Math.floor(q.j / SKY_CELL), c = skyCell(seed, q.face, ci, cj);
    n++; grove += groveOf(seed, q.face, ci, cj, c) > 0.4 ? 1 : 0; pal = c.palA;
    if (kind === 'snow' ? c.snow || c.mountain : kind === 'coast' ? c.water : false) other++;
  }
  spots.push({ p, pal, score: kind === 'forest' ? grove / n : Math.min(grove / n, 0.45) + Math.min(other / n, 0.45) });
}
spots.sort((a, b) => b.score - a.score);
const tSpots = performance.now() - t00;
const best: typeof spots = [];
for (const s of spots) { if (best.every(o => Math.hypot(o.p[0] - s.p[0], o.p[1] - s.p[1], o.p[2] - s.p[2]) > 0.03)) best.push(s); if (best.length > pick) break; }
const s = best[Math.min(pick, best.length - 1)];
const f = tangent(s.p, sub(offset(s.p, 0, -50), s.p));
const hold = () => { g.world!.p = s.p; g.world!.f = f; g.world!.dest = undefined as never; W.path = []; W.trail = []; W.talk = null; W.talker = null; W.chat = null; W.battle = null; W.enemy = null; };
W.jump(s.p, f); hold(); step(60);
hold(); W.scout.set('bird', true); W.scout.level = W.scout.goal = level; step(1); hold(); W.scout.level = W.scout.goal = level;
const mode = await import('../../src/dimensional/mode');
if (qs.has('classic')) mode.fallback('classic');
else for (let k = 0; k < 200 && !mode.lighting(); k++) await new Promise(r => setTimeout(r, 50));
Object.assign(W.perf, newQuality(Number(qs.get('q') ?? 0)));
for (let k = 0; k < 60; k++) w.draw();   // the far field fills in and fades in
const c = document.getElementById('c') as HTMLCanvasElement;
c.width = 720; c.height = 1280;
const x = c.getContext('2d')!; x.imageSmoothingEnabled = false; x.drawImage(wc, 0, 0, 720, 1280);
const g3 = W.g3, ms: number[] = [];
for (let k = 0; k < 40; k++) { const t = performance.now(); g3.render(g3.input); ms.push(performance.now() - t); }
ms.sort((a, b) => a - b);
(window as any).info = { spotsMs: tSpots | 0, totalMs: performance.now() | 0, pal: s.pal, score: +s.score.toFixed(2), level: W.scout.level, ms: +ms[20].toFixed(2) };
(window as any).done = true;
