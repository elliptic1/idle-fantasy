// A mountain crossing frame by frame in the real World view (mountains-wide, Todd 2026-12-13: "they go
// up the zigzag path on one side and then start spinning around and going back and forth"): the party
// walks from low ground over a range to low ground beyond (the crossings of tests/mountain-steady), and
// the chase view is grabbed every EVERY seconds, labelled with the time and height.
//   ?c=1 (crossing index) &back=1 (the other way) &every=8 (s); &hour=12&weather=clear as the game reads them (sky.ts)
import { newGame } from '../../src/economy';
import { World } from '../../src/world';
import { walkSample } from '../../src/bigworld/gen';
import { fromFace, tangent, tileOf } from '../../src/bigworld/sphere';

const CROSSINGS: { seed: number; face: number; from: [number, number]; to: [number, number] }[] = [
  { seed: 3, face: 2, from: [799778, 758236], to: [799895, 758238] },
  { seed: 5, face: 4, from: [223488, 591250], to: [223449, 591367] },
  { seed: 7, face: 1, from: [137050, 445788], to: [136931, 445903] },
  { seed: 4242, face: 1, from: [443786, 241987], to: [443904, 242050] },
];
const qs = new URLSearchParams(location.search);
const c0 = CROSSINGS[Number(qs.get('c') ?? 1)], back = qs.has('back');
const a = back ? c0.to : c0.from, b = back ? c0.from : c0.to;
const g = newGame(0, c0.seed);
g.heroes[0].job = 7; g.heroes[1].job = 0; g.heroes[2].job = 8; g.heroes[3].job = 3;
for (const h of g.heroes) h.level = 30;
const noop = () => {};
const wc = document.createElement('canvas');
const w = new World(wc, g, new Proxy({}, { get: () => noop }) as never);
const W = w as unknown as Record<string, any>;
const DT = 1 / 30, EVERY = Number(qs.get('every') ?? 8);
const calm = () => { W.nextEnemy = 1e12; W.enemy = null; W.nextChest = 1e12; W.treasure = null; W.talk = null; W.chat = null; };
for (let k = 0; k < 30; k++) { calm(); w.update(DT, 0); }
const from = fromFace(c0.face, a[0] + 0.5, a[1] + 0.5), to = fromFace(c0.face, b[0] + 0.5, b[1] + 0.5);
w.jump(from, tangent(from, [to[0] - from[0], to[1] - from[1], to[2] - from[2]]));
w.setDestination({ id: 'x', name: 'Farside', p: to });
const FW = 360, FH = 640, shots: string[] = [], info: { t: number; alt: number }[] = [];
const cv = document.getElementById('c') as HTMLCanvasElement;
cv.width = FW; cv.height = FH;
const out = cv.getContext('2d')!;
const o = { tile: 0, alt: 0 };
const grab = () => {
  w.draw();
  out.drawImage(wc, 0, 0, FW, FH);
  const t = tileOf(W.pos); walkSample(c0.seed, t.face, t.i, t.j, o);
  out.fillStyle = 'rgba(0,0,0,0.6)'; out.fillRect(0, FH - 34, FW, 34);
  out.fillStyle = '#fff'; out.font = '16px sans-serif';
  out.fillText(`seed ${c0.seed}${back ? ' (back)' : ''}  t ${W.clock.toFixed(0)} s  height ${o.alt.toFixed(0)}${W.pathHold ? '  on the mountain path' : ''}`, 10, FH - 12);
  shots.push(cv.toDataURL('image/png')); info.push({ t: +W.clock.toFixed(1), alt: +o.alt.toFixed(1) });
};
let next = 0;
for (let f = 0; f < 300 * 30 && g.world!.dest; f++) {
  calm(); w.update(DT, 0);
  if (W.clock >= next) { grab(); next = W.clock + EVERY; }
}
grab();
(window as any).shots = shots;
(window as any).info = { arrived: !g.world!.dest, secs: +W.clock.toFixed(0), frames: info };
(window as any).done = true;
