// Whole towns as pictures (town-gen.ts), drawn with the game's own floor art and roofs, and phone-size shots
// (412x915) of a real visit. Run by tools/town-map-shot.mjs.
//   ?mode=map&tier=city&k=3&port=0&roofs=1&z=2&pal=2   the whole town; roofs=0 shows the rooms; pal: the country's look (palettes.ts BIOMES)
//   ?mode=pair&n=4&hour=12&weather=clear        the n-th town of a world from outside, and the same town inside
//   ?mode=game&tier=town&k=5&port=0&t=20         the World canvas t seconds into a visit
import { newGame } from '../../src/economy';
import { World } from '../../src/world';
import { chest } from '../../src/art';
import { NPC_LOOK, drawTownsperson } from '../../src/townsfolk';
import { generateFloor, planInterior, type TownTier } from '../../src/bigworld/interior';
import { drawLive, renderFloor, renderRoofs, renderTowers, TILE } from '../../src/bigworld/interior-draw';
import { townSkin } from '../../src/bigworld/town-skin';
import { planet, offset, structureAt } from '../../src/bigworld/gen';
import { placesOf } from '../../src/bigworld/places';
import { cross, norm, sub, tangent } from '../../src/bigworld/sphere';
import { townTier } from '../../src/bigworld/town-gen';

const q = new URLSearchParams(location.search);
const mode = q.get('mode') ?? 'map', tier = (q.get('tier') ?? 'town') as TownTier, k = Number(q.get('k') ?? 0), port = q.get('port') === '1';
const c = document.getElementById('c') as HTMLCanvasElement, out = c.getContext('2d')!;
const win = window as unknown as { done: boolean; info: unknown };
const noop = () => {};

