// Fairy springs and oases (Todd, 2026-12-11: "special places ... Zelda-like fairies, an oasis in the
// woods or the desert"). Places in the wilds, found by walking up to them (map landmarks once found),
// where the party is revived and healed (vitals.ts), with a short refill time (SPRING_COOLDOWN).
// Sparse on purpose (a party that dies a lot should grind, not hop springs): a few per region far
// out, a little denser in the home lands, and one always a short walk from the home town.
// Pure function of the world seed: each 2,048-tile cell of a cube face holds at most one, decided by
// a hash; chunks ask only for the cell they lie in, so nothing is built up front.
import { asLayout, layoutTerrain, wetAt, BIOME, biomeAt, BLOCKED, CHUNK, offset, planet, regionAt, WATER } from './gen';
import { ihash, u01 } from './noise';
import { snap } from './places';
import { angle, N, RADIUS, tileCenter, tileOf, type V3 } from './sphere';
import type { WorldSave } from './explore';

export interface Spring { id: string; name: string; p: V3; region: number; oasis: boolean }

/** Chunks per cell side (a cell is CELL x CHUNK = 2,048 tiles across). */
const CELL = 64;
/** Chance a cell holds a spring: near home (within NEAR tiles) and out in the world (~3-5 per region). */
const P_NEAR = 0.1, P_FAR = 0.012, NEAR = 16_000;
/** The home spring: this far from the starting clearing (a few minutes' walk). */
export const HOME_SPRING_TILES = 1400;
const SALT = 0x5b1e9;

const FAIRY = ['Glimmer', 'Moonpetal', 'Dewlight', 'Willowisp', 'Starbloom', 'Hushfern', 'Silverleaf', 'Lumen', 'Brightmoss', 'Sweetwater'];
const OASIS = ['Palmshade', 'Mirage', 'Sunwell', 'Dune', 'Saffron', 'Jade', 'Camel', 'Cool Rock'];

const isOasis = (seed: number, p: V3) => {
  const pl = planet(seed);
  return biomeAt(seed, p, pl.spawn, pl.seaLevel) === BIOME.Desert;
};
function nameOf(seed: number, p: V3, h: number) {
  return isOasis(seed, p) ? `${OASIS[h % OASIS.length]} Oasis` : `${FAIRY[h % FAIRY.length]} Fairy Spring`;
}

const homeCache = new Map<number, Spring | null>();
/** The spring nearest home (always there, HOME_SPRING_TILES from the start). */
export function homeSpring(seed: number): Spring | null {
  if (homeCache.has(seed)) return homeCache.get(seed)!;
  const pl = planet(seed);
  const h = ihash(seed ^ SALT, 1, 1);
  const a = u01(h) * Math.PI * 2;
  const q = snap(seed, offset(pl.spawn, Math.cos(a) * HOME_SPRING_TILES, Math.sin(a) * HOME_SPRING_TILES), false, 400);
  const s = q ? asLayout(() => ({ id: 'spring:home', name: nameOf(seed, q, h >>> 5), p: q, region: regionAt(seed, q), oasis: isOasis(seed, q) })) : null;
  homeCache.set(seed, s);
  return s;
}

const cellCache = new Map<string, Spring | null>();
/** The spring of the cell holding chunk (face, cx, cy), or null. */
function cellSpring(seed: number, face: number, cx: number, cy: number): Spring | null {
  const ux = Math.floor(cx / CELL), uy = Math.floor(cy / CELL);
  const key = `${seed}:${face}:${ux}:${uy}`;
  if (cellCache.has(key)) return cellCache.get(key)!;
  const h = ihash(seed ^ SALT, face * 7919 + ux, uy);
  let s: Spring | null = null;
  const tx = (ux * CELL + (h >>> 3) % CELL) * CHUNK + (h >>> 11) % CHUNK, ty = (uy * CELL + (h >>> 17) % CELL) * CHUNK + (h >>> 23) % CHUNK;
  if (tx >= N || ty >= N) { cellCache.set(key, null); return null; }
  const p = tileCenter(face, tx, ty);
  const pl = planet(seed);
  const near = angle(p, pl.spawn) * RADIUS < NEAR;
  if (u01(ihash(h, 3, 5)) < (near ? P_NEAR : P_FAR)) {
    const t = layoutTerrain(seed, p);
    const home = homeSpring(seed);
    if (!BLOCKED[t] && !WATER[t] && !(home && angle(home.p, p) * RADIUS < 1500)) {
      // None where the tidied coast (coast.ts) put the sea.
      if (!wetAt(seed, p)) s = asLayout(() => ({ id: `spring:${face}:${ux}:${uy}`, name: nameOf(seed, p, h >>> 7), p, region: regionAt(seed, p), oasis: isOasis(seed, p) }));
    }
  }
  if (cellCache.size > 4096) cellCache.clear();
  cellCache.set(key, s);
  return s;
}

/** Springs whose tile lies in chunk (face, cx, cy) (gen.ts chunk pois). */
export function springsInChunk(seed: number, face: number, cx: number, cy: number): Spring[] {
  const out: Spring[] = [];
  const inChunk = (q: V3) => { const t = tileOf(q); return t.face === face && Math.floor(t.i / CHUNK) === cx && Math.floor(t.j / CHUNK) === cy; };
  const s = cellSpring(seed, face, cx, cy);
  if (s && inChunk(s.p)) out.push(s);
  const home = homeSpring(seed);
  if (home && inChunk(home.p)) out.push(home);
  return out;
}

export const isSpringId = (id: string) => id.startsWith('spring:');

/** The spring was used less than SPRING_COOLDOWN ago (it is still refilling). */
export function springDry(w: WorldSave, id: string, now: number, cooldown: number) {
  const t = w.springs?.[id];
  return typeof t === 'number' && now - t < cooldown && now >= t;
}
export function useSpring(w: WorldSave, id: string, now: number) {
  const all = w.springs ??= {};
  all[id] = now;
  const ids = Object.keys(all);
  if (ids.length > 64) for (const k of ids.sort((a, b) => all[a] - all[b]).slice(0, ids.length - 64)) delete all[k];
}
