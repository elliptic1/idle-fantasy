// A* on the local chart (design §3): 8 neighbours, octile heuristic, node cap, best-partial fallback.
import { BLOCKED } from './gen';

export interface Cell { x: number; y: number }
const SQRT2 = Math.SQRT2;

export function astar(tiles: Uint8Array, size: number, start: Cell, goal: Cell, maxNodes = 6000): Cell[] {
  const n = size * size;
  const g = new Float32Array(n).fill(Infinity);
  const from = new Int32Array(n).fill(-1);
  const closed = new Uint8Array(n);
  const s = start.y * size + start.x, t = goal.y * size + goal.x;
  const h = (i: number) => {
    const dx = Math.abs(i % size - goal.x), dy = Math.abs(Math.floor(i / size) - goal.y);
    return Math.max(dx, dy) + (SQRT2 - 1) * Math.min(dx, dy);
  };
  // Binary heap of (f, index).
  const heapF: number[] = [], heapI: number[] = [];
  const push = (f: number, i: number) => {
    let k = heapF.length;
    heapF.push(f); heapI.push(i);
    while (k > 0) {
      const p = (k - 1) >> 1;
      if (heapF[p] <= f) break;
      heapF[k] = heapF[p]; heapI[k] = heapI[p];
      k = p;
    }
    heapF[k] = f; heapI[k] = i;
  };
  const pop = () => {
    const top = heapI[0];
    const lf = heapF.pop()!, li = heapI.pop()!;
    if (heapF.length) {
      let k = 0;
      for (;;) {
        const a = 2 * k + 1, b = a + 1;
        if (a >= heapF.length) break;
        const c = b < heapF.length && heapF[b] < heapF[a] ? b : a;
        if (heapF[c] >= lf) break;
        heapF[k] = heapF[c]; heapI[k] = heapI[c];
        k = c;
      }
      heapF[k] = lf; heapI[k] = li;
    }
    return top;
  };
  g[s] = 0;
  push(h(s), s);
  let best = s, bestH = h(s), expanded = 0;
  while (heapF.length && expanded < maxNodes) {
    const i = pop();
    if (closed[i]) continue;
    closed[i] = 1;
    expanded++;
    const hi = h(i);
    if (hi < bestH) { bestH = hi; best = i; }
    if (i === t) { best = i; break; }
    const x = i % size, y = (i - x) / size;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
        const j = ny * size + nx;
        if (closed[j] || BLOCKED[tiles[j]]) continue;
        // No corner cutting past blocked tiles.
        if (dx && dy && (BLOCKED[tiles[y * size + nx]] || BLOCKED[tiles[ny * size + x]])) continue;
        const ng = g[i] + (dx && dy ? SQRT2 : 1);
        if (ng < g[j]) { g[j] = ng; from[j] = i; push(ng + h(j), j); }
      }
    }
  }
  const out: Cell[] = [];
  for (let i = best; i !== -1; i = from[i]) out.push({ x: i % size, y: Math.floor(i / size) });
  return out.reverse();
}

/** True if the straight segment between two chart points crosses no blocked cell. */
export function lineClear(tiles: Uint8Array, size: number, x0: number, y0: number, x1: number, y1: number) {
  const d = Math.hypot(x1 - x0, y1 - y0);
  const steps = Math.max(1, Math.ceil(d * 2.5));
  for (let k = 0; k <= steps; k++) {
    const x = Math.floor(x0 + (x1 - x0) * k / steps), y = Math.floor(y0 + (y1 - y0) * k / steps);
    if (x < 0 || y < 0 || x >= size || y >= size) return false;
    if (BLOCKED[tiles[y * size + x]]) return false;
  }
  return true;
}
