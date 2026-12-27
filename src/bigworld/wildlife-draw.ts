// Wildlife art (wildlife.ts): sheep, cows, deer, rabbits, ducks, swans, lizards, perched and flying birds,
// owls and fireflies, as small pixel sprites in the game's box style (ink outline, flat shades). Each pose
// is drawn once into a small canvas and kept (no per-frame drawing work beyond one drawImage); the World
// draws them among the other standing things, before the light pass, so the night tint dims them too.
import { box, ink } from '../art';
import type { Kind } from './wildlife';

type Ctx = CanvasRenderingContext2D;
export type Pose = 'stand' | 'graze' | 'walk0' | 'walk1' | 'run0' | 'run1' | 'dip' | 'fly0' | 'fly1';

/** Canvas size and the feet point inside it. */
const CW = 40, CH = 34;
export const WILD_OX = 20, WILD_OY = 30;

const WOOL = '#f4f2ea', WOOL_SH = '#d2cec2', SHEEP_FACE = '#2c2632';
const LEG = '#2c2632';

function sheep(c: Ctx, pose: Pose) {
  const step = pose === 'walk1' || pose === 'run1' ? 1 : 0;
  // Legs (dark), two pairs, swinging a pixel when walking.
  for (const [x, o] of [[-4, step], [-2, -step], [3, -step], [5, step]] as const) box(c, LEG, x + o, -3, 1, 3);
  // Woolly body: ink outline with a scalloped top, cream fleece and a shaded belly.
  box(c, ink, -6, -10, 13, 8); box(c, ink, -5, -11, 3, 1); box(c, ink, -1, -11, 3, 1); box(c, ink, 3, -11, 2, 1);
  box(c, WOOL, -5, -9, 11, 6); box(c, WOOL, -4, -10, 2, 1); box(c, WOOL, 0, -10, 2, 1); box(c, WOOL, 3, -10, 2, 1);
  box(c, WOOL_SH, -5, -4, 11, 1); box(c, '#ffffff', -3, -8, 2, 1); box(c, '#ffffff', 1, -9, 2, 1);
  box(c, WOOL, -7, -8, 1, 2);   // tail tuft
  // Dark face and ears: up looking about, or down in the grass.
  if (pose === 'graze') {
    box(c, ink, 6, -6, 4, 5); box(c, SHEEP_FACE, 7, -5, 2, 4); box(c, SHEEP_FACE, 6, -7, 1, 2); box(c, '#5ca040', 8, -1, 3, 1);
  } else {
    box(c, ink, 6, -13, 4, 6); box(c, SHEEP_FACE, 7, -12, 2, 4); box(c, SHEEP_FACE, 5, -12, 1, 1); box(c, SHEEP_FACE, 10, -12, 1, 1);
    box(c, '#e8e0d0', 8, -11, 1, 1);
  }
}

function cow(c: Ctx, pose: Pose, v: number) {
  const step = pose === 'walk1' || pose === 'run1' ? 1 : 0;
  const hide = v % 2 ? '#8a5634' : '#f2eee4', spot = v % 2 ? '#f2eee4' : '#2c2632', leg = v % 2 ? '#5a3420' : '#3a3440';
  for (const [x, o] of [[-6, step], [-4, -step], [4, -step], [6, step]] as const) { box(c, ink, x + o, -4, 2, 4); box(c, leg, x + o, -4, 1, 3); }
  box(c, ink, -8, -12, 17, 9); box(c, hide, -7, -11, 15, 7);
  box(c, spot, -4, -11, 4, 3); box(c, spot, 3, -8, 3, 3); box(c, spot, -7, -7, 2, 2);
  box(c, '#e8a0a8', -1, -4, 3, 1);   // udder
  box(c, ink, -9, -11, 1, 6);   // tail
  if (pose === 'graze') {
    box(c, ink, 7, -7, 5, 6); box(c, hide, 8, -6, 3, 4); box(c, '#e8b0a8', 9, -3, 3, 2); box(c, '#5ca040', 10, -1, 3, 1);
    box(c, '#e8e0c8', 7, -8, 1, 1);
  } else {
    box(c, ink, 7, -14, 6, 7); box(c, hide, 8, -13, 4, 5); box(c, '#e8b0a8', 10, -10, 3, 2); box(c, ink, 11, -12, 1, 1);
    box(c, '#e8e0c8', 7, -15, 1, 2); box(c, '#e8e0c8', 12, -15, 1, 2);   // horns
  }
}

