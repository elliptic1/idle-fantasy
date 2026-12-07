// The party on screen: formation, equipped gear drawn on the heroes, and battle presentation.
//
// Presentation only. world.ts's battle sim still decides every hit, its damage and the
// outcome exactly as before; it hands each hero action to queueTurn() and this module plays
// the actions back one at a time, FF-style: the hero steps out of a half-circle around the
// foe, winds up, strikes, the number pops from the foe at that hero's own fanned slot, and
// the hero steps back. If the sim gets ahead, turns speed up rather than overlap. The only
// timing hook: world.ts waits for turnsBusy() before paying out a won fight.
//
// Hit feedback is deliberately calm (no white flashes, no blinking): a few pixels of
// knockback / shake and a weapon-shaped impact spark at the contact point, at most one
// impact per turn, so rapid hits cannot strobe. A defeated foe fades out.
//
// No per-frame allocations beyond the canvas API: all scratch state is preallocated.
import { armorLook, box, heroBody, heroHand, ink, item, spellFx } from './art';
import { gearType, jobs, type Game } from './economy';
import { jobOf, type Anim } from './jobs/data';
import { isPromoted } from './jobs/state';
import type { Element } from './content';
import type { Sfx } from './audio';
import type { SpellPlan } from './jobs/vfx/gen';
import { drawOver, drawScorch, drawUnder, PHASE, zoomOf, type CastScene, type P } from './jobs/vfx/render';

type Ctx = CanvasRenderingContext2D;
const clamp = (v: number, lo: number, hi: number) => v < lo ? lo : v > hi ? hi : v;
const ease = (t: number) => t * t * (3 - 2 * t);

/** The parts of world.ts's Battle that the presentation reads. */
export interface BattleView {
  elapsed: number; hp: number; max: number; done: number;
  foe: { boss: boolean; look: { size: number; seed: number } };
}

// ---- formation ------------------------------------------------------------------------
// World units (the road is ~2 units wide). Walking: 0.8 apart in a zig-zag. Fighting: a
// half-circle around the foe (angles below), radius arcRadius (bigger for guardians).
export const FORMATION = {
  walkSpacing: 0.8,
  walkStagger: 0.3,
  arcRadius: 1.55,
  arcRadiusBoss: 2.0,
  /** How far (world units) the acting hero steps toward the foe: melee / ranged. */
  stepMelee: 0.62,
  stepRanged: 0.25,
} as const;
const ARC_ANGLE = [-0.95, -0.32, 0.32, 0.95];  // radians from straight behind the foe (the camera sits behind the party, so a shallow arc reads as a half-circle)
const ARC_SIN = ARC_ANGLE.map(Math.sin);
const ARC_COS = ARC_ANGLE.map(Math.cos);

/** Distance in front of the party where the foe stands (world.ts places it here). */
export function foeDistance(b: { foe: { look: { size: number } } }) {
  return b.foe.look.size === 3 ? 1.8 : 1.3;
}

/**
 * In the boat (1.1 sphere world) the heroes stand on deck, BOAT_SEAT_PX apart in sprite
 * pixels. A hero is ~12px wide, so the outer heroes reach 1.5 * 13 + 7 = 26.5px from the
 * centre; the hull below is BOAT_HALF = 31px (62px wide, up from 52px) so nobody stands in
 * the water. In a sea fight the four curve into a shallow arc on deck (outer heroes forward)
 * and the acting hero steps up to the bow rail, all inside the hull. world.ts's boat code
 * should use boatPose() / boatBack() / boatFront() instead of its own seat spacing.
 */
export const BOAT_SEAT_PX = 13;
export const BOAT_HALF = 31;
export const boatSeat = (i: number) => (i - 1.5) * BOAT_SEAT_PX;
const boatOut = { x: 0, y: 0 };
/** Deck position (sprite px, relative to the boat origin) for hero i; reused object. */
export function boatPose(i: number) {
  boatOut.x = boatSeat(i);
  boatOut.y = -5 - Math.abs(i - 1.5) * 2.5 * blend - stepOf(i) * 5;
  return boatOut;
}

let blend = 0;           // 0 = walking formation, 1 = fighting arc
let lastClock = 0;
let lastFoeZ = 1.3;
let lastArcR: number = FORMATION.arcRadius;
let scene: BattleView | null = null;
let gameRef: Game | null = null;

/** Call once per frame before placing heroes. */
export function partyFrame(clock: number, g: Game, b: BattleView | null) {
  const dt = clamp(clock - lastClock, 0, 0.1);
  lastClock = clock;
  gameRef = g;
  blend += ((b ? 1 : 0) - blend) * Math.min(1, dt * 5);
  if (Math.abs(blend - (b ? 1 : 0)) < 0.002) blend = b ? 1 : 0;
  if (b) {
    lastFoeZ = foeDistance(b);
    lastArcR = b.foe.boss ? FORMATION.arcRadiusBoss : FORMATION.arcRadius;
  }
  scene = b;
  shotKind.fill(0);
  for (let k = 0; k < FLOATS; k++) if (fLive[k]) { fAge[k] += dt; if (fAge[k] > fLife[k]) fLive[k] = 0; }
  fxAge += dt;
  impactAge += dt;
}

/** Sideways offset (world units) of hero i from the party centre. */
export function partySide(i: number) {
  const walk = (i - 1.5) * FORMATION.walkSpacing;
  const arc = ARC_SIN[i] * lastArcR + 0.04;
  const side = walk + (arc - walk) * blend;
  return side * (1 - stepOf(i) * stepLen(i) / lastArcR);
}

/** Forward offset (world units) of hero i from the party centre. */
export function partyFwd(i: number, _b?: unknown) {
  const walk = -(i % 2) * FORMATION.walkStagger;
  const arc = lastFoeZ - ARC_COS[i] * lastArcR;
  const z = walk + (arc - walk) * blend;
  return z + (lastFoeZ - z) * stepOf(i) * stepLen(i) / lastArcR - recoil(i) * 0.1;
}

function stepLen(i: number) {
  return ranged(i, cur.spell !== null && !cur.extra?.physical) ? FORMATION.stepRanged : FORMATION.stepMelee;
}

