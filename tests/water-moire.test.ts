import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WAVE_GONE, waveTone } from '../src/bigworld/ground3d';

const swing = (w: number) => {
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < 400; i++) { const v = waveTone(i / 400, w); lo = Math.min(lo, v); hi = Math.max(hi, v); }
  return hi - lo;
};

test('wave bands are crisp up close and melt away before a pixel can alias them', () => {
  assert.ok(Math.abs(waveTone(0.07, 0) - 12) < 1e-6 && Math.abs(waveTone(0.65, 0) + 6) < 1e-6 && Math.abs(waveTone(0.4, 0)) < 1e-6);
  let last = swing(0);
  for (let w = 0.02; w < WAVE_GONE; w += 0.02) { const s = swing(w); assert.ok(s <= last + 1e-6, `w ${w}: ${s} > ${last}`); last = s; }
  assert.ok(swing(0.4) < 3, `${swing(0.4)}`);
  assert.equal(swing(WAVE_GONE), 0);
});
