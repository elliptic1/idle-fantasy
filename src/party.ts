import { drawGroundLantern, drawLantern, drawStaffLight, lightKindOf, lightsOut } from './lights';
import { logical } from './projection';
// The party on screen: formation, equipped gear drawn on the heroes, and battle presentation.
//
// Presentation only. world.ts runs the battle in rounds (combat.ts: speed order, damage) and
// hands each resolved action here: queueTurn() for a hero, queueFoeTurn() for the foe. This
// module plays one action at a time, FF-style, at a readable ~0.8 s per action (1x; 2x in
// Settings): the hero steps out of a half-circle around the foe, winds up, strikes, the
// number pops from the foe at that hero's fanned slot, and the hero steps back. The foe
// attacks with its own style (bite, charge, spit, spell, guardian flurry); the struck hero
// recoils, a red number rises over it, its HP bar drops, and at 0 HP it lies down (KO).
// world.ts waits for turnsBusy() before resolving the next action.
//
// Enemy groups (foe-group.ts): with 2-6 foes the heroes drop into a low line below the
// enemy rows. Every action names its foe: a hero steps toward its target (melee heroes stop
// short of the front row), its blow, number and sparks land on that foe, and spells splash
// onto neighbours (smaller numbers, the element burst on each). Each foe lunges at its own
// target from its own spot. A foe whose HP reaches 0 is knocked out on its own: a hop, then
// it squashes down and dissolves into motes in its colour while the rest fight on.
//
// Hit feedback is deliberately calm (no white flashes, no blinking, no shake): a one-shot
// weapon-shaped spark at the contact point, plus a gentle recoil that pushes the foe 1px
// away and eases back. Recoil can start at most once every RECOIL_GAP seconds per foe, so
// fast hits read as sparks on a still sprite instead of a vibration. Only crits (2px) and a
// boss crossing a phase (3px) get a stronger single nudge. With prefers-reduced-motion the
// foe never moves when struck. A defeated foe hops, sinks and dissolves (KO_TIME).
//
// Gear behaves like what it is (gear-fx.ts decides, battle-fx.ts animates): each weapon's
// material, element, type and level set its wind-up, swing arc and speed, trail, impact burst,
// a short hit-stop at contact, the damage number's colours and its sound. Shields and armour
// glint and deflect sparks (or puff, for cloth) when struck; staffs draw a rune circle while
// casting; rings glow on the hand at cast; cloaks flare on the swing and stir while waiting.
//
// No per-frame allocations beyond the canvas API: all scratch state is preallocated.
import { BEASTS, box, heroBody, heroDress, type Dress, heroHand, ink, item, spellFx, cloakHem, itemHD, resOf, POSE, walkFrame, heroBob, heroOffHand, smear, glintHD, drawProp, walker, walkerGrip, heroKit, ringGem } from './art';
import { gearLevel, gearType, jobs, type Game } from './economy';
import { gearFeel, guardOf, type Feel } from './gear-fx';
import { burst, drawFx, guardFx, impactFx, P as PK, setReducedFx, stepFx, trailFx } from './battle-fx';
import { bulkOf, HERO_LINE } from './foe-group';
import { bodyOf } from './monsters/bodies';
import { isMagic, type Element } from './content';
import { jobOf, type Anim } from './jobs/data';
import { isPromoted } from './jobs/state';
import type { Sfx } from './audio';
import type { SpellPlan } from './jobs/vfx/gen';
import { castFocus, drawOver, drawScorch, drawUnder, PHASE, zoomOf, type CastScene, type P } from './jobs/vfx/render';
import { PIXEL_FONT } from './ui/font';
import { frontCanvas, frontImage } from './hero-front';
import type { MoveFrame } from './ui/heroMoves';
import { RUN_BACK, RUN_RATE, TURN_IN, TURN_OUT, shortestTurnSteps, turnFacingAt, danceAt, danceSeed, makeDance, runFacing, type DanceFrame, type DanceStep } from './battle-moves';
import { COMPASS, facingAngle, type Facing } from './walk-facing';
import { spriteFacing } from './bigworld/facing';

type Ctx = CanvasRenderingContext2D;
const clamp = (v: number, lo: number, hi: number) => v < lo ? lo : v > hi ? hi : v;
const ease = (t: number) => t * t * (3 - 2 * t);
/** Fast-out strike curve: most of the swing happens early, then it settles into the blow. */
const snapEase = (t: number) => 1 - (1 - t) ** 3;

/** One foe of the encounter as the presentation reads it (world.ts's Member). */
export interface FoeView {
  look: { size: number; seed: number; hue: number; archetype?: number; special?: string; body?: string };
  hp: number; max: number;
  /** Battle spot, party-relative world units (a lone foe: the classic spot in front). */
  side: number; fwd: number;
}
/** The parts of world.ts's Battle that the presentation reads. hp / max are the group's totals. */
export interface BattleView {
  elapsed: number; hp: number; max: number; done: number;
  foe: { boss: boolean; look: { size: number; seed: number } };
  foes: FoeView[];
}
/** Most foes in one encounter (foe-group.ts MAX_GROUP). */
const NF = 6;
const isGroup = (b: BattleView | null) => !!b && b.foes.length > 1;

// ---- formation ------------------------------------------------------------------------
/**
 * Heroes draw at this fixed sprite scale wherever they stand (world.ts passes it to at()).
 * 1.5 = +20% over the old depth-rounded 1.25, and fixed so a hero stepping in and out of the
 * battle arc no longer pops between 1.25 and 1.5. The world canvas is 180 px wide, so a true
 * integer step would be 2x (+60%); 1.5 is the regular 2:3 pixel pattern.
 */
export const HERO_SCALE = 1.5;
// World units (the road is ~2 units wide). Walking: 0.8 apart in a zig-zag. Fighting: a
// half-circle around the foe (angles below), radius arcRadius (bigger for guardians).
export const FORMATION = {
  walkSpacing: 0.95,
  walkStagger: 0.32,
  arcRadius: 1.95,
  arcRadiusBoss: 2.45,
  /**
   * How far (world units) the acting hero runs toward the foe: melee / ranged. GB-136: 2.1x the
   * old 0.62 / 0.25 (Todd: "two or three times the distance up towards the monster").
   */
  stepMelee: 1.3,
  stepRanged: 0.52,
} as const;
const ARC_ANGLE = [-1.12, -0.46, 0.46, 1.12];  // radians from straight behind the foe (the camera sits behind the party, so a shallow arc reads as a half-circle)
const ARC_SIN = ARC_ANGLE.map(Math.sin);
const ARC_COS = ARC_ANGLE.map(Math.cos);

/** Distance in front of the party where the foe stands (world.ts places it here). */
export function foeDistance(b: { foe: { look: { size: number } } }) {
  return b.foe.look.size === 3 ? 2.5 : 1.95;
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
  boatOut.y = -5 - Math.abs(i - 1.5) * 2.5 * blend - stepOf(i) * 10;
  return boatOut;
}

// Seen from any side (Todd 2026-12-27: "looking around during a fight was being able to see the fight from
// any angle"): world.ts turns the spots, this turns the heroes. 0 is the party's own view, from behind it.
let viewFace: Facing = 'up';
/** How far the camera has swung round the fight (radians, + = to the right), for everything drawn until it is set back to 0. */
export function setFightView(a: number) { viewFace = a ? spriteFacing(-a, viewFace) : 'up'; }
/** A facing in the party's own view, as this view shows it. */
const seen = (f: Facing): Facing => viewFace === 'up' ? f : COMPASS[(COMPASS.indexOf(f) + COMPASS.indexOf(viewFace)) % 8];
/** Which way "toward the foe" is on screen (unit, y down). */
const ahead = () => { const a = facingAngle(viewFace); return { x: Math.sin(a), y: -Math.cos(a) }; };

let blend = 0;           // 0 = walking formation, 1 = fighting arc (or the group line)
let groupMode = false;   // the last battle was a group fight (kept while the party walks off)
let lastClock = 0;
let lastFoeZ = 1.3;
let lastArcR: number = FORMATION.arcRadius;
let scene: BattleView | null = null;
let gameRef: Game | null = null;

// ---- gear shine ------------------------------------------------------------------------------
// When a hero's weapon, armor/shield or trinket gets better (upgrade, Upgrade best, loot, a
// chest, a purchase), a soft glint sweeps across that piece on the play screen. Changes are
// detected from the save itself, so every source is covered, and the glint waits until the
// world is visible again (main.ts: setWorldVisible) so it isn't spent behind the Heroes panel.
const SHINE = 1.0;
const gearSeen = new Int32Array(12).fill(-1);   // level * 16 + tier per slot; -1 = not seen yet
const shineAge = new Float32Array(12).fill(9);
const shineWait = new Float32Array(12).fill(-1);   // seconds until a pending shine starts; -1 none
let worldVisible = true;
export function setWorldVisible(v: boolean) { worldVisible = v; }
function watchGear(g: Game, dt: number) {
  let queued = 0;
  for (let k = 0; k < 12; k++) {
    const row = g.gear[k], v = row.level * 16 + row.tier;
    if (gearSeen[k] >= 0 && v > gearSeen[k]) shineWait[k] = 0.25 + 0.15 * queued++;
    gearSeen[k] = v;
    shineAge[k] += dt;
    if (shineWait[k] >= 0 && worldVisible) {
      shineWait[k] -= dt;
      if (shineWait[k] < 0) { shineWait[k] = -1; shineAge[k] = 0; }
    }
  }
}

/** Call once per frame before placing heroes. */
export function partyFrame(clock: number, g: Game, b: BattleView | null) {
  const dt = clamp(clock - lastClock, 0, 0.1);
  lastClock = clock;
  gameRef = g;
  watchGear(g, dt);
  blend += ((b ? 1 : 0) - blend) * Math.min(1, dt * 5);
  if (Math.abs(blend - (b ? 1 : 0)) < 0.002) blend = b ? 1 : 0;
  if (b) {
    groupMode = isGroup(b);
    lastFoeZ = groupMode ? b.foes[0].fwd : foeDistance(b);
    lastArcR = b.foe.boss ? FORMATION.arcRadiusBoss : FORMATION.arcRadius;
  }
  scene = b;
  trackRuns(dt);
  trackSwap(b, dt);
  trackDance(b, dt);
  shotKind.fill(0);
  for (let k = 0; k < FLOATS; k++) if (fLive[k]) { fAge[k] += dt; if (fAge[k] > fLife[k]) fLive[k] = 0; }
  fxAge += dt;
  impactAge += dt;
  for (let i = 0; i < 4; i++) hHitAge[i] += dt;
  for (let j = 0; j < NF; j++) koAge[j] += dt;
  stepFx(dt);
}

// ---- reaching (treasure, interactions) ------------------------------------------------------
let reachHero = -1, reachSide = 0, reachFwd = 0, reachK = 0;
/**
 * Walk hero i toward (side, fwd) world units from the party centre and kneel there; k 0..1
 * blends from its formation spot (TreasureReveal.reach() drives k). Pass i = -1 to clear.
 */
export function setReach(i: number, side: number, fwd: number, k: number) {
  reachHero = k > 0 ? i : -1; reachSide = side; reachFwd = fwd; reachK = clamp(k, 0, 1);
}
/** The hero standing closest to (side, fwd) in the walking formation. */
export function nearestHero(side: number, fwd: number) {
  let best = 0, bd = Infinity;
  for (let i = 0; i < 4; i++) {
    const dx = (i - 1.5) * FORMATION.walkSpacing - side, dz = -(i % 2) * FORMATION.walkStagger - fwd;
    const d = dx * dx + dz * dz;
    if (d < bd) { bd = d; best = i; }
  }
  return best;
}

/** Formation spot of hero i before any step out: the walking zig-zag blended into the battle arc. */
function baseSide(i: number) {
  const walk = (i - 1.5) * FORMATION.walkSpacing;
  const arc = groupMode ? HERO_LINE[i].side : ARC_SIN[i] * lastArcR + 0.04;
  return walk + (arc - walk) * blend;
}
function baseFwd(i: number) {
  const walk = -(i % 2) * FORMATION.walkStagger;
  const arc = groupMode ? HERO_LINE[i].fwd : lastFoeZ - ARC_COS[i] * lastArcR;
  return walk + (arc - walk) * blend;
}
/** Sideways offset (world units) of hero i from the party centre. */
export function partySide(i: number) {
  const side = baseSide(i) + stepNow(i)[0];
  return i === reachHero ? side + (reachSide - side) * ease(reachK) : side;
}

/** Forward offset (world units) of hero i from the party centre. */
export function partyFwd(i: number, _b?: unknown) {
  const fwd = baseFwd(i) + stepNow(i)[1] - recoil(i) * 0.1;
  return i === reachHero ? fwd + (reachFwd - fwd) * ease(reachK) : fwd;
}

function stepLen(i: number) {
  return ranged(i, casting()) ? FORMATION.stepRanged : FORMATION.stepMelee;
}
/** Group fights: how far along the way to its target spot a hero runs (melee all the way). */
function stepFrac(i: number) { return ranged(i, isMagic(cur.el)) ? 0.45 : 1; }
/**
 * Group fights: the spot a hero runs to: just short of its target (melee) or of the front row
 * (ranged), half a step to the hero's side of the target, so the struck foe stays in view.
 */
function stepSide(i: number) {
  const f = scene?.foes[cur.tgt];
  if (!f) return 0;
  const toward = Math.max(-1.9, Math.min(1.9, f.side));
  return toward + (HERO_LINE[i].side <= toward ? -0.6 : 0.6);
}
function stepFwd(i: number) {
  const f = scene?.foes[cur.tgt];
  return ranged(i, isMagic(cur.el)) ? (f ? Math.min(f.fwd, lastFoeZ) : lastFoeZ) - 0.9 : (f ? f.fwd : lastFoeZ) - 0.35;
}
/** Full step-out offset (side, fwd world units) of hero i toward the current turn's target. */
function stepVec(i: number): [number, number] {
  const bs = baseSide(i), bf = baseFwd(i);
  if (groupMode) { const f = stepFrac(i); return [(stepSide(i) - bs) * f, (stepFwd(i) - bf) * f]; }
  // A lone foe may stand off the arc's centre, where the ground is good (bigworld/fight-ground.ts).
  const f = scene?.foes[0], L = stepLen(i) / lastArcR;
  return [((f ? f.side : 0) - bs) * L, ((f ? f.fwd : lastFoeZ) - bf) * L];
}

