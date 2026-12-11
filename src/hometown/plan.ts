// Hometown opening (Todd, 2026-12-11): a new game starts in the heroes' home town, a big walled
// town (layout.ts). Each of the four walks out of their own house in their own neighbourhood,
// talks to someone on the way, gets their first weapon at the armory, they gather at the south
// gate, the elder sees them off, they march out, and the camera pulls back to show the world for
// the first time. ~80 s, mostly automatic; Skip lands in the same end state.
//
// This module is pure (no DOM): the save flag, the finishing step that hands out the starter
// weapons, and the timeline the scene (scene.ts) plays. Tests drive it directly.
import { armoryState, settleAbsence, type Game } from '../economy';
import { armoriesOf } from '../bigworld/armories';
import { homeOf } from '../bigworld/places';
import {
  doorWalk, ELDER_AT, FOLK_AT, GATE, MAIN_X, MUSTER, pathLength, SMITH_AT, toArmory, TOWN_H, TOWN_W, toMuster, toTalk,
  type Pt,
} from './layout';

export { ELDER_AT, FOLK_AT, GATE, SMITH_AT, TOWN_H, TOWN_W, type Pt };

/** One hero as the scene shows them. */
export interface TownHero { name: string; job: number; weapon: string }

/** A line on screen: who speaks (for the name tag) and the text; `zoom` > 1 closes the camera in. */
export interface Beat { t0: number; t1: number; speaker: string; text: string; focus: Focus; zoom: number; give?: number }
export type Focus = { kind: 'hero'; i: number } | { kind: 'point'; p: Pt } | { kind: 'party' };

/** The establishing shot: the camera drifts across the town (mill, plaza, west houses). */
export const OPEN = 6;
export const OPEN_PAN: readonly Pt[] = [{ x: 470, y: 150 }, { x: 300, y: 230 }, { x: 110, y: 240 }];
/** Heroes come out this long apart (each in their own part of town). */
export const STAGGER = 6.5;
/** Walking pace in town (units/s), and how long a chat and a hand-over last. */
const PACE = 62, TALK = 3.8, GIVE = 3.2, GAP = 0.3, T_DOOR = 0.5, T_STEP = 0.8;

/** One hero's day: when each leg starts and ends (s), computed once (schedule()). */
interface Plan { out: number; talk0: number; talk1: number; give0: number; give1: number; muster: number; legs: { t0: number; t1: number; path: Pt[] }[] }

/**
 * Lay out the four heroes' walks so the lines never overlap: chats and hand-overs are taken in a
 * fixed order (talk 0, talk 1, give 0, talk 2, give 1, talk 3, give 2, give 3); a hero who
 * arrives before their turn waits where they are.
 */
function schedule(): Plan[] {
  const plans: Plan[] = [0, 1, 2, 3].map(i => ({ out: OPEN + 0.3 + STAGGER * i, talk0: 0, talk1: 0, give0: 0, give1: 0, muster: 0, legs: [] }));
  const walkT = (p: Pt[]) => pathLength(p) / PACE;
  const arriveTalk = plans.map((pl, i) => pl.out + T_DOOR + T_STEP + walkT(toTalk(i)));
  const arriveCounter: number[] = [];
  let cursor = 0;
  for (const [kind, i] of [['t', 0], ['t', 1], ['g', 0], ['t', 2], ['g', 1], ['t', 3], ['g', 2], ['g', 3]] as const) {
    const pl = plans[i];
    if (kind === 't') {
      pl.talk0 = Math.max(cursor, arriveTalk[i]); pl.talk1 = pl.talk0 + TALK; cursor = pl.talk1 + GAP;
      arriveCounter[i] = pl.talk1 + walkT(toArmory(i));
    } else {
      pl.give0 = Math.max(cursor, arriveCounter[i]); pl.give1 = pl.give0 + GIVE; cursor = pl.give1 + GAP;
      pl.muster = pl.give1 + walkT(toMuster(i));
    }
  }
  plans.forEach((pl, i) => {
    const d = doorWalk(i);
    pl.legs = [
      { t0: pl.out + T_DOOR, t1: pl.out + T_DOOR + T_STEP, path: d },
      { t0: pl.out + T_DOOR + T_STEP, t1: arriveTalk[i], path: toTalk(i) },
      { t0: pl.talk1, t1: arriveCounter[i], path: toArmory(i) },
      { t0: pl.give1, t1: pl.muster, path: toMuster(i) },
    ];
  });
  return plans;
}
const PLANS = schedule();

