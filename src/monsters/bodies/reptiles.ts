// Body plans: reptiles and toads. How to add one: docs/monsters.md.
import { lunge, eyeAt, cyc, type Body } from './kit';

export const REPTILES: Record<string, Body> = {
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

  // A river crocodile: a long low plated body, a ridged tail, and jaws half its length that gape and slam.
  croc: {
    w: 48,
    draw(b, M, f, act) {
      const st = act === 1 ? cyc(f) : 0, dx = act === 2 ? 3 : act === 3 ? -4 : 0;
      const tw = cyc(f, 0.25) * (act === 1 ? 1.6 : 0.8);
      // Tail: thick, tapering, ridged.
      b.limb(10 + dx, -4.6, 16, -3.4 + tw * 0.3, 2.4, M.A); b.limb(16, -3.4 + tw * 0.3, 22, -4.4 + tw, 1.2, M.A);
      for (let i = 0; i < 4; i++) { const x = 12 + i * 2.8; b.poly([x - 1, -5.6 + i * 0.3, x + 0.8, -8.2 + i * 0.5 + tw * i * 0.2, x + 1.6, -5 + i * 0.2], M.D, 0.4); }
      // Far legs.
      b.limb(9 + dx, -4, 10.5 - st * 1.6, -0.8, 1.3, M.D); b.limb(-3 + dx, -4, -2 + st * 1.6, -0.8, 1.3, M.D);
      // Body and pale belly.
      b.ell(4 + dx, -5.8, 9.5, 4, M.A);
      b.ell(3 + dx, -3.4, 8, 1.7, M.B, { rim: false });
      for (let row = 0; row < 2; row++) for (let i = 0; i < 6; i++) b.ell(-3.5 + i * 2.7 + row * 1.3 + dx, -8.6 + row * 2.1 + Math.abs(i - 2.5) * 0.25, 1.1, 0.8, M.D, { rim: false, bias: 0.2 });
      for (let i = 0; i < 5; i++) { const x = -2 + i * 2.8 + dx; b.poly([x - 1, -9.2, x + 0.4, -11.4, x + 1.4, -9.2], M.D, 0.5); }
      // Near legs, with claws.
      for (const [x, s] of [[8, st], [-4, -st]]) {
        b.limb(x + dx, -4.4, x + 1.6 + dx, -2.2, 1.6, M.A); b.limb(x + 1.6 + dx, -2.2, x - 0.6 + s * 1.8 + dx, -0.7, 1.2, M.A);
        for (let i = 0; i < 3; i++) b.dot(x - 2 + i * 0.9 + s * 1.8 + dx, -0.3, M.bone, 3, 1);
      }
      // Jaws: a red gape hinged behind the eye.
      const gape = act === 2 ? 8 : act === 3 ? 3.4 : 0.8 + (act === 0 ? Math.max(0, cyc(f)) * 0.8 : 0);
      const hx = -6 + dx, hy = -6.4, L = 13;
      if (gape > 2) b.poly([hx, hy - 0.6, hx - L + 2, hy - gape, hx - L + 1, hy + 2], M.red, 0.15, { rim: false });
      b.poly([hx + 2, hy + 0.6, hx - L, hy + 1.6, hx - L - 0.4, hy + 2.8, hx - 2, hy + 4, hx + 3, hy + 3], M.B, 0.4);
      const ty = hy - gape;
      b.ell(hx + 0.5, hy - 0.8, 3.8, 3, M.A);
      b.poly([hx + 1, hy - 3.2, hx - 4, hy - 2.6 - gape * 0.3, hx - L - 0.4, ty - 0.8, hx - L - 0.8, ty + 0.8, hx - 1, hy + 0.7], M.A, 0.55);
      b.ell(hx - L + 0.6, ty - 0.8, 1.5, 1.1, M.A); b.dot(hx - L + 0.2, ty - 1.3, M.dark, 0, 1);
      for (let i = 0; i < 6; i++) {
        const u = (i + 0.7) / 6.6, x = hx - L * u;
        const yu = hy + 0.6 + (ty + 0.7 - hy - 0.6) * u, yl = hy + 0.6 + u * 1;
        b.poly([x - 0.7, yu, x, yu + 1.6, x + 0.7, yu], M.white, 0.9);
        b.poly([x - 1.6, yl + 0.8, x - 0.9, yl - 0.8, x - 0.2, yl + 0.8], M.white, 0.9);
      }
      if (act === 3) for (let i = 0; i < 6; i++) b.dot(-23 + (i % 3) * 2.2, -13 + i * 2.3, M.white, 4, 1);
      // A raised eye.
      b.ell(hx - 0.2, hy - 3.6, 1.8, 1.5, M.A); b.dot(hx - 0.8, hy - 3.8, M.G, 4, 2); b.dot(hx - 0.8, hy - 3.8, M.dark, 0, 1);
    },
  },

  // A marsh hydra: one coiled body, three weaving necks; the heads draw back together and strike at three heights.
  hydra: {
    w: 46, h: 38,
    draw(b, M, f, act) {
      const st = act === 1 ? cyc(f) : 0;
      // Tail and coil.
      b.limb(9, -4, 16, -2.5 + cyc(f, 0.2) * 0.5, 2, M.A); b.limb(16, -2.5 + cyc(f, 0.2) * 0.5, 20.5, -5.5 + cyc(f, 0.2) * 1.2, 1, M.A);
      b.limb(9, -5, 10 - st, -0.8, 2, M.D); b.limb(-2, -5, -3 + st, -0.8, 2, M.D);
      const neck = (i: number) => {
        const w2 = Math.sin(f * Math.PI / 2 + i * 2.1) * 1.3;
        const home = [[2.5, -31], [-7.5, -26], [-12, -17]][i], back = [[8, -31], [1, -28], [-4, -21]][i], hit = [[-11, -27], [-16, -17], [-16.5, -7]][i];
        const [hx0, hy] = act === 2 ? back : act === 3 ? hit : home, hx = hx0 + (act < 2 ? w2 : 0);
        const x0 = 4 - i * 2.6, y0 = -9;
        const mx = act === 3 ? (x0 + hx) / 2 + 2 : x0 + 4 - i * 1.4 - w2 * 0.5, my = (y0 + hy) / 2 - (act === 3 ? 2 : 0);
        let px = x0, py = y0;
        for (let s = 1; s <= 5; s++) {
          const u = s / 5, v = 1 - u, nx = v * v * x0 + 2 * v * u * mx + u * u * (hx + 1), ny = v * v * y0 + 2 * v * u * my + u * u * hy;
          b.limb(px, py, nx, ny, 2.5 - u * 0.8, i === 0 ? M.D : M.A);
          if (i) b.line(px - 1, py + 0.5, nx - 1, ny + 0.5, M.B, 2, 0.9);
          px = nx; py = ny;
        }
        // Head: a crest, a snout, a glowing eye, open jaws when it bites.
        const m = i === 0 ? M.D : M.A;
        b.poly([hx + 1, hy - 2, hx + 5, hy - 4.6, hx + 3, hy - 1.4, hx + 5, hy - 0.4, hx + 1.6, hy + 1], M.G, 0.45);
        if (act >= 2) { b.poly([hx - 0.5, hy + 0.2, hx - 5, hy + 1.8, hx - 3.8, hy + 3, hx + 1, hy + 2.2], M.red, 0.2); b.limb(hx + 0.6, hy + 2, hx - 3.4, hy + 3.4, 0.7, m); }
        b.ell(hx + 0.4, hy, 2.8, 2.2, m);
        b.poly([hx - 0.4, hy - 1.8, hx - 5.2, hy - 0.4, hx - 5.2, hy + 0.9, hx, hy + 1.5], m, 0.55);
        if (act >= 2) for (const k of [0, 1.5]) b.poly([hx - 4.6 + k, hy + 0.8, hx - 4.2 + k, hy + 2.4, hx - 3.7 + k, hy + 0.8], M.white, 0.9);
        b.dot(hx - 0.6, hy - 0.7, M.G, 4, 2); b.dot(hx - 0.9, hy - 0.7, M.dark, 0, 1);
      };
      neck(0);
      b.ell(4, -7, 9, 5.8, M.A);
      b.ell(0.5, -4.8, 6, 3.4, M.B, { rim: false });
      for (let i = 0; i < 3; i++) b.line(-4, -6.4 + i * 1.8, 4.5, -6 + i * 1.8, M.D, 2, 0.5);
      for (let i = 0; i < 4; i++) { const x = 4 + i * 2.5; b.poly([x - 1.2, -11.6 + i * 0.7, x + 1, -14.4 + i * 0.9, x + 1.6, -10.8 + i * 0.8], M.G, 0.4); }
      b.limb(6, -4.5, 6.5 + st, -0.8, 2.2, M.A); b.limb(-4, -4.5, -5.5 - st, -0.8, 2.2, M.A);
      neck(1); neck(2);
    },
  },

  // A lizardfolk hunter: upright on bent legs, a thick tail for balance, a finned crest and a long-snouted
  // head; it carries a stone-tipped spear, draws it back and thrusts.
  lizardfolk: {
    w: 42, h: 34,
    draw(b, M, f, act) {
      const st = act === 1 ? cyc(f) : 0, br = act === 0 ? cyc(f) * 0.4 : 0;
      const back = act === 2, thrust = act === 3, lean = thrust ? -3 : back ? 1.5 : 0;
      // Tail: thick at the hip, curving to the ground behind.
      const sw = cyc(f, 0.25) * (act === 0 ? 1 : 0.6);
      b.limb(4.4 + lean * 0.3, -9.4, 9.4, -5.4 + sw * 0.3, 2, M.A);
      b.limb(9.4, -5.4 + sw * 0.3, 14, -2.4 + sw * 0.6, 1.4, M.A);
      b.limb(14, -2.4 + sw * 0.6, 17.6, -3.4 + sw, 0.8, M.D);
      const leg = (x: number, ph: number, m: number) => {
        b.limb(x, -9, x - 2.2 + ph, -5.2, 1.8, m); b.limb(x - 2.2 + ph, -5.2, x + 0.4 + ph * 1.5, -2.6, 1.1, m);
        b.limb(x + 0.4 + ph * 1.5, -2.6, x - 1.2 + ph * 2, -0.7, 0.9, m); b.ell(x - 2.2 + ph * 2, -0.5, 1.9, 0.7, m);
      };
      leg(5, -st, M.D);
      // The spear, behind the body: upright at rest, levelled to draw back and to thrust.
      const hand: [number, number] = back ? [3, -18.4] : thrust ? [-10.4, -15] : [-6.2, -13 - br * 0.5];
      const butt: [number, number] = back ? [15, -17.4] : thrust ? [3, -14.6] : [-4.4, -1];
      const tip: [number, number] = back ? [-10, -19.4] : thrust ? [-20, -15.4] : [-8.6, -29];
      const dx = tip[0] - butt[0], dy = tip[1] - butt[1], dl = Math.hypot(dx, dy), ux = dx / dl, uy = dy / dl;
      b.line(butt[0], butt[1], tip[0] - ux * 3, tip[1] - uy * 3, M.bone, 2, 0.9);
      b.poly([tip[0], tip[1], tip[0] - ux * 4.4 - uy * 1.6, tip[1] - uy * 4.4 + ux * 1.6, tip[0] - ux * 4.4 + uy * 1.6, tip[1] - uy * 4.4 - ux * 1.6], M.metal, 0.75);
      b.line(tip[0] - ux * 4.6 - uy * 1, tip[1] - uy * 4.6 + ux * 1, tip[0] - ux * 4.6 + uy * 1, tip[1] - uy * 4.6 - ux * 1, M.G, 3, 0.8);
      // Torso: leaning forward, a pale plated belly.
      b.ell(1.6 + lean * 0.5, -13.4 - br * 0.4, 4.6, 6.2, M.A);
      b.ell(0 + lean * 0.5, -12.6 - br * 0.4, 2.6, 4.6, M.B, { rim: false, bias: 0.1 });
      for (let k = 0; k < 3; k++) b.line(-2 + lean * 0.5, -15 + k * 2.2, 1.6 + lean * 0.5, -14.6 + k * 2.2, M.D, 2, 0.4);
      leg(1.4, st, M.A);
      // Back fins.
      for (let k = 0; k < 3; k++) { const x = 4.6 + lean * (0.8 - k * 0.2) + k * 0.7, y = -18.6 + k * 3.2; b.poly([x - 0.8, y, x + 3.4, y - 1.4, x + 0.4, y + 2.6], M.G, 0.6); }
      // Neck and head: a long snout, a crest, a yellow eye.
      const hx = -3.6 + lean * 1.4, hy = -22.4 - br;
      b.limb(1 + lean, -18, hx + 1.4, hy + 1, 2, M.A);
      b.poly([hx - 0.4, hy - 2.4, hx + 4.2, hy - 6.4, hx + 3.4, hy - 0.6], M.G, 0.6);
      b.ell(hx, hy, 3.3, 2.8, M.A);
      const open = thrust ? 1.4 : back ? 0.7 : 0;
      b.poly([hx - 1.6, hy - 2.2, hx - 8.6, hy - 0.6, hx - 8.8, hy + 0.9, hx - 1.6, hy + 1.2], M.A, 0.6);
      if (open) b.poly([hx - 1.6, hy + 1.2, hx - 8, hy + 1, hx - 1.6, hy + 1.4 + open], M.red, 0.15);
      b.poly([hx - 1.4, hy + 1.2 + open * 0.4, hx - 7.8, hy + 1.1 + open, hx - 1, hy + 2.8 + open * 0.3], M.B, 0.4);
      if (open) for (const x of [-6.6, -4.6]) b.dot(hx + x, hy + 1.1, M.white, 4);
      b.dot(hx - 7.8, hy - 0.4, M.dark, 0);
      b.ell(hx - 1.4, hy - 0.8, 1.1, 0.95, M.G, { rim: false, bias: 0.4 });
      b.rect(hx - 1.6, hy - 1.5, 0.45, 1.4, M.dark, 0);
      b.line(hx - 3, hy - 2.1, hx - 0.2, hy - 1.8, M.D, 0, 0.6);
      // Near arm on the shaft.
      const sx = -0.6 + lean, sy = -17.4 - br * 0.4, ex = (sx + hand[0]) / 2 + (thrust ? 0 : 0.6), ey = (sy + hand[1]) / 2 + 2;
      b.limb(sx, sy, ex, ey, 1.4, M.A); b.limb(ex, ey, hand[0], hand[1], 1.2, M.A); b.ell(hand[0], hand[1], 1.5, 1.4, M.A);
      if (thrust) for (let k = 0; k < 3; k++) b.line(-13 + k * 3, -12.4 + k * 0.6, -10.6 + k * 3, -12.4 + k * 0.6, M.white, 4, 0.4);
    },
  },

  // A cobra: a stack of coils, a swaying neck and a spread hood with a marking on it.
  cobra: {
    w: 34, h: 30,
    draw(b, M, f, act) {
      const sw = cyc(f) * (act === 1 ? 2 : 1), dx = lunge(act, 3, 6), dy = act === 3 ? 6 : act === 2 ? -1 : 0;
      b.limb(9, -2, 13.5, -1.2 + sw * 0.2, 1, M.A); b.limb(13.5, -1.2 + sw * 0.2, 15.4, -3.4, 0.6, M.D);
      b.ell(2, -2.6, 9.6, 2.8, M.A); b.ell(2.4, -5.6, 7.4, 2.6, M.D); b.ell(2, -8, 5.4, 2.4, M.A);
      for (let k = 0; k < 5; k++) b.dot(-5 + k * 3.4, -2.6 + (k % 2) * 0.8, M.G, 3, 2);
      const hx = -2 + sw + dx, hy = -22 + dy;
      b.limb(2, -9, 2.6 + dx * 0.3, -13 + dy * 0.4, 2.2, M.A); b.limb(2.6 + dx * 0.3, -13 + dy * 0.4, hx + 1, hy + 4, 2, M.A);
      b.poly([hx - 3, hy - 1, hx - 6.6, hy + 3, hx - 5.4, hy + 8, hx - 0.4, hy + 11.6, hx + 4.6, hy + 8, hx + 6, hy + 3, hx + 2.6, hy - 1], M.A, (x) => 0.62 - (x - hx) * 0.05);
      b.poly([hx - 2, hy + 1, hx - 3, hy + 6, hx - 0.4, hy + 10.6, hx + 2, hy + 6, hx + 1.2, hy + 1], M.B, 0.6);
      for (let k = 0; k < 3; k++) b.line(hx - 2.2 + k * 0.3, hy + 4 + k * 2, hx + 1.4 - k * 0.3, hy + 4 + k * 2, M.D, 2, 0.4);
      for (const s of [-4.4, 3.8]) b.ell(hx + s, hy + 4.4, 1, 1.4, M.G, { rim: false });
      b.ell(hx - 1, hy - 0.4, 3.4, 2.6, M.A);
      b.dot(hx - 2.8, hy - 1, M.eye, 4, 1); b.dot(hx + 0.6, hy - 1, M.eye, 4, 1);
      if (act >= 2) { b.ell(hx - 1.6, hy + 1.6, 2, 1.6, M.red, { rim: false }); b.line(hx - 3, hy + 0.8, hx - 3, hy + 3, M.white, 4, 0.5); b.line(hx - 0.4, hy + 0.8, hx - 0.4, hy + 3, M.white, 4, 0.5); }
      else if (Math.floor(f) % 2 === 0) { b.line(hx - 2, hy + 1.8, hx - 5, hy + 3, M.red, 3, 0.4); }
    },
  },

  // A running two-legged lizard: a stiff tail, tiny arms, a big jaw and one sickle claw to a foot.
  raptor: {
    w: 42, h: 30,
    draw(b, M, f, act) {
      const st = act === 1 ? cyc(f) : 0, bob = act === 1 ? Math.abs(cyc(f, 0.25)) : cyc(f) * 0.4, dx = lunge(act, 2, 2), y = -bob + (act === 2 ? 2 : 0);
      b.limb(5 + dx, -14 + y, 12 + dx, -15.5 + y + cyc(f) * 0.6, 1.8, M.A); b.limb(12 + dx, -15.5 + y + cyc(f) * 0.6, 18 + dx, -18 + y + cyc(f), 1, M.A);
      const leg = (x: number, p: number, m: number) => {
        const fx = x + st * p * 4 - 1.6, fy = -0.6 - Math.max(0, st * p) * 2;
        b.limb(x + dx, -12 + y, x - 1.6 + dx + st * p, -7, 2.2, m); b.limb(x - 1.6 + dx + st * p, -7, x + 2 + dx + st * p * 2, -4, 1.1, m); b.limb(x + 2 + dx + st * p * 2, -4, fx + dx, fy, 0.9, m);
        b.ell(fx - 1 + dx, fy, 2.2, 0.8, m); b.poly([fx - 2.4 + dx, fy - 0.4, fx - 3 + dx, fy - 3, fx - 1.2 + dx, fy - 0.8], M.bone, 0.9);
      };
      leg(4.6, -1, M.D);
      b.ell(2 + dx, -14 + y, 6, 4.2, M.A);
      b.ell(-2.4 + dx, -14.6 + y, 4, 3.6, M.A);
      b.ell(-1 + dx, -12 + y, 4.6, 1.8, M.B, { rim: false });
      for (let k = 0; k < 6; k++) b.line(-3 + k * 2.6 + dx, -18 + y + Math.abs(k - 1) * 0.35, -2.2 + k * 2.6 + dx, -15.4 + y, M.G, 2, 0.8);
      leg(2, 1, M.A);
      b.limb(-4.4 + dx, -13 + y, -6.4 + dx, -10.4 + y, 0.8, M.D); b.line(-6.4 + dx, -10.4 + y, -8.6 + dx, -11 + y + (act === 3 ? -2 : 0), M.bone, 4, 0.6);
      const hx = -9 + dx, hy = -21 + y + (act === 3 ? 4 : 0), gape = act === 3 ? 0.6 : act === 2 ? 2.6 : 0.4;
      b.limb(-4 + dx, -16 + y, hx + 1.6, hy + 1.4, 2, M.A);
      b.poly([hx + 1.4, hy + 1, hx - 7, hy + 2 + gape, hx - 6.4, hy + 3.2 + gape, hx + 1, hy + 3.4], M.B, 0.45);
      if (gape > 1) b.poly([hx, hy + 1.2, hx - 6, hy + 1.6, hx - 6, hy + 2 + gape], M.red, 0.2);
      b.ell(hx, hy, 3.2, 2.6, M.A);
      b.poly([hx - 0.6, hy - 2.2, hx - 7, hy - 0.4, hx - 7.4, hy + 1.6, hx, hy + 2], M.A, 0.6);
      for (let k = 0; k < 4; k++) b.poly([hx - 6.8 + k * 1.6, hy + 1.5, hx - 6.4 + k * 1.6, hy + 2.8, hx - 5.8 + k * 1.6, hy + 1.5], M.white, 0.95);
      b.poly([hx + 0.4, hy - 2, hx + 4.8, hy - 4.6, hx + 3, hy], M.G, 0.55);
      eyeAt(b, M, hx - 1.2, hy - 0.8);
    },
  },
};
