// Body plans: plants and magical things. How to add one: docs/monsters.md.
import { lunge, cyc, type Body } from './kit';

export const MAGIC: Record<string, Body> = {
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

  // A scarecrow off its post: a sack head under a straw hat, a ragged coat, straw for hands; it hops on its
  // pole and jabs a pitchfork.
  scarecrow: {
    w: 36, h: 34,
    draw(b, M, f, act) {
      const hop = act === 1 ? Math.abs(cyc(f / 2)) * 3 : 0, sway = act === 0 ? cyc(f) * 0.6 : 0;
      const dx = act === 2 ? 2 : act === 3 ? -3 : 0, y = -hop;
      // Pole leg, with straw spilling from the coat.
      b.limb(1, -10 + y, 1.5, -0.6 + y, 0.9, M.bone);
      for (let i = 0; i < 6; i++) b.line(-3 + i * 1.6 + dx * 0.5, -9 + y, -4.5 + i * 2.2 + dx * 0.3 + sway * 0.4, -5.5 + y - (i % 2), M.bone, 2, 0.8);
      // Far arm, stuck straight out.
      b.limb(3 + dx, -18 + y, 10 + dx, -19 + y + sway, 1.4, M.D);
      for (let i = 0; i < 4; i++) b.line(10.5 + dx, -19 + y + sway, 14 + dx, -21.5 + i * 1.7 + y + sway, M.bone, 2, 0.6);
      // Ragged coat with patches.
      b.poly([-3.5 + dx, -20 + y, 4.5 + dx, -20 + y, 6.5 + dx * 0.6, -8 + y, 4 + dx * 0.5, -9.8 + y, 2 + dx * 0.5, -7.4 + y, -0.5 + dx * 0.5, -9.6 + y, -3 + dx * 0.5, -7.6 + y, -5 + dx * 0.6, -9 + y], M.A, (x, yy) => 0.62 - x * 0.04 - (yy + 14) * 0.02);
      b.rect(1.5 + dx, -13.5 + y, 2.6, 2.6, M.G, 2);
      b.line(-4 + dx, -15 + y, 5 + dx, -15 + y, M.bone, 1, 0.9);
      // Sack head: glowing slits and a stitched grin.
      const hx = dx + sway, hy = -23.5 + y;
      b.ell(hx, hy, 3.9, 3.8, M.bone);
      for (const ex of [-1.9, 1.1]) { b.ell(hx + ex, hy - 0.5, 1.3, 1.2, M.dark, { rim: false }); b.dot(hx + ex, hy - 0.5, M.G, 4, 2); }
      b.line(hx - 2.8, hy + 1.6, hx + 1.6, hy + 1.8, M.dark, 0, 0.5);
      for (let i = 0; i < 4; i++) b.line(hx - 2.4 + i * 1.2, hy + 1, hx - 2.4 + i * 1.2, hy + 2.4, M.dark, 0, 0.4);
      // Straw hat, bent at the tip.
      b.ell(hx, hy - 3, 6.6, 1.3, M.B);
      b.poly([hx - 3.4, hy - 3.2, hx - 1, hy - 7.6, hx + 3.6, hy - 9.4, hx + 1.8, hy - 6.8, hx + 3.6, hy - 3.2], M.B, 0.45);
      b.line(hx - 3.2, hy - 3.8, hx + 3.2, hy - 3.8, M.D, 1, 0.9);
      // Near arm and the pitchfork: upright at rest, drawn back, then thrust.
      const gx = act === 2 ? 0 : act === 3 ? -9 : -7.5, gy = (act === 2 ? -15 : act === 3 ? -14 : -13 + sway * 0.5) + y;
      b.limb(-2.5 + dx, -18 + y, gx, gy, 1.5, M.A);
      if (act >= 2) {
        const tip = act === 3 ? -16 : -8;
        b.line(tip + 16, gy + 0.6, tip + 2, gy - 0.2, M.D, 2, 0.9);
        b.line(tip + 2.2, gy - 2.6, tip + 2.2, gy + 2.2, M.metal, 1, 0.8);
        for (const k of [-2.4, -0.2, 2]) b.line(tip + 2.2, gy + k, tip - 1.5, gy + k, M.metal, 3, 0.7);
      } else {
        b.line(gx + 0.5, -1 + y, gx - 0.5, -23 + y, M.D, 2, 0.9);
        b.line(gx - 3, -23 + y, gx + 2, -23 + y, M.metal, 1, 0.8);
        for (const k of [-3, -0.5, 2]) b.line(gx + k, -23 + y, gx + k - 0.2, -27.5 + y, M.metal, 3, 0.7);
      }
      for (let i = 0; i < 3; i++) b.line(gx, gy, gx - 1.8, gy - 1.2 + i * 1.3, M.bone, 2, 0.6);
    },
  },

  // A floating eye: one vast iris in a fleshy orb, a fanged grin beneath and a crown of eye stalks; it glares a ray.
  beholder: {
    w: 42, h: 36, fast: 4,
    draw(b, M, f, act) {
      const cy = -16 + cyc(f) * 1.1, dx = act === 2 ? 2 : act === 3 ? -1 : act === 1 ? cyc(f, 0.25) : 0;
      // Stalks: waving, all turned forward for the ray.
      for (let i = 0; i < 6; i++) {
        const a = -Math.PI * (0.12 + i * 0.152), w2 = Math.sin(f * Math.PI / 2 + i * 1.7) * 1.2;
        const x0 = dx + 1 + Math.cos(a) * 8, y0 = cy + Math.sin(a) * 8, x = dx + 1 + Math.cos(a) * 13.5 + (act === 3 ? -3 : w2), y = cy + Math.sin(a) * 14 + (act === 2 ? -1 : 0) + (i % 2) * 1.4;
        b.limb(x0, y0, (x0 + x) / 2 + w2 * 0.6, (y0 + y) / 2, 1.1, M.D); b.limb((x0 + x) / 2 + w2 * 0.6, (y0 + y) / 2, x, y, 0.8, M.D);
        b.ell(x, y, 1.9, 1.8, M.white); b.dot(x - 0.6, y, M.G, 2, 2); b.dot(x - 0.8, y, M.dark, 0, 1);
      }
      // Ragged trailing flesh.
      for (let i = 0; i < 5; i++) b.poly([dx - 3 + i * 2.2, cy + 7, dx - 1.6 + i * 2.6 + Math.sin(f * 1.5 + i), cy + 12 + (i % 2) * 2, dx - 0.4 + i * 2.2, cy + 7], i % 2 ? M.D : M.A, 0.4);
      b.ell(dx + 1, cy, 9.6, 9, M.A);
      for (const [x, y] of [[7, -4], [8, 1], [5, 5], [4.5, -6.5]]) b.ell(dx + x, cy + y, 1.2, 0.9, M.D, { rim: false, bias: 0.2 });
      // The great eye: squeezed to gather, wide open to fire; it blinks.
      const open = act === 2 ? 2.4 : act === 3 ? 5.4 : Math.floor(f) === 3 && act === 0 ? 1 : 4.6;
      b.ell(dx - 2, cy - 1.8, 6, open + 0.8, M.D, { rim: false }); b.ell(dx - 2.2, cy - 1.8, 5.4, open, M.white, { rim: false, bias: 0.2 });
      b.ell(dx - 3.4, cy - 1.8, 3, Math.min(3.2, open), M.G, { rim: false }); b.ell(dx - 3.9, cy - 1.8, 1.1, Math.min(2.3, open), M.dark, { rim: false });
      if (open > 3) b.dot(dx - 4.8, cy - 3.4, M.white, 4, 1);
      // Grin.
      const g = act >= 2 ? 1.6 : 0.9;
      b.ell(dx - 1.6, cy + 5.3, 5, g, M.dark, { rim: false });
      for (let i = 0; i < 5; i++) b.poly([dx - 5.4 + i * 1.8, cy + 5 - g * 0.6, dx - 4.7 + i * 1.8, cy + 5.6 + g * 0.6, dx - 4 + i * 1.8, cy + 5 - g * 0.6], M.white, 0.9);
      if (act === 3) { b.poly([dx - 6, cy - 3, -21, cy - 5, -21, cy + 2, dx - 6, cy - 0.6], M.G, 0.8, { rim: false }); b.line(dx - 6, cy - 1.8, -21, cy - 1.6, M.white, 4, 1.6); }
    },
  },

  // A treasure chest that is not one: a toothed lid, a lolling tongue, eyes in the dark; it hops and chomps.
  mimic: {
    w: 40, h: 34,
    draw(b, M, f, act) {
      const hop = act === 1 ? Math.max(0, cyc(f)) * 4 : 0, y = -hop, dx = act === 3 ? -5 : act === 2 ? 2 : 0;
      const gap = act === 2 ? 9 : act === 3 ? 2 : 3.6 + cyc(f) * 1;
      const x0 = -10 + dx, x1 = 10 + dx, base = -9 + y, lid = base - gap;
      // Stubby clawed feet.
      for (const x of [-7, 6.5]) { b.ell(x + dx, -1 + y * 0.6, 2.8, 1.5, M.D); for (let i = 0; i < 3; i++) b.dot(x - 2 + i * 1.6 + dx, -0.4 + y * 0.6, M.bone, 4, 1); }
      // The throat, with eyes in it.
      b.poly([x0 + 1, base + 1, x0 + 1, lid - 1, x1 - 1, lid + gap * 0.4 - 1, x1 - 1, base + 1], M.dark, 0.1, { rim: false });
      if (gap > 2.5) for (const x of [-4.5, 1.5]) { b.ell(x + dx, base - gap * 0.6, 1.7, Math.min(1.7, gap * 0.35), M.G, { rim: false, bias: 0.3 }); b.dot(x - 0.4 + dx, base - gap * 0.6, M.dark, 0, 1); }
      // Box: planks, metal straps, a lock.
      b.poly([x0, base, x1, base, x1 - 0.6, -1.4 + y, x0 + 0.6, -1.4 + y], M.A, (x) => 0.55 - (x - dx) * 0.015);
      for (const k of [-6.2, -3.6]) b.line(x0 + 0.6, k + y, x1 - 0.6, k + y, M.D, 1, 0.5);
      // Lid: a barrel top, tipped back on its hinge.
      const tilt = gap * 0.4;
      b.poly([x0 - 0.4, lid, x0 + 0.2, lid - 4, x0 + 3, lid - 6.4, x1 - 3, lid - 6 + tilt, x1, lid - 3 + tilt, x1 + 0.4, lid + tilt], M.A, (x, yy) => 0.72 - (x - dx) * 0.012 + (lid - 3 - yy) * 0.04);
      b.line(x0 + 0.4, lid - 3, x1 - 0.2, lid - 2.6 + tilt, M.D, 1, 0.5);
      for (const u of [0.12, 0.84]) { const x = x0 + u * 20; b.rect(x, base, 1.8, 7.6, M.metal, 2); b.poly([x, lid + tilt * u, x + 0.2, lid - 5.6 + tilt * u, x + 1.8, lid - 6 + tilt * u, x + 1.8, lid + tilt * u], M.metal, 0.6, { rim: false }); }
      b.rect(x0, base, 20, 1.1, M.metal, 1); b.line(x0 - 0.2, lid - 0.2, x1 + 0.2, lid - 0.2 + tilt, M.metal, 1, 1);
      // Teeth top and bottom.
      for (let i = 0; i < 7; i++) {
        const x = x0 + 1.4 + i * 2.7, u = i / 7;
        b.poly([x - 0.9, lid + tilt * u, x, lid + 2.4 + tilt * u, x + 0.9, lid + tilt * u], M.white, 0.9);
        b.poly([x + 0.4, base + 0.2, x + 1.2, base - 2, x + 2, base + 0.2], M.white, 0.85);
      }
      // Tongue: over the lip, lashing out on the bite.
      if (act === 3) { b.limb(-6 + dx, base, -15, base + 1, 1.5, M.red); b.limb(-15, base + 1, -19, base - 2, 1.1, M.red); }
      else { const t = cyc(f, 0.25) * 0.8; b.limb(-3 + dx, base - 0.6, -4.4 + dx, base + 2.6, 1.7, M.red); b.limb(-4.4 + dx, base + 2.6, -5 + dx + t, base + 6, 1.4, M.red); }
      b.ell(3 + dx, base + 2.6, 1.7, 1.9, M.G); b.dot(3 + dx, base + 2.6, M.dark, 0, 1);
    },
  },

  // A walking cactus: two arms up, a flower on top, a scowl and a jagged mouth; it flings its spines.
  cactus: {
    w: 34, h: 32,
    draw(b, M, f, act) {
      const st = act === 1 ? cyc(f) : 0, sway = act === 0 ? cyc(f) * 0.5 : st * 0.8, dx = lunge(act, 1.5, 2), y = -Math.abs(st);
      for (const s of [-1, 1]) b.ell(s * 2.8 + st * s, -0.9 + Math.min(0, st * s), 2.4, 1.2, M.D);
      const arm = (s: number, up: number, m: number) => { const ex = s * 10 + sway + dx; b.limb(s * 3 + dx, -12 + y, ex, -12 + y, 2, m); b.limb(ex, -12 + y, ex + (act === 3 && s < 0 ? -4 : 0), -12 - up + y, 2, m); for (let k = 0; k < 3; k++) b.line(ex + s * 1.4, -13 - k * 2 + y, ex + s * 3, -14 - k * 2 + y, M.white, 4, 0.4); };
      arm(1, act === 2 ? 9 : 5, M.D);
      b.ell(0 + dx * 0.6 + sway * 0.4, -12.6 + y, 5.4, 11.6, M.A);
      for (const x of [-2.6, 0.4, 3.2]) b.line(x + dx * 0.6 + sway * 0.4, -21.4 + Math.abs(x) * 0.8 + y, x * 1.15 + dx * 0.6, -4 + y, M.D, 1, 0.5);
      for (let k = 0; k < 10; k++) { const s = k % 2 ? 1 : -1, yy = -21 + k * 1.9; b.line(s * (4 + (k > 2 && k < 8 ? 1.2 : 0.2)) + dx * 0.6, yy + y, s * (6.4 + (k > 2 && k < 8 ? 1.2 : 0)) + dx * 0.6, yy - 1 + y, M.white, 4, 0.4); }
      arm(-1, act === 3 ? 1 : act === 2 ? 10 : 6, M.A);
      const hx = -1 + dx * 0.6 + sway * 0.4;
      for (let k = 0; k < 5; k++) { const a = k * Math.PI * 0.4 - 0.4; b.ell(hx + 1.4 + Math.cos(a) * 1.8, -24.8 + y + Math.sin(a) * 1.2, 1.3, 1, M.G); }
      b.dot(hx + 1, -25 + y, M.bone, 4, 2);
      // Face: a heavy brow over yellow eyes, and a jagged slit of teeth.
      for (const o of [-2.4, 1.8]) { b.ell(hx + o, -16 + y, 1.5, 1.2, M.G, { rim: false, bias: 0.3 }); b.dot(hx + o - 0.6, -16 + y, M.dark, 0, 1); }
      b.line(hx - 4.6, -18.4 + y, hx - 0.6, -17 + y, M.D, 0, 0.9); b.line(hx + 4, -18.4 + y, hx, -17 + y, M.D, 0, 0.9);
      const m = act >= 2 ? 1.5 : 0.7;
      b.poly([hx - 4, -12.6 + y - m * 0.4, hx + 3.4, -12.6 + y - m * 0.4, hx + 2.6, -11.4 + y + m, hx - 3.2, -11.4 + y + m], M.dark, 0.05);
      for (let k = 0; k < 4; k++) b.poly([hx - 3.8 + k * 1.8, -12.6 + y - m * 0.4, hx - 3 + k * 1.8, -11 + y, hx - 2.2 + k * 1.8, -12.6 + y - m * 0.4], M.white, 0.9);
      if (act === 3) for (let k = 0; k < 4; k++) b.line(-13 - k, -20 + k * 3.4, -16.4 - k * 0.4, -19.6 + k * 3.4, M.white, 4, 0.5);
    },
  },

  // A carved gourd: a lit grin, a curly stem and two vines for arms; the light flares when it bites.
  pumpkin: {
    w: 36,
    draw(b, M, f, act) {
      const hop = act === 1 ? Math.max(0, cyc(f)) * 2.6 : act === 3 ? 3 : 0, y = -hop, sq = act === 2 ? 1.2 : act === 0 ? cyc(f) * 0.3 : 0, dx = lunge(act, 1, 4);
      const vine = (s: number) => { const ex = s * (act === 2 ? 11 : 13) + dx, ey = (act === 2 ? -17 : -5 + cyc(f, s * 0.2) * 1.4) + y; b.limb(s * 6 + dx, -7 + y, s * 10 + dx, (ey - 9) / 2, 0.9, M.D); b.limb(s * 10 + dx, (ey - 9) / 2, ex, ey, 0.7, M.D); b.ell(ex, ey - 1, 2, 1.1, M.D); b.ell(ex - s * 0.6, ey + 1, 1.4, 0.8, M.D); };
      vine(1);
      const cy = -8 + y + sq * 0.5;
      for (const x of [6, -6]) b.ell(x + dx, cy, 4.2 + sq * 0.4, 6 - sq * 0.6, M.D);
      for (const x of [3.2, -3.4]) b.ell(x + dx, cy, 4.6 + sq * 0.4, 7 - sq * 0.6, M.A);
      b.ell(-0.4 + dx, cy, 4.2, 7.4 - sq * 0.6, M.A);
      b.limb(0 + dx, cy - 7, 1 + dx, cy - 10, 1.2, M.D); b.limb(1 + dx, cy - 10, 3.6 + dx, cy - 11.4, 0.8, M.D);
      b.poly([1 + dx, cy - 7.4, 7 + dx, cy - 9.6, 6 + dx, cy - 6.4], M.D, 0.65);
      const lit = act >= 2 || Math.floor(f) % 2 ? 4 : 3, L = lit / 4 * 0.95;
      b.poly([-6.4 + dx, cy - 0.8, -4 + dx, cy - 4.4, -2.2 + dx, cy - 0.6], M.G, L); b.poly([1 + dx, cy - 0.6, 2.8 + dx, cy - 4.4, 5 + dx, cy - 0.8], M.G, L);
      const o = act >= 2 ? 1.4 : 0;
      b.poly([-7 + dx, cy + 1, -5 + dx, cy + 2, -3.6 + dx, cy + 1, -1.8 + dx, cy + 2.2, 0.4 + dx, cy + 1, 2.2 + dx, cy + 2.2, 3.8 + dx, cy + 1, 5.8 + dx, cy + 1.2, 3.4 + dx, cy + 4.4 + o, 1.4 + dx, cy + 3.6 + o, -0.6 + dx, cy + 5 + o, -2.4 + dx, cy + 3.6 + o, -4.6 + dx, cy + 4.4 + o], M.G, L);
      vine(-1);
    },
  },

  // A sword with no owner: it hangs point down, an eye in the hilt, then turns level and flies.
  blade: {
    w: 38, h: 36,
    draw(b, M, f, act) {
      const cy = -17 + cyc(f / 2) * 1.4, a = act === 3 ? Math.PI : act === 2 ? -Math.PI * 0.32 : Math.PI / 2 + cyc(f) * (act === 1 ? 0.3 : 0.08), dx = act === 3 ? 2 : 0;
      const c = Math.cos(a), s = Math.sin(a), P = (u: number, v: number): [number, number] => [dx + c * u - s * v, cy + s * u + c * v];
      const poly = (pts: number[][], m: number, l: number) => b.poly(pts.flatMap(([u, v]) => P(u, v)), m, l);
      // Ribbons of cold light trail from the grip.
      for (let k = 0; k < 3; k++) { const [x0, y0] = P(-9, 0), w = cyc(f, k * 0.3) * 1.6; b.line(x0, y0, x0 + (act === 3 ? 5 : 3 + k) + w * 0.4, y0 + (act === 3 ? w + k - 1 : -4 - k + w), M.G, 3, 0.7); }
      poly([[-1, -2], [11, -1.7], [16, 0], [-1, 0]], M.B, 0.8); poly([[-1, 0], [16, 0], [11, 1.7], [-1, 2]], M.A, 0.5);
      const [f0x, f0y] = P(1, 0), [f1x, f1y] = P(10, 0); b.line(f0x, f0y, f1x, f1y, M.G, 3, 0.6);
      const [g0x, g0y] = P(-9.4, 0), [g1x, g1y] = P(-3, 0); b.limb(g0x, g0y, g1x, g1y, 1.1, M.D); b.ell(g0x, g0y, 1.7, 1.7, M.A);
      const [q0x, q0y] = P(-2.4, -6), [q1x, q1y] = P(-2.4, 6); b.limb(q0x, q0y, q1x, q1y, 1.3, M.A);
      for (const v of [-6, 6]) { const [x, y] = P(-1.4, v); b.ell(x, y, 1.5, 1.5, M.B); }
      const [ex, ey] = P(-1.8, 0); b.ell(ex, ey, 2.8, 2.6, M.A); b.ell(ex - 0.2, ey, 1.7, 1.5, M.white, { rim: false }); b.dot(ex - 0.8, ey - 0.4, M.eye, 2, 2);
      if (act === 3) for (let k = 0; k < 3; k++) b.line(4 + k * 2, cy - 4 + k * 4, 11 + k, cy - 4 + k * 4, M.white, 4, 0.4);
    },
  },

  // A cross little cloud: puffs, a scowl, and rain or lightning underneath when it has had enough.
  cloud: {
    w: 38, h: 30,
    draw(b, M, f, act) {
      const y = cyc(f / 2) * 1.2 + (act === 2 ? -2 : 0), dx = act === 1 ? cyc(f) * 1.2 : act === 3 ? -1.5 : 0, p = act === 2 ? 1.12 : 1, cy = -17 + y;
      if (act === 3) { b.poly([-3, cy + 4, -8, cy + 11, -5, cy + 11, -10, cy + 17, -1.6, cy + 9, -4.4, cy + 9, 1, cy + 4], M.G, 0.95); b.poly([5, cy + 4, 2.4, cy + 9, 4.4, cy + 9, 2, cy + 14, 8, cy + 7.6, 6, cy + 7.6, 8, cy + 4], M.G, 0.7); }
      else for (let k = 0; k < 5; k++) { const t = ((f / 4 + k * 0.37) % 1) * 9; b.line(-7 + k * 3.6 + dx, cy + 6 + t, -7.8 + k * 3.6 + dx, cy + 8 + t, M.G, 3, 0.6); }
      for (const [x, yy, r] of [[9.6, 1.4, 4.4], [-9.4, 1.6, 4.6], [5, -3.4, 5.4]]) b.ell(x * p + dx, cy + yy, r * p, r * 0.9 * p, M.D);
      for (const [x, yy, r] of [[-4.6, -2.6, 5.6], [0.6, 1.6, 6.6], [6.4, 2.2, 4.6], [-6, 2.4, 4.6]]) b.ell(x * p + dx, cy + yy, r * p, r * 0.88 * p, M.A);
      b.ell(-4 + dx, cy - 4.4, 3.4, 2, M.B, { rim: false, bias: 0.15 });
      for (const x of [-5, 1]) { b.ell(x + dx, cy + 0.6, 1.7, 1.9, M.white, { rim: false }); b.dot(x - 0.6 + dx, cy + 0.6, M.dark, 0, 2); }
      b.line(-7.4 + dx, cy - 2.6, -3.6 + dx, cy - 1, M.dark, 0, 0.8); b.line(3.2 + dx, cy - 2.6, -0.4 + dx, cy - 1, M.dark, 0, 0.8);
      if (act >= 2) b.ell(-2 + dx, cy + 4.6, 2.2, 1.6, M.dark, { rim: false }); else { b.line(-3.6 + dx, cy + 4.8, -2 + dx, cy + 4, M.dark, 0, 0.6); b.line(-2 + dx, cy + 4, -0.4 + dx, cy + 4.8, M.dark, 0, 0.6); }
      for (const s of [-1, 1]) b.ell(s * 11 * p + dx, cy + 3, 2, 1.4, M.B, { rim: false });
    },
  },

  // An old jar with a lid and something living in it: eyes in the dark, and an arm that reaches out.
  urn: {
    w: 36, h: 30,
    draw(b, M, f, act) {
      const rock = act === 1 ? cyc(f) * 1.4 : 0, lid = act === 2 ? 5 : act === 3 ? 4 : 1 + (act === 0 ? Math.max(0, cyc(f)) * 0.9 : 0), y = -Math.abs(rock) * 0.6, dx = lunge(act, 1, 1.5);
      for (const s of [1, -1]) { b.limb(s * 4 + rock * 0.6 + dx, -16.4 + y, s * 9 + rock * 0.4 + dx, -14.6 + y, 0.9, M.D); b.limb(s * 9 + rock * 0.4 + dx, -14.6 + y, s * 7 + dx, -9.6 + y, 0.9, M.D); }
      b.ell(0 + dx, -1.2 + y, 4.4, 1.4, M.D);
      b.ell(rock * 0.3 + dx, -8.6 + y, 7.4, 7.4, M.A);
      b.cyl(-3.8 + rock * 0.6 + dx, -18 + y, 7.6, 4, M.A);
      for (let k = 0; k < 6; k++) b.poly([-6.4 + k * 2.2 + dx, -9.4 + y, -5.3 + k * 2.2 + dx, -11.4 + y, -4.2 + k * 2.2 + dx, -9.4 + y], M.G, 0.6);
      b.line(-7 + dx, -8 + y, 7 + dx, -8 + y, M.B, 3, 0.8); b.line(-6.4 + dx, -5 + y, 6.4 + dx, -5 + y, M.G, 2, 0.6);
      b.line(3 + dx, -14 + y, 4.6 + dx, -10.6 + y, M.D, 0, 0.5);
      const nx = rock * 0.8 + dx, ny = -18.6 + y;
      b.ell(nx, ny - lid * 0.3, 4.4, 1.2 + lid * 0.42, M.dark, { rim: false });
      for (const x of [-1.8, 1.4]) b.ell(nx + x, ny - lid * 0.35, 0.9, 0.8, M.eye, { rim: false, bias: 0.5 });
      b.ell(nx, ny + 0.6, 4.8, 1, M.B);
      b.ell(nx + (act >= 2 ? 1.6 : 0), ny - lid - 0.4, 5, 1.3, M.D); b.ell(nx + (act >= 2 ? 1.6 : 0), ny - lid - 2, 1.4, 1.2, M.G);
      if (act >= 2) { const ex = act === 3 ? -14 : -5, ey = act === 3 ? -9 : -25; b.limb(nx - 2, ny - 1, act === 3 ? -9 : -7, act === 3 ? -21 : -20, 1.3, M.dark, { bias: 0.25 }); b.limb(act === 3 ? -9 : -7, act === 3 ? -21 : -20, ex, ey, 1.1, M.dark, { bias: 0.25 }); for (let k = -1; k <= 1; k++) b.line(ex, ey, ex - 2.4 + k * 0.4, ey + (act === 3 ? 2 : -1.6) + k * 1.6, M.dark, 3, 0.6); }
    },
  },

  // A stub of candle in its dish: melted shoulders, a drooping face and a flame it can throw.
  candle: {
    h: 32,
    draw(b, M, f, act) {
      const st = act === 1 ? cyc(f) : 0, y = -Math.abs(st) * 1.4, lean = lunge(act, 2, 4) + (act === 0 ? cyc(f) * 0.4 : st * 0.7);
      b.ell(0, -1.2 + y, 8.6, 1.8, M.metal); b.ell(0, -2 + y, 7, 1.2, M.D); b.limb(8, -2 + y, 10.4, -4 + y, 0.9, M.metal); b.limb(10.4, -4 + y, 8.6, -5.6 + y, 0.8, M.metal);
      const tx = lean, ty = -18 + y + (act === 3 ? 2 : 0);
      b.limb(0, -5 + y, tx * 0.6, (ty - 4) / 2 - 1, 5, M.A); b.limb(tx * 0.6, (ty - 4) / 2 - 1, tx, ty + 3, 4.8, M.A);
      b.ell(tx, ty, 5, 1.7, M.B);
      for (const [x, l] of [[-4.6, 5], [-2.4, 2.6], [2.6, 3.6], [4.4, 7]]) { b.limb(tx + x, ty + 0.4, tx * 0.8 + x, ty + l, 1, M.B); b.ell(tx * 0.8 + x, ty + l, 1.2, 1.3, M.B); }
      for (const x of [-2.8, 1.2]) { b.ell(tx * 0.8 + x, ty + 6, 1.2, 1.5, M.dark, { rim: false }); b.dot(tx * 0.8 + x - 0.4, ty + 5.8, M.eye, 4, 1); }
      b.ell(tx * 0.75 - 0.8, ty + 9.6, 1.7, act >= 2 ? 1.8 : 0.9, M.dark, { rim: false });
      b.line(tx, ty, tx + 0.3, ty - 2, M.dark, 0, 0.6);
      const big = act === 2 ? 1.5 : 1, w = cyc(f, 0.1) * 0.8;
      if (act !== 3) { b.poly([tx - 2.4 * big, ty - 2.4, tx - 2.6 * big + w, ty - 4.8, tx + w * 1.6, ty - 9 * big, tx + 2.6 * big + w, ty - 4.6, tx + 2 * big, ty - 2.4, tx, ty - 1.4], M.G, 0.62); b.ell(tx + w * 0.4, ty - 3.6, 1.2 * big, 1.9 * big, M.white, { rim: false }); }
      else { b.poly([-9, ty + 2, -16, ty + 5, -11, ty + 5.4, -15, ty + 9, -8, ty + 7.4, -5.4, ty + 4], M.G, 0.7); b.ell(-9, ty + 4.8, 1.8, 1.3, M.white, { rim: false }); b.ell(tx, ty - 2.4, 1.2, 1.4, M.G); }
    },
  },

  // A tree stump on its own roots: age rings on top, a knot-hole face and a root it swings.
  stump: {
    w: 38,
    draw(b, M, f, act) {
      const st = act === 1 ? cyc(f) : 0, y = -Math.abs(st) * 0.8, dx = lunge(act, 1, 2), br = act === 0 ? cyc(f) * 0.3 : 0;
      for (let k = 0; k < 4; k++) { const s = k < 2 ? 1 : -1, o = k % 2 ? 1 : 0.55, w = st * (k % 2 ? 1 : -1); b.limb(s * 4 * o + dx, -4 + y, s * 8 * o + w, -3 + y, 1.5, M.D); b.limb(s * 8 * o + w, -3 + y, s * 11.6 * o + w * 1.4, -0.7, 0.9, M.D); }
      b.poly([-7 + dx, -16 + y - br, 7 + dx, -16 + y - br, 6.2 + dx, -8 + y, 8 + dx, -2 + y, -8 + dx, -2 + y, -6.4 + dx, -8 + y], M.A, (x) => 0.64 - (x - dx) * 0.04);
      for (const [x, l] of [[-5, 6], [-1, 3], [2.6, 5], [5, 8]]) b.line(x + dx, -15 + y, x + 0.4 + dx, -15 + l + y, M.D, 1, 0.5);
      b.ell(dx, -16 + y - br, 7.2, 2.5, M.B); b.ell(dx, -16 + y - br, 4.8, 1.6, M.A, { rim: false }); b.ell(dx, -16 + y - br, 2.8, 0.9, M.B, { rim: false }); b.dot(dx, -16 + y - br, M.D, 1, 1);
      b.limb(5 + dx, -17.4 + y, 7 + dx, -21 + y + br, 0.7, M.D); b.ell(8.6 + dx, -22 + y + br, 2.2, 1.2, M.G); b.ell(5.8 + dx, -22.6 + y + br, 1.8, 1, M.G);
      for (const x of [-4, 1.6]) { b.ell(x + dx, -10.4 + y, 1.8, 2, M.dark, { rim: false }); b.dot(x - 0.4 + dx, -10.6 + y, M.eye, 4, 2); }
      b.line(-6.4 + dx, -13.4 + y, -2.6 + dx, -12.4 + y, M.D, 0, 0.7); b.line(3.8 + dx, -13.4 + y, 0.4 + dx, -12.4 + y, M.D, 0, 0.7);
      b.poly([-4.6 + dx, -6.6 + y, -2.8 + dx, -7.4 + y, -1.2 + dx, -6.4 + y, 0.6 + dx, -7.4 + y, 2.4 + dx, -6.4 + y, 1 + dx, -4 + y - (act >= 2 ? -1 : 0), -3.4 + dx, -4 + y - (act >= 2 ? -1 : 0)], M.dark, 0.05);
      if (act >= 2) { const mx = act === 2 ? -9 : -11, my = act === 2 ? -17 : -14, ex = act === 2 ? -4 : -17, ey = act === 2 ? -25 : -6; b.limb(-5 + dx, -9 + y, mx, my, 1.7, M.D); b.limb(mx, my, ex, ey, 1.2, M.D); b.line(ex, ey, ex - 1.6, ey - 2, M.D, 2, 0.6); b.line(ex, ey, ex + 1.8, ey - 1.6, M.D, 2, 0.6); }
      else { b.limb(-6 + dx, -10 + y, -10.6 + dx, -11 + y + br, 1.2, M.D); b.line(-10.6 + dx, -11 + y + br, -13 + dx, -14 + y + br, M.D, 2, 0.8); b.line(-10.6 + dx, -11 + y + br, -13.6 + dx, -10 + y + br, M.D, 2, 0.7); }
    },
  },
};
