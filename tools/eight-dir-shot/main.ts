// Eight-direction contact sheet (2026-12-14), drawn in a real browser canvas through the game's own
// walker() (art.ts) with each hero's gear from its rows (heroKit: weapon, shield, bow / harp, ring;
// the armour tier and trinket cloak through heroDress). One job per page (?job=N): rows are the eight
// facings, columns three loadouts (starting gear, tier 4, tier 8 grown-up), each idle + four walk
// frames + the victory pose. ?res=2 town raster, 3 the chase camera. Run by tools/eight-dir-shot.mjs.
import { box, heroDress, heroKit, walker } from '../../src/art';
import { newGame } from '../../src/economy';
import { POSE } from '../../src/hero-hd';
import { JOBS } from '../../src/jobs/data';
import { COMPASS } from '../../src/walk-facing';

const q = new URLSearchParams(location.search);
const RES = Number(q.get('res') ?? 2), S = Number(q.get('s') ?? 2), job = Number(q.get('job') ?? 0);
const LOADS = [{ tier: 1, adult: false }, { tier: 4, adult: false }, { tier: 8, adult: true }];
const FR: (number | null | 'v')[] = [null, 0.0, 0.13, 0.25, 0.38, 'v'];
const CW = Number(q.get('cw') ?? 34), CH = 40, LABEL = 44, HEAD = 14;
const cols = LOADS.length * FR.length;
const c = document.getElementById('c') as HTMLCanvasElement;
c.width = (LABEL + cols * CW) * RES * S; c.height = (COMPASS.length * CH + HEAD) * RES * S;
const ctx = c.getContext('2d')!;
ctx.imageSmoothingEnabled = false;
ctx.fillStyle = '#5f8f4a'; ctx.fillRect(0, 0, c.width, c.height);
ctx.scale(RES * S, RES * S);
LOADS.forEach((l, k) => {
  ctx.fillStyle = k % 2 ? '#5a8a46' : '#679a52';
  ctx.fillRect(LABEL + k * FR.length * CW, 0, FR.length * CW, COMPASS.length * CH + HEAD);
  ctx.fillStyle = '#fff'; ctx.font = '7px monospace';
  ctx.fillText(`${JOBS[job].name} tier ${l.tier}${l.adult ? ' adult' : ''}: idle, walk x4, victory`, LABEL + k * FR.length * CW + 3, 9);
});
COMPASS.forEach((f, r) => {
  const y = HEAD + r * CH + CH - 5;
  ctx.fillStyle = '#fff'; ctx.font = '7px monospace';
  ctx.fillText(f, 2, y - 12);
  LOADS.forEach((l, li) => {
    const g = newGame();
    g.seed = 1234;
    g.heroes[0].job = job;
    for (const row of [0, 1, 2]) { g.gear[row].tier = l.tier; g.gear[row].level = l.tier * 8; }
    const kit = heroKit(g, 0), dress = heroDress(g, 0);
    FR.forEach((ph, n) => {
      ctx.save();
      ctx.translate(LABEL + (li * FR.length + n) * CW + CW / 2, y);
      box(ctx, '#00000038', -6, -1, 12, 3);
      walker(ctx, job, f, ph === 'v' ? null : ph, { ...kit, dress, adult: l.adult, clock: 0.2, ...(ph === 'v' ? { pose: POSE.VICTORY } : {}) });
      ctx.restore();
    });
  });
});
(window as unknown as { done: boolean }).done = true;
