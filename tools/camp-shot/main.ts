// GB-137 contact sheet: the campfire rest drawn with the game's own camp-scene.ts / camp-draw.ts
// layers (the same ones world.ts draws), frozen at chosen moments. Run by tools/camp-shot.mjs.
import { newGame } from '../../src/economy';
import { CampScene } from '../../src/camp-scene';
import { campLayers } from '../../src/camp-draw';
import { setBase } from '../../src/projection';

const S = 2, PW = 170, PH = 130, HS = 1.5;
const g = newGame(0, 4242);
g.heroes[0].job = 7; g.heroes[1].job = 0; g.heroes[2].job = 8; g.heroes[3].job = 3;
for (let k = 0; k < 12; k++) { g.gear[k].tier = 5; g.gear[k].level = 40; }
const from = (i: number) => ({ x: (i - 1.5) * 15, y: 24 - (i % 2) * 5 });
const shots: { label: string; at: number; out?: number; seed?: number }[] = [
  { label: 'walking in to the fire', at: 0.55 },
  { label: 'sat in a ring, marshmallow out', at: 1.6 },
  { label: 'marshmallow toasting (early)', at: 3.2 },
  { label: 'marshmallow golden-brown (late)', at: 8.5 },
  { label: 'idle: warming hands / nod / yawn', at: 5.3 },
  { label: 'another rest: new holder, new tents', at: 4.4, seed: 77 },
  { label: 'idle motions (later)', at: 6.9 },
  { label: 'rest over: getting up, zooming out', at: 6, out: 0.35 },
  { label: 'zoomed out again', at: 6, out: 0.9 },
];
const COLS = 3, ROWS = Math.ceil(shots.length / COLS);
const c = document.getElementById('c') as HTMLCanvasElement;
c.width = COLS * PW * 2 * S; c.height = ROWS * (PH + 12) * 2 * S;
const out = c.getContext('2d')!;
out.imageSmoothingEnabled = false;
out.fillStyle = '#1d1b26'; out.fillRect(0, 0, c.width, c.height);
const off = document.createElement('canvas'); off.width = PW * 2; off.height = PH * 2;
const ctx = off.getContext('2d')!;
shots.forEach((sh, n) => {
  const sc = new CampScene();
  let clock = 0;
  const step = (dt: number, resting: boolean) => { clock += dt; sc.update(dt, resting, true, sh.seed ?? 4242); };
  if (sh.seed) step(1 / 60, true), step(1 / 60, false), (() => { for (let k = 0; k < 120; k++) step(1 / 60, false); })();
  for (let t = 0; t < sh.at; t += 1 / 60) step(1 / 60, true);
  if (sh.out) for (let t = 0; t < sh.out; t += 1 / 60) step(1 / 60, false);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  // dusky grass, darker as the camera comes in
  ctx.fillStyle = '#5f8a4a'; ctx.fillRect(0, 0, off.width, off.height);
  ctx.globalAlpha = 0.35 * sc.k; ctx.fillStyle = '#10142a'; ctx.fillRect(0, 0, off.width, off.height); ctx.globalAlpha = 1;
  const z = HS * (1 + 0.3 * sc.k);
  ctx.setTransform(2 * z, 0, 0, 2 * z, PW, PH * 2 * 0.7); setBase(ctx, 2);
  const layers = campLayers(ctx, g, sc, clock, from);
  layers.sort((a, b) => a.y - b.y).forEach(l => l.draw());
  const cx = (n % COLS) * PW * 2 * S, cy = Math.floor(n / COLS) * (PH + 12) * 2 * S;
  out.drawImage(off, 0, 0, PW * 2, PH * 2, cx, cy + 12 * 2 * S, PW * 2 * S, PH * 2 * S);
  out.fillStyle = '#fff'; out.font = `${11 * S}px monospace`;
  out.fillText(`${sh.label}  (holder: hero ${sc.holder}, k ${sc.k.toFixed(2)})`, cx + 6 * S, cy + 16 * S);
});
(window as unknown as { done: boolean }).done = true;
