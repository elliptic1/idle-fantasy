// Hometown opening (Todd, 2026-12-11): a new game starts in the heroes' home town. Each of the four
// walks out of their own house, talks to someone in town, gets their first weapon from the smith,
// they gather at the gate, the elder sees them off, they march out, and the camera pulls back to
// show the world for the first time. ~75 s, mostly automatic, Skip lands in the same end state.
//
// This module is pure (no DOM): the save flag, the finishing step that hands out the starter
// weapons, and the timeline the scene (scene.ts) plays. Tests drive it directly.
import { settleAbsence, type Game } from '../economy';

/** Units: the town is laid out on a 240 x 232 grid (one unit = one sprite pixel at scale 1). */
export const TOWN_W = 240, TOWN_H = 232;
export interface Pt { x: number; y: number }

/** Each hero's own house door (bottom-centre of the house), in party order. */
export const HOUSE_DOORS: readonly Pt[] = [{ x: 42, y: 72 }, { x: 198, y: 72 }, { x: 42, y: 150 }, { x: 198, y: 150 }];
/** Where each hero's townsperson stands (and the spot the hero walks up to). */
export const FOLK_AT: readonly Pt[] = [{ x: 80, y: 96 }, { x: 160, y: 96 }, { x: 78, y: 178 }, { x: 162, y: 178 }];
const TALK_AT: readonly Pt[] = FOLK_AT.map((f, i) => ({ x: f.x + (i % 2 ? -12 : 12), y: f.y }));
/** The weapon shop: the smith stands at its door; heroes step up in front. */
export const SMITH_AT: Pt = { x: 120, y: 72 };
const SHOP_AT: Pt = { x: 120, y: 86 };
/** The town gate (bottom wall), the elder beside it, and the muster line just inside. */
export const GATE: Pt = { x: 120, y: 214 };
export const ELDER_AT: Pt = { x: 166, y: 188 };
const MUSTER: readonly Pt[] = [{ x: 102, y: 198 }, { x: 114, y: 198 }, { x: 126, y: 198 }, { x: 138, y: 198 }];

/** One hero as the scene shows them. */
export interface TownHero { name: string; job: number; weapon: string }

/** A line on screen: who speaks (for the name tag) and the text; `zoom` > 1 closes the camera in. */
export interface Beat { t0: number; t1: number; speaker: string; text: string; focus: Focus; zoom: number; give?: number }
export type Focus = { kind: 'hero'; i: number } | { kind: 'point'; p: Pt } | { kind: 'party' };

/** Timeline constants (seconds). */
export const OPEN = 3.5;          // establishing shot over the town
export const STAGGER = 12.5;      // each hero's turn starts this long after the previous one
const T_DOOR = 0.5, T_STEP = 1.3, T_TALK0 = 3.8, T_TALK1 = 7.6, T_SHOP = 9.8, T_GIVE1 = 12.8, T_MUSTER = 16;
const heroStart = (i: number) => OPEN + STAGGER * i;
export const ELDER_T0 = heroStart(3) + T_MUSTER + 0.6;   // 57.1
export const ELDER_T1 = ELDER_T0 + 5;
export const MARCH_T0 = ELDER_T1;
export const MARCH_T1 = MARCH_T0 + 5.5;
export const REVEAL_T0 = MARCH_T1;
export const REVEAL_T1 = REVEAL_T0 + 9;
/** Whole scene, start to the hand-off to the world. */
export const TOTAL = REVEAL_T1;

const FOLK_LINES: readonly ((h: TownHero) => string)[] = [
  h => `${h.name}! Up with the sun for once? The smith has something waiting for you.`,
  h => `Off at last, ${h.name}? Keep to the roads after dark. Trust me.`,
  h => `${h.name}, dear, I packed you some bread. Come home when the world is done with you.`,
  h => `They say the stars fell beyond the hills, ${h.name}. Bring one back for me!`,
];

