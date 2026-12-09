// t372u: Pixelify Sans's 9 read as an S ("Walked on S tiles"). Numbers use Idle Digits
// (tools/pixel-digits.py): 0-9 only, regular and bold, listed before Pixelify everywhere.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { PIXEL_FONT } from '../src/ui/font';

test('digits use the Idle Digits faces (0-9 only) ahead of Pixelify Sans, in CSS and on the canvas', () => {
  assert.match(PIXEL_FONT, /^'Idle Digits', 'Pixelify Sans'/);
  const css = readFileSync(new URL('../src/ui/theme.css', import.meta.url), 'utf8');
  assert.match(css, /--font-pixel: 'Idle Digits', 'Pixelify Sans'/);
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

// t398u: body text, numbers and buttons use a readable face; the pixel font is for titles/headers.
test('body text uses Atkinson Hyperlegible at 14px+; titles and headers keep the pixel stack', async () => {
  const { BODY_FONT } = await import('../src/ui/font');
  assert.match(BODY_FONT, /^'Atkinson Hyperlegible', 'Idle Symbols'/);
  const css = readFileSync(new URL('../src/ui/theme.css', import.meta.url), 'utf8');
  assert.match(css, /--font: 'Atkinson Hyperlegible', 'Idle Symbols'/);
  const size = (k: string) => Number(css.match(new RegExp(`--fs-${k}: (\\d+)px;`))?.[1]);
  assert.ok(size('xs') >= 14, 'smallest body text is 14px');
  assert.ok(size('s') >= 16);
  const titles = css.match(/([^{}]+)\{\s*font-family: var\(--font-pixel\) !important;/)?.[1] ?? '';
  for (const sel of ['.sheet-head h1', '.hero-label', '.px-modal-head h2', '.px-title']) assert.ok(titles.includes(sel), sel);
  const pixel = readFileSync(new URL('../src/ui/pixel.ts', import.meta.url), 'utf8');
  assert.match(pixel, /@fontsource\/atkinson-hyperlegible\/latin-400\.css/);
  assert.match(pixel, /@fontsource\/atkinson-hyperlegible\/latin-700\.css/);
});
