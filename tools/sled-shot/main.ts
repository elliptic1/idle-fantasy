// 2026-12-11 (KO / sled): the real World in a real canvas from a fresh save, two heroes KO'd, walked a
// few seconds so the survivors haul them on the sled (src/sled.ts). Run by tools/sled-shot.mjs.
import { newGame } from '../../src/economy';
import { World } from '../../src/world';
import * as V from '../../src/vitals';

const q = new URLSearchParams(location.search);
const kos = (q.get('ko') ?? '1,3').split(',').map(Number);
const g = newGame(Date.now(), Number(q.get('seed') ?? 7));
g.introSeen = true;
const v = V.vitalsOf(g);
for (const i of kos) { v.ko[i] = true; v.hp[i] = 0; v.mp[i] = 0; }
for (let i = 0; i < 4; i++) if (!v.ko[i]) { v.hp[i] = 0.8; v.mp[i] = 0; }   // no MP: nobody can Raise
V.bagOf(g).feathers = 0;
V.syncPool(g);
const noop = () => {};
const c = document.getElementById('c') as HTMLCanvasElement;
const w = new World(c, g, new Proxy({}, { get: () => noop }) as never);
const W = w as unknown as Record<string, any>;
W.startBattle = noop; W.nextEnemy = 1e9;
let f = 0;
const step = () => {
  for (let k = 0; k < 10 && f < Number(q.get('frames') ?? 240); k++, f++) w.update(1 / 30, 0);
  w.draw();
  if (f < Number(q.get('frames') ?? 240)) requestAnimationFrame(step);
  else (window as unknown as { done: boolean }).done = true;
};
step();
