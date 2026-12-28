// The title splash's hero sheet, public/title/splash-heroes.png: rows Warrior (Mira), Knight, Rogue,
// Arcanist (Iona); columns 4 idle-breath frames, then the same 4 blinking.
//   npx tsx tools/splash-heroes.ts [out.png]
// Then remake the boot picture: PLAYWRIGHT=<playwright pkg> node tools/boot-art.mjs
import { writeFileSync } from 'node:fs';
import { deflateSync, crc32 } from 'node:zlib';
import { FH, FW, splashHero } from './splash/heroes';

export function splashSheet() {
  const w = FW * 8, h = FH * 4, rgba = new Uint8ClampedArray(w * h * 4);
  for (let row = 0; row < 4; row++) for (let c = 0; c < 8; c++) {
    const s = splashHero(row, c % 4, c >= 4);
    for (let y = 0; y < FH; y++) rgba.set(s.subarray(y * FW * 4, (y + 1) * FW * 4), ((row * FH + y) * w + c * FW) * 4);
  }
  return { w, h, rgba };
}
function png(w: number, h: number, rgba: Uint8ClampedArray) {
  const chunk = (type: string, data: Buffer) => {
    const out = Buffer.alloc(12 + data.length);
    out.writeUInt32BE(data.length, 0); out.write(type, 4, 'ascii'); data.copy(out, 8);
    out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)) >>> 0, 8 + data.length);
    return out;
  };
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) Buffer.from(rgba.buffer, y * w * 4, w * 4).copy(raw, y * (w * 4 + 1) + 1);
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
if (process.argv[1]?.endsWith('splash-heroes.ts')) {
  const s = splashSheet(), out = process.argv[2] ?? 'public/title/splash-heroes.png';
  writeFileSync(out, png(s.w, s.h, s.rgba));
  console.log(`${out} ${s.w}x${s.h}`);
}
