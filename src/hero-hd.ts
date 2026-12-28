// Hi-res heroes: the same back-view party, rasterized at 2x (map) or 3x (battle stage) the 1.0
// grid with the detail that finer grid allows. Everything stays in 1.0 sprite units (feet at the
// origin, ~23 units tall), so a k-pixels-per-unit sprite blitted at 1/k is the same size on
// screen as the 1x art, one sprite pixel per backing pixel.
//
// Built from layered parts, back to front: arms reaching away from the camera, legs and boots,
// torso (tunic / backplate / robe with seams, armour texture from the armour row's style), belt
// and buckle, tassets, near arms with gloves and bracers, pauldrons in lames, cape or generated
// cloak with folds and a lined hem, scarf and sash tails, then the head in a 3/4 back view (ear,
// cheek line and hair framing) with each job's headgear. Each pose (8 walk frames, 4 idle
// breaths, wind-up / strike / follow-through / thrust, cast, flinch, block, kneel, KO, victory)
// sets the body, feet, hands and the secondary motion of capes, hair, plumes and tails.
import type { JobLook } from './jobs/data';
import { heroLook } from './outfit';
import { CRIMSON, GOLD, LEATHER, LX, LZ, Pix, SKIN, WHITE, clamp, rampFrom, rampHex, sprite, type RGB, type Sprite } from './pix';

/**
 * What a hero wears (art.ts heroDress derives it from the gear rows). style: the armour row's
 * forge style (padded / chain / scale / plate), helmet style, or shield shape.
 */
export interface Dress {
  key: string;
  metal: RGB[];
  trim: RGB[];
  rank: number;
  motif: number;
  cloak: null | { body: RGB[]; lining: RGB[]; len: number; wide: boolean; hem: boolean; stripe: boolean };
  style?: string;
  armorInlay?: string;
  /**
   * Equipped body armour, drawn over whatever the outfit is (robe, tunic, gi) as the item's icon
   * shows it: the suit in `metal`, its pauldrons, and at high tiers a gold edge and gem.
   */
  armor?: null | { style: 'chain' | 'scale' | 'plate'; pads: RGB[]; gem: RGB[] | null; spikes: boolean };
  /** Outfit dye (Purple Gems cosmetic, gems.ts DYES): replaces the job's main and accent colours. */
  dye?: { main: string; accent: string };
  /** The Heroes screen's big picture: the trinket cloak in every job at any tier, wide enough to see from the front. */
  showCloak?: boolean;
  /** The same picture, for a hero whose armour slot is a helmet: that helmet (front view) instead of the job's hood or hat. */
  helm?: boolean;
  /** The Armor row's tier (art.ts heroDress): picks the outfit stage (outfit.ts). Left out: rank does. */
  tier?: number;
  /** Draw the job's finished outfit whatever the rank (NPCs, the title splash): outfit.ts heroLook. */
  full?: boolean;
  /** Christmas Day (art.ts heroDress): a Santa hat instead of the outfit's headgear. */
  santa?: boolean;
  /** Mira and Iona, whatever their job (art.ts heroDress): eyelashes and long hair. */
  girl?: boolean;
}

/** Extra height (units) of a grown-up (class-changed) hero. Same as art.ts ADULT_LIFT. */
const ADULT = 3;

// ---------------------------------------------------------------- poses

/**
 * Body pose ids. 0-3 are the 1.0 walk frames, 4 cast and 5 attack (kept for old callers); the
 * rest are the hi-res set. IDLE..IDLE+3 breathe, WALK..WALK+7 are the 8-frame walk.
 */
export const POSE = {
  CAST: 4, SWING: 5, WIND: 6, STRIKE: 7, FOLLOW: 8, FLINCH: 9, BLOCK: 10, KO: 11,
  VICTORY: 12, CHEER: 13, THRUST: 14, KNEEL: 15, IDLE: 16, WALK: 24,
  /** GB-137 campfire: sitting low by the fire, hands on the knees; hands out to the warmth; a stretch-and-yawn; a sleepy nod. */
  SIT: 32, WARM: 33, STRETCH: 34, NOD: 35,
  /** Ship crew (bigworld/deck.ts): hands on the wheel (and a turn either way); hauling a line hand over
   * hand (2 frames); trimming the sheet (2); a telescope or a sextant to the eye; paddling (4, seated). */
  HELM: 36, HELM_L: 37, HELM_R: 38, HAUL: 39, TRIM: 41, SCOPE: 43, SEXTANT: 44, PADDLE: 45,
  /** Battle stance (4 breathing frames): feet apart, the weapon arm out beside the body, clear of cape and robe. */
  GUARD: 49,
  /** From here up: the Heroes screens' tap moves (movePose below packs pose, sway, blink, nod and crouch into the id). */
  MOVE: 64,
} as const;

/**
 * Where the hands go in a tap move (ui/heroMoves.ts), facing the camera: the weapon hand (screen-left)
 * and the off hand, in units from the feet; `wide`: feet apart. Hands stay inside the sprite (13 units each way).
 */
const MOVE_HANDS = {
  idle: { w: [-5.4, -8.6], o: [5.5, -8.4] },
  raise: { w: [-7.6, -18.5], o: [5.5, -8.4] },
  strike: { w: [-7.8, -8.5], o: [5.8, -9.5], wide: true },
  cheer: { w: [-7, -21], o: [7, -21] },
  wave: { w: [-5.4, -8.6], o: [6.8, -21] },
  waveOut: { w: [-5.4, -8.6], o: [9.2, -18.5] },
  wide: { w: [-9.8, -12], o: [9.8, -12] },
  clasp: { w: [-1.3, -9.6], o: [1.3, -9.6] },
  strum: { w: [-2.8, -10.4], o: [2.6, -7.6] },
  /** The same two with a bow or harp in hand: it stays at the side, clear of the face, and the free hand plucks it. */
  pluck: { w: [-6.4, -8.6], o: [-1, -10] },
  pluckLow: { w: [-6.4, -8.6], o: [0.4, -7.4] },
  flex: { w: [-8.2, -16], o: [8.2, -16], wide: true },
  danceL: { w: [-8.2, -18.5], o: [8, -8.5], wide: true },
  danceR: { w: [-8, -8.5], o: [8.2, -18.5], wide: true },
  punchL: { w: [-2.8, -10.4], o: [10.5, -11.8], wide: true },
  punchR: { w: [-10.5, -11.8], o: [2.8, -10.4], wide: true },
} satisfies Record<string, { w: [number, number]; o: [number, number]; wide?: boolean }>;
export type MovePose = keyof typeof MOVE_HANDS;
const MOVE_NAMES = Object.keys(MOVE_HANDS) as MovePose[];

/** The pose id of one frame of a tap move: `nod` 0-5 (head lowered), `crouch` 0-3 (knees bent), `frame` 0-3 (cloth and hair sway). */
export function movePose(o: { pose: MovePose; frame: number; blink: boolean; nod: number; crouch: number }): number {
  return POSE.MOVE + (((MOVE_NAMES.indexOf(o.pose) * 4 + o.frame) * 2 + (o.blink ? 1 : 0)) * 6 + o.nod) * 4 + o.crouch;
}
function unpackMove(id: number): HdPose {
  const take = (n: number) => { const v = id % n; id = Math.floor(id / n); return v; };
  const crouch = take(4), nod = take(6), blink = take(2), frame = take(4), name = MOVE_NAMES[id];
  const h: { w: [number, number]; o: [number, number]; wide?: boolean } = MOVE_HANDS[name];
  // still poses breathe; the big ones only sway
  const P = idlePose(frame), down = crouch * 0.75;
  if (name !== 'idle') P.breath = 0;
  P.bob = down; P.hdy = nod * 0.6; P.blink = blink === 1;
  if (h.wide || crouch) { P.fl = { x: -2.8, fwd: 0, lift: 0 }; P.fr = { x: 2.8, fwd: 0, lift: 0 }; }
  // poses are kept as seen from behind (viewPose mirrors them): the weapon hand is on the right there
  P.hr = [-h.w[0], h.w[1] + down]; P.hl = [-h.o[0], h.o[1] + down];
  return P;
}

/** The 1.0 pose (0-5) closest to any pose id, for the classic 1x sprites. */
export function legacyPose(p: number): number {
  if (p >= 0 && p <= 5) return p;
  if (p >= POSE.WALK && p < POSE.WALK + 8) return (p - POSE.WALK) >> 1;
  if (p >= POSE.IDLE && p < POSE.IDLE + 4 || p >= POSE.GUARD && p < POSE.GUARD + 4) return 0;
  if (p === POSE.WIND || p === POSE.VICTORY || p === POSE.CHEER) return 4;
  if (p === POSE.HAUL || p === POSE.HAUL + 1 || p === POSE.SCOPE) return 4;
  if (p === POSE.KO || (p >= POSE.SIT && p <= POSE.PADDLE + 3)) return 0;
  return 5;
}

interface Foot { x: number; fwd: number; lift: number }
export interface HdPose {
  /** Upper-body drop (+ down) and sideways lean, units. */
  bob: number; lean: number; hip: number;
  /** Extra head offset, and 0/1/2 breath (head, then shoulders, rise half a unit). */
  hdx: number; hdy: number; breath: number;
  fl: Foot; fr: Foot;
  hl: [number, number]; hr: [number, number];
  /** Arm reaches away from the camera: drawn behind the torso. */
  farL: boolean; farR: boolean;
  /** Secondary motion: cape hem sideways / lift, hair and tails sideways / lift. */
  sway: number; flare: number; hair: number; hairUp: number;
  kneel: boolean; ko: boolean;
  /** Eyes closed. */
  blink?: boolean;
}

const r2 = (v: number) => Math.round(v * 2) / 2;
function base(): HdPose {
  return {
    bob: 0, lean: 0, hip: 0, hdx: 0, hdy: 0, breath: 0,
    fl: { x: -2.3, fwd: 0, lift: 0 }, fr: { x: 2.3, fwd: 0, lift: 0 },
    hl: [-5.5, -8.4], hr: [5.4, -8.6], farL: false, farR: false,
    sway: 0, flare: 0, hair: 0, hairUp: 0, kneel: false, ko: false,
  };
}

function walkPose(i: number): HdPose {
  const P = base(), a = i * Math.PI / 4, s = Math.sin(a), c = Math.cos(a);
  P.bob = [0.5, 0, -0.5, 0][i % 4];
  P.hip = r2(s * 0.5);
  P.fl = { x: -2.3, fwd: c, lift: Math.max(0, -s) * 1.5 };
  P.fr = { x: 2.3, fwd: -c, lift: Math.max(0, s) * 1.5 };
  P.hr = [5.3 + 0.3 * c, r2(-8.4 + P.bob - 1.0 * c)];
  P.hl = [-5.3 + 0.3 * c, r2(-8.4 + P.bob + 1.0 * c)];
  P.sway = r2(-s * 1.0);
  P.hair = -Math.sin(a - Math.PI / 4) * 1.0;
  P.hairUp = P.bob < 0 ? 0.5 : 0;
  return P;
}

function idlePose(i: number): HdPose {
  const P = base();
  P.breath = [0, 1, 2, 1][i];
  P.sway = [0, 0, 0.5, 0.5][i];
  P.hair = [0, 0.3, 0.6, 0.3][i];
  return P;
}

function guardPose(i: number): HdPose {
  const P = idlePose(i);
  P.fl = { x: -2.8, fwd: 0.5, lift: 0 }; P.fr = { x: 2.8, fwd: -0.3, lift: 0 };
  P.hr = [8.4, -10.4]; P.hl = [-6.6, -9.6];
  return P;
}

function makePose(p: number): HdPose {
  if (p >= POSE.MOVE) return unpackMove(p - POSE.MOVE);
  if (p >= POSE.GUARD && p < POSE.GUARD + 4) return guardPose(p - POSE.GUARD);
  if (p >= POSE.WALK && p < POSE.WALK + 8) return walkPose(p - POSE.WALK);
  if (p >= POSE.IDLE && p < POSE.IDLE + 4) return idlePose(p - POSE.IDLE);
  if (p >= 0 && p <= 3) {
    // 1.0 walk ids: the matching hi-res walk frame, holding the weapon where 1.0 held it.
    const P = walkPose(p * 2);
    P.hr = [5, [-9, -7, -7, -7][p]];
    return P;
  }
  const P = base();
  switch (p) {
    case POSE.CAST:
      P.hl = [-5.5, -20]; P.hr = [5, -21]; P.flare = 1.5; P.sway = 0.5; P.hairUp = 1; P.hair = 0.5;
      P.hdy = -0.5;
      break;
    case POSE.SWING:
      P.bob = -0.5; P.fr = { x: 2.3, fwd: 0.8, lift: 0.5 }; P.fl = { x: -2.3, fwd: -0.6, lift: 0 };
      P.hr = [5, -13]; P.hl = [-6, -9.5]; P.sway = -2; P.flare = 1; P.hair = -1; P.lean = -0.5;
      break;
    case POSE.WIND:
      P.bob = 0.5; P.lean = 0.5; P.fl = { x: -2.6, fwd: 0.6, lift: 0 }; P.fr = { x: 2.6, fwd: -0.7, lift: 0 };
      P.hr = [6.5, -17.5]; P.hl = [-6.3, -10.5]; P.sway = -1.5; P.hair = 1; P.hdx = 0.5;
      break;
    case POSE.STRIKE:
      P.lean = -0.5; P.hdy = -0.5; P.fr = { x: 2.4, fwd: 1, lift: 0.5 }; P.fl = { x: -2.4, fwd: -0.8, lift: 0 };
      P.hr = [7.6, -15]; P.hl = [-6.2, -9.5]; P.sway = 2; P.flare = 1; P.hair = -1.2;
      break;
    case POSE.FOLLOW:
      // the blade has swept through to the low right: body twisted after it, weight on the front foot
      P.bob = 1; P.lean = 0.5; P.hip = 0.5; P.fr = { x: 2.4, fwd: 0.8, lift: 0 }; P.fl = { x: -2.6, fwd: -0.6, lift: 0 };
      P.hr = [6.4, -9.5]; P.hl = [-6, -10.5]; P.sway = -1.5; P.hair = 1.5; P.hdx = 0.5;
      break;
    case POSE.THRUST:
      P.hdy = -0.5; P.fr = { x: 2.4, fwd: 1, lift: 0 }; P.fl = { x: -2.4, fwd: -0.8, lift: 0 };
      P.hr = [7.8, -14.5]; P.hl = [-6, -10]; P.sway = 1.5; P.flare = 0.5; P.hair = -1; P.lean = 0.5;
      break;
    case POSE.FLINCH:
      P.bob = 1; P.lean = 0.5; P.hdx = 0.5; P.hdy = 0.5; P.fl = { x: -2.6, fwd: 0, lift: 0.5 };
      P.hr = [6.8, -10.5]; P.hl = [-6.8, -10.5]; P.sway = 1; P.flare = 1.5; P.hair = -1.5; P.hairUp = 1;
      break;
    case POSE.BLOCK:
      P.bob = 0.5; P.lean = -0.5; P.fl = { x: -3, fwd: 0.4, lift: 0 }; P.fr = { x: 3, fwd: -0.4, lift: 0 };
      P.hl = [-5.6, -14]; P.hr = [5.6, -8.5]; P.sway = -0.5; P.hdy = 0.5;
      break;
    case POSE.KNEEL:
      P.bob = 4; P.kneel = true; P.hdy = 0.5; P.fl = { x: -2.4, fwd: -1, lift: 0 }; P.fr = { x: 2.6, fwd: 1, lift: 0 };
      P.hr = [5.6, -5]; P.hl = [-5.6, -5.5]; P.sway = 0; P.hair = 0.5;
      break;
    case POSE.SIT: case POSE.WARM: case POSE.STRETCH: case POSE.NOD:
      // GB-137: sat low on the heels by the campfire (the kneel's lowered body, both knees forward)
      P.bob = 4; P.kneel = true; P.hdy = 0.5; P.sway = 0.5; P.hair = 0.3;
      P.fl = { x: -2.4, fwd: 1.2, lift: 0 }; P.fr = { x: 2.6, fwd: 1.4, lift: 0 };
      P.hl = [-4.4, -5.6]; P.hr = [4.4, -5.6];
      if (p === POSE.WARM) { P.hl = [-3, -9.5]; P.hr = [3, -9.8]; P.lean = 0.5; }
      if (p === POSE.STRETCH) { P.hl = [-5.4, -21]; P.hr = [5.4, -21.5]; P.hdy = -0.5; P.hairUp = 1; P.flare = 0.5; }
      if (p === POSE.NOD) { P.hdy = 1.5; P.hdx = 0.3; }
      break;
    case POSE.HELM: case POSE.HELM_L: case POSE.HELM_R: {
      // both hands forward on the spokes (reaching away from the camera), the wheel turned a little
      const t = p === POSE.HELM_L ? -1 : p === POSE.HELM_R ? 1 : 0;
      P.hl = [-4, -12 + t * 1.5]; P.hr = [4, -12 - t * 1.5]; P.farL = true; P.farR = true;
      P.lean = t * 0.5; P.sway = -t * 0.5; P.hdx = t * 0.5;
      break;
    }
    case POSE.HAUL: case POSE.HAUL + 1: {
      // hand over hand up the line: one hand high, the other low, then swap; the body dips on the pull
      const a = p === POSE.HAUL ? 1 : -1;
      P.hl = [-1.5, a > 0 ? -21.5 : -15.5]; P.hr = [1.5, a > 0 ? -15.5 : -21.5]; P.farL = true; P.farR = true;
      P.bob = a > 0 ? 0 : 0.5; P.sway = 0.5 * a; P.hairUp = a > 0 ? 1 : 0; P.hdy = -0.5;
      break;
    }
    case POSE.TRIM: case POSE.TRIM + 1: {
      // leaning back on the sheet, both fists together at the chest; the second frame takes in a hand
      const a = p === POSE.TRIM ? 0 : 1;
      P.hl = [-2.5, -13 - a * 2]; P.hr = [2.5, -11.5 + a]; P.farL = true; P.farR = true;
      P.lean = -0.5; P.bob = 0.5 * a; P.fl = { x: -2.6, fwd: -0.6, lift: 0 }; P.fr = { x: 2.6, fwd: 0.6, lift: 0 };
      break;
    }
    case POSE.SCOPE: case POSE.SEXTANT:
      // an instrument to the eye: both hands up at the face, elbows out
      P.hl = [-3, p === POSE.SCOPE ? -21 : -19.5]; P.hr = [3.5, p === POSE.SCOPE ? -22.5 : -20.5]; P.farL = true; P.farR = true;
      P.hdy = -0.5; P.hairUp = 0.5;
      break;
    case POSE.PADDLE: case POSE.PADDLE + 1: case POSE.PADDLE + 2: case POSE.PADDLE + 3: {
      // seated low (the campfire sit), the paddle stroke on the right: reach, pull, recover, lift
      const k = p - POSE.PADDLE;
      P.bob = 4; P.kneel = true; P.hdy = 0.5; P.sway = 0.5; P.hair = 0.3;
      P.fl = { x: -2.4, fwd: 1.2, lift: 0 }; P.fr = { x: 2.6, fwd: 1.4, lift: 0 };
      const top = [[-1, -17], [-2, -15], [-1.5, -14], [-0.5, -16.5]][k], low = [[5.5, -9], [6, -7], [5.5, -6.5], [5, -8.5]][k];
      P.hl = top as [number, number]; P.hr = low as [number, number]; P.farL = k === 0; P.farR = k === 0;
      P.lean = [0.5, 0, -0.5, 0][k]; P.hdx = [0.5, 0, -0.5, 0][k];
      break;
    }
    case POSE.KO:
      P.ko = true;
      P.hr = [6.5, -7]; P.hl = [-7, -6];
      break;
    case POSE.VICTORY:
      P.bob = -0.5; P.hdy = -0.5; P.hr = [6, -22.5]; P.hl = [-4.6, -8.5]; P.sway = 0.5; P.hair = 0.5;
      break;
    case POSE.CHEER:
      P.bob = -1; P.hdy = -0.5; P.hr = [5.6, -21.5]; P.hl = [-4.6, -9]; P.sway = -0.5; P.flare = 1.5; P.hair = -0.5; P.hairUp = 1;
      P.fl = { x: -2.3, fwd: 0, lift: 0.5 }; P.fr = { x: 2.3, fwd: 0, lift: 0.5 };
      break;
  }
  return P;
}