// GB-136: the run back is the hero's own, after its turn: the turn ends at 0.8 of HERO_TURN as
// before (timing and damage untouched) and the next action starts while it jogs home facing the
// camera, then stands side-on a moment, turning back to the foe.
const retAge = new Float32Array(4).fill(-1);   // seconds into the run back, -1 = not running back
const retVec: [number, number][] = [[0, 0], [0, 0], [0, 0], [0, 0]];
const wasOut = [false, false, false, false];
const runBack = () => RUN_BACK * COMBAT_PACES[pace].k;
const turnIn = () => TURN_IN * COMBAT_PACES[pace].k;
/** Hero i is out of the arc for its turn (running out or striking). */
function outNow(i: number) { return cur.active && cur.kind === 0 && cur.hero === i && cur.t < 0.8; }
function trackRuns(dt: number) {
  for (let i = 0; i < 4; i++) {
    const out = outNow(i);
    if (out) { retVec[i] = stepVec(i); retAge[i] = -1; }
    else if (wasOut[i]) retAge[i] = 0;
    else if (retAge[i] >= 0) { retAge[i] += dt; if (retAge[i] > runBack() + turnIn()) retAge[i] = -1; }
    wasOut[i] = out;
  }
}
/** 0..1 how far hero i is out of the arc: running out, at the foe, or running back. */
function stepOf(i: number) {
  if (outNow(i)) return cur.t < 0.25 ? ease(cur.t / 0.25) : 1;
  if (retAge[i] >= 0) return 1 - ease(clamp(retAge[i] / runBack(), 0, 1));
  return wasOut[i] ? 1 : 0;
}
const stepOut: [number, number] = [0, 0];
function stepNow(i: number): [number, number] {
  const k = stepOf(i);
  if (k <= 0) { stepOut[0] = stepOut[1] = 0; return stepOut; }
  const v = outNow(i) ? stepVec(i) : retVec[i];
  stepOut[0] = v[0] * k; stepOut[1] = v[1] * k;
  return stepOut;
}
/** Tests: the full step-out offset of the acting hero, and the run state. */
export function stepInfo(i: number) { return { out: outNow(i), k: stepOf(i), vec: outNow(i) ? stepVec(i) : retVec[i], back: retAge[i] }; }

/**
 * What hero i shows while running (GB-136): toward the foe (until its wind-up at 0.25 of the
 * turn) facing away or to the side, home again facing the camera or to the side, then a moment
 * side-on as it turns back to the foe. Null: standing in the arc or striking (back view).
 */
function runAct(i: number, wType: string): DanceFrame | null {
  const run = POSE.WALK + walkFrame(lastClock * RUN_RATE + i * 0.13);
  if (outNow(i)) {
    if (cur.t >= 0.25 || wType === 'jump') return null;
    const v = stepVec(i);
    return { face: runFacing(v[0], v[1], false), pose: run, lift: 0, dx: 0 };
  }
  if (retAge[i] < 0 && !wasOut[i]) return null;
  const v = retVec[i], home = runFacing(v[0], v[1], true), side = runSide(i);
  if (retAge[i] < runBack()) {
    // GB-136b: a half turn from the foe to the camera goes through the hero's own side's profile
    // (and the 3/4 views either side of it), never showing its back on the way home
    const st = shortestTurnSteps('up', home, side), u = Math.max(0, retAge[i]) / (runBack() * TURN_OUT);
    const face = st.length > 1 && u < 1 ? st[Math.min(st.length - 2, Math.floor(u * (st.length - 1)))] : home;
    return { face, pose: run, lift: 0, dx: 0 };
  }
  // home: turn back to the foe the short way (right of it counterclockwise, left clockwise)
  const face = turnFacingAt(home, 'up', side, clamp((retAge[i] - runBack()) / turnIn(), 0, 1));
  return face === 'up' ? null : { face, pose: POSE.IDLE + 1, lift: 0, dx: 0 };
}
/**
 * Which side of the foe hero i stands on (+1 right, -1 left), for the way it turns: the side it
 * ran in from, else its place in the line (heroes 0-1 left of centre, 2-3 right).
 */
function runSide(i: number) {
  const v = retVec[i][0];
  return Math.abs(v) > 0.05 ? (v < 0 ? 1 : -1) : Math.sign(baseSide(i)) || (i < 2 ? -1 : 1);
}
/** Tests: which side of the foe hero i turns by (+1 right: counterclockwise home, -1 left: clockwise). */
export function turnSideOf(i: number) { return runSide(i); }

// The lantern swap (Todd 2026-12-22): at night a hero walks with the lantern in the off hand and the
// shield on its back. When a fight starts it kneels, stands the lantern on the ground and brings the
// shield round onto the arm; when the fight is won it slings the shield and picks the lantern up again.
const SWAP_WAIT = 0.55, SWAP_OUT = 1, SWAP_BACK = 0.65;   // seconds at 1x: the camera coming in, putting down, picking up
/** Progress of the swap at which the kneel starts and ends, the lantern stands, and the shield starts round. */
const SWAP = { kneel: 0.08, stands: 0.38, rise: 0.54, shield: 0.56 } as const;
/** Where the lantern stands, sprite units from the hero's home spot (its off-hand side). */
const GROUND_LANTERN = [-11, 1] as const;
const swapK = new Float32Array(4);   // 0 lantern in hand, shield on the back .. 1 lantern down, shield on the arm
let swapWait = 0;
const carriesLantern = (i: number) => !!gameRef && lightKindOf(gameRef.heroes[i].job) === 'lantern';
function trackSwap(b: BattleView | null, dt: number) {
  const k = COMBAT_PACES[pace].k;
  if (!b || !lightsOut()) { swapK.fill(b ? 1 : 0); swapWait = 0; return; }   // by day, or a fight fled or lost: no show
  swapWait += dt;
  const won = b.done > 0 && !turnsBusy(b);
  for (let i = 0; i < 4; i++) {
    if (heroDown[i]) continue;   // knocked out: whatever it put down stays there
    if (won) { if (retAge[i] < 0 && !wasOut[i]) swapK[i] = Math.max(0, swapK[i] - dt / (SWAP_BACK * k)); }
    else if (cur.active && cur.kind === 0 && cur.hero === i) swapK[i] = 1;
    else if (swapWait > SWAP_WAIT * k) swapK[i] = Math.min(1, swapK[i] + dt / (SWAP_OUT * k));
  }
}
const anyLantern = () => heroDown.some((d, i) => !d && carriesLantern(i));
/** Seconds the first turn of a fight waits for the lanterns to go down, given they are lit (world.ts startBattle). */
export function lanternDownTime() { return anyLantern() ? (SWAP_WAIT + SWAP_OUT) * COMBAT_PACES[pace].k : 0; }
/** Seconds a win waits for the lanterns to be picked up again, given they are lit (world.ts won). */
export function lanternUpTime() { return anyLantern() ? SWAP_BACK * COMBAT_PACES[pace].k : 0; }
/** Hero i's lantern: 'hand', 'ground' or null (lights out, or a mage's staff), and how far the swap is (0..1). */
export function lanternState(i: number) {
  return { at: !lightsOut() || !carriesLantern(i) ? null : swapK[i] >= SWAP.stands ? 'ground' as const : 'hand' as const, k: swapK[i] };
}
/** Hero i's spot in the formation, without its turn's step out: where its lantern stands. */
export function partyHome(i: number) { return { side: baseSide(i), fwd: baseFwd(i) }; }
/** Hero i's lantern if it stands on the ground, at the origin (the hero's home spot). */
export function drawLanternDown(ctx: Ctx, i: number, clock: number) {
  if (lanternState(i).at === 'ground') drawGroundLantern(ctx, GROUND_LANTERN[0], GROUND_LANTERN[1], clock);
}

// GB-136: the victory dance, generated afresh for every hero every fight (battle-moves.ts).
let danceFight = Math.floor(Math.random() * 1e9);
let danceT = -1, danceGap = 0;
const dances: DanceStep[][] = [[], [], [], []];
/** Tests: start the next dance from this fight number (seeded, repeatable). */
export function setDanceFight(n: number) { danceFight = n; danceT = -1; }
/** The current dance of hero i (tests, sheets), and how far into it the party is (s, -1 none). */
export function heroDance(i: number) { return { steps: dances[i], t: danceT }; }
const cheerNow = (b: BattleView | null) => victoryOn || (!!b && b.done > 0 && !turnsBusy(b));
function trackDance(b: BattleView | null, dt: number) {
  if (cheerNow(b)) {
    if (danceT < 0) {
      danceFight = (danceFight + 1) >>> 0;
      for (let i = 0; i < 4; i++) dances[i] = makeDance(danceSeed(danceFight, i), i);
      danceT = 0;
    } else danceT += dt;
    danceGap = 0;
  } else if (danceT >= 0 && (danceGap += dt) > 0.25) danceT = -1;
}
/** Hero i's dance frame now (null: no dance on). */
function danceAct(i: number): DanceFrame | null {
  return danceT >= 0 && dances[i].length ? danceAt(dances[i], danceT + i * 0.05, Math.sign(baseSide(i)) || (i < 2 ? -1 : 1)) : null;
}

// ---- presentation speed (Settings) ------------------------------------------------------
const PREFS_KEY = 'idle-fantasy.prefs';
// Readable by default (1x); 2x for players who want it quicker. Offline math is unaffected.
export const COMBAT_PACES = [{ label: '1x', k: 1 }, { label: '2x', k: 0.5 }] as const;
let pace = 0;
try {
  // Old saves: 0 Normal, 1 Fast, 2 Slow. Fast maps to 2x; Slow (and anything else) to 1x.
  const v = Number(JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}').combatPace) || 0;
  pace = v === 1 ? 1 : 0;
} catch { pace = 0; }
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
const qKind = new Uint8Array(Q);     // 0 hero action, 1 foe action
const qStyle = new Uint8Array(Q);    // foe attack style (combat.ts FOE_STYLE)
const qPer = new Float32Array(Q);    // foe: fraction of the target's HP per hit
const qHue = new Uint16Array(Q);
const qFoe = new Int8Array(Q);       // hero action: the target foe; foe action: the acting foe
const qSplash = new Float64Array(Q * NF);   // hero action: splash damage (shown) on each other foe
const qLost = new Float64Array(Q * NF);     // hero action: HP each foe actually lost (what its bar holds back)
let qHead = 0, qLen = 0, qPendingDmg = 0;
// [jobs] support turns (heals, buffs, steal, leap) and per-hero HP / statuses from jobs/battle.ts.
/** Extra presentation for a turn (all optional). */
export interface TurnExtra {
  support?: boolean;
  heals?: { target: number; amount: number }[];
  gold?: number;
  /** [steal] A steal attempt: 'hit' floats "Stole 24g!" (with `gold`), 'miss' floats "Missed!". */
  steal?: 'hit' | 'miss';
  weak?: boolean;
  /** Not a spell: a weapon skill, stance, song or steal (swing / strum, never a cast). */
  physical?: boolean;
  /** Foe turns: why the hit was reduced (Cover, Ward). */
  blocked?: boolean; covered?: boolean;
  /** [jobs] procedural spell effect (docs §14): makes this a full cast sequence. */
  vfx?: SpellPlan;
  /** [ai] Protect: a shield shimmer over the party; Cover: a shield over the guarded ally. */
  aura?: 'shield' | 'cover';
  auraOn?: number;
}
/**
 * Does this hero turn aim anything (thrown weapon, arrow, staff bolt, cast orb) at the foe?
 * Support turns (heal, buff, song, steal, leap) do not, unless their spell plan targets the foe (Slow).
 */
export function aimsAtFoe(x: TurnExtra | null | undefined): boolean {
  if (!x?.support) return true;
  return x.vfx?.target === 'foe';
}
// [jobs] spell casts: the plan of the cast on screen, tap-to-rush, and the lingering scorch decal.
let cast: SpellPlan | null = null;
let rush = 1;
let linger: { plan: SpellPlan; at: P; age: number } | null = null;
const SPELL_TURN = 1.35;   // seconds per cast at 1x (0.85-1.6 s; less when the queue backs up)
const qExtra: (TurnExtra | null)[] = new Array(Q).fill(null);
let heroDown: readonly boolean[] = [false, false, false, false];
let heroAir: readonly boolean[] = [false, false, false, false];
let heroHpRef: ArrayLike<number> = [1, 1, 1, 1];
/**
 * [jobs] Live hero states from jobs/battle.ts: HP fractions (the bars under the heroes), downed
 * heroes (they lie down until raised or the fight ends) and leaping Dragoons (off the field).
 */
export function setHeroStates(down: readonly boolean[], air: readonly boolean[], hp?: ArrayLike<number>) {
  heroDown = down; heroAir = air;
  if (hp) heroHpRef = hp;
}
// ---- poses the world asks for (hi-res sprites) ----------------------------------------------
const idleOn = [false, false, false, false];
let victoryOn = false;
/**
 * Hero i stands still: idle breathing instead of the walk cycle. Optional: a hero drawn with clock
 * 0 outside battle (world.ts's still party) breathes anyway.
 */
export function setIdle(i: number, on: boolean) { if (i >= 0 && i < 4) idleOn[i] = on; }
/**
 * The victory beat: standing heroes raise their weapons and cheer. It also plays by itself while a
 * won battle waits out its beat (b.done > 0); world.ts can hold it on past the battle with this.
 */
