// The lava fields from the airship at several altitudes (?alts=0,0.5,1&hour=23&spots=seed:region:dx:dy,...):
// one column per altitude (0 low .. 1 the highest view), one row per spot. Real World view, no fights.
import { newGame } from '../../src/economy';
import { World } from '../../src/world';
import { lighting } from '../../src/dimensional/mode';
import { parkNear } from '../../src/bigworld/airship';
import { nearestLand, offset, planet } from '../../src/bigworld/gen';
import { tangent, walk } from '../../src/bigworld/sphere';

const q = new URLSearchParams(location.search);
const alts = (q.get('alts') ?? '0,0.5,1').split(',').map(Number);
const spots = (q.get('spots') ?? '4242:1169:0:0,7:787:0:0').split(',').map(s => s.split(':').map(Number));
const noop = () => {};
const FW = 360, FH = 640;
const c = document.getElementById('c') as HTMLCanvasElement;
c.width = alts.length * FW; c.height = spots.length * FH;
const out = c.getContext('2d')!, ms: number[] = [];
const ALL = { m: 1 as const, canoe: 1 as const, ship: 1 as const, airship: 1 as const };
for (let row = 0; row < spots.length; row++) {
  const [seed, region, dx, dy] = spots[row];
  const g = newGame(0, seed), wc = document.createElement('canvas');
  const w = new World(wc, g, new Proxy({}, { get: () => noop }) as never), W = w as unknown as Record<string, any>;
  const step = (n: number, dt = 1 / 30) => { for (let k = 0; k < n; k++) { W.nextEnemy = 1e9; W.nextChest = 1e9; w.update(dt, 0); } };
  for (let k = 0; k < 4000 && (W.battle || k < 30); k++) step(1);
  W.enemy = null; W.opening = null; W.revealQueue = []; W.treasure = null;
  const parked = parkNear(seed, g.world!.p, ALL)!, f = tangent(parked, g.world!.f);
  Object.assign(g.world!, { p: parked, f, vehicles: ALL, airship: { p: parked } });
  W.path = []; W.trail = [];
  g.world!.dest = { id: 'shot:far', name: 'Far Meadow', p: walk(parkNear(seed, walk(parked, f, 900).p, ALL)!, f, 30).p };
  for (let k = 0; k < 600 && !(W.flight?.alt >= 1); k++) step(1, 0.1);
  for (let k = 0; k < 200 && !lighting(); k++) await new Promise(r => setTimeout(r, 50));   // (without WebGL: the canvas fallback)
  // Over the lava fields, on the way.
  const p = nearestLand(seed, offset(planet(seed).regions[region].p, dx, dy), 400);
  Object.assign(g.world!, { p, f: tangent(p, f) });
  W.pole = tangent(p, W.pole ?? f);
  for (let col = 0; col < alts.length; col++) {
    step(60, 1 / 30); W.scout.nudge(4 * alts[col] - W.scout.goal); W.scout.level = W.scout.goal; step(2, 1 / 30);
    for (let k = 0; k < 34; k++) { const t0 = performance.now(); w.update(1e-4, 0); w.draw(); ms.push(performance.now() - t0); W.g3.lavaFar?.build(400, true); }   // the far cells and lava fill in
    out.drawImage(wc, col * FW, row * FH, FW, FH);
    console.log('shot', row, col, 'level', W.scout.level, 'ground ms', W.perf.ground.toFixed(1), 'worst', Math.max(...ms.splice(0)).toFixed(0), 'flight', !!W.flight);
  }
}
Object.assign(window, { done: true });