const poseCache = new Map<number, HdPose>();
export function hdPose(p: number): HdPose {
  let v = poseCache.get(p);
  if (!v) { v = makePose(p); poseCache.set(p, v); }
  return v;
}

/**
 * GB-135: which side of the hero the camera sees. 'back' is the party walking away (the overworld,
 * battles, walking up the screen in town); 'front' faces the camera (walking down); 'side' is the
 * profile facing screen-right (walking right; walking left is the same sprite mirrored, with the
 * weapon carried on the far side: art.ts walker).
 */
export type View = 'back' | 'front' | 'side' | 'front3' | 'back3';
export const VIEWS: readonly View[] = ['back', 'front', 'side', 'front3', 'back3'];

/**
 * 2026-12-14 (Todd: "render the characters in eight directions ... including all the corners"): the
 * 3/4 views. 'front3' faces the camera turned to screen-right (walking down-right; down-left is it
 * mirrored), 'back3' walks away turned to screen-left (up-left; up-right mirrored: the back view's
 * head already shows its left cheek). They are the front / back builds turned about the vertical axis:
 * every part is drawn at x * c + z * s (pix.ts yaw), z being how far it sits toward the hero's front
 * (face and chest forward, cape and the back of the head behind, feet and hands by their stride), the
 * far arm goes behind the torso and the legs are layered by depth.
 */
export const YAW = { c: 0.8, s: 0.72 } as const;
export function yawOf(view: View): { c: number; s: number } {
  return view === 'front3' ? { c: YAW.c, s: YAW.s } : view === 'back3' ? { c: YAW.c, s: -YAW.s } : { c: 1, s: 0 };
}
/** Stride depth (units toward the hero's front) per unit of a foot's `fwd`. */
export const FOOT_Z = 1.8;
/** Depth of the hand on screen side `side` (-1 left, +1 right) in a pose: a walking arm swings against its leg. */
export function handZ(P: HdPose, side: number) { return -(side < 0 ? P.fl : P.fr).fwd * 1.5; }

const viewCache = new Map<string, HdPose>();
/**
 * A pose as seen from `view`. Front: the back-view pose mirrored (the hero's right hand is on
 * screen-left), the leading foot steps toward the camera. Side (facing +x): fl / fr are the far
 * (left) and near (right) feet with `fwd` along +x; hl / hr the far and near hands, swinging
 * against the legs.
 */
export function viewPose(p: number, view: View): HdPose {
  if (view === 'back') return hdPose(p);
  const key = `${view}|${p}`;
  let v = viewCache.get(key);
  if (v) return v;
  const B = hdPose(p);
  if (view === 'front3' || view === 'back3') {
    // turned: front3 to screen-right, back3 to screen-left; either way the screen-right arm swings away
    v = { ...(view === 'front3' ? viewPose(p, 'front') : B), farL: false, farR: true };
  } else if (view === 'front') {
    v = { ...B, lean: -B.lean, hdx: -B.hdx, sway: -B.sway, hair: -B.hair,
      fl: { ...B.fr, x: -B.fr.x }, fr: { ...B.fl, x: -B.fl.x },
      hl: [-B.hr[0], B.hr[1]], hr: [-B.hl[0], B.hl[1]], farL: false, farR: false };
  } else {
    // profile: the near arm swings against the near (right) leg; hands hang at the hip when still
    const swing = (f: Foot) => r2(-f.fwd * 1.7);
    v = { ...B, lean: B.bob < 0 ? 0.5 : 0.3, hdx: 0, sway: r2(-1 - Math.abs(B.sway) * 0.5), hair: -1 - Math.abs(B.hair) * 0.6,
      fl: { ...B.fl }, fr: { ...B.fr },
      // a hand raised overhead (victory, cheer) stays up in profile, just forward of the head
      hl: B.hl[1] < -15 ? [1.2, B.hl[1]] : B.kneel && B.bob >= 4 ? [B.hl[1] < -8 ? 4.4 : 3, B.hl[1]] : [swing(B.fl) + 0.2, B.hl[1] + 0.3],
      hr: B.hr[1] < -15 ? [1.6, B.hr[1]] : B.kneel && B.bob >= 4 ? [B.hr[1] < -8 ? 5 : 3.4, B.hr[1]] : [swing(B.fr) + 0.4, B.hr[1]], farL: false, farR: false };
  }
  viewCache.set(key, v);
  return v;
}

/**
 * The weapon hand (the hero's right) in sprite units for a view, before any mirroring: back view
 * screen-right, front view screen-left, side view the near hand.
 */
export function hdGrip(p: number, adult = false, view: View = 'back'): [number, number] {
  if (view === 'back') return hdHand(p, adult);
  if (view === 'front3' || view === 'back3') return hdHandAt(p, adult, view, view === 'front3' ? -1 : 1);
  const P = viewPose(p, view), h = view === 'front' ? P.hl : P.hr;
  return [h[0], h[1] - (adult ? ADULT : 0) - (P.breath >= 2 ? 0.5 : 0)];
}
/** The left (shield) hand for a view: back view screen-left, front view screen-right, side view the far hand. */
export function hdOffGrip(p: number, adult = false, view: View = 'front'): [number, number] {
  if (view === 'side') return hdFarGrip(p, adult);
  if (view === 'front3' || view === 'back3') return hdHandAt(p, adult, view, view === 'front3' ? 1 : -1);
  const P = viewPose(p, view), h = view === 'front' ? P.hr : P.hl;
  return [h[0], h[1] - (adult ? ADULT : 0) - (P.breath >= 2 ? 0.5 : 0)];
}
/**
 * The hand on screen side `side` (-1 left, +1 right) of an unmirrored sprite, where the builder draws
 * it (3/4 views: turned by the yaw, at its swing depth).
 */
export function hdHandAt(p: number, adult: boolean, view: View, side: -1 | 1): [number, number] {
  const P = viewPose(p, view), h = side < 0 ? P.hl : P.hr, q = yawOf(view);
  return [q.s ? h[0] * q.c + handZ(P, side) * q.s : h[0], h[1] - (adult ? ADULT : 0) - (P.breath >= 2 ? 0.5 : 0)];
}
/** Side view only: the far (left) hand, where a left-facing hero carries the weapon (mirrored). */
export function hdFarGrip(p: number, adult = false): [number, number] {
  const P = viewPose(p, 'side');
  return [P.hl[0], P.hl[1] - (adult ? ADULT : 0) - (P.breath >= 2 ? 0.5 : 0)];
}

/** Weapon grip (hero-local units) for a hi-res pose; grown-ups hold it ADULT higher. */
export function hdHand(p: number, adult = false): [number, number] {
  const h = hdPose(p).hr;
  const lift = adult ? ADULT : 0;
  return [h[0], h[1] - lift - (hdPose(p).breath >= 2 ? 0.5 : 0)];
}
/** Off-hand (shield / ring) position. */
export function hdOffHand(p: number, adult = false): [number, number] {
  const h = hdPose(p).hl;
  return [h[0], h[1] - (adult ? ADULT : 0) - (hdPose(p).breath >= 2 ? 0.5 : 0)];
}

// ---------------------------------------------------------------- look per job

type Hair = 'none' | 'short' | 'spiky' | 'pony' | 'long';
/** Hair style per job (0-20); jobs past the list fall back to their head kind. */
const HAIR: Hair[] = ['spiky', 'none', 'none', 'short', 'none', 'short', 'pony', 'long', 'short', 'pony', 'long',
  'pony', 'none', 'pony', 'long', 'long', 'none', 'short', 'long', 'spiky', 'long'];

function shade(r: RGB[], d: number): RGB[] {
  const dk = (c: RGB, f: number): RGB => [Math.round(c[0] * f), Math.round(c[1] * f), Math.round(c[2] * f)];
  return d < 0 ? [dk(r[0], 0.72), r[0], r[1], r[2]] : [r[1], r[2], r[3], [Math.min(255, r[3][0] + 24), Math.min(255, r[3][1] + 24), Math.min(255, r[3][2] + 24)]];
}

const roundLum = (cx: number, hw: number, y0: number, h: number) => (x: number, y: number) => {
  const nx = clamp((x - cx) / hw, -1, 1);
  return nx * LX + Math.sqrt(1 - nx * nx) * LZ + (0.5 - (y - y0) / h) * 0.3 - 0.04;
};

const BOOT = rampHex('#24161e', '#43282a', '#65402e', '#8c6040');
const DARK = rampHex('#100c18', '#241c30', '#3c3048', '#5c4c68');
const WRAP = rampHex('#7c7468', '#c8bca4', '#ece2cc', '#fffaf0');
/** Dark eye ink, violet iris, cheek blush and smile. */
export const EYE_HEX = '#221830';
const FACE = rampHex(EYE_HEX, '#785086', '#f58379', '#672e3a');

// ---------------------------------------------------------------- builder

/**
 * Build hero `job` in pose p at k pixels per unit. dress: armour colours and rank (art.ts
 * heroDress). Jobs 0-3 keep their 1.0 identities (Warrior's cape and swept hair, Knight's plumed
 * helm and gold stripe, Thief's hood and scarf, the mage's hat and robe) through their look specs.
 */