export function setVictory(on: boolean) { victoryOn = on; }
/** Idle breath frame (0-3) at time t: in, deeper, back out, rest (~2.5 s a cycle). */
const idleFrame = (t: number) => [0, 1, 2, 1][Math.floor(Math.max(0, t) * 1.6) % 4];
/** Hi-res body pose for attack progress m of weapon style w (wind-up W, strike S fractions). */
function attackPose(w: string, m: number, W: number, S: number, throwing: boolean) {
  if (m >= 0.8) return POSE.GUARD + 1;
  switch (w) {
    case 'shoot': case 'strum': return POSE.CAST;
    case 'staff': return m < 0.3 ? POSE.CAST : POSE.THRUST;
    case 'spear': return m >= W && m < W + S + 0.12 ? POSE.THRUST : POSE.SWING;
    case 'dagger': {
      if (throwing) return m < 0.3 ? POSE.WIND : POSE.FOLLOW;
      const u = m < 0.5 ? m / 0.5 : (m - 0.5) / 0.5;
      return Math.sin(Math.PI * u) > 0.45 ? POSE.THRUST : POSE.SWING;
    }
    case 'iai': return m < 0.3 ? POSE.SWING : m < 0.42 ? POSE.STRIKE : POSE.FOLLOW;
    case 'jump': return m < W ? POSE.WIND : POSE.THRUST;
    case 'flurry': return Math.floor(m * 6) % 2 ? POSE.STRIKE : POSE.THRUST;
    case 'spin': return Math.floor(m * 8) % 2 ? POSE.STRIKE : POSE.FOLLOW;
    default: return m < W ? POSE.WIND : m < W + S ? POSE.STRIKE : POSE.FOLLOW;   // sword, axe
  }
}

/** Is the current hero turn a real spell cast (cast pose, element burst)? Weapon skills swing. */
const casting = () => cur.extra ? cur.spell !== null && !cur.extra.physical : isMagic(cur.el);
const foePending = new Float64Array(NF);  // per foe: damage whose blow has not landed on screen yet
const heroPending = new Float32Array(4);  // HP fraction whose hit has not landed on screen yet
const HERO_TURN = 0.8;   // seconds per hero action at 1x: step out, wind-up, hit, number, settle
const FOE_TURN = 0.9;
const BOSS_TURN = 1.35;  // the guardian's 2-3 hit flurry
const ROUND_PAUSE = 0.45;
const GROUP_FOE_TURN = 0.75;   // group members' turns run at 75% length
const IMPACT = 0.5;      // turn progress at which a hero's blow lands
/** Turn progress at which foe attack style s lands (hit j of a guardian flurry). */
const foeImpact = (s: number, j: number) => s === 4 ? 0.34 + j * 0.2 : s === 2 ? 0.62 : s === 3 ? 0.58 : s === 1 ? 0.5 : 0.45;
const cur = {
  active: false, kind: 0, hero: -1, target: -1, t: 0, dur: 1, impacted: false,
  /** Hero turn: the targeted foe. Foe turn: the acting foe. */
  tgt: 0, splash: new Float64Array(NF), lost: new Float64Array(NF),
  dmg: 0, crit: false, hits: 1, spell: null as string | null, el: null as Element | null,
  extra: null as TurnExtra | null,
  style: 0, per: 0, hue: 0, landed: 0,
  imp: 0.5, stop: 0, feel: null as Feel | null,
};
const turnsTaken = new Uint16Array(4);
let battleRef: BattleView | null = null;
/** Seconds of pause world.ts leaves between rounds (scaled by the battle speed setting). */
export function roundPause() { return ROUND_PAUSE * COMBAT_PACES[pace].k; }
/** A hero's HP fraction as drawn: real HP plus any blow that has not landed yet. */
export function shownHeroHp(i: number) { return Math.min(1, (heroHpRef[i] ?? 1) + heroPending[i]); }
// Recoil: one eased push away from the striker, rate-limited per foe (see the header comment).
const RECOIL_GAP = 0.4;   // seconds before another recoil may start
const RECOIL_TIME = 0.3;  // out-and-back duration
const recoilAge = new Float32Array(NF).fill(RECOIL_TIME), recoilPx = new Float32Array(NF), recoilDir = new Float32Array(NF);
const sinceRecoil = new Float32Array(NF).fill(RECOIL_GAP);
/** Knockout animation of each foe: seconds since its last HP went (9 = standing). */
export const KO_TIME = 0.6;
const koAge = new Float32Array(NF).fill(9);
const koStarted = new Uint8Array(NF);
let phaseMark = 1;        // next boss HP fraction that counts as a phase change
let reduceMotion = false;
try {
  const mq = matchMedia('(prefers-reduced-motion: reduce)');
  reduceMotion = mq.matches;
  setReducedFx(reduceMotion);
  mq.addEventListener?.('change', e => { reduceMotion = e.matches; setReducedFx(e.matches); });
} catch { /* no matchMedia (tests): keep motion on */ }

/** Start a recoil of foe j, px pixels away from hero `from`; ignored inside the rate-limit window unless forced. */
function nudge(px: number, from: number, force: boolean, j = 0) {
  if (reduceMotion || (!force && sinceRecoil[j] < RECOIL_GAP)) return;
  recoilPx[j] = px; recoilAge[j] = 0; sinceRecoil[j] = 0;
  recoilDir[j] = from < 0 ? 0 : groupMode ? (foeX[j] >= footX[from] ? 1 : -1) : FAN_X[from] < 0 ? 1 : -1;
}

/**
 * For the lead's boss phases: one stronger nudge when a boss changes phase. Presentation
 * also fires it on its own when a boss's shown HP first drops below half.
 */
export function bossPhaseChange(b: BattleView) {
  if (b === battleRef) nudge(3, -1, true, 0);
}

function resetFor(b: BattleView) {
  battleRef = b;
  qHead = qLen = 0;
  qPendingDmg = 0;
  cur.active = false;
  heroPending.fill(0);
  foePending.fill(0);
  recoilAge.fill(RECOIL_TIME); recoilPx.fill(0); sinceRecoil.fill(RECOIL_GAP);
  koAge.fill(9); koStarted.fill(0);
  phaseMark = 0.5;
  turnsTaken.fill(0);
  fLive.fill(0);
  retAge.fill(-1); wasOut.fill(false);
  fxEl = null;
  cast = null; linger = null; rush = 1;
}

/**
 * Queue a hero action that the sim has already resolved (damage is already off the foes'
 * HP): `dmg` on foe `target`, plus `splash[j]` on each other foe j a spell also caught.
 * Called from world.ts's fight() instead of spawning floats directly.
 */
export function queueTurn(b: BattleView, hero: number, dmg: number, crit: boolean, spell: string | null, el: Element | null, target = 0,
  splash: ArrayLike<number> | null = null, applied: ArrayLike<number> | null = null, extra: TurnExtra | null = null) {
  if (b !== battleRef) resetFor(b);
  if (qLen === Q) return;   // far behind the sim (world.ts waits for each turn, so this never happens): skip the show, the bars stay true
  const k = (qHead + qLen) % Q;
  qKind[k] = 0; qHero[k] = hero; qDmg[k] = dmg; qCrit[k] = crit ? 1 : 0; qHits[k] = 1; qSpell[k] = spell; qEl[k] = el; qFoe[k] = target; qExtra[k] = extra;
  // The bars hold back only what each foe really lost (`applied`; overkill never lifts a bar).
  for (let j = 0; j < NF; j++) {
    const v = j === target ? 0 : splash ? splash[j] ?? 0 : 0;
    qSplash[k * NF + j] = v;
    const lost = applied ? applied[j] ?? 0 : j === target ? dmg : v;
    qLost[k * NF + j] = lost;
    qPendingDmg += lost; foePending[j] += lost;
  }
  qLen++;
}

/**
 * Queue a foe action the sim has already resolved: foe `foe` lands `hits` blows of `dmg`
 * (shown number) on hero `target`, each taking `per` of its HP (already applied to the hero HP
 * that setHeroStates() handed over). `extra` notes a [jobs] Cover or Ward.
 */
export function queueFoeTurn(b: BattleView, target: number, dmg: number, per: number, hits: number, style: number, name: string, hue: number, foe = 0,
  extra: TurnExtra | null = null) {
  if (b !== battleRef) resetFor(b);
  if (qLen === Q || hits <= 0) return;
  heroPending[target] += per * hits;
  const k = (qHead + qLen) % Q;
  qKind[k] = 1; qHero[k] = target; qDmg[k] = dmg; qPer[k] = per; qHits[k] = hits; qStyle[k] = style; qSpell[k] = name; qHue[k] = hue; qCrit[k] = 0; qEl[k] = null; qFoe[k] = foe;
  qExtra[k] = extra;
  qLen++;
}

/** True while turns are still playing (world.ts waits for this before paying out a win). */
export function turnsBusy(b: BattleView) {
  return b === battleRef && (cur.active || qLen > 0);
}

/** The group's total HP as drawn: the sim's HP plus damage whose blow has not landed yet. */
export function shownHp(b: BattleView) {
  return b === battleRef ? Math.min(b.max, b.hp + qPendingDmg) : b.hp;
}
/** HP to draw on foe j's bar. */
export function shownFoeHp(b: BattleView, j: number) {
  const f = b.foes[j];
  if (!f) return 0;
  return b === battleRef ? Math.min(f.max, Math.max(0, f.hp) + foePending[j]) : Math.max(0, f.hp);
}
/** Is foe j still on screen (standing, or in its knockout animation)? */
export function foeVisible(b: BattleView, j: number) {
  if (b !== battleRef) return (b.foes[j]?.hp ?? 0) > 0;
  return !koStarted[j] || koAge[j] < KO_TIME;
}
/** Is foe j standing (not knocked out on screen)? */
export function foeStanding(b: BattleView, j: number) { return b !== battleRef ? (b.foes[j]?.hp ?? 0) > 0 : !koStarted[j]; }

