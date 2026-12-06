// The offline / time-skip walk (design §6): the party keeps walking along its heading, crossing
// water by boat, bending around mountains and cliffs, and refusing zones well above its power.
// It reveals fog and records towns, ports, landmarks, islands and sea marvels it passes.
import { BLOCKED, danger, planet } from './gen';
import { Explorer, type WorldSave } from './explore';
import { Chart } from './stream';
import { angle, cross, norm, RADIUS, tangent, turn, walk, type V3 } from './sphere';

export const OFFLINE_SPEED = 2.25 * 0.25;
export const OFFLINE_MAX_TILES = 600;
const PASSIVE = new Set(['town', 'port', 'landmark', 'island', 'marvel']);

export interface WalkResult { walked: number; found: string[]; cells: number }

export function offlineWalk(seed: number, w: WorldSave, tiles: number, power: number, now: number): WalkResult {
  const out: WalkResult = { walked: 0, found: [], cells: 0 };
  tiles = Math.min(OFFLINE_MAX_TILES, Math.max(0, Math.floor(tiles)));
  if (!tiles) return out;
  const pl = planet(seed);
  const chart = new Chart(seed);
  const ex = new Explorer(seed, w);
  const src = { tileAt: (q: V3) => chart.globalTile(q).tile, paletteAt: (q: V3) => chart.globalTile(q).palette };
  let p = norm(w.p), f = tangent(p, w.f);
  const tooHard = (q: V3) => danger(seed, q, pl.spawn) > power + 0.5;
  for (let s = 0; s < tiles; s++) {
    if (s % 20 === 0 && tooHard(walk(p, f, 30).p)) {
      // Turn toward the safest direction; stop if everything nearby is too dangerous.
      const opts = [0.6, -0.6, 1.2, -1.2, 1.9, -1.9, Math.PI].map(a => ({ a, d: danger(seed, walk(p, turn(p, f, a), 30).p, pl.spawn) }));
      const best = opts.reduce((m, o) => o.d < m.d ? o : m, opts[0]);
      if (best.d > power + 0.5) break;
      f = turn(p, f, best.a);
    }
    let next = walk(p, f, 1);
    if (BLOCKED[chart.globalTile(next.p).tile]) {
      let ok = false;
      for (const a of [0.4, -0.4, 0.8, -0.8, 1.3, -1.3, 2, -2]) {
        const n2 = walk(p, turn(p, f, a), 1);
        if (!BLOCKED[chart.globalTile(n2.p).tile]) { next = n2; ok = true; break; }
      }
      if (!ok) break;
    }
    p = next.p; f = next.f;
    out.walked++;
    if (s % 6 === 0 || s === tiles - 1) {
      out.cells += ex.reveal(p, src);
      for (const q of chart.globalTile(p).chunk.pois) {
        if (!PASSIVE.has(q.kind) || angle(p, q.p) * RADIUS > 4) continue;
        if (ex.record({ id: q.id, kind: q.kind, name: q.name, region: q.region, p: q.p, at: now })) out.found.push(q.name);
      }
    }
  }
  w.p = p; w.f = f;
  w.pole = norm(cross(p, f));
  return out;
}
