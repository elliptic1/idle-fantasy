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
W.startBattle = noop; W.nextEnemy = 1e9; W.checkHealGoal = noop;
if (q.has('zoom')) W.zoom = W.zoomGoal = Number(q.get('zoom'));
// 2026-12-11 (sled framing): ?hud=34&tabs=30 are the rows the HUD and the tab bar cover (canvas px);
// the World keeps the sled between them, and the shot marks both bands.
const hud = Number(q.get('hud') ?? 0), tabs = Number(q.get('tabs') ?? 0);
w.setChrome(hud, tabs);
const ctx = c.getContext('2d')!;
const band = (y: number, h: number, label: string) => {
  ctx.save();
  ctx.setTransform(c.width / 180, 0, 0, c.height / 320, 0, 0);
  ctx.fillStyle = '#0c0e24c0'; ctx.fillRect(0, y, 180, h);
  ctx.fillStyle = '#ff5a5a'; ctx.fillRect(0, label === 'tab bar' ? y : y + h - 1, 180, 1);
  ctx.fillStyle = '#ffffff'; ctx.font = '7px monospace'; ctx.fillText(label, 70, y + Math.min(h - 3, 12));
  ctx.restore();
};
let f = 0;
const step = () => {
  for (let k = 0; k < 10 && f < Number(q.get('frames') ?? 240); k++, f++) w.update(1 / 30, 0);
  w.draw();
  if (f < Number(q.get('frames') ?? 240)) requestAnimationFrame(step);
  else {
    if (hud) band(0, hud, 'HUD');
    if (tabs) band(320 - tabs, tabs, 'tab bar');
    const s = W.sledShown;
    if (s) {
      ctx.save(); ctx.setTransform(c.width / 180, 0, 0, c.height / 320, 0, 0);
      ctx.strokeStyle = '#ffe14a'; ctx.lineWidth = 0.5; ctx.strokeRect(s.x0, s.y0, s.x1 - s.x0, s.y1 - s.y0);
      ctx.restore();
    }
    (window as unknown as { done: boolean; sled: unknown; lift: number }).sled = s;
    (window as unknown as { lift: number }).lift = W.lift;
    (window as unknown as { done: boolean }).done = true;
  }
};
step();