/** Advance the turn queue (called from world.ts's fight(), so it pauses with the sim). */
export function stepTurns(b: BattleView, dt: number, sound: (s: Sfx) => void) {
  if (b !== battleRef) resetFor(b);
  for (let j = 0; j < NF; j++) { sinceRecoil[j] += dt; recoilAge[j] = Math.min(RECOIL_TIME, recoilAge[j] + dt); }
  for (let k = 0; k < AURAS; k++) if (auraHero[k] >= 0) auraAge[k] += dt;   // [ai] support shields
  // Safety net: a foe the sim has beaten with nothing left to show (e.g. HP set from outside) still goes down.
  if (!cur.active && qLen === 0) for (let j = 0; j < b.foes.length; j++) if (b.foes[j].hp <= 0 || b.hp <= 0) knockOut(b, j);
  const k = COMBAT_PACES[pace].k;
  if (!cur.active && qLen) {
    const q = qHead;
    qHead = (qHead + 1) % Q; qLen--;
    cur.active = true; cur.kind = qKind[q]; cur.t = 0; cur.impacted = false; cur.landed = 0;
    cur.dmg = qDmg[q]; cur.crit = qCrit[q] === 1; cur.hits = qHits[q]; cur.spell = qSpell[q]; cur.el = qEl[q];
    cur.extra = qExtra[q];
    cur.tgt = clamp(qFoe[q], 0, NF - 1);
    for (let j = 0; j < NF; j++) { cur.splash[j] = cur.kind === 0 ? qSplash[q * NF + j] : 0; cur.lost[j] = cur.kind === 0 ? qLost[q * NF + j] : 0; }
    cast = null;
    if (cur.kind === 0) {
      cur.hero = qHero[q];
      cur.dur = Math.max(0.3, HERO_TURN * k / (1 + 0.45 * Math.min(qLen, 6)));
      // [jobs] a spell with a procedural effect plays the full cast sequence (rune, dim, effect)
      cast = cur.extra?.vfx ?? null;
      rush = 1;
      if (cast) cur.dur = clamp(SPELL_TURN * k / (1 + 0.2 * Math.min(qLen, 6)), 0.85, 1.6);
      turnsTaken[cur.hero]++;
      cur.feel = feelOf(cur.hero, 0);
      cur.imp = IMPACT;
      const w = weaponOf(cur.hero);
      // Melee blows land when this weapon's strike connects (heavy ones later, quick ones sooner).
      if (cur.feel && !casting() && (w === 'sword' || w === 'axe' || w === 'spear')) {
        cur.imp = clamp(0.25 + 0.55 * (cur.feel.windup + cur.feel.snap * 0.85), 0.42, 0.62);
      }
      if (cast) cur.imp = PHASE.impact;   // [jobs] the effect lands on the cast's own beat
      if (cur.spell) floatAt(1, cur.hero, cur.spell, '#bfe8ff', 0, 0, 8, cur.dur + 0.25);
    } else {
      cur.target = qHero[q]; cur.style = qStyle[q]; cur.per = qPer[q]; cur.hue = qHue[q];
      // Group members act a little quicker, so a round of six stays watchable.
      cur.dur = (cur.style === 4 ? BOSS_TURN : FOE_TURN) * k * (isGroup(b) ? GROUP_FOE_TURN : 1);
      floatAt(3, 0, cur.spell ?? 'Attack', '#ffb38a', 0, 0, isGroup(b) ? 7 : 8, cur.dur * 0.8, ink, cur.tgt);
    }
  }
  if (linger) { linger.age += dt / 1.6; if (linger.age >= 1) linger = null; }
  if (!cur.active) return;
  // Hit-stop: the turn holds for a beat at contact (particles and floats keep moving).
  if (cur.stop > 0) { cur.stop -= dt; return; }
  cur.t += dt * (cast && cur.kind === 0 ? rush : 1) / cur.dur;
  if (cur.kind === 0 && !cur.impacted && cur.extra?.support && cur.t >= (cast ? PHASE.impact : IMPACT)) {
    // [jobs] heal / buff / steal / leap: numbers over the allies, nothing on the foes.
    cur.impacted = true;
    const x = cur.extra;
    for (const h of x.heals ?? []) if (h.amount > 0) floatAt(2, h.target, `+${fmt(h.amount)}`, '#8ff0a8', 0, 0, 9, 1.0);
    if (x.aura === 'shield') for (let k = 0; k < 4; k++) { if (!heroDown[k]) auraAt(k, 'shield'); }
    else if (x.aura === 'cover') { auraAt(cur.hero, 'cover'); if (x.auraOn !== undefined) auraAt(x.auraOn, 'cover'); }
    if (x.steal === 'miss') floatAt(2, cur.hero, 'Missed!', '#c8c8d8', 0, 0, 8, 1.0);
    else if (x.gold) floatAt(2, cur.hero, x.steal === 'hit' ? `Stole ${fmt(x.gold)}g!` : `+${fmt(x.gold)} G`, '#ffd76a', 0, 0, 8, 1.0);
    if (cur.el && !cast) { fxEl = cur.el; fxAge = 0; fxFoes = 1 << cur.tgt; }
    sound(x.physical ? 'select' : 'spell');
  }
  if (cur.kind === 0 && !cur.impacted && cur.t >= cur.imp) {
    cur.impacted = true;
    const f = cur.feel, spellHit = casting(), j = cur.tgt, grp = isGroup(b);
    qPendingDmg = Math.max(0, qPendingDmg - cur.lost[j]);
    foePending[j] = Math.max(0, foePending[j] - cur.lost[j]);
    if (b.foe.boss && j === 0 && shownFoeHp(b, 0) <= b.foes[0].max * phaseMark && b.foes[0].hp > 0) { phaseMark = -1; nudge(3, cur.hero, true, 0); }
    else nudge(cur.crit ? 2 : 1, cur.hero, false, j);
    const text = `${fmt(cur.dmg)}${cur.crit ? '!' : ''}${cur.hits > 1 ? ` x${cur.hits}` : ''}`;
    const fill = cur.crit ? '#ffe066' : spellHit ? '#e6d2ff' : f ? f.numFill : '#fff6e0';
    const stroke = !spellHit && f ? f.numStroke : ink;
    floatAt(0, cur.hero, text, fill, 0, 0, cur.crit ? 11 : grp ? 8 : 9, 1.0, stroke, j);
    if (cur.crit) floatAt(0, cur.hero, 'CRIT', f && f.el ? f.trailColor : '#ff9a52', 0, -10, 7, 0.8, stroke, j);
    else if (cur.extra?.weak) floatAt(0, cur.hero, 'Weak', '#9fe8ff', 0, -10, 7, 0.8, ink, j);   // [jobs]
    fxFoes = 1 << j;
    // Splash: the spell (or sweeping skill) also catches these foes, each with its own smaller number.
    for (let o = 0; o < b.foes.length; o++) {
      const v = cur.splash[o];
      if (v <= 0) continue;
      qPendingDmg = Math.max(0, qPendingDmg - cur.lost[o]);
      foePending[o] = Math.max(0, foePending[o] - cur.lost[o]);
      floatAt(0, cur.hero, fmt(v), fill, 0, 0, 7, 0.9, stroke, o);
      nudge(1, cur.hero, false, o);
      fxFoes |= 1 << o;
      if (f && !spellHit) impactFx(f, foeX[o], foeY[o] - 2, false, foeX[o] >= footX[cur.hero] ? 1 : -1);
      if (b.foes[o].hp <= 0 && foePending[o] <= 0) knockOut(b, o);
    }
    if (cur.el && !cast) { fxEl = cur.el; fxAge = 0; }
    if (cast) linger = { plan: cast, at: { x: foeFootX[j], y: foeFootY[j] }, age: 0 };   // [jobs] scorch decal
    impactKind = spellHit ? 4 : impactOf(weaponOf(cur.hero));
    impactAge = 0; impactHero = cur.hero; impactFoe = j;
    if (f && !spellHit) {
      const s = Math.max(0.8, foeK[j]);
      impactFx(f, foeX[j] + FAN_X[cur.hero] * (grp ? 0.15 : 0.35) * s, foeY[j] - 2, cur.crit, grp ? (foeX[j] >= footX[cur.hero] ? 1 : -1) : cur.hero < 2 ? 1 : -1);
      cur.stop = f.hitStop * (cur.crit ? 1.4 : 1) * k * (reduceMotion ? 0.6 : 1);
    } else cur.stop = 0.03 * k;
    if (b.foes[j] && b.foes[j].hp <= 0 && foePending[j] <= 0) knockOut(b, j);
    if (cur.spell) sound(cur.el === 'slash' || cur.el === 'earth' ? 'crit' : 'spell');
    else { sound(f ? f.sfx : 'hit'); if (cur.crit) sound('crit'); }
  }
  // Foe blows (a guardian lands 2-3 in one turn).
  while (cur.kind === 1 && cur.landed < cur.hits && cur.t >= foeImpact(cur.style, cur.landed)) {
    const i = cur.target;
    cur.landed++;
    heroPending[i] = Math.max(0, heroPending[i] - cur.per);
    if (cur.landed === cur.hits) heroPending[i] = 0;
    floatAt(2, i, `-${fmt(cur.dmg)}`, '#ff7a6a', 0, 0, cur.style === 4 ? 10 : 9, 1.0);
    hHitAge[i] = 0; hHitStyle[i] = cur.style;
    const gf = feelOf(i, 1);
    if (gf) {
      const gd = guardOf(gf);
      hGuard[i] = gd.kind === 'shield' ? 1 : gd.kind === 'cloth' ? 0 : gd.kind === 'helm' ? 3 : 2;
      hShine[i] = gd.shine;
      if (gd.kind === 'shield') guardFx(gd, shieldX[i], shieldY[i], i < 2 ? -1 : 1);
      else guardFx(gd, gd.kind === 'helm' ? headX[i] : bodyX[i], gd.kind === 'helm' ? headY[i] + 12 : bodyY[i], i < 2 ? -1 : 1);
      sound(gd.kind === 'shield' || gd.kind === 'plate' ? 'block' : cur.style === 4 || cur.style === 1 ? 'crit' : 'hit');
    } else sound(cur.style === 4 || cur.style === 1 ? 'crit' : 'hit');
    if (shownHeroHp(i) <= 0) floatAt(2, i, 'KO', '#c8c0b8', 0, -10, 8, 1.2);
    else if (cur.landed === 1 && cur.extra?.covered) floatAt(2, i, 'Cover', '#cfe6ff', 0, -10, 7, 0.8);   // [jobs]
    else if (cur.landed === 1 && cur.extra?.blocked) floatAt(2, i, 'Ward', '#e8f4ff', 0, -10, 7, 0.8);
  }
  if (cur.t >= 1) cur.active = false;
}

/** A wild beast (wolves, boars, bats…; not sea specials): it dissolves in a poof when beaten (t403u). */
function beastAt(b: BattleView, j: number) {
  const l = b.foes[j]?.look;
  return !!l && !l.special && l.archetype !== undefined && BEASTS.has(l.archetype) && !b.foe.boss;
}

/** Foe j's last HP is gone on screen: start its knockout (a hop, a squash, motes in its colour). */
function knockOut(b: BattleView, j: number) {
  if (koStarted[j] || !b.foes[j]) return;
  koStarted[j] = 1; koAge[j] = 0;
  const hue = b.foes[j].look.hue, size = b.foes[j].look.size;
  if (beastAt(b, j)) {
    // t403u: a wild beast leaves no body: a puff of smoke, a scatter of sparkles, gone.
    const n = size === 3 ? 2 : size === 2 ? 1.5 : 1;
    burst(PK.dust, foeX[j], foeY[j], 22 * n, '#cfc8de', '#8a82a2', 14, 0.75);
    burst(PK.dust, foeX[j], foeY[j] - 3, 10 * n, '#eeeaf6', '#b4aec4', 7, 0.9);
    burst(PK.dust, foeFootX[j], foeFootY[j] - 2, 10 * n, '#a8a2ba', '#e0dcea', 12, 0.6, Math.PI * 0.9);
    burst(PK.spark, foeX[j], foeY[j], 14 * n, '#ffffff', '#ffe68a', 30, 0.6);
    burst(PK.mote, foeX[j], foeY[j], 6 * n, `hsl(${hue},80%,80%)`, '#fff4d8', 18, 0.8);
    return;
  }
  const c1 = `hsl(${hue},80%,78%)`, c2 = `hsl(${hue},60%,55%)`;
  burst(PK.mote, foeX[j], foeY[j], size === 3 ? 14 : size === 2 ? 10 : 7, c1, '#fff4d8', 22, 0.7);
  burst(PK.dust, foeFootX[j], foeFootY[j] - 1, size === 3 ? 6 : 4, '#d8c8a4', c2, 12, 0.45, 1.2, -Math.PI / 2);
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
  if (reduceMotion || hHitAge[i] >= HIT_REACT) return 0;
  return 1 - hHitAge[i] / HIT_REACT;
}
const HIT_REACT = 0.35;                  // seconds a struck hero takes to settle
const hHitAge = new Float32Array([9, 9, 9, 9]);
const hHitStyle = new Uint8Array(4);
const hGuard = new Uint8Array(4);         // how the last hit was taken: 0 cloth, 1 shield, 2 armour, 3 helm
const hShine: string[] = ['#fff', '#fff', '#fff', '#fff'];
const shieldX = new Float32Array(4), shieldY = new Float32Array(4);   // blocking shield centre, screen px

