// The airship by night (?hour=23&weather=clear): the party's lamps up on the deck, the light and the
// shadows they throw on the ground below (&shots=1 for a quick look). The enhanced renderer on top, the canvas fallback under it.
import { newGame } from '../../src/economy';
import { World } from '../../src/world';
import { fallback, lighting } from '../../src/dimensional/mode';
import { parkNear } from '../../src/bigworld/airship';
import { tangent, walk } from '../../src/bigworld/sphere';

const seed = 7;
const g = newGame(0, seed);
g.heroes[0].job = 7; g.heroes[1].job = 0; g.heroes[2].job = 8; g.heroes[3].job = 3;
const noop = () => {};
const signals = new Proxy({}, { get: () => noop }) as never;
const wc = document.createElement('canvas');
const w = new World(wc, g, signals);
const W = w as unknown as Record<string, any>;
const step = (n: number, dt = 1 / 30) => { for (let k = 0; k < n; k++) { W.nextEnemy = 1e9; W.nextChest = 1e9; w.update(dt, 0); } };
for (let k = 0; k < 4000 && (W.battle || k < 30); k++) step(1);
W.enemy = null; W.opening = null; W.revealQueue = []; W.treasure = null;
const ALL = { m: 1 as const, canoe: 1 as const, ship: 1 as const, airship: 1 as const };
const parked = parkNear(seed, g.world!.p, ALL)!, f = tangent(parked, g.world!.f);
g.world!.p = parked; g.world!.f = f;
W.path = []; W.trail = [];
g.world!.vehicles = ALL;
g.world!.airship = { p: parked };
g.world!.dest = { id: 'shot:far', name: 'Far Meadow', p: walk(parkNear(seed, walk(parked, f, 700).p, ALL)!, f, 30).p };
for (let k = 0; k < 600 && !(W.flight?.alt >= 1); k++) step(1, 0.1);
while (!lighting()) await new Promise(r => setTimeout(r, 50));

console.log('aloft', W.flight?.alt);

const FW = 360, FH = 640, N = Number(new URLSearchParams(location.search).get('shots') ?? 4);
const c = document.getElementById('c') as HTMLCanvasElement;
c.width = N * FW; c.height = 2 * FH;
const out = c.getContext('2d')!;
const spots: { p: number[]; f: number[]; pole: number[] }[] = [];
const shoot = (n: number, row: number) => {
  console.log('shot', n, row);
  W.scout.set('walk', true);
  w.draw(); w.draw();
  out.drawImage(wc, n * FW, row * FH, FW, FH);
};
/** Rocks and logs standing round the ship: the ones whose shadows show best. */
const gl = lighting()!, render = gl.draw;
const rocks = () => { gl.draw = noop; w.draw(); gl.draw = render; return W.casters.filter((q: any) => q.rig?.body === 'rock' && Math.abs(q.d - W.camera.dp) < 5 && q.x > 0 && q.x < 180).length; };
W.scout.set('walk', true);
for (let n = 0, tries = 0; n < N; n++) {
  // On to the next rocky ground (or, after a good look, wherever the ship is).
  do step(8, 0.25); while (rocks() < 5 && ++tries < 60);
  spots.push({ p: [...g.world!.p], f: [...g.world!.f], pole: [...W.pole] }); shoot(n, 0);
}
fallback('comparison');
spots.forEach((s, n) => { Object.assign(g.world!, { p: s.p, f: s.f }); W.pole = s.pole; step(1, 1e-4); shoot(n, 1); });
Object.assign(window, { info: { flight: W.flight && { alt: W.flight.alt, phase: W.flight.phase }, kind: W.shadowLight?.kind, lv: W.partyLv }, done: true });
