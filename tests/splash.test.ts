// t420u: the splash on every launch and long resume, at least 1 s, and it waits for a tap
// (tests/splash-tap.test.ts pins the tap gate);
// the splash party (tools/splash-heroes.ts) next to the untouched sword.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { RESUME_SPLASH_AFTER_MS, SPLASH_MIN_MS, splashOnResume, splashSkippable } from '../src/splash';
import { CX, FEET, FH, FW, splashHero } from '../tools/splash/heroes';

test('resume shows the splash only after more than 5 minutes away', () => {
  assert.equal(RESUME_SPLASH_AFTER_MS, 300_000);
  assert.equal(splashOnResume(null, 1e9), false, 'cold launch is handled by boot');
  assert.equal(splashOnResume(0, 299_999), false);
  assert.equal(splashOnResume(0, 300_000), false);
  assert.equal(splashOnResume(0, 300_001), true);
});

test('at least 1 s on screen before it can be tapped', () => {
  assert.equal(SPLASH_MIN_MS, 1000);
  assert.equal(splashSkippable(0), false);
  assert.equal(splashSkippable(999), false);
  assert.equal(splashSkippable(1000), true);
});

/** An 8-bit RGB(A) PNG as RGBA pixels. */
function decode(f: string) {
  const b = readFileSync(f), w = b.readUInt32BE(16), h = b.readUInt32BE(20), n = b[25] === 6 ? 4 : 3, idat: Buffer[] = [];
  assert.equal(b[24], 8); assert.ok(b[25] === 6 || b[25] === 2);
  for (let p = 8; p < b.length; p += 12 + b.readUInt32BE(p)) if (b.toString('ascii', p + 4, p + 8) === 'IDAT') idat.push(b.subarray(p + 8, p + 8 + b.readUInt32BE(p)));
  const raw = inflateSync(Buffer.concat(idat)), row = w * n, px = new Uint8Array(row * h), out = new Uint8Array(w * h * 4).fill(255);
  for (let y = 0; y < h; y++) for (let x = 0; x < row; x++) {
    const a = x >= n ? px[y * row + x - n] : 0, u = y ? px[(y - 1) * row + x] : 0, c = x >= n && y ? px[(y - 1) * row + x - n] : 0;
    const pa = Math.abs(u - c), pb = Math.abs(a - c), pc = Math.abs(a + u - 2 * c);
    const add = [0, a, u, (a + u) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? u : c][raw[y * (row + 1)]];
    px[y * row + x] = raw[y * (row + 1) + 1 + x] + add;
  }
  for (let i = 0; i < w * h; i++) for (let k = 0; k < n; k++) out[i * 4 + k] = px[i * n + k];
  return { w, h, px: out };
}
const sheet = decode('public/title/splash-heroes.png');
const cell = (row: number, col: number) => {
  const out = new Uint8Array(FW * FH * 4);
  for (let y = 0; y < FH; y++) out.set(sheet.px.subarray(((row * FH + y) * sheet.w + col * FW) * 4, ((row * FH + y) * sheet.w + (col + 1) * FW) * 4), y * FW * 4);
  return out;
};

test('the splash party sheet is what tools/splash-heroes.ts draws, and the sword layer is unchanged', () => {
  assert.deepEqual([sheet.w, sheet.h], [FW * 8, FH * 4], '4 heroes x (4 breath frames, then the same blinking)');
  // eyes open with the cloth swaying, and a blink; together they cover everything a frame varies
  for (let who = 0; who < 4; who++) for (const col of [2, 5]) {
    assert.ok(Buffer.from(cell(who, col)).equals(Buffer.from(splashHero(who, col % 4, col >= 4))), `hero ${who} column ${col}: run npx tsx tools/splash-heroes.ts`);
  }
  const sword = createHash('sha256').update(readFileSync('public/title/title-sword-180x320.png')).digest('hex');
  assert.equal(sword, SWORD_SHA, 'Todd: keep the centre sword exactly as it is');
});

test('no frame is cut off at its edge, and a blink changes only the eyes', () => {
  for (let who = 0; who < 4; who++) for (let c = 0; c < 4; c++) {
    const open = cell(who, c), shut = cell(who, c + 4);
    let changed = 0;
    for (let y = 0; y < FH; y++) for (let x = 0; x < FW; x++) {
      const i = (y * FW + x) * 4;
      if (open[i + 3]) assert.ok(x > 0 && x < FW - 1 && y > 0 && y < FH - 1, `hero ${who} frame ${c}: pixel on the edge at ${x},${y}`);
      if ([0, 1, 2, 3].every(k => open[i + k] === shut[i + k])) continue;
      changed++;
      assert.ok(Math.abs(x - CX) <= 15 && y >= FEET - 84 && y <= FEET - 64, `hero ${who} frame ${c}: blink moved ${x},${y}`);
    }
    assert.ok(changed > 30, `hero ${who} frame ${c} blinks`);
  }
});

test('the boot picture shows the same party in the same place as the live title', () => {
  const boot = decode('public/title/boot.png'), intro = readFileSync('src/intro.ts', 'utf8');
  const spots = JSON.parse(/PARTY_SPOTS: \[number, number\]\[\] = (\[\[.*?\]\]);/.exec(intro)![1]) as [number, number][];
  spots.forEach(([cx, feet], who) => {
    const img = cell(who, Math.floor((who * 0.27) % 1 * 4));   // the live title's frame at t = 0
    let same = 0, all = 0;
    for (let y = 0; y < FH; y++) for (let x = 0; x < FW; x++) {
      const i = (y * FW + x) * 4, j = ((feet - FEET + y) * boot.w + cx - CX + x) * 4;
      if (!img[i + 3]) continue;
      all++;
      if ([0, 1, 2].every(k => img[i + k] === boot.px[j + k])) same++;
    }
    assert.ok(same / all > 0.9, `hero ${who}: ${same}/${all} pixels match; run node tools/boot-art.mjs`);
  });
});

test('the title waits for its art: no timeout, no stand-in scene', () => {
  const intro = readFileSync('src/intro.ts', 'utf8');
  const title = intro.slice(intro.indexOf('const TITLE_LAYERS'), intro.indexOf('// Prologue'));
  assert.doesNotMatch(title, /waitTimer|procedural|title-art\.png|party-run-sheet/);
  for (const [, delay] of title.matchAll(/setTimeout\((.*?)\);/g)) assert.equal(delay, 'dispose, 420', 'the only timer is the fade-out');
  for (const [, f] of title.matchAll(/'\.\/(title\/[^']+)'/g)) assert.ok(existsSync(`public/${f}`), f);
  const draw = title.slice(title.indexOf('  function draw(t'), title.indexOf('  function frame('));
  assert.match(draw, /if \(!art\) \{[^}]*return;\s*\}[\s\S]*drawLayers\(art, t\);[\s\S]*dropBootArt\(\)/, 'the boot picture stays until a full frame is drawn');
  assert.match(title.slice(title.indexOf('  function dispose(')), /dropBootArt\(\)/, 'a tap before the art is in leaves no boot picture behind');
});

const SWORD_SHA = '4836c0f044d893beba91da7868712bca85ba875eb1aa22b64d2a6f1063f82306';