/** Who stands where each hero stops to talk (name tag + look). */
export const FOLK: readonly { name: string; look: 'villager' | 'guard' | 'innkeeper' | 'sage' }[] = [
  { name: 'Flower girl', look: 'villager' },
  { name: 'Gate guard', look: 'guard' },
  { name: 'Innkeeper', look: 'innkeeper' },
  { name: 'Old Bren', look: 'sage' },
];

/** The scene's lines, in order. */
export function beats(heroes: readonly TownHero[], town: string): Beat[] {
  const out: Beat[] = [{ t0: 0.4, t1: OPEN, speaker: '', text: `Dawn over ${town}. Today four friends leave home.`, focus: { kind: 'point', p: { x: 120, y: 118 } }, zoom: 0.8 }];
  heroes.forEach((h, i) => {
    const o = heroStart(i);
    out.push({ t0: o + T_TALK0, t1: o + T_TALK1, speaker: FOLK[i].name, text: FOLK_LINES[i](h), focus: { kind: 'hero', i }, zoom: 1.5 });
    out.push({ t0: o + T_SHOP + 0.2, t1: o + T_GIVE1, speaker: '', text: `${h.name} received the ${h.weapon}!`, focus: { kind: 'hero', i }, zoom: 1.5, give: i });
  });
  out.push({ t0: ELDER_T0, t1: ELDER_T1, speaker: 'Elder', text: 'Together at last. Beyond this gate the world is wider than you know. Go, and come home stronger.', focus: { kind: 'point', p: { x: 126, y: 196 } }, zoom: 1.5 });
  out.push({ t0: REVEAL_T0 + 2.5, t1: REVEAL_T1, speaker: '', text: 'And for the first time, they saw the world.', focus: { kind: 'party' }, zoom: 1 });
  return out;
}

/** The line on screen at time t (or null). */
export function beatAt(list: readonly Beat[], t: number): Beat | null {
  for (const b of list) if (t >= b.t0 && t < b.t1) return b;
  return null;
}

/** Has hero i been handed their weapon by time t? */
export const armedAt = (i: number, t: number) => t >= heroStart(i) + T_SHOP + 1.2;

const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const clamp01 = (k: number) => k < 0 ? 0 : k > 1 ? 1 : k;
/** Position along a polyline at fraction k (by length). */
function along(path: readonly Pt[], k: number): Pt {
  let total = 0;
  for (let i = 1; i < path.length; i++) total += Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y);
  let d = clamp01(k) * total;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i], s = Math.hypot(b.x - a.x, b.y - a.y);
    if (d <= s || i === path.length - 1) { const f = s ? clamp01(d / s) : 1; return { x: lerp(a.x, b.x, f), y: lerp(a.y, b.y, f) }; }
    d -= s;
  }
  return path[path.length - 1];
}

/** A hero in the scene at time t: where, visible (out of the house), walking, facing left. */
export interface HeroPose { p: Pt; shown: boolean; walking: boolean; left: boolean }

export function heroAt(i: number, t: number): HeroPose {
  const o = heroStart(i), door = HOUSE_DOORS[i], step = { x: door.x, y: door.y + 8 };
  const talk = TALK_AT[i], muster = MUSTER[i];
  const seg = (t0: number, t1: number, path: Pt[]) => along(path, (t - o - t0) / (t1 - t0));
  const lt = t - o;
  if (lt < T_DOOR) return { p: door, shown: false, walking: false, left: false };
  if (lt < T_STEP) return { p: seg(T_DOOR, T_STEP, [door, step]), shown: true, walking: true, left: false };
  if (lt < T_TALK0) return { p: seg(T_STEP, T_TALK0, [step, { x: step.x, y: talk.y }, talk]), shown: true, walking: true, left: talk.x < step.x };
  if (lt < T_TALK1) return { p: talk, shown: true, walking: false, left: FOLK_AT[i].x < talk.x };
  const shop = { x: SHOP_AT.x + (i % 2 ? 8 : -8), y: SHOP_AT.y };
  if (lt < T_SHOP) return { p: seg(T_TALK1, T_SHOP, [talk, { x: talk.x, y: shop.y }, shop]), shown: true, walking: true, left: shop.x < talk.x };
  if (lt < T_GIVE1) return { p: shop, shown: true, walking: false, left: i % 2 === 1 };
  const plaza = { x: shop.x, y: 120 };
  if (lt < T_MUSTER) return { p: seg(T_GIVE1, T_MUSTER, [shop, plaza, { x: muster.x, y: 186 }, muster]), shown: true, walking: true, left: muster.x < shop.x };
  if (t < MARCH_T0) return { p: muster, shown: true, walking: false, left: false };
  // The march: the line folds into single file (Mira first) and walks out through the gate.
  const m = t - MARCH_T0, col = { x: GATE.x, y: muster.y - i * 11 };
  if (m < 1.2) return { p: { x: lerp(muster.x, col.x, m / 1.2), y: lerp(muster.y, col.y, m / 1.2) }, shown: true, walking: true, left: col.x < muster.x };
  const y = col.y + (m - 1.2) * 26;
  return { p: { x: col.x, y }, shown: y < TOWN_H + 110, walking: true, left: false };
}

