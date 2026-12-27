// Species trait overlays (t416u): drawn on a monster body after art.ts has rasterised it, so one
// family reads as several distinct species (a Thorn Beetle's thorns, a Coal Beetle's flames). The
// overlay finds the body's silhouette in the Pix grid (its top edge per column), then draws in sprite
// units like the bodies do; Pix's rim lines and outline pass make it sit on the body naturally.
// Pure rasterising (no DOM): the canvas is made by art.ts.
import { BONE, CRIMSON, GOLD, ramp, rampHex, WHITE, type Pix } from '../pix';
import type { Trait } from './species';

interface Silhouette { x0: number; x1: number; y0: number; y1: number; top: (x: number) => number }

/** The body's bounding box and top edge, in sprite units. */
function silhouette(b: Pix): Silhouette | null {
  const { w, h, data, k, ox, oy } = b;
  const tops = new Float32Array(w).fill(Infinity);
  let gx0 = w, gx1 = -1, gy0 = h, gy1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (data[y * w + x] < 0) continue;
    if (y < tops[x]) tops[x] = y;
    if (x < gx0) gx0 = x; if (x > gx1) gx1 = x; if (y < gy0) gy0 = y; if (y > gy1) gy1 = y;
  }
  if (gx1 < 0) return null;
  const u = (g: number, o: number) => (g - o) / k;
  return {
    x0: u(gx0, ox), x1: u(gx1 + 1, ox), y0: u(gy0, oy), y1: u(gy1 + 1, oy),
    top: (x: number) => {
      const g = Math.round(x * k + ox);
      // Nearest column with body in it (so a trait placed over a gap still lands on the body).
      for (let d = 0; d < w; d++) for (const c of [g - d, g + d]) if (c >= 0 && c < w && tops[c] < Infinity) return u(tops[c], oy);
      return u(gy0, oy);
    },
  };
}

/** Extra headroom (units) a trait needs above the body: art.ts grows the canvas by this much. */
export const TRAIT_HEADROOM = 8;

/**
 * A look's overlays: a species trait ("spikes"), and after a "+" a form's with its own colour
 * ("spikes+frost:200", or "+frost:200" on a species without a trait: monsters/forms.ts).
 */
export function drawTraits(b: Pix, key: string, hue: number, hue2: number, f: number, r: () => number, eye: number) {
  for (const part of key.split('+')) {
    if (!part) continue;
    const [trait, own] = part.split(':');
    drawTrait(b, trait as Trait, hue, own ? +own : hue2, f, r, eye);
  }
}

/**
 * Draw `trait` over the body in `b`. `hue2` is the species accent; `f` the animation frame
 * (0..4, fractional on hi-res frames); `r` the body's seeded random.
 */
