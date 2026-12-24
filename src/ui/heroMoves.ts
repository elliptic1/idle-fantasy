// What a hero does when you tap them on the Hero screen (Todd 2026-12-24: "more different animations").
// Every hero knows the shared moves (wave, dance, doze...) plus a signature move from the job's attack
// style: a Dragoon leaps off the stage, a thief vanishes in smoke, a bard plays. The first tap shows the
// signature; after that a shuffled deck plays every move once before any comes round again.
//
// Pure (no canvas): moveAt() is the body at time t, moveFx() the little pixels around it. party.ts
// drawHeroPortrait draws the body, heroView.ts places it on the stage and draws the pixels.
import type { Anim } from '../jobs/data';
import type { FrontPose } from '../hero-front';
import type { Sfx } from '../audio';

export type SharedMove = 'attack' | 'victory' | 'wave' | 'jump' | 'twirl' | 'bow' | 'dance' | 'laugh' | 'flex' | 'doze' | 'toss' | 'baton' | 'love';
export type MoveId = SharedMove | `job:${Anim}`;

/** The body for one frame. Distances in sprite px. */
export interface MoveFrame {
  pose: FrontPose;
  /** Idle-breath frame (0-3): cloth and hair sway. */
  frame: number;
  /** Eyes closed. */
  blink: boolean;
  /** Head lowered / knees bent. */
  nod: number; crouch: number;
  /** Off the ground, sideways on the stage. */
  lift: number; dx: number;
  /** Width of the turning body: 1 facing us, 0 edge-on, -1 mirrored. */
  turn: number;
  /** Weapon angle (radians), and how high above the hand it flies. */
  angle: number; toss: number;
  /** The shield is put away (both hands busy). */
  stow: boolean;
  hidden: boolean;
}

const UP = -Math.PI / 4, TAU = Math.PI * 2;
const REST: MoveFrame = { pose: 'idle', frame: 0, blink: false, nod: 0, crouch: 0, lift: 0, dx: 0, turn: 1, angle: 0, toss: 0, stow: false, hidden: false };
const span = (t: number, a: number, b: number) => Math.max(0, Math.min(1, (t - a) / (b - a)));
const arc = (u: number) => Math.sin(Math.PI * u);
const smooth = (u: number) => u * u * (3 - 2 * u);

interface Move {
  /** Seconds. */
  time: number;
  /** Needs a weapon icon in hand (bows and harps are part of the sprite). */
  weapon?: boolean;
  sounds: [at: number, name: Sfx][];
  at: (t: number) => Partial<MoveFrame>;
}

/** Bend, spring to `h`, bend on landing. */
const hop = (t: number, h: number, pose: FrontPose): Partial<MoveFrame> => {
  if (t < 0.2) return { crouch: Math.round(3 * span(t, 0, 0.15)) };
  if (t < 0.75) return { pose, stow: true, angle: UP, lift: Math.round(arc(span(t, 0.2, 0.75)) * h) };
  return { crouch: Math.round(3 * (1 - span(t, 0.8, 1))) };
};

