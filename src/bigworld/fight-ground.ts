// Where foes stand in a fight on the map (Todd 2026-12-27: "keep the positions of the enemies more
// realistic in respect to the ground"). foe-group.ts lays a group out in rows on the screen; the rows used
// to be drawn at fixed pixels whatever was behind them, so a back row could stand in the sky, on water or
// in a parked airship. Here each row spot is cast onto the land: along its screen column until the ground
// reaches its row, but never farther off than FAR. Ground nobody can stand on moves a foe to the nearest
// good spot, and when most of the way ahead is bad the whole fight turns a little (bestYaw).
// Pure (no DOM, no chart): world.ts hands in `probe`, tests a made-up land.
import { boxOf, type Box } from '../foe-group';
import { STAGE, stagePx, type MiniStage } from '../projection';
import { colAt, CX, camOf, pxAt, rowAt, type Cam } from './view3d';

export interface Ground { /** Height over the party's ground (tiles). */ rel: number; /** Nobody can stand here. */ bad: boolean }
/** The land at (lat, fwd) tiles from the party, across and along the view. */
export type Probe = (lat: number, fwd: number, fly: boolean) => Ground;
export interface FoeSlot { /** Its place in the rows (stage px, feet). */ x: number; y: number; size: number; bulk: number; fly: boolean }
export interface FoeSpot { lat: number; fwd: number; /** Drawn size: the back row a little smaller. */ k: number; cost: number }

/** Foes stand between these stage rows: clear of the horizon, and of the heroes' heads. */
export const TOP_ROW = 132, LOW_ROW = 192;
/** Farthest a foe stands from the party, in stage px at the party's own scale (about 13 tiles in the close view). */
const FAR = 310;
const STEP = 0.25;
/** Tallest rise or drop between the party and a foe (tiles). */
const RISE = 3;

/** Peaceful View's low camera during a fight: the same closeness, raised and tilted so both rows have ground under them. */
export function fightCam(c: Cam): Cam {
  return c.hy <= 84 ? c : camOf(pxAt(c, c.dp), c.heroScale, 36, 84, c.vz, 2);
}

/** A ground point on the battle stage (stage px), and its camera depth. */
export function onStage(cam: Cam, mini: MiniStage | null, lat: number, fwd: number, rel: number) {
  const d = Math.max(cam.dp * 0.3, cam.dp + fwd), p = stagePx(colAt(cam, d, lat), rowAt(cam, d, rel), mini);
  return { x: p.x, y: p.y, d };
}

interface Hit extends FoeSpot { x: number; y: number }
/** The spot in a slot's screen column where the land reaches row y, or the farthest allowed one short of it. */
function cast(cam: Cam, mini: MiniStage | null, probe: Probe, s: FoeSlot, x: number, y: number): Hit {
  const mk = mini?.k ?? 1, sx = CX + (x - STAGE.cx) * mk, sy = mini ? mini.y + (y - STAGE.feet) * mk : y;
  const far = FAR * mk / pxAt(cam, cam.dp);
  let ridge = Infinity, d = cam.dp, row = 0, g: Ground = { rel: 0, bad: true };
  for (let u = STEP; u <= far; u += STEP) {
    const was = row;
    if (row) ridge = Math.min(ridge, row);
    d = cam.dp + u;
    g = probe((sx - CX) * d / cam.f, u, s.fly);
    row = rowAt(cam, d, g.rel);
    if (row > sy) continue;
    if (was) {   // the row lies within this step: stand right on it
      d -= STEP * (sy - row) / (was - row);
      g = probe((sx - CX) * d / cam.f, d - cam.dp, s.fly);
      row = rowAt(cam, d, g.rel);
    }
    break;
  }
  const lat = (sx - CX) * d / cam.f, at = onStage(cam, mini, lat, d - cam.dp, g.rel);
  let cost = g.bad ? 1000 : 0;
  if (row > ridge + 2) cost += 400;                       // behind a rise: its feet would not show
  if (Math.abs(g.rel) > RISE) cost += 250;
  if (at.y > LOW_ROW || at.y < TOP_ROW) cost += 150;
  // Not on the lip of a cliff or the water's edge.
  if (!cost) for (const e of [-0.45, 0.45]) {
    const n = probe(lat + e, d - cam.dp, s.fly);
    if (n.bad) cost += 60;
    if (Math.abs(n.rel - g.rel) > 1) cost += 120;
  }
  // Drawn a little smaller the farther it stands past the front row, much less than true perspective: readable.
  const k = Math.max(0.8, Math.min(1, Math.pow((at.y - 74) / (182 - 74), 0.35) || 0.8));
  return { lat, fwd: d - cam.dp, x: at.x, y: at.y, k, cost };
}