// ---- gear lookups ----------------------------------------------------------------------------
// [jobs] Attack style comes from the job (jobs/data.ts anim): the first five reuse the weapon
// animations below (sword swing, spear thrust, dagger stab/throw, staff bolt, axe smash).
const ANIM_STYLE: Record<Anim, string> = {
  slash: 'sword', thrust: 'spear', stab: 'dagger', bolt: 'staff', smash: 'axe',
  flurry: 'flurry', shoot: 'shoot', jump: 'jump', strum: 'strum', spin: 'spin', iai: 'iai',
};
const styleOf = (g: Game, i: number) => ANIM_STYLE[jobOf(g.heroes[i].job).anim];
function weaponOf(i: number) { return gameRef ? styleOf(gameRef, i) : 'sword'; }
/** Battle feel of hero i's piece (0 weapon, 1 armour/shield/helm, 2 trinket). */
function feelOf(i: number, piece: number): Feel | null {
  const g = gameRef;
  if (!g) return null;
  const slot = i * 3 + piece, row = g.gear[slot];
  return row ? gearFeel(String(g.seed), slot, gearType(g, slot), gearLevel(row), row.tier) : null;
}
function ranged(i: number, spell: boolean) {
  const w = weaponOf(i);
  return spell || w === 'staff' || w === 'shoot' || w === 'strum' || (w === 'dagger' && turnsTaken[i] % 2 === 0);
}
/** Impact spark style: 0 slash, 1 pierce, 2 blunt burst, 3 arcane, 4 spell (element burst). */
function impactOf(w: string) {
  return w === 'spear' || w === 'shoot' || w === 'jump' ? 1 : w === 'axe' || w === 'flurry' ? 2 : w === 'staff' || w === 'strum' ? 3 : 0;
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
// anchor 0: a foe, fanned per hero; 1: above hero (attack names); 2: above hero (hits taken); 3: above a foe (its attack name).
const FLOATS = 24;
const fLive = new Uint8Array(FLOATS);
const fAnchor = new Uint8Array(FLOATS);
const fHero = new Int8Array(FLOATS);
const fFoe = new Int8Array(FLOATS);
const fText: string[] = new Array(FLOATS).fill('');
const fColor: string[] = new Array(FLOATS).fill('');
const fStroke: string[] = new Array(FLOATS).fill('');
const fDx = new Float32Array(FLOATS);
const fDy = new Float32Array(FLOATS);
const fSize = new Uint8Array(FLOATS);
const fAge = new Float32Array(FLOATS);
const fLife = new Float32Array(FLOATS);
const FONTS = ['', '', '', '', '', '', '', `bold 7px ${PIXEL_FONT}`, `bold 8px ${PIXEL_FONT}`, `bold 9px ${PIXEL_FONT}`, `bold 10px ${PIXEL_FONT}`, `bold 11px ${PIXEL_FONT}`];
// Damage fan around the foe (screen px from its middle), one slot per hero on the side that
// hero stands, so numbers from different heroes never land on the same spot.
const FAN_X = [-28, -12, 12, 28];
const FAN_Y = [6, -6, -6, 6];

// [ai] Small support effects: a pixel shield that rises and fades over a hero (Protect, Cover).
const AURAS = 6;
const auraHero = new Int8Array(AURAS).fill(-1), auraAge = new Float32Array(AURAS), auraKind = new Uint8Array(AURAS);
const AURA_LIFE = 0.7;
function auraAt(hero: number, kind: 'shield' | 'cover') {
  let k = auraHero.indexOf(-1);
  if (k < 0) k = auraAge.indexOf(Math.max(...auraAge));
  auraHero[k] = hero; auraAge[k] = 0; auraKind[k] = kind === 'shield' ? 0 : 1;
}
function drawAuras(ctx: Ctx) {
  for (let k = 0; k < AURAS; k++) {
    const i = auraHero[k];
    if (i < 0) continue;
    const a = auraAge[k];
    if (a >= AURA_LIFE) { auraHero[k] = -1; continue; }
    const u = a / AURA_LIFE, x = Math.round(bodyX[i]), y = Math.round(bodyY[i] - 4 - u * 6);
    const col = auraKind[k] === 0 ? '#9fd8ff' : '#ffe08a';
    ctx.globalAlpha = clamp(1.4 - u * 1.4, 0, 1);
    // A 7x8 heater shield in outline, with a bright rim pixel.
    box(ctx, ink, x - 4, y - 5, 9, 1); box(ctx, ink, x - 4, y - 5, 1, 6); box(ctx, ink, x + 4, y - 5, 1, 6);
    box(ctx, ink, x - 3, y + 1, 1, 2); box(ctx, ink, x + 3, y + 1, 1, 2); box(ctx, ink, x - 2, y + 3, 5, 1);
    box(ctx, col, x - 3, y - 4, 7, 5); box(ctx, col, x - 2, y + 1, 5, 2);
    box(ctx, '#ffffff', x - 2, y - 3, 1, 2);
  }
  ctx.globalAlpha = 1;
}

/** Where a centred callout `w` px wide may sit so none of it leaves the 180 px view (2 px margin; 3 px outline). */
export function floatX(x: number, w: number, view = 180, margin = 3) {
  const half = w / 2 + margin;
  return half * 2 >= view ? view / 2 : Math.min(view - half, Math.max(half, x));
}

function floatAt(anchor: number, hero: number, text: string, color: string, dx: number, dy: number, size: number, life: number, stroke = ink, foe = 0) {
  let slot = -1, oldest = 0, oldAge = -1, stack = 0;
  for (let k = 0; k < FLOATS; k++) {
    if (!fLive[k]) { if (slot < 0) slot = k; continue; }
    if (fAnchor[k] === anchor && fHero[k] === hero && fFoe[k] === foe && fAge[k] < 0.5 && fDy[k] <= 0 && dy === 0) stack++;
    if (fAge[k] > oldAge) { oldAge = fAge[k]; oldest = k; }
  }
  if (slot < 0) slot = oldest;
  fLive[slot] = 1; fAnchor[slot] = anchor; fHero[slot] = hero; fFoe[slot] = foe; fText[slot] = text; fColor[slot] = color; fStroke[slot] = stroke;
  fDx[slot] = dx; fDy[slot] = dy - stack * 9; fSize[slot] = size; fAge[slot] = 0; fLife[slot] = life;
}

// ---- projectile / screen-space scratch -------------------------------------------------------
const shotKind = new Uint8Array(4);          // 0 none, 1 thrown knife, 2 arcane bolt, 3 spell bolt
const shotProg = new Float32Array(4);
const shotX = new Float32Array(4);
const shotY = new Float32Array(4);
const shotImg: (HTMLCanvasElement | null)[] = [null, null, null, null];
const shotColor: string[] = ['', '', '', ''];
const shotFoe = new Int8Array(4);            // the foe each hero's projectile flies to
const headX = new Float32Array(4);
const headY = new Float32Array(4);
const bodyX = new Float32Array(4);       // hero chest, screen px (foe hits land here)
const bodyY = new Float32Array(4);
const footX = new Float32Array(4);
const footY = new Float32Array(4);
// Per foe, screen px: feet, body middle (numbers and sparks land here), top (attack names), scale.
const foeFootX = new Float32Array(NF).fill(90), foeFootY = new Float32Array(NF).fill(160), foeTop = new Float32Array(NF).fill(120);
const foeX = new Float32Array(NF).fill(90), foeY = new Float32Array(NF).fill(160), foeK = new Float32Array(NF).fill(1);
let fxEl: Element | null = null, fxAge = 9, fxFoes = 1;   // fxFoes: bit j = foe j shows the spell burst
let impactKind = 0, impactAge = 9, impactHero = 0, impactFoe = 0;
let tipX = 0, tipY = 0;                   // weapon-tip scratch (hero-local px)
/** Left-arm offset for a pose (the ring hand). */
const P_ARM_L = (p: number) => p === 5 ? 1 : p === 4 ? -6 : [1, 0, -1, 0][p] ?? 0;

// ---- hero ------------------------------------------------------------------------------------
/** Pose forced by drawHeroPortrait (-1: the normal battle / walk logic; -2: the hi-res idle breath). */
let portraitP = -1;
/** Size of the box drawHeroPortrait fills, in sprite px, and where the feet sit inside it. */
export const PORTRAIT_BOX = { w: 64, h: 64, footX: 32, footY: 58 } as const;
/**
 * Hero i for the Hero status screen, facing the camera (hero-front.ts, docs/art-style.md): the
 * job's look, armour rank, dye and cloak from heroDress, the equipped weapon and shield icons in
 * hand (bow / harp jobs hold their prop). Draw at the feet origin (PORTRAIT_BOX.footX/footY in a
 * PORTRAIT_BOX-sized canvas at BASE pixels per unit: one sprite pixel per backing pixel). `m` is
 * the frame of a tapped move (ui/heroMoves.ts; the stage applies its lift and dx); without one the hero
 * breathes and blinks.
 */
export function drawHeroPortrait(ctx: Ctx, g: Game, i: number, clock: number, m: MoveFrame | null = null) {
  const job = g.heroes[i].job, adult = isPromoted(g, i), dress = heroDress(g, i);
  const prop = jobOf(job).look.prop ?? null;
  const shield = gearType(g, i * 3 + 1) === 'shield' && !m?.stow;
  const still = reduceMotion || !!m;
  const frame = m ? m.frame : still ? 0 : Math.floor(((clock / 2.2 + i * 0.27) % 1) * 4);
  const blink = m ? m.blink : !still && (clock + i * 1.3) % 3.7 < 0.13;
  const opts = { frame, blink, pose: m?.pose, nod: m?.nod, crouch: m?.crouch, adult, dress, weapon: prop, shield: false };
  const img = frontImage(job, opts), body = frontCanvas(job, opts);
  const r = resOf(ctx);
  ctx.save();
  ctx.scale(1 / r, 1 / r);   // sprite pixels from here on
  ctx.imageSmoothingEnabled = false;
  if (!m?.lift) box(ctx, '#00000038', -12, -2, 24, 4);
  // a turning body, never quite edge-on (it would vanish for a frame)
  if (m && m.turn !== 1) ctx.scale(Math.abs(m.turn) < 0.2 ? (m.turn < 0 ? -0.2 : 0.2) : m.turn, 1);
  // the weapon icon behind the body so the fist closes over the grip; mirrored, blade outward
  if (!prop) {
    const w = itemHD(g, i * 3, 2);
    ctx.save();
    ctx.translate(img.hand[0], img.hand[1] - (m?.toss ?? 0));
    ctx.scale(-1, 1);
    ctx.rotate(m?.angle ?? 0);
    ctx.drawImage(w, -8, -24, 32, 32);
    ctx.restore();
  }
  ctx.drawImage(body, -img.ox, -img.oy);
  if (shield) {
    const s = itemHD(g, i * 3 + 1, 2);
    ctx.drawImage(s, img.off[0] - 14, img.off[1] - 22, 32, 32);
  }
  ctx.restore();
}
/**
 * The overworld party seen from any side (Todd 2026-12-12, loose camera): `face` is how the hero sits
 * from the camera ('up' = from behind, the usual chase view; 'down' = facing us; 'left' / 'right' side-on,
 * the left view the right one mirrored; the four corners the 3/4 views). The back view, a victory dance and kneeling at a chest stay
 * with drawHero; the other views draw the walker sprites (art.ts) with the same walk / idle frames.
 */
let shadowPass = false;
/** drawHeroFacing for the shadow layer (bigworld/shadows.ts): the body only, no HP bar. */
export function drawHeroShadow(ctx: Ctx, g: Game, i: number, face: Facing, clock: number) {
  shadowPass = true;
  try { drawHeroFacing(ctx, g, i, face, clock); } finally { shadowPass = false; }
}
/** Hero i in a fight drawn only to find its light (lights.ts findLights): no sparks shed twice. */
export function probeHero(ctx: Ctx, g: Game, i: number, b: BattleView, clock: number) {
  shadowPass = true;
  try { drawHero(ctx, g, i, b, clock); } finally { shadowPass = false; }
}
export function drawHeroFacing(ctx: Ctx, g: Game, i: number, face: Facing, clock: number) {
  if (face === 'up' || victoryOn || i === reachHero || portraitP !== -1) { drawHero(ctx, g, i, null, clock); return; }
  const adult = isPromoted(g, i), dress = heroDress(g, i);
  const pose = idleOn[i] || clock === 0 ? POSE.IDLE + idleFrame(lastClock + i * 0.37) : POSE.WALK + walkFrame(clock + i / 11);
  box(ctx, '#00000038', -6, -1, 12, 3);
  drawTurned(ctx, g, i, { face, pose, lift: 0, dx: 0 }, adult, dress, adult ? -37 : -34);
}
/** Draw hero i at the current origin (feet), with gear and its turn animation. */
export function drawHero(ctx: Ctx, g: Game, i: number, b: BattleView | null, clock: number) {
  const adult = isPromoted(g, i);   // [jobs] class change: grown-up sprite
  const headH = adult ? -37 : -34;
  const job = g.heroes[i].job;
  const wType = styleOf(g, i);   // [jobs] attack style by job
  const prop = jobOf(job).look.prop;
  const weapon = item(g, i * 3, g.gear[i * 3], false);   // 24 px icon (thrown knives fly in screen space)
  const res = resOf(ctx), hd = res >= 2;                  // hi-res sprites at hero scale 1 and 1.5
  const weaponImg = itemHD(g, i * 3, res);
  const dress = heroDress(g, i);
  const hasShield = gearType(g, i * 3 + 1) === 'shield';
  const lamp = lanternState(i), swapping = b !== null && lamp.at !== null && lamp.k > 0 && lamp.k < 1;
  const mine = b !== null && b === battleRef && cur.active && cur.kind === 0 && cur.hero === i;
  const spellTurn = mine && casting();   // weapon skills swing the weapon; only magic is cast
  // [jobs] a leaping Dragoon is off the field until its dive (just its shadow stays).
  if (b && !mine && heroAir[i]) {
    const t0 = anchor(ctx);
    headX[i] = t0.c * headH + t0.e; headY[i] = t0.d * headH + t0.f;
    bodyX[i] = t0.c * -11 + t0.e; bodyY[i] = t0.d * -11 + t0.f;
    footX[i] = t0.e; footY[i] = t0.f;
    box(ctx, '#00000028', -3, -1, 6, 2);
    return;
  }
  // Attack animation progress 0..1 inside the turn (after stepping out, before stepping back).
  const m = mine && !spellTurn && cur.t >= 0.25 && cur.t < 0.8 ? (cur.t - 0.25) / 0.55 : -1;
  const c = spellTurn && cur.t >= 0.25 && cur.t < 0.8 ? (cur.t - 0.25) / 0.55 : -1;
  const r = b ? recoil(i) : 0;
  const blocking = r > 0 && hasShield;
  const flinch = r > 0 && !hasShield;
  const throwing = wType === 'dagger' && turnsTaken[i] % 2 === 0;
  const hpShown = shownHeroHp(i);
  const wf = b ? feelOf(i, 0) : null;          // this weapon's swing, trail and colours
  const W = wf ? wf.windup : 0.25, S = wf ? wf.snap : 0.2;

  box(ctx, '#00000038', -6, -1, 12, 3);
  if (b && (hpShown <= 0 || (heroDown[i] && heroPending[i] <= 0))) { drawKo(ctx, job, dress, i, adult, weaponImg); return; }
  // GB-136: running to the foe and home again, and the victory dance, turn the hero round.
  if (hd && portraitP === -1 && i !== reachHero) {
    const act = (b || retAge[i] >= 0 ? runAct(i, wType) : null) ?? ((victoryOn || (!!b && b.done > 0 && !turnsBusy(b))) && !mine && !swapping ? danceAct(i) : null);
    if (act) {
      drawTurned(ctx, g, i, act, adult, dress, headH);
      if (b) hpBar(ctx, hpShown);
      return;
    }
  }
  ctx.save();
  // Hit reactions (no flash): brace behind the shield, or stagger back a step.
  if (blocking) ctx.translate(0, Math.round(r));
  if (flinch) ctx.translate(Math.round(r * 2) * (i < 2 ? -1 : 1), Math.round(r));
  // [jobs] Dragoon leap (support turn) and dive (attack turn); Dancer spin.
  if (mine && wType === 'jump') {
    const t = cur.t;
    const up = cur.extra?.support ? ease(clamp((t - 0.2) / 0.45, 0, 1)) : 1 - ease(clamp((t - 0.1) / 0.38, 0, 1));
    ctx.translate(0, -Math.round(up * 110));
  }
  if (mine && wType === 'spin' && cur.t > 0.3 && cur.t < 0.7 && Math.floor(cur.t * 20) % 2) ctx.scale(-1, 1);

  let p: number;
  const walkP = (t: number) => hd ? POSE.WALK + walkFrame(t) : Math.floor(Math.max(0, t) * 8) % 4;
  const idleP = hd ? (b ? POSE.GUARD : POSE.IDLE) + idleFrame(lastClock + i * 0.37) : 0;
  const cheering = (victoryOn || (!!b && b.done > 0 && !turnsBusy(b))) && !mine;
  if (portraitP >= 0) p = portraitP;   // the Hero status screen picks the pose
  else if (portraitP === -2) p = idleP;
  else if (c >= 0) p = 4;
  else if (m >= 0) p = hd ? attackPose(wType, m, W, S, throwing)
    : wType === 'shoot' || wType === 'strum' ? 4 : m < W && wType !== 'spear' && wType !== 'dagger' && wType !== 'iai' ? 4 : m < 0.8 ? 5 : 0;
  else if (blocking || flinch) p = hd ? (blocking ? POSE.BLOCK : POSE.FLINCH) : 5;
  else if (swapping) p = lamp.k > SWAP.kneel && lamp.k < SWAP.rise ? (hd ? POSE.KNEEL : 5) : idleP;
  else if (i === reachHero) p = reachK >= 0.95 ? (hd ? POSE.KNEEL : 5) : walkP(clock + i / 11);
  else if (cheering) p = hd ? (Math.floor(lastClock * 3.2 + i * 0.7) % 2 ? POSE.CHEER : POSE.VICTORY) : 4;
  else p = b || idleOn[i] || clock === 0 ? idleP : walkP(clock + i / 11);
  if (m >= W && m < 0.6) ctx.translate(0, -1);
  if (i === reachHero && reachK >= 0.95 && !hd) ctx.translate(0, 2);   // kneel at the chest (the hi-res kneel pose lowers itself)

  // ---- weapon ----
  let [hx, hy] = heroHand(p, adult, res);
  const guard = p >= POSE.GUARD && p < POSE.GUARD + 4;
  const pole = !prop && (gearType(g, i * 3) === 'staff' || gearType(g, i * 3) === 'spear');
  const ready = pole ? -0.42 : -0.3;   // battle stance: a pole nearly upright, a blade angled up and out
  let angle = guard ? ready : 0, offX = 0, offY = 0, show = !prop, smearFrom = 0, smearTo = 0;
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
      const reach = 11 * (wf ? wf.arc : 1);
      offY = m < W ? 4 * ease(m / W) : m < W + S ? 4 - (4 + reach) * snapEase((m - W) / S) : -reach + reach * ease((m - W - S) / (1 - W - S));
    } else if (wType === 'dagger') {
      if (throwing) {
        angle = m < 0.3 ? -1.6 * ease(m / 0.3) : 0.4;
        show = m < 0.3 || m > 0.6;
        if (m >= 0.3 && m < 0.45) { shotKind[i] = 1; shotProg[i] = (m - 0.3) / 0.15; shotImg[i] = weapon; shotFoe[i] = cur.tgt; }
      } else {
        const u = m < 0.5 ? m / 0.5 : (m - 0.5) / 0.5;
        angle = -Math.PI / 4 + 0.35;
        offY = -7 * Math.sin(Math.PI * u);
        offX = m < 0.5 ? 0 : -2;
      }
    } else if (wType === 'staff') {
      angle = -Math.PI / 4;
      offY = m < 0.3 ? -3 * ease(m / 0.3) : -3 + 3 * ease((m - 0.3) / 0.7);
      if (m >= 0.3 && m < 0.45) { shotKind[i] = 2; shotProg[i] = (m - 0.3) / 0.15; shotColor[i] = wf ? wf.trailColor : jobs[job].color; shotFoe[i] = cur.tgt; }
    } else {
      // Wind back, snap through (heavy gear winds longer; light gear snaps faster and wider).
      const A = wf ? wf.arc : 1, back = -2.1 * A, fwd = Math.min(2.1, 1.7 * A);
      if (m < W) angle = back * ease(m / W);
      else if (m < W + S) { const u = snapEase((m - W) / S); angle = back + (fwd - back) * u; smearFrom = back; smearTo = angle; }
      else angle = fwd - (fwd - ready) * ease((m - W - S) / (1 - W - S));
      if (wType === 'axe' && m >= W) offY = 1;
      if (wType === 'axe' && m < W) offY = -Math.round(3 * ease(m / W));   // [jobs] overhead wind-up
    }
  } else if (blocking) angle = 0.5;
  else if (p === POSE.VICTORY || p === POSE.CHEER || (cheering && p === 4)) angle = -Math.PI / 4 + (p === POSE.CHEER ? 0.3 : 0);   // blade to the sky
  // Seen from another side the walker's own bodies stand in, with the same pose and the same swing.
  const turned = b !== null && hd && viewFace !== 'up', thrust = wType === 'spear' || wType === 'dagger' || wType === 'flurry';
  if (turned && m >= 0 && thrust && offY < 0) { const f = ahead(); ctx.translate(-f.x * offY, -f.y * offY); offY = 0; }
  if (turned) offX = 0;
  // A jab reaches further than the grip slides: the hero lunges the rest of the way with it, so the weapon never leaves the fist.
  if (b && hd && !turned && m >= 0 && thrust) {
    const lunge = Math.min(0, offY + (pole ? 5 : 1));
    ctx.translate(0, lunge); offY -= lunge;
  }
  // Facing the foe the weapon is held out in front: it goes behind the body and the fist closes over
  // the grip (Todd 2026-12-27). Only a wind-up, tipped back over the shoulder, crosses in front of us.
  const under = b !== null && hd && angle > -1.2 && angle < 2.1;
  const light = lightKindOf(job);
  const drawWeapon = () => {
    // Hi-res smear frame: the arc the blade sweeps during the strike, in its metal and trail colours.
    if (hd && show && smearTo > smearFrom) {
      const trail = wf ? wf.trail : 2;
      const cols = wf ? (trail >= 2 ? [wf.metal[1], wf.metal[2], wf.trailColor, wf.trailCore] : wf.metal) : ['#6a7896', '#a8b6cc', '#eef4fa', '#ffffff'];
      ctx.globalAlpha = trail === 0 ? 0.45 : 0.8;
      smear(ctx, hx + offX, hy + offY, smearFrom, smearTo, cols, wf ? Math.min(1.2, 0.85 + 0.15 * wf.arc) : 1);
      ctx.globalAlpha = 1;
    }
    if (show) {
      ctx.save();
      ctx.translate(hx + offX, hy + offY);
      ctx.rotate(angle);
      ctx.imageSmoothingEnabled = false;
      const slide = guard && pole ? 3 : 0;   // a pole is held up the shaft, the butt below the hand
      ctx.drawImage(weaponImg, -4 - slide, -12 + slide, 16, 16);   // 16 local: a 32 / 48 px hi-res raster (1:1 at hero scale 1 / 1.5), or the 24 px icon
      if (light === 'staff') drawStaffLight(ctx, 10 - slide, -10 + slide, clock);   // [lights] the staff's head burns after dark
      ctx.restore();
    } else if (prop) {
      // [jobs] bow / harp in hand; the bowstring pulls back during the shot
      const pull = wType === 'shoot' && m >= 0 && m < 0.45 ? ease(m / 0.45) : 0;
      drawProp(ctx, prop, hx - 2 + offX, hy + (guard && prop === 'bow' ? 8 : 2) + offY, tierGlow, pull);
      if (wType === 'strum' && (m >= 0 || c >= 0)) {
        const u = m >= 0 ? m : c;
        for (let k = 0; k < 3; k++) {
          const ny = hy - 14 - ((u * 30 + k * 8) % 18);
          box(ctx, k % 2 ? '#fff4c8' : jobs[job].color, hx + 4 + k * 3, ny, 2, 2);
          box(ctx, k % 2 ? '#fff4c8' : jobs[job].color, hx + 5 + k * 3, ny - 3, 1, 3);
        }
      }
    }
  };
  const shieldImg = hasShield ? itemHD(g, i * 3 + 1, res) : null;
  if (turned) {
    const kit = heroKit(g, i);
    if (lamp.at === 'ground') kit.light = undefined;
    walker(ctx, job, viewFace, null, { ...kit, dress, adult, clock, pose: p, swing: {
      angle, aim: m >= 0 && thrust ? 1 : 0, slide: guard && pole ? 3 : 0, show, pull: wType === 'shoot' && m >= 0 && m < 0.45 ? ease(m / 0.45) : 0,
      trail: show && smearTo > smearFrom ? c => {
        const cols = wf ? (wf.trail >= 2 ? [wf.metal[1], wf.metal[2], wf.trailColor, wf.trailCore] : wf.metal) : ['#6a7896', '#a8b6cc', '#eef4fa', '#ffffff'];
        c.globalAlpha = wf?.trail === 0 ? 0.45 : 0.8;
        smear(c, 0, 0, smearFrom, smearTo, cols, wf ? Math.min(1.2, 0.85 + 0.15 * wf.arc) : 1);
        c.globalAlpha = 1;
      } : undefined,
    } });
    hx = walkerGrip.x; hy = walkerGrip.y;
  } else {
  if (under) drawWeapon();

  heroBody(ctx, job, p, dress, false, adult);
  // Cloak stirring while the party waits in battle: a hem corner lifts now and then.
  if ((b || portraitP === -2) && (p === 0 || (p >= POSE.IDLE && p < POSE.IDLE + 4) || (p >= POSE.GUARD && p < POSE.GUARD + 4)) && !reduceMotion) {
    const hem = cloakHem(dress, job);
    if (hem) {
      const ph = Math.sin(clock * 2.3 + i * 1.9);
      if (ph > 0.55) box(ctx, hem.color, hem.w, hem.bot - 2, 1, 1);
      else if (ph < -0.55) box(ctx, hem.color, -hem.w - 1, hem.bot - 2, 1, 1);
    }
  }
  // Armour / helm taking a blow: a glint runs across the struck plate.
  if (flinch && hGuard[i] >= 2) {
    const u = 1 - r, top = hGuard[i] === 3 ? -22 : -14;
    ctx.globalAlpha = 0.85 * r;
    for (let yy = 0; yy < 7; yy++) { const xx = Math.round(-6 + u * 14 - yy * 0.6); if (xx >= -4 && xx < 4) box(ctx, hShine[i], xx, top + yy, 1, 1); }
    ctx.globalAlpha = 1;
  }
  if (shieldImg && !blocking) {
    ctx.imageSmoothingEnabled = false;
    if (hd) {
      // strapped to the off forearm: it follows the arm through every pose, 1:1 hi-res pixels
      const [ox, oy] = heroOffHand(p, adult);
      const u = lamp.at === null ? 1 : ease(clamp((lamp.k - SWAP.shield) / (1 - SWAP.shield), 0, 1));
      if (u >= 1) ctx.drawImage(shieldImg, ox - 10.5, oy - 10.6, 16, 16);
      else {
        // on the back while the hand holds the lantern, then out round the shoulder onto the arm
        const by = -7 + (adult ? -3 : 0) + heroBob(p, res), s = 12 + 4 * u, out = Math.sin(u * Math.PI);
        ctx.drawImage(shieldImg, (ox - 2.5) * u - out * 5 - s / 2, by + (oy - 2.6 - by) * u - out * 5 - s / 2, s, s);
      }
    } else ctx.drawImage(shieldImg, -16, -19 - (adult ? 3 : 0) + (p < 4 ? (p & 1) : 0), 16, 16);   // 16 local = 1:1 icon pixels at HERO_SCALE 1.5
  }
  // the ring (trinket row) on the off hand, as the walker shows it from every side (2026-12-14)
  const gem = hd && !shieldImg ? ringGem(g, i) : null;
  if (gem) { const [ox, oy] = heroOffHand(p, adult); box(ctx, gem, ox - 0.5, oy - 0.5, 1, 1); }
  // [lights] a lantern in the off hand after dark (the magicians light their staffs instead)
  if (lamp.at === 'hand' && !blocking) {
    const [ox, oy] = hd ? heroOffHand(p, adult) : [-9, -13];
    const u = ease(clamp((lamp.k - SWAP.kneel) / (SWAP.stands - SWAP.kneel), 0, 1));   // down to the ground as the hero kneels
    drawLantern(ctx, ox + (GROUND_LANTERN[0] - ox) * u, oy + 1 + (GROUND_LANTERN[1] - 6 - oy - 1) * u, clock);
  }
  if (dress.rank >= 5) {
    const tw = Math.floor(clock * 6 + i * 3) % 12;
    if (tw < 3) box(ctx, '#ffffff', -5 + tw * 4, -16 + tw, 1, 1);
  }

  if (!under) {
    drawWeapon();
    // wound back over the shoulder: the fist still closes over the grip
    if (b && hd) {
      ctx.save();
      ctx.beginPath(); ctx.rect(hx + offX - 1.4, hy + offY - 1.2, 2.8, 2.8); ctx.clip();
      heroBody(ctx, job, p, dress, false, adult);
      ctx.restore();
    }
  }
  }
  if (wType === 'iai' && m >= 0.3 && m < 0.5) {
    ctx.globalAlpha = 0.8;
    box(ctx, '#ffffff', -10, hy - 18, 34, 1);
    box(ctx, tierGlow, -6, hy - 17, 26, 1);
    ctx.globalAlpha = 1;
  }
  // Swing trail, by material: wood/flint none, soft metal/iron a thin glint at the tip, steel and
  // up a metal arc, enchanted gear an element-coloured arc that sheds particles.
  if (smearTo > smearFrom && !turned) {
    const tip = (a: number) => { tipX = hx + Math.cos(a - Math.PI / 4) * 10.4 + 3.5; tipY = hy + Math.sin(a - Math.PI / 4) * 11.6 - 2; };
    const trail = wf ? wf.trail : 2;
    if (trail === 1) {
      tip(smearTo - 0.25); box(ctx, wf!.trailColor, tipX, tipY, 1, 1);
      tip(smearTo); box(ctx, wf!.trailCore, tipX, tipY, 1, 1);
    } else if (trail >= 2) {
      const n = wf ? wf.trailLen : 6, span = Math.min(smearTo - smearFrom, 0.32 * n);
      ctx.globalAlpha = 0.6;
      for (let k = 0; k <= n; k++) {
        tip(smearTo - span + span * k / n);
        box(ctx, k > n * 0.6 ? (wf ? wf.trailCore : '#ffffff') : (wf ? wf.trailColor : tierGlow), tipX, tipY, trail === 3 ? 2 : 1, trail === 3 ? 2 : 1);
      }
      ctx.globalAlpha = 1;
    }
    if (trail === 3 && wf && !shadowPass) { tip(smearTo); const t = anchor(ctx); trailFx(wf, t.a * tipX + t.c * tipY + t.e, t.b * tipX + t.d * tipY + t.f); }
  }
  // Spear thrust and dagger stab: a short streak behind the point (none for wood).
  if (!turned && wf && wf.trail > 0 && m >= W && m < W + S && (wType === 'spear' || (wType === 'dagger' && !throwing))) {
    const tx = hx + offX + (wType === 'dagger' ? 6 : 0), ty = hy + offY + (wType === 'dagger' ? -10 : -16);
    const len = Math.min(8, 2 + wf.trailLen);
    ctx.globalAlpha = 0.55;
    for (let k = 1; k <= len; k++) box(ctx, k < 3 ? wf.trailCore : wf.trailColor, tx + (wType === 'dagger' ? -k * 0.7 : 0), ty + k, 1, 1);
    ctx.globalAlpha = 1;
    if (wf.trail === 3 && !shadowPass) { const t = anchor(ctx); trailFx(wf, t.a * tx + t.c * ty + t.e, t.b * tx + t.d * ty + t.f); }
  }
  // Spear point glint at full reach (wooden spears just stop; metal ones catch the light).
  if (!turned && wType === 'spear' && m >= W + S * 0.7 && m < W + S + 0.08 && (!wf || wf.trail > 0)) {
    const tx = hx + offX, ty = hy + offY - 16, col = wf ? wf.trailColor : tierGlow;
    box(ctx, col, tx - 3, ty, 7, 1);
    box(ctx, col, tx, ty - 3, 1, 7);
    box(ctx, wf ? wf.trailCore : '#ffffff', tx - 1, ty - 1, 3, 3);
  }
  // Orb charging at the weapon tip (staff swing or any spell cast).
  if ((wType === 'staff' && m >= 0 && m < 0.35) || c >= 0) {
    const k = c >= 0 ? Math.min(1, c * 3) : m / 0.35;
    const sx = hx + offX, sy = hy + offY - 16;   // tip of the upright weapon icon
    const rr = 1 + Math.round(k * 2);
    const orb = wType === 'staff' && wf ? wf.trailColor : jobs[job].color;
    ctx.globalAlpha = 0.5;
    box(ctx, orb, sx - rr, sy - 1, rr * 2 + 1, 3);
    box(ctx, orb, sx - 1, sy - rr, 3, rr * 2 + 1);
    ctx.globalAlpha = 0.95;
    box(ctx, '#fff4c8', sx - rr - 1, sy, rr * 2 + 3, 1);
    box(ctx, '#fff4c8', sx, sy - rr - 1, 1, rr * 2 + 3);
    box(ctx, '#ffffff', sx - 1, sy - 1, 3, 3);
    ctx.globalAlpha = 1;
    if (c >= 0.25 && c < 0.45) { shotKind[i] = 3; shotProg[i] = (c - 0.25) / 0.2; shotColor[i] = wType === 'staff' && wf ? wf.trailCore : job === 3 ? '#e6d2ff' : jobs[job].color; shotFoe[i] = cur.tgt; }
  }
  // Staff casting flourish: a rune circle turning at the feet. Its points, direction, speed and
  // colour come from the staff at this level (more points with level, a second ring from 200).
  if (wType === 'staff' && wf && (c >= 0 || (m >= 0 && m < 0.45))) {
    const k = c >= 0 ? c : m / 0.45, env = Math.sin(Math.PI * Math.min(1, k));
    const pts = 3 + Math.min(5, Math.floor(Math.log2(wf.level / 8 + 1)));
    const dir = wf.seed & 1 ? 1 : -1, spin = (1.2 + (wf.seed % 7) / 6) * dir;
    ctx.globalAlpha = 0.75 * env;
    for (let q = 0; q < pts; q++) {
      const a = clock * spin + q * Math.PI * 2 / pts;
      box(ctx, wf.trailColor, Math.cos(a) * 10 - 1, -1 + Math.sin(a) * 3, 2, 1);
      if (q % 2 === 0) box(ctx, wf.trailCore, Math.cos(a) * 10, -1 + Math.sin(a) * 3, 1, 1);
    }
    if (wf.level >= 200) for (let q = 0; q < pts - 1; q++) {
      const a = -clock * spin * 1.4 + q * Math.PI * 2 / (pts - 1);
      box(ctx, wf.trailCore, Math.cos(a) * 6, -1 + Math.sin(a) * 2, 1, 1);
    }
    if (wf.level >= 1000) { const u = (clock * 0.9) % 1; box(ctx, wf.trailCore, Math.cos(wf.seed) * 8, -2 - u * 14, 1, 1); }
    ctx.globalAlpha = 1;
  }
  // Ring glow on the off hand while casting (and as a melee hero winds up): gem-coloured,
  // brighter rings shed a mote or two.
  if (b && !turned && (c >= 0 || (m >= 0 && m < W))) {
    const rf = gearType(g, i * 3 + 2) === 'ring' ? feelOf(i, 2) : null;
    if (rf) {
      const k = c >= 0 ? c : m / W, env = Math.sin(Math.PI * Math.min(1, k));
      const [gx, gy] = hd ? heroOffHand(p, adult) : [-5, -8 + P_ARM_L(p)];
      ctx.globalAlpha = 0.45 * env;
      box(ctx, rf.gem[2], gx - 1, gy - 1, 3, 3);
      ctx.globalAlpha = 0.95 * env;
      box(ctx, rf.gem[3], gx, gy, 1, 1);
      const motes = rf.level >= 1000 ? 3 : rf.level >= 100 ? 2 : 1;
      for (let q = 0; q < motes; q++) box(ctx, rf.gem[2], gx + ((q * 3) % 3) - 1, gy - 2 - Math.round(((k + q / motes) % 1) * 6), 1, 1);
      ctx.globalAlpha = 1;
    }
  }
  if (shieldImg && blocking && !turned) {
    // Block: the raised shield with a glint sweeping across its face (clipped to the shield),
    // while battle-fx deflects sparks in its metal colour from the contact point.
    glintHD(ctx, shieldImg, -10, -27, 16, 1 - r, hShine[i], 0.8);
  }
  if (shieldImg) {
    const t = anchor(ctx);
    shieldX[i] = t.a * -2 + t.c * -19 + t.e;
    shieldY[i] = t.b * -2 + t.d * -19 + t.f;
  }

  // Gear shine: a thin diagonal glint sweeping across the improved piece, plus two twinkles.
  for (let piece = 0; piece < 3; piece++) {
    const a = shineAge[i * 3 + piece];
    if (a >= SHINE) continue;
    const u = a / SHINE;
    // Piece bounds (hero-local px): weapon around the hand, shield on the arm, armor on the torso, trinket at the belt.
    const [bx, by, bw, bh] = piece === 0 ? [hx + offX - 2, hy + offY - 16, 10, 16]
      : piece === 1 ? (hasShield && !blocking ? [-14, -17, 12, 12] : [-6, -14, 12, 10])
      : [-3, -7, 6, 4];
    const sweep = bx - 4 + (bw + 8) * ease(Math.min(1, u / 0.7));
    ctx.globalAlpha = 0.9 * (1 - Math.max(0, (u - 0.7) / 0.3));
    for (let y = 0; y < bh; y++) {
      const x = Math.round(sweep - y * 0.6);
      if (x >= bx && x < bx + bw) box(ctx, '#fff6c8', x, by + y, 2, 1);
    }
    if (u > 0.35 && u < 0.9) {
      const tw = u < 0.6 ? 0 : 1;
      box(ctx, '#ffffff', bx + (tw ? bw - 2 : 1), by + (tw ? bh - 3 : 1), 1, 1);
      box(ctx, '#ffe9a0', bx + (tw ? bw - 3 : 0), by + (tw ? bh - 3 : 1), 3, 1);
      box(ctx, '#ffe9a0', bx + (tw ? bw - 2 : 1), by + (tw ? bh - 4 : 0), 1, 3);
    }
    ctx.globalAlpha = 1;
  }

  // Screen-space anchors for projectiles, foe hits and floating text.
  const t = anchor(ctx);
  headX[i] = t.c * headH + t.e;
  headY[i] = t.d * headH + t.f;
  bodyX[i] = t.c * -11 + t.e;
  bodyY[i] = t.d * -11 + t.f;
  footX[i] = t.e; footY[i] = t.f;
  // A heal / buff / song turn never throws anything at the foe (Todd: Mend also shot at the enemy).
  if (shotKind[i] && mine && !aimsAtFoe(cur.extra)) shotKind[i] = 0;
  if (shotKind[i]) {
    const lx = hx + offX + (wType === 'dagger' ? 6 : 0), ly = hy + offY + (wType === 'dagger' ? -10 : -17);
    shotX[i] = t.a * lx + t.c * ly + t.e;
    shotY[i] = t.b * lx + t.d * ly + t.f;
  }
  ctx.restore();
  if (b) hpBar(ctx, hpShown);
}