const MOVES: Record<MoveId, Move> = {
  attack: { time: 0.9, sounds: [[0.35, 'hit']], at: t => t < 0.35 ? { pose: 'raise', angle: UP } : t < 0.8 ? { pose: 'strike', angle: Math.PI / 2 } : {} },
  victory: { time: 0.9, sounds: [[0, 'victory']], at: t => ({ pose: Math.floor(t * 6) % 2 ? 'cheer' : 'raise', angle: UP, lift: Math.round(Math.abs(Math.sin(t * TAU)) * 6) }) },
  wave: { time: 1.6, sounds: [[0, 'select']], at: t => t > 0.92 ? {} : { pose: Math.floor(t * 9) % 2 ? 'wave' : 'waveOut', stow: true, blink: t > 0.55 && t < 0.8 } },
  jump: { time: 1.1, sounds: [[0.2, 'embark'], [0.75, 'thunk']], at: t => hop(t, 20, 'cheer') },
  twirl: { time: 1.2, sounds: [[0.05, 'region']], at: t => t > 0.85 ? { pose: 'wide', stow: true } : { pose: 'wide', stow: true, turn: Math.cos(smooth(t / 0.85) * TAU * 2) } },
  bow: { time: 1.6, sounds: [[0.1, 'select']], at: t => { const k = Math.min(span(t, 0, 0.25), 1 - span(t, 0.7, 0.95)); return { pose: k > 0.3 ? 'clasp' : 'idle', stow: k > 0.3, nod: Math.round(5 * k), crouch: Math.round(k), blink: k > 0.6 }; } },
  dance: { time: 2.4, sounds: [[0, 'chime'], [0.25, 'coin'], [0.5, 'chime'], [0.75, 'coin']], at: t => {
    const beat = Math.min(7, Math.floor(t * 8)), u = t * 8 - beat;
    return { pose: beat % 2 ? 'danceR' : 'danceL', stow: true, dx: Math.round((beat % 2 ? 4 : -4) * (t < 0.95 ? 1 : 0)), lift: Math.round(arc(u) * 3), frame: beat % 4, turn: beat === 3 || beat === 7 ? Math.cos(u * TAU) : 1 };
  } },
  laugh: { time: 1.4, sounds: [[0, 'blip'], [0.2, 'blip'], [0.4, 'blip'], [0.6, 'blip']], at: t => t > 0.88 ? {} : { pose: 'clasp', stow: true, blink: true, nod: Math.floor(t * 14) % 2, crouch: Math.floor(t * 14) % 2 } },
  flex: { time: 1.5, sounds: [[0.12, 'clang'], [0.55, 'clang']], at: t => t < 0.12 ? { crouch: 2 } : t > 0.92 ? {} : { pose: t < 0.5 ? 'flex' : 'cheer', stow: true, crouch: t < 0.2 || (t > 0.5 && t < 0.58) ? 1 : 0, blink: t > 0.3 && t < 0.46 } },
  // nods off, then wakes with a start
  doze: { time: 3, sounds: [[0.82, 'block']], at: t => t < 0.82 ? { blink: true, nod: Math.round(5 * span(t, 0.05, 0.6)), crouch: Math.round(span(t, 0.3, 0.6)), frame: Math.floor(t * 9) % 4 } : { pose: t < 0.95 ? 'wide' : 'idle', lift: Math.round(arc(span(t, 0.82, 0.95)) * 7) } },
  // the weapon spins up into the air and is caught
  toss: { time: 1.4, weapon: true, sounds: [[0.15, 'embark'], [0.8, 'clang']], at: t => { const u = span(t, 0.15, 0.8); return { pose: 'raise', crouch: t < 0.12 ? 2 : t > 0.8 && t < 0.88 ? 1 : 0, angle: UP + u * TAU * 2, toss: Math.round(arc(u) * 30) }; } },
  baton: { time: 1.2, weapon: true, sounds: [[0.1, 'select'], [0.4, 'select'], [0.8, 'clang']], at: t => ({ pose: t < 0.8 ? 'wide' : 'raise', stow: true, angle: t < 0.8 ? smooth(t / 0.8) * TAU * 3 : UP }) },
  love: { time: 1.6, sounds: [[0.1, 'heal']], at: t => t < 0.35 ? { pose: 'clasp', stow: true, blink: true } : t < 0.9 ? { pose: 'wide', stow: true, blink: t < 0.7 } : {} },

  // ---- signature moves, by the job's attack style
  'job:slash': { time: 1.4, sounds: [[0.12, 'hit'], [0.36, 'hit'], [0.62, 'crit']], at: t => {
    const cut = t < 0.12 ? -1 : t < 0.36 ? 0 : t < 0.62 ? 1 : t < 0.86 ? 2 : 3;
    if (cut === 3) return { pose: 'raise', angle: UP };
    const u = span(t, 0.12 + cut * 0.25, 0.22 + cut * 0.25);
    return cut < 0 ? { pose: 'raise', angle: UP } : cut === 1 ? { pose: 'raise', angle: Math.PI / 2 - u * Math.PI * 0.75, dx: -2 } : { pose: 'strike', angle: UP + u * Math.PI * 0.75, dx: cut ? -5 : 0, crouch: cut ? 2 : 0 };
  } },
  'job:thrust': { time: 1.3, sounds: [[0.3, 'clang'], [0.55, 'clang']], at: t => {
    const out = (t > 0.3 && t < 0.45) || (t > 0.55 && t < 0.8);
    return t > 0.88 ? {} : { pose: out ? 'punchR' : 'clasp', angle: out ? Math.PI / 4 : 0, dx: out ? -7 : 2, crouch: out ? 2 : 1 };
  } },
  'job:stab': { time: 1.6, sounds: [[0.12, 'wave'], [0.42, 'wave'], [0.7, 'wave']], at: t => t < 0.12 ? { crouch: 2 }
    : t < 0.26 ? { hidden: true } : t < 0.42 ? { dx: 9, pose: 'raise', angle: UP, turn: -1 }
    : t < 0.52 ? { hidden: true } : t < 0.7 ? { dx: -9, pose: 'strike', angle: Math.PI / 2, crouch: 2 }
    : t < 0.8 ? { hidden: true } : {} },
  'job:bolt': { time: 1.8, sounds: [[0, 'spell'], [0.55, 'chime']], at: t => t < 0.5 ? { pose: 'clasp', blink: true, stow: true, nod: 1, lift: Math.round(span(t, 0.1, 0.5) * 6), frame: Math.floor(t * 16) % 4 }
    : t < 0.9 ? { pose: 'cheer', stow: true, angle: UP, lift: Math.round(6 * (1 - span(t, 0.75, 0.9))), frame: Math.floor(t * 16) % 4 } : {} },
  'job:flurry': { time: 1.4, sounds: [[0.1, 'hit'], [0.22, 'hit'], [0.34, 'hit'], [0.46, 'hit'], [0.68, 'crit']], at: t => {
    if (t < 0.1 || t > 0.9) return { crouch: 1 };
    if (t < 0.58) { const n = Math.floor((t - 0.1) / 0.12); return { pose: n % 2 ? 'punchL' : 'punchR', stow: true, crouch: 1, dx: n % 2 ? 2 : -2 }; }
    return t < 0.68 ? { pose: 'clasp', stow: true, crouch: 3 } : { pose: 'cheer', stow: true, lift: Math.round(arc(span(t, 0.68, 0.9)) * 14) };
  } },
  'job:smash': { time: 1.4, sounds: [[0.2, 'embark'], [0.55, 'crit'], [0.56, 'thunk']], at: t => t < 0.2 ? { pose: 'raise', angle: UP, crouch: 3 }
    : t < 0.55 ? { pose: 'raise', angle: UP, lift: Math.round(arc(span(t, 0.2, 0.55)) * 18) }
    : t < 0.88 ? { pose: 'strike', angle: Math.PI / 2, crouch: 3 } : {} },
  'job:shoot': { time: 1.5, sounds: [[0.25, 'select'], [0.4, 'select'], [0.55, 'select']], at: t => t > 0.85 ? {} : { pose: 'raise', stow: true, crouch: (t > 0.25 && t < 0.3) || (t > 0.4 && t < 0.45) || (t > 0.55 && t < 0.6) ? 1 : 0, dx: t > 0.25 ? 1 : 0 } },
  // straight up out of the frame, and down again
  'job:jump': { time: 1.5, sounds: [[0.12, 'embark'], [0.72, 'crit'], [0.73, 'thunk']], at: t => t < 0.12 ? { crouch: 3 }
    : t < 0.72 ? { pose: t < 0.42 ? 'raise' : 'strike', angle: t < 0.42 ? UP : Math.PI / 2, lift: Math.round(170 * (t < 0.42 ? smooth(span(t, 0.12, 0.36)) : 1 - span(t, 0.56, 0.72) ** 2)) }
    : t < 0.9 ? { pose: 'strike', angle: Math.PI / 2, crouch: 3 } : {} },
  'job:strum': { time: 2.2, sounds: [[0, 'chime'], [0.2, 'coin'], [0.4, 'chime'], [0.6, 'heal']], at: t => t > 0.94 ? {} : { pose: Math.floor(t * 12) % 2 ? 'clasp' : 'strum', stow: true, blink: t > 0.3 && t < 0.7, dx: Math.round(Math.sin(t * TAU * 2) * 3), frame: Math.floor(t * 10) % 4 } },
  'job:spin': { time: 1.8, sounds: [[0.05, 'region'], [0.8, 'chime']], at: t => t < 0.8 ? { pose: Math.floor(t * 5) % 2 ? 'danceR' : 'danceL', stow: true, turn: Math.cos(smooth(t / 0.8) * TAU * 4), dx: Math.round(Math.sin(t / 0.8 * TAU) * 7), lift: Math.round(Math.abs(Math.sin(t / 0.8 * TAU)) * 4) }
    : { pose: 'wide', stow: true, crouch: 1, blink: true } },
  // a long stillness, one cut, and the blade put away
  'job:iai': { time: 1.8, sounds: [[0.5, 'crit'], [0.85, 'clang']], at: t => t < 0.5 ? { pose: 'clasp', angle: Math.PI / 2, blink: true, crouch: 2, nod: 1 }
    : t < 0.85 ? { pose: 'strike', angle: Math.PI / 2, dx: -9, crouch: 3 } : { blink: true } },
};

