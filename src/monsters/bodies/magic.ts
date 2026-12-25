// Body plans: plants and magical things. How to add one: docs/monsters.md.
import { cyc, type Body } from './kit';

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
};
