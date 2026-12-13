// 2026-12-12 (Todd: mountainsides "way too pixelated" up close, big grey/white blocks): the near
// field's heights are a smooth Catmull-Rom surface through the chart's cell centres, and rock and snow
// detail comes from continuous world-anchored value noise instead of per-tile hashes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { smoothAlt, vnoise } from '../src/bigworld/ground3d';
import { WIN } from '../src/bigworld/stream';

/** A chart altitude grid: a steep ridge flank (quarter tiles) with a few bumps. */
const alt = new Uint8Array(WIN * WIN);
for (let y = 0; y < WIN; y++) for (let x = 0; x < WIN; x++) {
  alt[y * WIN + x] = Math.max(0, Math.min(255, Math.round(60 + (x - 80) * 4 + 12 * Math.sin(y * 0.4) + ((x * 7 + y * 13) % 5))));
}

test('smoothAlt passes through every cell centre (as the bilinear did)', () => {
  for (const [x, y] of [[40, 40], [79, 80], [81, 120], [2, 3], [WIN - 2, WIN - 3], [100, 6]]) {
    assert.ok(Math.abs(smoothAlt(alt, x + 0.5, y + 0.5) - alt[y * WIN + x]) < 1e-6, `cell ${x},${y}`);
  }
});

test('smoothAlt is continuous: no steps across cell borders, inside or at the chart edge', () => {
  let worst = 0;
  for (let y = 0.6; y < WIN - 0.6; y += 0.37) for (let x = 0.6; x < WIN - 0.6; x += 0.011) {
    const a = smoothAlt(alt, x, y), b = smoothAlt(alt, x + 0.011, y);
    worst = Math.max(worst, Math.abs(b - a));
  }
  // The flank rises 4 per tile (and a 5-step texture): 0.011 tiles never moves more than about 0.2.
  assert.ok(worst < 0.25, `largest jump ${worst.toFixed(3)}`);
});

test('smoothAlt stays close to the bilinear surface (sprites and walkability unaffected)', () => {
  let worst = 0;
  for (let y = 4.5; y < WIN - 4; y += 0.53) for (let x = 4.5; x < WIN - 4; x += 0.41) {
    const hx = Math.floor(x - 0.5), hy = Math.floor(y - 0.5), ux = x - 0.5 - hx, uy = y - 0.5 - hy, k = hy * WIN + hx;
    const top = alt[k] + (alt[k + 1] - alt[k]) * ux, bil = top + (alt[k + WIN] + (alt[k + WIN + 1] - alt[k + WIN]) * ux - top) * uy;
    worst = Math.max(worst, Math.abs(smoothAlt(alt, x, y) - bil));
  }
  assert.ok(worst < 4, `largest departure ${worst.toFixed(2)} quarter tiles`);
});

test('vnoise is 0..1, continuous and not constant', () => {
  let lo = 1, hi = 0, jump = 0;
  for (let y = -40; y < 40; y += 0.73) for (let x = -40; x < 40; x += 0.01) {
    const v = vnoise(x, y);
    lo = Math.min(lo, v); hi = Math.max(hi, v);
    jump = Math.max(jump, Math.abs(vnoise(x + 0.01, y) - v));
  }
  assert.ok(lo >= 0 && hi <= 1, `range ${lo}..${hi}`);
  assert.ok(hi - lo > 0.6, `varies (${lo.toFixed(2)}..${hi.toFixed(2)})`);
  assert.ok(jump < 0.03, `smooth (largest step ${jump.toFixed(3)})`);
});