/** 0..1 how far hero i has stepped out of the arc for its turn. */
function stepOf(i: number) {
  if (!cur.active || cur.kind !== 0 || cur.hero !== i) return 0;
  const t = cur.t;
  return t < 0.25 ? ease(t / 0.25) : t < 0.8 ? 1 : 1 - ease((t - 0.8) / 0.2);
}

// ---- presentation speed (Settings) ------------------------------------------------------
const PREFS_KEY = 'idle-fantasy.prefs';
export const COMBAT_PACES = [{ label: 'Normal', k: 1 }, { label: 'Fast', k: 0.6 }, { label: 'Slow', k: 1.45 }] as const;
let pace = 0;
try { pace = clamp(Number(JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}').combatPace) || 0, 0, COMBAT_PACES.length - 1); } catch { pace = 0; }
export function combatPace() { return COMBAT_PACES[pace].label; }
export function cycleCombatPace() {
  pace = (pace + 1) % COMBAT_PACES.length;
  try { localStorage.setItem(PREFS_KEY, JSON.stringify({ combatPace: pace })); } catch { /* per-session only */ }
  return combatPace();
}

// ---- turn queue -------------------------------------------------------------------------
const Q = 16;
const qHero = new Int8Array(Q);
const qDmg = new Float64Array(Q);
const qCrit = new Uint8Array(Q);
const qHits = new Uint8Array(Q);
const qSpell: (string | null)[] = new Array(Q).fill(null);
const qEl: (Element | null)[] = new Array(Q).fill(null);
let qHead = 0, qLen = 0, qPendingDmg = 0;
// [jobs] support turns (heals, buffs, steal, leap) and real foe turns driven by jobs/battle.ts.
/** Extra presentation for a turn (all optional). */
export interface TurnExtra {
  support?: boolean;
  heals?: { target: number; amount: number }[];
  gold?: number;
  weak?: boolean;
  /** Not a spell: a weapon skill, stance, song or steal (swing / strum, never a cast). */
  physical?: boolean;
  /** Foe turns: damage shown on the hit hero, and why it was reduced. */
  amount?: number; ko?: boolean; blocked?: boolean; covered?: boolean;
  /** [jobs] procedural spell effect (docs §14): makes this a full cast sequence. */
  vfx?: SpellPlan;
}
// [jobs] spell casts: the plan of the cast on screen, tap-to-rush, and the lingering scorch decal.
let cast: SpellPlan | null = null;
let rush = 1;
let linger: { plan: SpellPlan; at: P; age: number } | null = null;
const SPELL_TURN = 1.35;   // seconds per cast at Normal pace (1.0-1.6 s; less when the queue backs up)
const footX = new Float32Array(4), footY = new Float32Array(4);
let foeFootX = 90, foeFootY = 170;
const qFoe = new Uint8Array(Q);
const qExtra: (TurnExtra | null)[] = new Array(Q).fill(null);
let foeDriven = false;
let heroDown: readonly boolean[] = [false, false, false, false];
let heroAir: readonly boolean[] = [false, false, false, false];
/** [jobs] Live hero states from jobs/battle.ts (downed heroes kneel, leaping ones leave the field). */
export function setHeroStates(down: readonly boolean[], air: readonly boolean[]) { heroDown = down; heroAir = air; }
const HERO_TURN = 0.62;  // seconds per hero turn at Normal pace (sped up when the queue backs up)
const FOE_TURN = 0.6;
const FOE_EVERY = 2.6;   // a cosmetic foe turn after this long without one
const IMPACT = 0.5;      // turn progress at which a hero's blow lands
const FOE_IMPACT = 0.45;
const cur = {
  active: false, kind: 0, hero: -1, target: -1, t: 0, dur: 1, impacted: false,
  dmg: 0, crit: false, hits: 1, spell: null as string | null, el: null as Element | null,
  extra: null as TurnExtra | null,
};
const turnsTaken = new Uint16Array(4);
let battleRef: BattleView | null = null;
let sinceFoe = 0;
let foeTurns = 0;
let foeShake = 0;        // seconds left of the foe's knockback after a hit
let deathFade = 0;

function resetFor(b: BattleView) {
  battleRef = b;
  qHead = qLen = 0;
  qPendingDmg = 0;
  cur.active = false;
  sinceFoe = 0;
  foeTurns = 0;
  foeShake = 0;
  deathFade = 0;
  foeDriven = false;
  turnsTaken.fill(0);
  fLive.fill(0);
  fxEl = null;
  cast = null; linger = null; rush = 1;
}

/**
 * Queue a hero action that the sim has already resolved (damage is already off the foe's
 * HP). Called from world.ts's fight() instead of spawning floats directly.
 */
export function queueTurn(b: BattleView, hero: number, dmg: number, crit: boolean, spell: string | null, el: Element | null, extra: TurnExtra | null = null) {
  if (b !== battleRef) resetFor(b);
  qPendingDmg += dmg;
  if (qLen === Q) {
    // Far behind the sim: fold into the newest queued turn instead of dropping it.
    const k = (qHead + Q - 1) % Q;
    // [jobs] only into a hero attack turn; otherwise show the damage at once on the bar
    if (qFoe[k] || qExtra[k]?.support) { qPendingDmg = Math.max(0, qPendingDmg - dmg); return; }
    qDmg[k] += dmg; qHits[k]++; qCrit[k] |= crit ? 1 : 0;
    return;
  }
  const k = (qHead + qLen) % Q;
  qHero[k] = hero; qDmg[k] = dmg; qCrit[k] = crit ? 1 : 0; qHits[k] = 1; qSpell[k] = spell; qEl[k] = el;
  qFoe[k] = 0; qExtra[k] = extra;
  qLen++;
}

/**
 * [jobs] Queue a real foe turn (jobs/battle.ts already applied the damage): the foe lunges at
 * `target`, and the hit shows over that hero. Turns off the cosmetic foe turns for this fight.
 */
export function queueFoeTurn(b: BattleView, target: number, extra: TurnExtra) {
  if (b !== battleRef) resetFor(b);
  foeDriven = true;
  if (qLen === Q) return;
  const k = (qHead + qLen) % Q;
  qHero[k] = target; qDmg[k] = 0; qCrit[k] = 0; qHits[k] = 1; qSpell[k] = null; qEl[k] = null;
  qFoe[k] = 1; qExtra[k] = extra;
  qLen++;
}

/** True while turns are still playing (world.ts waits for this before paying out a win). */
export function turnsBusy(b: BattleView) {
  return b === battleRef && (cur.active || qLen > 0);
}

/** HP to draw on the foe's bar: the sim's HP plus damage whose blow has not landed yet. */
export function shownHp(b: BattleView) {
  return b === battleRef ? Math.min(b.max, b.hp + qPendingDmg) : b.hp;
}

/** Advance the turn queue (called from world.ts's fight(), so it pauses with the sim). */
export function stepTurns(b: BattleView, dt: number, sound: (s: Sfx) => void) {
  if (b !== battleRef) resetFor(b);
  sinceFoe += dt;
  foeShake = Math.max(0, foeShake - dt);
  if (b.hp <= 0 && !cur.active && qLen === 0) deathFade = Math.min(1, deathFade + dt / 0.4);
  const k = COMBAT_PACES[pace].k;
  if (!cur.active) {
    if (qLen && qFoe[qHead]) {
      // [jobs] a real foe turn
      const q = qHead;
      qHead = (qHead + 1) % Q; qLen--;
      cur.active = true; cur.kind = 1; cur.t = 0; cur.impacted = false; cur.spell = null; cur.extra = qExtra[q];
      cur.target = qHero[q];
      cur.dur = Math.max(0.3, FOE_TURN * k / (1 + 0.45 * Math.min(qLen, 6)));
      cast = null;
    } else if (qLen) {
      const q = qHead;
      qHead = (qHead + 1) % Q; qLen--;
      cur.extra = qExtra[q];
      cur.active = true; cur.kind = 0; cur.hero = qHero[q]; cur.t = 0; cur.impacted = false;
      cur.dmg = qDmg[q]; cur.crit = qCrit[q] === 1; cur.hits = qHits[q]; cur.spell = qSpell[q]; cur.el = qEl[q];
      cur.dur = Math.max(0.24, HERO_TURN * k / (1 + 0.45 * Math.min(qLen, 6)));
      cast = cur.extra?.vfx ?? null;
      rush = 1;
      if (cast) cur.dur = clamp(SPELL_TURN * k / (1 + 0.2 * Math.min(qLen, 6)), 0.85, 1.6);
      turnsTaken[cur.hero]++;
      if (cur.spell) floatAt(1, cur.hero, cur.spell, '#bfe8ff', 0, 0, 8, cur.dur + 0.25);
    } else if (!foeDriven && b.hp > 0 && b.done <= 0 && b.elapsed > 1 && sinceFoe > FOE_EVERY * k) {
      sinceFoe = 0;
      cur.active = true; cur.kind = 1; cur.t = 0; cur.impacted = false; cur.spell = null; cur.extra = null;
      cur.target = mix32(b.foe.look.seed, foeTurns++) % 4;
      cur.dur = FOE_TURN * k;
      cast = null;
    }
  }
  if (linger) { linger.age += dt / 1.6; if (linger.age >= 1) linger = null; }
  if (!cur.active) return;
  cur.t += dt * (cast && cur.kind === 0 ? rush : 1) / cur.dur;
  if (!cur.impacted && cur.t >= (cur.kind ? FOE_IMPACT : cast ? PHASE.impact : IMPACT)) {
    cur.impacted = true;
    const x = cur.extra;
    if (cur.kind === 0 && x?.support) {
      // [jobs] heal / buff / steal / leap: numbers over the allies, nothing on the foe.
      for (const h of x.heals ?? []) if (h.amount > 0) floatAt(2, h.target, `+${fmt(h.amount)}`, '#8ff0a8', 0, 0, 9, 1.0);
      if (x.gold) floatAt(2, cur.hero, `+${fmt(x.gold)} G`, '#ffd76a', 0, 0, 8, 1.0);
      if (cur.el && !cast) { fxEl = cur.el; fxAge = 0; }
      sound(x.physical ? 'select' : 'spell');
    } else if (cur.kind === 0) {
      if (x?.weak) floatAt(0, cur.hero, 'Weak', '#9fe8ff', 0, -10, 7, 0.8);
      qPendingDmg = Math.max(0, qPendingDmg - cur.dmg);
      foeShake = 0.16;
      const text = `${fmt(cur.dmg)}${cur.crit ? '!' : ''}${cur.hits > 1 ? ` x${cur.hits}` : ''}`;
      floatAt(0, cur.hero, text, cur.crit ? '#ffe066' : cur.spell ? '#e6d2ff' : '#fff6e0', 0, 0, cur.crit ? 11 : 9, 1.0);
      if (cur.crit) floatAt(0, cur.hero, 'CRIT', '#ff9a52', 0, -10, 7, 0.8);
      if (cur.el && !cast) { fxEl = cur.el; fxAge = 0; }
      if (cast) linger = { plan: cast, at: { x: foeFootX, y: foeFootY }, age: 0 };
      impactKind = cur.spell && !x?.physical ? 4 : impactOf(weaponOf(cur.hero));   // weapon skills spark like weapons
      impactAge = 0; impactHero = cur.hero;
      sound(cur.spell ? (cur.el === 'slash' || cur.el === 'earth' ? 'crit' : 'spell') : cur.crit ? 'crit' : 'hit');
    } else if (x) {
      // [jobs] real foe damage
      if (x.amount && x.amount > 0) floatAt(2, cur.target, `-${fmt(x.amount)}`, '#ff7a6a', 0, 0, 9, 1.0);
      if (x.ko) floatAt(2, cur.target, 'Down', '#c8c0d8', 0, -10, 7, 1.1);
      else if (x.covered) floatAt(2, cur.target, 'Cover', '#cfe6ff', 0, -10, 7, 0.8);
      else if (x.blocked) floatAt(2, cur.target, 'Ward', '#e8f4ff', 0, -10, 7, 0.8);
      sound('hit');
    } else {
      const shield = gameRef ? gearType(gameRef, cur.target * 3 + 1) === 'shield' : false;
      floatAt(2, cur.target, shield ? 'Block' : 'Dodge', shield ? '#cfe6ff' : '#e8e0d0', 0, 0, 8, 0.8);
    }
  }
  if (cur.t >= 1) cur.active = false;
}

/**
 * For the lead's 1.1 enemy damage: show a number over the hero who was hit (red), or a heal
 * (green, pass a negative amount). Purely visual; call it when the real hit lands.
 */
export function heroHit(i: number, amount: number) {
  if (amount < 0) floatAt(2, i, `+${fmt(-amount)}`, '#8ff0a8', 0, 0, 9, 1.0);
  else floatAt(2, i, `-${fmt(amount)}`, '#ff7a6a', 0, 0, 9, 1.0);
}

let fmtImpl: (n: number) => string = n => String(Math.round(n));
/** world.ts passes economy's format() so damage uses the HUD's abbreviations (12.3K...). */
export function setNumberFormat(f: (n: number) => string) { fmtImpl = f; }
const fmt = (n: number) => fmtImpl(n);

function mix32(a: number, b: number) {
  let v = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x632be5ab, 0xc2b2ae35);
  v = Math.imul(v ^ v >>> 15, 0x2c1b3c6d);
  return (v ^ v >>> 13) >>> 0;
}

/** 0..1 reaction strength of hero i to the current foe turn. */
function recoil(i: number) {
  if (!cur.active || cur.kind !== 1 || cur.target !== i || cur.t < FOE_IMPACT) return 0;
  return 1 - (cur.t - FOE_IMPACT) / (1 - FOE_IMPACT);
}

// ---- gear lookups ----------------------------------------------------------------------------
// [jobs] Attack style comes from the job (jobs/data.ts anim): the first five reuse the weapon
// animations below (sword swing, spear thrust, dagger stab/throw, staff bolt, axe smash).
const ANIM_STYLE: Record<Anim, string> = {
  slash: 'sword', thrust: 'spear', stab: 'dagger', bolt: 'staff', smash: 'axe',
  flurry: 'flurry', shoot: 'shoot', jump: 'jump', strum: 'strum', spin: 'spin', iai: 'iai',
};
const styleOf = (g: Game, i: number) => ANIM_STYLE[jobOf(g.heroes[i].job).anim];
function weaponOf(i: number) { return gameRef ? styleOf(gameRef, i) : 'sword'; }
function ranged(i: number, spell: boolean) {
  const w = weaponOf(i);
  return spell || w === 'staff' || w === 'shoot' || w === 'strum' || (w === 'dagger' && turnsTaken[i] % 2 === 0);
}
/** Impact spark style: 0 slash, 1 pierce, 2 blunt burst, 3 arcane, 4 spell (element burst). */
function impactOf(w: string) {
  return w === 'spear' || w === 'shoot' || w === 'jump' ? 1 : w === 'axe' || w === 'flurry' ? 2 : w === 'staff' || w === 'strum' ? 3 : 0;
}

// [jobs] Hand-held props drawn instead of the weapon icon (the gear row stays a dagger).
function drawProp(ctx: Ctx, kind: 'bow' | 'harp', x: number, y: number, glow: string, pull: number) {
  if (kind === 'bow') {
    for (let k = -7; k <= 7; k++) box(ctx, '#7c5038', x + 3 - Math.round(Math.abs(k) * Math.abs(k) / 16), y - 8 + k, 2, 1);
    box(ctx, glow, x + 3, y - 15, 1, 1); box(ctx, glow, x + 3, y - 1, 1, 1);
    const sx = x - Math.round(pull * 4);
    box(ctx, '#e8e0d0', sx, y - 14, 1, 13);
    if (pull > 0.1) box(ctx, '#d8c8a0', sx, y - 8, 7, 1);
  } else {
    box(ctx, ink, x - 1, y - 15, 9, 14);
    box(ctx, '#c08a3c', x, y - 14, 2, 12);
    box(ctx, '#e8b848', x, y - 14, 7, 2);
    for (let k = 0; k < 3; k++) box(ctx, '#f4eee2', x + 2 + k * 2, y - 12, 1, 10 - k * 2);
    box(ctx, glow, x + 6, y - 15, 1, 1);
  }
}
let arrowImg: HTMLCanvasElement | null = null;
function arrow() {
  if (arrowImg) return arrowImg;
  const c = document.createElement('canvas');
  c.width = c.height = 12;
  const x = c.getContext('2d')!;
  box(x, '#8c5838', 2, 9, 7, 1);
  box(x, '#eef4fa', 9, 8, 2, 3);
  box(x, '#e03848', 1, 8, 2, 1); box(x, '#e03848', 1, 10, 2, 1);
  return arrowImg = c;
}

const TIER_GLOW = ['#fff6d0', '#fff6d0', '#a8e8ff', '#ffe48c', '#9ff0d8', '#e0b4ff', '#ff9ac8', '#ffffff'];

// ---- floating text (pool) ---------------------------------------------------------------------
// anchor 0: the foe, fanned per hero; 1: above hero (attack names); 2: above hero (hits taken).
const FLOATS = 24;
const fLive = new Uint8Array(FLOATS);
const fAnchor = new Uint8Array(FLOATS);
const fHero = new Int8Array(FLOATS);
const fText: string[] = new Array(FLOATS).fill('');
const fColor: string[] = new Array(FLOATS).fill('');
const fDx = new Float32Array(FLOATS);
const fDy = new Float32Array(FLOATS);
const fSize = new Uint8Array(FLOATS);
const fAge = new Float32Array(FLOATS);
const fLife = new Float32Array(FLOATS);
const FONTS = ['', '', '', '', '', '', '', 'bold 7px monospace', 'bold 8px monospace', 'bold 9px monospace', 'bold 10px monospace', 'bold 11px monospace'];
// Damage fan around the foe (screen px from its middle), one slot per hero on the side that
// hero stands, so numbers from different heroes never land on the same spot.
const FAN_X = [-28, -12, 12, 28];
const FAN_Y = [6, -6, -6, 6];

function floatAt(anchor: number, hero: number, text: string, color: string, dx: number, dy: number, size: number, life: number) {
  let slot = -1, oldest = 0, oldAge = -1, stack = 0;
  for (let k = 0; k < FLOATS; k++) {
    if (!fLive[k]) { if (slot < 0) slot = k; continue; }
    if (fAnchor[k] === anchor && fHero[k] === hero && fAge[k] < 0.5 && fDy[k] <= 0 && dy === 0) stack++;
    if (fAge[k] > oldAge) { oldAge = fAge[k]; oldest = k; }
  }
  if (slot < 0) slot = oldest;
  fLive[slot] = 1; fAnchor[slot] = anchor; fHero[slot] = hero; fText[slot] = text; fColor[slot] = color;
  fDx[slot] = dx; fDy[slot] = dy - stack * 9; fSize[slot] = size; fAge[slot] = 0; fLife[slot] = life;
}

// ---- projectile / screen-space scratch -------------------------------------------------------
const shotKind = new Uint8Array(4);          // 0 none, 1 thrown knife, 2 arcane bolt, 3 spell bolt
const shotProg = new Float32Array(4);
const shotX = new Float32Array(4);
const shotY = new Float32Array(4);
const shotImg: (HTMLCanvasElement | null)[] = [null, null, null, null];
const shotColor: string[] = ['', '', '', ''];
const headX = new Float32Array(4);
const headY = new Float32Array(4);
let foeX = 90, foeY = 160, foeK = 1;
let fxEl: Element | null = null, fxAge = 9;
let impactKind = 0, impactAge = 9, impactHero = 0;

// ---- hero ------------------------------------------------------------------------------------
/** Draw hero i at the current origin (feet), with gear and its turn animation. */
export function drawHero(ctx: Ctx, g: Game, i: number, b: BattleView | null, clock: number) {
  const adult = isPromoted(g, i);   // [jobs] class change: grown-up sprite
  const headH = adult ? -37 : -34;
  const job = g.heroes[i].job;
  const wType = styleOf(g, i);   // [jobs] attack style by job
  const prop = jobOf(job).look.prop;
  const weapon = item(g, i * 3, g.gear[i * 3], false);
  const armorRow = g.gear[i * 3 + 1];
  const look = armorLook(armorRow);
  const hasShield = gearType(g, i * 3 + 1) === 'shield';
  const mine = b !== null && b === battleRef && cur.active && cur.kind === 0 && cur.hero === i;
  const spellTurn = mine && cur.spell !== null && !cur.extra?.physical;
  // [jobs] downed heroes kneel, faded; a leaping Dragoon is off-screen until its dive.
  if (b && !mine && (heroDown[i] || heroAir[i])) {
    const t0 = ctx.getTransform();
    headX[i] = t0.c * headH + t0.e;
    headY[i] = t0.d * headH + t0.f;
    if (heroAir[i]) { box(ctx, '#00000028', -3, -1, 6, 2); return; }
    box(ctx, '#00000030', -7, -1, 14, 3);
    ctx.save();
    ctx.globalAlpha = 0.5;
    ctx.translate(0, 4);
    heroBody(ctx, job, 0, armorLook(g.gear[i * 3 + 1]), false, adult);
    ctx.restore();
    return;
  }
  // Attack animation progress 0..1 inside the turn (after stepping out, before stepping back).
  const m = mine && !spellTurn && cur.t >= 0.25 && cur.t < 0.8 ? (cur.t - 0.25) / 0.55 : -1;
  const c = spellTurn && cur.t >= 0.25 && cur.t < 0.8 ? (cur.t - 0.25) / 0.55 : -1;
  const r = b ? recoil(i) : 0;
  const blocking = r > 0 && hasShield;
  const dodging = r > 0 && !hasShield;
  const throwing = wType === 'dagger' && turnsTaken[i] % 2 === 0;

  box(ctx, '#00000038', -6, -1, 12, 3);
  ctx.save();
  // Hit reactions: brace behind the shield, or hop aside (no flash).
  if (blocking) ctx.translate(0, Math.round(r));
  if (dodging) ctx.translate(Math.round(Math.sin(r * Math.PI) * 4) * (i < 2 ? -1 : 1), 0);
  // [jobs] Dragoon leap (support turn) and dive (attack turn); Dancer spin.
  if (mine && wType === 'jump') {
    const t = cur.t;
    const up = cur.extra?.support ? ease(clamp((t - 0.2) / 0.45, 0, 1)) : 1 - ease(clamp((t - 0.1) / 0.38, 0, 1));
    ctx.translate(0, -Math.round(up * 110));
  }
  if (mine && wType === 'spin' && cur.t > 0.3 && cur.t < 0.7 && Math.floor(cur.t * 20) % 2) ctx.scale(-1, 1);

  let p: number;
  if (c >= 0) p = 4;
  else if (m >= 0) p = wType === 'shoot' || wType === 'strum' ? 4 : m < 0.25 && wType !== 'spear' && wType !== 'dagger' && wType !== 'iai' ? 4 : m < 0.8 ? 5 : 0;
  else if (blocking) p = 5;
  else p = b ? 0 : Math.floor(Math.max(0, clock + i / 11) * 8) % 4;
  if (m >= 0.25 && m < 0.6) ctx.translate(0, -1);

  heroBody(ctx, job, p, look, false, adult);
  const shieldImg = hasShield ? item(g, i * 3 + 1, armorRow, false) : null;
  if (shieldImg && !blocking) {
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(shieldImg, -14, -17 - (adult ? 3 : 0) + (p < 4 ? (p & 1) : 0), 12, 12);
  }
  if (look >= 5) {
    const tw = Math.floor(clock * 6 + i * 3) % 12;
    if (tw < 3) box(ctx, '#ffffff', -5 + tw * 4, -16 + tw, 1, 1);
  }

  // ---- weapon ----
  const [hx, hy] = heroHand(p, adult);
  let angle = 0, offX = 0, offY = 0, show = !prop, smearFrom = 0, smearTo = 0;
  const tierGlow = TIER_GLOW[clamp(g.gear[i * 3].tier, 1, 7)];
  if (c >= 0) {
    angle = -Math.PI / 4;
  } else if (m >= 0) {
    if (wType === 'jump') {
      angle = Math.PI * 0.75;   // spear points down for the dive
    } else if (wType === 'flurry') {
      angle = -Math.PI / 4 + 0.3;
      offY = -Math.round(6 * Math.abs(Math.sin(m * 3 * Math.PI)));
      offX = Math.floor(m * 6) % 2 ? 2 : -1;
    } else if (wType === 'shoot') {
      if (m >= 0.4 && m < 0.6) { shotKind[i] = 1; shotProg[i] = (m - 0.4) / 0.2; shotImg[i] = arrow(); }
    } else if (wType === 'strum') {
      if (m >= 0.3 && m < 0.5) { shotKind[i] = 3; shotProg[i] = (m - 0.3) / 0.2; shotColor[i] = jobs[job].color; }
    } else if (wType === 'iai') {
      // Sheathed until the draw, then one instant cut with a long streak.
      if (m < 0.3) { angle = 2.2; offY = 4; }
      else if (m < 0.42) { const u = (m - 0.3) / 0.12; angle = -1.2 + 2.8 * u; smearFrom = -1.2; smearTo = angle; }
      else angle = 1.6 - 1.2 * ease((m - 0.42) / 0.58);
    } else if (wType === 'spin') {
      angle = -Math.PI / 4 + Math.sin(m * Math.PI * 4) * 1.2;
      offY = -Math.round(3 * Math.sin(m * Math.PI));
    } else if (wType === 'spear') {
      angle = -Math.PI / 4;
      offY = m < 0.25 ? 4 * ease(m / 0.25) : m < 0.45 ? 4 - 15 * ease((m - 0.25) / 0.2) : -11 + 11 * ease((m - 0.45) / 0.55);
    } else if (wType === 'dagger') {
      if (throwing) {
        angle = m < 0.3 ? -1.6 * ease(m / 0.3) : 0.4;
        show = m < 0.3 || m > 0.6;
        if (m >= 0.3 && m < 0.45) { shotKind[i] = 1; shotProg[i] = (m - 0.3) / 0.15; shotImg[i] = weapon; }
      } else {
        const u = m < 0.5 ? m / 0.5 : (m - 0.5) / 0.5;
        angle = -Math.PI / 4 + 0.35;
        offY = -7 * Math.sin(Math.PI * u);
        offX = m < 0.5 ? 0 : -2;
      }
    } else if (wType === 'staff') {
      angle = -Math.PI / 4;
      offY = m < 0.3 ? -3 * ease(m / 0.3) : -3 + 3 * ease((m - 0.3) / 0.7);
      if (m >= 0.3 && m < 0.45) { shotKind[i] = 2; shotProg[i] = (m - 0.3) / 0.15; shotColor[i] = jobs[job].color; }
    } else {
      if (m < 0.25) angle = -2.1 * ease(m / 0.25);
      else if (m < 0.45) { const u = ease((m - 0.25) / 0.2); angle = -2.1 + 3.8 * u; smearFrom = -2.1; smearTo = angle; }
      else angle = 1.7 - 1.5 * ease((m - 0.45) / 0.55);
      if (wType === 'axe' && m >= 0.25) offY = 1;
      if (wType === 'axe' && m < 0.25) offY = -Math.round(3 * ease(m / 0.25));   // overhead wind-up
    }
  } else if (blocking) angle = 0.5;

  if (show) {
    ctx.save();
    ctx.translate(hx + offX, hy + offY);
    ctx.rotate(angle);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(weapon, -4.5, -13.5, 18, 18);
    ctx.restore();
  } else if (prop) {
    // [jobs] bow / harp in hand; the bowstring pulls back during the shot
    const pull = wType === 'shoot' && m >= 0 && m < 0.45 ? ease(m / 0.45) : 0;
    drawProp(ctx, prop, hx - 2 + offX, hy + 2 + offY, tierGlow, pull);
    if (wType === 'strum' && (m >= 0 || c >= 0)) {
      const u = m >= 0 ? m : c;
      for (let k = 0; k < 3; k++) {
        const ny = hy - 14 - ((u * 30 + k * 8) % 18);
        box(ctx, k % 2 ? '#fff4c8' : jobs[job].color, hx + 4 + k * 3, ny, 2, 2);
        box(ctx, k % 2 ? '#fff4c8' : jobs[job].color, hx + 5 + k * 3, ny - 3, 1, 3);
      }
    }
  }
  if (wType === 'iai' && m >= 0.3 && m < 0.5) {
    ctx.globalAlpha = 0.8;
    box(ctx, '#ffffff', -10, hy - 18, 34, 1);
    box(ctx, tierGlow, -6, hy - 17, 26, 1);
    ctx.globalAlpha = 1;
  }
  if (smearTo > smearFrom) {
    ctx.globalAlpha = 0.6;
    for (let k = 0; k <= 6; k++) {
      const a = smearFrom + (smearTo - smearFrom) * k / 6 - Math.PI / 4;
      box(ctx, k > 3 ? '#ffffff' : tierGlow, hx + Math.cos(a) * 11.7 + 4, hy + Math.sin(a) * 13 - 2, 2, 2);
    }
    ctx.globalAlpha = 1;
  }
  if (m >= 0.38 && m < 0.52 && wType === 'spear') {
    const tx = hx + offX, ty = hy + offY - 16;
    box(ctx, tierGlow, tx - 3, ty, 7, 1);
    box(ctx, tierGlow, tx, ty - 3, 1, 7);
    box(ctx, '#ffffff', tx - 1, ty - 1, 3, 3);
  }
  // Orb charging at the weapon tip (staff swing or any spell cast).
  if ((wType === 'staff' && m >= 0 && m < 0.35) || c >= 0) {
    const k = c >= 0 ? Math.min(1, c * 3) : m / 0.35;
    const sx = hx + offX, sy = hy + offY - 17;   // tip of the upright weapon icon
    const rr = 1 + Math.round(k * 2);
    ctx.globalAlpha = 0.5;
    box(ctx, jobs[job].color, sx - rr, sy - 1, rr * 2 + 1, 3);
    box(ctx, jobs[job].color, sx - 1, sy - rr, 3, rr * 2 + 1);
    ctx.globalAlpha = 0.95;
    box(ctx, '#fff4c8', sx - rr - 1, sy, rr * 2 + 3, 1);
    box(ctx, '#fff4c8', sx, sy - rr - 1, 1, rr * 2 + 3);
    box(ctx, '#ffffff', sx - 1, sy - 1, 3, 3);
    ctx.globalAlpha = 1;
    if (c >= 0.25 && c < 0.45) { shotKind[i] = 3; shotProg[i] = (c - 0.25) / 0.2; shotColor[i] = job === 3 ? '#e6d2ff' : jobs[job].color; }
  }
  if (shieldImg && blocking) {
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(shieldImg, -10, -26, 15, 15);
    if (r > 0.7) {   // one small spark at the moment of the block
      box(ctx, '#fff4b0', -7, -28, 9, 1);
      box(ctx, '#fff4b0', -3, -32, 1, 9);
    }
  }

  // Screen-space anchors for projectiles and floating text.
  const t = ctx.getTransform();
  headX[i] = t.c * headH + t.e;
  headY[i] = t.d * headH + t.f;
  footX[i] = t.e; footY[i] = t.f;
  if (shotKind[i]) {
    const lx = hx + offX + (wType === 'dagger' ? 6 : 0), ly = hy + offY + (wType === 'dagger' ? -10 : -17);
    shotX[i] = t.a * lx + t.c * ly + t.e;
    shotY[i] = t.b * lx + t.d * ly + t.f;
  }
  ctx.restore();
}

// ---- foe -------------------------------------------------------------------------------------
/**
 * Apply the foe's lunge (its own turn), a few pixels of knockback when struck and the death
 * fade to the current transform, and remember its screen position. Call before monster().
 */
export function foePose(ctx: Ctx, b: BattleView) {
  let dx = 0, dy = 0;
  if (b === battleRef && cur.active && cur.kind === 1) {
    const u = cur.t;
    const k = u < FOE_IMPACT ? ease(u / FOE_IMPACT) : 1 - ease((u - FOE_IMPACT) / (1 - FOE_IMPACT));
    dy = 7 * k;
    dx = (cur.target - 1.5) * 3 * k;
  }
  if (foeShake > 0) { dy -= 2; dx += (Math.floor(foeShake * 60) & 1) ? 1 : -1; }
  ctx.translate(Math.round(dx), Math.round(dy));
  if (b === battleRef && deathFade > 0) ctx.globalAlpha = 1 - deathFade;
  const t = ctx.getTransform();
  const mid = b.foe.look.size === 3 ? -22 : b.foe.look.size === 2 ? -15 : -11;
  foeX = t.c * mid + t.e;
  foeY = t.d * mid + t.f;
  foeK = t.a;
  foeFootX = t.e; foeFootY = t.f;
}

/** Weapon-shaped impact spark and spell burst on the foe (foe-local coordinates). */
export function foeHits(ctx: Ctx, b: BattleView) {
  if (b !== battleRef) return;
  const a0 = ctx.globalAlpha;   // keeps the death fade
  const mid = b.foe.look.size === 3 ? -22 : b.foe.look.size === 2 ? -15 : -11;
  if (fxEl && fxAge < 0.55) spellFx(ctx, fxEl, fxAge / 0.55);
  if (impactAge >= 0.22 || impactKind === 4) return;
  const u = impactAge / 0.22;
  const x = Math.round(FAN_X[impactHero] * 0.35), y = mid + 2;
  ctx.globalAlpha = a0 * (1 - u * 0.6);
  if (impactKind === 0) {
    // Slash: a short diagonal arc across the contact point.
    for (let k = -4; k <= 4; k++) box(ctx, Math.abs(k) < 2 ? '#ffffff' : '#ffe9b0', x + k * 1.5, y - k * 1.2 - Math.abs(k) * 0.3, 2, 1);
  } else if (impactKind === 1) {
    // Pierce: a vertical streak with a bright point.
    box(ctx, '#fff4c8', x, y - 6 + Math.round(u * 3), 1, 9);
    box(ctx, '#ffffff', x - 1, y - 1, 3, 3);
  } else if (impactKind === 2) {
    // Blunt: a ring burst.
    const rr = Math.round(2 + u * 5);
    for (let k = 0; k < 8; k++) box(ctx, '#ffd890', x + Math.round(Math.cos(k * 0.785) * rr), y + Math.round(Math.sin(k * 0.785) * rr), 1, 1);
  } else {
    // Arcane: a small plus that expands.
    const rr = Math.round(2 + u * 4);
    box(ctx, '#d8c4ff', x - rr, y, rr * 2 + 1, 1);
    box(ctx, '#d8c4ff', x, y - rr, 1, rr * 2 + 1);
  }
  ctx.globalAlpha = a0;
}

// ---- projectiles and floating text (screen space, drawn after all sprites) ----------------------
export function drawShots(ctx: Ctx) {
  if (scene) {
    for (let i = 0; i < 4; i++) {
      const kind = shotKind[i];
      if (!kind) continue;
      const t = clamp(shotProg[i], 0, 1);
      const x = shotX[i] + (foeX - shotX[i]) * t;
      const y = shotY[i] + (foeY - shotY[i]) * t - Math.sin(Math.PI * t) * (kind === 1 ? 10 : 4);
      if (kind === 1) {
        const img = shotImg[i];
        if (!img) continue;
        ctx.save();
        ctx.translate(Math.round(x), Math.round(y));
        ctx.rotate(t * 14);
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(img, -6, -6, 12, 12);
        ctx.restore();
      } else {
        const big = kind === 3;
        const col = shotColor[i] || '#c5a6fe';
        ctx.globalAlpha = 0.5;
        for (let k = 1; k <= 4; k++) {
          const tt = Math.max(0, t - k * 0.06);
          box(ctx, col, shotX[i] + (foeX - shotX[i]) * tt - 1, shotY[i] + (foeY - shotY[i]) * tt - Math.sin(Math.PI * tt) * 4 - 1, big ? 3 : 2, big ? 3 : 2);
        }
        ctx.globalAlpha = 1;
        const rr = big ? 3 : 2;
        box(ctx, ink, x - rr - 1, y - rr + 1, rr * 2 + 3, rr * 2 - 1);
        box(ctx, ink, x - rr + 1, y - rr - 1, rr * 2 - 1, rr * 2 + 3);
        box(ctx, col, x - rr, y - rr + 1, rr * 2 + 1, rr * 2 - 1);
        box(ctx, col, x - rr + 1, y - rr, rr * 2 - 1, rr * 2 + 1);
        box(ctx, '#ffffff', x - 1, y - 1, 2, 2);
      }
    }
  }
  // Floating text.
  ctx.textAlign = 'center';
  ctx.lineWidth = 3;
  ctx.strokeStyle = ink;
  for (let k = 0; k < FLOATS; k++) {
    if (!fLive[k]) continue;
    const a = fAge[k], life = fLife[k];
    let x: number, y: number;
    const h = fHero[k];
    if (fAnchor[k] === 0) {
      // Pop out to the hero's fan slot, then drift up.
      const pop = Math.min(1, a / 0.12);
      const s = Math.max(0.8, foeK);
      x = foeX + FAN_X[h] * (0.4 + 0.6 * pop) * s;
      y = foeY + FAN_Y[h] * s - a * 12;
    } else {
      x = headX[h];
      y = headY[h] - (fAnchor[k] === 2 ? 4 : 0) - a * 8;
    }
    x = Math.round(clamp(x + fDx[k], 14, 166));
    y = Math.round(y + fDy[k]);
    ctx.globalAlpha = clamp((life - a) / 0.3, 0, 1);
    ctx.font = FONTS[fSize[k]] || FONTS[9];
    ctx.strokeText(fText[k], x, y);
    ctx.fillStyle = fColor[k];
    ctx.fillText(fText[k], x, y);
  }
  ctx.globalAlpha = 1;
}

// ---- boat (for the 1.1 sphere world; same art language as bigworld/sprites, 62px wide) ----------
/** Boat back half (mast, sail, rear rail), drawn before the heroes on deck. */
export function boatBack(ctx: Ctx, clock: number) {
  const bob = Math.round(Math.sin(clock * 3));
  box(ctx, '#5a3c26', -1, -40 + bob, 2, 34);
  box(ctx, '#f2ead2', 1, -38 + bob, 16, 16);
  box(ctx, '#d8ccae', 1, -24 + bob, 16, 2);
  box(ctx, '#c8463e', 1, -34 + bob, 16, 3);
  box(ctx, '#6e4a2e', -BOAT_HALF + 3, -9 + bob, BOAT_HALF * 2 - 6, 4);
}

/** Boat hull front, drawn over the heroes' legs, with bow foam while moving. */
export function boatFront(ctx: Ctx, clock: number, moving: boolean) {
  const bob = Math.round(Math.sin(clock * 3));
  const h = BOAT_HALF;
  box(ctx, ink, -h, -8 + bob, h * 2, 9);
  box(ctx, '#8a5a34', -h + 1, -7 + bob, h * 2 - 2, 6);
  box(ctx, '#a8703f', -h + 1, -7 + bob, h * 2 - 2, 2);
  box(ctx, '#5e3c22', -h + 5, -2 + bob, h * 2 - 10, 2);
  for (const x of [-20, -7, 6, 19]) box(ctx, '#e8c25a', x, -5 + bob, 2, 2);
  if (moving) {
    const f = Math.floor(clock * 8) & 1;
    box(ctx, '#ffffffcc', -h - 3 - f, -1, 6, 2);
    box(ctx, '#ffffffcc', h - 3 + f, -1, 6, 2);
    box(ctx, '#ffffff88', -8 + f * 3, 1, 16, 1);
  }
}

// ---- [jobs] spell casts (docs §14) ------------------------------------------------------------
function castScene(W: number, H: number): CastScene | null {
  if (!cast || !scene || scene !== battleRef || !cur.active || cur.kind !== 0) return null;
  const h = cur.hero;
  const allies: P[] = [];
  if (cast.target === 'ally') {
    for (const x of cur.extra?.heals ?? []) if (x.amount > 0 || cur.extra?.heals?.length === 1) allies.push({ x: footX[x.target], y: footY[x.target] });
    if (!allies.length) allies.push({ x: footX[h], y: footY[h] });
  } else for (let i = 0; i < 4; i++) allies.push({ x: footX[i], y: footY[i] });
  return { plan: cast, t: cur.t, caster: { x: footX[h], y: footY[h] }, target: { x: foeX, y: foeY }, ground: { x: foeFootX, y: foeFootY }, allies, W, H };
}

/** Under the sprites: screen dim + vignette, the rune circle and aura under the caster, scorch. */
export function spellUnder(ctx: Ctx, W: number, H: number) {
  const s = castScene(W, H);
  if (s) drawUnder(ctx, s);
  else if (linger && scene) drawScorch(ctx, linger.plan, linger.at, 0.3 + linger.age * 0.7);
}

/** Over the sprites: the generated effect, light shafts and the impact flash. */
export function spellOver(ctx: Ctx, W: number, H: number) {
  const s = castScene(W, H);
  if (s) drawOver(ctx, s);
}

let zoomCanvas: HTMLCanvasElement | null = null;
/** Subtle camera zoom toward the target on big casts (post-process; never a shake). */
export function spellZoom(ctx: Ctx, W: number, H: number) {
  const s = castScene(W, H);
  if (!s) return;
  const z = zoomOf(s.plan, s.t);
  if (z <= 1.002) return;
  const cv = ctx.canvas;
  zoomCanvas ??= document.createElement('canvas');
  if (zoomCanvas.width !== cv.width || zoomCanvas.height !== cv.height) { zoomCanvas.width = cv.width; zoomCanvas.height = cv.height; }
  const zc = zoomCanvas.getContext('2d')!;
  zc.drawImage(cv, 0, 0);
  const fx = s.plan.target === 'foe' ? (s.target.x + s.caster.x) / 2 : s.caster.x, fy = s.plan.target === 'foe' ? (s.target.y + s.caster.y) / 2 : s.caster.y - 14;
  const sx = cv.width / W, sy = cv.height / H;
  const w = cv.width / z, hgt = cv.height / z;
  const x0 = clamp(fx * sx - w / 2, 0, cv.width - w), y0 = clamp(fy * sy - hgt / 2, 0, cv.height - hgt);
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(zoomCanvas, x0, y0, w, hgt, 0, 0, cv.width, cv.height);
  ctx.restore();
}

/** Tap during a cast: play the rest of it 2.5x faster. Returns true when a cast was sped up. */
export function rushCast(): boolean {
  if (!cast || !cur.active || cur.kind !== 0) return false;
  rush = 2.5;
  return true;
}