export const MOVE_IDS = Object.keys(MOVES) as MoveId[];
export const moveTime = (id: MoveId) => MOVES[id].time;

/** The body at t (0..1) through a move. `calm` (reduced motion): the poses without travel, bobbing, spins or vanishing. */
export function moveAt(id: MoveId, t: number, calm = false): MoveFrame {
  const f = { ...REST, ...MOVES[id].at(Math.max(0, Math.min(1, t))) };
  return calm ? { ...f, nod: 0, crouch: 0, lift: 0, dx: 0, turn: 1, toss: 0, hidden: false, angle: f.toss || id === 'baton' ? UP : f.angle } : f;
}

/** The sounds a move makes between two moments (from, to]; a move's opening sound is at 0, so start from -1. */
export const moveSounds = (id: MoveId, from: number, to: number): Sfx[] =>
  MOVES[id].sounds.filter(([at]) => at > from && at <= to).map(([, s]) => s);

/** Which moves a hero has: `prop` jobs hold a bow or harp, which cannot be thrown or twirled. */
export function movesFor(anim: Anim, prop: boolean): MoveId[] {
  return MOVE_IDS.filter(id => id.startsWith('job:') ? id === `job:${anim}` : !(prop && MOVES[id].weapon));
}

/** Deals moves: the signature first, then every other one in shuffled order, never the same twice running. */
export class MoveDeck {
  private left: MoveId[];
  private last: MoveId;
  constructor(private readonly all: MoveId[], private readonly rnd: () => number = Math.random) {
    this.last = all.find(id => id.startsWith('job:')) ?? all[0];
    this.left = [this.last];
    this.fill(all.filter(id => id !== this.last));
  }
  /** Shuffle `ids` in under what is already on top. */
  private fill(ids: MoveId[]) {
    const a = [...ids];
    for (let k = a.length - 1; k > 0; k--) { const j = Math.floor(this.rnd() * (k + 1)); [a[k], a[j]] = [a[j], a[k]]; }
    this.left.push(...a);
  }
  next(): MoveId {
    if (!this.left.length) {
      this.fill(this.all);
      if (this.left[0] === this.last && this.left.length > 1) this.left.push(this.left.shift()!);
    }
    return this.last = this.left.shift()!;
  }
}

