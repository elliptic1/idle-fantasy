// A hero facing us in everything they have equipped (weapon, shield or helmet, body armour, cloak or
// ring), drawn by the world's own renderer (art.ts walker) at RES pixels per unit. The one picture behind
// the Heroes screen (heroStage.ts), the Details page with its tap moves (heroView.ts) and the small
// portraits, so they always match (Todd 2026-12-27).
import { heroDress, heroKit, POSE, walker, type Dress } from '../art';
import { gearType, type Game } from '../economy';
import { hdOffGrip, movePose, type MovePose } from '../hero-hd';
import { isPromoted } from '../jobs/state';
import { setBase } from '../projection';
import { rarityOf } from '../treasure';
import type { MoveFrame } from './heroMoves';

/** Backing pixels per sprite unit (the world draws heroes at 2, fights at 3). */
export const RES = 4;
type Ctx = CanvasRenderingContext2D;

/** Clear a canvas and put the origin at (fx, fy) units, RES pixels to the unit. */
export function figureSpace(canvas: HTMLCanvasElement, fx: number, fy: number): Ctx {
  const c = canvas.getContext('2d', { willReadFrequently: true })!;
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.clearRect(0, 0, canvas.width, canvas.height);
  c.setTransform(RES, 0, 0, RES, fx * RES, fy * RES);
  setBase(c, RES);
  c.imageSmoothingEnabled = false;
  return c;
}

/** Hero i's outfit for these pictures: the cloak wide enough to see, and the helmet they wear over the job's own headgear. */
export function figureDress(g: Game, i: number): Dress {
  const worn = heroDress(g, i);
  return { ...worn, key: `${worn.key}|stage`, showCloak: true, helm: gearType(g, i * 3 + 1) === 'helmet' && !worn.santa };
}

/** Draw hero i with their feet at the origin: breathing (`frame` 0-3), or one frame of a tap move (its lift and dx are the caller's). */
export function drawFigure(c: Ctx, g: Game, i: number, frame: number, m: MoveFrame | null = null, blink = false) {
  const kit = heroKit(g, i), adult = isPromoted(g, i);
  const hands = kit.prop && m ? { clasp: 'pluck', strum: 'pluckLow' }[m.pose as string] as MovePose | undefined : undefined;
  const pose = m ? movePose(hands ? { ...m, pose: hands } : m) : blink ? movePose({ pose: 'idle', frame, blink, nod: 0, crouch: 0 }) : POSE.IDLE + frame;
  c.save();
  // a turning body, never quite edge-on (it would vanish for a frame)
  if (m && m.turn !== 1) c.scale(Math.abs(m.turn) < 0.2 ? (m.turn < 0 ? -0.2 : 0.2) : m.turn, 1);
  walker(c, g.heroes[i].job, 'down', null, {
    ...kit, shield: m?.stow ? undefined : kit.shield, light: undefined,   // (no lantern: it would hang over the off hand's item)
    swing: m ? { angle: m.angle, aim: 0, slide: 0, show: true, pull: 0, toss: m.toss / OLD_PX } : undefined,
    dress: figureDress(g, i), adult, pose, res: RES,
  });
  if (kit.ring) {
    // The world's ring is one speck of gem; up close it is a band in its rarity's colour with the gem on it.
    const [x, y] = hdOffGrip(pose, adult, 'front'), band = rarityOf(g.gear[i * 3 + 2].tier).color;
    for (const [color, dx, dy, w, h] of [['#10121e', -1.25, -0.5, 2.5, 1.25], [band, -1, -0.25, 2, 0.75], ['#10121e', -0.75, -1, 1.5, 1.75], [kit.ring, -0.5, -0.75, 1, 1.25]] as const) {
      c.fillStyle = color; c.fillRect(x + dx, y + dy, w, h);
    }
  }
  c.restore();
}
/** Tap-move distances (heroMoves.ts) are in px of a hero 45 px tall; this many of them make a unit. */
export const OLD_PX = 1.5;

/** Square crops of a hero, in units: the side, and how far its bottom edge is below (+) or above (-) the feet. */
const CROPS = { full: { side: 30, foot: 1 }, bust: { side: 17, foot: -10.5 } } as const;

function crop(canvas: HTMLCanvasElement, which: keyof typeof CROPS, adult: boolean) {
  const { side, foot } = CROPS[which];
  canvas.width = canvas.height = side * RES;
  return canvas.getContext('2d') && figureSpace(canvas, side / 2, side - foot + (which === 'bust' && adult ? 3 : 0));
}
/** Paint hero i's portrait: head and shoulders, wearing what they have equipped. */
export function paintPortrait(canvas: HTMLCanvasElement, g: Game, i: number) {
  const c = crop(canvas, 'bust', isPromoted(g, i));
  if (c) drawFigure(c, g, i, 0);
  return canvas;
}
/** The same for a job nobody has yet (the job picker): head to toe in its finished outfit, no gear. */
export function paintJobPortrait(canvas: HTMLCanvasElement, job: number, adult: boolean, dress?: Dress) {
  const c = crop(canvas, 'full', adult);
  if (c) walker(c, job, 'down', null, { dress, adult, pose: POSE.IDLE, res: RES });
  return canvas;
}