/** Overlapping by more than a hair. */
const hit = (a: Box, b: Box) => a.x0 + 1.5 < b.x1 && b.x0 + 1.5 < a.x1 && a.y0 + 1.5 < b.y1 && b.y0 + 1.5 < a.y1;
/** How much of box b lies under a (0..1). */
const covered = (a: Box, b: Box) => (Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * (Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0)) / ((b.x1 - b.x0) * (b.y1 - b.y0));
const DX = [0, 14, -14, 28, -28, 44, -44, 60, -60], DY = [0, 10, -10, 20, -20, 32];

/** Ground for every foe, in order (the leader picks first): its own slot when that is good, else the nearest that is. */
export function placeFoes(cam: Cam, mini: MiniStage | null, slots: readonly FoeSlot[], probe: Probe): FoeSpot[] {
  const placed: Box[] = [], home = slots.map(s => boxOf(s.size, s.x, s.y, s.bulk));
  return slots.map((s, i) => {
    let best: Hit | null = null, score = Infinity;
    for (const [dx, dy] of DX.flatMap(x => DY.map(y => [x, y])).sort((a, b) => far2(a) - far2(b))) {
      const away = Math.hypot(dx, dy * 1.3);
      if (away >= score) break;
      const x = s.x + dx, y = s.y + dy;
      if (dx && (x < 16 || x > 164) || dy && (y > LOW_ROW || y < TOP_ROW)) continue;
      const h = cast(cam, mini, probe, s, x, y), box = boxOf(s.size, h.x, h.y, s.bulk * h.k);
      // Treants overlap in their own rows on purpose (foe-group.ts treeSlots); the rest keep clear of each other,
      // of those placed and, when moved, of the slots still to fill.
      let cost = h.cost + away;
      if (s.bulk === 1) {
        for (const p of placed) if (hit(p, box)) cost += 90 + 300 * covered(p, box);
        if (dx || dy) for (let j = i + 1; j < home.length; j++) if (hit(home[j], box)) cost += 30;
      }
      if (cost < score) { score = cost; best = h; }
    }
    const b = best!;
    placed.push(boxOf(s.size, b.x, b.y, s.bulk * b.k));
    return { lat: b.lat, fwd: b.fwd, k: b.k, cost: b.cost };
  });
}
const far2 = (a: number[]) => Math.hypot(a[0], a[1] * 1.3);

/** Turns of the fight tried, nearest first (radians). */
const YAWS = [0, 0.26, -0.26, 0.52, -0.52, 0.79, -0.79, 1.05, -1.05];
/** How far to turn the fight so its rows stand on good ground: 0 whenever the way ahead will do. */
export function bestYaw(cam: Cam, mini: MiniStage | null, slots: readonly FoeSlot[], probeAt: (yaw: number) => Probe): number {
  let best = 0, score = Infinity;
  for (const yaw of YAWS) {
    const probe = probeAt(yaw);
    const cost = slots.reduce((a, s) => a + Math.min(1000, cast(cam, mini, probe, s, s.x, s.y).cost), 0) / slots.length + Math.abs(yaw) * 150;
    if (cost < score) { score = cost; best = yaw; }
    if (!yaw && cost < 200) return 0;   // a foe or two can step aside
  }
  return best;
}
