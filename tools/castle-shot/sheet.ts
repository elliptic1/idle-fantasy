// Castle generator sheets (castle-gen.ts): whole keeps drawn with the real renderFloor, several castles per sheet,
// to judge the generator by eye. Run by tools/castle-sheet.mjs.
//   ?style=0..5 (stone, elven, sand, dark, ice, sea by region palette)  &n=3  &k=0.5 (scale)  &seed=4242  &from=0
//   ?one=<index> &k=1 : a single keep at full size (with ?crop=x,y,w,h in tiles for a close look)
import { castleOf, REGION_COUNT } from '../../src/bigworld/gen';
import { generateFloor, planInterior, type Floor } from '../../src/bigworld/interior';
import { renderFloor } from '../../src/bigworld/interior-draw';
import { castleStyle } from '../../src/bigworld/castle-gen';
import { castleArt } from '../../src/bigworld/castle-draw';

const q = new URLSearchParams(location.search);
const num = (k: string, d: number) => q.has(k) ? Number(q.get(k)) : d;
const seed = num('seed', 4242), n = num('n', 3), k = num('k', 0.5), from = num('from', 0);
const PAL = [0, 1, 2, 3, 4, 6], style = num('style', 0);
const c = document.getElementById('c') as HTMLCanvasElement;
const out = c.getContext('2d')!;
const STYLES = ['stone', 'elven', 'sand', 'dark', 'ice', 'sea'];
const list: { id: string; name: string; region: number; castle: NonNullable<ReturnType<typeof castleOf>> }[] = [];
// Only castles that keep the style asked for (one in four borrows another: castle-gen.ts castleStyle).
for (let id = 0; id < REGION_COUNT; id++) { const cs = castleOf(seed, id); if (cs && !cs.ruined && castleStyle(seed, `c:${id}`, PAL[style % PAL.length]) === STYLES[style % STYLES.length]) list.push({ id: `c:${id}`, name: cs.name, region: id, castle: cs }); }
const open = q.has('open') ? 0xffff : 0;
const arts: { art: HTMLCanvasElement; label: string; f: Floor }[] = [];
let gen = 0, draw = 0;
const picks = q.has('one') ? [list[num('one', 0) % list.length]] : list.slice(from, from + n);
for (const p of picks) {
  const plan = planInterior(seed, { id: p.id, kind: 'castle', name: p.name, region: p.region }, 3, PAL[style % PAL.length], p.castle)!;
  const t0 = performance.now();
  const f = generateFloor(plan, 0, 0, { secrets: open });
  const t1 = performance.now();
  const art = renderFloor(f, plan.theme, 1, false);
  const t2 = performance.now();
  gen += t1 - t0; draw += t2 - t1;
  if (q.has('prof')) {
    // Where the drawing time goes: the furnishings alone, on a scratch canvas; and a second full render (warm).
    const sc = document.createElement('canvas'); sc.width = art.width; sc.height = art.height;
    const t3 = performance.now(); castleArt(sc.getContext('2d')!, f, 1, plan.theme); const t4 = performance.now();
    renderFloor(f, plan.theme, 1, false); const t5 = performance.now();
    generateFloor(plan, 0, 0, { secrets: open }); const t6 = performance.now();
    console.log(`prof ${p.name}: decor ${(t4 - t3).toFixed(1)} ms of a warm render ${(t5 - t4).toFixed(1)} ms (cold ${(t2 - t1).toFixed(1)}); gen warm ${(t6 - t5).toFixed(1)} ms; ${f.keep?.decor?.length} decor`);
  }
  arts.push({ art, f, label: `${p.name} · ${plan.theme} · ${f.w}x${f.h} · ${(f.rooms ?? []).length} rooms · ${f.npcs.length} people · ${(f.features ?? []).length} features · gen ${(t1 - t0).toFixed(1)} ms · draw ${(t2 - t1).toFixed(1)} ms` });
}
const crop = q.get('crop')?.split(',').map(Number);
const gap = 12;
if (crop) {
  const [x, y, w, h] = crop, a = arts[0].art;
  c.width = w * 12 * k; c.height = h * 12 * k;
  out.imageSmoothingEnabled = false;
  out.drawImage(a, x * 12, y * 12, w * 12, h * 12, 0, 0, c.width, c.height);
} else {
  c.width = arts.reduce((a, x) => a + Math.ceil(x.art.width * k) + gap, gap); c.height = Math.max(...arts.map(x => Math.ceil(x.art.height * k))) + 34;
  out.fillStyle = '#1d1b26'; out.fillRect(0, 0, c.width, c.height);
  out.imageSmoothingEnabled = k < 1;
  let x = gap;
  for (const a of arts) {
    out.drawImage(a.art, x, 28, Math.ceil(a.art.width * k), Math.ceil(a.art.height * k));
    out.fillStyle = '#fff'; out.font = '11px monospace'; out.fillText(a.label.slice(0, Math.floor(a.art.width * k / 6.6)), x, 12); out.fillText(a.label.slice(Math.floor(a.art.width * k / 6.6)), x, 24);
    x += Math.ceil(a.art.width * k) + gap;
  }
}
(window as unknown as { info: string }).info = `gen ${(gen / arts.length).toFixed(1)} ms, draw ${(draw / arts.length).toFixed(1)} ms per castle (${arts.length})\n` + arts.map(a => a.label).join('\n');
(window as unknown as { done: boolean }).done = true;
