// Field camps (Todd 2026-12-22: "My party died ... and got sent back 9 days to a level 1 camp. There
// should be camps spread out everywhere"). The ring camps (camps.ts) are only about 80 on the whole
// planet, days apart. One field camp stands in nearly every CELL x CELL-tile patch of land besides, so a
// wiped party wakes close to where it fell. They need no unlocking to wake at (whoever keeps the fire
// carries the party in); reaching one makes it a checkpoint and warp target like any other camp.
//
// A pure function of the world seed, worked out cell by cell on demand. A camp is placed on the finished
// ground, so no terrain, place or landmark moves because of it.
import { CASTLE_A, CASTLE_B, CHUNK, CHUNKS_PER_FACE, danger, displayLevel, dread, landmarkOfChunk, levelOf, offset, planet, rawTileAt, regionAt, placedTileAt, Tile, wetAt } from './gen';
import { inIsle } from '../monsters/isle';
import { inMoat } from './ember-isle';
import { ihash } from './noise';
import { placesInChunk } from './places';
import { angle, RADIUS, tileCenter, tileOf, type V3 } from './sphere';
import { RING_LEVELS, type Camp } from './camps';

/** Chunks along a cell side (2,048 tiles: a little over half an hour's walk). */
const CELL = 64;
/** Chunks tried per cell, in a seeded order: the first with open ground gets the camp. */
const TRIES = 8;
/** None this close to the starting clearing: Hearth Camp is there. */
const HOME_CLEAR = 600;
const SALT = 0xf1e1d;
const NAMES = ['Campfire', 'Bivouac', 'Rest', 'Halt', 'Fireside', 'Shelter'];
const open = (t: Tile) => t === Tile.Ground || t === Tile.Road || t === Tile.Flowers || t === Tile.Sand || t === Tile.Snow || t === Tile.Marsh;

const cells = new Map<string, Camp | null>();
const pick = (seed: number, face: number, ux: number, uy: number, k: number) => {
  const h = ihash(seed ^ SALT, face * 7919 + ux, uy * 16 + k);
  return { cx: ux * CELL + (h >>> 3) % CELL, cy: uy * CELL + (h >>> 13) % CELL };
};

/** Spots tried in a chunk (tiles from its corner). */
const SPOTS = [[16, 16], [8, 9], [23, 10], [9, 23], [24, 22]];

function siteIn(seed: number, face: number, cx: number, cy: number): V3 | null {
  if (cx >= CHUNKS_PER_FACE || cy >= CHUNKS_PER_FACE) return null;
  const i0 = cx * CHUNK, j0 = cy * CHUNK, mid = tileCenter(face, i0 + CHUNK / 2, j0 + CHUNK / 2);
  // Cheap checks first: the finished ground (towns and landmarks laid out) is slow to work out.
  if (wetAt(seed, mid) || angle(mid, planet(seed).spawn) * RADIUS < HOME_CLEAR) return null;
  if (dread(seed, mid) > 0.05 || inMoat(seed, mid) || inIsle(seed, mid)) return null;
  for (let y = cy - 3; y <= cy + 3; y++) for (let x = cx - 3; x <= cx + 3; x++) {
    if (x >= 0 && y >= 0 && x < CHUNKS_PER_FACE && y < CHUNKS_PER_FACE && placesInChunk(seed, face, x, y).length) return null;
  }
  for (const [a, b] of SPOTS) {
    const i = i0 + a, j = j0 + b;
    // The fire on open ground, with room for the tents round it (trees may stand there).
    const fits = (tile: typeof placedTileAt) => {
      if (!open(tile(seed, face, i, j))) return false;
      for (let y = -3; y <= 3; y += 3) for (let x = -3; x <= 3; x += 3) { const t = tile(seed, face, i + x, j + y); if (!open(t) && t !== Tile.Forest) return false; }
      return true;
    };
    if (!fits(rawTileAt)) continue;
    return !landmarkOfChunk(seed, face, cx, cy) && fits(placedTileAt) ? tileCenter(face, i, j) : null;
  }
  return null;
}

function cellCamp(seed: number, face: number, ux: number, uy: number): Camp | null {
  const key = `${seed}:${face}:${ux}:${uy}`;
  let c = cells.get(key);
  if (c !== undefined) return c;
  c = null;
  for (let k = 0; k < TRIES && !c; k++) {
    const { cx, cy } = pick(seed, face, ux, uy, k), p = siteIn(seed, face, cx, cy);
    if (!p) continue;
    const h = ihash(seed ^ SALT, uy, face * 7919 + ux), d = danger(seed, p, planet(seed).spawn), level = levelOf(d);
    c = {
      id: `camp:f:${face}:${ux}:${uy}`, name: `${CASTLE_A[h % 16]}${CASTLE_B[(h >>> 4) % 8]} ${NAMES[(h >>> 8) % NAMES.length]}`, p, region: regionAt(seed, p),
      ring: Math.max(1, RING_LEVELS.filter(l => l <= level).length - 1), danger: d, level, shown: displayLevel(d),
    };
  }
  if (cells.size > 8192) cells.clear();
  cells.set(key, c);
  return c;
}

export function fieldCampById(seed: number, id: string): Camp | undefined {
  const m = /^camp:f:([0-5]):(\d{1,4}):(\d{1,4})$/.exec(id);
  return m && +m[2] * CELL < CHUNKS_PER_FACE && +m[3] * CELL < CHUNKS_PER_FACE ? cellCamp(seed, +m[1], +m[2], +m[3]) ?? undefined : undefined;
}

/** The field camp whose tile lies in chunk (face, cx, cy), if any (gen.ts chunk pois). */
export function fieldCampInChunk(seed: number, face: number, cx: number, cy: number): Camp | null {
  const ux = Math.floor(cx / CELL), uy = Math.floor(cy / CELL);
  // Only a chunk its cell would try is worth asking about.
  for (let k = 0; k < TRIES; k++) {
    const q = pick(seed, face, ux, uy, k);
    if (q.cx !== cx || q.cy !== cy) continue;
    const c = cellCamp(seed, face, ux, uy), t = c && tileOf(c.p);
    return t && Math.floor(t.i / CHUNK) === cx && Math.floor(t.j / CHUNK) === cy ? c : null;
  }
  return null;
}

/** Field camps within `tiles` of p, nearest first (across cube-face edges too). */
export function fieldCampsNear(seed: number, p: V3, tiles: number): Camp[] {
  // Cells are 1,400 to 2,100 tiles across (cube faces stretch): sample finer than that.
  const step = 1300, n = Math.ceil(tiles / step), got = new Map<string, Camp>();
  for (let b = -n; b <= n; b++) for (let a = -n; a <= n; a++) {
    const t = tileOf(offset(p, a * tiles / n, b * tiles / n));
    const c = cellCamp(seed, t.face, Math.floor(t.i / CHUNK / CELL), Math.floor(t.j / CHUNK / CELL));
    if (c && angle(c.p, p) * RADIUS <= tiles) got.set(c.id, c);
  }
  return [...got.values()].sort((a, b) => angle(a.p, p) - angle(b.p, p));
}