export function buildHeroHD(realJob: number, p: number, dress: Dress, adult: boolean, k: number, view: View = 'back'): Sprite {
  // GB-134: the outfit comes from the equipped gear (outfit.ts), the same as the portraits'. `job`
  // drives the job-specific touches and is -1 until the hero dresses as the job.
  const O = heroLook(realJob, dress);
  const L: JobLook = O.look, job = O.idJob;
  if (!dress.showCloak) dress = O.cloak === dress.cloak ? dress : { ...dress, cloak: O.cloak };
  const P = viewPose(p, view);
  const front = view === 'front' || view === 'front3';
  const yaw = yawOf(view), turned = yaw.s !== 0;
  const look = Math.min(dress.rank, 6);
  const A = adult ? ADULT : 0;
  const b = new Pix(26 * k, (38 + A) * k, 13 * k, (35 + A) * k, k);
  const px = 1 / k;
  const old = job >= 0 && job <= 3;
  // 3/4 views: the yaw (pix.ts); b.z is set per part below (0 = the body's middle)
  b.yc = yaw.c; b.ys = yaw.s;
  /** Depth of things on the chest (front) or the back (seen from behind), the face, the cape. */
  const ZC = 2.2, ZF = 2.8, ZK = -2.6, ZS = front ? ZC : -ZC;

  // materials
  const main = b.mat(rampFrom(dress.dye?.main ?? L.main));
  const deep = b.mat(rampFrom(dress.dye?.main ?? L.main, -0.14));
  const acc = b.mat(rampFrom(dress.dye?.accent ?? L.accent));
  const hair = b.mat(rampFrom(L.hair));
  const trim = b.mat(look >= 3 || (old && look >= 1) ? dress.trim : rampFrom(L.trim));
  const skin = b.mat(SKIN);
  const metal = b.mat(dress.metal);
  const metal2 = b.mat(shade(dress.metal, -1));
  const suit = dress.armor ?? null;
  const inlay = dress.armorInlay ? b.mat(rampFrom(dress.armorInlay)) : null;
  const pad = suit ? b.mat(suit.pads) : metal, pad2 = suit ? b.mat(shade(suit.pads, -1)) : metal2;
  const leather = b.mat(LEATHER);
  const boot = b.mat(BOOT);
  const gold = b.mat(GOLD);
  const dark = b.mat(DARK);
  const white = b.mat(WHITE);
  const wrap = b.mat(WRAP);
  const crimson = b.mat(CRIMSON);
  const features = b.mat(FACE);
  /** The job's cut; the girls' is long in every job (the Warrior's spikes stay on top of it). */
  const cut: Hair = HAIR[realJob] ?? 'short', hairKind: Hair = dress.girl && cut !== 'spiky' ? 'long' : cut;
  const capeMat = job === 0 || O.robeCape ? (O.robeCape ? deep : main) : acc;

  const robe = L.body === 'robe', heavy = L.body === 'heavy', gi = L.body === 'gi';
  const style = dress.style ?? (look >= 2 ? 'plate' : '');
  const plated = heavy && (style === 'plate' || look >= 2) && job !== 0;
  const legMat = job === 0 || job === 2 ? leather : heavy ? metal : gi ? main : leather;
  const torsoMat = job === 2 ? leather : main;
  const armMat = heavy && job !== 0 ? metal : robe ? main : gi ? skin : job === 0 ? skin : main;
  const gloveMat = heavy ? metal : robe ? skin : gi ? wrap : leather;

  // body frame
  const Y = -A;                                   // grown-ups: everything above the hips sits higher
  const br = P.breath >= 2 ? -0.5 : 0;            // shoulders rise on the deep breath
  const T = -14 + P.bob + Y + br;                 // shoulder line
  const Wt = -7 + P.bob + Y;                      // waist
  const lx = P.lean;                              // upper-body lean
  const hipY = Wt + 0.5;
  const ph = (P.hair + P.sway) * 0.7;             // wave phase for hems

  // ---- arms (a helper used for far and near arms)
  const arm = (side: -1 | 1) => {
    const sx = side * 4.5 + lx, sy = T + 1.2;
    const [hx0, hy0] = side < 0 ? P.hl : P.hr;
    const hx = b.at(hx0, handZ(P, side)), hy = hy0 + Y + br;
    const mx = (sx + hx) / 2, my = (sy + hy) / 2;
    const len = Math.hypot(hx - sx, hy - sy) || 1;
    // elbow bends outward (away from the body centre)
    const ex = mx + side * 0.6 * Math.min(1, len / 5), ey = my;
    const ur = robe ? 1.3 : 1.15;
    b.limb(sx, sy, ex, ey, ur, armMat);
    if (robe) {
      // bell sleeve widening to the wrist
      const wx = ex + (hx - ex) * 0.75, wy = ey + (hy - ey) * 0.75;
      b.poly([ex - 1.1, ey, ex + 1.1, ey, wx + 1.7, wy, wx - 1.7, wy], main, roundLum(wx, 1.7, ey, 3));
      b.line(wx - 1.6, wy, wx + 1.6, wy, trim, 3, px);
      b.ell(hx, hy, 0.9, 0.9, skin);
      return;
    }
    const foreMat = gi ? skin : heavy && job !== 0 ? metal : job === 0 ? skin : armMat;
    b.limb(ex, ey, hx, hy, 1.0, foreMat);
    if (heavy && job !== 0) b.ell(ex, ey, 0.9, 0.8, metal2);            // elbow cop
    // bracer / vambrace on the forearm end
    const bx = ex + (hx - ex) * 0.45, by = ey + (hy - ey) * 0.45;
    if (!gi) b.limb(bx, by, hx - (hx - ex) * 0.15, hy - (hy - ey) * 0.15, 1.08, heavy ? metal : look >= 1 ? metal : leather);
    else { b.line(bx - 0.9, by, bx + 0.9, by, wrap, 3, px * 2); }
    // glove with a cuff
    b.ell(hx, hy + 0.2, 1.05, 1.0, gloveMat);
    if (look >= 1 || adult) b.line(hx - 1, hy - 0.7, hx + 1, hy - 0.7, trim, 3, px);
  };

  // ---- arms reaching away (behind the torso)
  if (P.farL && !P.ko) arm(-1);
  if (P.farR && !P.ko) arm(1);

  if (P.ko) { drawKo(); return sprite(b); }

  // ---- cape back layer when it billows outward (lining shows behind the body)
  const cl = dress.cloak && (dress.showCloak || job === 0 || job === 2) ? dress.cloak : null;
  const hasCape = !!cl || !!L.cape;
  // GB-135: the side view is its own layering (cape and far limbs behind, near limbs in front)
  if (view === 'side') { drawSide(); return sprite(b); }
  // front view: what hangs at the back shows round the body, so it goes down first
  if (front) behindFront();

  // ---- legs and boots
  const legTop = hipY;
  const drawLeg = (f: Foot, side: -1 | 1) => {
    const fx = b.at(f.x + P.hip * 0.5, turned ? f.fwd * FOOT_Z * 0.75 : 0);   // 3/4: the stride steps on the slant
    const fy = P.kneel && side < 0 ? 0 : (front ? f.fwd * 0.5 : -f.fwd * 0.6) - f.lift;
    if (robe) {
      // just the boot toes under the hem
      b.ell(fx, fy - 0.9, 1.5, 1.0, boot);
      return;
    }
    if (P.kneel && side < 0) {
      // knee down: the shin runs toward the camera and the boot sole shows
      b.limb(fx, legTop + 1, fx - 0.3, -2.2, 1.45, legMat);
      b.ell(fx - 0.3, -1.1, 1.5, 1.2, boot);
      b.rect(fx - 1.5, -0.6, 3, 0.5, dark, 2);
      return;
    }
    const top = legTop, bot = fy - 2.2;
    b.cyl(fx - 1.45, top, 2.9, bot - top + 0.4, legMat);
    if (heavy && job !== 0) {
      // greave and knee plate
      b.cyl(fx - 1.55, bot - 2.6, 3.1, 2.8, metal, { bias: 0.05 });
      b.line(fx - 1.3, bot - 1.3, fx + 1.3, bot - 1.3, metal2, 2, px);
    } else if (!gi) {
      b.line(fx + (side < 0 ? 0.6 : -0.6), top + 0.8, fx + (side < 0 ? 0.4 : -0.4), bot - 0.5, legMat, 1, px);   // trouser crease
    } else {
      b.cyl(fx - 1.4, bot - 2, 2.8, 2.2, wrap);                                           // shin wraps
      for (let yy = bot - 1.7; yy < bot; yy += 0.75) b.line(fx - 1.3, yy, fx + 1.3, yy + 0.3, wrap, 1, px);
    }
    // boot with cuff and heel
    b.cyl(fx - 1.6, fy - 2.6, 3.2, 2.6, heavy && job !== 0 ? metal2 : boot);
    b.rect(fx - 1.7, fy - 2.9, 3.4, 0.75, look >= 1 || adult ? trim : leather, 3);
    b.rect(fx - 1.6, fy - 0.5, 3.2, 0.5, dark, f.fwd < -0.3 ? 2 : 1);
    if (f.fwd < -0.3 && f.lift < 0.1) b.rect(fx - 1.2, fy - 1.1, 2.4, 0.5, dark, 2);     // heel and sole of the back foot
  };
  // the far (raised / forward) foot first
  // (3/4 views: the one further from the camera first)
  const depth = (f: Foot) => (front ? 1 : -1) * (f.fwd * FOOT_Z * yaw.c - f.x * yaw.s);
  const order: [Foot, -1 | 1][] = (turned ? depth(P.fl) < depth(P.fr) : P.fl.fwd > P.fr.fwd) ? [[P.fl, -1], [P.fr, 1]] : [[P.fr, 1], [P.fl, -1]];
  for (const [f, s] of order) drawLeg(f, s);

  // ---- torso
  const tw = 4.4 + (adult ? 0.3 : 0);
  if (robe) {
    const hem = P.kneel ? -0.2 : -1.2;
    const hw = 6 + (P.kneel ? 1 : 0), sw = P.sway * 0.6;
    const pts = [-tw + lx, T + 0.3, -3.4 + lx, T, 3.4 + lx, T, tw + lx, T + 0.3, 4.3 + lx * 0.5, Wt];
    // hem: wavy, swaying
    for (let i = 0; i <= 6; i++) {
      const u = i / 6, x = hw - u * hw * 2 + sw;
      pts.push(x, hem - P.flare * 0.4 + Math.sin(u * Math.PI * 3 + ph) * 0.35);
    }
    pts.push(-4.3 + lx * 0.5, Wt);
    b.poly(pts, main, (x, y) => roundLum(lx * 0.5 + sw * 0.3, hw, T, 14)(x, y) + 0.1 * Math.sin((x - sw * (y - T) / 12) * 1.6));
    // folds
    for (const fx0 of [-2.6, 0, 2.6]) b.line(fx0 * 0.8 + lx, Wt + 0.5, fx0 * 1.25 + sw, hem - 0.4, deep, 1, px);
    // hem band and trim
    for (let i = 0; i < 6; i++) {
      const u0 = i / 6, u1 = (i + 1) / 6;
      const x0 = hw - u0 * hw * 2 + sw, x1 = hw - u1 * hw * 2 + sw;
      const y0 = hem - P.flare * 0.4 + Math.sin(u0 * Math.PI * 3 + ph) * 0.35, y1 = hem - P.flare * 0.4 + Math.sin(u1 * Math.PI * 3 + ph) * 0.35;
      b.line(x0, y0 - 0.6, x1, y1 - 0.6, old ? gold : trim, 2, px * 2);
      if (look >= 1) b.line(x0, y0 - 1.6, x1, y1 - 1.6, metal, 3, px);
    }
    b.z = ZS;
    b.line(lx - 0.5, T + 1, lx * 0.5 - 0.5 + sw * 0.3, Wt + 3, old ? deep : acc, 2, px * 2);
    b.z = 0;
    // rope belt with a tassel
    b.rect(-4 + lx, Wt - 0.6, 8, 0.9, old ? gold : trim, 2);
    b.ell(-2.6 + lx, Wt - 0.1, 0.7, 0.6, old ? gold : trim);
    b.line(-2.6 + lx, Wt + 0.3, -2.9 + lx + P.sway * 0.4, Wt + 3, old ? gold : trim, 2, px);
    b.dot(-3 + lx + P.sway * 0.4, Wt + 3, old ? gold : trim, 3, Math.max(1, Math.round(k * 0.6)));
  } else {
    b.poly([-tw + lx, T + 0.4, -3.3 + lx, T, 3.3 + lx, T, tw + lx, T + 0.4, 3.9 + lx * 0.6, Wt + 0.4, -3.9 + lx * 0.6, Wt + 0.4],
      torsoMat, roundLum(lx, tw, T, 8));
    // tunic skirt below the belt
    if (!heavy || job === 0) {
      b.poly([-4 + lx * 0.6, Wt, 4 + lx * 0.6, Wt, 4.4 + P.sway * 0.2, Wt + 1.8, -4.4 + P.sway * 0.2, Wt + 1.8], gi ? main : torsoMat === leather ? deep : main, roundLum(0, 4.4, Wt, 3));
      for (const fx0 of [-2, 0.5, 3]) b.line(fx0 + lx * 0.6, Wt + 0.4, fx0 + P.sway * 0.3, Wt + 1.6, deep, 1, px);
    }
    b.z = ZS;
    if (front) {
      // collar opening and a placket down the chest
      b.poly([-1.5 + lx, T - 0.1, 1.5 + lx, T - 0.1, lx, T + 2], skin, 0.5);
      if (!heavy || job === 0) b.line(lx, T + 2, lx * 0.6, Wt - 0.6, torsoMat, 1, px);
    } else {
      // seams: spine and shoulder blades
      b.line(lx, T + 1.4, lx * 0.6, Wt - 0.6, torsoMat, 1, px);
      b.line(-2.6 + lx, T + 1.6, -1.1 + lx, T + 3.4, torsoMat, 1, px);
      b.line(2.6 + lx, T + 1.6, 1.1 + lx, T + 3.4, torsoMat, 1, px);
    }
    // armour texture from the armour row's forge style
    if (heavy || style === 'chain' || style === 'scale') {
      if (plated) {
        // a backplate panel down the spine (the job colour stays on the flanks), lames at the waist
        b.poly([-2.4 + lx, T + 0.9, 2.4 + lx, T + 0.9, 2.1 + lx * 0.7, Wt - 1, -2.1 + lx * 0.7, Wt - 1], metal, roundLum(lx, 2.4, T, 7));
        b.line(lx, T + 1.2, lx * 0.7, Wt - 1.2, metal, 4, px);                               // spine ridge
        for (const yy of [Wt - 2.8, Wt - 1.9]) b.line(-2.1 + lx * 0.7, yy, 2.1 + lx * 0.7, yy, metal2, 1, px);   // lames
        if (look >= 2) for (const x of [-1.7, 1.7]) b.dot(x + lx, T + 1.5, trim, 4, 1);
      } else if (style === 'chain' || style === 'scale') {
        b.z = 0;
        const chain = style === 'chain';
        b.tex(-5, T, 10, Wt - T + 2, torsoMat, (gx, gy, s) => chain ? ((gx + gy) & 1 ? Math.max(1, s - 1) : s) : (gy % 3 === 0 ? Math.max(1, s - 1) : (gx + (gy / 3 | 0)) % 4 === 0 ? Math.min(4, s + 1) : s));
      } else if (style === 'padded' || job === 0) {
        b.z = 0;
        b.tex(-5, T + 1, 10, Wt - T, torsoMat, (gx, gy, s) => ((gx + gy) % (3 * k) === 0 || (gx - gy) % (3 * k) === 0) ? Math.max(1, s - 1) : s);
      }
    }
    b.z = ZS;
    if (job === 1) b.rect(-0.5 + lx, T, 1, Wt - T, gold, 2);                                // Knight's gold stripe
    if (job === 2) { b.line(-3 + lx, T + 0.6, 3 + lx * 0.6, Wt - 0.5, leather, 3, px * 2); b.line(-3 + lx, T + 0.6, 3 + lx * 0.6, Wt - 0.5, deep, 1, px); }   // baldric
    // belt with a side buckle (3/4 back view) and a pouch
    b.z = 0;
    if (!robe) {
      const bm = L.sash ? acc : leather;
      b.rect(-4 + lx * 0.6, Wt - 0.7, 8, 1.1, bm, 2);
      b.rect(-4 + lx * 0.6, Wt - 0.7, 8, 0.5 * px * k, bm, 3);
      const bk = front ? -0.65 : 2.3;   // buckle: centred on the front, at the side seen from behind
      if (front) b.z = ZC;
      b.rect(bk + lx * 0.6, Wt - 0.8, 1.3, 1.3, look >= 3 || adult ? gold : trim, 3);
      b.dot(bk + 0.5 + lx * 0.6, Wt - 0.3, dark, 1, 1);
      b.z = 0;
      if (front) { if (L.sash) { b.ell(3 + lx * 0.6, Wt - 0.2, 0.9, 0.8, acc); b.limb(3 + lx * 0.6, Wt + 0.3, 3.6 - P.sway * 0.6, Wt + 3, 0.5, acc); } }
      else if (!L.sash) { b.ell(-3.3 + lx * 0.6, Wt + 0.7, 1, 0.9, leather); b.line(-4.1 + lx * 0.6, Wt + 0.3, -2.5 + lx * 0.6, Wt + 0.3, leather, 1, px); }
      else {
        // sash knot with a tail
        b.ell(-3 + lx * 0.6, Wt - 0.2, 0.9, 0.8, acc);
        b.limb(-3 + lx * 0.6, Wt + 0.3, -3.6 + P.sway * 0.6, Wt + 3, 0.5, acc);
      }
    }
    // tassets over the hips (plate) / chain skirt
    if (heavy && job !== 0) {
      if (plated) for (const s of [-1, 1]) b.poly([s * 0.4 + lx * 0.6, Wt + 0.3, s * 4 + lx * 0.6, Wt + 0.3, s * 4.3, Wt + 2.3, s * 0.6, Wt + 2.1], metal, (x) => 0.5 - x * 0.06);
      else { b.cyl(-4 + lx * 0.6, Wt + 0.3, 8, 1.8, metal); b.tex(-4.5, Wt, 9, 3, metal, (gx, gy, s) => ((gx + gy) & 1 ? Math.max(1, s - 1) : s)); }
    }
  }

  if (suit) wearSuit();

  // ---- near arms
  if (!P.farL) arm(-1);
  if (!P.farR) arm(1);

  // ---- pauldrons
  if (suit || L.pauldrons || look >= 2 || old && job < 2) {
    const r = robe && !suit ? 1.9 : look >= 2 ? 2.6 : 2.3;
    for (const s of [-1, 1]) {
      const cx = s * 4.7 + lx, cy = T + 0.7;
      if (suit?.spikes) b.poly([cx - s * 0.6, cy - r * 0.5, cx + s * r * 0.8, cy - r * 0.1, cx + s * (r + 0.7), cy - r - 0.7], pad, 0.8);
      b.ell(cx + s * 0.3, cy + 1.2, r * 0.85, r * 0.55, pad2);
      b.ell(cx, cy, r, r * 0.78, pad);
      b.dot(cx + s * 0.8, cy - 0.4, trim, 4, 1);
      if (look >= 3) b.line(cx - r * 0.8, cy + r * 0.5, cx + r * 0.8, cy + r * 0.5, trim, 3, px);
      if (look >= 6) b.dot(cx, cy - 0.2, gold, 4, Math.max(1, Math.round(k * 0.6)));
    }
  }

  // ---- adult mantle
  if (adult && !hasCape && !suit) {
    b.poly([-5 + lx, T - 0.4, 5 + lx, T - 0.4, 5.8 + P.sway * 0.4, T + 4.4, -5.8 + P.sway * 0.4, T + 4.4], acc, (x, y) => 0.55 - x * 0.06 - (y - T) * 0.02 + 0.12 * Math.sin(x * 1.7 + ph));
    b.line(-5.8 + P.sway * 0.4, T + 4.2, 5.8 + P.sway * 0.4, T + 4.2, trim, 3, px);
  }

  // ---- cape / generated cloak
  if (hasCape && front) {
    // seen from the front: the cape is behind (behindFront); the collar and clasps sit on the shoulders
    const body = cl ? b.mat(cl.body) : capeMat, lining = cl ? b.mat(cl.lining) : job === 0 ? acc : trim;
    for (const s of [-1, 1]) b.poly([s * 4.6 + lx, T - 0.6, s * 2.2 + lx, T - 0.4, s * 3.4 + lx, T + 1.4, s * 5.2 + lx, T + 1.8], cl ? lining : body, 0.5);
    b.z = ZC * 0.6;
    for (const s of [-1, 1]) b.dot(s * 2.4 + lx - (s > 0 ? px : 0), T + 0.2, gold, 4, Math.max(1, Math.round(k * 0.6)));
    b.z = ZC;
    if (look >= 1 && job !== 2 && !robe && !suit) emblem(lx, T + 3, torsoMat);
    b.z = 0;
  } else if (hasCape) {
    b.z = ZK;   // over the back: seen from behind turned, it swings to the near side
    const body = cl ? b.mat(cl.body) : capeMat, lining = cl ? b.mat(cl.lining) : job === 0 ? acc : trim;
    const w = cl ? (cl.wide ? 6 : job === 2 ? 4.2 : 5.2) : 5.2;
    const bot = Math.min(P.kneel ? -0.4 : -2, cl ? T + cl.len + (job === 2 ? 0 : 1) + (P.kneel ? 2 : 0) : T + 10.5 + (adult ? 1 : 0) + (P.kneel ? 2.5 : 0));
    const sw = P.sway, fl = P.flare;
    const pts = [-4.2 + lx, T - 0.2, 4.2 + lx, T - 0.2];
    const hemPts: number[] = [];
    for (let i = 0; i <= 6; i++) {
      const u = i / 6, x = w - u * w * 2 + sw + lx * 0.3;
      const y = bot - fl * (0.4 + 0.6 * Math.abs(u - 0.5)) + Math.sin(u * Math.PI * 3 + ph) * 0.4;
      hemPts.push(x, y);
    }
    // lining peeks under a lifted hem
    if (fl > 0) b.poly([-w + sw, bot - fl - 1.5, w + sw, bot - fl - 1.5, w + sw + 0.3, bot - fl * 0.2, -w + sw - 0.3, bot - fl * 0.2], lining, 0.25);
    b.poly([...pts, ...hemPts], body, (x, y) => 0.6 - x * 0.05 - (y - T) * 0.015 + 0.17 * Math.sin((x - sw * (y - T) / 10) * 1.7 + ph * 0.5));
    // fold valleys
    for (const f0 of [-2.4, 0.1, 2.5]) b.line(f0 * 0.7 + lx, T + 1.5, f0 + sw * 0.9 + lx * 0.3, bot - 0.8, body, 1, px);
    // hem band
    for (let i = 0; i < 6; i++) {
      const hm = cl ? (cl.hem ? lining : body) : lining;
      b.line(hemPts[i * 2], hemPts[i * 2 + 1] - 0.5, hemPts[i * 2 + 2], hemPts[i * 2 + 3] - 0.5, hm, cl && !cl.hem ? 1 : 2, px * 2);
    }
    if (cl?.stripe) b.line(lx * 0.5, T + 1.5, sw + lx * 0.3, bot - 1, lining, 2, px * 2);
    // collar and clasps
    b.rect(-4.2 + lx, T - 0.5, 8.4, 0.9, cl ? lining : look >= 1 ? trim : body, 3);
    for (const s of [-1, 1]) b.dot(s * 3.6 + lx - (s > 0 ? px : 0), T, gold, 4, Math.max(1, Math.round(k * 0.6)));
    // emblem in the armour's trim on the cape
    if (look >= 1 && job !== 2) emblem(lx * 0.6 + sw * 0.3, T + 3.6, body);
    b.z = 0;
  } else if (look >= 1 && job !== 2 && !robe && !suit) { b.z = ZS; emblem(lx, T + 3, torsoMat); b.z = 0; }
  // tabard over a plate back at the top ranks (no cape)
  if (look >= 4 && !hasCape && !robe && !adult && !suit) {
    b.z = ZS;
    b.poly([-2.6 + lx, T + 0.6, 2.6 + lx, T + 0.6, 2.8 + P.sway * 0.4, Wt + 2.6, -2.8 + P.sway * 0.4, Wt + 2.6], trim, (x, y) => 0.55 - x * 0.07 - (y - T) * 0.015, { rim: true });
    b.line(-2.8 + P.sway * 0.4, Wt + 2.4, 2.8 + P.sway * 0.4, Wt + 2.4, gold, 3, px);
    emblem(lx, T + 3.2, trim);
    b.z = 0;
  }

  // ---- scarf
  if (L.scarf && front) {
    // wound round the neck, the ends hanging down the chest on the hero's right (screen-left)
    b.ell(lx, T - 0.3, 4, 1.6, acc);
    b.line(-3 + lx, T - 0.6, 3 + lx, T - 0.6, acc, 3, px);
    b.z = ZC;
    b.limb(-1.6 + lx, T + 0.6, -2 + lx + P.sway * 0.3, T + 4.6, 0.65, acc);
    b.limb(-0.6 + lx, T + 0.6, -0.4 + lx + P.sway * 0.4, T + 3.8, 0.55, acc);
    b.z = 0;
  } else if (L.scarf) {
    const sx = 2.6 + lx, sy = T + 0.3;
    b.z = -1.5;
    b.limb(sx, sy, sx + 2.4 + P.hair * 0.8, sy + 1.6 - P.hairUp * 0.6, 0.75, acc);
    b.limb(sx + 2.4 + P.hair * 0.8, sy + 1.6 - P.hairUp * 0.6, sx + 4.6 + P.hair * 1.4, sy + 1.2 + Math.sin(ph * 2) * 0.6 - P.hairUp, 0.6, acc);
    b.limb(sx + 0.4, sy + 0.4, sx + 1.6 + P.hair * 0.6, sy + 3.6, 0.55, acc);
    b.ell(lx, T - 0.4, 4, 1.5, acc);
    b.line(-3 + lx, T - 0.4, 3 + lx, T - 0.4, acc, 3, px);
    b.ell(sx, sy, 0.95, 0.85, acc);
    b.z = 0;
  }

  if (!dress.helm) armorClasp(lx, T + 3.8);

  // ---- neck and head
  const hx = lx + P.hdx, hy = T - 4 + P.hdy + (P.breath === 1 ? -0.5 : 0);
  b.cyl(lx - 1, T - 1.6, 2, 2, skin);
  if (front) {
    const hood = L.head === 'hood';
    if (dress.girl && !hood) girlLocks(hx, hy, 0);
    headFront(hx, hy);
    if (dress.girl && hood) girlLocks(hx, hy, 1.5);
  } else head(hx, hy);
  if (adult && L.head !== 'santa') {
    // a crest gem on the headgear marks the grown-up form
    b.dot(hx, hy - 5, gold, 4, Math.max(1, Math.round(k * 0.8)));
    b.dot(hx, hy - 5.5, trim, 4, 1);
  }
  return sprite(b);

  // ================================================================ parts

  function armorClasp(x: number, y: number) {
    if (inlay === null) return;
    b.ell(x, y, 1.5, 1.2, inlay);
    b.rect(x - 0.75, y - 0.5, 1.5, 1, inlay, 3);
  }

  function emblem(cx: number, cy: number, under: number) {
    const m = trim, t = px * 2;
    void under;
    if (dress.motif === 1) b.rect(cx - 0.5, cy - 1.6, 1, 4, m, 3);
    else if (dress.motif === 2) { b.line(cx - 2, cy - 0.6, cx, cy + 0.9, m, 3, t); b.line(cx, cy + 0.9, cx + 2, cy - 0.6, m, 2, t); }
    else if (dress.motif === 3) { b.rect(cx - 0.5, cy - 1.5, 1, 3.5, m, 3); b.rect(cx - 1.6, cy - 0.6, 3.2, 1, m, 3); }
    else if (dress.motif === 4) for (const [ex, ey] of [[-1.2, -0.8], [0.8, -0.8], [-1.2, 1], [0.8, 1]]) b.dot(cx + ex, cy + ey, m, 4, Math.max(1, Math.round(k * 0.6)));
    else b.ell(cx, cy, 1.1, 1.1, m);
  }

  /** The girls' long hair from the front: a lock over each shoulder, `inn` closer in (out of a hood's opening). */
  function girlLocks(hx: number, hy: number, inn: number) {
    const z0 = b.z, sw = P.hair * 0.25, y0 = inn ? 3 : -1;
    if (turned) b.z = 1.4;
    for (const s of [-1, 1]) {
      const x = (d: number) => hx + s * (d - inn);
      b.poly([x(3), hy + y0, x(4.5), hy + y0, x(4.9) + sw, hy + 5.6, x(4.1) + sw, hy + 8, x(3) + sw, hy + 5.4], hair, s < 0 ? 0.55 : 0.32);
      b.line(x(3.8), hy + y0 + 1.5, x(4) + sw, hy + 6.4, hair, 1, px);
    }
    b.z = z0;
  }

  function hairMass(hx: number, hy: number, kind: Hair) {
    // nape fall (long hair / ponytail) behind the head, over the cape
    const z0 = b.z;
    b.z = -2.4;
    if (kind === 'long') {
      const sw = P.hair * 0.7, up = P.hairUp * 0.6, long = dress.girl ? 9 : 7.2;
      const pts = [hx - 3.7, hy, hx + 3.7, hy];
      for (let i = 0; i <= 5; i++) { const u = i / 5; pts.push(hx + 3.3 - u * 6.6 + sw, hy + long - up - (i % 2) * 0.9); }
      b.poly(pts, hair, (x, y) => 0.55 - (x - hx) * 0.08 - (y - hy) * 0.02 + 0.12 * Math.sin((x - hx) * 2.4));
      for (const s of [-1.6, 0.2, 1.8]) b.line(hx + s, hy + 1, hx + s * 1.1 + sw, hy + long - 0.8 - up, hair, 1, px);
    } else if (kind === 'pony') {
      const sw = P.hair, up = P.hairUp;
      b.limb(hx + 0.6, hy + 1.5, hx + 1.2 + sw * 0.6, hy + 4.5 - up * 0.5, 1.2, hair);
      b.limb(hx + 1.2 + sw * 0.6, hy + 4.5 - up * 0.5, hx + 1.6 + sw * 1.3, hy + 7 - up, 0.75, hair);
      b.dot(hx + 0.4, hy + 1.6, acc, 3, Math.max(1, Math.round(k * 0.7)));
    }
    b.z = z0;
  }

  function hairCap(hx: number, hy: number, kind: Hair, cover = false) {
    // 3/4 back view: skin head, ear and cheek on the left, hair over the rest
    b.ell(hx - 0.2, hy + 0.2, 3.9, 3.9, skin, { bias: 0.08 });
    if (kind === 'none' && cover) return;
    // back3 (turned further left): the hair cap slides back and the cheek forward, out to the silhouette
    if (turned) b.z = -0.9;
    b.ell(hx + 0.55, hy - 0.6, 3.9, 3.8, hair);
    b.z = 0;
    // ear, then the cheek line and an eyelash at the silhouette (3/4 back view)
    b.ell(hx - 3.75, hy + 0.9, 0.7, 1.05, skin, { bias: 0.1 });
    b.dot(hx - 3.75, hy + 0.9, skin, 1, 1);
    if (turned) b.z = 1.6;
    b.line(hx - 3.3, hy + 2.2, hx - 2.2, hy + 3.4, skin, 2, px);
    b.dot(hx - 3.6, hy - 0.4, hair, 0, 1);
    b.z = 0;
    // nape tufts
    for (const [x0, w] of [[-2.6, 1.2], [-0.8, 1.3], [1.1, 1.3], [2.8, 1]] as const) b.poly([hx + x0 - w, hy + 2.6, hx + x0 + w, hy + 2.6, hx + x0 + 0.2, hy + 4.1], hair, 0.2);
    // strands and sheen
    b.line(hx - 1.6, hy - 1.4, hx - 2.4, hy + 2.8, hair, 1, px);
    b.line(hx + 0.9, hy - 2, hx + 0.9, hy + 3.2, hair, 1, px);
    b.line(hx + 2.8, hy - 1.2, hx + 3.2, hy + 2.2, hair, 1, px);
    for (let a = 3.6; a < 4.6; a += 0.12) b.dot(hx + 0.2 + Math.cos(a) * 2.6, hy - 0.6 + Math.sin(a) * 2.4, hair, 4, 1);
    if (kind === 'spiky') {
      const sw = P.hair * 0.4, up = P.hairUp * 0.5;
      const spike = (x0: number, y0: number, x1: number, y1: number, tx: number, ty: number, l: number) => {
        b.poly([hx + x0, hy + y0, hx + tx + sw, hy + ty - up, hx + x1, hy + y1], hair, (x, y) => l + 0.12 - (x - hx - x0) * 0.05 - (y - hy - y0) * 0.03);
        b.line(hx + (x0 + x1) / 2, hy + (y0 + y1) / 2, hx + tx * 0.7 + (x0 + x1) * 0.15 + sw, hy + ty * 0.75 + (y0 + y1) * 0.125 - up, hair, 1, px);
      };
      spike(-3.6, -1.2, -1.6, -3.4, -3.4, -5.6, 0.6);
      spike(-2, -3.2, 0.6, -3.9, -0.6, -7, 0.6);
      spike(0.2, -3.8, 2.8, -3, 2.6, -6.6, 0.45);
      spike(2.4, -3.1, 4, -0.8, 5.2, -4, 0.3);
      spike(3.4, -0.6, 3.8, 1.8, 5.6, 0.2, 0.15);
    }
  }

  /** A band around the head at y with a knot and two tails at the back right. */
  function band(hx: number, hy: number, y: number, m: number, tails: boolean) {
    b.poly([hx - 4.05, hy + y - 0.2, hx - 1, hy + y - 0.75, hx + 2, hy + y - 0.7, hx + 4.3, hy + y - 0.2, hx + 4.3, hy + y + 0.55, hx + 2, hy + y + 0.1, hx - 1, hy + y + 0.05, hx - 4.05, hy + y + 0.6], m, (x) => 0.62 - (x - hx) * 0.07);
    b.line(hx - 3.8, hy + y - 0.35, hx + 4.1, hy + y - 0.35, m, 3, px);
    if (!tails) return;
    const sw = P.hair, up = P.hairUp;
    b.ell(hx + 3.3, hy + y + 0.5, 0.8, 0.7, m);
    b.limb(hx + 3.5, hy + y + 0.8, hx + 5.8 + sw, hy + y + 2.6 - up, 0.5, m);
    b.limb(hx + 3.3, hy + y + 0.9, hx + 4.8 + sw * 0.7, hy + y + 4 - up, 0.45, m);
  }

  function helmet(hx: number, hy: number, m: number) {
    b.ell(hx, hy - 0.3, 4.5, 4.3, m);
    // neck guard in lames
    b.poly([hx - 4.1, hy + 1, hx + 4.1, hy + 1, hx + 4.5, hy + 3.7, hx - 4.5, hy + 3.7], metal2, roundLum(hx, 4.5, hy, 4));
    b.line(hx - 4.2, hy + 2.3, hx + 4.2, hy + 2.3, metal2, 1, px);
    // brow band with rivets
    b.rect(hx - 4.3, hy + 0.4, 8.6, 0.9, look >= 1 ? trim : m, 2);
    for (let x = -3; x <= 3; x += 2) b.dot(hx + x, hy + 0.6, look >= 1 ? trim : m, 4, 1);
    // ridge and a dark seam where the bowl meets the neck guard
    b.line(hx, hy - 4.5, hx, hy + 0.2, m, 4, px);
    b.line(hx - 4.3, hy + 1.35, hx + 4.3, hy + 1.35, dark, 2, px);
    if (look >= 3) b.line(hx - 0.5, hy - 4.2, hx - 0.5, hy, trim, 3, px);
    if (look >= 5) b.dot(hx, hy - 1.6, gold, 4, Math.max(1, Math.round(k * 0.8)));
  }

  /**
   * Santa hat (Christmas Day): red cloth over the crown, folded over to side d with a white bobble
   * on the end, and a fluffy white band. d: +1 falls to screen-right, -1 to screen-left.
   */
  function santaHat(hx: number, hy: number, d: number) {
    const sw = P.hair * 0.6, up = P.hairUp * 0.5;
    const tx = hx + d * 6 + sw, ty = hy - 2.6 - up;
    b.poly([hx - d * 4, hy - 2, hx - d * 3.4, hy - 5, hx - d * 1.2, hy - 7.6, hx + d * 1.8, hy - 8, hx + d * 4.6, hy - 6.4, tx + d * 0.7, ty, tx - d * 0.9, ty, hx + d * 3.9, hy - 4, hx + d * 4, hy - 2], crimson, (x, y) => 0.6 - (x - hx) * 0.06 - (y - hy + 5) * 0.03);
    b.line(hx + d * 0.6, hy - 6.6, hx + d * 3.6, hy - 4.6, crimson, 1, px);   // the fold
    b.ell(tx, ty + 0.6, 1.4, 1.4, white, { bias: 0.15 });
    b.ell(hx, hy - 2.1, 4.7, 1.25, white, { bias: 0.15 });
  }

  function head(hx: number, hy: number) {
    const hk = hairKind;
    const sw = P.hair, up = P.hairUp;
    if (dress.girl && L.head !== 'hood') hairMass(hx, hy, 'long');   // falls from under any headgear
    switch (L.head) {
      case 'hair': {
        hairCap(hx, hy, hk === 'none' ? 'spiky' : hk);
        // the job's red headband; from rank 3 a metal circlet sits above it on the crown
        band(hx, hy, -0.9, acc, true);
        if (look >= 3) {
          b.line(hx - 3.2, hy - 2.6, hx + 3.6, hy - 2.9, metal, 3, px * 2);
          b.dot(hx + 0.2, hy - 3.1, look >= 5 ? crimson : trim, 4, Math.max(1, Math.round(k * 0.6)));
        }
        break;
      }
      case 'hood': {
        // hood with a capelet over the shoulders, a seam and a soft peak
        b.poly([hx - 4.6, hy + 2.2, hx + 4.6, hy + 2.2, hx + 5.4 + P.sway * 0.3, hy + 5.4, hx - 5.4 + P.sway * 0.3, hy + 5.4], main, (x, y) => roundLum(hx, 5.4, hy + 2, 4)(x, y) + 0.1 * Math.sin((x - hx) * 2 + ph));
        b.line(hx - 5.3 + P.sway * 0.3, hy + 5.1, hx + 5.3 + P.sway * 0.3, hy + 5.1, job === 2 ? deep : acc, 2, px * 2);
        b.ell(hx, hy, 4.6, 4.4, main);
        b.ell(hx - 0.4, hy - 1, 3.2, 2.8, main, { rim: false, bias: 0.18 });
        b.poly([hx - 1.6, hy - 3.2, hx + 1.8, hy - 3.4, hx + 1.2 + sw * 0.3, hy - 6 - up * 0.3], main, 0.45);
        b.line(hx + 0.2, hy - 4.2, hx + 0.1, hy + 3.6, deep, 1, px);
        b.line(hx - 3.2, hy + 2.8, hx + 3.2, hy + 2.8, deep, 1, px);
        if (job !== 2) b.line(hx - 3.4, hy + 3.4, hx + 3.4, hy + 3.4, acc, 2, px * 2);
        if (look >= 3) b.dot(hx, hy - 4.6, trim, 4, Math.max(1, Math.round(k * 0.6)));
        break;
      }
      case 'hat': {
        hairCap(hx, hy, 'short');
        b.ell(hx, hy - 1.5, 6.6, 1.9, deep);
        b.ell(hx, hy - 1.2, 6.2, 1.2, deep, { rim: false, bias: -0.25 });
        const tip = hx + 4 + sw * 0.6, ty = hy - 10.3 - up * 0.3;
        b.poly([hx - 3.6, hy - 2, hx + 3.6, hy - 2, hx + 2.2, hy - 7, tip, ty, hx - 0.2, hy - 7.6], main, (x, y) => 0.6 - (x - hx) * 0.1 + (y - hy) * 0.005);
        b.line(hx - 1.2, hy - 2.5, hx + 0.4, hy - 7.2, deep, 1, px);
        b.line(hx + 1.6, hy - 2.6, hx + 2.2, hy - 6.6, deep, 1, px);
        b.rect(hx - 3.5, hy - 3.1, 7, 1, old ? gold : trim, 2);
        b.rect(hx + 1.2, hy - 3.2, 1.2, 1.2, gold, 4);
        if (look >= 3) b.dot(tip - 0.4, ty + 0.4, trim, 4, Math.max(1, Math.round(k * 0.6)));
        break;
      }
      case 'plume': {
        helmet(hx, hy, metal);
        // plume streaming back from the crest
        // a horsehair crest along the top of the helm that falls down its back and sways
        const pm = look >= 4 ? trim : acc;
        b.poly([hx - 1.1, hy - 4.4, hx - 0.4, hy - 6, hx + 1, hy - 6.1, hx + 1.4, hy - 4.2], pm, 0.75);
        const pts = [hx - 1.2, hy - 4.6, hx + 1.3, hy - 4.6];
        for (let i = 0; i <= 4; i++) { const u = i / 4; pts.push(hx + 1.4 + sw * u * 1.2 + u * 0.6, hy - 4.4 + u * 9.4 - up * u); }
        pts.push(hx + 0.2 + sw * 1.1, hy + 5.6 - up, hx - 0.9 + sw * 0.6, hy + 2.5 - up * 0.5);
        b.poly(pts, pm, (x, y) => 0.75 - (x - hx) * 0.12 - (y - hy + 4) * 0.035);
        for (const o of [-0.4, 0.4]) b.line(hx + o, hy - 4.4, hx + o + 0.4 + sw * 1.1, hy + 4.6 - up, pm, 1, px);
        break;
      }
      case 'horned': {
        if (hk === 'long' || hk === 'spiky' || hk === 'pony') hairMass(hx, hy, hk === 'spiky' ? 'long' : hk);
        const hm = heavy || gi ? metal : main;
        helmet(hx, hy, hm);
        for (const s of [-1, 1]) {
          b.poly([hx + s * 3.2, hy - 0.4, hx + s * 4.6, hy - 1.4, hx + s * 6.2, hy - 4.2, hx + s * 6.4, hy - 6.6, hx + s * 5.2, hy - 4.4, hx + s * 3.8, hy - 2.6],
            trim, (x) => 0.75 - (x - hx) * 0.08);
          b.line(hx + s * 4.2, hy - 1.6, hx + s * 5.8, hy - 5, trim, 4, px);
        }
        break;
      }
      case 'dragon': {
        if (hk === 'pony' || hk === 'long') hairMass(hx, hy, hk);
        helmet(hx, hy, main);
        for (let i = 0; i < 3; i++) b.poly([hx - 0.6, hy - 4.2 + i * 1.6, hx + 0.6, hy - 4.2 + i * 1.6, hx + 0.4 + sw * 0.2, hy - 6 + i * 1.6], trim, 0.6);
        for (const s of [-1, 1]) b.poly([hx + s * 3.8, hy - 1.4, hx + s * 7.2 + sw * 0.4, hy - 3.6 - up * 0.3, hx + s * 6.4 + sw * 0.3, hy - 1.6, hx + s * 7 + sw * 0.4, hy - 0.6, hx + s * 4, hy + 0.4], acc, (x) => 0.65 - (x - hx) * 0.07);
        break;
      }
      case 'bandana': {
        hairCap(hx, hy, hk === 'none' ? 'short' : hk);
        band(hx, hy, -1, acc, true);
        break;
      }
      case 'feather': {
        hairMass(hx, hy, hk);
        hairCap(hx, hy, hk === 'none' ? 'short' : hk);
        b.ell(hx + 0.3, hy - 2.6, 5.6, 1.7, main);
        b.ell(hx + 0.2, hy - 3.8, 3.5, 2.1, main, { bias: 0.05 });
        b.line(hx - 3.2, hy - 3, hx + 3.6, hy - 3, deep, 2, px * 2);
        const fx = hx + 2.2, fy = hy - 4;
        b.limb(fx, fy, fx + 2.4 + sw * 0.5, fy - 3.4 - up * 0.4, 0.75, acc);
        b.limb(fx + 2.4 + sw * 0.5, fy - 3.4 - up * 0.4, fx + 4.6 + sw, fy - 5.6 - up * 0.6, 0.45, acc);
        b.line(fx + 0.4, fy - 0.4, fx + 4.4 + sw, fy - 5.4 - up * 0.6, acc, 4, px);
        break;
      }
      case 'straw':
      case 'wide': {
        hairMass(hx, hy, hk);
        hairCap(hx, hy, hk === 'none' ? 'short' : hk);
        const hm = L.head === 'wide' ? acc : main;
        b.ell(hx, hy - 2, 7.2, 1.9, hm);
        b.ell(hx, hy - 1.6, 6.8, 1.2, hm, { rim: false, bias: -0.22 });
        b.ell(hx, hy - 3.6, 3.3, 2.1, hm, { bias: 0.08 });
        b.rect(hx - 3.2, hy - 2.8, 6.4, 0.8, L.head === 'wide' ? trim : acc, 2);
        if (L.head === 'straw') b.tex(hx - 7.5, hy - 6, 15, 6, hm, (gx, gy, s) => (gx * 3 + gy) % (4 * k) === 0 ? Math.max(1, s - 1) : s);
        else { b.limb(hx + 3, hy - 2.2, hx + 4.6 + sw, hy + 1.4 - up, 0.4, trim); }
        break;
      }
      case 'turban': {
        hairCap(hx, hy, 'none', true);
        b.ell(hx, hy - 0.2, 4.7, 4.5, acc);
        b.ell(hx, hy - 2.2, 4.1, 2.5, acc, { bias: 0.15 });
        for (let i = 0; i < 4; i++) b.line(hx - 4.2, hy - 3 + i * 1.5, hx + 4.2, hy - 1.6 + i * 1.5, acc, 1, px);
        b.limb(hx + 2.6, hy + 2.6, hx + 3.6 + sw, hy + 6.4 - up, 0.75, acc);
        b.dot(hx, hy - 3.4, trim, 4, Math.max(1, Math.round(k * 0.8)));
        break;
      }
      case 'mask': {
        b.ell(hx, hy, 4.35, 4.25, main);
        b.ell(hx - 0.4, hy - 1, 3, 2.6, main, { rim: false, bias: 0.16 });
        b.line(hx + 0.2, hy - 4, hx + 0.1, hy + 3.6, deep, 1, px);
        b.rect(hx - 4.2, hy - 0.2, 8.4, 1.1, acc, 2);
        b.ell(hx + 3.2, hy + 0.4, 0.8, 0.7, acc);
        b.limb(hx + 3.4, hy + 0.8, hx + 6.2 + sw * 1.2, hy + 2.6 + Math.sin(ph * 2) * 0.5 - up, 0.5, acc);
        b.limb(hx + 3.2, hy + 0.9, hx + 5.4 + sw, hy + 4.2 - up, 0.45, acc);
        break;
      }
      case 'circlet': {
        hairMass(hx, hy, hk === 'none' ? 'long' : hk);
        hairCap(hx, hy, hk === 'none' ? 'long' : hk);
        b.line(hx - 4, hy - 1, hx + 4.2, hy - 1.4, trim, 3, px * 2);
        b.dot(hx + 0.2, hy - 1.5, look >= 5 ? crimson : trim, 4, Math.max(1, Math.round(k * 0.7)));
        break;
      }
      case 'crown': {
        hairMass(hx, hy, hk === 'none' ? 'long' : hk);
        hairCap(hx, hy, hk === 'none' ? 'long' : hk);
        b.rect(hx - 3.8, hy - 2.4, 7.6, 1.1, trim, 3);
        for (const x of [-3, -1, 1, 3]) b.poly([hx + x - 0.6, hy - 2.3, hx + x + 0.6, hy - 2.3, hx + x, hy - 4.2], trim, 0.7);
        b.dot(hx, hy - 2, crimson, 4, Math.max(1, Math.round(k * 0.6)));
        break;
      }
      case 'santa':
        hairCap(hx, hy, hk === 'none' || hk === 'spiky' ? 'short' : hk);   // no spikes through the cloth
        if (dress.girl || hk === 'pony' || hk === 'long') hairMass(hx, hy, dress.girl ? 'long' : hk);
        santaHat(hx, hy, -1);
        break;
      default:
        hairMass(hx, hy, hk);
        hairCap(hx, hy, hk);
    }
    // pony / long hair falls over the cape after the cap for open heads
    if ((L.head === 'hair' || L.head === 'bandana') && (dress.girl || hk === 'pony' || hk === 'long')) hairMass(hx, hy, dress.girl ? 'long' : hk);
  }


  // ================================================================ GB-135 front and side views

  /** Work in screen pixels so a turn only narrows the far eye, keeping the glints crisp. */
  function face(cx: number, ey: number, gap: number, mouth = true, one = false) {
    const z0 = b.z;
    if (turned) b.z = ZF;
    const dx = px / b.yc;
    const h = Math.max(3, Math.round(k * 1.5));
    for (const side of one ? [1] : [-1, 1]) {
      const far = turned && side > 0;
      const w = far ? Math.max(2, k - 1) : Math.round(k * 1.25);
      const left = cx + side * gap / 2 - w * dx / 2;
      const top = ey - h * px / 2;
      const ink = (x: number, y: number, width: number, height: number, tone = 1) =>
        b.rect(left + x * dx, top + y * px, width * dx, height * px, features, tone);
      if (P.blink) {
        ink(0, Math.floor(h / 2), w, 1);
      } else {
        // Clip the four corners, then light the iris from the upper left.
        const inset = w >= 4 ? 1 : 0;
        ink(inset, 0, w - 2 * inset, h);
        ink(0, 1, w, h - 2);
        if (w >= 3 && h >= 4) {
          if (h >= 5) ink(1, h - 2, w - 2, 1, 2);
          const shine = w >= 5 ? 2 : 1;
          b.rect(left + dx, top + px, shine * dx, shine * px, white, 4);
        }
      }
      if (dress.girl) ink(side < 0 ? -1 : w, P.blink ? Math.floor(h / 2) - 1 : 1, 1, 1);
      if (mouth && !far) {
        const blush = Math.max(2, k);
        ink(one || side < 0 ? -1 : w - blush + 1, h, blush, k >= 4 ? 2 : 1, 3);
      }
    }
    if (mouth) {
      const y = ey + px * Math.floor(h / 2);
      const width = one ? 1 : 2;
      b.rect(cx - width * dx / 2, y + px, width * dx, px, features, 4);
      if (!one && k >= 3) for (const side of [-1, 1]) b.rect(cx + (side * 1.5 - 0.5) * dx, y, dx, px, features, 4);
    }
    b.z = z0;
  }

  /** Front view, drawn first: the cape and long hair behind the body, and anything streaming back from the head. */
  function behindFront() {
    const hk = hairKind;
    b.z = ZK;   // all of it hangs behind: turned, it shows beside the body on the side the back faces
    if (hasCape) {
      const body = cl ? b.mat(cl.body) : capeMat;
      const w = (cl ? (cl.wide ? 6 : job === 2 ? 4.2 : 5.2) : 5.2) + (dress.showCloak && cl ? 2.4 : 0.4);
      const bot = Math.min(-1.6, dress.showCloak && cl ? T + Math.max(9, cl.len + 1) : cl ? T + cl.len + (job === 2 ? 0 : 1) : T + 10.5 + (adult ? 1 : 0));
      const pts = [-4.4 + lx, T - 0.4, 4.4 + lx, T - 0.4];
      for (let i = 0; i <= 6; i++) { const u = i / 6; pts.push(w - u * w * 2 - P.sway * 0.6, bot + Math.sin(u * Math.PI * 3 + ph) * 0.4 - Math.abs(u - 0.5) * 0.6); }
      b.poly(pts, body, (x, y) => 0.32 - x * 0.04 - (y - T) * 0.01);
    }
    const hx = lx + P.hdx, hy = T - 4 + P.hdy + (P.breath === 1 ? -0.5 : 0);
    const open = L.head !== 'hood' && L.head !== 'mask' && L.head !== 'plume' && L.head !== 'turban';
    if (dress.girl && L.head !== 'hood') {
      b.poly([hx - 4.4, hy - 0.5, hx + 4.4, hy - 0.5, hx + 5.6 + P.hair * 0.3, hy + 8.4, hx - 5.6 + P.hair * 0.3, hy + 8.4], hair, (x) => 0.4 - (x - hx) * 0.05);
    } else if (open && (hk === 'long' || (hk === 'none' && (L.head === 'circlet' || L.head === 'crown')))) {
      // long hair falls behind the shoulders
      b.poly([hx - 4.3, hy - 0.5, hx + 4.3, hy - 0.5, hx + 4.6 + P.hair * 0.3, hy + 6.8, hx - 4.6 + P.hair * 0.3, hy + 6.8], hair, (x) => 0.4 - (x - hx) * 0.05);
    } else if (open && hk === 'pony') {
      b.limb(hx + 2.6, hy - 1.6, hx + 4.4 - P.hair * 0.4, hy + 3.6, 1.1, hair);
    }
    if (L.head === 'plume') {
      const pm = look >= 4 ? trim : acc;
      b.limb(hx + 0.3, hy - 4.6, hx + 0.8 - P.hair * 0.4, hy + 1.6, 1.2, pm);
    }
    if (L.head === 'hair' || L.head === 'bandana' || L.head === 'mask') {
      // knot tails peek out behind the head on the right (screen-left from the front)
      const y = L.head === 'mask' ? 0.6 : -0.9;
      b.limb(hx - 3.8, hy + y, hx - 5.6 - P.hair * 0.6, hy + y + 2.6 - P.hairUp, 0.5, acc);
    }
    if (L.head === 'turban') b.limb(hx - 2.6, hy + 2.6, hx - 3.4, hy + 6.2, 0.75, acc);
    b.z = 0;
  }

  /** Front cap of hair over the skull, a fringe across the brow and side locks. */
  function hairFront(hx: number, hy: number, kind: Hair) {
    if (kind === 'spiky') spikes(hx, hy, 1);
    // the cap: the top of the skull down to the hairline (the face stays clear below it)
    const cap: number[] = [];
    for (let i = 0; i <= 12; i++) { const a = Math.PI + i * Math.PI / 12; cap.push(hx + Math.cos(a) * 4.15, hy - 1.1 + Math.sin(a) * 3.1); }
    b.poly(cap, hair, (x, y) => 0.75 - (x - hx) * 0.07 - (y - hy + 4) * 0.06);
    // fringe: uneven clumps over the forehead (never an even row of points); 3/4: forward on the turned head
    const z0 = b.z;
    if (turned) b.z = 1.4;
    const fr = [-3.9, -2.2, -0.7, 0.8, 2.3, 3.9];
    for (let i = 0; i < fr.length - 1; i++) {
      const x0 = fr[i], x1 = fr[i + 1], d = [0.7, 1.1, 0.5, 0.9, 0.6][i];
      b.poly([hx + x0, hy - 1.3, hx + x1, hy - 1.3, hx + (x0 + x1) / 2 + 0.3, hy - 1.1 + d], hair, 0.45);
    }
    // side locks framing the cheeks
    const lock = kind === 'long' ? 4.2 : kind === 'pony' ? 2.6 : 1.8;
    for (const s of [-1, 1]) b.poly([hx + s * 3.4, hy - 1.6, hx + s * 4.2, hy - 1.2, hx + s * 4.1 + P.hair * 0.2, hy - 0.8 + lock, hx + s * 3.5, hy - 1 + lock * 0.7], hair, s < 0 ? 0.5 : 0.25);
    b.z = z0;
    b.line(hx - 1.2, hy - 3.8, hx - 2.2, hy - 1.8, hair, 1, px);
    b.line(hx + 1.4, hy - 3.6, hx + 1.7, hy - 1.8, hair, 1, px);
    for (let a = 3.7; a < 4.7; a += 0.12) b.dot(hx - 0.4 + Math.cos(a) * 2.6, hy - 1.9 + Math.sin(a) * 1.8, hair, 4, 1);
  }

  function spikes(hx: number, hy: number, dir: number) {
    const sw = P.hair * 0.4 * dir, up = P.hairUp * 0.5;
    const spike = (x0: number, y0: number, x1: number, y1: number, tx: number, ty: number, l: number) => {
      b.poly([hx + x0 * dir, hy + y0, hx + tx * dir + sw, hy + ty - up, hx + x1 * dir, hy + y1], hair, (x, y) => l + 0.12 - (x - hx - x0) * 0.05 - (y - hy - y0) * 0.03);
    };
    spike(-3.6, -1.2, -1.6, -3.4, -3.4, -5.6, 0.6);
    spike(-2, -3.2, 0.6, -3.9, -0.6, -7, 0.6);
    spike(0.2, -3.8, 2.8, -3, 2.6, -6.6, 0.45);
    spike(2.4, -3.1, 4, -0.8, 5.2, -4, 0.3);
  }

  /** Open-faced helm from the front: bowl, face opening, brow band and cheek guards. */
  function helmFront(hx: number, hy: number, m: number) {
    b.ell(hx, hy - 0.5, 4.5, 4.2, m);
    if (turned) b.z = 1.2;   // 3/4: the face opening and cheek guards turn with the face
    b.ell(hx, hy + 1.2, 3.3, 2.9, skin, { bias: 0.24 });
    for (const s of [-1, 1]) b.poly([hx + s * 2.9, hy - 0.4, hx + s * 4.4, hy - 0.2, hx + s * 4.1, hy + 3.2, hx + s * 2.6, hy + 3.6], metal2, 0.45 - s * 0.1);
    b.z = 0;
    b.rect(hx - 4.3, hy - 1.1, 8.6, 1, look >= 1 ? trim : m, 2);
    for (let x = -3; x <= 3; x += 2) b.dot(hx + x, hy - 0.9, look >= 1 ? trim : m, 4, 1);
    b.line(hx, hy - 4.6, hx, hy - 1.2, m, 4, px);
    if (look >= 5) b.dot(hx, hy - 2.8, gold, 4, Math.max(1, Math.round(k * 0.8)));
    face(hx, hy + 1.3, 2.7);
  }

  /** The head from the front: the face shows (eyes and mouth), hair or headgear over it. */
  function headFront(hx: number, hy: number) {
    const hk = hairKind;
    const sw = P.hair, up = P.hairUp;
    const skull = () => b.ell(hx, hy + 0.35, 4.1, 3.85, skin, { bias: 0.24 });
    const eyes = () => face(hx, hy + 1.2, 2.8);
    if (dress.helm) {
      helmFront(hx, hy, metal);
      armorClasp(hx, hy - 2.3);
      return;
    }
    switch (L.head) {
      case 'hair':
        skull(); hairFront(hx, hy, hk === 'none' ? 'spiky' : hk); eyes();
        b.rect(hx - 4, hy - 1.9, 8, 0.9, acc, 2);
        if (look >= 3) { b.line(hx - 3.4, hy - 3, hx + 3.4, hy - 3, metal, 3, px * 2); b.dot(hx, hy - 3.2, look >= 5 ? crimson : trim, 4, Math.max(1, Math.round(k * 0.6))); }
        break;
      case 'hood':
        b.poly([hx - 4.6, hy + 2.2, hx + 4.6, hy + 2.2, hx + 5.4 + P.sway * 0.3, hy + 5.4, hx - 5.4 + P.sway * 0.3, hy + 5.4], main, (x, y) => roundLum(hx, 5.4, hy + 2, 4)(x, y));
        b.line(hx - 5.3 + P.sway * 0.3, hy + 5.1, hx + 5.3 + P.sway * 0.3, hy + 5.1, job === 2 ? deep : acc, 2, px * 2);
        b.ell(hx, hy - 0.2, 4.7, 4.6, main);
        b.poly([hx - 1.6, hy - 3.6, hx + 1.6, hy - 3.6, hx - 0.4 + sw * 0.3, hy - 6.2 - up * 0.3], main, 0.5);
        if (turned) b.z = 1.2;
        b.ell(hx, hy + 1, 3.4, 2.9, skin, { bias: 0.24 });
        b.line(hx - 2.6, hy - 1.1, hx + 2.6, hy - 1.1, deep, 2, px);   // the hood's shadow over the brow
        b.z = 0;
        eyes();
        if (look >= 3) b.dot(hx, hy - 4.6, trim, 4, Math.max(1, Math.round(k * 0.6)));
        break;
      case 'hat':
        skull(); hairFront(hx, hy, 'short'); eyes();
        b.ell(hx, hy - 1.7, 6.6, 1.6, deep);
        b.poly([hx - 3.6, hy - 2.2, hx + 3.6, hy - 2.2, hx + 2.2, hy - 7, hx + 4 + sw * 0.6, hy - 10.3 - up * 0.3, hx - 0.2, hy - 7.6], main, (x, y) => 0.6 - (x - hx) * 0.1 + (y - hy) * 0.005);
        b.line(hx - 1.2, hy - 2.7, hx + 0.4, hy - 7.2, deep, 1, px);
        b.rect(hx - 3.5, hy - 3.3, 7, 1, old ? gold : trim, 2);
        if (turned) b.z = ZF;
        b.rect(hx - 0.6, hy - 3.4, 1.2, 1.2, gold, 4);
        b.z = 0;
        break;
      case 'plume': {
        helmFront(hx, hy, metal);
        const pm = look >= 4 ? trim : acc;
        b.poly([hx - 1.1, hy - 4.2, hx - 0.6, hy - 6.4, hx + 0.8, hy - 6.6, hx + 1.2, hy - 4.2], pm, 0.75);
        break;
      }
      case 'horned': {
        helmFront(hx, hy, heavy || gi ? metal : main);
        for (const s of [-1, 1]) {
          b.poly([hx + s * 3.2, hy - 1.4, hx + s * 4.6, hy - 2.4, hx + s * 6.2, hy - 5.2, hx + s * 6.4, hy - 7.6, hx + s * 5.2, hy - 5.4, hx + s * 3.8, hy - 3.6], trim, (x) => 0.75 - (x - hx) * 0.08);
          b.line(hx + s * 4.2, hy - 2.6, hx + s * 5.8, hy - 6, trim, 4, px);
        }
        break;
      }
      case 'dragon': {
        helmFront(hx, hy, main);
        b.poly([hx - 0.8, hy - 3.8, hx + 0.8, hy - 3.8, hx, hy - 6.6], trim, 0.6);
        for (const s of [-1, 1]) b.poly([hx + s * 3.8, hy - 2.2, hx + s * 7 + sw * 0.4, hy - 4.4 - up * 0.3, hx + s * 6.4, hy - 2.4, hx + s * 7, hy - 1.4, hx + s * 4, hy - 0.6], acc, (x) => 0.65 - (x - hx) * 0.07);
        break;
      }
      case 'bandana':
        skull(); hairFront(hx, hy, hk === 'none' ? 'short' : hk); eyes();
        b.rect(hx - 4.1, hy - 2.3, 8.2, 1.3, acc, 2);
        b.line(hx - 4, hy - 2.3, hx + 4, hy - 2.3, acc, 3, px);
        break;
      case 'feather': {
        skull(); hairFront(hx, hy, hk === 'none' ? 'short' : hk); eyes();
        b.ell(hx, hy - 2.8, 5.4, 1.6, main);
        b.ell(hx, hy - 4, 3.5, 2.1, main, { bias: 0.05 });
        b.line(hx - 3.4, hy - 3.2, hx + 3.4, hy - 3.2, deep, 2, px * 2);
        const fx = hx + 2.2, fy = hy - 4;
        b.limb(fx, fy, fx + 2.4 + sw * 0.5, fy - 3.4 - up * 0.4, 0.75, acc);
        b.limb(fx + 2.4 + sw * 0.5, fy - 3.4 - up * 0.4, fx + 4.6 + sw, fy - 5.6 - up * 0.6, 0.45, acc);
        break;
      }
      case 'straw':
      case 'wide': {
        skull(); hairFront(hx, hy, hk === 'none' ? 'short' : hk); eyes();
        const hm = L.head === 'wide' ? acc : main;
        b.ell(hx, hy - 3.8, 3.3, 2.1, hm, { bias: 0.08 });
        b.ell(hx, hy - 2.1, 7.2, 1.6, hm);
        b.ell(hx, hy - 1.6, 6.6, 0.9, hm, { rim: false, bias: -0.3 });
        b.rect(hx - 3.2, hy - 3.2, 6.4, 0.8, L.head === 'wide' ? trim : acc, 2);
        if (L.head === 'straw') b.tex(hx - 7.5, hy - 6, 15, 6, hm, (gx, gy, s2) => (gx * 3 + gy) % (4 * k) === 0 ? Math.max(1, s2 - 1) : s2);
        break;
      }
      case 'turban':
        skull();
        b.ell(hx, hy - 2.3, 4.8, 2.9, acc);
        for (let i = 0; i < 3; i++) b.line(hx - 4.4, hy - 4 + i * 1.1, hx + 4.4, hy - 2.8 + i * 1.1 - 1.2, acc, 1, px);
        b.dot(hx, hy - 3, trim, 4, Math.max(1, Math.round(k * 0.8)));
        eyes();
        break;
      case 'mask':
        // head wrap with an eye slit; the mask hides the mouth
        b.ell(hx, hy, 4.35, 4.25, main);
        if (turned) b.z = 1.2;
        b.ell(hx, hy + 0.5, 3.1, 1.25, skin, { rim: false });
        b.z = 0;
        face(hx, hy + 0.5, 2.8, false);
        b.rect(hx - 3.8, hy + 1.6, 7.6, 1.2, acc, 2);
        b.line(hx, hy - 4, hx, hy - 1, deep, 1, px);
        break;
      case 'circlet':
        skull(); hairFront(hx, hy, hk === 'none' ? 'long' : hk); eyes();
        b.line(hx - 3.9, hy - 1.7, hx + 3.9, hy - 1.7, trim, 3, px * 2);
        if (turned) b.z = ZF;
        b.dot(hx, hy - 1.9, look >= 5 ? crimson : trim, 4, Math.max(1, Math.round(k * 0.7)));
        b.z = 0;
        break;
      case 'crown':
        skull(); hairFront(hx, hy, hk === 'none' ? 'long' : hk); eyes();
        b.rect(hx - 3.8, hy - 3, 7.6, 1.1, trim, 3);
        for (const x of [-3, -1, 1, 3]) b.poly([hx + x - 0.6, hy - 2.9, hx + x + 0.6, hy - 2.9, hx + x, hy - 4.8], trim, 0.7);
        if (turned) b.z = ZF;
        b.dot(hx, hy - 2.6, crimson, 4, Math.max(1, Math.round(k * 0.6)));
        b.z = 0;
        break;
      case 'santa':
        skull(); hairFront(hx, hy, hk === 'none' || hk === 'spiky' ? 'short' : hk); eyes();
        santaHat(hx, hy, 1);
        break;
      default:
        skull(); hairFront(hx, hy, hk === 'none' ? 'short' : hk); eyes();
    }
  }

  /** Profile hair (facing +x): over the crown and the back of the head, a fringe at the brow. */
  function hairSide(hx: number, hy: number, kind: Hair) {
    const sw = P.hair * 0.6, up = P.hairUp * 0.5;
    if (kind === 'long') b.poly([hx - 3.9, hy - 1, hx - 0.6, hy - 1, hx - 1.2 + sw * 0.4, hy + 6.8 - up, hx - 4.4 + sw, hy + 6.4 - up], hair, (x) => 0.45 + (x - hx) * 0.05);
    if (kind === 'pony') { b.limb(hx - 3.4, hy - 1.4, hx - 5.2 + sw, hy + 2.6 - up, 1.05, hair); b.limb(hx - 5.2 + sw, hy + 2.6 - up, hx - 5.6 + sw * 1.4, hy + 5.4 - up, 0.7, hair); }
    if (kind === 'spiky') {
      for (const [x0, x1, tx, ty] of [[-3.8, -1.4, -6, -3.6], [-1.8, 0.8, -3, -6.6], [0.2, 2.6, 0.8, -6.4], [2, 3.8, 4.4, -4.2]] as const)
        b.poly([hx + x0, hy - 2, hx + tx + sw, hy + ty - up, hx + x1, hy - 2.8], hair, 0.55 - x0 * 0.03);
    }
    b.ell(hx - 0.6, hy - 0.8, 3.9, 3.6, hair);
    b.poly([hx - 4.3, hy - 0.6, hx - 1.2, hy - 0.6, hx - 1.6, hy + 3.2, hx - 3.9, hy + 2.6], hair, 0.3);     // back of the head
    b.ell(hx + 1.9, hy + 1.3, 2.2, 2.6, skin, { rim: false, bias: 0.08 });                                   // the face stays clear
    b.poly([hx + 0.2, hy - 2.9, hx + 3.6, hy - 2.4, hx + 3.9, hy - 1, hx + 2.8, hy - 1.4, hx + 1.8, hy - 0.4, hx + 0.6, hy - 0.8], hair, 0.55);   // fringe
    b.line(hx - 2.6, hy - 2.6, hx - 3.4, hy + 1.6, hair, 1, px);
    for (let a = 3.9; a < 4.9; a += 0.12) b.dot(hx - 0.6 + Math.cos(a) * 2.6, hy - 1 + Math.sin(a) * 2.2, hair, 4, 1);
  }

  /** The head in profile, facing +x: face to the front, ear mid-head, hair or headgear behind. */
  function headSide(hx: number, hy: number) {
    const hk = hairKind;
    const sw = P.hair, up = P.hairUp;
    const skull = () => { b.ell(hx + 0.2, hy + 0.2, 3.8, 3.9, skin, { bias: 0.08 }); b.ell(hx + 3.7, hy + 1.2, 0.5, 0.6, skin, { rim: false }); };
    const ear = () => { b.ell(hx - 0.9, hy + 0.9, 0.8, 1.1, skin, { bias: 0.1 }); b.dot(hx - 0.9, hy + 0.9, skin, 1, 1); };
    const eyes = (y = hy + 1.1) => face(hx + 2.4, y, 0, true, true);
    const helmSide = (m: number) => {
      b.ell(hx - 0.2, hy - 0.4, 4.4, 4.2, m);
      b.poly([hx - 4.3, hy + 0.2, hx - 1.4, hy + 0.6, hx - 1.8, hy + 3.4, hx - 4.6, hy + 3], m, 0.4);   // neck guard
      b.line(hx - 4.4, hy + 1.8, hx - 1.6, hy + 2, metal2, 1, px);
      b.ell(hx + 2, hy + 1.3, 2.1, 2.3, skin, { bias: 0.1 });
      b.rect(hx - 4.2, hy - 1.1, 8.3, 0.9, look >= 1 ? trim : m, 2);
      b.poly([hx - 0.3, hy - 0.4, hx + 0.8, hy - 0.4, hx + 0.6, hy + 3.2, hx - 0.4, hy + 3.2], m, 0.55);  // cheek guard
      if (look >= 5) b.dot(hx - 0.4, hy - 2.8, gold, 4, Math.max(1, Math.round(k * 0.8)));
      eyes(hy + 1.2);
    };
    switch (L.head) {
      case 'hair':
        skull(); hairSide(hx, hy, hk === 'none' ? 'spiky' : hk); ear(); eyes();
        b.poly([hx - 4, hy - 2.1, hx + 3.9, hy - 1.7, hx + 3.9, hy - 0.8, hx - 4, hy - 1.2], acc, 0.55);
        b.limb(hx - 3.9, hy - 1.4, hx - 6 + sw, hy + 0.6 - up, 0.5, acc);
        b.limb(hx - 3.9, hy - 1.2, hx - 5.2 + sw * 0.7, hy + 2.2 - up, 0.45, acc);
        if (look >= 3) b.line(hx - 3.4, hy - 3, hx + 3.2, hy - 2.6, metal, 3, px * 2);
        break;
      case 'santa':
        skull(); hairSide(hx, hy, hk === 'none' || hk === 'spiky' ? 'short' : hk); ear(); eyes();
        santaHat(hx - 0.2, hy, -1);
        break;
      case 'hood':
        b.poly([hx - 4.8, hy + 2.2, hx + 3.6, hy + 2.2, hx + 4.2, hy + 5.2, hx - 5.8 + P.sway * 0.5, hy + 5.6], main, 0.45);
        b.ell(hx - 0.2, hy - 0.1, 4.6, 4.5, main);
        b.poly([hx - 2.4, hy - 3.6, hx + 0.6, hy - 4.2, hx - 4.6 + sw * 0.3, hy - 4.8 - up * 0.3], main, 0.5);
        b.ell(hx + 2.2, hy + 1, 2, 2.6, skin, { bias: 0.05 });
        b.line(hx + 0.6, hy - 1.6, hx + 0.4, hy + 3.4, deep, 1, px);
        eyes(hy + 1);
        break;
      case 'hat': {
        skull(); hairSide(hx, hy, 'short'); ear(); eyes();
        b.ell(hx + 0.4, hy - 1.7, 6.6, 1.2, deep);
        const tip = hx - 4.4 - sw * 0.6, ty = hy - 9.6 - up * 0.3;
        b.poly([hx - 3.4, hy - 2.2, hx + 3.8, hy - 2.2, hx + 1.6, hy - 7, tip, ty, hx - 2.4, hy - 6.6], main, (x, y) => 0.6 - (x - hx) * 0.06 + (y - hy) * 0.005);
        b.rect(hx - 3.3, hy - 3.3, 7, 1, old ? gold : trim, 2);
        break;
      }
      case 'plume': {
        helmSide(metal);
        const pm = look >= 4 ? trim : acc;
        // a horsehair crest along the top of the helm, falling down the back and swaying
        const top: number[] = [], under: number[] = [];
        for (let i = 0; i <= 6; i++) {
          const u = i / 6, x = hx + 1.2 - u * 6 + sw * u * 0.8, y = hy - 5.6 + u * u * 8.2 - up * u;
          top.push(x, y);
          under.unshift(x + 1.1 + u * 0.4, y + 1.5 - u * 0.2);
        }
        b.poly([...top, ...under], pm, (x, y) => 0.72 + (x - hx) * 0.04 - (y - hy + 5) * 0.03);
        b.line(hx + 0.6, hy - 5.2, hx - 3.6 + sw * 0.6, hy - 1, pm, 4, px);
        break;
      }
      case 'horned':
        if (hk === 'long' || hk === 'pony') hairSide(hx, hy, hk);
        helmSide(heavy || gi ? metal : main);
        b.poly([hx - 1.6, hy - 2.4, hx - 3, hy - 3.6, hx - 4.6, hy - 6.6, hx - 3.2, hy - 4.6, hx - 1.6, hy - 3.6], trim, 0.4);   // far horn
        b.poly([hx + 0.2, hy - 2, hx + 1.8, hy - 3.2, hx + 3.2, hy - 6, hx + 3, hy - 8.2, hx + 2, hy - 5.6, hx + 0.4, hy - 3.6], trim, 0.75);
        break;
      case 'dragon':
        helmSide(main);
        for (let i = 0; i < 3; i++) b.poly([hx + 1 - i * 2, hy - 4.2 + i * 0.6, hx - 0.6 - i * 2, hy - 4 + i * 0.6, hx - 1.2 - i * 2 + sw * 0.2, hy - 6.2 + i * 0.8], trim, 0.6);
        b.poly([hx - 3.4, hy - 1.4, hx - 7.2 + sw * 0.4, hy - 3.6 - up * 0.3, hx - 6.4, hy - 1.6, hx - 7, hy - 0.6, hx - 4, hy + 0.4], acc, 0.55);
        break;
      case 'bandana':
        skull(); hairSide(hx, hy, hk === 'none' ? 'short' : hk); ear(); eyes();
        b.poly([hx - 4, hy - 2.6, hx + 3.9, hy - 2.2, hx + 3.9, hy - 1, hx - 4, hy - 1.2], acc, 0.55);
        b.limb(hx - 4, hy - 1.6, hx - 6.2 + sw, hy + 0.6 - up, 0.55, acc);
        b.limb(hx - 4, hy - 1.4, hx - 5.4 + sw * 0.7, hy + 2.4 - up, 0.45, acc);
        break;
      case 'feather': {
        skull(); hairSide(hx, hy, hk === 'none' ? 'short' : hk); ear(); eyes();
        b.ell(hx + 0.6, hy - 2.7, 5.2, 1.4, main);
        b.ell(hx - 0.2, hy - 3.9, 3.4, 2.1, main, { bias: 0.05 });
        b.line(hx - 3.4, hy - 3.1, hx + 3, hy - 3.1, deep, 2, px * 2);
        b.limb(hx - 2, hy - 4, hx - 5 - sw * 0.5, hy - 6.4 - up * 0.4, 0.7, acc);
        b.limb(hx - 5 - sw * 0.5, hy - 6.4 - up * 0.4, hx - 7.2 - sw, hy - 6.8 - up * 0.6, 0.45, acc);
        break;
      }
      case 'straw':
      case 'wide': {
        skull(); hairSide(hx, hy, hk === 'none' ? 'short' : hk); ear(); eyes();
        const hm = L.head === 'wide' ? acc : main;
        b.ell(hx, hy - 3.7, 3.3, 2, hm, { bias: 0.08 });
        b.ell(hx + 0.3, hy - 2.1, 7.2, 1.1, hm);
        b.rect(hx - 3.2, hy - 3.1, 6.4, 0.8, L.head === 'wide' ? trim : acc, 2);
        if (L.head === 'straw') b.tex(hx - 7.5, hy - 6, 15, 6, hm, (gx, gy, s2) => (gx * 3 + gy) % (4 * k) === 0 ? Math.max(1, s2 - 1) : s2);
        else b.limb(hx - 3, hy - 2.2, hx - 4.6 - sw, hy + 1.4 - up, 0.4, trim);
        break;
      }
      case 'turban':
        skull(); ear();
        b.ell(hx - 0.6, hy - 2, 4.5, 3, acc);
        for (let i = 0; i < 3; i++) b.line(hx - 4.4, hy - 3.2 + i * 1.1, hx + 3.4, hy - 3.8 + i * 1.1, acc, 1, px);
        b.limb(hx - 3, hy + 0.6, hx - 4.2 - sw * 0.4, hy + 5 - up, 0.75, acc);
        b.dot(hx + 2.4, hy - 2.6, trim, 4, Math.max(1, Math.round(k * 0.8)));
        eyes();
        break;
      case 'mask':
        b.ell(hx, hy, 4.35, 4.25, main);
        b.ell(hx + 2.2, hy + 0.5, 1.9, 1.15, skin, { rim: false });
        face(hx + 2.4, hy + 0.5, 0, false, true);
        b.poly([hx - 4.2, hy + 1.4, hx + 4.3, hy + 1.4, hx + 4.3, hy + 2.6, hx - 4.2, hy + 2.6], acc, 0.55);
        b.limb(hx - 3.8, hy + 1.8, hx - 6.2 - sw * 1.2, hy + 3 - up, 0.5, acc);
        b.limb(hx - 3.8, hy + 2, hx - 5.4 - sw, hy + 4.4 - up, 0.45, acc);
        break;
      case 'circlet':
        skull(); hairSide(hx, hy, hk === 'none' ? 'long' : hk); ear(); eyes();
        b.line(hx - 3.9, hy - 1.6, hx + 3.9, hy - 1.9, trim, 3, px * 2);
        b.dot(hx + 3.2, hy - 2.1, look >= 5 ? crimson : trim, 4, Math.max(1, Math.round(k * 0.7)));
        break;
      case 'crown':
        skull(); hairSide(hx, hy, hk === 'none' ? 'long' : hk); ear(); eyes();
        b.rect(hx - 3.4, hy - 3, 6.8, 1.1, trim, 3);
        for (const x of [-2.6, -0.4, 1.8]) b.poly([hx + x - 0.6, hy - 2.9, hx + x + 0.6, hy - 2.9, hx + x, hy - 4.8], trim, 0.7);
        b.dot(hx + 2, hy - 2.6, crimson, 4, Math.max(1, Math.round(k * 0.6)));
        break;
      default:
        skull(); hairSide(hx, hy, hk === 'none' ? 'short' : hk); ear(); eyes();
    }
  }

  /** Chain links or scale rows over the suit's metal (plate stays smooth). */
  function suitTexture() {
    if (suit!.style === 'plate') return;
    const chain = suit!.style === 'chain';
    b.tex(-7, T, 14, Wt - T + 4, metal, (gx, gy, s) => chain ? ((gx + gy) & 1 ? Math.max(1, s - 1) : s) : (gy % 3 === 0 ? Math.max(1, s - 1) : (gx + (gy / 3 | 0)) % 4 === 0 ? Math.min(4, s + 1) : s));
  }

  /** The equipped body armour over the torso, from the front or behind: suit, split skirt, belt, gold edge, gem. */
  function wearSuit() {
    const w = lx * 0.6, edge = suit!.gem ? gold : metal2;
    b.poly([-4.5 + lx, T + 0.4, -2.2 + lx, T, 2.2 + lx, T, 4.5 + lx, T + 0.4, 4 + w, Wt, -4 + w, Wt], metal, roundLum(lx, 4.5, T, 8));
    for (const s of [-1, 1]) b.poly([s * 0.3 + w, Wt, s * 4 + w, Wt, s * 4.8 + w, Wt + 2.8, s * 0.6 + w, Wt + 2.8], metal, (x) => 0.5 - x * 0.06);
    if (heavy && job !== 0) b.poly([-1.1 + w, Wt, 1.1 + w, Wt, 1.3 + w, Wt + 3, -1.3 + w, Wt + 3], main, 0.55);   // the job's colour between the skirt halves
    suitTexture();
    for (const s of [-1, 1]) b.line(s * 4.1 + lx - (s > 0 ? px : 0), T + 0.8, s * 3.7 + w - (s > 0 ? px : 0), Wt - 0.8, edge, s < 0 ? 3 : 2, px);
    b.rect(-4 + w, Wt - 0.6, 8, 1, L.sash ? acc : leather, 2);
    b.z = ZS;
    if (front) for (const s of [-1, 1]) b.line(s * 2.2 + lx, T + 0.2, lx, T + 1.6, edge, s < 0 ? 3 : 2, px);
    if (suit!.style === 'plate') b.line(lx, T + 1.8, w, Wt - 1, metal, front ? 4 : 1, px);
    if (front) {
      b.rect(-0.65 + w, Wt - 0.7, 1.3, 1.2, trim, 3);
      if (suit!.gem) b.dot(lx - px, T + 2.8, b.mat(suit!.gem), 3, Math.max(2, Math.round(k * 0.9)));
    }
    b.z = 0;
  }

  /** The same suit in profile (D: half the body's depth). */
  function wearSuitSide(D: number) {
    const w = lx * 0.6, edge = suit!.gem ? gold : metal2;
    b.poly([lx - D, T + 0.4, lx + D - 0.6, T, lx + D + 0.4, T + 2.6, w + D, Wt, w - D, Wt, lx - D - 0.2, T + 3], metal, roundLum(lx + 0.4, D + 0.4, T, 8));
    b.poly([w - D, Wt, w + D, Wt, w + D + 0.8, Wt + 2.8, w - D - 0.8, Wt + 2.8], metal, (x) => 0.5 - x * 0.04);
    suitTexture();
    b.line(lx + D - 0.6, T + 0.4, w + D - 0.4, Wt - 0.8, edge, 3, px);
    b.rect(w - D, Wt - 0.6, 2 * D, 1, L.sash ? acc : leather, 2);
    b.rect(w + D - 1.1, Wt - 0.7, 1.1, 1.2, trim, 3);
  }

  /**
   * The whole hero in profile, facing +x (walking right; walking left mirrors it). Back to front:
   * cape, far arm, far leg, near leg, torso and belt, near arm, near pauldron, scarf, head.
   */
  function drawSide() {
    const D = 3;                                       // half the body's depth (front to back)
    const hx = lx + 0.4 + P.hdx, hy = T - 4 + P.hdy + (P.breath === 1 ? -0.5 : 0);
    const walkSway = P.sway;                           // negative: hems trail behind
    // ---- cape hanging down the back, trailing when walking
    if (hasCape) {
      const body = cl ? b.mat(cl.body) : capeMat, lining = cl ? b.mat(cl.lining) : job === 0 ? acc : trim;
      const bot = Math.min(-2, cl ? T + cl.len + (job === 2 ? 0 : 1) : T + 10.5 + (adult ? 1 : 0));
      const trail = -walkSway * 0.9 + P.flare;
      const pts = [lx - D + 0.2, T - 0.4, lx + 1.2, T - 0.4, lx - 0.6, bot + 0.2];
      for (let i = 0; i <= 4; i++) { const u = i / 4; pts.push(lx - 0.6 - u * (2.6 + trail), bot - u * trail * 0.5 + Math.sin(u * Math.PI * 2 + ph) * 0.35); }
      b.poly(pts, body, (x, y) => 0.42 + (x - lx) * 0.06 - (y - T) * 0.01);
      b.line(lx - 0.6, bot - 0.4, lx - 3.2 - trail, bot - trail * 0.5 - 0.4, cl && !cl.hem ? body : lining, 2, px * 2);
      for (const f0 of [-1.2, -2.2]) b.line(lx + f0 + 0.6, T + 1.5, lx + f0 - trail * 0.6, bot - 0.8, body, 1, px);
    }
    // ---- far arm (the hero's left) behind the body
    const armSide = (h: [number, number], near: boolean) => {
      const sx = lx + (near ? 0.3 : -0.2), sy = T + 1.2;
      const hxx = h[0] + lx, hyy = h[1] + Y + br;
      const ex = (sx + hxx) / 2 - 0.3, ey = (sy + hyy) / 2;
      if (robe) {
        b.limb(sx, sy, ex, ey, 1.3, near ? main : deep);
        b.poly([ex - 1, ey, ex + 1, ey, hxx + 1.5, hyy - 0.8, hxx - 1.5, hyy - 0.8], near ? main : deep, 0.45);
        if (near) b.line(hxx - 1.4, hyy - 0.8, hxx + 1.4, hyy - 0.8, trim, 3, px);
        b.ell(hxx, hyy, 0.9, 0.9, skin);
        return;
      }
      b.limb(sx, sy, ex, ey, 1.15, armMat);
      b.limb(ex, ey, hxx, hyy, 1.0, gi ? skin : heavy && job !== 0 ? metal : job === 0 ? skin : armMat);
      if (!gi) b.limb(ex + (hxx - ex) * 0.45, ey + (hyy - ey) * 0.45, hxx - (hxx - ex) * 0.15, hyy - (hyy - ey) * 0.15, 1.08, heavy || look >= 1 ? metal : leather);
      b.ell(hxx, hyy + 0.2, 1.05, 1.0, gloveMat);
    };
    armSide(P.hl, false);
    // ---- legs: far (left) first, then near (right)
    const legSide = (f: Foot, near: boolean) => {
      const fx = f.fwd * 2.3, fy = -f.lift;
      if (robe) { b.ell(fx + 0.6, fy - 0.9, 1.7, 1.0, boot); return; }
      const top = hipY + 0.6, kx = (fx + lx * 0.5) / 2 + Math.max(0, f.lift) * 0.5, ky = (top + fy - 2) / 2;
      const m = near ? legMat : legMat;
      b.limb(lx * 0.5 + f.fwd * 0.4, top, kx, ky, 1.4, m);
      b.limb(kx, ky, fx, fy - 2, 1.3, m);
      if (heavy && job !== 0) b.ell(kx + 0.3, ky, 1.1, 1, metal2);
      else if (gi) b.cyl(fx - 1.3, fy - 3.8, 2.6, 2, wrap);
      // boot: toe forward, sole and heel
      b.poly([fx - 1.4, fy - 2.8, fx + 1.2, fy - 2.8, fx + 1.6, fy - 1.4, fx + 2.7, fy - 1, fx + 2.6, fy, fx - 1.5, fy], heavy && job !== 0 ? metal2 : boot, (x) => 0.5 - (x - fx) * 0.05);
      b.rect(fx - 1.5, fy - 3, 3, 0.75, look >= 1 || adult ? trim : leather, 3);
      b.rect(fx - 1.5, fy - 0.5, 4.1, 0.5, dark, near ? 2 : 1);
    };
    const nearFirst = false;
    void nearFirst;
    legSide(P.fl, false);
    legSide(P.fr, true);
    // ---- torso
    if (robe) {
      const hem = -1.2, trail = -walkSway * 0.8;
      const pts = [lx - D + 0.2, T + 0.3, lx + D - 0.4, T, lx + D, T + 2.4, lx * 0.6 + D - 0.2, Wt];
      for (let i = 0; i <= 4; i++) { const u = i / 4; pts.push(D + 1.4 - u * (2 * D + 2.6 + trail), hem - P.flare * 0.4 + Math.sin(u * Math.PI * 2 + ph) * 0.3 - u * trail * 0.2); }
      pts.push(lx * 0.6 - D, Wt);
      b.poly(pts, main, (x, y) => roundLum(lx, D + 1.4, T, 14)(x, y) + 0.08 * Math.sin(x * 1.6));
      for (const f0 of [-1.2, 0.6]) b.line(f0 + lx * 0.6, Wt + 0.5, f0 * 1.4 - trail * 0.5, hem - 0.4, deep, 1, px);
      b.line(D + 1.2, hem - 0.6, -D - 1.2 - trail, hem - 0.6 - trail * 0.2, old ? gold : trim, 2, px * 2);
      b.line(lx + D - 0.6, T + 1, lx * 0.6 + D - 0.4, Wt + 3, old ? deep : acc, 2, px * 2);
      b.rect(lx * 0.6 - D, Wt - 0.6, 2 * D, 0.9, old ? gold : trim, 2);
      b.line(lx * 0.6 - D + 0.4, Wt + 0.3, lx * 0.6 - D + 0.2 + walkSway * 0.4, Wt + 3, old ? gold : trim, 2, px);
    } else {
      b.poly([lx - D, T + 0.4, lx + D - 0.6, T, lx + D + 0.2, T + 2.6, lx * 0.6 + D - 0.2, Wt + 0.4, lx * 0.6 - D + 0.2, Wt + 0.4, lx - D - 0.2, T + 3], torsoMat, roundLum(lx + 0.4, D + 0.4, T, 8));
      if (!heavy || job === 0) {
        b.poly([lx * 0.6 - D + 0.1, Wt, lx * 0.6 + D - 0.1, Wt, D + 0.4, Wt + 1.8, -D - 0.4 + walkSway * 0.3, Wt + 1.8], gi ? main : torsoMat === leather ? deep : main, roundLum(0, D + 0.4, Wt, 3));
        b.line(0.2 + lx * 0.6, Wt + 0.4, 0.4 + walkSway * 0.2, Wt + 1.6, deep, 1, px);
      }
      if (plated) {
        b.poly([lx - 0.2, T + 0.6, lx + D - 0.2, T + 0.4, lx + D + 0.4, T + 2.8, lx * 0.6 + D - 0.4, Wt - 1, lx * 0.6 - 0.4, Wt - 1], metal, roundLum(lx + 1, D, T, 7));
        for (const yy of [Wt - 2.8, Wt - 1.9]) b.line(lx * 0.6 - D + 0.4, yy, lx * 0.6 + D - 0.4, yy, metal2, 1, px);
      } else if (style === 'chain' || style === 'scale') {
        const chain = style === 'chain';
        b.tex(-5, T, 10, Wt - T + 2, torsoMat, (gx, gy, s2) => chain ? ((gx + gy) & 1 ? Math.max(1, s2 - 1) : s2) : (gy % 3 === 0 ? Math.max(1, s2 - 1) : (gx + (gy / 3 | 0)) % 4 === 0 ? Math.min(4, s2 + 1) : s2));
      } else if (heavy && (style === 'padded' || job === 0)) {
        b.tex(-5, T + 1, 10, Wt - T, torsoMat, (gx, gy, s2) => ((gx + gy) % (3 * k) === 0 || (gx - gy) % (3 * k) === 0) ? Math.max(1, s2 - 1) : s2);
      }
      if (job === 2) b.line(lx - D + 0.4, T + 0.6, lx * 0.6 + D - 0.4, Wt - 0.5, leather, 3, px * 2);
      // belt with the buckle at the front and a pouch at the back
      const bm = L.sash ? acc : leather;
      b.rect(lx * 0.6 - D, Wt - 0.7, 2 * D, 1.1, bm, 2);
      b.rect(lx * 0.6 + D - 1.3, Wt - 0.8, 1.2, 1.3, look >= 3 || adult ? gold : trim, 3);
      if (!L.sash) b.ell(lx * 0.6 - D + 0.2, Wt + 0.6, 0.9, 1, leather);
      else b.limb(lx * 0.6 - D + 0.2, Wt, lx * 0.6 - D - 0.8 + walkSway * 0.6, Wt + 2.8, 0.5, acc);
      if (heavy && job !== 0) b.poly([lx * 0.6 - D + 0.2, Wt + 0.3, lx * 0.6 + D - 0.2, Wt + 0.3, D + 0.2, Wt + 2.3, -D - 0.2, Wt + 2.1], metal, (x) => 0.5 - x * 0.04);
    }
    if (suit) wearSuitSide(D);
    if (look >= 4 && !hasCape && !robe && !adult && !suit) {
      b.poly([lx + D - 1.2, T + 0.6, lx + D - 0.1, T + 0.8, D + 0.2, Wt + 2.6, D - 1.4, Wt + 2.6], trim, 0.5, { rim: true });
    }
    // ---- near arm, pauldron, mantle
    armSide(P.hr, true);
    if (suit || L.pauldrons || look >= 2 || old && job < 2) {
      const r = robe && !suit ? 1.9 : look >= 2 ? 2.6 : 2.3, cx = lx + 0.2, cy = T + 0.7;
      if (suit?.spikes) b.poly([cx - 1, cy - r * 0.4, cx + 0.8, cy - r * 0.4, cx - 0.7, cy - r - 1], pad, 0.8);
      b.ell(cx, cy + 1.2, r * 0.75, r * 0.55, pad2);
      b.ell(cx, cy, r * 0.9, r * 0.78, pad);
      b.dot(cx + 0.4, cy - 0.4, trim, 4, 1);
      if (look >= 3) b.line(cx - r * 0.7, cy + r * 0.5, cx + r * 0.7, cy + r * 0.5, trim, 3, px);
    }
    if (adult && !hasCape && !suit) {
      b.poly([lx - D - 0.4, T - 0.4, lx + D, T - 0.4, lx + D + 0.4, T + 3.6, lx - D - 1.4 + walkSway * 0.4, T + 4.4], acc, 0.5);
      b.line(lx - D - 1.4 + walkSway * 0.4, T + 4.2, lx + D + 0.4, T + 3.6, trim, 3, px);
    }
    if (hasCape) {
      // collar over the shoulder and the clasp at the throat
      b.rect(lx - D, T - 0.6, 2 * D - 0.4, 0.9, cl ? b.mat(cl.lining) : look >= 1 ? trim : capeMat, 3);
      b.dot(lx + D - 1, T, gold, 4, Math.max(1, Math.round(k * 0.6)));
    }
    if (L.scarf) {
      b.ell(lx + 0.2, T - 0.4, 2.8, 1.5, acc);
      b.limb(lx - 1.6, T + 0.2, lx - 3.4 + walkSway * 0.6, T + 2.2 - P.hairUp * 0.6, 0.7, acc);
      b.limb(lx - 3.4 + walkSway * 0.6, T + 2.2 - P.hairUp * 0.6, lx - 4.4 + walkSway * 1.1, T + 4.4 + Math.sin(ph * 2) * 0.4 - P.hairUp, 0.55, acc);
    }
    armorClasp(lx + D - 0.9, T + 3.8);

    // ---- neck and head
    b.cyl(lx - 0.6, T - 1.6, 2, 2, skin);
    if (dress.girl && L.head !== 'hood') {
      // long hair down the back, from under any headgear
      const sw = P.hair * 0.6, up = P.hairUp * 0.5;
      b.poly([hx - 4.1, hy - 1, hx - 0.4, hy - 1, hx - 0.9 + sw * 0.4, hy + 7.4 - up, hx - 2.8 + sw, hy + 9 - up, hx - 5 + sw, hy + 8.2 - up], hair, (x) => 0.45 + (x - hx) * 0.05);
      for (const o of [-3.2, -1.9]) b.line(hx + o, hy + 2, hx + o - 0.3 + sw * 0.8, hy + 7.6 - up, hair, 1, px);
    }
    headSide(hx, hy);
    if (dress.girl && L.head === 'hood') b.poly([hx + 0.6, hy + 3, hx + 2.2, hy + 3.2, hx + 2.2, hy + 6.4, hx + 1.2, hy + 7.8, hx + 0.6, hy + 6], hair, 0.45);
    if (adult && L.head !== 'santa') b.dot(hx + 0.4, hy - 5, gold, 4, Math.max(1, Math.round(k * 0.8)));
  }

  // ---- knocked out: face down and sprawled, seen from behind and above (foreshortened)
  function drawKo() {
    const cl2 = dress.cloak && (job === 0 || job === 2) ? dress.cloak : null;
    const capeOn = !!cl2 || !!L.cape;
    const top = -9.4, bot = robe ? -1.2 : -3.6;
    // arms flung out: the left reaching ahead, the right lying by the side
    b.limb(-3.6, top + 1, -6.4, top - 0.4, 1.0, armMat); b.limb(-6.4, top - 0.4, -8.2, top - 2, 0.95, armMat); b.ell(-8.4, top - 2.2, 1, 0.9, gloveMat);
    b.limb(3.6, top + 1.2, 6.6, top + 2.8, 1.0, armMat); b.limb(6.6, top + 2.8, 8, top + 4.6, 0.95, armMat); b.ell(8.2, top + 4.9, 1, 0.9, gloveMat);
    // legs splayed toward the camera, boot soles up
    if (!robe) {
      for (const s of [-1, 1]) {
        b.limb(s * 1.4, bot + 0.2, s * 3.2, -1.6, 1.35, legMat);
        b.ell(s * 3.4, -1.1, 1.45, 1.05, boot);
        b.rect(s * 3.4 - 1.1, -0.9, 2.2, 0.6, dark, 2);
      }
    } else {
      b.ell(-2.4, -0.9, 1.4, 0.9, boot); b.ell(2.6, -1.1, 1.4, 0.9, boot);
    }
    // the back
    b.poly([-4.3, top, 4.3, top, 4.6, bot, -4.6, bot], robe ? main : torsoMat, roundLum(0, 4.6, top, 6));
    if (robe) b.poly([-4.6, bot - 2, 4.6, bot - 2, 5.6, -0.6, -5.4, -0.4], main, (x) => 0.45 - x * 0.06 + 0.1 * Math.sin(x * 1.8));
    if (suit || heavy && job !== 0) {
      b.poly([-3.1, top + 0.5, 3.1, top + 0.5, 3.3, bot - 0.8, -3.3, bot - 0.8], metal, roundLum(0, 3.3, top, 5));
      b.line(0, top + 0.6, 0, bot - 1, metal, 4, px);
    }
    if (!robe) b.rect(-4.5, bot - 0.9, 9, 1, L.sash ? acc : leather, 2);
    if (capeOn) {
      const body = cl2 ? b.mat(cl2.body) : capeMat;
      b.poly([-4.2, top - 0.3, 4.2, top - 0.3, 6.6, bot + 0.6, 3.4, bot + 1.6, 0, bot + 0.9, -3.6, bot + 1.8, -6.8, bot + 0.4], body, (x, y) => 0.55 - x * 0.05 + 0.16 * Math.sin(x * 1.6) - (y - top) * 0.01);
      for (const f0 of [-2.6, 0, 2.6]) b.line(f0 * 0.7, top + 1, f0 * 1.4, bot + 0.8, body, 1, px);
    }
    if (suit || L.pauldrons || look >= 2) for (const s of [-1, 1]) b.ell(s * 4.4, top + 0.4, 2.1, 1.4, pad);
    // head, turned down at the top
    b.cyl(-1, top - 1.2, 2, 1.4, skin);
    head(0.3, top - 3.2);
  }
}
