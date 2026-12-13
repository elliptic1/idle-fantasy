// GB-137: the campfire rest in the real World view (zoom, ring, tents), frames from one rest.
import { newGame } from '../../src/economy';
import { World } from '../../src/world';

const g = newGame(0, 4242);
g.heroes[0].job = 7; g.heroes[1].job = 0; g.heroes[2].job = 8; g.heroes[3].job = 3;
for (const h of g.heroes) h.level = 30;
for (let k = 0; k < 12; k++) { g.gear[k].tier = 5; g.gear[k].level = 40; }
const noop = () => {};
const signals = new Proxy({}, { get: () => noop }) as never;
const wc = document.createElement('canvas');
const w = new World(wc, g, signals);
const W = w as unknown as Record<string, any>;
const DT = 1 / 30;
const step = (n: number) => { for (let k = 0; k < n; k++) { W.nextEnemy = 1e9; w.update(DT, 0); } };
for (let k = 0; k < 4000 && (W.battle || k < 30); k++) step(1);
W.enemy = null; W.opening = null; W.revealQueue = []; W.treasure = null;
const frames: [string, () => void][] = [
  ['walking on (before the rest)', () => {}],
  ['rest begins: zooming in, walking to the fire', () => { g.hp = 0.2; step(14); }],
  ['sat round the fire', () => step(40)],
  ['marshmallow toasting', () => step(90)],
  ['later: golden marshmallow, yawns and nods', () => step(110)],
  ['rest over: getting up, zooming out', () => { while (W.resting) step(1); step(10); }],
];
const S = 1, FW = 360, FH = 640;
const c = document.getElementById('c') as HTMLCanvasElement;
c.width = frames.length * FW * S; c.height = (FH + 30) * S;
const out = c.getContext('2d')!;
out.fillStyle = '#1d1b26'; out.fillRect(0, 0, c.width, c.height);
frames.forEach(([label, run], n) => {
  run();
  w.draw();
  out.drawImage(wc, n * FW * S, 30 * S, FW * S, FH * S);
  out.fillStyle = '#fff'; out.font = `${12 * S}px monospace`;
  out.fillText(label, n * FW * S + 6, 20 * S);
});
(window as unknown as { done: boolean }).done = true;
