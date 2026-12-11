// Outfit proof sheet (GB-134): every hero as the world draws them (hero-hd.ts, back view) next to
// the Hero screen portrait (hero-front.ts, facing the camera), at the new-game gear and at each
// armour tier, both from the one appearance (src/outfit.ts) so they always match.
//
//   npx tsx tools/hero-outfit-sheet.ts [out.png] [--all]   # default ~/if-outbox/hero-outfits.png
//
// Rows: heroes (the new-game party, or every job with --all); columns: tiers 1..8, each a world
// sprite + portrait pair, scaled 3x.
import { writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { dirname, resolve } from 'node:path';
import { homedir } from 'node:os';

// Pix.canvas() draws through a 2D canvas: a tiny stand-in that keeps the ImageData.
(globalThis as any).document ??= { createElement: () => { const c: any = { width: 0, height: 0, getContext: () => ({ createImageData: (w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }), putImageData: (img: any) => { c.img = img; } }) }; return c; } };

const { buildHeroHD, POSE } = await import('../src/hero-hd');
const { buildFront } = await import('../src/hero-front');
const { heroDress } = await import('../src/art');
const { newGame } = await import('../src/economy');
const { JOBS, JOB_INDEX, NEW_PARTY } = await import('../src/jobs/data');

const args = process.argv.slice(2);
const out = resolve(args.find(a => !a.startsWith('--')) ?? `${homedir()}/if-outbox/hero-outfits.png`);
const all = args.includes('--all');

// ---- tiny PNG writer
const CRC = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
function crc32(b: Uint8Array) { let c = -1; for (const v of b) c = CRC[(c ^ v) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; }
function chunk(type: string, data: Uint8Array) {
  const o = Buffer.alloc(12 + data.length);
  o.writeUInt32BE(data.length, 0); o.write(type, 4, 'ascii'); Buffer.from(data).copy(o, 8);
  o.writeUInt32BE(crc32(o.subarray(4, 8 + data.length)), 8 + data.length);
  return o;
}
function png(w: number, h: number, rgba: Uint8ClampedArray) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) Buffer.from(rgba.buffer, rgba.byteOffset + y * w * 4, w * 4).copy(raw, y * (w * 4 + 1) + 1);
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', new Uint8Array())]);
}

const S = 3, CW = 64, CH = 82, PAD = 6;
const jobsShown = all ? JOBS.map((_, j) => j) : NEW_PARTY.map(id => JOB_INDEX[id]);
const W = (CW * 2 + PAD) * 8 * S, H = CH * jobsShown.length * S;
const sheet = new Uint8ClampedArray(W * H * 4);
for (let i = 0; i < sheet.length; i += 4) { sheet[i] = 0x2a; sheet[i + 1] = 0x26; sheet[i + 2] = 0x3a; sheet[i + 3] = 255; }
function blit(src: Uint8ClampedArray, sw: number, sh: number, dx: number, dy: number) {
  for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) {
    const s = (y * sw + x) * 4;
    if (!src[s + 3]) continue;
    for (let v = 0; v < S; v++) for (let u = 0; u < S; u++) {
      const X = (dx + x) * S + u, Y = (dy + y) * S + v;
      if (X < 0 || Y < 0 || X >= W || Y >= H) continue;
      const d = (Y * W + X) * 4;
      sheet[d] = src[s]; sheet[d + 1] = src[s + 1]; sheet[d + 2] = src[s + 2]; sheet[d + 3] = 255;
    }
  }
}

jobsShown.forEach((job, row) => {
  for (let tier = 1; tier <= 8; tier++) {
    const g = newGame();
    g.heroes[0].job = job;
    g.gear[1].tier = tier; g.gear[2].tier = tier;
    const dress = heroDress(g, 0);
    const back = buildHeroHD(job, POSE.IDLE, dress, false, 2) as any;
    const bi = back.c.img;
    const x0 = (tier - 1) * (CW * 2 + PAD), y0 = row * CH;
    // back sprite at 2 px per unit is 52 x 76: feet on the same row as the portrait's
    blit(bi.data, bi.width, bi.height, x0 + 6, y0 + CH - 2 - back.oy);
    const front = buildFront(job, { dress });
    blit(front.rgba, front.w, front.h, x0 + CW, y0 + CH - 2 - front.oy);
  }
});
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, png(W, H, sheet));
console.log(`${out}: ${jobsShown.map(j => JOBS[j].name).join(', ')}; columns tier 1..8 (world sprite | portrait)`);