if (mode === 'map') {
  const z = Number(q.get('z') ?? 2), roofs = q.get('roofs') !== '0';
  const plan = planInterior(900 + k, { id: `town:${k}`, kind: port ? 'port' : 'town', name: 'T', region: 1 }, 3, 0, null, tier)!, skin = townSkin(900 + k, plan, Number(q.get('pal') ?? 0));
  // Timings: the first (cold) run, then the best of five.
  const best = <V>(fn: () => V): [V, number, number] => {
    let v!: V, first = 0, min = Infinity;
    for (let i = 0; i < 6; i++) { const t = performance.now(); v = fn(); const ms = performance.now() - t; if (i === 0) first = ms; else min = Math.min(min, ms); }
    return [v, +first.toFixed(1), +min.toFixed(1)];
  };
  const [f, gen0, gen] = best(() => generateFloor(plan, 0, 7));
  const [art, floor0, floor] = best(() => renderFloor(f, plan.theme, 5, false, skin));
  const [rs, roofs0, roofsMs] = best(() => renderRoofs(f, 5, skin));
  c.width = f.w * TILE * z; c.height = f.h * TILE * z;
  out.imageSmoothingEnabled = false;
  out.scale(z, z);
  out.drawImage(art, 0, 0);
  drawLive(out, f, plan.theme, 0, 0, 1.3, 0, 0, f.w, f.h, skin);
  const things: { y: number; draw: () => void }[] = [];
  const at = (x: number, y: number, s: number, fn: () => void) => things.push({ y, draw: () => { out.save(); out.translate(Math.round((x + 0.5) * TILE), (y + 1) * TILE - 1); out.scale(s, s); fn(); out.restore(); } });
  const under = (x: number, y: number) => roofs && f.buildings!.some(b => x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h);
  f.chests.forEach(p => { if (!under(p.x, p.y)) at(p.x, p.y, 0.45, () => chest(out, false, 1, true)); });
  f.npcs.forEach((n, i) => { if (!under(n.at.x, n.at.y)) at(n.at.x, n.at.y, 0.5, () => drawTownsperson(out, NPC_LOOK[n.role], 'down', null, 1, i)); });
  if (roofs) for (const r of rs) things.push({ y: r.b.y + r.b.h - 0.5, draw: () => out.drawImage(r.c, r.x, r.y) });
  for (const t of renderTowers(f, skin)) things.push({ y: t.sort, draw: () => out.drawImage(t.c, t.x, t.y) });
  things.sort((a, b) => a.y - b.y).forEach(t => t.draw());
  win.info = { tier: f.tier, w: f.w, h: f.h, buildings: f.buildings!.length, kinds: [...new Set(f.buildings!.map(b => b.kind))].join(' '), people: f.npcs.length, stops: f.stops.length, features: f.features?.length, spots: f.spots!.length, ms: { gen: [gen0, gen], floor: [floor0, floor], roofs: [roofs0, roofsMs] } };
  win.done = true;
} else if (mode === 'pair') {
  const seed = 4242, g = newGame(0, seed), p = placesOf(seed).filter(p => (p.kind === 'port') === port && (p.kind === 'town' || port) && p.tier !== 'hamlet')[Number(q.get('n') ?? 0)];
  for (const h of g.heroes) h.level = 30;
  const wc = document.createElement('canvas'), w = new World(wc, g, new Proxy({}, { get: () => noop }) as never), W = w as unknown as Record<string, any>;
  const s = structureAt(seed, p)!;
  const a = Number(q.get('a') ?? 90) * Math.PI / 180, from = offset(s.p, Math.cos(a) * (s.R + 12), Math.sin(a) * (s.R + 12));
  const place = () => { const f = tangent(from, sub(s.p, from)); g.world!.p = from; g.world!.f = f; W.path = []; W.trail = []; W.pole = norm(cross(from, f)); W.camUp = f; W.bodyUp = f; W.enemy = null; W.battle = null; W.opening = null; };
  for (let k = 0; k < 90; k++) { place(); W.nextEnemy = 1e9; w.update(1 / 30, 0); W.inside = null; }
  place(); for (let k = 0; k < 12; k++) w.draw();
  c.width = 824; c.height = 915; out.imageSmoothingEnabled = false;
  const hh = Math.round(412 * wc.height / wc.width), put = (x: number) => out.drawImage(wc, x, Math.round((915 - hh) / 2), 412, hh);
  put(0);
  W.enterInterior(p);
  for (let i = 0; i < Number(q.get('t') ?? 12) * 30 && W.inside; i++) { w.update(1 / 30, 0); W.battle = null; }
  w.draw(); put(412);
  win.info = { id: p.id, name: p.name, tier: p.tier, pal: planet(seed).regions[p.region]?.palette };
  win.done = true;
} else {
  // The first town id of the wanted size, then a real visit: the game's own canvas.
  const seed = 4242, kind = port ? 'port' : 'town';
  let id = '', n = k;
  for (let i = 0; i < 400; i++) { const p = planInterior(seed, { id: `town:q${i}`, kind, name: 'T', region: 0 }, 3, 0)!; if (townTier(p) === tier && n-- === 0) { id = `town:q${i}`; break; } }
  const g = newGame(0, seed);
  for (const h of g.heroes) h.level = 30;
  const wc = document.createElement('canvas');
  const w = new World(wc, g, new Proxy({}, { get: () => noop }) as never), W = w as unknown as Record<string, any>;
  W.enterInterior({ id, kind, name: q.get('name') ?? 'Emberford', region: 0, p: w.pos });
  const T = Number(q.get('t') ?? 15), DT = 1 / 30;
  for (let i = 0; i < T * 30 && W.inside; i++) { w.update(DT, 0); if (W.battle) W.battle = null; }
  w.draw();
  c.width = 412; c.height = 915;
  out.fillStyle = '#07060c'; out.fillRect(0, 0, 412, 915);
  out.imageSmoothingEnabled = false;
  const h = Math.round(412 * wc.height / wc.width);
  out.drawImage(wc, 0, Math.round((915 - h) / 2), 412, h);
  win.info = { id, inside: !!W.inside, stop: W.inside?.map.stops[W.inside.stop]?.kind, cell: W.inside?.cell };
  win.done = true;
}