/** Door i's opening (0 shut .. 1 open) at time t: it opens as the hero steps out, then shuts. */
export function doorOpen(i: number, t: number) {
  const lt = t - heroStart(i);
  return lt < 0 ? 0 : lt < T_DOOR ? lt / T_DOOR : lt < T_STEP + 0.4 ? 1 : lt < T_STEP + 0.9 ? 1 - (lt - T_STEP - 0.4) / 0.5 : 0;
}

/** Where the camera looks at time t (centre point), before zoom. */
export function focusPoint(list: readonly Beat[], t: number): Pt {
  const b = beatAt(list, t);
  if (b?.focus.kind === 'point') return b.focus.p;
  if (b?.focus.kind === 'hero') return heroAt(b.focus.i, t).p;
  if (t < OPEN) return { x: 120, y: 118 };
  if (t >= MARCH_T0) return { x: GATE.x, y: Math.min(GATE.y + 24, heroAt(0, t).p.y - 10) };
  const i = Math.max(0, Math.min(3, Math.floor((t - OPEN) / STAGGER)));
  return heroAt(i, t).p;
}

// ---- save --------------------------------------------------------------------------


/**
 * Time away (app resumed): settled as usual, except for a new game still at home (the first story
 * or the hometown opening), where the clock just moves on: nothing is earned or walked.
 */
export function settleAway(g: Game, now: number) {
  if (hometownPending(g)) g.stamp = Math.max(g.stamp, now);
  else settleAbsence(g, now);
}

/** A new game that has not played the hometown opening yet. */
export const hometownPending = (g: Pick<Game, 'hometown'>) => g.hometown === false;

/**
 * Does the world run this frame? (main.ts frame loop.) Todd: on a brand-new game nothing moves
 * (no walking, no fights, no world clock) while the first story is open, nor during the hometown
 * scene; the world starts once the heroes have left town. Nothing runs while the title splash is
 * up either, cold start or resume (Todd: "no gameplay until they tap on that splash screen"): the
 * world starts only after the tap. An existing game runs under its other overlays as before,
 * except while the hometown scene is being replayed.
 */
export function worldRuns(g: Pick<Game, 'hometown'>, s: { playing: boolean; townScene: boolean; splash?: boolean }) {
  return !s.splash && !s.townScene && (s.playing || !hometownPending(g));
}

/**
 * The end of the hometown opening (played or skipped, the same state): every hero holds their
 * first weapon, class-appropriate (the job's weapon type, starter tier), and the opening is marked
 * done. No XP, gold or levels change. Safe to call again (a replay changes nothing).
 * Returns the gear rows of the starter weapons.
 */
export function finishHometown(g: Game): number[] {
  const rows = g.heroes.map((_, i) => i * 3);
  for (const r of rows) {
    const row = g.gear[r];
    row.tier = Math.max(1, row.tier);
    row.level = Math.max(1, row.level);
  }
  g.hometown = true;
  return rows;
}
