// Front-facing hero sheets (docs/art-style.md), rendered by the game's own renderer
// (src/hero-front.ts) so the splash, the proof sheet and the in-game screens are one style.
//
//   npx tsx tools/hero-front-sheet.ts            # public/title/splash-heroes.png + docs/art/hero-front-proof.png
//   npx tsx tools/hero-front-sheet.ts --preview  # also writes 4x previews next to them
//
// Splash sheet: rows Warrior, Knight, Thief (Rogue), Black Mage (Arcanist); columns 4 idle-breath
// frames, then the same 4 blinking. Frame SPLASH_FW x SPLASH_FH, feet on the bottom row, x = 0 on
// column SPLASH_CX. Prints the weapon tips (glint spots) for src/intro.ts.
import { writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildFront, type FrontImage, type FrontOpts, type FrontWeapon } from '../src/hero-front';
import { JOB_OUTFIT_LASHES, LASHES } from '../src/art';
import { JOBS } from '../src/jobs/data';
import { DYES } from '../src/gems';
import type { Dress } from '../src/hero-hd';
import { rampHex } from '../src/pix';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const preview = process.argv.includes('--preview');

// ---- tiny PNG writer
const CRC = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
function crc32(b: Uint8Array) { let c = -1; for (const v of b) c = CRC[(c ^ v) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; }
function chunk(type: string, data: Uint8Array) {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0); out.write(type, 4, 'ascii'); Buffer.from(data).copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}
export function png(w: number, h: number, rgba: Uint8ClampedArray | Uint8Array) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 4 + 1)] = 0; Buffer.from(rgba.buffer, rgba.byteOffset + y * w * 4, w * 4).copy(raw, y * (w * 4 + 1) + 1); }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', new Uint8Array())]);
}

class Sheet {
  rgba: Uint8ClampedArray;
  constructor(public w: number, public h: number, bg?: [number, number, number]) {
    this.rgba = new Uint8ClampedArray(w * h * 4);
    if (bg) for (let i = 0; i < w * h; i++) this.rgba.set([...bg, 255], i * 4);
  }
  /** Paste img so its feet origin lands at (x, y). */
  put(img: FrontImage, x: number, y: number) {
    for (let yy = 0; yy < img.h; yy++) for (let xx = 0; xx < img.w; xx++) {
      const s = (yy * img.w + xx) * 4;
      if (!img.rgba[s + 3]) continue;
      const X = x - img.ox + xx, Y = y - img.oy + yy;
      if (X < 0 || Y < 0 || X >= this.w || Y >= this.h) continue;
      this.rgba.set(img.rgba.subarray(s, s + 4), (Y * this.w + X) * 4);
    }
  }
  fill(x: number, y: number, w: number, h: number, c: [number, number, number]) {
    for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) if (xx >= 0 && yy >= 0 && xx < this.w && yy < this.h) this.rgba.set([...c, 255], (yy * this.w + xx) * 4);
  }
  scaled(k: number) {
    const o = new Uint8ClampedArray(this.w * k * this.h * k * 4);
    for (let y = 0; y < this.h * k; y++) for (let x = 0; x < this.w * k; x++) {
      const s = ((y / k | 0) * this.w + (x / k | 0)) * 4;
      o.set(this.rgba.subarray(s, s + 4), (y * this.w * k + x) * 4);
    }
    return o;
  }
  save(path: string, k = 1) {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, k === 1 ? png(this.w, this.h, this.rgba) : png(this.w * k, this.h * k, this.scaled(k)));
  }
}

// ---- splash sheet
export const SPLASH_FW = 56, SPLASH_FH = 76, SPLASH_CX = 28;
export const SPLASH_PARTY: { job: number; weapon: FrontWeapon; shield?: boolean }[] = [
  { job: 0, weapon: 'sword' },
  { job: 1, weapon: 'spear', shield: true },
  { job: 2, weapon: 'daggers' },
  { job: 3, weapon: 'staff' },
];

