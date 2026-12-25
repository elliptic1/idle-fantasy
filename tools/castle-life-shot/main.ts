// Castle life (castle-life.ts): the game's own World canvas through a whole castle visit, a frame at every
// moment something is said or happens (the gate, the audience, each room's welcome, things, people, mystery
// steps, the banquet, the farewell). Run by tools/castle-life-shot.mjs.
//   ?c=<castle index>&v=<visit number, earlier ones are played first>&seed=<world seed>
// window.next() plays to the next moment and returns its label (null: the visit is over); window.sheet(k) lays
// frames 6k.. out six to a sheet; window.info has the load time and the visit's tally.
import { newGame } from '../../src/economy';
import { World } from '../../src/world';
import { castleOf, REGION_COUNT } from '../../src/bigworld/gen';
import { solvedCount } from '../../src/bigworld/castle-life';

const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed') ?? 4242), ci = Number(params.get('c') ?? 0), visitNo = Number(params.get('v') ?? 0);
const noop = () => {};
const toasts: string[] = [];
const signals = new Proxy({}, { get: (_t, k) => k === 'toast' ? (n: { title: string; detail?: string }) => toasts.push(`${n.title}: ${n.detail ?? ''}`) : noop }) as never;
const c = document.getElementById('c') as HTMLCanvasElement;
const out = c.getContext('2d')!;
const list: { id: string; name: string; region: number }[] = [];
for (let id = 0; id < REGION_COUNT; id++) { const k = castleOf(seed, id); if (k && !k.ruined) list.push({ id: `c:${id}`, name: k.name, region: id }); }
const p = list[ci % list.length];

const g = newGame(0, seed);
g.heroes[0].job = 7; g.heroes[1].job = 0; g.heroes[2].job = 8; g.heroes[3].job = 3;
for (const h of g.heroes) h.level = 30;
for (let k = 0; k < 12; k++) { g.gear[k].tier = 5; g.gear[k].level = 40; }
const wc = document.createElement('canvas');
const w = new World(wc, g, signals), W = w as unknown as Record<string, any>;
const DT = 1 / 30;
const enter = () => W.enterInterior({ id: p.id, kind: 'castle', name: p.name, region: p.region, p: w.pos });
const step = () => { w.update(DT, 0); if (W.battle) W.battle = null; };
// Earlier visits, played through unseen (a new day each, so the day's budget is not what is shown).
for (let v = 0; v < visitNo; v++) {
  g.world!.townDay = undefined;
  enter();
  for (let k = 0; k < 30 * 420 && W.inside; k++) step();
}
g.world!.townDay = undefined;
const t0 = performance.now();
enter();
const loadMs = performance.now() - t0;
const s0 = W.inside, floor = s0.map, keep = s0.life.keep;
const frames: { label: string; img: HTMLCanvasElement }[] = [];
let lastBubble: unknown = null, t = 0, shots = 0;
const grab = (label: string) => {
  w.draw();
  const img = document.createElement('canvas');
  img.width = wc.width; img.height = wc.height;
  img.getContext('2d')!.drawImage(wc, 0, 0);
  frames.push({ label, img });
  c.width = wc.width; c.height = wc.height;
  out.drawImage(wc, 0, 0);
};
const api = window as unknown as { next: () => string | null; sheet: (k: number) => boolean; info: string; done: boolean };
api.next = () => {
  for (let k = 0; k < 30 * 460 && W.inside; k++) {
    step(); t += DT;
    const s = W.inside;
    if (!s) break;
    if (s.bubble && s.bubble !== lastBubble) {
      lastBubble = s.bubble;
      const st = s.map.stops[s.stop], room = s.map.rooms?.[st?.room ?? -1];
      const what = st?.kind === 'feature' ? `feature-${s.map.features?.[st.feature]?.kind}` : st?.kind === 'talk' ? `talk-${s.map.npcs[st.npc]?.who ?? s.map.npcs[st.npc]?.role}` : `${st?.kind}`;
      // A moment later, so the effect is in mid-air and the party has turned to look.
      for (let j = 0; j < 24 && W.inside; j++) { step(); t += DT; }
      if (!W.inside) break;
      const label = `${String(shots++).padStart(2, '0')}-${Math.round(t)}s-${what}-${(room?.kind ?? 'gate')}`.replace(/[^a-z0-9-]/gi, '');
      grab(label);
      return label;
    }
  }
  const rec = g.world!.interiors![p.id] as { my?: number[] };
  api.info = `${p.name} (${floor.keep.style}, ${floor.keep.personality} ruler, ${floor.w}x${floor.h}), visit ${visitNo}: ${t.toFixed(0)} s of ${s0.visitMax}, ${floor.stops.length} stops, load ${loadMs.toFixed(0)} ms; `
    + `mysteries ${keep.mysteries.map((m: { kind: string }) => m.kind).join(',')} solved ${solvedCount(keep.mysteries, rec.my)}/${keep.mysteries.length}; tally ${JSON.stringify(keep.tally)}; toasts: ${toasts.join(' | ')}`;
  api.done = true;
  return null;
};
api.sheet = (k: number) => {
  const part = frames.slice(k * 6, k * 6 + 6);
  if (!part.length) return false;
  const fw = wc.width, fh = wc.height, pad = 18;
  c.width = fw * 3; c.height = Math.ceil(part.length / 3) * (fh + pad);
  out.fillStyle = '#16141f'; out.fillRect(0, 0, c.width, c.height);
  part.forEach((f, i) => {
    const x = (i % 3) * fw, y = Math.floor(i / 3) * (fh + pad);
    out.drawImage(f.img, x, y + pad);
    out.fillStyle = '#fff'; out.font = '13px monospace'; out.fillText(f.label, x + 4, y + 13);
  });
  return true;
};
api.info = `load ${loadMs.toFixed(0)} ms`;
(window as unknown as { ready: boolean }).ready = true;