export function drawTrait(b: Pix, trait: Trait, hue: number, hue2: number, f: number, r: () => number, eye: number) {
  const s = silhouette(b);
  if (!s) return;
  const { x0, x1, y0, y1, top } = s;
  /** The body surface near x: the lowest top over a small window, so a trait sits on the body, not on a spike tip. */
  const rest = (x: number, r = 2.5) => { let y = -Infinity; for (let d = -r; d <= r; d += 0.5) y = Math.max(y, top(x + d)); return y; };
  const w = x1 - x0, h = y1 - y0, cx = (x0 + x1) / 2;
  // Monsters face the party on the left: the head is toward -x.
  const front = cx - w * 0.14;
  const accent = b.mat(ramp(hue2, 0.68, 0.55));
  const wob = Math.sin(f * Math.PI / 2);
  const onBody = (x: number, y: number) => b.matAt(x, y) >= 0;
  const spread = (n: number, a: number, z: number) => Array.from({ length: n }, (_, i) => x0 + w * (a + (z - a) * (n > 1 ? i / (n - 1) : 0.5)));
  switch (trait) {
    case 'horns': {
      const bone = b.mat(BONE);
      for (const sd of [-1, 1]) {
        const x = front + sd * Math.max(1.5, w * 0.14), y = rest(x, 1.5) + 1.2;
        b.limb(x, y, x + sd * 2.2, y - 3.6, 0.85, bone);
        b.limb(x + sd * 2.2, y - 3.6, x + sd * 1.2, y - 6.4, 0.55, bone);
      }
      break;
    }
    case 'crown': {
      const gold = b.mat(GOLD), gem = b.mat(CRIMSON), x = front, y = rest(x, 3.5) + 1.4;
      b.poly([x - 3.6, y, x - 3.8, y - 3.4, x - 2.2, y - 2, x - 1.1, y - 4.6, x, y - 2.3, x + 1.1, y - 4.6, x + 2.2, y - 2, x + 3.8, y - 3.4, x + 3.6, y], gold, (px) => 0.7 - (px - x) * 0.05);
      b.dot(x - 0.4, y - 1.4, gem, 4, 1);
      for (const dx of [-3.8, -1.1, 1.1, 3.8]) b.dot(x + dx, y - (Math.abs(dx) > 2 ? 3.6 : 4.8), gold, 4, 1);
      break;
    }
    case 'spikes': {
      for (const x of spread(5, 0.22, 0.8)) {
        const y = top(x) + 0.9, t = 2.6 + r() * 1.2;
        b.poly([x - 1.1, y, x + 0.4, y - t, x + 1.1, y], accent, (px) => 0.6 - (px - x) * 0.18);
      }
      break;
    }
    case 'leaf': {
      const leaf = b.mat(ramp(110, 0.6, 0.48)), stem = b.mat(ramp(90, 0.5, 0.35)), x = front + 1, y = top(x) + 0.6;
      b.line(x, y, x + 0.3, y - 2.6, stem, 2, 0.8);
      b.ell(x - 2, y - 3.4 + wob * 0.3, 2.4, 1.1, leaf, { bias: 0.1 });
      b.ell(x + 2.3, y - 3.9 - wob * 0.3, 2.5, 1.1, leaf, { bias: 0.1 });
      break;
    }
    case 'flame': {
      const fire = b.mat(ramp(hue2 || 25, 0.95, 0.52)), core = b.mat(rampHex('#c06010', '#f0a020', '#ffe060', '#fffbe0'));
      spread(3, 0.25, 0.75).forEach((x, i) => {
        const y = top(x) + 0.8, t = 4 + ((i + Math.floor(f)) % 3) * 0.9, sway = Math.sin((f + i) * 1.7) * 0.8;
        b.poly([x - 1.6, y, x + sway, y - t, x + 1.6, y], fire, (_px, py) => 0.4 + (y - py) * 0.1);
        b.dot(x + sway * 0.4, y - t * 0.45, core, 4, 1);
      });
      break;
    }
    case 'frost': {
      const ice = b.mat(ramp(200, 0.55, 0.72));
      for (const x of spread(4, 0.2, 0.8)) {
        const y = top(x) + 0.8, t = 2.2 + r() * 2;
        b.poly([x - 0.9, y, x, y - t, x + 0.9, y], ice, (px) => 0.85 - (px - x) * 0.3);
      }
      b.dot(cx, top(cx) - 0.5, b.mat(WHITE), 4, 1);
      break;
    }
    case 'crystal': {
      [[0.62, 5.5, -0.25], [0.76, 7, 0.05], [0.88, 4.5, 0.35]].forEach(([at, t, lean]) => {
        const x = x0 + w * at, y = top(x) + 1.2, tx = x + lean * t;
        b.poly([x - 1.3, y, tx - 0.3, y - t, tx + 0.4, y - t + 0.6, x + 1.3, y], accent, (px) => px < x ? 0.85 : 0.3);
      });
      break;
    }
    case 'eyes': {
      const white = b.mat(WHITE), eyeM = eye;
      for (const [dx, dy] of [[-0.12, 0.34], [0.08, 0.22], [0.24, 0.4]]) {
        const x = cx + w * dx, y = y0 + h * dy;
        if (!onBody(x, y)) continue;
        b.ell(x, y, 1.3, 1.1, white, { rim: false });
        b.dot(x - 0.2, y, eyeM, 1, 1);
      }
      break;
    }
    case 'shell': {
      const x = cx + w * 0.12, y = y0 + h * 0.42, rx = Math.max(3, w * 0.26), ry = Math.max(3, h * 0.36);
      b.ell(x, y, rx, ry, accent, { bias: 0.05 });
      const dark = b.mat(ramp(hue2, 0.5, 0.32));
      for (let i = 0; i < 10; i++) {
        const a = i * 0.75, rr = (1 - i / 10) * Math.min(rx, ry) * 0.85;
        b.dot(x + Math.cos(a) * rr, y + Math.sin(a) * rr * 0.9, dark, 1, 1);
      }
      break;
    }
    case 'stars': {
      const star = b.mat(GOLD), white = b.mat(WHITE);
      for (let i = 0; i < 3; i++) {
        const a = f * Math.PI / 4 + i * Math.PI * 2 / 3, x = cx + Math.cos(a) * (w * 0.55), y = (y0 + y1) / 2 - 2 + Math.sin(a) * (h * 0.4);
        b.dot(x, y, i ? star : white, 4, 1);
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) b.dot(x + dx, y + dy, star, 3, 1);
      }
      break;
    }
    case 'wings': {
      const back = b.mat(ramp(hue2, 0.5, 0.4)), x = cx + w * 0.05, y = top(x) + 2, up = 1 + wob * 1.5;
      b.poly([x, y, x + 3, y - 5 - up, x + 7.5, y - 4 - up, x + 6, y - 1, x + 3, y + 0.5], back, (px) => 0.5 - (px - x) * 0.03);
      b.poly([x - 1, y, x - 4, y - 5.5 - up, x - 8, y - 4.5 - up, x - 6.5, y - 1, x - 3, y + 0.5], accent, (px) => 0.6 + (px - x) * 0.03);
      b.line(x - 1, y, x - 7, y - 4.2 - up, back, 1);
      break;
    }
    case 'fins': {
      const x = cx + w * 0.05, y = top(x) + 1.2;
      b.poly([x - 3.5, y, x - 1, y - 5.5, x + 0.8, y - 5, x + 3.5, y], accent, (px, py) => 0.55 - (px - x) * 0.06 + (py - y) * 0.02);
      const dark = b.mat(ramp(hue2, 0.5, 0.32));
      for (const dx of [-1.8, 0, 1.8]) b.line(x + dx, y, x + dx * 0.5 - 0.6, y - 4, dark, 1);
      break;
    }
    case 'moss': {
      const moss = b.mat(ramp(100, 0.5, 0.42));
      for (const x of spread(5, 0.18, 0.82)) b.ell(x, top(x) + 0.4, 1.8 + r(), 1.2, moss, { bias: 0.1 });
      break;
    }
    case 'bubbles': {
      const bub = b.mat(ramp(hue2, 0.45, 0.78));
      for (let i = 0; i < 3; i++) {
        const rise = ((f / 4 + i / 3) % 1) * 7, x = cx + (i - 1) * w * 0.28 + Math.sin(f + i) * 0.6, y = y0 - 0.5 - rise;
        b.ell(x, y, 1.1 + i * 0.25, 1.1 + i * 0.25, bub, { rim: false, bias: 0.25 });
      }
      break;
    }
    case 'rocks': {
      const rock = b.mat(rampHex('#2c2830', '#4c4650', '#746c74', '#a49ca0'));
      for (const x of spread(3, 0.25, 0.75)) b.ell(x, top(x) + 0.6, 2 + r() * 0.8, 1.5, rock, { bias: 0.05 });
      break;
    }
    case 'glow': {
      const glow = b.mat(ramp(hue2, 0.85, 0.66));
      for (let i = 0; i < 7; i++) {
        const x = x0 + w * (0.15 + r() * 0.7), y = y0 + h * (0.2 + r() * 0.6);
        if (onBody(x, y)) b.dot(x, y, glow, (i + Math.floor(f)) % 3 ? 4 : 3, 1);
      }
      break;
    }
    case 'petals': {
      const petal = b.mat(ramp(hue2, 0.62, 0.72));
      for (let i = 0; i < 4; i++) {
        const x = x0 + w * (0.15 + i * 0.24) + Math.sin(f + i) * 0.8, y = top(x) - 1 - ((f / 4 + i * 0.3) % 1) * 3;
        b.ell(x, y, 1.2, 0.8, petal, { rim: false, bias: 0.2 });
      }
      break;
    }
    case 'spots': {
      const spot = b.mat(WHITE);
      for (let i = 0; i < 6; i++) {
        const x = x0 + w * (0.18 + r() * 0.64), y = y0 + h * (0.12 + r() * 0.4);
        if (onBody(x, y)) b.ell(x, y, 0.9, 0.8, spot, { rim: false, bias: 0.15 });
      }
      break;
    }
    case 'coral': {
      const coral = b.mat(ramp(hue2, 0.62, 0.6));
      for (const x of spread(2, 0.35, 0.7)) {
        const y = top(x) + 0.8;
        b.limb(x, y, x - 0.5, y - 4.5, 0.6, coral);
        b.limb(x - 0.3, y - 2.5, x - 2.3, y - 4.2, 0.45, coral);
        b.limb(x - 0.3, y - 3, x + 1.8, y - 5.2, 0.45, coral);
      }
      break;
    }
    case 'mask': {
      const bone = b.mat(BONE), dark = b.mat(rampHex('#100c18', '#241c30', '#3c3048', '#5c4c68'));
      const x = x0 + w * 0.3, y = y0 + h * 0.3;
      b.ell(x, y, Math.max(2.6, w * 0.16), Math.max(2.4, h * 0.2), bone, { bias: 0.1 });
      b.dot(x - 1.1, y - 0.3, dark, 1, 1);
      b.dot(x + 0.9, y - 0.3, dark, 1, 1);
      b.line(x - 0.6, y + 1.3, x + 0.6, y + 1.3, dark, 1);
      break;
    }
  }
  void hue;
}