export const ELDER_T0 = Math.max(...PLANS.map(p => p.muster)) + 0.6;
export const ELDER_T1 = ELDER_T0 + 5;
export const MARCH_T0 = ELDER_T1;
export const MARCH_T1 = MARCH_T0 + 5.5;
export const REVEAL_T0 = MARCH_T1;
export const REVEAL_T1 = REVEAL_T0 + 9;
/** Whole scene, start to the hand-off to the world. */
export const TOTAL = REVEAL_T1;

const FOLK_LINES: readonly ((h: TownHero) => string)[] = [
  h => `${h.name}! Up with the sun for once? The armory has something waiting for you.`,
  h => `Off at last, ${h.name}? Keep to the roads after dark. Trust me.`,
  h => `${h.name}, dear, I packed you some bread. Come home when the world is done with you.`,
  h => `They say the stars fell beyond the hills, ${h.name}. Bring one back for me!`,
];

/** Who each hero stops to talk to (name tag + look). */
export const FOLK: readonly { name: string; look: 'villager' | 'guard' | 'innkeeper' | 'sage' }[] = [
  { name: 'Flower girl', look: 'villager' },
  { name: 'Watchman', look: 'guard' },
  { name: 'Farmer Hale', look: 'innkeeper' },
  { name: 'Old Bren', look: 'sage' },
];

/** The scene's lines, in order. */
export function beats(heroes: readonly TownHero[], town: string): Beat[] {
  const out: Beat[] = [{ t0: 0.4, t1: OPEN, speaker: '', text: `Dawn over ${town}. Today four friends leave home.`, focus: { kind: 'point', p: OPEN_PAN[0] }, zoom: 0.7 }];
  const lines: Beat[] = [];
  heroes.forEach((h, i) => {
    const pl = PLANS[i];
    lines.push({ t0: pl.talk0, t1: pl.talk1, speaker: FOLK[i].name, text: FOLK_LINES[i](h), focus: { kind: 'hero', i }, zoom: 1.5 });
    lines.push({ t0: pl.give0, t1: pl.give1, speaker: 'Smith', text: `${h.name} received the ${h.weapon}!`, focus: { kind: 'hero', i }, zoom: 1.5, give: i });
  });
  out.push(...lines.sort((a, b) => a.t0 - b.t0));
  out.push({ t0: ELDER_T0, t1: ELDER_T1, speaker: 'Elder', text: 'Together at last. Beyond this gate the world is wider than you know. Go, and come home stronger.', focus: { kind: 'point', p: { x: GATE.x + 8, y: GATE.y - 20 } }, zoom: 1.4 });
  out.push({ t0: REVEAL_T0 + 2.5, t1: REVEAL_T1, speaker: '', text: 'And for the first time, they saw how wide the world is.', focus: { kind: 'party' }, zoom: 1 });
  return out;
}

/** The line on screen at time t (or null). */
export function beatAt(list: readonly Beat[], t: number): Beat | null {
  for (const b of list) if (t >= b.t0 && t < b.t1) return b;
  return null;
}

/** Has hero i been handed their weapon by time t? */
export const armedAt = (i: number, t: number) => t >= PLANS[i].give0 + 1.2;

const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const clamp01 = (k: number) => k < 0 ? 0 : k > 1 ? 1 : k;
/** Position and heading along a polyline at fraction k (by length). */
export function along(path: readonly Pt[], k: number): { p: Pt; left: boolean } {
  let total = 0;
  for (let i = 1; i < path.length; i++) total += Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y);
  let d = clamp01(k) * total;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i], s = Math.hypot(b.x - a.x, b.y - a.y);
    if (d <= s || i === path.length - 1) { const f = s ? clamp01(d / s) : 1; return { p: { x: lerp(a.x, b.x, f), y: lerp(a.y, b.y, f) }, left: b.x < a.x }; }
    d -= s;
  }
  return { p: path[path.length - 1], left: false };
}