/** GB-136: hero i facing any way (walker: gear-aware, four directions), with the anchors drawHero sets. */
function drawTurned(ctx: Ctx, g: Game, i: number, a: DanceFrame, adult: boolean, dress: Dress, headH: number) {
  ctx.save();
  ctx.translate(a.dx, -a.lift);
  const kit = heroKit(g, i);
  if (lanternState(i).at === 'ground') kit.light = undefined;   // it stands on the ground: the shield is on the arm
  walker(ctx, g.heroes[i].job, seen(a.face), null, { ...kit, dress, adult, pose: a.pose });
  const t = anchor(ctx);
  headX[i] = t.c * headH + t.e; headY[i] = t.d * headH + t.f;
  bodyX[i] = t.c * -11 + t.e; bodyY[i] = t.d * -11 + t.f;
  footX[i] = t.e; footY[i] = t.f;
  ctx.restore();
}

/** Small HP bar under a hero's feet (in battle only: Todd 2026-12-24). */
function hpBar(ctx: Ctx, f: number) {
  if (shadowPass) return;   // a hero's shadow is the hero, not the bar under its feet
  box(ctx, ink, -7, 2, 14, 4);
  box(ctx, '#4a2430', -6, 3, 12, 2);
  const w = Math.ceil(12 * clamp(f, 0, 1));
  if (w) box(ctx, f > 0.5 ? '#8fe070' : f > 0.25 ? '#f2c94c' : '#ff6a5a', -6, 3, w, 2);
}

