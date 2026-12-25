// Big castles (castle-gen.ts): phone-size shots (412x915) of the game's own World canvas inside
// different castles at different moments, and an overview of whole keeps. Run by tools/castle-shot.mjs.
import { newGame } from '../../src/economy';
import { World } from '../../src/world';
import { castleOf, REGION_COUNT } from '../../src/bigworld/gen';
import { renderFloor } from '../../src/bigworld/interior-draw';

const params = new URLSearchParams(location.search);
const which = params.get('shot') ?? 'a';
const noop = () => {};
const signals = new Proxy({}, { get: () => noop }) as never;
const c = document.getElementById('c') as HTMLCanvasElement;
const out = c.getContext('2d')!;
const seed = 4242;
const list: { id: string; name: string; region: number }[] = [];
for (let id = 0; id < REGION_COUNT; id++) { const k = castleOf(seed, id); if (k && !k.ruined) list.push({ id: `c:${id}`, name: k.name, region: id }); }

function game() {
  const g = newGame(0, seed);
  g.heroes[0].job = 7; g.heroes[1].job = 0; g.heroes[2].job = 8; g.heroes[3].job = 3;
  for (const h of g.heroes) h.level = 30;
  for (let k = 0; k < 12; k++) { g.gear[k].tier = 5; g.gear[k].level = 40; }
  return g;
}

if (which === 'overview') {
  // Whole keeps side by side (the static floor art of three castles), with their names.
  const picks = [list[0], list[5], list[11]];
  const g = game();
  const wc = document.createElement('canvas');
  const w = new World(wc, g, signals), W = w as unknown as Record<string, any>;
  const arts: { art: HTMLCanvasElement; name: string; size: string }[] = [];
  for (const p of picks) {
    W.enterInterior({ id: p.id, kind: 'castle', name: p.name, region: p.region, p: w.pos });
    const s = W.inside;
    arts.push({ art: renderFloor(s.map, s.plan.theme, 1, false), name: `${p.name} (${s.plan.theme}, ${s.map.w}x${s.map.h} tiles)`, size: '' });
    W.inside = null;
  }
  const k = 0.5, gap = 16;
  c.width = arts.reduce((a, x) => a + x.art.width * k + gap, gap); c.height = Math.max(...arts.map(x => x.art.height * k)) + 40;
  out.fillStyle = '#1d1b26'; out.fillRect(0, 0, c.width, c.height);
  out.imageSmoothingEnabled = false;
  let x = gap;
  for (const a of arts) {
    out.drawImage(a.art, x, 30, a.art.width * k, a.art.height * k);
    out.fillStyle = '#fff'; out.font = '13px monospace'; out.fillText(a.name, x, 20);
    x += a.art.width * k + gap;
  }
  (window as unknown as { done: boolean }).done = true;
} else {
  // a: arriving in the throne room for the audience; b: the crypt fight; c: the view from a tower;
  // d: the bailey (the knights sparring).
  const idx = { a: 0, b: 5, c: 11, d: 2 }[which as 'a'] ?? 0;
  const want = { a: 'ruler', b: 'crypt', c: 'tower', d: 'spar' }[which as 'a'] ?? 'ruler';
  const p = list[idx];
  const g = game();
  const wc = document.createElement('canvas');
  const w = new World(wc, g, signals), W = w as unknown as Record<string, any>;
  const DT = 1 / 30;
  // A visit tours a few wings of the keep, not all of it: come back (up to 20 visits) until the
  // wanted stop is on the tour.
  let got = false, visits = 0;
  for (; visits < 20 && !got; visits++) {
    W.enterInterior({ id: p.id, kind: 'castle', name: p.name, region: p.region, p: w.pos });
    for (let k = 0; k < 30 * 400 && W.inside; k++) {
      w.update(DT, 0);
      if (W.battle) W.battle = null;
      const s = W.inside;
      const st = s?.map.stops[s.stop];
      const t = s?.life?.crypt?.t ?? s?.life?.view?.t ?? 0;
      if (st?.kind === want && s.wait > 0 && (want === 'ruler' || want === 'spar' ? s.wait < 2.5 : t > (want === 'crypt' ? 2.2 : 1.2))) { got = true; break; }
    }
  }
  (window as unknown as { info: string }).info = `${p.name}: ${want} ${got ? `on visit ${visits}` : 'never reached'}`;
  w.draw();
  c.width = 412; c.height = 915;
  out.fillStyle = '#07060c'; out.fillRect(0, 0, 412, 915);
  out.imageSmoothingEnabled = false;
  const h = Math.round(412 * wc.height / wc.width);
  out.drawImage(wc, 0, Math.round((915 - h) / 2), 412, h);
  (window as unknown as { done: boolean }).done = true;
}
