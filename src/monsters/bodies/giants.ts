// Body plans: giants and living stone. How to add one: docs/monsters.md.
import { cyc, type Body } from './kit';

export const GIANTS: Record<string, Body> = {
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

  // A one-eyed giant with a horn and a stone club: it hauls the club overhead and brings it down.
  cyclops: {
    w: 46, h: 38,
    draw(b, M, f, act) {
      const st = act === 1 ? cyc(f) : 0, br = act === 0 ? cyc(f) * 0.4 : 0, lean = act === 2 ? 2 : act === 3 ? -3 : 0;
      b.limb(5, -10, 6 - st * 2, -1.6, 2.8, M.D); b.ell(5 - st * 2, -1, 3.4, 1.2, M.D);
      b.limb(-2, -10, -3 + st * 2, -1.6, 2.9, M.A); b.ell(-4 + st * 2, -1, 3.6, 1.3, M.A);
      // Far arm.
      b.limb(7 + lean, -22, 11 + lean, -15, 2.2, M.D); b.limb(11 + lean, -15, 9 + lean, -9 + st, 2, M.D);
      // Belly, chest and a hide kilt.
      b.ell(1.5 + lean * 0.5, -15, 8, 7, M.A); b.ell(1.5 + lean, -21 - br, 8.6, 5.6, M.A);
      b.ell(-0.5 + lean * 0.5, -14.4, 5, 4.6, M.B, { rim: false, bias: 0.05 });
      b.poly([-6.4 + lean * 0.4, -11.4, 9.4 + lean * 0.4, -11.4, 9, -6, 6, -7.4, 3.4, -5, 0.6, -7.2, -2.6, -5, -6, -6.6], M.D, 0.35);
      b.line(-6.4 + lean * 0.4, -11.4, 9.2 + lean * 0.4, -11.4, M.bone, 1, 1.1);
      b.line(-5 + lean, -24, 7 + lean * 0.6, -13, M.dark, 2, 1.1);
      // Head: one great eye, a stub horn, a tusked underbite.
      const hx = -2.5 + lean * 1.3, hy = -28.5 - br;
      b.poly([hx - 0.6, hy - 4, hx - 1.8, hy - 8, hx + 2, hy - 4.2], M.bone, 0.6);
      b.ell(hx + 4.4, hy + 0.4, 1.4, 1.8, M.D);
      b.ell(hx, hy, 4.8, 4.7, M.A); b.ell(hx - 1, hy + 3, 4, 2.2, M.A);
      if (act === 0 && Math.floor(f) === 3) b.line(hx - 3.6, hy - 0.8, hx + 1.4, hy - 0.8, M.dark, 0, 0.7);
      else { b.ell(hx - 1.1, hy - 0.9, 2.8, 2.4, M.white, { rim: false, bias: 0.2 }); b.ell(hx - 1.8, hy - 0.8, 1.4, 1.5, M.eye, { rim: false }); b.dot(hx - 2.1, hy - 0.8, M.dark, 0, 2); }
      b.line(hx - 4.4, hy - 3.2, hx + 2, hy - 3.4 + (act >= 2 ? 0.8 : 0), M.D, 0, 1.2);
      b.line(hx - 4, hy + 3, hx + 1.4, hy + 3.2, M.dark, 0, 0.7);
      for (const x of [-3.4, 0.4]) b.poly([hx + x - 0.6, hy + 3.4, hx + x, hy + 1.2, hx + x + 0.6, hy + 3.4], M.white, 0.9);
      // Near arm and the club.
      const hand = act === 2 ? [-3, -32] : act === 3 ? [-13, -12] : [-11, -12 - st];
      const end = act === 2 ? [11, -36] : act === 3 ? [-19, -3.5] : [-14.5, -25 - st];
      const el = act === 2 ? [-10, -27] : act === 3 ? [-10, -19] : [-10.5, -18];
      const club = () => {
        b.limb(hand[0], hand[1], end[0], end[1], 1.3, M.bone);
        for (const [u, rr] of [[0.7, 2.3], [0.9, 3]]) b.ell(hand[0] + (end[0] - hand[0]) * u, hand[1] + (end[1] - hand[1]) * u, rr, rr, M.metal);
      };
      club();
      b.limb(-5 + lean, -22, el[0], el[1], 2.5, M.A); b.limb(el[0], el[1], hand[0], hand[1], 2.2, M.A); b.ell(hand[0], hand[1], 2.5, 2.2, M.A);
      if (act === 3) for (let i = 0; i < 5; i++) b.dot(-21 + i * 2.4, -0.8 - (i % 2) * 2, M.bone, 3, 1);
    },
  },

  // A mountain troll: hunched and long-armed, a great nose, ragged ears and tusks under a tuft of hair. It
  // heaves a boulder overhead and smashes it down.
  troll: {
    w: 44, h: 40,
    draw(b, M, f, act) {
      const st = act === 1 ? cyc(f) : 0, br = act === 0 ? cyc(f) * 0.5 : 0;
      const up = act === 2, slam = act === 3, lean = slam ? -3 : up ? 1.5 : 0;
      // Legs: short and bowed, on big flat feet.
      b.limb(6, -9, 7 - st * 1.6, -1.6, 2.4, M.D); b.ell(5.4 - st * 1.6, -0.9, 3.6, 1.2, M.D);
      b.limb(-0.5, -9, -1.5 + st * 1.6, -1.6, 2.6, M.A); b.ell(-3.2 + st * 1.6, -0.9, 3.9, 1.3, M.A);
      const rock: [number, number] = up ? [lean - 1, -33] : [-15, -4.4];
      const arm = (sx: number, sy: number, hx2: number, hy2: number, m: number, r2: number) => {
        const ex = (sx + hx2) / 2 + (up ? (sx < 2 ? -3.4 : 3.4) : sx < 2 ? -1 : 2.2), ey = (sy + hy2) / 2 + (up ? 0 : 1.4);
        b.limb(sx, sy, ex, ey, r2, m); b.limb(ex, ey, hx2, hy2, r2 * 0.9, m); b.ell(hx2, hy2, r2 * 1.35, r2 * 1.2, m);
      };
      // Far arm.
      if (up) arm(8 + lean, -22, rock[0] + 3.4, rock[1] + 2.6, M.D, 1.9);
      else if (slam) arm(7 + lean, -21, rock[0] + 3.6, rock[1] - 3, M.D, 1.9);
      else arm(9, -21, 11.6 - st * 1.4, -5.4, M.D, 1.9);
      // A pot belly under a humped back, and a hide kilt.
      b.ell(3.4 + lean * 0.4, -14, 7.6, 6.4, M.A);
      b.ell(5 + lean, -21.4 - br, 7.4, 5.8, M.A, { bias: 0.05 });
      b.ell(0.6 + lean * 0.4, -13.4, 4.4, 4, M.A, { rim: false, bias: 0.16 });
      b.dot(-0.6 + lean * 0.4, -11.4, M.D, 1, 1);
      for (const [x, y] of [[6, -26.2], [9.4, -24.6], [11.4, -21.4], [10.2, -17.4]]) b.ell(x + lean, y - br, 1.1, 0.9, M.D, { rim: false });
      b.poly([-4, -9.8, 10.8, -9.8, 10, -5.4, 6.6, -7.2, 3.4, -4.4, 0, -7.2, -3.4, -5.2], M.D, 0.35);
      b.line(-4, -9.8, 10.8, -9.8, M.bone, 1, 1);
      // Head: thrust forward below the shoulders.
      const hx = -6.4 + lean * 1.4, hy = -25 - br + (up ? -1 : 0);
      b.poly([hx + 2, hy - 1.6, hx + 8, hy - 5.6, hx + 6.4, hy - 1.4, hx + 3.6, hy + 1.6], M.D, 0.4);
      b.ell(hx, hy, 4.5, 4.1, M.A);
      b.ell(hx - 0.8, hy + 2.8, 4.3, 2.3, M.A);
      b.poly([hx - 2.6, hy - 3.2, hx - 2.2, hy - 7, hx - 0.6, hy - 4.6, hx + 0.6, hy - 8.6, hx + 1.8, hy - 4.6, hx + 3.6, hy - 7.4, hx + 3.8, hy - 2.6], M.G, 0.5);
      b.poly([hx + 1.6, hy - 1, hx + 6.6, hy - 4.6, hx + 5.4, hy - 0.6, hx + 2.6, hy + 1.4], M.A, 0.55);
      if (act === 0 && Math.floor(f) === 3) b.line(hx - 2.6, hy - 1.4, hx + 0.4, hy - 1.4, M.dark, 0, 0.6);
      else { b.ell(hx - 1, hy - 1.4, 1.5, 1.2, M.white, { rim: false, bias: 0.3 }); b.dot(hx - 1.5, hy - 1.4, M.dark, 0, 1); }
      b.line(hx - 3.4, hy - 3.1, hx + 0.8, hy - 2.7 + (act >= 2 ? 0.7 : 0), M.D, 0, 1.1);
      b.ell(hx - 4.9, hy + 0.9, 2.5, 2.1, M.A, { bias: 0.2 });
      b.dot(hx - 5.8, hy + 2.2, M.dark, 0); b.dot(hx - 3.6, hy - 0.2, M.D, 1);
      if (act >= 2) b.poly([hx - 4.4, hy + 3, hx + 1.4, hy + 3.2, hx - 1.4, hy + 4.8], M.red, 0.15);
      else b.line(hx - 4.4, hy + 3.4, hx + 1.6, hy + 3.6, M.dark, 0, 0.7);
      for (const x of [-3.6, 0.6]) b.poly([hx + x - 0.7, hy + 3.9, hx + x, hy + 1.4, hx + x + 0.7, hy + 3.9], M.white, 0.9);
      // The boulder, then the near arm over it.
      if (up || slam) {
        b.ell(rock[0], rock[1], 4.6, 4.1, M.metal, { bias: 0.08 });
        b.line(rock[0] - 2.4, rock[1] - 1, rock[0] + 0.6, rock[1] + 1.6, M.dark, 0, 0.5); b.line(rock[0] + 0.6, rock[1] + 1.6, rock[0] + 2.6, rock[1] + 0.6, M.dark, 0, 0.5);
      }
      if (up) arm(-1.4 + lean, -23, rock[0] - 3.6, rock[1] + 2.4, M.A, 2.1);
      else if (slam) arm(-1.6 + lean, -20.4, rock[0] + 1, rock[1] - 4, M.A, 2.1);
      else arm(-1, -20.4, -8.4 + st * 1.4, -3.4, M.A, 2.1);
      if (slam) { for (let k = 0; k < 6; k++) b.dot(-20.4 + k * 2.3, -0.8 - (k % 3) * 2.2, M.metal, 3, 1); b.line(-19, -0.4, -10, -0.4, M.dark, 0, 0.5); }
    },
  },
};