function deer(c: Ctx, pose: Pose, stag: boolean) {
  const run = pose === 'run0' || pose === 'run1', walk = pose === 'walk0' || pose === 'walk1';
  const coat = '#a86c38', belly = '#e8c898', leg = '#6a4020';
  if (run) {
    // Bounding: legs stretched fore and aft.
    const up = pose === 'run0';
    box(c, ink, -7, up ? -7 : -5, 3, 2); box(c, leg, -9, up ? -6 : -3, 3, 1);
    box(c, ink, 5, up ? -7 : -5, 3, 2); box(c, leg, 7, up ? -6 : -3, 3, 1);
  } else {
    const o = walk ? (pose === 'walk1' ? 1 : 0) : 0;
    for (const [x, d] of [[-5, o], [-3, -o], [3, -o], [5, o]] as const) box(c, leg, x + d, -6, 1, 6);
  }
  const lift = run ? (pose === 'run0' ? 2 : 1) : 0;
  box(c, ink, -7, -12 - lift, 14, 6); box(c, coat, -6, -11 - lift, 12, 4); box(c, belly, -5, -8 - lift, 10, 1);
  box(c, '#f4f0e8', -8, -12 - lift, 2, 2);   // white tail
  if (pose === 'graze') {
    box(c, ink, 5, -9, 4, 6); box(c, coat, 6, -8, 2, 4); box(c, ink, 8, -4, 2, 1);
  } else {
    box(c, ink, 4, -18 - lift, 3, 7); box(c, coat, 5, -17 - lift, 1, 6);   // neck
    box(c, ink, 5, -20 - lift, 5, 4); box(c, coat, 6, -19 - lift, 3, 2); box(c, ink, 9, -18 - lift, 1, 1);
    box(c, coat, 5, -21 - lift, 1, 1);   // ear
    if (stag) { box(c, '#e0c8a0', 6, -23 - lift, 1, 3); box(c, '#e0c8a0', 4, -23 - lift, 2, 1); box(c, '#e0c8a0', 8, -24 - lift, 1, 4); box(c, '#e0c8a0', 9, -23 - lift, 2, 1); }
  }
}

function rabbit(c: Ctx, pose: Pose) {
  const fur = '#a89478', hop = pose === 'run0' || pose === 'walk0';
  box(c, ink, -4, -5, 8, 5); box(c, fur, -3, -4, 6, 3);
  box(c, '#f4f0e8', -5, -4, 2, 2);   // cotton tail
  box(c, ink, 2, -7, 4, 4); box(c, fur, 3, -6, 2, 2); box(c, ink, 5, -5, 1, 1);
  box(c, ink, 2, hop ? -10 : -11, 2, 4); box(c, fur, 2, hop ? -9 : -10, 1, 3);   // ears (laid back mid-hop)
  if (hop) { box(c, '#6a5a48', -4, -1, 3, 1); box(c, '#6a5a48', 2, -1, 2, 1); }
}

function duck(c: Ctx, pose: Pose) {
  if (pose === 'dip') {
    // Bottoms up: only the tail and feet show.
    box(c, ink, -2, -5, 5, 4); box(c, '#8a6a44', -1, -4, 3, 3); box(c, '#f0a030', -1, -6, 1, 1); box(c, '#f0a030', 1, -6, 1, 1);
    return;
  }
  box(c, ink, -4, -4, 8, 4); box(c, '#8a6a44', -3, -3, 6, 2); box(c, '#c8c0b0', -2, -3, 3, 1);
  box(c, ink, -5, -5, 2, 2);   // tail
  box(c, ink, 2, -8, 4, 5); box(c, '#2e7a44', 3, -7, 2, 3); box(c, '#f4f0e8', 3, -4, 2, 1); box(c, '#f0b030', 5, -6, 2, 1);
}

function swan(c: Ctx, pose: Pose) {
  if (pose === 'dip') {
    box(c, ink, -4, -5, 8, 5); box(c, '#f8f8f4', -3, -4, 6, 3);
    return;
  }
  box(c, ink, -6, -6, 11, 6); box(c, '#f8f8f4', -5, -5, 9, 4); box(c, '#dcdcd8', -5, -2, 9, 1);
  box(c, ink, -7, -7, 3, 2); box(c, '#f8f8f4', -6, -6, 1, 1);
  box(c, ink, 3, -14, 3, 9); box(c, '#f8f8f4', 4, -13, 1, 8);   // neck
  box(c, ink, 3, -15, 5, 3); box(c, '#f8f8f4', 4, -14, 2, 1); box(c, '#f08030', 6, -14, 2, 1);
}

function lizard(c: Ctx, pose: Pose) {
  const skin = '#6aa848', back = '#3c6a2c', belly = '#c8e08c', run1 = pose === 'run1' || pose === 'walk1';
  // Legs splayed out to the sides, swapping pairs as it scuttles.
  box(c, ink, -3, run1 ? -5 : -1, 1, 2); box(c, ink, 3, run1 ? -1 : -5, 1, 2);
  box(c, ink, -2, run1 ? -1 : -5, 1, 2); box(c, ink, 4, run1 ? -5 : -1, 1, 2);
  box(c, ink, -5, -4, 10, 4); box(c, skin, -4, -3, 8, 2); box(c, back, -3, -3, 6, 1); box(c, belly, -4, -2, 7, 1);
  box(c, ink, 5, -4, 4, 3); box(c, skin, 5, -3, 3, 1); box(c, '#f4e070', 7, -4, 1, 1);   // head and eye
  box(c, ink, -9, -3, 4, 2); box(c, skin, -8, -3, 3, 1); box(c, ink, -11, run1 ? -4 : -2, 2, 1);   // tail, its tip flicking
}

