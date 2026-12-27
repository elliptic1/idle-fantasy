// Body plans: birds. How to add one: docs/monsters.md.
import { lunge, eyeAt, cyc, type Body } from './kit';

export const BIRDS: Record<string, Body> = {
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

  // A war penguin: a stout tuxedo body, a hooked bill and a gold crest; it waddles, winds up and belly-flops.
  penguin: {
    w: 36, h: 30,
    draw(b, M, f, act) {
      if (act === 3) {
        // The belly slide.
        b.poly([8, -7, 14, -8.5, 13, -4], M.A, 0.35);
        b.ell(10, -2.2, 3, 1.1, M.G); b.ell(11, -4, 2.6, 1, M.G);
        b.ell(1, -5.6, 9.5, 4.6, M.A); b.ell(-0.5, -3.4, 8.4, 2.6, M.white, { rim: false });
        b.poly([1, -8, 8, -13, 6, -6.5], M.A, 0.55);
        b.ell(-9, -7.4, 4, 3.6, M.A); b.ell(-10, -6.4, 2.6, 2, M.white, { rim: false });
        b.poly([-11.6, -8, -17, -6.6, -11.8, -5.4], M.G, 0.6);
        b.dot(-10.6, -8.4, M.eye, 4, 2); b.dot(-10.8, -8.4, M.dark, 0, 1);
        for (let i = 0; i < 3; i++) b.line(-8 + i, -10.4, -3 + i * 1.6, -13 + i, M.G, 2, 0.8);
        for (let i = 0; i < 6; i++) b.dot(-15 + i * 5.2, -0.6 - (i % 2) * 1.6, M.white, 4, 1);
        return;
      }
      const st = act === 1 ? cyc(f) : 0, lean = st * 1.2 + (act === 2 ? 2 : 0), up = act === 2 ? -2 : act === 0 ? cyc(f) * 0.25 : 0;
      b.poly([5, -5, 10, -1.6, 4, -2.4], M.A, 0.35);
      b.ell(-2.6, -0.8 - Math.max(0, st) * 1.4, 3, 1.1, M.G); b.ell(3, -0.8 - Math.max(0, -st) * 1.4, 3, 1.1, M.G);
      // Far flipper, body, white front.
      const flap = act === 2 ? -9 : 5;
      b.poly([4 + lean * 0.7, -15 + up, 10.5 + lean, -11 + flap + up, 5 + lean * 0.6, -9 + up], M.D, 0.4);
      b.ell(0.8 + lean * 0.4, -9.6 + up, 7, 9, M.A);
      b.ell(-1.6 + lean * 0.4, -8.4 + up, 5, 7.2, M.white, { rim: false });
      b.poly([-5 + lean * 0.8, -15 + up, 2.5 + lean * 0.8, -15.6 + up, 0 + lean * 0.6, -12.2 + up], M.G, 0.55, { rim: false });
      // Near flipper.
      b.poly([3 + lean * 0.7, -15.5 + up, 6 + lean * 0.7, -14 + up, act === 2 ? 5 : 8.4 + lean, act === 2 ? -23 : -5 + up + cyc(f, 0.25) * 0.6, 2.8 + lean * 0.6, -9 + up], M.A, 0.62);
      // Head: white cheek, hooked bill, swept gold crest, an angry eye.
      const hx = -1 + lean, hy = -20.4 + up;
      b.ell(hx, hy, 4.4, 4, M.A); b.ell(hx - 1.2, hy + 1.2, 2.7, 1.9, M.white, { rim: false });
      b.poly([hx - 3.4, hy - 0.9, hx - 8.4, hy + 0.6, hx - 8, hy + 2, hx - 3.4, hy + 1.6], M.G, 0.6); b.line(hx - 7.6, hy + 0.9, hx - 3.6, hy + 0.7, M.dark, 0, 0.4);
      b.dot(hx - 2, hy - 1, M.eye, 4, 2); b.dot(hx - 2.3, hy - 1, M.dark, 0, 1);
      for (let i = 0; i < 3; i++) b.line(hx - 2.4 + i, hy - 2.4 - i * 0.3, hx + 4.6 + i * 0.5, hy - 4.6 + i * 1.7 + cyc(f) * 0.3, M.G, 2, 0.8);
    },
  },

  // A harpy: a feathered woman-bird that hovers on great fingered wings, wild hair streaming, hooked talons
  // hanging; she rears up with a shriek, then drops talons first.
  harpy: {
    w: 46, h: 42, fast: 6,
    draw(b, M, f, act) {
      const fl = act === 2 ? 1 : act === 3 ? -0.5 : act === 1 ? 0.3 + cyc(f) * 0.7 : 0.45 + cyc(f) * 0.45;
      const dive = act === 3 ? -7 : -4;   // the wings trail behind, so she sits left of centre
      const cy = -17 + (act === 3 ? 3 : 0) - fl * 1;
      // A wing: the arm out to the wrist, and a fan of long separate flight feathers off it.
      const wing = (m: number, sx: number, sy: number, lift: number, len: number) => {
        const wx = sx + len * 0.5, wy = sy - 2 - lift * 7.5, a0 = Math.atan2(wy - sy, wx - sx);
        for (let i = 0; i < 7; i++) {
          const t = i / 6, rx = sx + (wx - sx) * t, ry = sy + (wy - sy) * t, a = a0 + (1 - t) * 1.2 + 0.12, l = len * (0.42 + 0.5 * t);
          const px = -Math.sin(a) * 1.25, py = Math.cos(a) * 1.25;
          b.poly([rx - px, ry - py, rx + Math.cos(a) * l * 0.8 - px * 0.9, ry + Math.sin(a) * l * 0.8 - py * 0.9, rx + Math.cos(a) * l, ry + Math.sin(a) * l, rx + px, ry + py], m, 0.5 + (i % 2) * 0.16);
        }
        b.limb(sx, sy, wx, wy, 1.3, m);
      };
      wing(M.D, 1.6 + dive, cy - 4, fl * 0.85 + 0.2, 14);
      // Tail fan.
      b.poly([2.5 + dive, cy + 3, 9.5 + dive, cy + 7.4, 7 + dive, cy + 9.6, 1 + dive, cy + 6.4], M.D, 0.4);
      // Legs: feathered thighs, scaly shanks and hooked talons (thrown forward on the dive).
      for (const [i, lx] of [2, -1].entries()) {
        const kx = lx + dive + (act === 3 ? -2.5 : 0.4), ky = cy + 8.4;
        const fx = act === 3 ? lx + dive - 8.5 : lx + dive - 0.8, fy = act === 3 ? cy + 9.5 - i : cy + 12.6 - (i ? 0 : 0.8);
        b.ell(lx + dive, cy + 5.6, 2, 2.9, i ? M.A : M.D);
        b.line(kx, ky, fx, fy, M.D, 1, 0.9);
        for (const d of [-1, 0, 1]) b.line(fx, fy, fx - 1.6 + d * 0.3, fy + 1 + d * 1, M.bone, 3, 0.55);
      }
      // Body: a slim feathered breast.
      b.ell(0.6 + dive, cy, 3.5, 5.6, M.A);
      b.ell(-0.8 + dive, cy - 1.4, 1.9, 2.4, M.B, { rim: false, bias: 0.05 });
      for (let k = 0; k < 3; k++) b.line(-1.6 + dive, cy + 1 + k * 1.6, 1 + dive, cy + 1.5 + k * 1.6, M.D, 2, 0.4);
      // Head: wild locks streaming back, a pale sharp face, a shriek.
      const hx = -2.2 + dive + (act === 3 ? -1 : 0), hy = cy - 8.6, wv2 = cyc(f, 0.3) * 0.9;
      for (const [k, [lx, ly]] of ([[9.6, -3.6], [10.6, 0.4], [8.4, 4.2], [6.4, -6.2]] as [number, number][]).entries())
        b.poly([hx + 0.6, hy - 2.6 + k * 0.9, hx + lx, hy + ly + (k % 2 ? wv2 : -wv2), hx + 1.6, hy - 0.2 + k * 0.9], M.G, 0.34 + (k % 2) * 0.14);
      b.ell(hx + 0.7, hy - 0.7, 3.5, 3.4, M.G, { bias: 0.1 });
      b.ell(hx - 0.7, hy + 0.5, 2.6, 2.8, M.bone);
      b.poly([hx - 3.2, hy + 0.2, hx - 4.6, hy + 1.3, hx - 3, hy + 1.5], M.bone, 0.55);
      b.dot(hx - 1.8, hy + 0.1, M.dark, 0, 1);
      b.line(hx - 3.2, hy - 1.3, hx - 0.9, hy - 0.6, M.dark, 0, 0.5);
      if (act >= 2) { b.ell(hx - 1.9, hy + 2.2, 1, 1.2, M.red, { rim: false }); b.dot(hx - 2.2, hy + 1.6, M.white, 4); }
      else b.line(hx - 2.8, hy + 2.2, hx - 1.3, hy + 2.3, M.dark, 0, 0.5);
      wing(M.A, -0.2 + dive, cy - 3.4, fl, 18);
      if (act === 2) for (let k = 0; k < 3; k++) b.line(hx - 6.4 - k * 1.8, hy + 0.8 - k * 1.2, hx - 6.4 - k * 1.8, hy + 3.4 + k * 1.2, M.white, 4, 0.5);
    },
  },

  // A crow: a hunched black shape, a heavy bill, ragged wings; it hops, spreads and stabs.
  crow: {
    w: 36,
    draw(b, M, f, act) {
      const hop = act === 1 ? Math.max(0, cyc(f)) * 2.4 : act >= 2 ? 3 : 0, y = -hop, dx = lunge(act, 1.5, 3), nod = act === 0 ? cyc(f) * 0.7 : 0;
      for (const x of [-0.5, 2.5]) { b.line(x + dx, -6 + y, x - 0.4 + dx, -0.6 + y, M.dark, 2, 0.7); b.line(x - 2.2 + dx, -0.4 + y, x + 1.4 + dx, -0.4 + y, M.dark, 2, 0.6); }
      b.poly([6 + dx, -10 + y, 14 + dx, -5 + y, 13 + dx, -3.4 + y, 9.5 + dx, -3.8 + y, 4 + dx, -6 + y], M.dark, 0.4);
      if (act >= 2) b.poly([4 + dx, -12 + y, 9 + dx, -23 + y, 11.5 + dx, -20 + y, 12.5 + dx, -16 + y, 11 + dx, -13 + y, 7 + dx, -9 + y], M.dark, 0.45);
      b.ell(1.6 + dx, -9.4 + y, 6.4, 4.6, M.D);
      b.ell(-3 + dx, -11 + y, 3.6, 3.8, M.D);
      b.ell(-2.6 + dx, -9.6 + y, 3, 3, M.A, { rim: false });
      for (let k = 0; k < 3; k++) b.poly([-5.6 + k * 1.6 + dx, -9 + y, -5.4 + k * 1.6 + dx, -5.8 + y, -3.8 + k * 1.6 + dx, -8.4 + y], M.dark, 0.6);
      if (act >= 2) { b.poly([1 + dx, -12 + y, 1 + dx, -24 + y, 4 + dx, -22 + y, 6 + dx, -18 + y, 8 + dx, -14 + y, 5 + dx, -8 + y], M.D, 0.6); for (let k = 0; k < 3; k++) b.line(2 + k * 1.6 + dx, -20 + k * 2.4 + y, 3 + k + dx, -11 + y, M.G, 2, 0.5); }
      else { b.poly([-1 + dx, -13 + y, 5 + dx, -12.4 + y, 11 + dx, -6 + y, 4 + dx, -5.6 + y, 0 + dx, -8 + y], M.dark, 0.55); for (let k = 0; k < 3; k++) b.line(1 + k * 2 + dx, -9 + k * 0.6 + y, 5 + k * 1.8 + dx, -6.4 + y, M.G, 2, 0.5); }
      const hx = -6 + dx, hy = -15 + y + nod;
      b.ell(hx, hy, 3.4, 3, M.D);
      b.poly([hx + 1, hy - 2.4, hx + 4.6, hy - 4.4, hx + 3, hy - 0.4], M.dark, 0.6);
      const gape = act >= 2 ? 1.4 : 0;
      b.poly([hx - 2.4, hy - 1.4, hx - 8, hy + 1 - gape, hx - 2.4, hy + 0.8], M.bone, 0.5);
      b.poly([hx - 2.4, hy + 0.6, hx - 7, hy + 1.6 + gape, hx - 2, hy + 1.8], M.bone, 0.25);
      b.dot(hx - 1, hy - 0.8, M.eye, 4, 2);
    },
  },

  // A strutting rooster: a tall red comb, a fountain of tail feathers and spurs it leaps up to use.
  rooster: {
    w: 36, h: 30,
    draw(b, M, f, act) {
      const st = act === 1 ? cyc(f) : 0, up = act === 3 ? -4 : 0, dx = lunge(act, 2, 2), nod = act === 0 ? cyc(f) * 0.6 : st * 0.8, y = up;
      for (let k = 0; k < 5; k++) { const ex = 11 + k * 0.7 + dx, ey = -22 + k * 4 + cyc(f, k * 0.1) * 0.6 + y; b.limb(5 + dx, -10 + y, 9 + dx, (ey - 14) / 2 - 3 + y / 2, 1.2, k % 2 ? M.G : M.D); b.limb(9 + dx, (ey - 14) / 2 - 3 + y / 2, ex, ey, 1, k % 2 ? M.G : M.D); }
      const kick = act === 3 ? -5 : 0;
      for (const [x, p] of [[2.6, 1], [-0.6, -1]]) {
        const fx = x + st * p * 2.4 + kick, fy = act === 3 ? -4 - (p + 1) : -0.4;
        b.line(x + dx, -5 + y, fx + dx, fy, M.bone, 3, 0.8); b.line(fx - 2.4 + dx, fy, fx + 1 + dx, fy, M.bone, 3, 0.7); b.line(fx + dx, fy - 1.6, fx + 1.8 + dx, fy - 2.4, M.bone, 4, 0.5);
      }
      b.ell(1.4 + dx, -9 + y, 5.8, 4.8, M.A);
      b.ell(-2.6 + dx, -10.4 + y, 3.8, 4.4, M.A);
      b.poly([0 + dx, -12 + y, 6 + dx, -11 + y, 7.6 + dx, -7 + y, 2 + dx, -6.4 + y], M.D, 0.55);
      const hx = -5 + dx, hy = -18.5 + y + nod;
      b.limb(-3 + dx, -12 + y, hx + 0.4, hy + 1, 2.2, M.B);
      for (let k = 0; k < 4; k++) b.poly([hx - 1.4 + k * 1.4, hy + 3, hx - 1.4 + k * 1.7, hy + 8, hx + k * 1.6, hy + 3.4], M.B, 0.7 - k * 0.1);
      b.ell(hx, hy, 2.6, 2.5, M.B);
      for (let k = 0; k < 4; k++) b.ell(hx - 1.8 + k * 1.4, hy - 3 - (k === 1 || k === 2 ? 0.8 : 0), 1, 1.6, M.red);
      b.ell(hx - 1.8, hy + 3, 0.9, 1.7, M.red);
      b.poly([hx - 2, hy - 0.8, hx - 5.6, hy + 0.5 + (act >= 2 ? -0.8 : 0), hx - 2, hy + 1], M.bone, 0.8);
      if (act >= 2) b.poly([hx - 2, hy + 1, hx - 4.8, hy + 2.2, hx - 1.4, hy + 1.8], M.bone, 0.4);
      eyeAt(b, M, hx - 0.8, hy - 0.4);
    },
  },

  // A long-legged running bird: a feather-duster body, a bare neck like a question mark, a stamping kick.
  strider: {
    w: 34, h: 38,
    draw(b, M, f, act) {
      const st = act === 1 ? cyc(f) : 0, bob = act === 1 ? Math.abs(cyc(f)) : cyc(f) * 0.4, dx = lunge(act, 2, 1), y = -bob;
      const leg = (x: number, p: number, m: number, kick: boolean) => {
        const fx = kick ? -11 : x + st * p * 4.4, fy = kick ? -11 : -0.6 - Math.max(0, st * p) * 2;
        const kx = kick ? -3 : x + 2 + st * p * 1.6, ky = kick ? -13 : -8;
        b.limb(x + dx, -14 + y, kx + dx, ky, 1.3, m); b.limb(kx + dx, ky, fx + dx, fy, 0.75, m);
        b.line(fx + dx, fy, fx - 3 + dx, fy + (kick ? -1.6 : 0), M.dark, 2, 0.9); b.line(fx + dx, fy, fx + 1.4 + dx, fy, M.dark, 2, 0.7);
      };
      leg(3.4, -1, M.D, false); 
      for (let k = 0; k < 4; k++) b.ell(9 + dx + k * 0.6, -21 + k * 2 + y, 3, 1.5, k % 2 ? M.white : M.G);
      b.ell(2.4 + dx, -17.5 + y, 7.4, 5.4, M.A);
      for (let k = 0; k < 7; k++) b.ell(-1 + (k % 4) * 3 + dx, -18 + Math.floor(k / 4) * 3 + y, 2.2, 1.6, k % 2 ? M.D : M.A);
      leg(0.6, 1, M.B, act === 3);
      const hx = (act === 2 ? -3 : act === 3 ? -4 : -7) + dx, hy = -31.5 + y + (act === 3 ? 2 : 0);
      b.limb(-3.4 + dx, -18 + y, -7 + dx, -21.5 + y, 1.3, M.B); b.limb(-7 + dx, -21.5 + y, -4.6 + dx, -26 + y, 1.05, M.B); b.limb(-4.6 + dx, -26 + y, hx + 0.8, hy + 1, 1, M.B);
      b.ell(hx, hy, 2.4, 1.9, M.B);
      for (let k = 0; k < 3; k++) b.line(hx + 1, hy - 1.4, hx + 2.6 + k, hy - 4.4 + k * 1.3, M.G, 3, 0.5);
      b.poly([hx - 1.4, hy - 0.9, hx - 6.6, hy + 0.7, hx - 1.4, hy + 1.3], M.bone, 0.7);
      eyeAt(b, M, hx - 0.8, hy - 0.4);
    },
  },
};
