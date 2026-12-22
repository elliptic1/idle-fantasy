// The party at sea in the real World view (ship crew, Todd 2026-12-14: "the boat needs to be pointed to
// where they're going, and they should all be doing different jobs on the boat"): boarding from the
// shore, under way, turning both ways, day and night, a lake in the canoe, and landfall. Also times
// World.draw and the boat's own draw at sea (perf.step 1 and 3).
//   PLAYWRIGHT=... [ONLY=sea|lake|perf|fight|avoid|marvels|tap] [KEY=name part] [AWAY=tiles] node tools/sea-shot.mjs [outdir] [tag]
import { newGame } from '../../src/economy';
import { World } from '../../src/world';
import { storyRoute } from '../../src/bigworld/story-route';
import { oceanAt } from '../../src/bigworld/water';
import { angle, RADIUS, tangent, turn, walk, type V3 } from '../../src/bigworld/sphere';

const seed = 7, QS = new URLSearchParams(location.search), ONLY = QS.get('only');   // read before hour() rewrites the address
const g = newGame(0, seed);
g.heroes[0].job = 7; g.heroes[1].job = 0; g.heroes[2].job = 8; g.heroes[3].job = 3;   // paladin, warrior, ranger, black mage
for (const h of g.heroes) h.level = 30;
const noop = () => {};
const wc = document.createElement('canvas');
const w = new World(wc, g, new Proxy({}, { get: () => noop }) as never);
const W = w as unknown as Record<string, any>;
const DT = 1 / 30;
const calm = () => { W.nextEnemy = 1e12; W.enemy = null; W.nextChest = 1e12; W.treasure = null; W.talk = null; W.chat = null; };
const step = (n: number) => { for (let k = 0; k < n; k++) { calm(); w.update(DT, 0); } };
const step0 = (n: number) => { for (let k = 0; k < n; k++) w.update(DT, 0); };
const hour = (h: number) => { history.replaceState(null, '', `${location.pathname}?hour=${h}&weather=clear`); W.skyAt = -1e15; };
hour(11);
step(30);
g.world!.vehicles = { m: 1, canoe: 1, ship: 1 };
const route = storyRoute(seed), from: V3 = route[3].site.p, to: V3 = route[4].giver.p;
// The shore on the way: first ocean along the great circle, and the last ocean before the far side.
let shore = -1, far = -1;
const total = Math.floor(angle(from, to) * RADIUS), f0 = tangent(from, to);
for (let d = 0; d < total; d += 2) { const sea = oceanAt(seed, walk(from, f0, d).p); if (sea && shore < 0) shore = d; if (sea) far = d; }
const FW = 412, FH = 732, shots: string[] = [], info: Record<string, any> = { shore, far, total };
const at = (d: number) => walk(from, f0, d);
/** The exact water's edge near coarse distance d (the walking chart's water kinds): the first ocean
 * cell going `dir` (+1 out to sea, -1 back toward land from the sea). */
const edge = (d: number, want: number) => {
  const a = at(d); w.jump(a.p, a.f); step(1);
  const ks: number[] = [];
  for (let k = -60; k <= 60; k++) ks.push(W.kindAt(walk(a.p, a.f, k).p));
  for (let k = -59; k <= 60; k++) if ((ks[k + 60] === 3) === (want === 3) && (ks[k + 59] === 3) !== (want === 3)) return walk(a.p, a.f, k - 10);
  return a;
};