function perched(c: Ctx, kind: Kind, pose: Pose) {
  const [body, wing, beak] = kind === 'crow' ? ['#2c2834', '#1c1824', '#4c4854'] : kind === 'gull' ? ['#f4f4f0', '#a8b0b8', '#f0c030'] : ['#a07850', '#6a4a30', '#e0a040'];
  const peck = pose === 'graze';
  box(c, ink, -3, -4, 6, 4); box(c, body, -2, -3, 4, 2); box(c, wing, -2, -3, 3, 1);
  box(c, ink, -4, -4, 1, 2);   // tail
  if (peck) { box(c, ink, 2, -3, 3, 3); box(c, body, 3, -2, 1, 1); box(c, beak, 5, -1, 1, 1); }
  else { box(c, ink, 2, -6, 3, 3); box(c, body, 3, -5, 1, 1); box(c, beak, 5, -5, 1, 1); }
}

function flying(c: Ctx, kind: Kind, pose: Pose) {
  const col = kind === 'crow' ? '#1c1824' : kind === 'gull' ? '#f4f4f0' : kind === 'owl' ? '#8a6a48' : '#2c2834';
  const up = pose === 'fly0', big = kind === 'owl' ? 1 : 0;
  box(c, ink, -1 - big, -2 - big, 3 + big * 2, 2 + big);
  box(c, col, -1, -2, 1 + big * 2, 1);
  if (up) { box(c, ink, -4 - big * 2, -4, 3 + big, 1); box(c, ink, 2, -4, 3 + big, 1); box(c, col, -3 - big * 2, -4, 2, 1); box(c, col, 3, -4, 2, 1); }
  else { box(c, ink, -4 - big * 2, -1, 3 + big, 1); box(c, ink, 2, -1, 3 + big, 1); box(c, col, -3 - big * 2, -1, 2, 1); box(c, col, 3, -1, 2, 1); }
  if (kind === 'owl') { box(c, '#f0d060', 0, -3, 1, 1); box(c, '#f0d060', 1, -3, 1, 1); }
}

const CACHE = new Map<string, HTMLCanvasElement>();

/** The sprite for a kind and pose (variant: cow coats, a stag among the deer), facing right, feet at (WILD_OX, WILD_OY). */
export function wildSprite(kind: Kind, pose: Pose, variant = 0): HTMLCanvasElement {
  const key = `${kind}|${pose}|${variant}`;
  let cv = CACHE.get(key);
  if (cv) return cv;
  cv = document.createElement('canvas');
  cv.width = CW; cv.height = CH;
  const c = cv.getContext('2d')!;
  c.imageSmoothingEnabled = false;
  c.translate(WILD_OX, WILD_OY);
  switch (kind) {
    case 'sheep': sheep(c, pose); break;
    case 'cow': cow(c, pose, variant); break;
    case 'deer': deer(c, pose, variant === 1); break;
    case 'rabbit': rabbit(c, pose); break;
    case 'duck': duck(c, pose); break;
    case 'swan': swan(c, pose); break;
    case 'lizard': lizard(c, pose); break;
    case 'songbird': case 'crow': case 'gull':
      if (pose === 'fly0' || pose === 'fly1') flying(c, kind, pose); else perched(c, kind, pose);
      break;
    case 'flyer': case 'owl': flying(c, kind, pose); break;
    case 'firefly': break;
  }
  CACHE.set(key, cv);
  return cv;
}

/** A soft ground shadow (feet at the origin), `w` pixels across. */
export function wildShadow(c: Ctx, w: number, a = 0.22) {
  c.globalAlpha *= a;
  box(c, '#000000', -Math.round(w / 2), -1, Math.round(w), 2);
  box(c, '#000000', -Math.round(w / 2) + 1, -2, Math.round(w) - 2, 1);
  c.globalAlpha /= a;
}

/**
 * Fireflies (after the night tint, so they glow): a few warm dots drifting round (x, y) on screen,
 * blinking out of step. Pure in time: nothing to keep per dot. From the airship (`aloft`): single faint
 * pixels, no halo, so they don't read as loot on the ground (Todd 2026-12-27).
 */
export function drawFireflies(c: Ctx, x: number, y: number, k: number, time: number, seed: number, night: number, aloft = false) {
  for (let i = 0; i < 7; i++) {
    const ph = (seed % 97) * 0.13 + i * 1.7;
    const blink = 0.5 + 0.5 * Math.sin(time * (1.3 + (i % 3) * 0.4) + ph);
    if (blink < 0.35) continue;
    const dx = Math.sin(time * 0.6 + ph) * 18 * k + Math.cos(time * 0.23 + i) * 6 * k;
    const dy = -6 * k - (i % 4) * 4 * k + Math.sin(time * 0.9 + ph * 2) * 5 * k;
    const px = Math.round(x + dx), py = Math.round(y + dy);
    if (!aloft) {
      c.globalAlpha = blink * night * 0.35;
      box(c, '#c8ff60', px - 1, py - 1, 3, 3);
    }
    c.globalAlpha = blink * night * (aloft ? 0.4 : 1);
    box(c, '#f4ffb0', px, py, 1, 1);
  }
  c.globalAlpha = 1;
}
