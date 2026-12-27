// Body plans: ghosts and undead. How to add one: docs/monsters.md.
import { lunge, cyc, type Body } from './kit';

export const UNDEAD: Record<string, Body> = {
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

  // A hooded reaper: an empty cowl with two lights in it, robes that fray to mist, and a scythe that sweeps.
  reaper: {
    w: 46, h: 38, fast: 4,
    draw(b, M, f, act) {
      const y = -3 + cyc(f) * 1, dx = act === 2 ? 2 : act === 3 ? -3 : act === 1 ? cyc(f, 0.25) * 0.8 : 0;
      const hand = act === 2 ? [2, -24 + y] : act === 3 ? [-10, -14 + y] : [-7 + dx, -15 + y];
      // Scythe behind the robe.
      const top = act === 2 ? [13, -34] : act === 3 ? [-17, -6] : [-9 + dx, -32 + y], butt = act === 2 ? [-8, -13] : act === 3 ? [6, -21] : [-5 + dx, -3 + y];
      const scythe = () => {
        b.line(butt[0], butt[1], top[0], top[1], M.bone, 1, 1.1);
        const [x, yy] = top;
        if (act === 3) b.poly([x + 1.5, yy - 1, x - 3, yy - 5, x - 6, yy + 1, x - 4, yy + 5.4, x + 3, yy + 5, x - 1.4, yy + 3.4, x - 2.6, yy + 0.4], M.metal, 0.8);
        else if (act === 2) b.poly([x - 1.4, yy + 0.4, x + 4, yy - 1.4, x + 8.6, yy + 4, x + 8, yy + 12, x + 5.6, yy + 5.4, x + 1, yy + 3], M.metal, 0.8);
        else b.poly([x + 1, yy - 1.4, x - 5, yy - 3, x - 10.6, yy + 1, x - 12.4, yy + 8, x - 8, yy + 3.6, x - 3, yy + 1.8, x + 1, yy + 2], M.metal, 0.8);
      };
      if (act === 2) scythe();
      // Robe: widening, torn at the hem, drifting back.
      const hem: number[] = [];
      for (let i = 0; i <= 8; i++) hem.push(9.5 - i * 2.1 + dx * 0.3 + Math.sin(f * 1.5 + i) * 0.6, y + (i % 2 ? -3.4 : 0.6 + (i % 4 ? 0 : 1)));
      b.poly([-3 + dx, -22 + y, 4 + dx, -22 + y, 7 + dx * 0.6, -12 + y, ...hem, -5 + dx * 0.6, -12 + y], M.A, (x, yy) => 0.5 - (x - dx) * 0.035 + Math.cos(x * 1.4) * 0.12 - (yy - y + 12) * 0.012);
      b.poly([-2 + dx, -20 + y, 1.4 + dx, -20 + y, 1 + dx * 0.6, -4 + y, -2 + dx * 0.6, -5 + y], M.D, 0.25, { rim: false });
      // Hood: a pointed cowl, black inside, two lights.
      const hx = -0.5 + dx, hy = -25 + y;
      b.poly([hx - 4.6, hy + 3.4, hx - 4.8, hy - 2, hx - 1.4, hy - 6, hx + 4, hy - 7.6, hx + 5.4, hy - 1, hx + 5, hy + 4.6, hx, hy + 5.4], M.A, (x) => 0.6 - (x - hx) * 0.05);
      b.ell(hx - 1.6, hy + 0.4, 3, 3.9, M.dark, { rim: false, bias: -0.3 });
      b.dot(hx - 3, hy, M.G, 4, 2); b.dot(hx - 0.4, hy, M.G, 4, 2);
      // Sleeves and bone hands.
      if (act !== 2) scythe();
      b.poly([-3 + dx, -20 + y, 1 + dx, -17 + y, hand[0] + 2.4, hand[1] + 3.4, hand[0] + 0.6, hand[1] - 1], M.A, 0.6);
      b.ell(hand[0], hand[1], 1.4, 1.3, M.bone); for (let i = 0; i < 3; i++) b.dot(hand[0] - 1.3, hand[1] - 0.8 + i * 0.9, M.bone, 3, 1);
      // Mist where the robe ends.
      for (let i = 0; i < 6; i++) b.dot(-8 + i * 3.4 + Math.sin(f * 1.5 + i * 2) * 1.2, -0.8 - (i % 3) * 1.1, M.G, 2, 1);
      if (act === 3) for (let i = 0; i < 5; i++) b.dot(-21 + i * 0.6, -14 + i * 2, M.white, 4, 1);
    },
  },

  // A skull with nobody attached: it floats in a cold flame, chattering, and bites.
  skull: {
    h: 30,
    draw(b, M, f, act, r) {
      const cy = -15 + cyc(f / 2) * 1.4, dx = lunge(act, 2, 5), gape = act === 2 ? 4 : act === 3 ? 0.4 : 1.2 + (act === 1 ? Math.abs(cyc(f)) * 1.4 : cyc(f) * 0.5);
      for (let k = 0; k < 6; k++) { const x = -4 + k * 2.6 + dx, t = 5 + ((k * 2 + Math.floor(f)) % 4) * 1.5; b.poly([x - 2.2, cy - 2, x + 2 + cyc(f, k * 0.2), cy - 4 - t, x + 2.6, cy - 1], M.G, 0.5 + (k % 2) * 0.2); }
      b.poly([4 + dx, cy - 3, 12 + dx, cy - 1 + cyc(f), 7 + dx, cy + 1, 11 + dx, cy + 4 + cyc(f, 0.3), 3 + dx, cy + 4], M.G, 0.55);
      b.ell(-1 + dx, cy + 5.2 + gape, 4.2, 2.2, M.B, { bias: -0.15 });
      if (gape > 1) b.ell(-1.4 + dx, cy + 4 + gape / 2, 3.4, gape / 2 + 0.6, M.dark, { rim: false });
      b.ell(0 + dx, cy - 1, 7, 6.2, M.B);
      b.ell(-2 + dx, cy + 3, 4.6, 2.6, M.B);
      for (const x of [-4, 0.8]) { b.ell(x + dx, cy, 2, 2.2, M.dark, { rim: false }); b.ell(x - 0.2 + dx, cy + 0.2, 0.9, 1, M.G, { rim: false, bias: 0.4 }); }
      b.poly([-2 + dx, cy + 1.4, -2.8 + dx, cy + 3.2, -1 + dx, cy + 3.2], M.dark, 0.1);
      for (let k = 0; k < 5; k++) { b.rect(-5 + k * 1.7 + dx, cy + 4.6, 1.2, 1.6, M.white, 4); if (gape > 1) b.rect(-4.4 + k * 1.6 + dx, cy + 3.8 + gape, 1.1, 1.3, M.white, 3); }
      b.line(2.4 + dx, cy - 6.4, 3.6 + dx, cy - 4, M.A, 1, 0.4); b.line(3.6 + dx, cy - 4, 2.6 + dx, cy - 2.6, M.A, 1, 0.4);
      void r;
    },
  },

  // A suit of armour with only a glow inside: plume, shield and a sword it swings from the shoulder.
  armor: {
    w: 38, h: 36,
    draw(b, M, f, act) {
      const st = act === 1 ? cyc(f) : 0, y = act === 0 ? cyc(f) * 0.4 : -Math.abs(st) * 0.6, dx = lunge(act, 1.5, 2.5);
      for (const [x, p, m] of [[3, 1, M.D], [-2.6, -1, M.A]]) { const fx = x + st * p * 2; b.limb(x + dx, -11, fx + dx, -5.6, 2, m); b.limb(fx + dx, -5.6, fx + dx, -1.6, 1.7, M.metal); b.ell(fx - 0.9 + dx, -0.9, 2.6, 1.1, m); }
      const swx = act === 2 ? 7 : act === 3 ? -9 : 6.6, swy = act === 2 ? -27 : act === 3 ? -14 : -12 + y, tipx = act === 2 ? 14 : act === 3 ? -18.4 : 11, tipy = act === 2 ? -34 : act === 3 ? -8 : -24 + y;
      if (act !== 3) { b.limb(4.6 + dx, -19 + y, swx, swy, 1.5, M.D); b.line(swx, swy, tipx, tipy, M.metal, 3, 1.6); b.line(swx - 1.8, swy - 2.4, swx + 2.6, swy - 0.4, M.G, 3, 0.9); b.ell(swx, swy, 1.4, 1.4, M.metal); }
      b.poly([-5 + dx, -21 + y, 5 + dx, -21 + y, 4 + dx, -12 + y, 5.4 + dx, -8.6 + y, -5 + dx, -8.6 + y, -4 + dx, -12 + y], M.A, (x) => 0.66 - (x - dx) * 0.05);
      b.line(-0.6 + dx, -20.6 + y, -0.6 + dx, -13 + y, M.B, 4, 0.6); b.line(-4.2 + dx, -12 + y, 4.2 + dx, -12 + y, M.G, 2, 1);
      for (const s of [-5.4, 5.2]) b.ell(s + dx, -20 + y, 2.8, 2.4, M.metal);
      const hx = -0.6 + dx, hy = -26.4 + y;
      b.poly([hx + 0.4, hy - 4, hx + 3, hy - 8, hx + 7.4, hy - 6 + cyc(f) * 0.8, hx + 8, hy - 1 + cyc(f), hx + 4, hy - 3], M.G, 0.5);
      b.ell(hx, hy, 4, 4.4, M.metal); b.poly([hx - 4, hy - 0.4, hx - 4.8, hy + 2, hx - 1, hy + 4.4, hx + 3.6, hy + 3, hx + 3.8, hy - 0.4], M.metal, 0.4);
      b.poly([hx - 4.6, hy - 1, hx + 2.4, hy - 1.2, hx + 2.4, hy + 0.6, hx - 4.6, hy + 0.8], M.dark, 0);
      for (const x of [-3, 0.4]) b.ell(hx + x, hy - 0.2, 0.9, 0.7, M.eye, { rim: false, bias: 0.5 });
      if (act === 3) { b.limb(-5 + dx, -19 + y, swx, swy, 1.6, M.A); b.line(swx, swy, tipx, tipy, M.metal, 3, 1.7); b.line(swx - 0.6, swy - 2.4, swx + 0.4, swy + 2, M.G, 3, 0.9); for (let k = 0; k < 3; k++) b.line(-12 - k * 2, -22 + k * 3, -15 - k * 1.2, -15 + k * 2, M.white, 4, 0.4); }
      else { b.limb(-5.4 + dx, -19 + y, -8 + dx, -14 + y, 1.5, M.A); b.poly([-12 + dx, -19 + y, -5.4 + dx, -19 + y, -5.4 + dx, -13 + y, -8.6 + dx, -8 + y, -12 + dx, -13 + y], M.A, 0.7); b.poly([-10.4 + dx, -17.4 + y, -7 + dx, -17.4 + y, -8.6 + dx, -11 + y], M.G, 0.6); }
    },
  },
};