// ---------------------------------------------------------------- pixels around the hero

export type Glyph = 'dot' | 'plus' | 'note' | 'heart' | 'zed' | 'puff' | 'arrow';
/** Little one-colour bitmaps, drawn centred. */
export const GLYPHS: Record<Glyph, string[]> = {
  dot: ['#'],
  plus: ['.#.', '###', '.#.'],
  note: ['..##', '..#.', '..#.', '###.', '###.'],
  heart: ['.#.#.', '#####', '#####', '.###.', '..#..'],
  zed: ['####', '..#.', '.#..', '####'],
  puff: ['.###.', '#####', '#####', '#####', '.###.'],
  arrow: ['.#.', '###', '.#.', '.#.', '.#.', '.#.', '#.#'],
};
/** A glyph at (x, y) sprite px from the spot between the feet (y < 0 is up), `a` opacity. */
export interface FxBit { g: Glyph; x: number; y: number; color: string; a: number }

const rand = (n: number) => { const s = Math.sin(n * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); };
/** `n` things floating up from a band around the hero, one after another between t0 and t1. */
function floaters(g: Glyph, n: number, t: number, t0: number, t1: number, colors: string[]): FxBit[] {
  const out: FxBit[] = [], life = 0.35, gap = (t1 - t0 - life) / Math.max(1, n - 1);
  for (let k = 0; k < n; k++) {
    const u = (t - t0 - k * gap) / life;
    if (u <= 0 || u >= 1) continue;
    const side = k % 2 ? 1 : -1;
    out.push({ g, x: side * (15 + rand(k) * 7) + Math.sin(u * 6 + k) * 2, y: -30 - u * 24, color: colors[k % colors.length], a: Math.min(1, 2.5 * (1 - u)) });
  }
  return out;
}
/** A ring flying outward from (x, y), squashed by `flat`. */
function burst(g: Glyph, n: number, t: number, t0: number, t1: number, x: number, y: number, r: number, flat: number, colors: string[]): FxBit[] {
  const u = (t - t0) / (t1 - t0);
  if (u <= 0 || u >= 1) return [];
  const out: FxBit[] = [], e = 1 - (1 - u) ** 2;
  for (let k = 0; k < n; k++) {
    const a = k / n * TAU + rand(k + n) * 0.4, d = r * (0.35 + 0.65 * e) * (0.8 + rand(k) * 0.4);
    out.push({ g, x: x + Math.cos(a) * d, y: y + Math.sin(a) * d * flat, color: colors[k % colors.length], a: Math.min(1, 2 * (1 - u)) });
  }
  return out;
}
/** The trail of a cut: a curve of dots round the chest from angle a0 to a1, drawn on and fading. */
function cut(t: number, t0: number, a0: number, a1: number, rx: number, ry: number, color: string): FxBit[] {
  const u = (t - t0) / 0.2;
  if (u <= 0 || u >= 1) return [];
  const out: FxBit[] = [], N = 170, head = Math.min(1, u * 2.5);
  for (let k = 0; k <= N * head; k++) {
    const a = a0 + (a1 - a0) * k / N;
    const fade = Math.min(1, 2 * (1 - u)) * (0.35 + 0.65 * k / N);
    out.push({ g: 'dot', x: Math.cos(a) * rx, y: -26 + Math.sin(a) * ry, color: '#ffffff', a: fade });
    for (const d of [1, 2]) out.push({ g: 'dot', x: Math.cos(a) * (rx - d), y: -26 + Math.sin(a) * (ry - d), color, a: fade * 0.8 });
  }
  return out;
}

