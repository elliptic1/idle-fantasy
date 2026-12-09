// t372u: Pixelify Sans's 9 read as an S ("Walked on S tiles"). Numbers use Idle Digits
// (tools/pixel-digits.py): 0-9 only, regular and bold, listed before Pixelify everywhere.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { PIXEL_FONT } from '../src/ui/font';

test('digits use the Idle Digits faces (0-9 only) ahead of Pixelify Sans, in CSS and on the canvas', () => {
  assert.match(PIXEL_FONT, /^'Idle Digits', 'Pixelify Sans'/);
  const css = readFileSync(new URL('../src/ui/theme.css', import.meta.url), 'utf8');
  assert.match(css, /--font: 'Idle Digits', 'Pixelify Sans'/);
  const faces = css.match(/@font-face \{ font-family: 'Idle Digits';[^}]*\}/g) ?? [];
  assert.equal(faces.length, 2, 'regular and bold');
  for (const f of faces) assert.match(f, /unicode-range: U\+0030-0039;/, 'digits only: letters stay Pixelify');
  assert.ok(faces.some(f => /font-weight: 700/.test(f)) && faces.some(f => /font-weight: 400/.test(f)));
  for (const n of ['idle-digits.woff2', 'idle-digits-bold.woff2']) {
    const buf = readFileSync(new URL(`../src/ui/fonts/${n}`, import.meta.url));
    assert.equal(buf.subarray(0, 4).toString('latin1'), 'wOF2', `${n} is a woff2`);
    assert.ok(statSync(new URL(`../src/ui/fonts/${n}`, import.meta.url)).size < 4096, 'tiny');
  }
  // The 9 is a closed loop with a tail, not an S (the source drawing the fonts are built from).
  const py = readFileSync(new URL('../tools/pixel-digits.py', import.meta.url), 'utf8');
  assert.match(py, /'9': \['\.XXX\.', 'X\.\.\.X', 'X\.\.\.X', '\.XXXX'/);
});
