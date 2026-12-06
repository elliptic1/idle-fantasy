// Headless check for sprite-forge.html: runs the exact generator script from the HTML in node,
// asserts determinism / non-empty / level-variety / no clipping, and renders a PNG preview grid.
// Usage: node sprite-forge-check.mjs [seed[,seed2...]] [out.png]
import fs from 'node:fs';
import vm from 'node:vm';
import zlib from 'node:zlib';
import path from 'node:path';
import assert from 'node:assert/strict';

const dir = path.dirname(new URL(import.meta.url).pathname);
const html = fs.readFileSync(path.join(dir, 'sprite-forge.html'), 'utf8');
const code = html.match(/<script id="forge">([\s\S]*?)<\/script>/)[1];
const sandbox = {}; vm.createContext(sandbox); vm.runInContext(code, sandbox);
const F = sandbox.SpriteForge;

const seeds = (process.argv[2] || 'hero-001').split(',');
const out = process.argv[3] || path.join(dir, 'sprite-forge-preview.png');
const LEVELS = [1, 5, 10, 25, 50, 100, 200, 500];
const key = (it) => Buffer.from(it.pixels).toString('base64');

let checks = 0; const fails = [];
for (const seed of [...seeds, 'alpha', 'zeta-9', '12345']) {
  for (const type of F.TYPES) {
    const seen = new Set();
    for (const L of LEVELS) { try {
      const a = F.generate(seed, type, L), b = F.generate(seed, type, L);
      assert.equal(key(a), key(b), `non-deterministic ${seed}/${type}/${L}`);
      assert.equal(a.name, b.name);
      const body = [...a.kind].filter((k) => k === 1).length;
      assert.ok(body >= 15, `too empty (${body}px) ${seed}/${type}/${L}`);
      for (let i = 0; i < a.size; i++) for (const j of [i, i * a.size, i * a.size + a.size - 1, (a.size - 1) * a.size + i])
        assert.ok(a.kind[j] !== 1, `clipped at border ${seed}/${type}/${L}`);
      assert.ok(!seen.has(key(a)), `duplicate look across levels ${seed}/${type}/${L}`);
      seen.add(key(a));
      checks++;
    } catch (e) { fails.push(e.message); } }
    // same look inside a 5-level bucket, new look across buckets
    assert.equal(key(F.generate(seed, type, 51)), key(F.generate(seed, type, 54)));
  }
}
if (fails.length) { console.log('FAIL:\n  ' + [...new Set(fails)].join('\n  ')); process.exitCode = 1; }
else console.log(`OK: ${checks} sprites deterministic, non-empty, unclipped, distinct per level`);

// ---------- PNG preview ----------
const S = +process.env.SCALE || 4, PAD = 8, CELL = 24 * S + PAD;
const ONLY = process.env.TYPES ? process.env.TYPES.split(',') : F.TYPES;
const cols = LEVELS.length, rows = ONLY.length * seeds.length;
const W = cols * CELL + PAD, H = rows * CELL + PAD;
const img = Buffer.alloc(W * H * 4);
const fill = (x, y, w, h, [r, g, b]) => { for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) { const i = (yy * W + xx) * 4; img[i] = r; img[i + 1] = g; img[i + 2] = b; img[i + 3] = 255; } };
fill(0, 0, W, H, [14, 12, 22]);
let row = 0;
for (const seed of seeds) for (const type of ONLY) {
  LEVELS.forEach((L, col) => {
    const it = F.generate(seed, type, L);
    const ox = PAD + col * CELL, oy = PAD + row * CELL;
    const bg = [60, 66, 98];
    fill(ox, oy, 24 * S, 24 * S, bg);
    for (let y = 0; y < 24; y++) for (let x = 0; x < 24; x++) {
      const i = (y * 24 + x) * 4, a = it.pixels[i + 3] / 255;
      if (!a) continue;
      const c = [0, 1, 2].map((k) => Math.round(it.pixels[i + k] * a + bg[k] * (1 - a)));
      fill(ox + x * S, oy + y * S, S, S, c);
    }
    if (col === cols - 1) console.log(`${seed.padEnd(9)} ${type.padEnd(7)} ` + LEVELS.map((l) => F.generate(seed, type, l).name).join(' | '));
  });
  row++;
}
const crcT = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcT[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4); ihdr[8] = 8; ihdr[9] = 6;
const raw = Buffer.alloc((W * 4 + 1) * H);
for (let y = 0; y < H; y++) img.copy(raw, y * (W * 4 + 1) + 1, y * W * 4, (y + 1) * W * 4);
fs.writeFileSync(out, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
console.log('wrote', out, `${W}x${H}`);
