// New monster body plans (monster variety pass, Todd 2026-12-12: "more shapes and sizes, more unique
// monsters, better animations"). The sixteen classic archetypes (art.ts MONSTERS) stay the families
// the game's rules key on (quests, weaknesses, turn speed); a species may also name a `body` here, and
// then it is drawn with this silhouette instead of its family's: a Sandmaw is a Serpent to the quest
// board but a worm bursting out of the dunes on screen.
//
// Each body is drawn in sprite units like art.ts's: feet on y = 0, facing left (the party), about
// 32 x 28 units at size 1 unless the body says otherwise. Unlike the classic bodies (one cycle used
// for everything), these get distinct poses: `act` 0 idle (breathing, blinking, swaying: what they do
// standing on the map and waiting in battle), 1 walking (legs, wings, coils), 2 the attack wind-up
// and 3 the strike (party.ts foeAct). `f` is the frame, 0..4 (fractional on hi-res tweened frames).
// Pure rasterising into a Pix: art.ts makes, caches and blits the canvas.
import type { Pix } from '../pix';

export interface BodyMats {
  /** Main hide, a lighter accent, the dark underside. */
  A: number; B: number; D: number;
  /** The species' accent colour, bright (glows, frills, markings). */
  G: number;
  bone: number; eye: number; metal: number; white: number; red: number; dark: number;
}
export type BodyDraw = (b: Pix, M: BodyMats, f: number, act: number, r: () => number) => void;

export interface Body {
  draw: BodyDraw;
  /** Canvas size in units at size 1 (default 32 x 28). */
  w?: number; h?: number;
  /** Drawn at this fraction of its size's scale (tiny monsters). */
  scale?: number;
  /** Animation speed (frames a second at size 1): fliers and swarms flutter fast. */
  fast?: number;
  /** Dark main hide (D is used for the body): the trait overlay still works. */
  note?: string;
}

const STEP = [0, 1, 0, 1];
/** Frame value from a 4-frame table, tweened at fractional frames. */
function wv(t: readonly number[], f: number) {
  const i = Math.floor(f), u = f - i, a = t[((i % 4) + 4) % 4], c = t[(((i + 1) % 4) + 4) % 4];
  return u ? a + (c - a) * u : a;
}
/** Smooth cycle -1..1 over the 4 frames. */
const cyc = (f: number, k = 0) => Math.sin((f / 4 + k) * Math.PI * 2);

