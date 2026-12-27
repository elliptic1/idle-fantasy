// Body plans: sea creatures. How to add one: docs/monsters.md.
import { lunge, eyeAt, cyc, STEP, wv, type Body } from './kit';

export const SEA: Record<string, Body> = {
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

  // A giant clam: two fluted shells, a frilled mantle, eyes in the dark and a pearl; it yawns wide and slams.
  clam: {
    w: 36, h: 30,
    draw(b, M, f, act) {
      const hop = act === 1 ? Math.max(0, cyc(f)) * 3 : 0, dx = act === 3 ? -4 : 0;
      const gap = act === 2 ? 10 : act === 3 ? 1 : 6.5 + cyc(f) * 1.1, y = -hop;
      b.ell(1 + dx, -0.6, 11, 1, M.D, { rim: false });
      // Dark inside, the mantle and the pearl.
      b.poly([10 + dx, -6 + y, -10 + dx, -6 + y, -10 + dx, -7 - gap + y, 6 + dx, -9 - gap * 0.6 + y], M.dark, 0.2, { rim: false });
      if (gap > 2) {
        b.ell(-1 + dx, -6 + y, 9, 1.8, M.G, { rim: false });
        b.ell(3 + dx, -7.6 + y, 2.5, 2.4, M.white, { bias: 0.2 });
        for (const x of [-6, -2.4]) { b.dot(x + dx, -7.2 - gap * 0.32 + y, M.eye, 4, 2); b.dot(x - 0.3 + dx, -7.2 - gap * 0.32 + y, M.dark, 0, 1); }
      }
      // Lower shell: ribbed, with a scalloped lip.
      const rib = (x: number, yy: number, top: boolean) => Math.cos((x - dx) * 1.35) * 0.16 + (top ? 0.62 : 0.4) - (x - dx) * 0.012 + (top ? (-yy - 12 - gap) * 0.015 : 0);
      const lip = (yy: number, s: number) => Array.from({ length: 9 }, (_, i) => [-12 + i * 2.8 + dx, yy + (i % 2 ? s * 1.6 : 0)]).flat();
      b.poly([...lip(-5.5 + y, -1), 10 + dx, -2.5 + y, 5 + dx, -0.4 + y, -5 + dx, -0.4 + y, -10 + dx, -2.5 + y], M.A, (x, yy) => rib(x, yy, false));
      // Upper shell: hinged at the back, tipped open.
      const t = -5.5 + y - gap, tip = (x: number) => (10.4 + dx - x) / 22 * gap * 0.35;
      const edge = Array.from({ length: 9 }, (_, i) => { const x = -12 + i * 2.8 + dx; return [x, t + gap * 0.35 - tip(x) + (i % 2 ? 1.5 : 0) + (i > 6 ? gap * 0.35 * (i - 6) : 0)]; }).flat();
      b.poly([...edge, 9 + dx, t - 4.5, 4 + dx, t - 8, -3 + dx, t - 8.6 - gap * 0.1, -9 + dx, t - 6 - gap * 0.25], M.A, (x, yy) => rib(x, yy, true));
      b.line(-11 + dx, t + 0.8, 8 + dx, t + 0.8 + gap * 0.3, M.B, 3, 0.6);
      if (act === 3) for (let i = 0; i < 5; i++) b.dot(-15.5 - (i % 2) * 1.5, -12 + i * 2.4, M.white, 4, 1);
      if (act <= 1) for (let i = 0; i < 2; i++) b.ell(-13 - i * 1.5, -14 - i * 4 - f % 4, 0.9, 0.9, M.white, { rim: false });
    },
  },

  // A rolling sea urchin: a ball of long banded spines round two sulky eyes; the spines bristle, then fire.
  urchin: {
    w: 38, h: 34,
    draw(b, M, f, act) {
      const roll = act === 1 ? f * Math.PI / 12 : 0, cy = -11.5, dx = act === 3 ? -2 : 0;
      const spine = (i: number, n: number, len: number, m: number) => {
        const a = i / n * Math.PI * 2 + roll + (n > 14 ? 0.12 : 0), l = len + (act < 2 ? cyc(f, i * 0.37) * 0.7 : 0);
        const x = Math.cos(a), y = Math.sin(a);
        const tipY = Math.min(-0.2, cy + y * l);
        b.poly([dx + x * 5 - y * 1, cy + y * 5 + x * 1, dx + x * l, tipY, dx + x * 5 + y * 1, cy + y * 5 - x * 1], m, 0.6 - x * 0.2 - y * 0.2);
        if (i % 2) b.dot(dx + x * (l - 2), Math.min(-0.6, cy + y * (l - 2)), M.G, 3, 1);
      };
      const len = act === 2 ? 15.5 : act === 3 ? 10.5 : 13;
      for (let i = 0; i < 18; i++) spine(i, 18, len, M.D);
      for (let i = 0; i < 12; i++) spine(i, 12, len - 2.4, M.A);
      b.ell(dx, cy, 6.8, 6.6, M.A);
      for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2 + roll + 0.4; b.dot(dx + 1 + Math.cos(a) * 4.4, cy + Math.sin(a) * 4.4, M.G, 3, 1); }
      // Eyes under a heavy brow, a small round mouth.
      for (const x of [-4, 0.4]) { b.ell(x + dx, cy - 0.4, 1.9, 1.8, M.white, { rim: false }); b.dot(x - 0.6 + dx, cy, M.dark, 0, 2); b.line(x - 1.8 + dx, cy - 2 + (x < -1 ? 0 : 0.9), x + 1.6 + dx, cy - 1.1 - (x < -1 ? 0 : 0.9), M.dark, 0, 0.8); }
      b.ell(-2 + dx, cy + 3, 1.3, act >= 2 ? 1.4 : 0.7, M.red, { rim: false });
      if (act === 3) for (let i = 0; i < 4; i++) { const y = cy - 5 + i * 3.6; b.line(-12 - (i % 2) * 1.4, y, -18 - (i % 2) * 1, y + (i - 1.5) * 0.7, M.G, 2, 0.9); }
    },
  },

  // A lobster: an armoured, segmented back, a fan of a tail, and one claw bigger than the other.
  lobster: {
    w: 42,
    draw(b, M, f, act) {
      const st = act === 1 ? cyc(f) : 0, dx = lunge(act, 1.5, 2), bob = cyc(f) * 0.3;
      for (let k = 0; k < 4; k++) { const x = -2 + k * 2.6 + dx, s = (k % 2 ? 1 : -1) * st; b.limb(x, -4, x + 1.6, -5, 0.6, M.D); b.limb(x + 1.6, -5, x + 1 + s * 1.4, -0.4, 0.55, M.D); }
      for (const a of [-0.5, 0, 0.5]) b.ell(15.5 + dx + Math.cos(a) * 1.6, -5 + a * 5 + bob, 2.6, 1.6, M.G);
      for (let k = 4; k >= 0; k--) b.ell(3 + k * 2.5 + dx, -6 + Math.abs(k - 1.5) * 0.35 + bob, 2.8 - k * 0.12, 3.6 - k * 0.4, k % 2 ? M.D : M.A);
      b.ell(-2.6 + dx, -6.4 + bob, 5.6, 3.8, M.A);
      b.line(-6 + dx, -8 + bob, 2 + dx, -9 + bob, M.B, 3, 0.6);
      b.line(-7 + dx, -8 + bob, -13 + dx, -16 + bob + cyc(f), M.G, 2, 0.5); b.line(-6 + dx, -8.6 + bob, -9 + dx, -18 + bob - cyc(f), M.G, 2, 0.5);
      for (const x of [-7.4, -5]) { b.line(x + dx, -8 + bob, x - 0.6 + dx, -10.6 + bob, M.D, 2, 0.7); b.ell(x - 0.7 + dx, -11 + bob, 1.1, 1.1, M.dark); b.dot(x - 1.2 + dx, -11.4 + bob, M.white, 4, 1); }
      const claw = (x: number, y: number, r: number, open: number, m: number) => {
        b.ell(x, y, r, r * 0.8, m);
        b.poly([x - r * 0.4, y - r * 0.75, x - r * 2.1, y - open, x - r * 0.6, y + 0.1], m, 0.7);
        b.poly([x - r * 0.4, y + r * 0.7, x - r * 1.9, y + open * 0.8 + 0.4, x - r * 0.5, y + 0.2], m, 0.35);
      };
      const cx = act === 2 ? -8 : act === 3 ? -13 : -12, cy = act === 2 ? -17 : act === 3 ? -6 : -4 + bob;
      b.limb(-5 + dx, -6, -8 + dx, -9 + bob, 1, M.D); claw(-9.6 + dx, act === 3 ? -14 : act === 2 ? -9 : -14 + bob, 2.8, act === 2 ? 3.4 : 2.4, M.D);
      b.limb(-6 + dx, -5, cx + 2, cy, 1.2, M.A); claw(cx, cy, 3.6, act === 2 ? 4.4 : act === 3 ? 0.4 : 3 + cyc(f) * 0.5, M.A);
    },
  },

  // A squid: a finned arrow of a mantle over one great eye and a skirt of arms; two long ones whip out.
  squid: {
    w: 36, h: 34,
    draw(b, M, f, act) {
      const y = cyc(f / 2) * 1.2 - 1, sq = act === 1 ? cyc(f) * 0.8 : 0, dx = lunge(act, 2, 1);
      for (let k = 0; k < 7; k++) {
        const x0 = -4 + k * 1.4, w = Math.sin(f * Math.PI / 2 + k) * 1.4, sp = act === 2 ? 1.7 : 1;
        b.limb(x0 + dx, -11 + y, x0 * 1.4 * sp + w * 0.5 + dx, -6 + y, 1.1, k % 2 ? M.D : M.A); b.limb(x0 * 1.4 * sp + w * 0.5 + dx, -6 + y, x0 * 1.7 * sp + w + dx, -1.6 + y, 0.7, k % 2 ? M.D : M.A);
      }
      const whip = (oy: number, m: number) => {
        const ex = act === 3 ? -16.5 : act === 2 ? 11 : -9 + cyc(f), ey = (act === 3 ? -9 : act === 2 ? -9 : -2) + oy;
        b.limb(-3 + dx, -11 + y, (ex - 3) / 2, (ey - 11) / 2 + (act === 3 ? -2 : 1), 0.8, m); b.limb((ex - 3) / 2, (ey - 11) / 2 + (act === 3 ? -2 : 1), ex, ey, 0.7, m); b.ell(ex, ey, 1.8, 1.2, M.G);
      };
      whip(act === 3 ? -4 : -1, M.D);
      b.poly([-0.6 + dx, -31 + y, -8 + dx, -23 + y + sq, -4 + dx, -20.6 + y], M.D, 0.55); b.poly([0.6 + dx, -31 + y, 8 + dx, -23 + y + sq, 4 + dx, -20.6 + y], M.D, 0.35);
      b.ell(0 + dx, -20.5 + y, 4.8 - sq * 0.4, 9.6 + sq * 0.5, M.A);
      for (let k = 0; k < 6; k++) b.dot(-2.4 + (k % 3) * 2.2 + dx, -26 + Math.floor(k / 3) * 3.4 + y, M.G, 4, 2);
      b.ell(0 + dx, -12.4 + y, 4.6, 3, M.A);
      b.ell(-2 + dx, -13 + y, 2.1, 2.1, M.white, { rim: false }); b.ell(-2.5 + dx, -13 + y, 1.1, 1.4, M.dark, { rim: false }); b.dot(-3 + dx, -14 + y, M.white, 4, 1);
      whip(1, M.A);
    },
  },

  // A pufferfish: small and worried, until it breathes in and is suddenly a ball of spines.
  puffer: {
    w: 34, h: 30,
    draw(b, M, f, act) {
      const big = act === 2 ? 1 : act === 3 ? 0.9 : 0, r = 6.4 + big * 3 + (act === 0 ? cyc(f) * 0.3 : 0), cy = -13.5 + cyc(f / 2) * 1, dx = act === 3 ? -4 : 0, fl = cyc(f) * 1.4;
      b.poly([r - 1 + dx, cy, r + 5 + dx, cy - 3.6 + fl, r + 4 + dx, cy, r + 5 + dx, cy + 3.6 + fl], M.G, 0.5);
      const n = 14, len = 1.4 + big * 2.6;
      for (let k = 0; k < n; k++) { const a = k / n * Math.PI * 2 + 0.2, c = Math.cos(a), s = Math.sin(a); if (c > 0.93) continue; b.poly([dx + c * r * 0.9 - s, cy + s * r * 0.85 + c, dx + c * (r + len), cy + s * (r * 0.92 + len), dx + c * r * 0.9 + s, cy + s * r * 0.85 - c], M.bone, 0.7); }
      b.ell(dx, cy, r, r * 0.92, M.A);
      b.ell(dx - 0.4, cy + r * 0.45, r * 0.78, r * 0.46, M.white, { rim: false });
      for (let k = 0; k < 6; k++) b.ell(dx - r * 0.3 + (k % 3) * r * 0.42, cy - r * 0.62 + Math.floor(k / 3) * r * 0.36, 0.9, 0.7, M.D, { rim: false });
      b.poly([dx + 1.4, cy + 0.4, dx + 5, cy - 1.4 + fl, dx + 4.6, cy + 2.6 + fl], M.G, 0.65);
      b.ell(dx - r * 0.55, cy - r * 0.22, 1.9, 2, M.white, { rim: false }); b.dot(dx - r * 0.55 - 0.8, cy - r * 0.22, M.dark, 0, 2);
      b.ell(dx - r * 0.92, cy + r * 0.24, 1.2, act === 3 ? 1.6 : 1, M.red);
      if (act === 3) for (let i = 0; i < 3; i++) b.poly([dx - r - 2.6 - i, cy - 4 + i * 4, dx - r - 5 - i * 0.4, cy - 3.6 + i * 4, dx - r - 2.6 - i, cy - 3 + i * 4], M.bone, 0.9);
    },
  },

  // A tusked seal: a great slope of blubber on flippers, all whiskers and bad manners; it belly-flops.
  seal: {
    w: 40, h: 28,
    draw(b, M, f, act) {
      const st = act === 1 ? cyc(f) : 0, dx = lunge(act, 2, 3) + st * 0.6, up = act === 2 ? 3 : act === 3 ? -4 : 0, br = cyc(f) * 0.4;
      b.poly([11 + dx, -4, 18 + dx, -6 - st, 17 + dx, -2.6, 18.4 + dx, -0.4, 11 + dx, -1], M.D, 0.5);
      b.ell(7 + dx, -4.6, 7, 4, M.A);
      b.ell(1 + dx, -7 - br, 7.4, 6.4 + br, M.A);
      b.limb(-1 + dx, -9, -5 + dx, -15 - up, 4.6, M.A);
      b.ell(-2.4 + dx, -6, 4.4, 4.6, M.B, { rim: false });
      b.poly([1 + dx, -5, 6 + dx + st, -0.4, 0 + dx + st, 0], M.D, 0.55);
      b.poly([-3 + dx, -5, -10 + dx + st * 1.4, -0.4, -3.6 + dx, 0], M.D, 0.65);
      const hx = -6.4 + dx, hy = -17 - up;
      b.ell(hx, hy, 4, 3.7, M.A);
      b.poly([hx - 4, hy + 2, hx - 4.6, hy + 8.4, hx - 2.8, hy + 2.6], M.bone, 0.85); b.poly([hx - 1.4, hy + 2.4, hx - 1.8, hy + 8.4, hx, hy + 2.4], M.bone, 0.6);
      b.ell(hx - 2.2, hy + 1.5, 3.2, 2, M.B);
      b.dot(hx - 3, hy - 0.4, M.dark, 0, 2);
      for (let k = 0; k < 3; k++) b.line(hx - 4, hy + 1 + k * 0.7, hx - 7, hy + 0.4 + k * 1.4, M.white, 3, 0.3);
      eyeAt(b, M, hx - 1.8, hy - 1.4);
      if (act === 3) for (let k = 0; k < 4; k++) b.dot(-13 + k * 1.4, -1 - (k % 2) * 2, M.white, 4, 2);
    },
  },

  // A nautilus: a striped spiral shell with a hooded eye and a beard of arms at its mouth.
  nautilus: {
    w: 36, h: 30,
    draw(b, M, f, act) {
      const cy = -15 + cyc(f / 2) * 1.2, dx = lunge(act, 3, 3) + (act === 1 ? cyc(f) * 0.8 : 0), tuck = act === 2 ? 0.4 : act === 3 ? 1.5 : 1;
      for (let k = 0; k < 6; k++) {
        const y0 = cy + 2 + k * 0.9, w = Math.sin(f * Math.PI / 2 + k * 0.9) * 1.2, ex = -5 - 6.4 * tuck;
        b.limb(-4 + dx, y0, (ex - 4) / 2 + dx, y0 + 1.4 + w * 0.5, 0.9, k % 2 ? M.G : M.B); b.limb((ex - 4) / 2 + dx, y0 + 1.4 + w * 0.5, ex + dx + (k % 2), y0 + (act === 3 ? 0 : 3) + w, 0.65, k % 2 ? M.G : M.B);
      }
      b.ell(3 + dx, cy, 9, 8.6, M.A);
      for (let k = 0; k < 7; k++) { const a = -2.6 + k * 0.62; b.line(3 + dx + Math.cos(a) * 4.4, cy + Math.sin(a) * 4.2, 3 + dx + Math.cos(a + 0.25) * 8.4, cy + Math.sin(a + 0.25) * 8, M.D, 2, 1.3); }
      let px = 3 + dx + 6, py = cy;
      for (let k = 1; k <= 14; k++) { const a = k * 0.62, rr = 6 - k * 0.42, nx = 3 + dx + Math.cos(a) * rr, ny = cy + Math.sin(a) * rr * 0.95; b.line(px, py, nx, ny, M.D, 0, 0.6); px = nx; py = ny; }
      b.poly([-6 + dx, cy - 1.6, -2 + dx, cy - 6.4, 1.4 + dx, cy - 2, -1.6 + dx, cy + 3], M.D, 0.6);
      b.ell(-3.6 + dx, cy + 1, 3, 3.2, M.B);
      b.ell(-4 + dx, cy + 0.4, 1.7, 1.7, M.white, { rim: false }); b.dot(-4.8 + dx, cy + 0.2, M.dark, 0, 2);
    },
  },
};
