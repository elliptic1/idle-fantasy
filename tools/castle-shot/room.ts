// A castle room in the game itself, at phone size (412x915): the party stands in the room asked for.
// Run by tools/castle-room.mjs.   ?castle=<index among the seed's intact castles>&room=<room kind>[&n=<which one>]&seed=4242
import { newGame } from '../../src/economy';
import { World } from '../../src/world';
import { castleOf, REGION_COUNT } from '../../src/bigworld/gen';

const q = new URLSearchParams(location.search);
const seed = Number(q.get('seed') ?? 4242), want = q.get('room') ?? 'throne', nth = Number(q.get('n') ?? 0);
const noop = () => {};
const signals = new Proxy({}, { get: () => noop }) as never;
const c = document.getElementById('c') as HTMLCanvasElement;
const out = c.getContext('2d')!;
const list: { id: string; name: string; region: number }[] = [];
for (let id = 0; id < REGION_COUNT; id++) { const k = castleOf(seed, id); if (k && !k.ruined) list.push({ id: `c:${id}`, name: k.name, region: id }); }
const g = newGame(0, seed);
g.heroes[0].job = 7; g.heroes[1].job = 0; g.heroes[2].job = 8; g.heroes[3].job = 3;
for (const h of g.heroes) h.level = 30;
const wc = document.createElement('canvas');
const w = new World(wc, g, signals), W = w as unknown as Record<string, any>;
const DT = 1 / 30;
let info = 'no such room';
// The first castle from `castle` on that has the room.
for (let k = Number(q.get('castle') ?? 0), tries = 0; tries < list.length; k++, tries++) {
  const p = list[k % list.length];
  W.enterInterior({ id: p.id, kind: 'castle', name: p.name, region: p.region, p: w.pos });
  const s = W.inside;
  const rooms: { kind: string; name: string; x: number; y: number; w: number; h: number; hidden?: boolean }[] = s.map.rooms;
  const ri = rooms.map((r, i) => i).filter(i => rooms[i].kind === want && !rooms[i].hidden)[nth];
  if (ri === undefined) { W.inside = null; continue; }
  for (let t = 0; t < 45; t++) { w.update(DT, 0); if (W.battle) W.battle = null; }
  const spot = s.map.spots.find((sp: { room?: number }) => sp.room === ri)?.at ?? { x: rooms[ri].x + (rooms[ri].w >> 1), y: rooms[ri].y + (rooms[ri].h >> 1) };
  const hold = () => { s.x = spot.x; s.y = spot.y; s.cell = { ...spot }; s.route = []; s.trail = [spot, { x: spot.x, y: spot.y + 1 }, { x: spot.x - 1, y: spot.y + 1 }, { x: spot.x + 1, y: spot.y + 1 }]; s.goal = null; s.wait = 9; s.camX = spot.x; s.camY = spot.y; if (s.fade) s.fade = null; };
  for (let t = 0; t < 40 && W.inside; t++) { hold(); w.update(DT, 0); if (W.battle) W.battle = null; }
  hold();
  info = `${p.name} · ${s.plan.theme} · ${rooms[ri].name} (${want}) · ${s.map.w}x${s.map.h}`;
  break;
}
w.draw();
c.width = 412; c.height = 915;
out.fillStyle = '#07060c'; out.fillRect(0, 0, 412, 915);
out.imageSmoothingEnabled = false;
const h = Math.round(412 * wc.height / wc.width);
out.drawImage(wc, 0, Math.round((915 - h) / 2), 412, h);
(window as unknown as { info: string }).info = info;
(window as unknown as { done: boolean }).done = true;