export const BODIES: Record<string, Body> = {
  // A squat toad: bulging eyes, a pulsing throat, folded back legs; it hops to move and lashes its tongue.
  hopper: {
    draw(b, M, f, act) {
      const hop = act === 1 ? Math.max(0, cyc(f)) * 4 : 0;
      const open = act >= 2;
      const y = -hop;
      // Back leg: folded at rest, kicked out on the hop.
      if (hop > 1.5) { b.limb(5, -4 + y, 10, -2 + y * 0.3, 1.4, M.D); b.ell(11.5, -0.8, 2.6, 1, M.D); }
      else { b.ell(5.5, -4 + y, 4.2, 3.2, M.D); b.ell(4, -0.8 + y, 4, 1.1, M.D); }
      b.ell(1, -6.5 + y, 7.5, 5, M.A);
      b.ell(-4.5, -8 + y, 5, 4, M.A);
      // Throat pouch: pulses while it waits.
      const th = act === 0 ? 1.6 + cyc(f) * 0.7 : 1.4;
      b.ell(-5, -4.2 + y, 3.6, th, M.B, { bias: 0.1 });
      b.ell(2, -4.5 + y, 5, 2.2, M.B, { rim: false, bias: -0.05 });
      for (let i = 0; i < 4; i++) b.dot(-1 + i * 2.6, -9.5 + y + (i % 2), M.D, 2);
      // Front legs.
      b.limb(-6, -4 + y, -7.5, -0.3 + y * 0.4, 0.8, M.A);
      b.ell(-8, -0.5 + y * 0.4, 1.8, 0.7, M.D);
      // Bulging eyes on top, a blink now and then.
      for (const ex of [-7, -2.8]) {
        b.ell(ex, -11.5 + y, 2.2, 2.1, M.A);
        if (act === 0 && Math.floor(f) === 3) b.line(ex - 1.2, -11.6 + y, ex + 1.2, -11.6 + y, M.dark, 0);
        else { b.ell(ex - 0.2, -11.8 + y, 1.4, 1.4, M.G, { rim: false, bias: 0.3 }); b.rect(ex - 0.6, -12.2 + y, 0.9, 1, M.dark, 0); }
      }
      // Mouth, then the tongue on the strike.
      if (open) b.poly([-9.5, -7.5 + y, -4, -6.6 + y, -4, -5 + y, -9, -5.4 + y], M.red, 0.15);
      else b.line(-9.6, -7 + y, -3, -6 + y, M.dark, 0);
      if (act === 3) { b.line(-9, -6.4, -14.5, -7.3, M.red, 2, 1.1); b.ell(-15, -7.4, 1.5, 1.2, M.red); }
    },
  },

  // An eight-legged hunter: a big marked abdomen, a cluster of red eyes, fangs; it rears its forelegs to strike.
  spider: {
    w: 34,
    draw(b, M, f, act) {
      const st = act === 1 ? wv(STEP, f) : 0, br = act === 0 ? cyc(f) * 0.4 : 0;
      const rear = act === 2 ? 1 : 0, lunge = act === 3 ? -2.5 : 0;
      const leg = (i: number, near: boolean) => {
        const bx = -4 + i * 2 + lunge, by = -8;
        const lift = (i + (near ? 1 : 0)) % 2 ? st * 2 : (1 - st) * 2 * (act === 1 ? 1 : 0);
        const spread = (i - 1.5) * (near ? 5.2 : 4.4);
        let kx = bx + spread * 0.8, ky = -15 - Math.abs(i - 1.5) * 0.5 - lift + br;
        let fx = bx + spread * 1.45 + (near ? 0 : 1), fy = near ? 0 : -1;
        if (i === 0 && rear) { kx = bx - 4; ky = -19; fx = bx - 8; fy = -15; }
        if (i === 0 && act === 3) { kx = bx - 6; ky = -14; fx = bx - 11; fy = -6; }
        b.line(bx, by, kx, ky, near ? M.D : M.dark, 1, near ? 1.1 : 0.9);
        b.line(kx, ky, fx, fy, near ? M.D : M.dark, 1, near ? 1 : 0.8);
      };
      for (let i = 0; i < 4; i++) leg(i, false);
      b.ell(6 + lunge * 0.3, -10 + br * 0.5, 7.5, 6.2, M.A);
      // Markings on the abdomen: an hourglass of the accent colour.
      b.poly([4.5 + lunge * 0.3, -14, 8.5 + lunge * 0.3, -14, 6.5 + lunge * 0.3, -10.5, 8.5 + lunge * 0.3, -7, 4.5 + lunge * 0.3, -7, 6.5 + lunge * 0.3, -10.5], M.G, 0.55, { rim: false });
      b.ell(-3 + lunge, -8 - rear, 4.6, 3.8, M.A);
      for (let i = 0; i < 4; i++) leg(i, true);
      // Eyes: two big, four small.
      b.dot(-6.2 + lunge, -10.2 - rear, M.red, 3, 2);
      b.dot(-4.4 + lunge, -10.8 - rear, M.red, 3, 2);
      for (const [x, y] of [[-5.5, -12], [-3.6, -12.3], [-7, -9], [-2.8, -10.4]]) b.dot(x + lunge, y - rear, M.red, 2, 1);
      const fo = act >= 2 ? 1 : 0;
      b.limb(-6.5 + lunge, -6.5 - rear, -8 - fo + lunge, -3.8 - rear, 0.55, M.bone);
      b.limb(-4.5 + lunge, -6.2 - rear, -5 + lunge, -3.4 - rear + fo, 0.55, M.bone);
    },
  },

  // A great worm bursting from the ground: ringed segments, a round maw full of teeth. It rears and lunges.
  worm: {
    w: 44, h: 38,
    draw(b, M, f, act) {
      const sway = cyc(f) * (act === 1 ? 2.2 : 1.2);
      const back = act === 2 ? 4 : act === 3 ? -6 : 0, down = act === 3 ? 6 : act === 2 ? -2 : 0;
      // Burst ground and rubble around the base.
      b.ell(2, -1, 14, 3, M.D, { bias: -0.1 });
      for (const [x, y] of [[-11, -2.5], [13, -2], [-6, -3.5], [9, -4]]) b.ell(x, y, 1.6, 1.2, M.D);
      // Segments, from the ground up, along an S: wide at the base.
      const n = 8;
      for (let i = 0; i < n; i++) {
        const t = i / (n - 1);
        const x = 4 - t * 7 + Math.sin(t * 3.2 + f * 0.6) * sway + back * t * t;
        const y = -3 - t * 24 + down * t * t;
        const rad = 6.4 - t * 1.6;
        b.ell(x, y, rad, rad * 0.85, M.A, { bias: 0.02 });
        b.line(x - rad * 0.9, y + rad * 0.35, x + rad * 0.9, y + rad * 0.35, M.D, 1, 0.8);
        if (i % 2) b.dot(x + rad * 0.5, y - rad * 0.3, M.B, 4, 1);
      }
      // The head: a ring of flesh round a dark maw, teeth all the way round.
      const hx = -3 + Math.sin(3.2 + f * 0.6) * sway + back - (act === 3 ? 5 : 0), hy = -28 + down;
      const mo = act === 3 ? 1.35 : act === 2 ? 0.7 : 1 + cyc(f) * 0.08;
      b.ell(hx, hy, 6, 5.2, M.A);
      b.ell(hx - 2.2, hy + 0.4, 3.6 * mo, 3.8 * mo, M.dark, { rim: false });
      b.ell(hx - 2.4, hy + 0.6, 1.8 * mo, 2 * mo, M.red, { rim: false, bias: -0.2 });
      for (let k = 0; k < 9; k++) {
        const a = k / 9 * Math.PI * 2, rx = 3.6 * mo, ry = 3.8 * mo;
        const x = hx - 2.2 + Math.cos(a) * rx, y = hy + 0.4 + Math.sin(a) * ry;
        b.poly([x, y, x - Math.cos(a) * 1.6 - Math.sin(a) * 0.5, y - Math.sin(a) * 1.6 + Math.cos(a) * 0.5, x - Math.sin(a) * 0.9, y + Math.cos(a) * 0.9], M.white, 0.9);
      }
    },
  },

  // A great tortoise: a domed, plated shell; stumpy legs; the head snaps out of the shell to bite.
  turtle: {
    w: 36,
    draw(b, M, f, act) {
      const st = act === 1 ? wv(STEP, f) : 0;
      const hx = act === 2 ? -9.5 : act === 3 ? -16 : -12.5 + cyc(f) * 0.5, hy = act === 3 ? -7 : -8.5 + (act === 0 ? cyc(f, 0.25) * 0.4 : 0);
      b.cyl(5.5, -5, 3, 5 - st, M.D);
      b.cyl(-6.5, -5, 3, 5 - (1 - st), M.D);
      // Neck and head.
      b.limb(-6, -6.5, hx + 2, hy + 0.5, 2.2, M.B);
      b.ell(hx, hy, 3.6, 3, M.B);
      b.dot(hx - 1, hy - 1, M.dark, 0, 1);
      if (act === 3) { b.poly([hx - 3.6, hy + 0.2, hx - 1, hy + 0.6, hx - 3.2, hy + 2.6], M.red, 0.1); b.dot(hx - 3.4, hy, M.white, 4, 1); }
      else b.line(hx - 3.4, hy + 0.8, hx - 1, hy + 1, M.dark, 0);
      // Shell: a dome over a pale rim band, plates outlined in the dark shade.
      b.ell(2, -9.5, 11.5, 8, M.A, { bias: 0.04 });
      b.rect(-9.5, -4.6, 23, 2, M.G, 2);
      b.line(-9.5, -4.6, 13.5, -4.6, M.D, 1);
      for (const [x, y, rx, ry] of [[2, -12, 3.6, 2.6], [-4.6, -9.5, 2.6, 2.2], [8.6, -9.5, 2.6, 2.2], [-2.6, -15, 2.4, 1.6], [6.6, -15, 2.4, 1.6]]) {
        b.ell(x, y, rx, ry, M.D, { rim: false, bias: 0.2 });
        b.ell(x, y, rx - 0.9, ry - 0.8, M.A, { rim: false, bias: 0.25 });
      }
      b.cyl(8.5, -4.5, 3.2, 4.5 - (1 - st), M.B);
      b.cyl(-4, -4.5, 3.2, 4.5 - st, M.B);
      b.poly([13.5, -6, 16.5, -4.2, 13.5, -3.8], M.B, 0.4);
    },
  },

  // A drifting jellyfish: a pulsing bell, a glowing core and a curtain of tentacles that flare to sting.
  jelly: {
    fast: 4,
    draw(b, M, f, act) {
      const pulse = cyc(f) * (act === 1 ? 1.2 : 0.8);
      const cy = -16 + cyc(f, 0.25) * 1.2 - (act === 2 ? 1.5 : 0);
      const rx = 8 + pulse - (act === 2 ? 1.5 : 0), ry = 6 - pulse * 0.6 + (act === 2 ? 1 : 0);
      // Tentacles (behind the bell): long wavy strands, flared forward on the sting.
      for (let i = 0; i < 6; i++) {
        const x0 = -5 + i * 2, y0 = cy + ry * 0.6;
        const flare = act === 3 ? -6 - i * 0.6 : 0;
        let px = x0, py = y0;
        for (let s = 1; s <= 5; s++) {
          const nx = x0 + Math.sin(f * 1.6 + i + s * 0.9) * 1.3 + flare * s / 5, ny = y0 + s * (act === 3 ? 2 : 2.3);
          b.line(px, py, nx, ny, i % 2 ? M.B : M.G, 1, 0.7);
          px = nx; py = ny;
        }
      }
      // Frilly oral arms.
      b.limb(-1.5, cy + 3, -2.5 + Math.sin(f) * 1, cy + 9, 1.1, M.G);
      b.limb(1.5, cy + 3, 2.5 - Math.sin(f) * 1, cy + 8, 1.1, M.G);
      b.ell(0, cy, rx, ry, M.A, { bias: 0.15 });
      b.poly([-rx, cy + 0.5, -rx + 2, cy + ry * 0.75, rx - 2, cy + ry * 0.75, rx, cy + 0.5], M.A, 0.3);
      b.ell(0.5, cy - 0.5, rx * 0.45, ry * 0.5, M.G, { rim: false, bias: 0.35 });
      for (let i = 0; i < 5; i++) b.dot(-rx + 1.5 + i * (rx * 2 - 3) / 4, cy + ry * 0.6, M.B, 4, 1);
      b.dot(-3, cy - 2, M.dark, 0, 1); b.dot(-0.5, cy - 2, M.dark, 0, 1);
      if (act === 3) for (let i = 0; i < 4; i++) b.dot(-12 - i * 1.5, cy + 4 + i * 2, M.G, 4, 1);
    },
  },

  // A shark breaking the surface: a torpedo body with a tall dorsal fin; jaws gape on the strike.
  fish: {
    w: 36,
    draw(b, M, f, act) {
      const sw = cyc(f) * (act === 1 ? 2 : 1.2);
      const lunge = act === 3 ? -4 : act === 2 ? 2 : 0, cy = -9 + (act === 3 ? 1 : 0) + cyc(f, 0.3) * 0.6;
      // Splash and foam where it breaks the water.
      b.ell(1, -0.8, 13, 1.6, M.white, { rim: false, bias: -0.2 });
      for (let i = 0; i < 5; i++) b.dot(-11 + i * 5.5, -2.5 - ((f + i) % 2), M.white, 4, 1);
      // Tail fin.
      const tx = 12 + lunge * 0.3;
      b.poly([tx - 2, cy, tx + 4, cy - 6 + sw, tx + 3, cy, tx + 4.5, cy + 5 + sw * 0.6], M.D, 0.3);
      // Body: dark back, pale belly.
      b.poly([-13 + lunge, cy - 0.5, -9 + lunge, cy - 4.4, 0 + lunge * 0.5, cy - 5.2, 9, cy - 2.6, 12, cy, 9, cy + 2.4, 0 + lunge * 0.5, cy + 4, -9 + lunge, cy + 3.2], M.A,
        (x, y) => 0.75 - (y - cy) * 0.1 - x * 0.01);
      b.poly([-12 + lunge, cy + 1, -2 + lunge * 0.5, cy + 1.2, 8, cy + 1, 0 + lunge * 0.5, cy + 3.8, -9 + lunge, cy + 3], M.B, 0.55, { rim: false });
      // Dorsal and pectoral fins.
      b.poly([-3 + lunge * 0.5, cy - 4.8, 0 + lunge * 0.3, cy - 12 - (act === 0 ? 0 : 1), 3.5, cy - 4.4], M.D, 0.3);
      b.poly([-4 + lunge * 0.6, cy + 2.4, -1 + lunge * 0.4, cy + 7 + sw * 0.3, 1 + lunge * 0.4, cy + 2.6], M.D, 0.3);
      for (let i = 0; i < 3; i++) b.line(-7 + i * 1.2 + lunge, cy - 1.5, -7.6 + i * 1.2 + lunge, cy + 1.2, M.D, 0);
      b.dot(-10 + lunge, cy - 2, M.dark, 0, 1);
      b.dot(-10.3 + lunge, cy - 2.4, M.white, 4, 1);
      // Jaws.
      if (act >= 2) {
        const gap = act === 3 ? 3.2 : 1.6;
        b.poly([-13.5 + lunge, cy, -8 + lunge, cy + 0.6, -8 + lunge, cy + gap, -13 + lunge, cy + gap + 0.6], M.red, 0.1);
        for (let i = 0; i < 4; i++) {
          b.poly([-12.8 + lunge + i * 1.2, cy + 0.2, -12.4 + lunge + i * 1.2, cy + 1.3, -12 + lunge + i * 1.2, cy + 0.2], M.white, 0.9);
          b.poly([-12.8 + lunge + i * 1.2, cy + gap + 0.5, -12.4 + lunge + i * 1.2, cy + gap - 0.6, -12 + lunge + i * 1.2, cy + gap + 0.5], M.white, 0.9);
        }
      } else b.line(-12.5 + lunge, cy + 0.8, -8.5 + lunge, cy + 1.3, M.dark, 0);
    },
  },

  // A manta ray leaping from the swell: broad wings beating slowly, horned head, a long whip tail.
  ray: {
    w: 44, h: 32,
    draw(b, M, f, act) {
      const beat = cyc(f) * (act === 1 ? 4 : 2.6), cy = -12 + cyc(f, 0.25) * 1.2 + (act === 2 ? -3 : act === 3 ? 2 : 0), dx = act === 3 ? -4 : act === 2 ? 2 : 0;
      b.ell(1, -0.8, 11, 1.5, M.white, { rim: false, bias: -0.2 });
      for (let i = 0; i < 4; i++) b.dot(-8 + i * 5.5, -2.5 - ((f + i) % 2), M.white, 4, 1);
      // Whip tail; it lashes over the back on the strike.
      const tx = act === 3 ? 6 : 19, ty = act === 3 ? cy - 13 : cy - 2 + beat * 0.6;
      b.limb(6 + dx, cy + 0.5, 13, cy + (act === 3 ? -5 : 1.5), 0.9, M.D);
      b.limb(13, cy + (act === 3 ? -5 : 1.5), tx, ty, 0.5, M.D);
      b.dot(tx, ty, M.G, 4, 1.5);
      // Far wing, body, near wing.
      b.poly([-5 + dx, cy - 1.5, 2 + dx, cy - 10 - beat, 8 + dx, cy - 11 - beat, 7 + dx, cy - 0.5], M.D, 0.4);
      b.ell(0.5 + dx, cy, 8.5, 3.6, M.A, { bias: 0.08 });
      b.poly([-6 + dx, cy + 0.5, -2 + dx, cy + 7 + beat * 0.8, 5 + dx, cy + 8.5 + beat, 8 + dx, cy + 0.5], M.A, (x, y) => 0.75 - (y - cy) * 0.05);
      b.poly([-4 + dx, cy + 4 + beat * 0.5, -2 + dx, cy + 7 + beat * 0.8, 5 + dx, cy + 8.5 + beat, 3 + dx, cy + 6 + beat * 0.8], M.B, 0.5, { rim: false });
      // Head fins, eye, gill marks and spots.
      b.limb(-7 + dx, cy - 1, -11 + dx, cy - 0.2, 0.9, M.A);
      b.limb(-6.5 + dx, cy + 1.6, -10.5 + dx, cy + 2.8, 0.9, M.A);
      b.dot(-5.6 + dx, cy - 1, M.white, 4, 2); b.dot(-6 + dx, cy - 0.8, M.dark, 0, 1);
      for (const [x, y] of [[-1, -1.6], [2, -1.2], [4.5, -0.4]]) b.dot(x + dx, cy + y, M.G, 4, 1);
      if (act === 3) b.line(-7 + dx, cy + 0.8, -9 + dx, cy + 1.2, M.red, 1);
    },
  },

  // A giant seahorse upright in the water: a coronet, a long snout, a ribbed belly and a curled tail.
  seahorse: {
    h: 38,
    draw(b, M, f, act) {
      const bob = cyc(f) * 1, dx = act === 3 ? -3 : act === 2 ? 2 : 0, y = -bob;
      b.ell(1, -0.8, 9, 1.4, M.white, { rim: false, bias: -0.2 });
      // Curled tail.
      const tail = [[2, -10], [4, -6.5], [3, -3.4], [-0.5, -2.6], [-2, -4.8], [-0.2, -6]];
      for (let i = 1; i < tail.length; i++) b.limb(tail[i - 1][0], tail[i - 1][1] + y, tail[i][0], tail[i][1] + y, 2 - i * 0.24, M.A);
      // Fluttering back fin.
      b.poly([5, -20 + y, 10 + cyc(f * 2) * 1, -18.5 + y, 10.5 - cyc(f * 2) * 1, -14 + y, 5, -13 + y], M.G, 0.6);
      // Belly and neck, ribbed.
      b.ell(2, -15 + y, 4.8, 6.2, M.A, { bias: 0.04 });
      b.limb(1, -19 + y, -1 + dx * 0.6, -25 + y, 3, M.A);
      b.ell(-0.6, -14.5 + y, 2.4, 4.8, M.B, { rim: false });
      for (let i = 0; i < 5; i++) b.line(-2.4, -18 + i * 2 + y, 5.6, -18.4 + i * 2 + y, M.D, 1, 0.6);
      // Head, snout, eye, coronet.
      b.ell(-1.5 + dx, -27 + y, 4, 3.4, M.A);
      b.limb(-4 + dx, -26.4 + y, -10 + dx, -24.6 + y, 1.2, M.A);
      b.ell(-10.4 + dx, -24.4 + y, 1.2, 1.6, M.B);
      b.dot(-2.8 + dx, -28 + y, M.white, 4, 2); b.dot(-3.2 + dx, -27.8 + y, M.dark, 0, 1);
      for (const [x, h] of [[-2.5, 3.4], [0, 4.6], [2, 3.2]]) b.poly([x - 1 + dx, -29.6 + y, x + 0.4 + dx, -30 - h + y, x + 1.2 + dx, -29.4 + y], M.G, 0.7);
      // A jet of brine on the strike.
      if (act === 3) for (let i = 0; i < 4; i++) b.dot(-13 - i * 1.6, -23.6 + i * 0.9 + y, M.white, 4, 1.5);
    },
  },

  // A round night owl: a pale face disc, huge glowing eyes, ear tufts; wings flare wide to dive.
  owl: {
    draw(b, M, f, act) {
      const hop = act === 1 ? Math.max(0, cyc(f)) * 1.6 : 0, y = -hop;
      const spread = act === 2 ? 1 : act === 3 ? 0.6 : act === 1 ? Math.max(0, cyc(f)) * 0.4 : 0;
      const lean = act === 3 ? -3 : 0;
      // Talons on the perch.
      for (const x of [-3, 2]) { b.line(x + lean, -2 + y, x - 1.5 + lean, 0 + y * 0.2, M.bone, 3, 0.6); b.line(x + lean, -2 + y, x + 1 + lean, 0 + y * 0.2, M.bone, 3, 0.6); }
      // Wings: folded at the sides, or spread wide.
      for (const s of [-1, 1]) {
        if (spread > 0.1) {
          const wx = s * (8 + spread * 6), wy = -16 - spread * 4 + y;
          b.poly([s * 4 + lean, -15 + y, wx + lean, wy, wx + s * 1.5 + lean, wy + 5, s * 8 + lean, -5 + y, s * 4 + lean, -6 + y], M.D, (x2) => 0.5 - Math.abs(x2) * 0.02);
          for (let k = 0; k < 3; k++) b.line(s * 5 + lean, -9 + y - k * 2, wx + lean - s * k, wy + 4 - k, M.A, 1, 0.6);
        } else b.ell(s * 5.5 + lean, -9.5 + y, 3.4, 6.5, M.D);
      }
      b.ell(0 + lean, -10.5 + y, 7, 8.8, M.A);
      // Chevrons on the breast.
      for (let k = 0; k < 6; k++) { const x = -3 + (k % 3) * 3 + lean, yy = -7 - Math.floor(k / 3) * 2.6 + y; b.line(x - 0.8, yy - 0.6, x, yy, M.D, 1); b.line(x, yy, x + 0.8, yy - 0.6, M.D, 1); }
      // Ear tufts and face disc.
      b.poly([-5.5 + lean, -17 + y, -6.5 + lean, -22 + y, -3 + lean, -18 + y], M.A, 0.6);
      b.poly([2.5 + lean, -18 + y, 4.5 + lean, -22.5 + y, 4.5 + lean, -17 + y], M.A, 0.3);
      b.ell(-1 + lean, -14.5 + y, 5.8, 4.4, M.B, { bias: 0.1 });
      const blink = act === 0 && Math.floor(f) === 2;
      for (const ex of [-3.4, 1.4]) {
        if (blink) { b.line(ex - 1.6 + lean, -14.6 + y, ex + 1.6 + lean, -14.6 + y, M.D, 1, 0.8); continue; }
        b.ell(ex + lean, -14.6 + y, 2.1, 2.1, M.G, { rim: false, bias: 0.3 });
        b.dot(ex - 0.5 + lean, -15.1 + y, M.dark, 0, act >= 2 ? 1 : 2);
      }
      b.poly([-1.6 + lean, -13.4 + y, -1 + lean, -10.8 + y, -0.4 + lean, -13.4 + y], M.bone, 0.8);
      if (act >= 2) { b.line(-6 + lean, -17 + y, -2.6 + lean, -16 + y, M.D, 0); b.line(4 + lean, -17 + y, 0.6 + lean, -16 + y, M.D, 0); }
    },
  },

  // A stilt-legged wader: long legs, an S neck and a dagger bill that stabs.
  heron: {
    h: 32,
    draw(b, M, f, act) {
      const st = act === 1 ? cyc(f) : 0;
      const tuck = act === 0 && Math.floor(f) >= 2;
      // Legs: one tucked up now and then while it waits.
      b.line(1, -12, 0 + st * 2.5, 0, M.D, 1, 0.7);
      b.line(0 + st * 2.5, 0, -1.6 + st * 2.5, 0, M.D, 1, 0.6);
      if (tuck) { b.line(3, -12, 5, -8, M.D, 1, 0.7); b.line(5, -8, 2.5, -7, M.D, 1, 0.6); }
      else { b.line(3, -12, 3.5 - st * 2.5, 0, M.D, 1, 0.7); b.line(3.5 - st * 2.5, 0, 1.6 - st * 2.5, 0, M.D, 1, 0.6); }
      // Body and tail plumes.
      b.poly([8, -16, 12.5, -12, 11, -11.5, 7, -13], M.B, 0.35);
      b.ell(2.5, -15, 6.5, 3.8, M.A);
      b.ell(3.5, -15.5, 4.5, 2.4, M.D, { rim: false, bias: 0.1 });
      // Neck and head: pulled back to wind up, a stab forward to strike.
      const hx = act === 2 ? -1 : act === 3 ? -9 : -4.5 + (act === 0 ? cyc(f, 0.25) * 0.6 : 0), hy = act === 2 ? -23 : act === 3 ? -16.5 : -25;
      b.limb(-2.5, -16.5, (-2.5 + hx) / 2 + (act === 3 ? -1 : 1.5), (-16.5 + hy) / 2 - 1, 1, M.A);
      b.limb((-2.5 + hx) / 2 + (act === 3 ? -1 : 1.5), (-16.5 + hy) / 2 - 1, hx, hy + 1, 0.9, M.A);
      b.ell(hx, hy, 2.4, 1.9, M.A);
      b.line(hx + 1, hy - 1.6, hx + 5, hy - 2.6, M.G, 1, 0.5);   // crest plume
      const bl = act === 3 ? 9 : 7.5;
      b.poly([hx - 1.5, hy - 0.6, hx - 1.5 - bl, hy + 0.4, hx - 1.5, hy + 0.8], M.G, 0.6);
      b.dot(hx - 0.6, hy - 0.5, M.dark, 0, 1);
    },
  },

  // A drifting sheet of a ghost: hollow eyes, a moaning mouth, a wavy hem; it swoops with its arms out.
  ghost: {
    fast: 4, h: 32,
    draw(b, M, f, act) {
      const cy = -6 + cyc(f) * 1.5, lean = act === 3 ? -3 : act === 2 ? 1 : 0;
      // Hem: a wavy, rippling edge.
      const pts: number[] = [-7 + lean, cy - 12];
      for (let i = 0; i <= 6; i++) {
        const x = -7 + lean * 0.4 + i * 14 / 6 + (i === 6 ? 2 : 0), y = cy + (i % 2 ? -1.5 : 1.5) + Math.sin(f * 1.6 + i) * 1;
        pts.push(x + (i === 6 ? 3 : 0), y);
      }
      pts.push(7 + lean * 0.5, cy - 12);
      b.poly(pts, M.A, (x, y) => 0.7 - (y - cy + 12) * 0.025 - x * 0.02);
      b.ell(0 + lean, cy - 12, 7, 7, M.A, { bias: 0.1 });
      // Arms: drooping, raised to wind up, reaching to swoop.
      for (const s of [-1, 1]) {
        const ax = act === 3 ? -11 - (s > 0 ? 0 : 2) : s * 9, ay = act === 2 ? cy - 20 : act === 3 ? cy - 9 : cy - 6 + Math.sin(f + s) * 1;
        b.limb(s * 5 + lean, cy - 9, ax + lean, ay, 1.4, M.A);
      }
      // Face.
      const glow = act >= 2 ? M.red : M.dark;
      b.ell(-3 + lean, cy - 13.5, 1.5, 2.1, M.dark, { rim: false });
      b.ell(1.6 + lean, cy - 13.5, 1.5, 2.1, M.dark, { rim: false });
      b.dot(-3 + lean, cy - 13.8, glow, act >= 2 ? 3 : 1, 1); b.dot(1.6 + lean, cy - 13.8, glow, act >= 2 ? 3 : 1, 1);
      const mo = act >= 2 ? 2 : 1 + cyc(f) * 0.3;
      b.ell(-0.6 + lean, cy - 9.2, 1.2, mo, M.dark, { rim: false });
      for (let i = 0; i < 3; i++) b.dot(-6 + i * 5 + Math.sin(f + i) * 1.5, cy - 20 - ((f + i * 1.3) % 4) * 1.2, M.G, 4, 1);
    },
  },

  // A rattling skeleton with a notched blade: glowing sockets, a chattering jaw; it hacks overhead.
  skeleton: {
    h: 36,
    draw(b, M, f, act) {
      const st = act === 1 ? cyc(f) : 0, bob = act === 1 ? Math.abs(cyc(f)) * 0.6 : 0;
      const y = -bob;
      // Legs.
      b.limb(0.5, -9 + y, -1.2 + st * 2, -4.5 + y, 0.55, M.bone); b.limb(-1.2 + st * 2, -4.5 + y, -0.6 + st * 3, 0, 0.5, M.bone);
      b.limb(2, -9 + y, 3.4 - st * 2, -4.5 + y, 0.55, M.bone); b.limb(3.4 - st * 2, -4.5 + y, 3 - st * 3, 0, 0.5, M.bone);
      b.ell(-1.2 + st * 3, -0.4, 1.4, 0.6, M.bone); b.ell(2.6 - st * 3, -0.4, 1.4, 0.6, M.bone);
      // Pelvis, spine and ribs.
      b.ell(1.2, -9.5 + y, 2.6, 1.4, M.bone);
      b.line(1, -10 + y, 0.6, -18 + y, M.bone, 2, 0.8);
      for (let k = 0; k < 3; k++) {
        const ry = -16.5 + k * 1.8 + y, w = 3.6 - k * 0.5;
        b.ell(0.6, ry, w, 0.7, M.bone, { rim: false });
        b.ell(0.6, ry + 0.2, w - 0.9, 0.35, M.dark, { rim: false });
      }
      // Back arm (a round shield of rusted metal).
      b.limb(3, -17 + y, 5, -12.5 + y, 0.5, M.bone);
      b.ell(5.4, -12.5 + y, 2.6, 3, M.metal);
      b.dot(5.4, -12.5 + y, M.D, 1, 1);
      // Skull: dark sockets with a glow, a jaw that chatters while it waits.
      const jaw = act === 0 && Math.floor(f) % 2 ? 0.7 : act >= 2 ? 1 : 0;
      b.ell(-0.4, -21.5 + y, 3.4, 3.1, M.bone);
      b.rect(-2.6, -19.4 + y + jaw, 3.6, 1.4, M.bone, 3);
      for (let i = 0; i < 3; i++) b.dot(-2.4 + i * 1.2, -19.6 + y + jaw * 0.5, M.dark, 0, 1);
      b.ell(-1.8, -22 + y, 1, 1.1, M.dark, { rim: false }); b.ell(0.8, -22 + y, 1, 1.1, M.dark, { rim: false });
      b.dot(-1.8, -22 + y, M.G, 4, 1); b.dot(0.8, -22 + y, M.G, 4, 1);
      // Sword arm: low guard, raised overhead, hacked down in front.
      const hx = act === 2 ? 0 : act === 3 ? -6 : -4, hy = act === 2 ? -27 : act === 3 ? -11 : -12;
      b.limb(-1.5, -17 + y, (hx - 1.5) / 2 - 1, (hy - 17) / 2 + y * 0.5, 0.5, M.bone);
      b.limb((hx - 1.5) / 2 - 1, (hy - 17) / 2 + y * 0.5, hx, hy + y, 0.5, M.bone);
      const [bx, by] = act === 2 ? [3, -36] : act === 3 ? [-15, -6] : [-7, -21];
      b.line(hx, hy + y, bx, by + y, M.metal, 3, 0.9);
      b.line(hx - 1, hy + y + 1, hx + 1, hy + y - 1, M.D, 1, 0.6);
    },
  },

  // A long, low lizard with a crest down its back; a frill fans open as it lunges to bite.
  lizard: {
    w: 38,
    draw(b, M, f, act) {
      const st = act === 1 ? cyc(f) : 0, wig = act === 1 ? cyc(f, 0.25) * 0.8 : 0;
      const lunge = act === 3 ? -3 : act === 2 ? 1 : 0, up = act === 2 ? -2.5 : 0;
      // Tail: long and tapering, swaying.
      const ts = Math.sin(f * 1.5) * (act === 0 ? 1.2 : 2);
      b.poly([7, -6.5, 13, -5 + ts * 0.5, 18, -3 + ts, 19, -2.5 + ts, 13, -3, 7, -3.2], M.A, 0.45);
      // Legs: splayed, elbows out, diagonal pairs stepping.
      const leg = (x: number, ph: number, m: number) => {
        const lift = ph * 1.2;
        b.limb(x, -4.5, x - 1.5 + ph * 1.5, -2.8 - lift, 0.8, m);
        b.limb(x - 1.5 + ph * 1.5, -2.8 - lift, x - 2 + ph * 2.5, -0.3, 0.7, m);
        for (const dx of [-0.8, 0, 0.8]) b.dot(x - 2 + ph * 2.5 + dx - 0.6, -0.2, M.bone, 3, 1);
      };
      leg(6, -st, M.D); leg(-4 + lunge, st, M.D);
      b.ell(1 + lunge * 0.4, -5.2 + wig * 0.3, 8.5, 3.2, M.A);
      b.ell(1 + lunge * 0.4, -3.8, 7, 1.4, M.B, { rim: false });
      // Crest: a row of accent spines.
      for (let k = 0; k < 6; k++) {
        const x = -5 + k * 2.4 + lunge * 0.4, y = -8 + Math.abs(k - 2) * 0.25 + wig * 0.3;
        b.poly([x - 0.9, y + 0.6, x + 0.2, y - 2.2 - (k % 2) * 0.6, x + 1, y + 0.6], M.G, 0.4);
      }
      leg(8, st, M.A); leg(-2 + lunge, -st, M.A);
      // Frill: fanned open in the wind-up and the bite.
      const hx = -9 + lunge, hy = -6.5 + up;
      if (act >= 2) {
        b.poly([hx + 2, hy - 1, hx + 1, hy - 8, hx + 4, hy - 7.5, hx + 6, hy - 4.5, hx + 5.5, hy + 2, hx + 2, hy + 2], M.G, 0.55);
        for (let k = 0; k < 3; k++) b.line(hx + 2.5, hy, hx + 1.6 + k * 1.6, hy - 7 + k * 1.2, M.D, 1, 0.6);
      }
      b.limb(-5 + lunge, -6, hx + 1.5, hy, 1.8, M.A);
      b.ell(hx, hy, 3.6, 2.4, M.A);
      b.poly([hx - 2.5, hy - 1.4, hx - 6, hy + 0.2, hx - 2, hy + 1.4], M.A, 0.6);
      b.dot(hx - 0.4, hy - 1, M.eye, 4, 1); b.dot(hx - 0.6, hy - 1.2, M.dark, 0, 1);
      if (act === 3) b.poly([hx - 5.5, hy + 0.6, hx - 1.8, hy + 0.8, hx - 4, hy + 2.6], M.red, 0.1);
      if (act === 0 && Math.floor(f) === 2) { b.line(hx - 5.8, hy + 0.4, hx - 8, hy + 0.4, M.red, 2, 0.5); b.dot(hx - 8.6, hy, M.red, 2, 1); b.dot(hx - 8.6, hy + 0.8, M.red, 2, 1); }
    },
  },

  // A living heap of stone: a hunched boulder torso split by glowing seams, a small head sunk between
  // heavy shoulders, and great fists that float free of it; it raises one high and hammers it down.
  elemental: {
    w: 40, h: 36,
    draw(b, M, f, act) {
      const hov = cyc(f) * 0.7, lf = cyc(f, 0.5) * 0.9;
      const lean = act === 3 ? -2.5 : act === 2 ? 1 : 0;
      // Rubble it hovers over, and the glow under it.
      b.ell(0, -0.8, 8, 1.5, M.G, { rim: false, bias: -0.15 });
      for (const [x, y, r2] of [[-5, -3, 1.8], [4.5, -3.6, 1.6], [0, -2.4, 1.3]]) b.ell(x + lean * 0.3, y + hov * 0.5, r2, r2 * 0.8, M.D);
      const ty = -5 + hov;
      // Shoulders and hips: a heap of boulders.
      b.ell(0.5 + lean * 0.5, ty - 3, 4.5, 3.4, M.D);
      b.ell(0 + lean, ty - 10, 8.2, 6.4, M.D, { bias: 0.08 });
      b.ell(-6 + lean, ty - 14, 4.2, 3.6, M.D, { bias: 0.1 });
      b.ell(6.5 + lean, ty - 13.5, 4.4, 3.8, M.D, { bias: 0.05 });
      // Seams of glow between the stones.
      b.line(-4 + lean, ty - 15, -1.5 + lean, ty - 10, M.G, 4, 0.7);
      b.line(-1.5 + lean, ty - 10, -3 + lean, ty - 5, M.G, 3, 0.6);
      b.line(-1.5 + lean, ty - 10, 3.5 + lean, ty - 8, M.G, 4, 0.6);
      b.line(3.5 + lean, ty - 8, 5 + lean, ty - 4, M.G, 3, 0.5);
      b.line(2.5 + lean, ty - 15, 3.5 + lean, ty - 8, M.G, 3, 0.5);
      b.ell(-0.6 + lean, ty - 9.6, 1.8, 1.6, M.G, { rim: false, bias: 0.45 });
      for (const [x, y] of [[-6.5, -15.5], [6, -15.5], [-5, -8], [4, -11.5]]) b.dot(x + lean, ty + y, M.A, 3, 1);
      // Head: a small boulder sunk between the shoulders, a glowing brow slit.
      const hx = -2.5 + lean * 1.3, hy = ty - 17.5;
      b.ell(hx, hy, 3.4, 2.9, M.D, { bias: 0.1 });
      b.rect(hx - 2.6, hy - 0.4, 4, 0.9, M.G, 4);
      b.dot(hx - 2.4, hy - 0.4, M.white, 4, 1); b.dot(hx + 0.2, hy - 0.4, M.white, 4, 1);
      // Fists: big, floating, a trail of embers back to the shoulder.
      const fists: [number, number][] = act === 2 ? [[-6, ty - 27], [12.5, ty - 8 + lf]] : act === 3 ? [[-16, ty - 3], [12.5, ty - 9]] : [[-12.5, ty - 6 + lf], [12.5, ty - 7 - lf]];
      for (const [i, [x, y]] of fists.entries()) {
        const sx = i ? 8 + lean : -8 + lean, sy = ty - 14;
        for (let k = 1; k < 4; k++) b.dot(sx + (x - sx) * k / 4, sy + (y - sy) * k / 4, M.G, 4, 1);
        b.ell(x, y, 4, 3.5, M.D, { bias: 0.08 });
        b.ell(x - 0.8, y - 0.8, 2.4, 1.6, M.A, { rim: false, bias: 0.05 });
        b.line(x - 2.5, y + 0.6, x + 1, y + 1.6, M.G, 3, 0.5);
      }
      if (act === 3) for (let k = 0; k < 6; k++) b.dot(-19 + k * 1.3, ty + 1 - (k % 3) * 1.8, M.G, 4, 1);
    },
  },

  // A sleek big cat: pointed tufted ears, a long curling tail; it crouches, then pounces claws first.
  cat: {
    w: 38,
    draw(b, M, f, act) {
      const st = act === 1 ? wv(STEP, f) : 0;
      const crouch = act === 2 ? 2 : 0, pounce = act === 3 ? 1 : 0;
      const by = -9 + crouch - pounce * 2, lean = -pounce * 3;
      // Tail: a long S-curve, swishing.
      const sw = Math.sin(f * Math.PI / 2) * (act === 0 ? 2 : 1.2);
      b.limb(9, by - 1, 13, by - 2 + sw * 0.4, 1.1, M.A);
      b.limb(13, by - 2 + sw * 0.4, 15 + sw * 0.4, by - 7, 1, M.A);
      b.limb(15 + sw * 0.4, by - 7, 13.5 + sw, by - 10, 0.9, M.D);
      // Legs: jointed, with paws; the hind leg bends back at the hock.
      const hind = (x: number, ph: number, m: number) => {
        const fy = 0, kx = x + 1.6, ky = by + 4.5;
        b.limb(x, by + 0.5, kx, ky, 1.3, m); b.limb(kx, ky, x - 0.6 + ph * 1.6, fy - 0.6, 0.85, m);
        b.ell(x - 1 + ph * 1.6, -0.5, 1.4, 0.7, m);
      };
      const fore = (x: number, ph: number, m: number) => {
        b.limb(x, by + 0.5, x - 0.4 + ph * 0.8, (by + 0.5) / 2 - 0.5, 1.1, m); b.limb(x - 0.4 + ph * 0.8, (by + 0.5) / 2 - 0.5, x - 0.8 + ph * 1.6, -0.6, 0.85, m);
        b.ell(x - 1.4 + ph * 1.6, -0.5, 1.4, 0.7, m);
      };
      hind(7.5, st - 0.5, M.D);
      if (!pounce) fore(-5, 0.5 - st, M.D);
      // Body: long and low, deep chest.
      b.ell(2 + lean, by, 8.5, 3.6, M.A);
      b.ell(-4.5 + lean, by - 0.2, 4.4, 4, M.A);
      b.ell(2 + lean, by + 1.8, 6, 1.4, M.B, { rim: false });
      // Spots or stripes in the accent.
      for (let k = 0; k < 5; k++) b.dot(-3 + k * 2.6 + lean, by - 2 + (k % 2) * 1.4, M.D, 1, 1);
      // Near legs (paws forward and claws out on the pounce).
      hind(9.5 + lean * 0.3, 0.5 - st, M.A);
      if (pounce) { b.limb(-6 + lean, by, -14, by - 1, 1.2, M.A); b.limb(-5 + lean, by + 1, -13, by + 2.5, 1.2, M.A); for (const y of [-1.8, -0.6, 2, 3.2]) b.line(-14.5, by + y, -16, by + y + 0.5, M.bone, 4, 0.4); }
      else fore(-6.5, st - 0.5, M.A);
      // Head: round, with tall tufted ears, slit eyes.
      const hx = -10 + lean, hy = by - 3;
      b.ell(hx, hy, 3.8, 3.4, M.A);
      b.poly([hx - 2.6, hy - 2, hx - 2.4, hy - 7, hx - 0.6, hy - 2.8], M.A, 0.6);
      b.poly([hx + 0.4, hy - 2.8, hx + 1.6, hy - 7.2, hx + 2.6, hy - 1.8], M.A, 0.3);
      b.line(hx - 2.4, hy - 7, hx - 2.4, hy - 8.6, M.dark, 0); b.line(hx + 1.6, hy - 7.2, hx + 1.8, hy - 8.8, M.dark, 0);
      b.ell(hx - 2.8, hy + 1, 2, 1.6, M.B);
      b.dot(hx - 4.6, hy + 0.4, M.dark, 0, 1);
      b.ell(hx - 1.6, hy - 0.8, 1, 0.8, M.G, { rim: false, bias: 0.4 });
      b.rect(hx - 1.7, hy - 1.4, 0.4, 1.2, M.dark, 0);
      if (act >= 2) { b.poly([hx - 4.6, hy + 1.6, hx - 1.4, hy + 2, hx - 3.4, hy + 3.8], M.red, 0.1); b.dot(hx - 4, hy + 2, M.white, 4, 1); b.dot(hx - 2.2, hy + 2.2, M.white, 4, 1); }
    },
  },

  // A shaggy giant ape of the peaks: long arms to the ground, a dark face, fangs; it hammers with both fists.
  yeti: {
    w: 36, h: 40,
    draw(b, M, f, act) {
      const st = act === 1 ? cyc(f) : 0, br = act === 0 ? cyc(f) * 0.5 : 0;
      // Legs: short and thick.
      b.cyl(-4 + st, -8, 4, 8, M.A); b.cyl(2.5 - st, -8, 4, 8, M.A);
      b.ell(-2.2 + st, -0.8, 3, 1.2, M.D); b.ell(4.4 - st, -0.8, 3, 1.2, M.D);
      // Back arm.
      const raise = act === 2, slam = act === 3;
      const back: [number, number] = raise ? [4, -36] : slam ? [-10, -4] : [9 - st, -3];
      b.limb(6, -21, (6 + back[0]) / 2 + 2, (-21 + back[1]) / 2, 2, M.D);
      b.limb((6 + back[0]) / 2 + 2, (-21 + back[1]) / 2, back[0], back[1], 1.8, M.D);
      b.ell(back[0], back[1], 2.8, 2.4, M.D);
      // Torso: a heaving shaggy barrel with a pale belly.
      b.ell(1, -16 - br * 0.5, 8.5 + br * 0.4, 9.5, M.A);
      b.ell(-0.5, -14 - br * 0.5, 5, 6, M.B, { rim: false, bias: 0.15 });
      for (let k = 0; k < 9; k++) { const a = Math.PI * (0.65 + k * 0.17), x = 1 + Math.cos(a) * 8.5, y = -16 + Math.sin(a) * 9.5; b.poly([x - 1.2, y, x + Math.cos(a) * 2.2, y + Math.sin(a) * 2.2, x + 1.2, y], M.A, 0.5); }
      // Head: a dark face under a white shag.
      const hx = -3, hy = -27 - br * 0.5;
      b.ell(hx + 1, hy - 0.5, 5, 4.4, M.A);
      b.ell(hx - 0.8, hy + 1, 3.2, 2.6, M.D, { bias: 0.1 });
      b.dot(hx - 2, hy, M.G, 4, 1); b.dot(hx + 0.2, hy, M.G, 4, 1);
      b.line(hx - 3.2, hy - 1.2, hx - 1.2, hy - 0.6, M.dark, 0);
      const mo = act >= 2 ? 1.6 : 0.6;
      b.ell(hx - 1, hy + 2.4, 1.8, mo, M.red, { rim: false });
      b.dot(hx - 2.2, hy + 2, M.white, 4, 1); b.dot(hx + 0.2, hy + 2, M.white, 4, 1);
      // Near arm: a long knuckle-walker's arm.
      const near: [number, number] = raise ? [-6, -37] : slam ? [-14, -4] : [-11 + st, -2];
      b.limb(-5, -21, (-5 + near[0]) / 2 - 2, (-21 + near[1]) / 2, 2.2, M.A);
      b.limb((-5 + near[0]) / 2 - 2, (-21 + near[1]) / 2, near[0], near[1], 2, M.A);
      b.ell(near[0], near[1], 3.2, 2.8, M.A);
      if (slam) for (let k = 0; k < 6; k++) b.dot(-18 + k * 2, -1 - (k % 2) * 2.2, M.white, 4, 1);
    },
  },

  // A mountain ram: a round woolly body on thin dark legs, a long face and great spiral horns; it
  // rears back and butts.
  ram: {
    w: 34,
    draw(b, M, f, act) {
      const st = act === 1 ? wv(STEP, f) : 0;
      const back = act === 2 ? 2.5 : act === 3 ? -3 : 0, low = act === 2 ? 1 : act === 3 ? 2.5 : 0;
      const bx = back * 0.3;
      // Far legs.
      b.limb(6 + bx, -7, 6.5 + bx, -1 + st * 0.5, 0.8, M.dark); b.limb(-3 + bx, -7, -3.5 + bx, -1 + (1 - st) * 0.5, 0.8, M.dark);
      // Woolly body: a fleece of overlapping curls.
      b.ell(2 + bx, -10.5, 8.2, 5.2, M.B);
      for (let k = 0; k < 6; k++) b.ell(-4.5 + k * 2.6 + bx, -15 + (k % 2) * 0.6, 2.1, 1.7, M.B, { bias: 0.05 });
      for (let k = 0; k < 4; k++) b.ell(-5.5 + k * 4.4 + bx, -6.2, 2, 1.5, M.B, { bias: -0.05 });
      for (let k = 0; k < 9; k++) b.dot(-3 + (k % 3) * 3.6 + bx + (k > 2 && k < 6 ? 1.6 : 0), -13.5 + Math.floor(k / 3) * 2.6, M.A, 2, 1);
      b.poly([9.5 + bx, -13, 11.8 + bx, -12.4, 10.2 + bx, -10], M.B, 0.4);
      // Near legs: thin and dark, with hooves.
      b.limb(8 + bx, -7, 8.5 + bx - st, 0 - 0.6, 0.9, M.D); b.limb(-1 + bx, -7, -1.5 + bx + st, -0.6, 0.9, M.D);
      for (const x of [8.5 - st, -1.5 + st]) b.ell(x + bx, -0.5, 1.1, 0.6, M.dark);
      // Head: a long grey-brown face, lowered to butt.
      const hx = -7.5 + back, hy = -14 + low;
      b.limb(-4 + bx, -12.5, hx + 1.5, hy + 0.5, 1.8, M.A);
      b.ell(hx, hy, 2.8, 2.5, M.A);
      b.poly([hx - 1.6, hy - 1.2, hx - 5.4, hy + 1.6, hx - 5, hy + 2.8, hx - 1, hy + 2], M.A, 0.55);
      b.dot(hx - 5.1, hy + 1.8, M.dark, 0, 1);
      b.poly([hx - 1.6, hy + 2.4, hx - 1.2, hy + 4.8, hx, hy + 2.4], M.A, 0.3);
      b.dot(hx - 1.4, hy - 0.8, M.eye, 4, 1); b.dot(hx - 1.6, hy - 1, M.dark, 0, 1);
      // Horn: a thick spiral curling back and down round the ear (it leads on the butt).
      const cx2 = hx + 2.4, cy2 = hy - 0.4;
      let px = hx - 0.4, py = hy - 2.2;
      for (let k = 1; k <= 10; k++) {
        const a = -Math.PI * 0.75 + k * 0.62, rad = 4.4 - k * 0.3;
        const nx = cx2 + Math.cos(a) * rad, ny = cy2 + Math.sin(a) * rad;
        b.limb(px, py, nx, ny, 1.35 - k * 0.08, M.bone);
        px = nx; py = ny;
      }
      for (let k = 0; k < 4; k++) { const a = -Math.PI * 0.75 + (k * 2 + 1.5) * 0.62, rad = 4.4 - (k * 2 + 1.5) * 0.3; b.dot(cx2 + Math.cos(a) * rad, cy2 + Math.sin(a) * rad, M.bone, 1, 1); }
      if (act === 3) for (let k = 0; k < 4; k++) b.dot(hx - 6 - k * 0.6, hy - 3 + k * 2, M.white, 4, 1);
    },
  },

  // A cloud of glowing bugs that drifts and darts as one; it bunches up and stings.
  swarm: {
    fast: 8,
    draw(b, M, f, act) {
      const n = 12, cy = -13 + cyc(f / 2) * 1.2;
      const tight = act === 2 ? 0.45 : act === 3 ? 0.6 : 1, shift = act === 3 ? -9 : 0;
      for (let i = 0; i < n; i++) {
        const a = i * 2.39996 + f * (0.35 + (i % 3) * 0.12) * (i % 2 ? 1 : -1);
        const rad = (4 + (i * 5 % 7) * 1.2) * tight;
        const x = Math.cos(a) * rad * 1.15 + shift * (1 - i / n * 0.5), y = cy + Math.sin(a * 0.7 + i * 1.9) * rad * 0.85;
        if (i % 3 === 0) b.dot(x + 2.4, y + 0.8, M.G, 2, 1);   // a fading spark behind it
        // A glowing tail, a dark head and a flick of wing.
        b.ell(x + 0.5, y + 0.3, 1.9, 1.6, M.G, { rim: false, bias: 0.35 });
        b.ell(x - 1.1, y - 0.3, 1, 0.9, M.dark, { rim: false });
        b.ell(x - 0.2, y - 1.4 - (i + Math.floor(f)) % 2 * 0.4, 1.3, 0.6, M.white, { rim: false, bias: 0.2 });
      }
    },
  },

  // A giant snail: a spiral shell, a long glistening foot, eye stalks that sway; it spits a slime glob.
  snail: {
    w: 34,
    draw(b, M, f, act) {
      const stretch = act === 1 ? cyc(f) * 1.2 : 0, tuck = act === 2;
      // Slime trail.
      for (let k = 0; k < 4; k++) b.dot(11 + k * 2.4, -0.4, M.B, 3, 1);
      // Foot.
      b.ell(-1 + stretch * 0.3, -2, 11 + stretch, 2.2, M.B, { bias: 0.1 });
      // Head and eye stalks.
      const hx = tuck ? -6 : -10 - stretch * 0.5, hy = -4.5;
      b.limb(-5, -3.5, hx, hy, 1.8, M.B);
      for (const [dx, k] of [[-2, 0], [1, 1]] as const) {
        const sx = hx + dx * 0.5, sway = Math.sin(f * 1.2 + k) * (act === 0 ? 0.8 : 0.4);
        const tx = sx + dx + sway - (act === 3 ? 2 : 0), ty = tuck ? hy - 3 : hy - 7.5;
        b.line(sx, hy - 1, tx, ty, M.B, 2, 0.6);
        b.ell(tx, ty, 1, 1, M.B, { rim: false });
        b.dot(tx - 0.3, ty, M.dark, 0, 1);
      }
      b.line(hx - 1.8, hy + 1, hx - 0.4, hy + 1.4, M.dark, 0);
      // Shell: a big spiral.
      b.ell(3.5, -10, 7, 7, M.A, { bias: 0.05 });
      let px = 3.5, py = -10;
      for (let k = 1; k <= 22; k++) {
        const a = k * 0.55, rad = k * 0.28;
        const nx = 3.5 + Math.cos(a) * rad, ny = -10 + Math.sin(a) * rad;
        b.line(px, py, nx, ny, M.D, 1, 0.7);
        px = nx; py = ny;
      }
      b.ell(1.5, -13.5, 1.6, 1.1, M.G, { rim: false, bias: 0.5 });
      if (act === 3) { b.ell(-16, -6, 2, 1.6, M.G); b.dot(-13.5, -5.5, M.G, 3, 1); b.dot(-12, -5, M.G, 3, 1); }
    },
  },

  // A little winged fae: a wisp of a figure on four fluttering wings, trailing sparkles; it hurls a spark.
  fairy: {
    fast: 10,
    draw(b, M, f, act) {
      const cy = -15 + cyc(f / 2) * 1.5, fl = Math.abs(cyc(f));
      // Wings: two pairs, beating.
      for (const [dx, dy, rx, ry] of [[4, -5, 5.5, 3.2], [4, 1.5, 4, 2.2]]) {
        b.ell(dx + 1, cy + dy - fl * 2, rx, ry * (0.5 + fl * 0.6), M.white, { rim: false, bias: 0.25 });
        b.ell(dx - 0.5, cy + dy - fl * 1.4, rx * 0.75, ry * (0.45 + fl * 0.5), M.B, { rim: false, bias: 0.3 });
      }
      // Body: a petal dress, legs, arms.
      b.poly([-2.6, cy - 1, 2, cy - 1, 3.8, cy + 5.5, 1, cy + 4.6, -1.2, cy + 5.8, -4.2, cy + 5.2], M.A, 0.5);
      b.line(-1.2, cy + 5.5, -1.8, cy + 9, M.B, 2, 0.7); b.line(1, cy + 5, 1.6, cy + 8.4, M.B, 2, 0.7);
      const ax = act === 2 ? 0 : act === 3 ? -8 : -4, ay = act === 2 ? cy - 8 : act === 3 ? cy - 1 : cy + 3;
      b.line(-2, cy, ax, ay, M.B, 2, 0.7);
      b.line(1.4, cy, 4, cy + 3, M.B, 2, 0.7);
      // Head and hair.
      b.ell(-0.8, cy - 4.2, 3, 3, M.B);
      b.poly([-3.6, cy - 5, -1, cy - 8.4, 3.2, cy - 6, 3.8, cy - 1, 1.6, cy - 4.6, -1.2, cy - 5.4], M.G, 0.6);
      b.dot(-2.4, cy - 4, M.dark, 0, 1);
      b.dot(-3, cy - 2.8, M.red, 3, 1);
      // Sparkle dust, and a spark in the hand on the attack.
      for (let i = 0; i < 5; i++) b.dot(5 + i * 1.8, cy + 7 + ((f + i) % 4) * 1.6, M.G, 4, 1);
      if (act >= 2) { b.ell(ax - 1, ay, act === 3 ? 2.2 : 1.6, act === 3 ? 2.2 : 1.6, M.G, { rim: false, bias: 0.45 }); if (act === 3) for (let i = 0; i < 3; i++) b.dot(ax - 5 - i * 2.4, ay + (i % 2 ? 1 : -1), M.G, 4, 1); }
    },
  },

  // A snapping plant: leafy roots, a thick stem and a toothed trap of a head that lunges and bites.
  flytrap: {
    h: 30,
    draw(b, M, f, act) {
      const sway = cyc(f) * (act === 1 ? 1.5 : 0.8);
      // Roots and base leaves (they scuttle when it moves).
      const sc = act === 1 ? cyc(f, 0.25) : 0;
      for (const [x, dx] of [[-3, -1], [3, 1], [0, 0]]) b.limb(x, -1.5, x + dx * 4 + sc * dx, 0, 0.7, M.D);
      b.ell(-5, -2.5, 5, 1.8, M.D); b.ell(5, -2.5, 5, 1.8, M.D);
      b.ell(-3.5, -3, 3.5, 1.4, M.B, { rim: false });
      // Stem curving up to the head.
      const hx = act === 2 ? -1 + sway : act === 3 ? -11 : -5 + sway, hy = act === 2 ? -19 : act === 3 ? -12 : -17;
      b.limb(1, -2, 2 + sway * 0.5, -9, 1.6, M.D);
      b.limb(2 + sway * 0.5, -9, hx + 3, hy + 2, 1.4, M.D);
      b.ell(3.5 + sway * 0.5, -8, 2.6, 1.2, M.B); b.ell(-0.5 + sway * 0.5, -11, 2.4, 1.1, M.B);
      // The trap: two jaws with teeth; open on the wind-up, slammed shut on the strike.
      const gap = act === 2 ? 4 : act === 3 ? 0.4 : 1.8 + cyc(f) * 0.6;
      b.ell(hx, hy - gap / 2 - 1.6, 5.5, 2.8, M.A);
      b.ell(hx, hy + gap / 2 + 1.4, 5, 2.4, M.A);
      if (gap > 1) b.ell(hx - 0.5, hy, 4.4, gap / 2 + 0.2, M.red, { rim: false, bias: -0.1 });
      for (let k = 0; k < 5; k++) {
        const x = hx - 4 + k * 1.9;
        b.poly([x - 0.6, hy - gap / 2 - 0.2, x, hy - gap / 2 + 1.4, x + 0.6, hy - gap / 2 - 0.2], M.white, 0.9);
        b.poly([x + 0.4, hy + gap / 2 + 0.3, x + 0.9, hy + gap / 2 - 1.2, x + 1.4, hy + gap / 2 + 0.3], M.white, 0.9);
      }
      for (const [x, y] of [[-2, -3.4], [1.5, -2.4], [-0.5, 3.2]]) b.dot(hx + x, hy + y + (y < 0 ? -gap / 2 : gap / 2), M.G, 4, 1);
      b.dot(hx + 3, hy - gap / 2 - 3.2, M.eye, 4, 1);
    },
  },

  // A crawling octopus of the shore: a big mantle, slot-pupiled eyes and curling arms that whip.
  octo: {
    draw(b, M, f, act) {
      const wave = (i: number) => Math.sin(f * Math.PI / 2 + i * 1.3) * (act === 1 ? 1.6 : 1);
      const lift = act === 2 ? -2 : 0;
      // Arms: curling out along the ground.
      for (let i = 0; i < 6; i++) {
        const sx = -4 + i * 1.7, sy = -6 + lift;
        const ex = sx + (i - 2.5) * 3.2, ey = -1;
        const mx = (sx + ex) / 2 + wave(i), my = -2.5;
        b.limb(sx, sy, mx, my, 1.2 - i * 0.04, i % 2 ? M.D : M.A);
        b.limb(mx, my, ex, ey, 0.8, i % 2 ? M.D : M.A);
        b.limb(ex, ey, ex + (i < 3 ? -1.2 : 1.2), ey - 1.6, 0.5, i % 2 ? M.D : M.A);
        b.dot(mx, my + 0.6, M.B, 4, 1);
      }
      // Two arms raised to whip on the attack.
      if (act >= 2) for (const k of [0, 1]) {
        const ex = act === 2 ? -4 + k * 3 : -16 + k * 2, ey = act === 2 ? -22 + k : -9 + k * 2.5;
        b.limb(-3 + k * 2, -8, (ex - 3) / 2, (ey - 10) / 2 - 2, 1, M.A);
        b.limb((ex - 3) / 2, (ey - 10) / 2 - 2, ex, ey, 0.7, M.A);
      }
      // Mantle: a big bulb leaning back, mottled.
      const my = -13 + lift + cyc(f) * 0.6;
      b.ell(2.5, my - 1, 6.2, 7, M.A, { bias: 0.05 });
      b.ell(-1, -7.5 + lift, 5.5, 3, M.A);
      for (let k = 0; k < 5; k++) b.dot(1 + (k % 3) * 2.2, my - 4 + Math.floor(k / 3) * 3, M.G, 3, 1);
      // Eyes with slot pupils.
      for (const ex of [-4.5, -0.5]) {
        b.ell(ex, -8.6 + lift, 1.6, 1.5, M.bone);
        b.rect(ex - 1, -8.8 + lift, 2, 0.6, M.dark, 0);
      }
    },
  },

  // A wrapped tomb walker: arms held out, one eye glowing between the bandages, a loose strip trailing.
  mummy: {
    h: 30,
    draw(b, M, f, act) {
      const st = act === 1 ? cyc(f) * 0.8 : 0, sway = act === 0 ? cyc(f) * 0.5 : 0;
      b.limb(1, -9, 0.5 + st * 2, 0, 1.5, M.A); b.limb(3.5, -9, 4 - st * 2, 0, 1.5, M.A);
      // Torso and head.
      b.ell(2 + sway, -13.5, 4.4, 5.5, M.A);
      b.ell(1 + sway, -21.5, 3.4, 3.6, M.A);
      // Bandage wraps: dark seams across everything.
      for (let k = 0; k < 9; k++) { const y = -24 + k * 2.6; b.line(-2.5 + sway, y + 0.8, 6.5 + sway, y - 0.6, M.D, 1, 0.5); }
      for (const y of [-7, -4, -1.5]) { b.line(-0.5 + st * 2, y, 2.5 + st * 2, y - 0.4, M.D, 1, 0.4); b.line(2.5 - st * 2, y, 5.5 - st * 2, y - 0.4, M.D, 1, 0.4); }
      // The eye.
      b.dot(-0.6 + sway, -22, M.G, 4, 2);
      // Arms: out in front, raised to wind up, thrust on the strike; a loose strip flutters from one.
      const reach = act === 2 ? [-6, -26] : act === 3 ? [-13, -15] : [-9, -17 + sway];
      for (const [k, dy] of [[0, 0], [1, 2.5]] as const) {
        b.limb(0.5 + sway, -16 + dy, reach[0] + k, reach[1] + dy, 1.3, k ? M.D : M.A);
        b.line(-1 + sway, -16 + dy, reach[0] + k + 1, reach[1] + dy, M.D, 1, 0.4);
      }
      const ex = reach[0], ey = reach[1] + 1.5;
      b.line(ex + 2, ey, ex + 3.5 + Math.sin(f * 1.7) * 1.5, ey + 3.5, M.B, 2, 0.8);
      b.line(ex + 3.5 + Math.sin(f * 1.7) * 1.5, ey + 3.5, ex + 3 + Math.sin(f * 1.7 + 1) * 2.5, ey + 6.5, M.B, 2, 0.7);
    },
  },

  // A long many-legged crawler: ringed segments in a sinuous line; it rears its head and strikes down.
  centipede: {
    w: 40,
    draw(b, M, f, act) {
      const n = 8, rear = act === 2 ? 1 : 0, strike = act === 3 ? 1 : 0;
      const pts: [number, number][] = [];
      for (let i = 0; i < n; i++) {
        const t = i / (n - 1);
        let x = -11 + i * 3.6, y = -3.2 + Math.sin(f * Math.PI / 2 * (act === 1 ? 1 : 0.4) + i * 0.9) * (act === 1 ? 0.9 : 0.4);
        if (i < 3) { y -= (rear * (3 - i) * 3.6) + (strike ? (3 - i) * 0.6 : 0); x += rear * (3 - i) * 1.2 - strike * (3 - i) * 1.4; }
        pts.push([x, y]); void t;
      }
      // Legs: a pair per segment, rippling.
      pts.forEach(([x, y], i) => {
        if (i === 0) return;
        const ph = Math.sin(f * Math.PI / 2 * (act === 1 ? 2 : 0.6) + i * 1.1) * 1.2;
        const gy = i < 3 && (rear || strike) ? y + 2.4 : 0;
        b.line(x, y + 1, x - 1.2 + ph, gy, M.D, 1, 0.45);
        b.line(x + 0.6, y + 1, x + 1.8 - ph, gy, M.dark, 1, 0.45);
      });
      // Segments, tail first, head on top.
      for (let i = n - 1; i >= 0; i--) {
        const [x, y] = pts[i];
        b.ell(x, y, 2.6 - (i === n - 1 ? 0.6 : 0), 2.3, i % 2 ? M.A : M.D);
        b.dot(x - 0.6, y - 1.2, M.G, 4, 1);
      }
      const [hx, hy] = pts[0];
      // Tail forcipules, antennae and mandibles.
      const [tx, ty] = pts[n - 1];
      b.line(tx + 1.5, ty, tx + 4, ty - 2, M.D, 1, 0.5); b.line(tx + 1.5, ty + 0.5, tx + 4.2, ty + 0.5, M.D, 1, 0.5);
      b.line(hx - 1, hy - 1.6, hx - 4, hy - 5 + Math.sin(f * 2) * 0.8, M.D, 1, 0.4);
      b.line(hx, hy - 1.8, hx - 2, hy - 5.6, M.D, 1, 0.4);
      const m = strike ? 0.3 : act === 2 ? 1.6 : 0.9;
      b.limb(hx - 1.5, hy + 0.8, hx - 3.8, hy + 0.6 - m, 0.5, M.bone); b.limb(hx - 1.5, hy + 1.2, hx - 3.8, hy + 1.6 + m, 0.5, M.bone);
      b.dot(hx - 1.4, hy - 0.8, M.red, 3, 1);
    },
  },

  // A soaring raptor: broad fingered wings that beat up and down, a pale head and hooked bill; it
  // stoops with its talons thrown forward.
  eagle: {
    w: 40, fast: 6,
    draw(b, M, f, act) {
      // Wing beat: +1 fully up, -1 fully down; held up in the wind-up, swept back in the stoop.
      const fl = act === 2 ? 1 : act === 3 ? 0.35 : act === 1 ? cyc(f) : cyc(f) * 0.6;
      const cy = -16 + (act === 3 ? 3 : 0) + fl * 0.8, dive = act === 3 ? -3 : 0;
      const wing = (m: number, root: number, span: number, lift: number) => {
        // Root on the back, tip out and up (or down); the trailing edge back to the tail.
        const tipx = root - span * 0.2, tipy = cy - 2 - lift * 11;
        const midx = root - span * 0.1, midy = cy - 2 - lift * 6;
        const sg = Math.sign(lift || 1);
        b.poly([root + 2, cy - 1, midx, midy - 1.5 * sg, tipx - 1, tipy, tipx + 2.5, tipy + 1.4 * sg, tipx + 5, tipy + 2.4 * sg, midx + 9, midy + 2 * sg, root + 9, cy + 0.5], m,
          (x2, y2) => 0.6 - (y2 - cy) * 0.015 + x2 * 0.01);
        // Primaries: fingers splayed at the tip, coverts along the edge.
        for (let k = 0; k < 4; k++) b.line(tipx + k * 1.5, tipy + k * 0.7 * sg, tipx - 1.6 + k * 1.3, tipy - 2 * sg + k * 0.5 * sg, m, 1, 0.7);
        for (let k = 0; k < 3; k++) b.line(midx + 1 + k * 2.4, midy + 0.4 * sg, midx + 2.6 + k * 2.4, midy + 2.4 * sg, M.D, 1, 0.5);
      };
      wing(M.D, 4 + dive, 8, fl * 0.9 + 0.15);
      // Tail fan.
      b.poly([6 + dive, cy, 12.5 + dive, cy + 1.6, 12 + dive, cy + 3.6, 6 + dive, cy + 2], M.B, 0.4);
      // Body.
      b.ell(1 + dive, cy, 6.8, 3.4, M.A);
      b.ell(0 + dive, cy + 1.4, 4.5, 1.6, M.B, { rim: false });
      // Talons: tucked, or thrown forward on the stoop.
      const tx = act === 3 ? -6 + dive : 1.5 + dive, ty = act === 3 ? cy + 5.5 : cy + 4;
      b.line(1.5 + dive, cy + 2, tx, ty, M.G, 1, 0.7);
      for (const dx of [-1, 0, 1]) b.line(tx, ty, tx - 1 + dx, ty + 1.6, M.bone, 3, 0.45);
      // Head and bill.
      const hx = -5.5 + dive, hy = cy - 2.2;
      b.ell(hx, hy, 3.2, 2.7, M.white);
      b.poly([hx - 2.4, hy - 0.8, hx - 6, hy + 0.2, hx - 5, hy + 2.4, hx - 2.2, hy + 1.2], M.G, 0.65);
      b.dot(hx - 0.8, hy - 0.9, M.dark, 0, 1);
      b.line(hx - 2, hy - 1.8, hx + 0.6, hy - 1.4, M.D, 0);
      // Near wing.
      wing(M.A, 1 + dive, 12, fl);
    },
  },

  // A giant ant: head, thorax and a glossy abdomen on six angled legs; mandibles snap shut on the bite.
  ant: {
    w: 34,
    draw(b, M, f, act) {
      const st = act === 1 ? cyc(f) : 0, lunge = act === 3 ? -2.5 : act === 2 ? 1 : 0, rear = act === 2 ? -1.5 : 0;
      const legs = (m: number, near: boolean) => {
        for (let i = 0; i < 3; i++) {
          const bx = -4 + i * 2.2 + lunge * 0.5, ph = (i % 2 ? st : -st) * (near ? 1 : -1);
          const kx = bx + (i - 1) * 3.6 + ph * 1.5, ky = -11 - (near ? 0 : 1);
          b.line(bx, -7, kx, ky, m, 1, 0.6);
          b.line(kx, ky, kx + (i - 1) * 2.4 + ph * 1.5 - 0.6, 0, m, 1, 0.55);
        }
      };
      legs(M.dark, false);
      // Abdomen, petiole, thorax, head.
      b.ell(7, -9, 5.6, 4.2, M.A);
      b.tex(1.4, -13.2, 11.2, 8.4, M.A, (px) => px % 3 === 0 ? 1 : -1);
      b.dot(5.5, -11.5, M.white, 4, 1);
      b.limb(1.2, -7.6, 3, -8.2, 0.6, M.A);
      b.ell(-2.2 + lunge * 0.5, -7.6 + rear * 0.5, 3, 2.2, M.A);
      b.ell(-7.5 + lunge, -8.6 + rear, 3.2, 2.9, M.A);
      legs(M.D, true);
      // Antennae (waving while it waits), eye, mandibles.
      const wave = act === 0 ? cyc(f) * 1.2 : 0;
      b.line(-8.5 + lunge, -11 + rear, -10.5 + lunge, -15 + rear + wave, M.D, 1, 0.45); b.line(-10.5 + lunge, -15 + rear + wave, -14 + lunge, -15.5 + rear + wave * 1.5, M.D, 1, 0.45);
      b.line(-7 + lunge, -11.2 + rear, -8 + lunge, -15.5 + rear - wave, M.D, 1, 0.45); b.line(-8 + lunge, -15.5 + rear - wave, -11 + lunge, -17 + rear - wave, M.D, 1, 0.45);
      b.dot(-8.6 + lunge, -9.6 + rear, M.G, 4, 1);
      const m = act === 2 ? 1.8 : act === 3 ? 0.1 : 0.8;
      b.limb(-10 + lunge, -7.8 + rear, -13.2 + lunge, -8.4 + rear - m, 0.5, M.D);
      b.limb(-10 + lunge, -7 + rear, -13.2 + lunge, -6.6 + rear + m, 0.5, M.D);
    },
  },

  // A great bear: a humped back and heavy paws; it rears up on its hind legs and swipes.
  bear: {
    w: 38, h: 36,
    draw(b, M, f, act) {
      const st = act === 1 ? wv(STEP, f) : 0, br = act === 0 ? cyc(f) * 0.4 : 0;
      if (act >= 2) {
        // Rearing: upright, claws up (wind-up) or one arm swiping down (strike).
        b.cyl(-3, -9, 4, 9, M.D); b.cyl(3, -9, 4, 9, M.A);
        b.ell(1, -18, 7, 10, M.A);
        b.ell(-0.5, -16, 4, 6.5, M.B, { rim: false, bias: 0.1 });
        const hx = -2, hy = -29;
        b.ell(hx, hy, 4.6, 4, M.A);
        b.ell(hx - 3.6, hy + 1, 2.4, 1.8, M.B);
        b.ell(hx - 2, hy - 3.8, 1.5, 1.5, M.A); b.ell(hx + 2.6, hy - 3.6, 1.5, 1.5, M.A);
        b.dot(hx - 1.4, hy - 0.8, M.eye, 4, 1);
        b.poly([hx - 5.4, hy + 1.6, hx - 2.4, hy + 2, hx - 4.4, hy + 4], M.red, 0.1);
        const arm = (sx: number, ex: number, ey: number, m: number) => {
          b.limb(sx, -23, ex, ey, 2.3, m);
          for (const dx of [-1.2, 0, 1.2]) b.line(ex + dx, ey - 1.6, ex + dx - 1, ey - 3.4, M.bone, 4, 0.45);
        };
        if (act === 2) { arm(4, 8, -33, M.D); arm(-3, -7, -34, M.A); }
        else { arm(4, 7, -30, M.D); arm(-3, -13, -14, M.A); for (let k = 0; k < 3; k++) b.line(-15 - k * 1.5, -20 + k * 3, -18 - k * 1.5, -14 + k * 3, M.white, 4, 0.4); }
        return;
      }
      b.cyl(7, -9, 3.4, 9 - st, M.D); b.cyl(-5, -9, 3.4, 9 - (1 - st), M.D);
      b.ell(3, -12 - br * 0.3, 10.5, 7 + br * 0.3, M.A);
      b.ell(0, -16.5 - br * 0.3, 6, 3, M.A);   // hump
      for (let k = 0; k < 6; k++) b.line(-3 + k * 2.6, -17 - br * 0.3 + (k % 2), -2.4 + k * 2.6, -14.5, M.D, 1, 0.4);
      b.cyl(9.5, -9, 3.8, 9 - (1 - st), M.A); b.cyl(-3.5, -9, 3.8, 9 - st, M.A);
      for (const x of [-4, -2.4, 8.8, 10.4]) b.dot(x, -0.6, M.bone, 3, 1);
      // Head low and forward, swinging a little.
      const hx = -9 + (act === 0 ? cyc(f, 0.2) * 0.5 : st * 0.6), hy = -12;
      b.ell(hx, hy, 4.6, 4.2, M.A);
      b.ell(hx - 4, hy + 1.4, 2.6, 1.9, M.B);
      b.dot(hx - 6.2, hy + 0.6, M.dark, 0, 1);
      b.ell(hx + 0.6, hy - 4, 1.5, 1.5, M.A); b.ell(hx + 3.2, hy - 3.2, 1.5, 1.5, M.A);
      b.dot(hx - 1.6, hy - 1, M.eye, 4, 1); b.dot(hx - 1.7, hy - 1.2, M.dark, 0, 1);
    },
  },
};

export const BODY_IDS = Object.keys(BODIES);
export const bodyOf = (id: string | undefined) => (id ? BODIES[id] : undefined);