const DUST = ['#d8dcf0', '#a8aed0'], GOLD = ['#fff1a0', '#ffd34a'];

/** The pixels around the hero at t (0..1) through a move; `color` is the job's. */
export function moveFx(id: MoveId, t: number, color: string): FxBit[] {
  switch (id) {
    case 'victory': return floaters('plus', 6, t, 0, 1, GOLD);
    case 'jump': return burst('puff', 6, t, 0.75, 1, 0, -1, 20, 0.2, DUST);
    case 'twirl': return burst('plus', 9, t, 0.6, 1, 0, -26, 28, 0.9, [...GOLD, color]);
    case 'dance': return floaters('note', 8, t, 0, 1, [color, '#ffffff', '#ffd34a']);
    case 'flex': return [...burst('plus', 5, t, 0.12, 0.42, 0, -30, 26, 0.7, GOLD), ...burst('plus', 5, t, 0.55, 0.88, 0, -34, 28, 0.7, GOLD)];
    case 'doze': return t < 0.8 ? floaters('zed', 4, t, 0.1, 0.95, ['#cfe0ff']).map(b => ({ ...b, x: Math.abs(b.x), y: b.y - 6 })) : [];
    case 'toss': return burst('plus', 5, t, 0.8, 1, -13, -34, 12, 1, GOLD);
    case 'baton': return burst('plus', 6, t, 0.8, 1, -13, -40, 14, 1, GOLD);
    case 'love': return floaters('heart', 7, t, 0.25, 1, ['#ff6a8c', '#ff9ab0']);
    case 'job:slash': return [...cut(t, 0.12, -2.6, 0.9, 25, 22, color), ...cut(t, 0.37, 0.6, -2.9, 26, 18, color), ...cut(t, 0.62, -3.6, 1.4, 29, 24, '#ffd34a')];
    case 'job:thrust': return [...burst('plus', 5, t, 0.3, 0.5, -26, -20, 9, 1, ['#ffffff', color]), ...burst('plus', 7, t, 0.55, 0.85, -27, -20, 13, 1, ['#ffffff', ...GOLD])];
    case 'job:stab': return [[0.1, 0], [0.24, 9], [0.4, 9], [0.5, -9], [0.68, -9], [0.78, 0]].flatMap(([t0, x]) => [15, 8, 2].flatMap(r => burst('puff', r > 10 ? 10 : 6, t, t0, t0 + 0.2, x, -24, r, 1.5, ['#8c90b0', '#b8bcd8', color])));
    case 'job:bolt': {
      const out = burst('plus', 14, t, 0.52, 0.95, 0, -28, 34, 0.9, [color, '#ffffff', '#ffd34a']);
      // motes circling in, faster and closer, until the spell goes off
      if (t < 0.52) for (let k = 0; k < 8; k++) { const u = t / 0.52, a = k / 8 * TAU + u * u * 9, d = 30 - 18 * u; out.push({ g: k % 2 ? 'dot' : 'plus', x: Math.cos(a) * d, y: -26 + Math.sin(a) * d * 0.7, color: k % 2 ? '#ffffff' : color, a: Math.min(1, u * 4) }); }
      return out;
    }
    case 'job:flurry': return [0, 1, 2, 3].flatMap(n => burst('plus', 4, t, 0.1 + n * 0.12, 0.25 + n * 0.12, n % 2 ? 23 : -23, -20 - (n > 1 ? 5 : 0), 7, 1, ['#ffffff', ...GOLD])).concat(burst('plus', 9, t, 0.68, 0.98, 0, -40, 26, 0.7, GOLD));
    case 'job:smash': return [...burst('puff', 10, t, 0.55, 0.9, 0, -1, 32, 0.22, DUST), ...burst('dot', 14, t, 0.55, 0.85, -8, -6, 30, 0.8, ['#ffffff', color])];
    case 'job:shoot': return [0.25, 0.4, 0.55].flatMap((t0, k) => t > t0 && t < t0 + 0.4 ? [{ g: 'arrow' as const, x: -17 + (k - 1) * (t - t0) * 30, y: -36 - (t - t0) * 130, color: k === 1 ? '#ffd34a' : '#ffffff', a: 1 }] : []);
    case 'job:jump': return [...burst('puff', 6, t, 0.12, 0.36, 0, -1, 20, 0.2, DUST), ...burst('puff', 12, t, 0.72, 0.98, 0, -1, 34, 0.22, DUST), ...burst('plus', 8, t, 0.72, 0.95, 0, -12, 28, 0.8, ['#ffffff', color])];
    case 'job:strum': return floaters('note', 10, t, 0, 1, [color, '#ffffff', '#ffd34a', '#a8e8ff']);
    case 'job:spin': return [...floaters('plus', 9, t, 0, 0.95, [color, '#ffc0dc', '#ffffff']), ...burst('heart', 5, t, 0.8, 1, 0, -34, 26, 0.7, ['#ff9ab0'])];
    case 'job:iai': {
      const u = (t - 0.5) / 0.3;
      if (u <= 0 || u >= 1) return burst('plus', 4, t, 0.85, 1, -10, -20, 6, 1, ['#ffffff']);
      const out: FxBit[] = [];
      for (let k = -32; k <= 32; k++) if ((k + 32) / 64 < u * 4) out.push({ g: 'dot', x: k, y: -24 - k * 0.3, color: '#ffffff', a: 1 - u }, { g: 'dot', x: k, y: -23 - k * 0.3, color, a: (1 - u) * 0.8 });
      return out;
    }
    default: return [];
  }
}
