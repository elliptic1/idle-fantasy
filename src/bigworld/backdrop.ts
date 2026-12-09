// Forest battle backdrop (Todd, t415u): "if you're in the woods and you get into a fight, it kind
// of puts you into a clearing but you can still see trees around the back and the edge and the
// sides". A fight at a forest's edge used to face out over open grass, because the backdrop was
// only whatever trees the layout happened to put in front of the camera. When the party fights in
// or beside a forest, the stage now gets a ring of tall trees: staggered rows behind the foes
// across the whole width, and columns down both screen edges, with the fight itself left as a
// clearing. The ring is laid out in screen terms for the staged camera and set onto the terrain by
// the world, seeded by the world seed and the party's tile, so the same fight always looks the same.
// Pure (no DOM) so tests can check the coverage.
import { Prop } from './flora';

export interface RingTree {
  /** Screen column of the trunk and the screen row its feet should stand on (staged camera). */
  x: number; y: number;
  /** trees.ts size class: 1 young, 2 mature, 3 old growth. */
  size: number;
  look: number;
  /** Back rows (behind the foes) or side columns (screen edges). */
  side: boolean;
}

/** Radius (cells) and tree count that make a spot "in or beside a forest". */
export const FOREST_R = 8, FOREST_MIN = 7;

/** Trees (and palms) within FOREST_R cells of a chart cell: how wooded the fight's surroundings are. */
export function woodsAt(props: ArrayLike<number>, w: number, h: number, cx: number, cy: number) {
  let n = 0;
  const x0 = Math.floor(cx), y0 = Math.floor(cy), R = FOREST_R;
  for (let y = y0 - R; y <= y0 + R; y++) for (let x = x0 - R; x <= x0 + R; x++) {
    if (x < 0 || y < 0 || x >= w || y >= h || (x - x0) ** 2 + (y - y0) ** 2 > R * R) continue;
    const v = props[y * w + x];
    if (v === Prop.Tree || v === Prop.Palm) n++;
  }
  return n;
}

/** Does a fight here get the forest backdrop? Forest biome, or enough trees nearby. */
export const isWooded = (trees: number, forestBiome: boolean) => forestBiome || trees >= FOREST_MIN;

function mulberry(seed: number) {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Screen columns the side columns of trees stand in (their crowns reach in a little). */
export const SIDE_X = [[-18, 8], [172, 198]] as const;
/** Back rows: feet rows above the farthest foe's feet (screen px), one per row, far rows higher. */
export const BACK_ROWS = [14, 26, 37, 47];

/**
 * Lay out the ring for a fight in screen terms: where each tree's trunk stands (column) and which
 * screen row its feet should meet the ground on. The world turns each into a ground point by
 * marching out along that column until the terrain reaches the row, so the ring hugs the land:
 * nearer on an uphill, farther on a downhill, never buried behind a rise. `foeY` is the canvas row
 * of the farthest foe's feet and `heroY` the nearest hero's; `seed` mixes the world seed and the
 * party's tile.
 */
export function backdropRing(seed: number, foeY: number, heroY: number): RingTree[] {
  const r = mulberry(seed);
  const out: RingTree[] = [];
  // Back rows: staggered across the whole width and past both edges.
  BACK_ROWS.forEach((up, row) => {
    const gap = 17 + row * 3;
    for (let x = -34 + r() * gap * 0.5; x <= 214; x += gap * (0.75 + r() * 0.5)) {
      const u = r();
      const size = row === 0 ? (u < 0.55 ? 2 : u < 0.85 ? 3 : 1) : u < 0.5 ? 3 : 2;
      out.push({ x, y: foeY - up + (r() - 0.5) * 6, size, look: (r() * 1e6) | 0, side: false });
    }
  });
  // Side columns: down both edges from beside the heroes to the back rows.
  for (const [xa, xb] of SIDE_X) {
    for (let y = heroY; y > foeY - BACK_ROWS[0]; y -= 11 + r() * 7) {
      const u = r();
      out.push({ x: xa + r() * (xb - xa), y, size: u < 0.6 ? 2 : u < 0.8 ? 3 : 1, look: (r() * 1e6) | 0, side: true });
    }
  }
  return out;
}
