// Opened chests fade away (Todd, 2026-12-12: "What's up with all these treasure chests" and, later,
// "They look open": dozens of opened chests piled up round the party). On 2026-12-10 he asked that an
// opened chest not vanish the instant its loot is taken; it now stays a short while, open and empty,
// then fades out and is gone (OPEN_CHEST_LIFE seconds in all, the last OPEN_CHEST_FADE of them fading).
// Only a few are ever kept (OPEN_CHEST_MAX), the oldest dropped first, and an opened chest is scenery:
// never solid, never a detour target, and never opened twice. An overworld chest is spawned on the fly
// and was never saved; once opened, its spot, tier and age are kept in the save (g.openChests) only
// for those few seconds. Dungeon and town chests keep their opened state per floor (progress bits).
// Pure: no DOM, no World (world.ts draws and records).
import { angle, RADIUS, type V3 } from './sphere';

export interface OpenChest { p: V3; tier: number; /** Seconds since it was opened. */ age?: number }

/** Kept chests (oldest dropped first): the few just behind the party. */
export const OPEN_CHEST_MAX = 4;
/** Seconds an opened chest stays on the map before it is gone. */
export const OPEN_CHEST_LIFE = 40;
/** ...the last this many of them it fades out. */
export const OPEN_CHEST_FADE = 10;
/** A new chest never spawns on top of an opened one (a tile and a half, in radians). */
export const OPEN_CHEST_CLEAR = 1.5 / RADIUS;

type Holder = { openChests?: OpenChest[] };

/** Remember a chest opened at `p` (it stays there, open and empty, for OPEN_CHEST_LIFE seconds). */
export function recordOpenChest(g: Holder, p: V3, tier: number) {
  const list = (g.openChests ??= []);
  list.push({ p: [p[0], p[1], p[2]], tier: Math.max(1, Math.min(8, Math.floor(tier) || 1)), age: 0 });
  if (list.length > OPEN_CHEST_MAX) list.splice(0, list.length - OPEN_CHEST_MAX);
}

/** Age every opened chest by `dt` seconds and drop the ones whose time is up. */
export function ageOpenChests(g: Holder, dt: number) {
  const list = g.openChests;
  if (!list?.length || !(dt > 0)) return;
  for (const c of list) c.age = (c.age ?? OPEN_CHEST_LIFE) + dt;
  if (list.some(c => (c.age ?? 0) >= OPEN_CHEST_LIFE)) g.openChests = list.filter(c => (c.age ?? 0) < OPEN_CHEST_LIFE);
}

/** How opaque an opened chest is drawn: 1 until the last OPEN_CHEST_FADE seconds, then down to 0. */
export function openChestAlpha(c: OpenChest) {
  const left = OPEN_CHEST_LIFE - (c.age ?? OPEN_CHEST_LIFE);
  return left >= OPEN_CHEST_FADE ? 1 : Math.max(0, left / OPEN_CHEST_FADE);
}

/** True when an opened chest already sits within `r` of `p` (spawn a new one elsewhere). */
export function openChestNear(g: Holder, p: V3, r = OPEN_CHEST_CLEAR) {
  return (g.openChests ?? []).some(c => angle(c.p, p) < r);
}

/** The opened chests to draw open and empty (minus the one a reveal is drawing right now). */
export function openChestsShown(g: Holder, opening: V3 | null | undefined): OpenChest[] {
  const list = g.openChests ?? [];
  return opening ? list.filter(c => angle(c.p, opening) >= 1e-9) : list;
}

/**
 * Load repair. Saves from before this change kept up to 64 opened chests for ever, with no age: those
 * (and any that ran out of time) are dropped, so an old save's pile of chests is gone at once.
 */
export function sanitizeOpenChests(v: unknown): OpenChest[] {
  if (!Array.isArray(v)) return [];
  const ok = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);
  return v.filter(c => c && Array.isArray(c.p) && c.p.length === 3 && c.p.every(ok) && ok(c.tier) && ok(c.age) && c.age >= 0 && c.age < OPEN_CHEST_LIFE)
    .slice(-OPEN_CHEST_MAX)
    .map(c => ({ p: [c.p[0], c.p[1], c.p[2]] as V3, tier: Math.max(1, Math.min(8, Math.floor(c.tier))), age: c.age as number }));
}