function splash() {
  const s = new Sheet(SPLASH_FW * 8, SPLASH_FH * 4);
  const tips: string[] = [];
  SPLASH_PARTY.forEach((h, row) => {
    for (let c = 0; c < 8; c++) {
      const img = buildFront(h.job, { dress: LASHES[row] ? JOB_OUTFIT_LASHES : undefined, frame: c % 4, blink: c >= 4, weapon: h.weapon, shield: h.shield });
      s.put(img, c * SPLASH_FW + SPLASH_CX, row * SPLASH_FH + SPLASH_FH - 1);
      if (c === 0 && img.tip) tips.push(`[${SPLASH_CX + img.tip[0]}, ${SPLASH_FH - 1 + img.tip[1]}]`);
    }
  });
  const out = resolve(ROOT, 'public/title/splash-heroes.png');
  s.save(out);
  if (preview) s.save(out.replace('.png', '-preview.png'), 4);
  console.log(`splash sheet ${s.w}x${s.h}; glints (sprite px): ${tips.join(', ')}`);
}

// ---- proof sheet: every job, child and grown-up, plus dress variants
const WEAPON: Record<string, FrontWeapon> = { sword: 'sword', spear: 'spear', dagger: 'dagger', staff: 'staff', axe: 'axe' };
function proof() {
  const CW = 52, CH = 74, cols = 11;
  const rows = Math.ceil(JOBS.length / cols) * 2 + 1;
  const s = new Sheet(CW * cols, CH * rows, [0x16, 0x14, 0x2e]);
  JOBS.forEach((j, i) => {
    const col = i % cols, band = Math.floor(i / cols) * 2;
    const weapon = j.look.prop ?? WEAPON[j.weapon] ?? null;
    for (const adult of [false, true]) {
      const r = band + (adult ? 1 : 0);
      s.fill(col * CW + 1, r * CH + 1, CW - 2, CH - 2, adult ? [0x24, 0x22, 0x44] : [0x1e, 0x1c, 0x3c]);
      s.put(buildFront(i, { adult, weapon, shield: j.armor === 'shield' }), col * CW + CW / 2, r * CH + CH - 3);
    }
  });
  // last row: one hero through dress variants (rank, cloak, dyes) and poses
  const r = rows - 1;
  const ranked = (rank: number, metal: string[], trim: string[]): Dress => ({ key: `r${rank}`, metal: rampHex(...metal), trim: rampHex(...trim), rank, motif: 1, cloak: null });
  const steelD = ranked(2, ['#3a4460', '#6a7896', '#a8b6cc', '#eef4fa'], ['#6a4214', '#b07a28', '#e8b848', '#fff0a0']);
  const goldD = ranked(5, ['#6a4214', '#b07a28', '#e8b848', '#fff0a0'], ['#4c0c1c', '#a01830', '#e03848', '#ff9c9c']);
  const cloakD: Dress = { ...steelD, key: 'cloak', cloak: { body: rampHex('#1c2a50', '#2c4a8e', '#4b7fcc', '#7fb2f0'), lining: rampHex('#4c0c1c', '#a01830', '#e03848', '#ff9c9c'), len: 8, wide: true, hem: true, stripe: false } };
  const dye = (k: number): Dress => ({ ...steelD, key: `dye${k}`, rank: 0, dye: { main: DYES[k].main, accent: DYES[k].accent } });
  const variants: [number, FrontOpts][] = [
    [1, { dress: steelD, weapon: 'spear', shield: true }],
    [1, { dress: goldD, weapon: 'spear', shield: true }],
    [0, { dress: cloakD, weapon: 'sword' }],
    [2, { dress: cloakD, weapon: 'dagger' }],
    [0, { dress: dye(1), weapon: 'sword' }],
    [3, { dress: dye(2), weapon: 'staff' }],
    [0, { blink: true, weapon: 'sword' }],
    [0, { pose: 'raise', weapon: 'sword' }],
    [0, { pose: 'strike', weapon: 'sword' }],
    [3, { pose: 'cheer' }],
    [5, { frame: 2 }],
  ];
  variants.forEach(([job, o], col) => {
    s.fill(col * CW + 1, r * CH + 1, CW - 2, CH - 2, [0x2a, 0x1e, 0x3c]);
    s.put(buildFront(job, o), col * CW + CW / 2, r * CH + CH - 3);
  });
  const out = resolve(ROOT, 'docs/art/hero-front-proof.png');
  s.save(out, 3);
  console.log(`proof sheet ${s.w * 3}x${s.h * 3} -> ${out}`);
}

splash();
proof();
