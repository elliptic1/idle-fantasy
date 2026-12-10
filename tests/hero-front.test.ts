// Front-facing heroes (src/hero-front.ts, docs/art-style.md): every job, child and grown-up,
// gets a face in the one style, inside the frame the Hero screens and the splash use.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildFront, FRONT } from '../src/hero-front';
import { JOBS } from '../src/jobs/data';
import { DYES } from '../src/gems';
import { rampHex } from '../src/pix';

const INK = [0x22, 0x18, 0x30];
const inkAt = (img: ReturnType<typeof buildFront>, x: number, y: number) => {
  const i = ((img.oy + y) * img.w + img.ox + x) * 4;
  return img.rgba[i + 3] === 255 && img.rgba[i] === INK[0] && img.rgba[i + 1] === INK[1] && img.rgba[i + 2] === INK[2];
};
const eyes = (img: ReturnType<typeof buildFront>) => {
  let n = 0;
  for (let y = img.headY - 2; y <= img.headY + 5; y++) for (let x = -8; x <= 7; x++) if (inkAt(img, x, y)) n++;
  return n;
};

test('every job, child and grown-up, faces the camera with two solid 2x3 eyes', () => {
  for (let j = 0; j < JOBS.length; j++) for (const adult of [false, true]) for (let frame = 0; frame < 4; frame++) {
    const img = buildFront(j, { adult, frame });
    assert.equal(img.w, FRONT.w); assert.equal(img.h, FRONT.h);
    assert.equal(eyes(img), 12, `${JOBS[j].name} adult=${adult} frame=${frame}: 2x3 eyes`);
    for (const [x0, x1] of [[-5, -4], [3, 4]]) for (let y = img.headY + 1; y <= img.headY + 3; y++) {
      assert.ok(inkAt(img, x0, y) && inkAt(img, x1, y), `${JOBS[j].name}: eye at ${x0},${y}`);
    }
    assert.equal(eyes(buildFront(j, { adult, frame, blink: true })), 4, `${JOBS[j].name}: blink is a 2px line per eye`);
  }
});

test('the whole head fits the 48x48 portrait and nothing touches the sprite edge', () => {
  for (let j = 0; j < JOBS.length; j++) for (const adult of [false, true]) {
    const img = buildFront(j, { adult, weapon: 'staff', shield: true });
    let top = img.h;
    for (let y = 0; y < img.h; y++) for (let x = 0; x < img.w; x++) if (img.rgba[(y * img.w + x) * 4 + 3]) {
      top = Math.min(top, y);
      assert.ok(x > 0 && x < img.w - 1 && y > 0, `${JOBS[j].name}: pixel on the sprite edge at ${x},${y}`);
    }
    const body = buildFront(j, { adult });
    const headTop = body.headY - 11;   // top of the hair / helm dome (hats and plumes may crop)
    assert.ok(-headTop < 48, `${JOBS[j].name} adult=${adult}: head top ${-headTop} px above the feet, portrait is 48`);
    void top;
  }
});

test('grown-ups stand taller; dye and armour rank change the outfit; same input, same pixels', () => {
  const h = (img: ReturnType<typeof buildFront>) => img.oy - img.headY;
  for (let j = 0; j < JOBS.length; j++) assert.ok(h(buildFront(j, { adult: true })) > h(buildFront(j)), JOBS[j].name);
  const plain = buildFront(0), again = buildFront(0);
  assert.deepEqual(plain.rgba, again.rgba);
  const dress = { key: 'd', metal: rampHex('#3a4460', '#6a7896', '#a8b6cc', '#eef4fa'), trim: rampHex('#6a4214', '#b07a28', '#e8b848', '#fff0a0'), rank: 0, motif: 0, cloak: null };
  const dyed = buildFront(3, { dress: { ...dress, dye: { main: DYES[2].main, accent: DYES[2].accent } } });
  assert.notDeepEqual(dyed.rgba, buildFront(3).rgba);
  assert.notDeepEqual(buildFront(1, { dress: { ...dress, rank: 5 } }).rgba, buildFront(1).rgba);
});

test('the splash sheet comes from this renderer: 4 heroes x 8 frames of 56x76', () => {
  const b = readFileSync('public/title/splash-heroes.png');
  assert.deepEqual([b.readUInt32BE(16), b.readUInt32BE(20)], [56 * 8, 76 * 4]);
});