/**
 * Knocked out: the hero buckles (flinch, then a knee), then lies sprawled face down with the weapon
 * dropped beside it, dimmed, until the fight ends. The 1x sprites lie the body on its side.
 */
function drawKo(ctx: Ctx, job: number, dress: Dress, i: number, adult = false, weapon: HTMLCanvasElement | null = null) {
  const side = i < 2 ? -1 : 1;
  ctx.save();
  if (resOf(ctx) >= 2) {
    const a = reduceMotion ? 9 : hHitAge[i];
    if (a < 0.12) heroBody(ctx, job, POSE.FLINCH, dress, false, adult);
    else if (a < 0.34) heroBody(ctx, job, POSE.KNEEL, dress, false, adult);
    else {
      ctx.globalAlpha *= 0.85;
      if (weapon) {
        ctx.save();
        ctx.translate(side * 7, -2);
        ctx.rotate(side < 0 ? -1.9 : 0.35);
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(weapon, -8, -8, 16, 16);
        ctx.restore();
      }
      if (side > 0) ctx.scale(-1, 1);   // sprawl toward the outside of the line
      heroBody(ctx, job, POSE.KO, dress, false, adult);
    }
  } else {
    ctx.globalAlpha *= 0.75;
    ctx.translate(side * 4, -2);
    ctx.rotate(side * Math.PI / 2);
    heroBody(ctx, job, 0, dress);
  }
  ctx.restore();
  const t = anchor(ctx);
  headX[i] = t.c * -16 + t.e; headY[i] = t.d * -16 + t.f;
  bodyX[i] = t.c * -4 + t.e; bodyY[i] = t.d * -4 + t.f;
  footX[i] = t.e; footY[i] = t.f;
  hpBar(ctx, 0);
}

// ---- foe -------------------------------------------------------------------------------------
/** Foe-local y of the HP bar over a foe of this size (a lone foe's bar sits higher, as in 1.0). */
export function foeBarY(size: number, group: boolean, bodyId?: string) {
  const y = group ? (size === 3 ? -56 : size === 2 ? -41 : -30) : size === 3 ? -52 : size === 2 ? -38 : -30;
  // A body plan taller than the classic 28 units (hydra, cyclops, yeti) lifts the bar off its face.
  const body = bodyOf(bodyId), tall = body ? (body.h ?? 28) * (body.scale ?? 1) : 0;
  return tall > 28 ? Math.min(y, -Math.round(tall * (size === 3 ? 2 : size === 2 ? 1.4 : 1))) : y;
}
const midOf = (size: number) => size === 3 ? -22 : size === 2 ? -15 : -11;

/**
 * Apply foe j's lunge (its own turn), its gentle recoil when struck and its knockout to
 * the current transform, and remember its screen position. Call before monster().
 */
export function foePose(ctx: Ctx, b: BattleView, j = 0) {
  let dx = 0, dy = 0;
  const t0 = anchor(ctx);
  const size = b.foes[j]?.look.size ?? b.foe.look.size;
  foeFootX[j] = t0.e; foeFootY[j] = t0.f;
  const mine = b === battleRef;
  if (mine && cur.active && cur.kind === 1 && cur.tgt === j) {
    // Its own attack: move toward the target hero by style (softer with reduced motion). A back-row
    // foe covers less of the longer way, so it never sweeps across the whole front row.
    const reach = attackReach(cur.style, cur.t) * (reduceMotion ? 0.4 : 1) * (isGroup(b) && foeFootY[j] < 170 ? 0.6 : 1);
    const s = t0.a || 1;
    dx = (footX[cur.target] - foeFootX[j]) / s * reach;
    dy = (footY[cur.target] - foeFootY[j]) / s * reach;
    if (cur.style === 3 && !reduceMotion) dy -= 2 * Math.sin(Math.PI * Math.min(1, cur.t / 0.6));  // rises while casting
  }
  if (mine && recoilAge[j] < RECOIL_TIME) {
    // Quick ease out (first 30%), slow ease back: no oscillation, one push per recoil.
    const u = recoilAge[j] / RECOIL_TIME;
    const k = u < 0.3 ? ease(u / 0.3) : 1 - ease((u - 0.3) / 0.7);
    const back = ahead(), side = recoilDir[j] * recoilPx[j] * 0.5 * k;   // away from the party, and a little aside
    dx += back.x * recoilPx[j] * k - back.y * side;
    dy += back.y * recoilPx[j] * k + back.x * side;
  }
  let squash = 0, poof = 0;
  if (mine && koStarted[j] && beastAt(b, j)) {
    // t403u: beasts swell a touch and vanish into their smoke in the first third (no hop, no body).
    const u = Math.min(1, koAge[j] / KO_TIME);
    poof = ease(Math.min(1, u / 0.35));
    ctx.globalAlpha *= 1 - poof;
  } else if (mine && koStarted[j]) {
    // Knockout: a little hop (first 25%), then it squashes into the ground and fades as motes rise.
    const u = Math.min(1, koAge[j] / KO_TIME);
    if (u < 0.25) dy -= (reduceMotion ? 1 : 3) * Math.sin(Math.PI * u / 0.25);
    else squash = ease((u - 0.25) / 0.75);
    ctx.globalAlpha *= 1 - (u < 0.25 ? 0 : squash);
  }
  ctx.translate(Math.round(dx), Math.round(dy));
  const t = anchor(ctx);
  const bulk = bulkOf(b.foes[j]?.look ?? b.foe.look), mid = midOf(size) * bulk;
  foeX[j] = t.c * mid + t.e;
  foeY[j] = t.d * mid + t.f;
  // Above the HP bar world.ts draws over the foe.
  foeTop[j] = t.d * foeBarY(size, isGroup(b), (b.foes[j]?.look ?? b.foe.look).body) * bulk + t0.f;
  foeK[j] = t.a;
  if (squash > 0) ctx.scale(1 + 0.3 * squash, Math.max(0.15, 1 - 0.85 * squash));   // about the feet
  if (poof > 0) ctx.scale(1 + 0.15 * poof, 1 + 0.15 * poof);
}