const cv = document.getElementById('c') as HTMLCanvasElement;
cv.width = FW; cv.height = FH;
const out = cv.getContext('2d')!;
const grab = (label: string) => {
  w.draw();
  out.drawImage(wc, 0, 0, FW, FH);
  out.fillStyle = 'rgba(0,0,0,0.6)'; out.fillRect(0, FH - 30, FW, 30);
  out.fillStyle = '#fff'; out.font = '15px sans-serif';
  out.fillText(`${label}  boatT ${(+W.boatT).toFixed(2)} ${W.vessel}${W.deck ? ` yaw ${(W.deck.yaw * 57.3).toFixed(0)} lee ${W.deck.lee.toFixed(1)}` : ''}${W.battle ? ' FIGHT' : ''}`, 8, FH - 10);
  shots.push(cv.toDataURL('image/png'));
};
const go = (p: V3, f: V3, dest: V3) => { w.jump(p, f); w.setDestination({ id: 'x', name: 'Farside', p: dest }); };
const turnTo = (deg: number) => {
  const p: V3 = W.pos, f: V3 = W.heading, r = tangent(p, [p[1] * f[2] - p[2] * f[1], p[2] * f[0] - p[0] * f[2], p[0] * f[1] - p[1] * f[0]]);
  const a = deg * Math.PI / 180, d = tangent(p, [f[0] * Math.cos(a) - r[0] * Math.sin(a), f[1] * Math.cos(a) - r[1] * Math.sin(a), f[2] * Math.cos(a) - r[2] * Math.sin(a)]);
  w.setDestination({ id: 'x' + deg, name: 'Turn', p: walk(p, d, 300).p });
};
/** Mean World.draw ms over n frames, with the vessel and crew drawn and without (the difference is their cost). */
const time = (n: number) => {
  const run = (skip: boolean) => {
    if (skip) W.drawBoat = () => {};
    let t = 0;
    for (let k = 0; k < n; k++) { calm(); w.update(DT, 0); const t0 = performance.now(); w.draw(); t += performance.now() - t0; }
    if (skip) delete W.drawBoat;
    return t / n;
  };
  run(false);
  const a = run(false), c = run(false);
  // The vessel and crew alone: drawBoat rendered straight away (not queued with the scene), 600 times.
  const ctx = W.ctx as CanvasRenderingContext2D;
  const now = (s: { x: number; y: number }, k: number, render: () => void) => { ctx.save(); ctx.translate(s.x, s.y); ctx.scale(k, k); render(); ctx.restore(); };
  const bench = () => { const t0 = performance.now(); for (let k = 0; k < 600; k++) { W.clock += 1 / 30; W.drawBoat(now, { x: 90, y: 256, d: 0 }, 1, 1); } return (performance.now() - t0) / 600; };
  bench();
  const b = Math.min(bench(), bench(), bench());
  return { draw: +((a + c) / 2).toFixed(3), boat: +b.toFixed(3), boatT: W.boatT };
};
/** A fight where the party floats: easing in, staged, and easing out again (heroes stay in the vessel). */
const fight = (label: string, group: boolean) => {
  const look = (k: number) => ({ archetype: k, hue: 200 + k * 30, size: group ? 1 : 2, seed: 7 + k });
  W.startBattle({ p: w.ahead(3), look: look(3), name: 'Foe', boss: false, level: 30, ...(group ? { group: [0, 1, 2].map(k => ({ look: look(k), name: 'Foe', side: (k - 1) * 1.4, fwd: 1.9, level: 30 })) } : {}) });
  const b = W.battle, play = (n: number) => { for (let k = 0; k < n; k++) { if (!W.battle) calm(); w.update(DT, 0); w.draw(); } };   // the stage eases as it is drawn
  for (const m of b.foes) m.hp = m.max = 1e9;
  b.hp = b.max = 1e9;
  play(9); grab(`${label} in`);
  for (let k = 0; k < 4; k++) { play(22); grab(`${label} ${k}`); }
  info[label] = { boat: W.boat, vessel: W.vessel };
  W.battle = null; play(10); grab(`${label} out`); play(30); grab(`${label} after`);
};
if (ONLY === 'marvels') {
  // Every sea landmark (sea3d.ts) set down ahead of the ship, two of each; the isles on the beach.
  const { SEA_KEYS, seaOnLand } = await import('../../src/bigworld/sea3d'), { seaStructure } = await import('../../src/bigworld/gen');
  const want = QS.get('key') ?? '', away = Number(QS.get('away') ?? 11), night = QS.get('night');
  const s = edge(shore, 3), wet = walk(s.p, s.f, 70), dry = walk(s.p, s.f, -22);
  if (night) hour(23);
  W.perf.step = Number(QS.get('step') ?? 1); W.perf.lock = true;
  let n = 0;
  for (const key of SEA_KEYS.filter(k => k.toLowerCase().includes(want.toLowerCase()))) for (let v = 0; v < 2; v++) {
    const land = seaOnLand(key), c = land ? dry : wet;
    w.jump(c.p, c.f); step(3);
    if (!land) { W.boat = true; W.vessel = 'ship'; W.boatT = 1; W.updateBoat = (dt: number) => { W.boat = true; W.vessel = 'ship'; W.boatT = 1; W.deckScene(dt); }; step(2); } else { delete W.updateBoat; W.boat = false; W.boatT = 0; }
    const kind = key === 'lair' ? 'lair' : land ? 'island' : /Gull|Anchor|Lantern|Promise|Dolphin|Widow/.test(key) ? 'wreck' : 'marvel';
    const region = kind === 'lair' ? W.planet.regions.findIndex((r: any) => r.sea) : W.region, p = walk(W.pos, turn(W.pos, W.heading, land ? 0 : v ? 0.42 : -0.42), away).p;
    const poi = { id: `qa:${n++}`, kind, name: kind === 'wreck' ? `Wreck of the ${key}` : kind === 'marvel' ? `The ${key}` : key, p, region };
    const t0 = performance.now(), st = seaStructure(seed, poi as never)!, ms = performance.now() - t0, half = W.chart.n / 2;
    W.chart.structs.push({ s: st, ox: st.i - W.chart.ai + half + 0.5, oy: st.j - W.chart.aj + half + 0.5 });
    (info.parts ??= {})[`${key} ${v}`] = `${st.elems.length} parts, R ${st.R.toFixed(1)}, top ${st.top.toFixed(1)}, ${ms.toFixed(0)} ms`;
    const hi: number[] = []; for (let k = 0; k < 9; k++) { w.draw(); hi.push(W.g3.hiMs); } (info.draw ??= {})[`${key} ${v}`] = +hi.sort((a, b) => a - b)[4].toFixed(1);   // the sculpture's own ms
    grab(key);
  }
} else if (ONLY === 'tap') {
  // Real sea landmarks from the deck, near and far, their tap areas outlined (world.ts marks).
  const { generateChunk, WATER, seaStructure } = await import('../../src/bigworld/gen'), { hitRect } = await import('../../src/bigworld/fieldtap');
  const want = new Set(['marvel', 'wreck', 'island']);
  for (let face = 0; face < 6 && want.size; face++) for (let cy = 5; cy < 125; cy += 17) for (let cx = 5; cx < 125; cx += 13) for (const q of generateChunk(seed, face, cx, cy).pois) {
    const f0 = tangent(q.p, [0.3, 0.5, 0.8]);
    if (!want.has(q.kind)) continue;
    w.jump(walk(q.p, f0, 70).p, f0); step(1);
    if (!WATER[W.chart.tileAt(W.pos)]) continue;
    want.delete(q.kind); seaStructure(seed, q);
    for (const off of [70, 40, 26, 18, 10]) {
      const at = walk(q.p, f0, off).p, f = tangent(at, [q.p[0] - at[0], q.p[1] - at[1], q.p[2] - at[2]]), end = walk(at, f, 900).p;
      g.world!.voyage = undefined; w.jump(at, f);
      g.world!.voyage = { from: { h: 'x', p: end }, to: { h: 'y', p: end }, name: 'Farside', route: [end, end] };
      W.checkPlaces = noop; step(2);
      grab(`${q.kind} ${off}`);
      const x = out, K = FW / 180, m = W.marks.filter((k: any) => k.lm.id === q.id);
      x.strokeStyle = '#f0f'; x.lineWidth = 2;
      for (const k of m) { const b = k.box, r = hitRect({ kind: 'place', id: '', x: b.x + b.w / 2, y: b.y + b.h, w: b.w, h: b.h, d: k.d }, K); x.strokeRect(r.x * K, (r.y - W.lift) * K, r.w * K, r.h * K); }
      shots[shots.length - 1] = cv.toDataURL('image/png');
      const b = m.at(-1)?.box;
      (info.others ??= {})[`${q.kind} ${off}`] = W.marks.filter((k: any) => k.lm.id !== q.id).map((k: any) => `${k.lm.kind} ${k.lm.name} ${k.d.toFixed(0)} ${k.box.w.toFixed(0)}x${k.box.h.toFixed(0)}`);
      (info.taps ??= {})[`${q.kind} ${off}`] = b ? [m.length, w.tap(b.x + b.w / 2, b.y + b.h / 2 - W.lift, K), W.seaMark?.id === q.id] : 'no box';
    }
  }
} else if (ONLY === 'avoid') {
  // The ship under sail past a sea marvel and an enemy group lying on its course (seaway.ts).
  const s = edge(shore, 3), out = walk(s.p, s.f, 12), goal = walk(out.p, out.f, 400).p;
  w.jump(out.p, out.f); step(5);
  g.world!.voyage = { from: { h: 'x', p: s.p }, to: { h: 'y', p: goal }, name: 'Farside', route: [goal] };
  step(30);
  const { SPECIES, HOME } = await import('../../src/monsters/species'), { lookOf } = await import('../../src/monsters/spawn');
  const ids = ['storm-ray', 'reef-golem', 'brine-drake', 'ghost-ship', 'drift-jelly', 'sea-serpent'];
  for (const [n, id] of ids.entries()) {
    const sp = SPECIES.find(x => x.id === id)!;
    const foe = { p: w.ahead(13, 0.3), look: lookOf(sp, 5 + n, 1), name: sp.name, boss: false, level: 1, traits: { temper: 'passive', aggro: 0, speed: 1 }, pick: { choice: 'ignore', why: 'urgent' } };
    let near = Infinity;
    for (let k = 0; k < 300; k++) {
      W.nextEnemy = 1e12; W.nextChest = 1e12; W.enemy = foe; w.update(DT, 0);
      near = Math.min(near, angle(W.pos, foe.p) * RADIUS);
      if (n < 1 ? k % 40 === 30 : k === 75) grab(`${sp.name} ${(angle(W.pos, foe.p) * RADIUS).toFixed(1)}`);
    }
    info[id] = near;
  }
  void HOME;
} else if (ONLY === 'fight') {
  const s = edge(shore, 3); go(s.p, s.f, to); step(150);
  // Held afloat out at sea (boarding itself needs a harbour and a voyage): only the fight's picture matters here.
  for (const h of g.heroes) h.level = 400;
  const afloat = (vessel: string) => { W.updateBoat = (dt: number) => { W.boat = true; W.vessel = vessel; W.boatT = 1; W.deckScene(dt); }; step(20); };
  afloat('ship'); fight('ship lone', false); fight('ship group', true); hour(23); step(2); fight('ship night', false); hour(11); step(2);
  afloat('canoe'); fight('canoe', false);
} else if (ONLY !== 'lake') {
// 1. Out at sea on the stretch's great circle.
const s0 = edge(shore, 3);
go(s0.p, s0.f, to);
info.start = { kind: W.kindAt(W.pos), boat: W.boat, boatT: W.boatT };
// 2. Under way: straight, then turning each way.
step(150);
if (ONLY === 'perf') { W.perf.step = 1; W.perf.at = 1e12; info.perf1 = time(240); W.perf.step = 3; info.perf3 = time(240); (window as any).shots = []; (window as any).info = info; (window as any).done = true; throw new Error('perf only'); }
grab('under way (day)');

turnTo(-75); step(8); grab('turning left 0.3s'); step(15); grab('turning left 0.8s'); step(30); grab('turning left 1.8s'); step(120); grab('left, settled');
turnTo(90); step(10); grab('turning right 0.3s'); step(20); grab('turning right 1s'); step(150); grab('right, settled');
// 4. Night.
hour(23); step(2); grab('night'); step(40); grab('night 2');
hour(19); step(2); grab('dusk');
hour(11); step(2);
// 3. Perf at sea (back on the first course, well out to sea).
w.setDestination({ id: 'x', name: 'Farside', p: to }); step(60);
W.perf.step = 1; W.perf.lock = true;
info.perf1 = time(240);
W.perf.step = 3;
info.perf3 = time(240);
// 5. Landfall: sail on until the land ahead.
w.setDestination({ id: 'x', name: 'Farside', p: to });
let sailed = 0;
for (; sailed < 60000 && W.boat && W.kindAt(W.ahead(6)) === 3; sailed++) step(1);
info.sailed = sailed;
for (let k = 0; k < 3000 && (W.battle || W.stageK > 0.01); k++) step(1);
grab('approaching land');
for (let k = 0; k < 900 && W.boat; k++) step(1);
grab('landing 1');
for (let k = 0; k < 4; k++) { step(4); grab(`landing ${k + 2}`); }
step(60); grab('walking on');
// 6. Back out to sea: boarding.
w.setDestination({ id: 'back', name: 'Back', p: walk(W.pos, W.heading, -400).p });
for (let k = 0; k < 900 && !W.boat; k++) step(1);
grab('boarding 1');
for (let k = 0; k < 5; k++) { step(4); grab(`boarding ${k + 2}`); }
step(90); grab('away again');
}
// 7. A lake in the canoe: the nearest lake round home (the walking chart's water kinds), crossed.
const lake = ONLY !== 'sea' && ONLY !== 'fight' && (() => {
  const home: V3 = g.world!.p;
  for (let r = 0; r <= 3000; r += 80) for (let a = 0; a < 12; a++) {
    const q = walk(home, tangent(home, [Math.cos(a * 0.52), Math.sin(a * 0.52), 0.3]), r);
    w.jump(q.p, q.f);
    const kind: Uint8Array = W.waterNow().map.kind, n = Math.round(Math.sqrt(kind.length));
    let best = -1, score = 0;
    for (let i = 0; i < kind.length; i += 3) {
      if (kind[i] !== 2) continue;
      const x = i % n, y = Math.floor(i / n);
      let s = 0;
      for (let d = 1; d < 12; d++) if (kind[y * n + Math.min(n - 1, x + d)] === 2 && kind[y * n + Math.max(0, x - d)] === 2) s++;
      if (s > score) { score = s; best = i; }
    }
    if (score >= 4) return W.walkChart.fromChart(best % n + 0.5, Math.floor(best / n) + 0.5) as V3;
  }
  return null;
})();
info.lake = !!lake;
if (lake) {
  const f = tangent(lake, [0.3, 1, 0.2]);
  go(walk(lake, f, -3).p, f, walk(lake, f, 60).p);
  for (let k = 0; k < 600 && !W.boat; k++) step(1);
  step(40); grab('canoe (day)');
  step(10); grab('canoe 2');
  turnTo(60); step(12); grab('canoe turning');
  hour(23); step(20); grab('canoe (night)');
  hour(11);
  for (let k = 0; k < 900 && W.boat; k++) step(1);
  grab('canoe landing 1'); step(5); grab('canoe landing 2');
}
(window as any).shots = shots;
(window as any).info = info;
(window as any).done = true;
