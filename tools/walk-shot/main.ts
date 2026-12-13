// GB-135 contact sheet, drawn in a real browser canvas through the game's own walker() (art.ts):
// each hero from all four sides (idle + two walk frames each) with the weapon, shield or bow from
// its gear rows (heroKit), at two gear tiers, at the town raster (?res=2) or the chase camera raster (?res=3).
// Run by tools/walk-shot.mjs (headless Chrome), which saves the PNGs.
import { box, heroDress, heroKit, walker } from '../../src/art';
import { newGame } from '../../src/economy';
import { JOBS } from '../../src/jobs/data';
import { drawTownsperson, TOWN_LOOKS } from '../../src/townsfolk';
import { FACINGS } from '../../src/walk-facing';

const q = new URLSearchParams(location.search);
const RES = Number(q.get('res') ?? 2), S = 3;          // S: extra nearest-neighbour zoom for viewing
const HEROES = [7, 3, 8];                              // Paladin (sword + shield), Black Mage (staff), Ranger (bow)
const TIERS = [1, 6];
const CW = 30, CH = 40, LABEL = 70;                    // cell in sprite units
const cols = FACINGS.length * 3;
const folkIds = q.has('folk') ? Object.keys(TOWN_LOOKS) : [];
const rows = q.has('folk') ? folkIds.length : HEROES.length * TIERS.length;
const c = document.getElementById('c') as HTMLCanvasElement;
c.width = (LABEL + cols * CW) * RES * S; c.height = (rows * CH + 14) * RES * S;
const ctx = c.getContext('2d')!;
ctx.imageSmoothingEnabled = false;
ctx.fillStyle = '#5f8f4a'; ctx.fillRect(0, 0, c.width, c.height);
ctx.scale(RES * S, RES * S);
// ground checker per direction block, and the direction headers
FACINGS.forEach((f, k) => {
  ctx.fillStyle = k % 2 ? '#5a8a46' : '#679a52';
  ctx.fillRect(LABEL + k * 3 * CW, 0, 3 * CW, rows * CH + 14);
  ctx.fillStyle = '#fff'; ctx.font = '7px monospace';
  ctx.fillText(`${f}: idle, walk, walk`, LABEL + k * 3 * CW + 4, 9);
});
const frames = (k: number) => k === 0 ? null : k === 1 ? 0.13 : 0.38;   // walk phases on different frames
for (let r = 0; r < rows; r++) {
  const y = 14 + r * CH + CH - 6;
  ctx.fillStyle = '#fff'; ctx.font = '6px monospace';
  if (folkIds.length) ctx.fillText(folkIds[r], 2, y - 14);
  else {
    const job = HEROES[Math.floor(r / TIERS.length)], tier = TIERS[r % TIERS.length];
    ctx.fillText(`${JOBS[job].name}`, 2, y - 18); ctx.fillText(`gear tier ${tier}`, 2, y - 10);
  }
  FACINGS.forEach((f, k) => {
    for (let n = 0; n < 3; n++) {
      ctx.save();
      // whole sprite pixels: one sprite pixel = S screen pixels at RES pixels per unit
      ctx.translate(LABEL + (k * 3 + n) * CW + CW / 2, y);
      box(ctx, '#00000038', -6, -1, 12, 3);
      if (folkIds.length) drawTownsperson(ctx, TOWN_LOOKS[folkIds[r]], f, frames(n), 0.2, r);
      else {
        const job = HEROES[Math.floor(r / TIERS.length)], tier = TIERS[r % TIERS.length];
        const g = newGame();
        g.seed = 1234;
        g.heroes[0].job = job;
        for (const row of [0, 1, 2]) { g.gear[row].tier = tier; g.gear[row].level = tier * 8; }
        walker(ctx, job, f, frames(n), { ...heroKit(g, 0), dress: heroDress(g, 0), clock: 0.2 });
      }
      ctx.restore();
    }
  });
}
(window as unknown as { done: boolean }).done = true;