/**
 * Fraction of the way to its target the foe has moved at turn progress u, by attack style:
 * 0 lunge/bite, 1 charge (wind back, then rush), 2 spit (rear back, snap forward),
 * 3 spell (stays put), 4 guardian flurry (close in, hop between blows).
 */
/**
 * [variety] Foe j's pose this frame (art.ts ACT): its attack's wind-up (2) and strike (3) while its
 * own attack plays, else idle (0).
 */
export function foeAct(b: BattleView, j = 0) {
  if (b !== battleRef || !cur.active || cur.kind !== 1 || cur.tgt !== j) return 0;
  return cur.t < 0.32 ? 2 : cur.t < 0.8 ? 3 : 0;
}

function attackReach(style: number, u: number) {
  if (style === 0) return u < 0.45 ? 0.45 * ease(u / 0.45) : 0.45 * (1 - ease((u - 0.45) / 0.55));
  if (style === 1) {
    if (u < 0.3) return -0.12 * ease(u / 0.3);
    if (u < 0.5) return -0.12 + 0.72 * ease((u - 0.3) / 0.2);
    return 0.6 * (1 - ease((u - 0.5) / 0.5));
  }
  if (style === 2) return u < 0.35 ? -0.08 * ease(u / 0.35) : u < 0.45 ? -0.08 + 0.14 * ease((u - 0.35) / 0.1) : 0.06 * (1 - ease((u - 0.45) / 0.55));
  if (style === 3) return 0;
  // Guardian: close in by 0.3, a small hop back after each blow, retreat after the last.
  if (u < 0.3) return 0.4 * ease(u / 0.3);
  if (u < 0.78) { const ph = ((u - 0.3) / 0.2) % 1; return 0.4 - 0.06 * Math.sin(Math.PI * ph); }
  return 0.4 * (1 - ease((u - 0.78) / 0.22));
}

/** Weapon-shaped impact spark and spell burst on foe j (foe-local coordinates). */
export function foeHits(ctx: Ctx, b: BattleView, j = 0) {
  if (b !== battleRef) return;
  const a0 = ctx.globalAlpha;   // keeps the knockout fade
  const look = b.foes[j]?.look ?? b.foe.look, mid = Math.round(midOf(look.size) * bulkOf(look));
  if (fxEl && fxAge < 0.55 && fxFoes & (1 << j)) spellFx(ctx, fxEl, fxAge / 0.55);
  if (cur.active && cur.kind === 1 && cur.tgt === j) {
    if (cur.style === 3 && cur.t < 0.6) {
      // Spell-cast glow: a ring of motes that gathers in (smooth, no blinking).
      const u = cur.t / 0.6, rr = Math.round(14 - 8 * u), col = `hsl(${cur.hue},90%,72%)`;
      ctx.globalAlpha = a0 * (0.35 + 0.5 * u);
      for (let k = 0; k < 8; k++) {
        const ang = k * 0.785 + u * 2.4;
        box(ctx, col, Math.round(Math.cos(ang) * rr) - 1, mid + Math.round(Math.sin(ang) * rr * 0.7) - 1, 2, 2);
      }
      ctx.globalAlpha = a0;
    } else if (cur.style === 1 && cur.t >= 0.3 && cur.t < 0.62) {
      // Charge: dust kicked up behind the feet.
      const u = (cur.t - 0.3) / 0.32;
      ctx.globalAlpha = a0 * (1 - u) * 0.8;
      for (let k = 0; k < 3; k++) box(ctx, '#d8c8a4', -8 + k * 7, -2 - Math.round(u * 4) - (k & 1) * 2, 3, 2);
      ctx.globalAlpha = a0;
    }
  }
  if (impactAge >= 0.22 || impactKind === 4 || impactFoe !== j) return;
  const u = impactAge / 0.22;
  const x = Math.round(FAN_X[impactHero] * (isGroup(b) ? 0.15 : 0.35)), y = mid + 2;
  // Mark colours follow the weapon: wood leaves a dull brown knock, metals a bright cut.
  const mf = feelOf(impactHero, 0);
  const hi = mf ? (mf.trail === 0 ? mf.sparkColor : mf.trailCore) : '#ffffff', lo = mf ? mf.trailColor : '#ffe9b0';
  ctx.globalAlpha = a0 * (1 - u * 0.6);
  if (impactKind === 0) {
    // Slash: a short diagonal arc across the contact point.
    for (let k = -4; k <= 4; k++) box(ctx, Math.abs(k) < 2 ? hi : lo, x + k * 1.5, y - k * 1.2 - Math.abs(k) * 0.3, 2, 1);
  } else if (impactKind === 1) {
    // Pierce: a vertical streak with a bright point.
    box(ctx, lo, x, y - 6 + Math.round(u * 3), 1, 9);
    box(ctx, hi, x - 1, y - 1, 3, 3);
  } else if (impactKind === 2) {
    // Blunt: a ring burst.
    const rr = Math.round(2 + u * 5);
    for (let k = 0; k < 8; k++) box(ctx, lo, x + Math.round(Math.cos(k * 0.785) * rr), y + Math.round(Math.sin(k * 0.785) * rr), 1, 1);
  } else {
    // Arcane: a small plus that expands.
    const rr = Math.round(2 + u * 4);
    box(ctx, lo, x - rr, y, rr * 2 + 1, 1);
    box(ctx, lo, x, y - rr, 1, rr * 2 + 1);
  }
  ctx.globalAlpha = a0;
}

// ---- projectiles and floating text (screen space, drawn after all sprites) ----------------------
/**
 * Peaceful View draws the whole stage as a miniature on the map: the stage's frame (canvas px) while it is
 * drawn that way. The sprite anchors are stored in the stage's own units, the units everything on it is drawn in.
 */
let mini: { k: number; x: number; y: number } | null = null;
export function setMiniStage(ctx: Ctx | null) {
  const m = ctx && logical(ctx);
  mini = m ? { k: m.a, x: m.e, y: m.f } : null;
}
/** Where a sprite part is on the stage: getTransform() in stage units. */
function anchor(ctx: Ctx) {
  const m = logical(ctx);
  if (!mini) return m;
  const { k, x, y } = mini;
  return { a: m.a / k, b: m.b / k, c: m.c / k, d: m.d / k, e: (m.e - x) / k, f: (m.f - y) / k };
}

export function drawShots(ctx: Ctx) {
  if (scene) {
    for (let i = 0; i < 4; i++) {
      const kind = shotKind[i];
      if (!kind) continue;
      const t = clamp(shotProg[i], 0, 1), fj = shotFoe[i], tx = foeX[fj], ty = foeY[fj];
      const x = shotX[i] + (tx - shotX[i]) * t;
      const y = shotY[i] + (ty - shotY[i]) * t - Math.sin(Math.PI * t) * (kind === 1 ? 10 : 4);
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
          box(ctx, col, shotX[i] + (tx - shotX[i]) * tt - 1, shotY[i] + (ty - shotY[i]) * tt - Math.sin(Math.PI * tt) * 4 - 1, big ? 3 : 2, big ? 3 : 2);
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
  // Foe attacks in flight, and their hit marks on the struck hero.
  if (scene && scene === battleRef && cur.active && cur.kind === 1) {
    const i = cur.target, col = `hsl(${cur.hue},75%,58%)`, fx0 = foeX[cur.tgt], fy0 = foeY[cur.tgt];
    if (cur.style === 2 && cur.t >= 0.42 && cur.t < 0.62) {
      const u = (cur.t - 0.42) / 0.2;
      const x = fx0 + (bodyX[i] - fx0) * u, y = fy0 + (bodyY[i] - fy0) * u - Math.sin(Math.PI * u) * 8;
      box(ctx, ink, x - 3, y - 2, 6, 5);
      box(ctx, col, x - 2, y - 1, 4, 3);
      box(ctx, '#ffffff', x - 1, y - 1, 1, 1);
    } else if (cur.style === 3 && cur.t >= 0.48 && cur.t < 0.62) {
      // A bolt that drops onto the target.
      const u = (cur.t - 0.48) / 0.14, top = bodyY[i] - 40;
      ctx.globalAlpha = 0.85;
      box(ctx, col, bodyX[i] - 1, top, 3, Math.round((bodyY[i] - top) * u));
      box(ctx, '#ffffff', bodyX[i], top, 1, Math.round((bodyY[i] - top) * u));
      ctx.globalAlpha = 1;
    }
  }
  for (let i = 0; i < 4; i++) {
    const a = hHitAge[i];
    if (a >= 0.28) continue;
    const u = a / 0.28, x = Math.round(bodyX[i]), y = Math.round(bodyY[i]), st = hHitStyle[i];
    ctx.globalAlpha = 1 - u * 0.7;
    if (st === 0) {
      // Bite: two rows of teeth closing on the hero.
      const gap = Math.round(5 - u * 3);
      for (let k = -2; k <= 2; k++) { box(ctx, '#ffffff', x + k * 2, y - gap - (k & 1), 1, 2); box(ctx, '#ffffff', x + k * 2, y + gap - 1 + (k & 1), 1, 2); }
    } else if (st === 1) {
      const rr = Math.round(3 + u * 6);
      for (let k = 0; k < 6; k++) box(ctx, '#e8d8b0', x + Math.round(Math.cos(k * 1.05) * rr), y + Math.round(Math.sin(k * 1.05) * rr * 0.6), 2, 2);
    } else if (st === 2) {
      const col = `hsl(${cur.hue},75%,58%)`, rr = Math.round(2 + u * 4);
      box(ctx, col, x - rr, y - 1, rr * 2, 3);
      box(ctx, col, x - 1, y - rr, 3, rr * 2);
    } else if (st === 3) {
      const rr = Math.round(2 + u * 5);
      box(ctx, '#e8d8ff', x - rr, y, rr * 2 + 1, 1);
      box(ctx, '#e8d8ff', x, y - rr, 1, rr * 2 + 1);
      box(ctx, '#ffffff', x - 1, y - 1, 3, 3);
    } else {
      for (let k = -3; k <= 3; k++) box(ctx, Math.abs(k) < 2 ? '#ffffff' : '#ff9a7a', x + k * 2, y + k - 1, 2, 1);
    }
    ctx.globalAlpha = 1;
  }
  drawFx(ctx);
  drawAuras(ctx);
  // Floating text.
  ctx.textAlign = 'center';
  ctx.lineWidth = 3;
  ctx.strokeStyle = ink;
  for (let k = 0; k < FLOATS; k++) {
    if (!fLive[k]) continue;
    const a = fAge[k], life = fLife[k];
    let x: number, y: number;
    const h = fHero[k];
    const fj = fFoe[k];
    if (fAnchor[k] === 0) {
      // Pop out to the hero's fan slot, then drift up (a tighter fan over a group member).
      const pop = Math.min(1, a / 0.12);
      const s = Math.max(0.8, foeK[fj]) * (groupMode ? 0.4 : 1);
      x = foeX[fj] + FAN_X[h] * (0.4 + 0.6 * pop) * s;
      y = foeY[fj] + FAN_Y[h] * s - a * 12;
    } else if (fAnchor[k] === 3) {
      // A foe's attack name, above it.
      x = foeX[fj];
      y = foeTop[fj] - 6 - a * 6;
    } else {
      x = headX[h];
      y = headY[h] - (fAnchor[k] === 2 ? 4 : 0) - a * 8;
    }
    // The whole callout stays on screen: clamp its middle by its own width, not a fixed margin
    // (a long callout over an edge hero could lose a pixel or two off the canvas, e.g. "Power Slash").
    ctx.font = FONTS[fSize[k]] || FONTS[9];
    x = Math.round(floatX(x + fDx[k], ctx.measureText(fText[k]).width));
    y = Math.round(y + fDy[k]);
    ctx.globalAlpha = clamp((life - a) / 0.3, 0, 1);
    ctx.strokeStyle = fStroke[k] || ink;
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
export function castScene(W: number, H: number): CastScene | null {
  if (!cast || !scene || scene !== battleRef || !cur.active || cur.kind !== 0) return null;
  const h = cur.hero;
  const allies: P[] = [];
  if (cast.target === 'ally') {
    for (const x of cur.extra?.heals ?? []) if (x.amount > 0 || cur.extra?.heals?.length === 1) allies.push({ x: footX[x.target], y: footY[x.target] });
    if (!allies.length) allies.push({ x: footX[h], y: footY[h] });
  } else for (let i = 0; i < 4; i++) allies.push({ x: footX[i], y: footY[i] });
  const at = castFocus(cast.target, { x: foeX[cur.tgt], y: foeY[cur.tgt] }, { x: foeFootX[cur.tgt], y: foeFootY[cur.tgt] }, allies);
  const s: CastScene = { plan: cast, t: cur.t, caster: { x: footX[h], y: footY[h] }, target: at.target, ground: at.ground, allies, W, H };
  if (mini) {
    // Every foe the spell catches, the main target first.
    const hits = cast.target === 'foe' ? [cur.tgt] : [];
    if (hits.length) for (let j = 0; j < NF; j++) if (j !== cur.tgt && cur.splash[j] > 0) hits.push(j);
    s.mini = { top: -mini.y / mini.k, px: 1 / mini.k, foes: hits.map(j => ({ target: { x: foeX[j], y: foeY[j] }, ground: { x: foeFootX[j], y: foeFootY[j] } })) };
  }
  return s;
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

/** Match the active turn without advancing animation during the shadow pass. */
export function shadowSwing(i: number) { return outNow(i) ? Math.sin(Math.PI * Math.min(1, Math.max(0, (cur.t - .25) / .55))) : 0; }
