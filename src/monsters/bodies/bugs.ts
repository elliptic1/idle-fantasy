// Body plans: bugs, worms and snails. How to add one: docs/monsters.md.
import { lunge, cyc, STEP, wv, type Body } from './kit';

export const BUGS: Record<string, Body> = {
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

  // A giant dragonfly: a jointed needle of a body, four glassy wings, great faceted eyes; it stabs from the air.
  dragonfly: {
    w: 42, fast: 11, scale: 1.2,
    draw(b, M, f, act) {
      const cy = -15 + cyc(f / 2) * 1 + (act === 2 ? -4 : act === 3 ? 3 : 0), dx = act === 2 ? 3 : act === 3 ? -4 : 0;
      const fl = cyc(f), tilt = act === 3 ? -4 : 0;
      const wing = (x: number, ex: number, ey: number, m: number) => {
        const yy = ey * (0.55 + 0.45 * fl);
        b.poly([x, cy - 1.5, x + ex * 0.45 - 1.4, cy - 2.5 + yy * 0.75, x + ex, cy - 2 + yy, x + ex + 1.6, cy + yy, x + ex * 0.6 + 1.6, cy - 0.5 + yy * 0.55], m, 0.75, { rim: false });
        b.line(x, cy - 1.5, x + ex, cy - 1 + yy, M.D, 2, 0.4);
        b.dot(x + ex, cy - 1.2 + yy, M.G, 3, 2);
      };
      wing(0 + dx, -5, -8, M.B); wing(3 + dx, 9, -8, M.B);
      // Abdomen: banded segments out behind.
      for (let i = 6; i >= 0; i--) {
        const x = 4 + i * 2.1 + dx, y = cy + 0.4 + tilt * i / 6 + Math.sin(f * 0.8 + i * 0.5) * 0.25 * i / 3;
        b.ell(x, y, 1.6, 1.4 - i * 0.07, i % 2 ? M.G : M.A);
      }
      // Dangling legs, gathered forward on the strike.
      for (let i = 0; i < 3; i++) { const x = -2 + i * 1.8 + dx, r2 = act === 3 ? -4 : 0; b.line(x, cy + 2, x - 1.5 + r2 * 0.5, cy + 4.5, M.dark, 1, 0.6); b.line(x - 1.5 + r2 * 0.5, cy + 4.5, x - 0.4 + r2, cy + 6.8, M.dark, 1, 0.5); }
      b.ell(0.5 + dx, cy, 4, 3, M.A);
      wing(-1 + dx, -2, -11, M.white); wing(2 + dx, 12, -9, M.white);
      // Head: two huge eyes and shears.
      b.ell(-4.6 + dx, cy + 0.6, 2.4, 2.2, M.D);
      b.ell(-6 + dx, cy - 0.6, 2.4, 2.6, M.G, { bias: 0.15 }); b.ell(-3.6 + dx, cy - 1.8, 1.8, 1.6, M.G);
      b.dot(-6.8 + dx, cy - 1.6, M.white, 4, 1);
      const o = act === 2 ? 1.6 : 0.6;
      b.line(-6 + dx, cy + 2, -8.6 + dx, cy + 2.4 - o * 0.6, M.bone, 2, 0.7); b.line(-5.5 + dx, cy + 2.4, -8 + dx, cy + 3 + o, M.bone, 2, 0.7);
      if (act === 3) for (let i = 0; i < 4; i++) b.line(8 + i * 2.4, cy - 7 + i * 1.7, 11 + i * 2.4, cy - 8 + i * 1.7, M.white, 3, 0.4);
    },
  },

  // A praying mantis as tall as a man: folded saw-toothed scythes, a swivelling wedge of a head; both blades slash.
  mantis: {
    w: 42, h: 34,
    draw(b, M, f, act) {
      const st = act === 1 ? wv(STEP, f) : 0, sway = act === 0 ? cyc(f) * 0.8 : 0, dx = act === 2 ? 1.5 : act === 3 ? -3 : 0;
      const leg = (x: number, kx: number, fx: number, m: number, l: number) => { b.line(x + dx * 0.5, -10, kx + dx * 0.4, -14 - l, m, 1, 1); b.line(kx + dx * 0.4, -14 - l, fx, -l * 0.8, m, 1, 0.8); };
      leg(4, 9, 12, M.D, st * 1.6); leg(1, -3, -5.5, M.D, (1 - st) * (act === 1 ? 1.6 : 0));
      // Abdomen and folded wing cases, then the upright thorax.
      b.limb(3 + dx * 0.5, -11, 15, -8 + cyc(f, 0.25) * 0.4, 2.9, M.A);
      b.poly([1 + dx * 0.5, -14.4, 8, -14, 18.5, -8.6, 9, -9.8, 3, -10.6], M.B, 0.5); b.line(2, -13.2, 17, -8.8, M.D, 2, 0.5);
      leg(5, 11.5, 16, M.A, (1 - st) * (act === 1 ? 1.6 : 0)); leg(2, -1, -2.5, M.A, st * 1.6);
      const hx = -5.5 + sway + dx, hy = -26;
      b.limb(2.5 + dx * 0.6, -11.5, hx + 1.8, hy + 3, 1.8, M.A);
      // Scythes: tibia folded on the femur; raised, then slashing.
      const arm = (k: number, m: number) => {
        const sx = -1 + sway * 0.6 + dx, sy = -20 + k;
        const e = act === 2 ? [-6 + k * 2 + dx, -28 - k] : act === 3 ? [-11 + k, -19 + k * 2] : [-9 + k * 2 + sway, -14.5 + k];
        const h = act === 2 ? [-13 + k * 3, -32.5 + k] : act === 3 ? [-18.5 + k, -11 + k * 3.4] : [-11.5 + k * 2 + sway, -23.5 + k];
        const t = act === 2 ? [-15.5 + k * 3, -23] : act === 3 ? [-13, -4.5 + k * 2] : [-7.5 + k * 2 + sway, -17 + k];
        b.limb(sx, sy, e[0], e[1], 1, m); b.limb(e[0], e[1], h[0], h[1], 1.3, m);
        for (let i = 1; i < 4; i++) { const u = i / 4; b.dot(e[0] + (h[0] - e[0]) * u - 1, e[1] + (h[1] - e[1]) * u, M.bone, 3, 1); }
        const ox = h[1] < t[1] ? 1.5 : -1.5;
        b.poly([h[0] - ox * 0.6, h[1], (h[0] + t[0]) / 2 - 1.6, (h[1] + t[1]) / 2, t[0], t[1], (h[0] + t[0]) / 2 + 0.4, (h[1] + t[1]) / 2 - 0.6, h[0] + ox * 0.6, h[1] - 0.6], M.G, 0.7);
      };
      arm(1.4, M.D);
      // Head: a wedge with bulging eyes at the corners and long feelers.
      b.poly([hx - 3.6, hy - 2, hx + 3.6, hy - 2.4, hx + 0.6, hy + 2.6, hx - 2, hy + 3.2], M.A, 0.6);
      b.ell(hx - 3.4, hy - 1.6, 1.8, 2, M.G); b.ell(hx + 3, hy - 2, 1.5, 1.7, M.G); b.dot(hx - 3.8, hy - 1.4, M.dark, 0, 1); b.dot(hx + 2.7, hy - 1.8, M.dark, 0, 1);
      const an = cyc(f, 0.1) * 0.8;
      b.line(hx - 1, hy - 2.4, hx - 5 + an, hy - 7.6, M.D, 2, 0.5); b.line(hx + 1, hy - 2.4, hx + 3 + an, hy - 8, M.D, 2, 0.5);
      b.line(hx - 1.8, hy + 2.8, hx - 0.4 - (act >= 2 ? 1 : 0), hy + 3.8, M.red, 2, 0.6);
      arm(0, M.A);
      if (act === 3) for (let i = 0; i < 5; i++) b.dot(-20.5 + i * 0.7, -17 + i * 2.8, M.white, 4, 1);
    },
  },

  // A wasp: a pinched waist, a striped tail curling under to a long sting, wings a blur.
  wasp: {
    w: 34, h: 30, fast: 11,
    draw(b, M, f, act) {
      const cy = -15 + cyc(f / 2) * 1.4 - (act === 2 ? 3 : 0), dx = lunge(act, 2, 4), fl = Math.abs(cyc(f));
      b.ell(6 + dx, cy - 6.5 - fl * 2, 7, 1.6 + fl * 1.4, M.white, { rim: false, bias: 0.2 });
      const curl = act >= 2 ? 1 : 0;
      const seg = curl ? [[5, 1.6, 3.6], [6.4, 5.4, 3.4], [4, 8.6, 2.7], [0.6, 10, 1.9]] : [[5.4, 1, 3.6], [8.4, 3.6, 3.4], [10, 6.8, 2.7], [10, 9.8, 1.8]];
      seg.forEach(([x, y, r], i) => b.ell(x + dx, cy + y, r, r * 0.92, i % 2 ? M.dark : M.G));
      const [tx, ty] = seg[3]; b.poly(curl ? [tx + dx, cy + ty - 1, tx - 6.5 + dx, cy + ty + 0.6, tx + dx, cy + ty + 1] : [tx - 0.9 + dx, cy + ty + 1, tx - 0.8 + dx, cy + ty + 4.6, tx + 0.9 + dx, cy + ty + 1], M.bone, 0.9);
      for (let k = 0; k < 3; k++) { const x = -3 + k * 2.2 + dx; b.line(x, cy + 2, x - 1.8, cy + 5, M.dark, 1, 0.6); b.line(x - 1.8, cy + 5, x - 0.6, cy + 8 + cyc(f, k * 0.2) * 0.6, M.dark, 1, 0.5); }
      b.ell(-1 + dx, cy, 4, 3.6, M.A);
      b.ell(-1.4 + dx, cy - 1.6, 2.8, 1.4, M.B, { rim: false });
      b.ell(-6 + dx, cy - 0.6, 3, 3, M.G);
      b.ell(-7 + dx, cy - 1, 1.5, 2, M.eye); b.dot(-7.6 + dx, cy - 1.8, M.white, 4, 1);
      b.line(-6 + dx, cy - 3, -9 + dx, cy - 6.4, M.dark, 1, 0.5); b.line(-5 + dx, cy - 3.2, -6.4 + dx, cy - 7, M.dark, 1, 0.5);
      b.line(-8 + dx, cy + 1.4, -9.4 + dx, cy + 2.8, M.dark, 1, 0.6);
      b.ell(3 + dx, cy - 7 - (1 - fl) * 2.4, 7.4, 1.6 + (1 - fl) * 1.4, M.white, { rim: false, bias: 0.3 });
    },
  },

  // A fat caterpillar: a chain of soft rings with stubby feet that ripples along and rears up to spit.
  caterpillar: {
    w: 38,
    draw(b, M, f, act) {
      const n = 6, rear = act === 2 ? 7 : act === 3 ? 3 : 0;
      for (let k = n; k >= 0; k--) {
        const wave = act === 1 ? Math.max(0, cyc(f, -k / 5)) * 2.4 : (cyc(f, -k / 6) + 1) * 0.3;
        const front = Math.max(0, 2.5 - k), x = -8 + k * 3.7 + (act === 2 ? front * 1.2 : act === 3 ? -front * 1.4 : 0), y = -4 - wave - rear * front / 2.5, r = k === 0 ? 4 : 3.9 - k * 0.18;
        if (k > 0) for (const s of [-0.9, 0.9]) b.ell(x + s, y + 3.6, 0.9, 1.2, M.D);
        b.ell(x, y, r, r, k % 2 ? M.B : M.A);
        if (k > 0) { b.dot(x - 0.4, y - 0.6, M.G, 4, 2); b.line(x, y - r + 0.4, x + 0.6, y - r - 2.4, M.D, 2, 0.5); }
        else {
          b.ell(x - 1, y, 3.2, 3.2, M.A);
          for (const s of [-1.6, 1.8]) { b.line(x + s, y - 3, x + s * 1.7, y - 6.4 + cyc(f) * 0.4, M.D, 2, 0.6); b.ell(x + s * 1.7, y - 6.6 + cyc(f) * 0.4, 0.9, 0.9, M.G); }
          b.ell(x - 2.6, y - 0.8, 1.1, 1.4, M.white, { rim: false }); b.ell(x + 0.6, y - 0.8, 1.1, 1.4, M.white, { rim: false });
          b.dot(x - 3, y - 0.8, M.dark, 0, 1); b.dot(x + 0.2, y - 0.8, M.dark, 0, 1);
          if (act === 3) { b.ell(x - 2, y + 1.8, 1.3, 1, M.red, { rim: false }); for (let i = 0; i < 3; i++) b.ell(x - 5 - i * 1.7, y + 1.8 + i * 0.5, 1.2 - i * 0.2, 0.9, M.G, { rim: false }); }
          else b.line(x - 2.8, y + 1.8, x - 0.4, y + 1.8, M.D, 0);
        }
      }
    },
  },
};
