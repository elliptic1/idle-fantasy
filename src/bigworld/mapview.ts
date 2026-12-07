// The globe map (design §5): an orthographic view of the planet drawn from explored fog cells.
import { BIOMES } from '../palettes';
import type { Explorer, JournalEntry } from './explore';
import { cross, dot, norm, tileOf, type V3 } from './sphere';
import type { PoiKind } from './gen';

export const MAP_PX = 180;
const HALF = MAP_PX / 2;

export interface GlobeView { c: V3; u: V3; zoom: number }
export interface GlobeScene { explorer: Explorer; party: V3; heading: V3; pole: V3; spawn: V3; selected?: string }

export const KIND_COLOR: Record<PoiKind, string> = {
  town: '#ffe066', port: '#ffd08a', dungeon: '#ff8a5c', landmark: '#c8c4ff', shard: '#ffffff',
  lair: '#ff4a6a', island: '#9ff0a0', wreck: '#c0a080', marvel: '#7ad8ff', castle: '#f0e0ff', wonder: '#ffd27a',
};

/** Screen position of a surface point, or null when it is on the far side. */
export function projectGlobe(v: GlobeView, p: V3) {
  const e = cross(v.u, v.c);
  const z = dot(p, v.c);
  if (z <= 0) return null;
  const k = HALF * v.zoom;
  return { x: HALF + dot(p, e) * k, y: HALF - dot(p, v.u) * k, z };
}

export function rotateGlobe(v: GlobeView, dx: number, dy: number) {
  const k = HALF * v.zoom;
  const e = cross(v.u, v.c);
  let c = v.c, u = v.u;
  const a = -dx / k, b = dy / k;
  c = norm([c[0] * Math.cos(a) + e[0] * Math.sin(a), c[1] * Math.cos(a) + e[1] * Math.sin(a), c[2] * Math.cos(a) + e[2] * Math.sin(a)]);
  const c2: V3 = norm([c[0] * Math.cos(b) + u[0] * Math.sin(b), c[1] * Math.cos(b) + u[1] * Math.sin(b), c[2] * Math.cos(b) + u[2] * Math.sin(b)]);
  u = norm([u[0] * Math.cos(b) - c[0] * Math.sin(b), u[1] * Math.cos(b) - c[1] * Math.sin(b), u[2] * Math.cos(b) - c[2] * Math.sin(b)]);
  // Keep u tangent at the new centre.
  const d = dot(u, c2);
  v.c = c2;
  v.u = norm([u[0] - c2[0] * d, u[1] - c2[1] * d, u[2] - c2[2] * d]);
}

const rgb = (c: readonly number[]) => [c[0], c[1], c[2]];

export function renderGlobe(ctx: CanvasRenderingContext2D, img: ImageData, v: GlobeView, s: GlobeScene) {
  const data = img.data;
  const e = cross(v.u, v.c);
  const k = HALF * v.zoom;
  const ex = s.explorer;
  for (let y = 0; y < MAP_PX; y++) {
    for (let x = 0; x < MAP_PX; x++) {
      const X = (x + 0.5 - HALF) / k, Y = -(y + 0.5 - HALF) / k;
      const r2 = X * X + Y * Y;
      const a = (y * MAP_PX + x) * 4;
      let col: number[];
      if (r2 > 1) {
        col = [14, 16, 30];
      } else {
        const Z = Math.sqrt(1 - r2);
        const p: V3 = [X * e[0] + Y * v.u[0] + Z * v.c[0], X * e[1] + Y * v.u[1] + Z * v.c[1], X * e[2] + Y * v.u[2] + Z * v.c[2]];
        const t = tileOf(p);
        const cell = ex.cell(t.face, t.i, t.j);
        const shade = 0.55 + 0.45 * Z;
        if (!cell) {
          const grid = ((t.i >> 9) + (t.j >> 9)) & 1;
          col = [34 + grid * 4, 38 + grid * 4, 62 + grid * 6].map(c => c * shade);
        } else {
          const b = BIOMES[cell.palette] ?? BIOMES[0];
          col = cell.water ? rgb(b.water) : cell.blocked ? [128, 124, 136] : rgb(b.turf);
          if (cell.dread) col = [col[0] * 0.5 + 110, col[1] * 0.5 + 20, col[2] * 0.5 + 30];
          col = col.map(c => c * (0.75 + 0.25 * Z));
        }
      }
      data[a] = col[0]; data[a + 1] = col[1]; data[a + 2] = col[2]; data[a + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  // Intended great circle (dotted, ahead of the party).
  const pc = norm([s.party[0] - s.pole[0] * dot(s.party, s.pole), s.party[1] - s.pole[1] * dot(s.party, s.pole), s.party[2] - s.pole[2] * dot(s.party, s.pole)]);
  const bdir = cross(s.pole, pc);
  ctx.fillStyle = '#ffe06699';
  for (let i = 1; i < 240; i++) {
    const t = i * Math.PI / 240 * Math.min(1, 4 / v.zoom + 0.02);
    const q: V3 = [pc[0] * Math.cos(t) + bdir[0] * Math.sin(t), pc[1] * Math.cos(t) + bdir[1] * Math.sin(t), pc[2] * Math.cos(t) + bdir[2] * Math.sin(t)];
    const sp = projectGlobe(v, q);
    if (sp && i % 2 === 0) ctx.fillRect(Math.round(sp.x), Math.round(sp.y), 1, 1);
  }
  // Start point.
  const st = projectGlobe(v, s.spawn);
  if (st) { ctx.fillStyle = '#ffffff'; ctx.fillRect(Math.round(st.x) - 1, Math.round(st.y), 3, 1); ctx.fillRect(Math.round(st.x), Math.round(st.y) - 1, 1, 3); }
  // Places.
  for (const j of ex.journal) {
    const sp = projectGlobe(v, j.p);
    if (!sp) continue;
    const x = Math.round(sp.x), y = Math.round(sp.y);
    const sel = j.id === s.selected;
    ctx.fillStyle = '#10121e';
    ctx.fillRect(x - (sel ? 3 : 2), y - (sel ? 3 : 2), sel ? 7 : 5, sel ? 7 : 5);
    ctx.fillStyle = KIND_COLOR[j.kind];
    ctx.fillRect(x - (sel ? 2 : 1), y - (sel ? 2 : 1), sel ? 5 : 3, sel ? 5 : 3);
  }
  // Party with heading.
  const pp = projectGlobe(v, s.party);
  if (pp) {
    const ah = 7 / k;
    const tip = projectGlobe(v, norm([s.party[0] + s.heading[0] * ah, s.party[1] + s.heading[1] * ah, s.party[2] + s.heading[2] * ah]));
    if (tip) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(pp.x, pp.y); ctx.lineTo(tip.x, tip.y); ctx.stroke();
    }
    ctx.fillStyle = '#10121e'; ctx.fillRect(Math.round(pp.x) - 3, Math.round(pp.y) - 3, 7, 7);
    ctx.fillStyle = '#ff5a5a'; ctx.fillRect(Math.round(pp.x) - 2, Math.round(pp.y) - 2, 5, 5);
  }
}

/** Journal entry nearest a map tap (within 7 px). */
export function hitGlobe(v: GlobeView, journal: JournalEntry[], x: number, y: number) {
  let best: JournalEntry | null = null, bd = 7;
  for (const j of journal) {
    const sp = projectGlobe(v, j.p);
    if (!sp) continue;
    const d = Math.hypot(sp.x - x, sp.y - y);
    if (d < bd) { bd = d; best = j; }
  }
  return best;
}
