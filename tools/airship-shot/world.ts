// The airship (airship.ts) in the real World view: walking back to where it is parked, lift-off, in
// flight (the flight theme's scene), setting down on clear ground, and parked there as the party walks in.
import { newGame } from '../../src/economy';
import { World } from '../../src/world';
import { parkNear } from '../../src/bigworld/airship';
import { tangent, walk } from '../../src/bigworld/sphere';

const seed = 7;
const g = newGame(0, seed);
g.heroes[0].job = 7; g.heroes[1].job = 0; g.heroes[2].job = 8; g.heroes[3].job = 3;
for (const h of g.heroes) h.level = 30;
for (let k = 0; k < 12; k++) { g.gear[k].tier = 5; g.gear[k].level = 40; }
const noop = () => {};
const signals = new Proxy({}, { get: () => noop }) as never;
const wc = document.createElement('canvas');
const w = new World(wc, g, signals);
const W = w as unknown as Record<string, any>;
const DT = 1 / 30;
const step = (n: number, dt = DT) => { for (let k = 0; k < n; k++) { W.nextEnemy = 1e9; W.nextChest = 1e9; w.update(dt, 0); } };
for (let k = 0; k < 4000 && (W.battle || k < 30); k++) step(1);
W.enemy = null; W.opening = null; W.revealQueue = []; W.treasure = null;
const ALL = { m: 1 as const, canoe: 1 as const, ship: 1 as const, airship: 1 as const };
const f0 = g.world!.f;
// The nearest clear ground to home (the tutorial dungeon's approach round it is walk-only), and the
// party a few tiles off it, facing it.
const parked = parkNear(seed, g.world!.p, ALL)!;
g.world!.p = walk(parked, f0, -10).p; g.world!.f = tangent(g.world!.p, f0);
W.path = []; W.trail = [];
const f = g.world!.f;
const target = parkNear(seed, walk(parked, f, 700).p, ALL)!;
g.world!.vehicles = { m: 1, canoe: 1, ship: 1, airship: 1 };
g.world!.airship = { p: parked };
g.world!.dest = { id: 'shot:far', name: 'Far Meadow', p: walk(target, tangent(target, f), 30).p };
const frames: [string, () => void][] = [
  ['walking back to the parked airship', () => step(45)],
  ['all aboard: lift-off', () => { for (let k = 0; k < 3000 && !W.flight; k++) step(1); step(45); }],
  ['in flight: no fights up here', () => { for (let k = 0; k < 3000 && W.flight && W.flight.alt < 1; k++) step(1); step(300); }],
  ['setting down on clear ground', () => { for (let k = 0; k < 4000 && W.flight && W.flight.phase < 2; k++) step(1, 0.25); step(30); }],
  ['parked; the party walks on in', () => { for (let k = 0; k < 3000 && W.flight; k++) step(1); step(150); }],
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