/** A hero in the scene at time t: where, visible (out of the house), walking, facing left. */
export interface HeroPose { p: Pt; shown: boolean; walking: boolean; left: boolean }

export function heroAt(i: number, t: number): HeroPose {
  const pl = PLANS[i];
  if (t < pl.legs[0].t0) return { p: pl.legs[0].path[0], shown: false, walking: false, left: false };
  if (t < MARCH_T0) {
    let last = pl.legs[0];
    for (const leg of pl.legs) {
      if (t < leg.t0) break;
      last = leg;
      if (t < leg.t1) { const a = along(leg.path, (t - leg.t0) / (leg.t1 - leg.t0)); return { p: a.p, shown: true, walking: true, left: a.left }; }
    }
    // Standing: at a chat face the townsperson; at the counter face the smith; else as they came.
    const p = last.path[last.path.length - 1];
    const left = t >= pl.talk0 && t < pl.talk1 ? FOLK_AT[i].x < p.x : t >= pl.give0 && t < pl.give1 ? SMITH_AT.x < p.x : along(last.path, 1).left;
    return { p, shown: true, walking: false, left };
  }
  // The march: the line folds into single file (Mira first) and walks out through the gate.
  const muster = MUSTER[i];
  const m = t - MARCH_T0, col = { x: MAIN_X, y: muster.y - i * 11 };
  if (m < 1.2) return { p: { x: lerp(muster.x, col.x, m / 1.2), y: lerp(muster.y, col.y, m / 1.2) }, shown: true, walking: true, left: col.x < muster.x };
  const y = col.y + (m - 1.2) * 30;
  return { p: { x: col.x, y }, shown: y < TOWN_H + 110, walking: true, left: false };
}

/** Door i's opening (0 shut .. 1 open) at time t: it opens as the hero steps out, then shuts. */
export function doorOpen(i: number, t: number) {
  const lt = t - PLANS[i].out;
  const shut = T_DOOR + T_STEP + 0.4;
  return lt < 0 ? 0 : lt < T_DOOR ? lt / T_DOOR : lt < shut ? 1 : lt < shut + 0.5 ? 1 - (lt - shut) / 0.5 : 0;
}

/** Where the camera looks at time t (centre point), before zoom. */
export function focusPoint(list: readonly Beat[], t: number): Pt {
  const b = beatAt(list, t);
  if (b?.focus.kind === 'point' && t >= OPEN) return b.focus.p;
  if (b?.focus.kind === 'hero') return heroAt(b.focus.i, t).p;
  if (t < OPEN) {
    // The establishing pan, ending on the first house.
    const k = clamp01(t / OPEN), e = k * k * (3 - 2 * k);
    return along(OPEN_PAN, e).p;
  }
  if (t >= MARCH_T0) return { x: GATE.x, y: Math.min(GATE.y + 30, heroAt(0, t).p.y - 10) };
  // Between lines: follow whoever has the next line (or step out of their door first).
  const next = list.find(x => x.t0 > t && x.focus.kind === 'hero');
  if (next && next.focus.kind === 'hero') {
    const i = next.focus.i, pl = PLANS[i];
    const h = heroAt(i, t);
    if (h.shown || t > pl.out - 1.5) return h.p;
  }
  return { x: GATE.x, y: GATE.y - 20 };
}

/** When hero i steps out (for tests and the scene). */
export const outAt = (i: number) => PLANS[i].out;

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
  // The heroes were just armed at the home armory: when that is the Tier 1 armory, it counts as
  // visited, so the first story step doesn't send them straight back into town (Todd, 2026-12-11).
  if (armoriesOf(g.seed)[0]?.place.id === homeOf(g.seed).id) {
    const st = armoryState(g);
    st.visited = Math.max(st.visited, 1);
  }
  g.hometown = true;
  return rows;
}
