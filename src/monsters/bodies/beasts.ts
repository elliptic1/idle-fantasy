// Body plans: beasts. How to add one: docs/monsters.md.
import { lunge, eyeAt, legs, cyc, STEP, wv, type Body } from './kit';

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

  // A fox: a white bib, black stockings and a brush of a tail as big as itself; it dives nose first.
  fox: {
    w: 40,
    draw(b, M, f, act) {
      const dx = lunge(act, 2, 4), by = -8.5 + (act === 2 ? 1.5 : act === 3 ? -1.5 : 0), sw = cyc(f) * 1.2;
      b.limb(7 + dx, by, 12 + dx, by - 2 + sw * 0.4, 1.8, M.A);
      b.ell(14 + dx, by - 5 + sw * 0.6, 3, 4.6, M.A);
      b.ell(14.6 + dx, by - 9 + sw, 1.9, 2.4, M.white);
      legs(b, M, true, 7 + dx, -3.5 + dx, by + 1, 1, f, act, M.dark);
      b.ell(2 + dx, by, 7.5, 3.4, M.A);
      b.ell(-4 + dx, by - 0.4, 3.8, 3.8, M.A);
      b.ell(-5.6 + dx, by + 1, 2.2, 2.8, M.white, { rim: false });
      legs(b, M, false, 7 + dx, -3.5 + dx, by + 1, 1.1, f, act, M.dark);
      const hx = -8 + dx, hy = by - 5.5 + (act === 3 ? 2 : 0);
      b.poly([hx - 1.6, hy - 1.6, hx - 1.8, hy - 7, hx + 1, hy - 2.4], M.D, 0.35);
      b.poly([hx + 0.6, hy - 1.8, hx + 2.4, hy - 6.6, hx + 3.4, hy - 0.8], M.A, 0.6);
      b.ell(hx, hy, 3.6, 2.9, M.A);
      b.poly([hx - 2, hy - 1.4, hx - 7, hy + 1.4, hx - 1.6, hy + 2.6], M.A, 0.6);
      b.poly([hx - 1.4, hy + 0.8, hx - 6.4, hy + 1.6, hx - 1, hy + 2.8], M.white, 0.7);
      b.dot(hx - 6.8, hy + 1, M.dark, 0, 2);
      eyeAt(b, M, hx - 1.6, hy - 0.8);
      if (act === 3) b.poly([hx - 5.4, hy + 2.2, hx - 1.4, hy + 2.8, hx - 4.6, hy + 4.4], M.red, 0.2);
    },
  },

  // A tall stag: slim legs, a proud neck and a branching rack that it lowers to charge.
  stag: {
    w: 40, h: 38,
    draw(b, M, f, act) {
      const dx = lunge(act, 2, 2), by = -14, br = cyc(f) * 0.3;
      legs(b, M, true, 7.5 + dx, -3.5 + dx, by + 2, 1, f, act, M.dark);
      b.ell(2 + dx, by - br, 8, 4, M.A);
      b.ell(2.5 + dx, by + 2.2, 5.5, 1.5, M.B, { rim: false });
      b.ell(-4 + dx, by - 0.6 - br, 4, 4.2, M.A);
      b.poly([9 + dx, by - 3, 12 + dx, by - 4.6, 10.6 + dx, by], M.white, 0.7);
      for (let k = 0; k < 5; k++) b.dot(-0.5 + k * 1.9 + dx, by - 2.4 + (k % 2) * 1.5, M.B, 4, 1);
      legs(b, M, false, 7.5 + dx, -3.5 + dx, by + 2, 1.15, f, act, M.dark);
      const low = act === 3, hx = low ? -11 : act === 2 ? -5 : -8.5, hy = low ? by - 1 : act === 2 ? by - 11 : by - 9 + br;
      b.limb(-5 + dx, by - 2, hx + 1.4, hy + 1, 2, M.A);
      // The rack: two beams with tines, swept forward on the charge.
      const antler = (ox: number, m: number) => {
        const tx = low ? -6 : 3.5, ty = low ? -5 : -10;
        const mx = hx + ox + tx * 0.45 + (low ? 0 : 1), my = hy - 2 + ty * 0.5;
        b.limb(hx + ox, hy - 2, mx, my, 0.75, m); b.limb(mx, my, hx + ox + tx, hy - 2 + ty, 0.6, m);
        b.limb(mx, my, mx - (low ? 3.6 : 3.4), my - (low ? 0.4 : 2.6), 0.55, m);
        b.limb((mx + hx + ox + tx) / 2, (my + hy - 2 + ty) / 2, (mx + hx + ox + tx) / 2 - 2.8, (my + hy - 2 + ty) / 2 - 2.6, 0.5, m);
      };
      antler(1.8, M.D); 
      b.ell(hx, hy, 2.6, 2.2, M.A);
      b.poly([hx - 1.6, hy - 1.2, hx - 5.6, hy + 1.2, hx - 5, hy + 2.6, hx - 0.6, hy + 2], M.A, 0.55);
      b.poly([hx + 1.6, hy - 0.8, hx + 5, hy - 1.6, hx + 2, hy + 1], M.D, 0.5);
      b.dot(hx - 5.4, hy + 1.6, M.dark, 0, 2);
      eyeAt(b, M, hx - 1.4, hy - 0.4);
      antler(0, M.bone);
    },
  },

  // A long-eared hare that travels in bounds and kicks with both hind feet.
  hare: {
    w: 30,
    draw(b, M, f, act) {
      const hop = act === 1 ? Math.max(0, cyc(f)) * 4 : act === 3 ? 4 : 0, y = -hop, dx = lunge(act, 2, 3);
      const twitch = act === 0 ? cyc(f) * 0.8 : 0, reach = hop > 1 ? 3 : 0;
      b.ell(8 + dx, -6 + y, 2, 2, M.white);
      b.limb(4 + dx, -4 + y, 5 + dx + reach, -0.8 + y * 0.5, 1.2, M.D);
      b.limb(-3 + dx, -5 + y, -4 + dx - reach, -0.8 + y * 0.6, 0.9, M.D);
      b.ell(2.5 + dx, -6 + y, 5.4, 4.6, M.A);
      b.ell(-2 + dx, -7 + y, 3.6, 3.6, M.A);
      b.ell(-2.6 + dx, -5.4 + y, 2.2, 2.6, M.B, { rim: false });
      b.ell(4.4 + dx, -4 + y, 3.2, 2.8, M.A);
      b.ell(2.4 + dx + reach, -0.9 + y * 0.6, 3.2, 0.9, M.B);
      b.limb(-2.6 + dx, -4.6 + y, -3.6 + dx - reach, -0.8 + y * 0.6, 0.9, M.A);
      const hx = -5 + dx, hy = -11.5 + y, flat = act >= 2 ? 1 : 0;
      for (const [o, m] of [[1.8, M.D], [0, M.A]]) {
        const tx = hx + o + 1 + flat * 5 + twitch * (o ? -0.5 : 1), ty = hy - 10 + flat * 4;
        b.limb(hx + o, hy - 1.6, (hx + o + tx) / 2, (hy + ty) / 2, 1.1, m); b.limb((hx + o + tx) / 2, (hy + ty) / 2, tx, ty, 1.25, m);
        if (!o) b.line(hx + o + 0.2, hy - 3, tx, ty + 1, M.G, 2, 0.6);
      }
      b.ell(hx, hy, 3.3, 2.8, M.A);
      b.ell(hx - 2, hy + 1, 1.8, 1.4, M.B);
      b.dot(hx - 3.6, hy + 0.3, M.red, 3, 1);
      b.rect(hx - 3, hy + 2, 1, 1.4, M.white, 4);
      eyeAt(b, M, hx - 1, hy - 0.8);
    },
  },

  // A long-armed monkey: a pale face, a curling tail, and always something in its hand to throw.
  monkey: {
    w: 34, h: 30,
    draw(b, M, f, act) {
      const st = act === 1 ? cyc(f) : 0, bob = act === 0 ? cyc(f) * 0.5 : Math.abs(st), dx = act === 2 ? 1.5 : act === 3 ? -2 : 0, y = -bob;
      b.limb(4 + dx, -7 + y, 9 + dx, -6 + y, 0.9, M.D); b.limb(9 + dx, -6 + y, 12 + dx, -11 + y, 0.8, M.D);
      b.limb(12 + dx, -11 + y, 9.6 + dx, -14.5 + y, 0.7, M.D); b.limb(9.6 + dx, -14.5 + y, 8.4 + dx, -12 + y, 0.6, M.D);
      for (const s of [1, -1]) {
        const fx = (s > 0 ? 3.5 : -2.5) + st * s * 2;
        b.limb(1.5 * s + dx, -6 + y, s * 4 + dx, -3.6, 1.4, s > 0 ? M.D : M.A); b.limb(s * 4 + dx, -3.6, fx + dx, -0.8, 1.1, s > 0 ? M.D : M.A);
        b.ell(fx - 0.8 + dx, -0.7, 1.9, 0.8, M.B);
      }
      b.limb(3 + dx, -13 + y, 6.5 + dx, -7 + y - st, 1.2, M.D); b.ell(6.8 + dx, -6 + y - st, 1.3, 1.2, M.B);
      b.ell(0.6 + dx, -9.5 + y, 4.4, 5.4, M.A);
      b.ell(-0.6 + dx, -8.6 + y, 2.8, 3.8, M.B, { rim: false });
      const ax = act === 2 ? 5 : act === 3 ? -13 : -7, ay = act === 2 ? -26 : act === 3 ? -15 : -8 + st;
      b.limb(-2.4 + dx, -13 + y, (ax - 2.4) / 2 - (act ? 0 : 1.6), (ay - 13) / 2 + y + 0.5, 1.3, M.A); b.limb((ax - 2.4) / 2 - (act ? 0 : 1.6), (ay - 13) / 2 + y + 0.5, ax, ay + y, 1.1, M.A);
      b.ell(ax, ay + y, 1.4, 1.3, M.B);
      if (act !== 3) b.ell(ax - 0.8, ay - 2 + y, 1.9, 1.9, M.G); else for (let i = 0; i < 3; i++) b.dot(ax - 1.6 - i, ay - 3 + i * 2.4, M.G, 4, 1);
      const hx = -1 + dx, hy = -18.5 + y;
      for (const s of [-1, 1]) { b.ell(hx + s * 4.4, hy, 1.7, 1.9, M.A); b.ell(hx + s * 4.4, hy, 0.9, 1.1, M.B, { rim: false }); }
      b.ell(hx, hy, 4.4, 4, M.A);
      b.ell(hx - 0.8, hy + 0.2, 3.1, 2.3, M.B, { rim: false }); b.ell(hx - 1, hy + 2.2, 2.6, 1.7, M.B);
      b.dot(hx - 2.4, hy - 0.4, M.dark, 0, 1); b.dot(hx + 0.6, hy - 0.4, M.dark, 0, 1);
      if (act >= 2) b.ell(hx - 1, hy + 2.4, 1.6, 1.1, M.red, { rim: false }); else b.line(hx - 2.4, hy + 2.6, hx + 0.6, hy + 2.6, M.D, 0);
    },
  },

  // A hedgehog under a dome of quills; it bristles, then rolls at you as a ball of spikes.
  hedgehog: {
    w: 30,
    draw(b, M, f, act) {
      const quills = (cx: number, cy: number, rx: number, ry: number, a0: number, a1: number, n: number, len: number) => {
        for (let k = 0; k < n; k++) {
          const a = a0 + (a1 - a0) * k / (n - 1), c = Math.cos(a), s = Math.sin(a), px = -s * 1.1, py = c * 1.1;
          b.poly([cx + c * rx * 0.8 + px, cy + s * ry * 0.8 + py, cx + c * (rx + len), cy + s * (ry + len), cx + c * rx * 0.8 - px, cy + s * ry * 0.8 - py], k % 2 ? M.D : M.G, 0.55);
        }
      };
      if (act === 3) {
        quills(-3, -7.5, 5.6, 5.6, f, f + Math.PI * 2 * 11 / 12, 12, 2.6);
        b.ell(-3, -7.5, 5.8, 5.8, M.D);
        for (let k = 0; k < 8; k++) { const a = f + k * 0.8; b.line(-3 + Math.cos(a) * 2, -7.5 + Math.sin(a) * 2, -3 + Math.cos(a) * 4.6, -7.5 + Math.sin(a) * 4.6, M.B, 3, 0.5); }
        for (let k = 0; k < 3; k++) b.line(6 + k, -4 - k * 3, 10 + k, -4 - k * 3, M.white, 4, 0.4);
        return;
      }
      const st = act === 1 ? cyc(f) : 0, bris = act === 2 ? 2 : 0, br = act === 0 ? cyc(f) * 0.4 : 0;
      for (const [x, p] of [[-3, 1], [4.5, -1]]) b.ell(x + st * p * 1.4, -0.8, 1.6, 0.9, M.B);
      quills(2, -5.5, 7, 6, Math.PI, Math.PI * 2.05, 11, 2.2 + bris + br);
      b.ell(2, -5.5, 7.4, 5.4, M.D);
      for (let k = 0; k < 11; k++) { const x = -3 + (k % 4) * 3 + (k > 3 && k < 8 ? 1.4 : 0), y = -9.4 + Math.floor(k / 4) * 2.6; b.line(x, y, x + 1.4, y - 1.8 - bris * 0.4, k % 3 ? M.A : M.G, 3, 0.5); }
      b.ell(-5.6, -4.6, 3.6, 3, M.B);
      b.poly([-7, -6, -11.8, -3.6 + br * 0.5, -7, -2.6], M.B, 0.6);
      b.ell(-11.6, -3.8 + br * 0.5, 0.9, 0.8, M.dark);
      b.ell(-4, -7.6, 1.4, 1.4, M.B);
      eyeAt(b, M, -7, -5.2);
    },
  },

  // A mole half out of its hill: a velvet barrel, a pink star of a nose, and shovel hands.
  mole: {
    w: 34,
    draw(b, M, f, act) {
      const up = act === 2 ? -2 : act === 3 ? 2 : act === 1 ? cyc(f) * 1 : cyc(f) * 0.5, dx = act === 3 ? -3 : 0;
      b.ell(1 + dx, -9 - up, 6.4, 8.4, M.A);
      b.ell(0 + dx, -7 - up, 4, 5.4, M.B, { rim: false, bias: -0.05 });
      const hx = -2.4 + dx, hy = -14 - up;
      b.ell(hx, hy, 4.6, 4, M.A);
      b.poly([hx - 2.6, hy - 1.8, hx - 8, hy + 0.8, hx - 2, hy + 2.6], M.A, 0.6);
      for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3 + f * 0.3; b.line(hx - 8, hy + 0.8, hx - 8 + Math.cos(a) * 1.9, hy + 0.8 + Math.sin(a) * 1.9, M.red, 4, 0.7); }
      b.line(hx - 1.8, hy - 1, hx - 0.4, hy - 1.4, M.dark, 0, 0.6);
      b.rect(hx - 4.6, hy + 2, 1.2, 1.6, M.white, 4);
      const hand = (x: number, y: number, s: number, m: number) => {
        b.ell(x, y, 2.6, 2.2, m);
        for (let k = -1; k <= 1; k++) b.poly([x - 1.6 * s + k * 0.2, y + k * 1.5 - 0.7, x - 5 * s, y + k * 2.1 - (act === 2 ? 2 : 0), x - 1.6 * s, y + k * 1.5 + 0.7], M.bone, 0.75);
      };
      const lift = act === 2 ? -9 : act === 3 ? 1 : 0, dig = act === 1 ? cyc(f, 0.25) * 2 : 0;
      b.limb(5 + dx, -9 - up, 8.4, -7 + lift + dig, 1.5, M.D); hand(9, -6 + lift + dig, -1, M.B);
      b.limb(-3 + dx, -9 - up, -7.4 + dx, -6 + lift - dig, 1.6, M.A); hand(-8.4 + dx, -5.4 + lift - dig, 1, M.B);
      // The molehill, crumbling.
      b.ell(1, -0.6, 11.5, 3.2, M.dark, { bias: 0.25 });
      for (let k = 0; k < 7; k++) b.ell(-8 + k * 3, -2.4 - (k % 2) * 0.8, 1.5, 1.1, M.dark, { bias: 0.35 });
      if (act === 3) for (let k = 0; k < 4; k++) b.dot(-10 - k * 1.4, -4 - k * 2, M.dark, 3, 2);
    },
  },

  // A bull all shoulder: a small low head, wide horns, a ring in its nose; it paws, then charges.
  bull: {
    w: 42, h: 30,
    draw(b, M, f, act) {
      const dx = lunge(act, 2.5, 3), br = cyc(f) * 0.35, sw = cyc(f, 0.25) * 1.4;
      b.limb(11 + dx, -14, 13.4 + dx + sw * 0.4, -8, 0.6, M.D); b.ell(13.6 + dx + sw * 0.6, -7, 1.2, 1.8, M.dark);
      legs(b, M, true, 8.5 + dx, -4 + dx, -8, 1.6, f, act, M.dark);
      b.ell(5 + dx, -13, 7.4, 5, M.A);
      b.ell(-3 + dx, -15 - br, 7.2, 6.8 + br, M.A);
      b.ell(-2 + dx, -20.4 - br, 4.4, 2.6, M.D);
      b.ell(1 + dx, -9.4, 7, 1.8, M.D, { rim: false });
      legs(b, M, false, 8.5 + dx, -4 + dx, -8, 1.8, f, act, M.dark);
      const hx = -11 + dx, hy = act === 3 ? -9 : act === 2 ? -16 : -13 + br;
      b.limb(hx + 1.6, hy - 2.4, hx + 4.6, hy - 5.4, 1, M.bone); b.limb(hx + 4.6, hy - 5.4, hx + 3.4, hy - 9, 0.7, M.bone);
      b.ell(hx, hy, 3.8, 3.6, M.D);
      b.ell(hx - 2.6, hy + 2, 2.8, 2.2, M.B);
      b.dot(hx - 4.4, hy + 1.6, M.dark, 0, 1); b.dot(hx - 2.8, hy + 1.8, M.dark, 0, 1);
      b.line(hx - 4.4, hy + 3.8, hx - 2.6, hy + 4.6, M.G, 4, 0.6);
      b.limb(hx - 1.6, hy - 2.6, hx - 4.8, hy - 4.8, 1.1, M.bone); b.limb(hx - 4.8, hy - 4.8, hx - 5, hy - 8.6, 0.75, M.bone);
      eyeAt(b, M, hx - 1.4, hy - 0.6);
      if (act === 2) for (let k = 0; k < 3; k++) b.ell(hx - 6 - k * 1.6, hy + 2 - k, 1 + k * 0.3, 0.8, M.white, { rim: false });
    },
  },

  // A rat: round ears, a humped back, a bald whip of a tail, and front teeth it is proud of.
  rat: {
    w: 36,
    draw(b, M, f, act) {
      const dx = lunge(act, 2, 4), rear = act === 2 ? 4 : act === 3 ? 1 : 0, sw = cyc(f) * 1.6;
      let px = 8 + dx, py = -4;
      for (let k = 1; k <= 5; k++) { const nx = 8 + dx + k * 1.8, ny = -4 + Math.sin(k * 1.2 + f * Math.PI / 2) * 1.8 - k * 0.4; b.limb(px, py, nx, ny, 0.9 - k * 0.1, M.B); px = nx; py = ny; }
      legs(b, M, true, 5 + dx, -3 + dx, -3.6, 0.9, f, act, M.B);
      b.ell(3 + dx, -6.4, 6.4, 5, M.A);
      b.ell(-2 + dx, -6 - rear * 0.6, 4.6, 3.8, M.A);
      for (let k = 0; k < 5; k++) b.line(-1 + k * 2 + dx, -10.4 + Math.abs(k - 2) * 0.6, 0.4 + k * 2 + dx, -11.6 + Math.abs(k - 2) * 0.6, M.D, 1, 0.5);
      legs(b, M, false, 5 + dx, -3 + dx, -3.6, 1, f, act, M.B);
      const hx = -7 + dx, hy = -7.5 - rear;
      b.ell(hx + 2.8, hy - 3.6, 2.3, 2.5, M.D); 
      b.ell(hx, hy, 3.6, 3, M.A);
      b.poly([hx - 1.6, hy - 2, hx - 6.4, hy + 1.4, hx - 1, hy + 2.6], M.A, 0.55);
      b.ell(hx + 0.6, hy - 3.2, 2.3, 2.5, M.A); b.ell(hx + 0.5, hy - 3.1, 1.4, 1.6, M.B, { rim: false });
      b.ell(hx - 6.2, hy + 1.2, 0.9, 0.8, M.red);
      b.rect(hx - 5, hy + 2, 1.4, act === 3 ? 3 : 1.8, M.white, 4);
      b.line(hx - 4.6, hy + 1, hx - 7.6, hy - 1 + sw * 0.2, M.white, 3, 0.3); b.line(hx - 4.6, hy + 1.4, hx - 8, hy + 2.6, M.white, 3, 0.3);
      eyeAt(b, M, hx - 1.6, hy - 0.8);
    },
  },
};
