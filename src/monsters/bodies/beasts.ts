// Body plans: beasts. How to add one: docs/monsters.md.
import { cyc, STEP, wv, type Body } from './kit';

export const BEASTS: Record<string, Body> = {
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

  // A woolly mammoth: a high domed head, a curtain of hair, great curled tusks and a trunk; it lifts them and gores.
  mammoth: {
    w: 48, h: 36,
    draw(b, M, f, act) {
      const st = act === 1 ? cyc(f) : 0, dx = act === 2 ? 2 : act === 3 ? -3 : 0, up = act === 2 ? -4 : act === 3 ? 3 : 0, br = act === 0 ? cyc(f) * 0.3 : 0;
      b.cyl(12 + dx * 0.5 - st, -8, 4.6, 8, M.D); b.cyl(-2 + dx * 0.5 + st, -8, 4.6, 8, M.D);
      b.line(18 + dx, -18, 20 + dx + cyc(f, 0.3) * 0.7, -9, M.D, 1, 1.1);
      // Body: a sloping back.
      b.ell(7 + dx, -15.5 + br, 11, 9, M.A); b.ell(1 + dx, -18.5 + br, 8.5, 8.6, M.A);
      b.cyl(9 + dx * 0.5 + st, -8, 5, 8, M.A); b.cyl(-5 + dx * 0.5 - st, -8, 5, 8, M.A);
      for (const x of [9 + st, -5 - st]) for (let i = 0; i < 3; i++) b.dot(x - 1.7 + i * 1.5 + dx * 0.5, -0.5, M.bone, 3, 1);
      // Hair: long ragged fringes along the flank.
      for (let i = 0; i < 10; i++) { const x = -5 + i * 2.3 + dx, y = -9.5 - Math.abs(i - 4.5) * 0.15; b.poly([x - 1.4, y, x + 0.4 + Math.sin(f + i) * 0.3, y + 5 + (i % 3), x + 1.4, y], i % 2 ? M.D : M.A, 0.4); }
      for (let i = 0; i < 9; i++) b.line(1 + (i % 5) * 3 + dx, -21 + Math.floor(i / 5) * 5, 0.4 + (i % 5) * 3 + dx, -18.4 + Math.floor(i / 5) * 5, M.D, 2, 0.6);
      // Head: a dome, a topknot, a small ear.
      const hx = -9 + dx, hy = -20 + up * 0.5 + br;
      b.ell(hx, hy, 6, 6.6, M.A);
      b.ell(hx + 0.5, hy - 5.6, 4.2, 3, M.D);
      for (let i = 0; i < 4; i++) b.poly([hx - 3 + i * 1.8, hy - 6, hx - 3.6 + i * 1.8, hy - 2.4, hx - 1.6 + i * 1.8, hy - 6], M.D, 0.45);
      b.ell(hx + 4.4, hy + 0.4, 2.3, 3.4, M.B); b.ell(hx + 4.6, hy + 0.7, 1.4, 2.3, M.D, { rim: false });
      b.dot(hx - 2.6, hy - 0.4, M.G, 4, 2); b.dot(hx - 2.9, hy - 0.4, M.dark, 0, 1);
      // Trunk: hanging and swinging, thrown up to trumpet.
      const tr = act === 2 ? [[-14, -22], [-17, -28], [-14, -32]] : act === 3 ? [[-15, -12], [-17, -7], [-20, -5]] : [[-14.5, -12], [-14.5 + cyc(f) * 0.6, -6], [-17 + cyc(f), -3]];
      let px = hx - 4, py = hy + 2;
      tr.forEach(([x, y], i) => { b.limb(px, py, x, y, 2 - i * 0.4, M.A); b.line(px - 0.8, py + 0.4, x - 0.8, y, M.D, 2, 0.4); px = x; py = y; });
      // Tusks: long upward curls either side.
      for (const [o, m] of [[1.8, 0], [0, 1]]) {
        const x = hx - 2 + o, y = hy + 4.6 - o * 0.4;
        const pts = act === 3 ? [[x - 5, y - 1], [x - 9, y - 1], [x - 11, y - 4]] : [[x - 2.5, y + 5 + up * 0.3], [x - 7.5, y + 5.5 + up * 0.8], [x - 10.5, y + 0.6 + up]];
        let ax = x, ay = y;
        pts.forEach(([nx, ny], i) => { b.limb(ax, ay, nx, ny, 1.3 - i * 0.28, m ? M.white : M.bone); ax = nx; ay = ny; });
      }
    },
  },

  // A river horse: a dripping mane of weed, a wet dark coat, a fish's fluke for a tail; it rears and stamps.
  kelpie: {
    w: 42, h: 36,
    draw(b, M, f, act) {
      const st = act === 1 ? cyc(f) : 0, rear = act === 2 ? 1 : 0, dx = act === 3 ? -3 : rear * 2;
      const fy = rear * -5, br = act === 0 ? cyc(f) * 0.3 : 0;
      // Tail: a curl of weed ending in a fluke.
      const tw = cyc(f, 0.3) * 1.2;
      b.limb(9 + dx, -13, 14 + dx, -9 + tw * 0.4, 1.7, M.D); b.limb(14 + dx, -9 + tw * 0.4, 15 + dx, -4 + tw * 0.3, 1.2, M.D);
      b.poly([14 + dx, -5, 11.5 + dx, -0.6 + tw * 0.3, 15 + dx, -2, 19 + dx, -1.4 - tw * 0.3, 16.4 + dx, -5], M.G, 0.5);
      // Hind legs, then forelegs (lifted when it rears).
      b.limb(8 + dx, -11, 9.5 + dx - st * 2, -5.5, 1.5, M.D); b.limb(9.5 + dx - st * 2, -5.5, 8.5 + dx - st * 3, -0.8, 1, M.D);
      const fore = (x: number, s: number, m: number) => {
        if (rear) { b.limb(x + dx, -12 + fy, x - 5 + dx, -13 + fy + s, 1.3, m); b.limb(x - 5 + dx, -13 + fy + s, x - 4.5 + dx, -8 + fy + s, 0.9, m); b.ell(x - 4.6 + dx, -7.4 + fy + s, 1.2, 0.8, M.dark); }
        else { const k = act === 3 ? -2 : 0; b.limb(x + dx, -11, x - 0.6 + s * 2 + dx + k, -5.5, 1.3, m); b.limb(x - 0.6 + s * 2 + dx + k, -5.5, x + s * 3 + dx + k, -0.8, 0.9, m); b.ell(x - 0.3 + s * 3 + dx + k, -0.5, 1.3, 0.7, M.dark); }
      };
      fore(-3, -st, M.D);
      b.limb(6.5 + dx, -11, 7.5 + dx + st * 2, -5.5, 1.7, M.A); b.limb(7.5 + dx + st * 2, -5.5, 6.5 + dx + st * 3, -0.8, 1.1, M.A);
      b.ell(6.2 + dx + st * 3, -0.5, 1.4, 0.7, M.dark);
      // Barrel, chest, neck.
      b.limb(6 + dx, -13, -2 + dx, -14 + fy * 0.8 + br, 4.2, M.A);
      b.ell(1.5 + dx, -11 + fy * 0.4 + br, 5, 1.6, M.B, { rim: false });
      fore(-4.5, st, M.A);
      const low = act === 3 ? 6 : 0, hx = -10 + dx - (act === 3 ? 2 : 0), hy = -25 + fy * 0.8 + low + br;
      b.limb(-3 + dx, -15 + fy * 0.8, hx + 3, hy + 0.5, 2.7, M.A);
      // Mane of river weed down the neck, dripping.
      for (let i = 0; i < 6; i++) {
        const u = i / 5, x = hx + 4 + u * 8, y = hy - 1.5 + u * 9 - low * u * 0.6;
        const w2 = Math.sin(f * 1.6 + i) * 0.8;
        b.line(x, y, x + 2.5 + w2, y + 5, M.G, 1 + (i % 2), 1.3);
        if (i % 2) b.dot(x + 2.6 + w2, y + 6.4 + (f + i) % 3 * 0.7, M.white, 3, 1);
      }
      // Long head, ears, a cold glowing eye.
      b.poly([hx + 2.6, hy - 3, hx + 3.6, hy - 6, hx + 4.6, hy - 2.4], M.D, 0.5);
      b.ell(hx + 2, hy - 0.4, 3.1, 2.7, M.A);
      b.limb(hx + 1, hy + 0.4, hx - 3.6, hy + 3, 1.7, M.A);
      b.dot(hx - 4.4, hy + 2.6, M.dark, 0, 1);
      if (act >= 2) b.line(hx - 4.4, hy + 4.4, hx - 1, hy + 2.8, M.red, 1, 0.9); else b.line(hx - 4.2, hy + 4, hx - 1.8, hy + 2.8, M.dark, 0, 0.5);
      b.dot(hx + 0.6, hy - 0.8, M.G, 4, 2);
      if (act === 3) for (let i = 0; i < 5; i++) b.dot(-15 + i * 2, -1 - (i % 2) * 2, M.white, 4, 1);
    },
  },

  // An armoured roller: banded plates, a pointed snout, digging claws; it balls up and bowls into the party.
  armadillo: {
    w: 38,
    draw(b, M, f, act) {
      if (act >= 2 || act === 1) {
        // Balled up: plates radiating from the hub, turning as it rolls.
        const cx = act === 3 ? -7 : act === 2 ? 4 : 0, cy = act === 3 ? -9.5 : -8 - (act === 1 ? Math.abs(cyc(f)) * 1 : 0);
        const a0 = act === 1 ? -f * Math.PI / 8 : act === 3 ? 0.5 : 0.2;
        for (let i = 0; i < 8; i++) { const a = a0 + i * Math.PI / 4; b.poly([cx + Math.cos(a - 0.2) * 7, cy + Math.sin(a - 0.2) * 7, cx + Math.cos(a) * 9.8, Math.min(0, cy + Math.sin(a) * 9.8), cx + Math.cos(a + 0.2) * 7, cy + Math.sin(a + 0.2) * 7], M.G, 0.6); }
        b.ell(cx, cy, 8, 8, M.A);
        for (let i = 0; i < 8; i++) { const a = a0 + (i + 0.5) * Math.PI / 4; b.line(cx + Math.cos(a) * 2, cy + Math.sin(a) * 2, cx + Math.cos(a) * 7.6, cy + Math.sin(a) * 7.6, M.D, 1, 0.9); }
        b.ell(cx, cy, 2.6, 2.6, M.B);
        if (act !== 3) b.dot(cx - 0.8, cy - 0.4, M.eye, 4, 1);
        for (let i = 0; i < 4; i++) act === 3 ? b.line(5 + (i % 2) * 2, -14 + i * 3.4, 11 + (i % 2) * 3, -14 + i * 3.4, M.white, 3, 0.7) : b.dot(10 + cx * 0.5 + i * 1.6, -0.8 - (i % 2) * 1.6, M.bone, 2, 1);
        return;
      }
      const br = cyc(f) * 0.3;
      b.limb(9, -4, 16, -1.6 + cyc(f, 0.3) * 0.6, 1.3, M.D);
      for (const x of [6, -4]) b.limb(x + 1.5, -4, x + 2, -0.8, 1.3, M.D);
      b.ell(2, -3.6, 8, 2.4, M.B);
      // Shell in bands, each edged with the accent colour.
      b.ell(2, -7.6 - br, 9.6, 6.6, M.A);
      for (let i = 0; i < 6; i++) { const x = -5 + i * 2.8, h2 = 6.2 * Math.sqrt(Math.max(0, 1 - ((x - 2) / 9.6) ** 2)); b.line(x, -7.6 - br - h2, x + 1, -4, M.D, 1, 0.8); b.poly([x - 0.2, -7.4 - br - h2, x + 1.4, -10 - br - h2, x + 2, -7.2 - br - h2], M.G, 0.6); }
      b.rect(-6, -4.2, 16.5, 1, M.G, 2);
      for (const x of [6, -5]) { b.limb(x, -4, x - 0.4, -1, 1.5, M.B); for (let i = 0; i < 3; i++) b.line(x - 1.4 + i, -0.8, x - 2.6 + i, -0.1, M.bone, 3, 0.5); }
      // Head: armoured brow, long snout, tall ears.
      const hx = -9.5, hy = -6 + cyc(f, 0.25) * 0.5;
      b.poly([hx + 1.4, hy - 2, hx + 2.4, hy - 6.4, hx + 3.6, hy - 1.6], M.B, 0.5); b.poly([hx - 0.2, hy - 2, hx + 0.2, hy - 5.8, hx + 1.8, hy - 1.8], M.B, 0.7);
      b.ell(hx + 0.6, hy, 3.2, 2.7, M.B); b.limb(hx - 1, hy + 0.6, hx - 6, hy + 2.6, 1.1, M.B); b.dot(hx - 7, hy + 2.6, M.dark, 0, 1);
      b.ell(hx + 0.8, hy - 1.4, 2.6, 1.5, M.A); b.dot(hx - 0.9, hy + 0.1, M.eye, 4, 2); b.dot(hx - 1.1, hy + 0.1, M.dark, 0, 1);
    },
  },

  // A griffon: a lion behind, an eagle in front. A white hooked head, feathered wings on the shoulders, talons
  // for forefeet and a tufted tail; it rears with its wings spread, then lunges talons first.
  griffon: {
    w: 46, h: 38,
    draw(b, M, f, act) {
      const st = act === 1 ? wv(STEP, f) : 0;
      const rear = act === 2 ? 1 : 0, lunge = act === 3 ? 1 : 0;
      const by = -11.5, lean = -lunge * 3, up = rear * 3;
      const fl = act === 2 ? 1 : act === 3 ? 0.1 : act === 1 ? 0.4 + cyc(f) * 0.22 : 0.3 + cyc(f) * 0.1;
      // Tail: a lion's, with a dark tuft.
      const sw = Math.sin(f * Math.PI / 2) * (act === 0 ? 1.6 : 1);
      b.limb(10.5 + lean, by, 15, by - 2 + sw * 0.3, 1, M.A);
      b.limb(15, by - 2 + sw * 0.3, 17.6 + sw * 0.4, by - 7, 0.8, M.A);
      b.ell(18 + sw * 0.6, by - 8.8, 1.7, 2.1, M.D);
      const wing = (m: number, rx: number, ry: number, lift: number, len: number) => {
        const ex = rx + len * 0.28, ey = ry - 4 - lift * 6, tx = rx + len * (1 - lift * 0.25), ty = ry - 2 - lift * 14;
        b.poly([rx - 1.4, ry + 0.6, ex - 1, ey - 1, tx, ty, tx + 1.6, ty + 2.6, tx - 0.4, ty + 4.4, ex + 5.4, ey + 7.4 - lift, ex + 2.4, ey + 8.6 - lift, rx + 3.6, ry + 2.4], m,
          (_x, y) => 0.7 - (y - ey) * 0.035);
        for (let k = 0; k < 4; k++) { const u = 0.25 + k * 0.22, x = ex + (tx - ex) * u, y = ey + (ty - ey) * u; b.line(x + 0.4, y + 1.6, x + 1.6, y + 5.4 - lift, M.D, 1, 0.5); }
        b.limb(rx, ry, ex, ey, 1.1, m);
      };
      const hind = (x: number, ph: number, m: number) => {
        const kx = x + 2, ky = by + 6;
        b.ell(x, by + 1.4, 2.6, 3.2, m);
        b.limb(x, by + 2, kx, ky, 1.5, m); b.limb(kx, ky, x - 0.4 + ph * 1.8, -1, 1.05, m);
        b.ell(x - 1.2 + ph * 1.8, -0.6, 1.9, 0.8, m);
      };
      // A foreleg is an eagle's: a feathered thigh, a bare shank in the accent, three hooked claws.
      const fore = (x: number, y: number, fx: number, fy: number, m: number) => {
        const kx = (x + fx) / 2 - 0.6, ky = (y + fy) / 2;
        b.limb(x, y, kx, ky, 1.7, m);
        b.line(kx, ky, fx, fy, M.G, 1, 1.1);
        for (const d of [-1, 0, 1]) b.line(fx, fy, fx - 1.7 + d * 0.5, fy + 0.7 + d * 0.5, M.bone, 3, 0.5);
      };
      wing(M.D, 0.5 + lean, by - 3 - up * 0.6, fl * 0.9 + 0.12, 15);
      hind(8, st - 0.5, M.D);
      if (!lunge && !rear) fore(-3.4, by + 1, -4.4 + (0.5 - st) * 1.8, -1, M.D);
      // Body: a lion's barrel and haunch, a deep feathered chest.
      b.ell(3.5 + lean, by - up * 0.3, 8.4, 4.3, M.A);
      b.ell(4 + lean, by + 2.2, 5.6, 1.5, M.B, { rim: false });
      b.ell(-4.4 + lean, by - 1 - up, 4.9, 5.2, M.A);
      hind(10 + lean * 0.3, 0.5 - st, M.A);
      if (lunge) { fore(-5 + lean, by, -17, by - 1.5, M.A); fore(-4.4 + lean, by + 1.6, -16, by + 3, M.A); }
      else if (rear) { fore(-5, by - 1, -11, by - 7, M.A); fore(-4.6, by + 1.5, -10.5, by - 1.5, M.A); }
      else fore(-5.4, by + 1, -6.4 + (st - 0.5) * 1.8, -1, M.A);
      // Neck ruff and the eagle head.
      const hx = -9.6 + lean * 1.2, hy = by - 7.4 - up * 1.5;
      b.limb(-5.6 + lean, by - 3.5 - up, hx + 1.4, hy + 1.6, 2.7, M.A);
      for (let k = 0; k < 4; k++) b.poly([-8.2 + lean + k * 1.5, by - 3.2 - up + k * 0.7, -7.4 + lean + k * 1.5, by - 0.2 - up + k * 0.5, -6.4 + lean + k * 1.5, by - 3 - up + k * 0.7], M.B, 0.7);
      b.poly([hx + 1.2, hy - 2.2, hx + 4.6, hy - 5.4, hx + 3.2, hy - 1], M.A, 0.45);
      b.ell(hx, hy, 3.5, 3.2, M.white);
      b.poly([hx - 0.2, hy - 2.8, hx + 2.4, hy - 6, hx + 2, hy - 2], M.white, 0.7);
      const open = act >= 2 ? 1.5 : 0;
      b.poly([hx - 2.4, hy - 1.2, hx - 6.2, hy - 0.4, hx - 7, hy + 1.8, hx - 5.6, hy + 0.9, hx - 2.4, hy + 0.9], M.G, 0.7);
      if (open) b.poly([hx - 2.4, hy + 1, hx - 5.4, hy + 1.2, hx - 2.6, hy + 2.2], M.red, 0.2);
      b.poly([hx - 2.4, hy + 1 + open * 0.5, hx - 5.2, hy + 1.4 + open, hx - 2.2, hy + 2.2 + open * 0.6], M.G, 0.45);
      b.dot(hx - 1.2, hy - 0.7, M.dark, 0, 1);
      b.line(hx - 2.6, hy - 1.9, hx + 0.4, hy - 1.5, M.D, 0, 0.6);
      wing(M.A, -2.6 + lean, by - 3.4 - up * 0.6, fl, 17);
    },
  },
};
