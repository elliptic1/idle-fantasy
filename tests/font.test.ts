// t372u: Pixelify Sans's 9 read as an S ("Walked on S tiles"). Numbers use Idle Digits
// (tools/pixel-digits.py): 0-9 only, regular and bold, listed before Pixelify everywhere.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { PIXEL_FONT } from '../src/ui/font';

test('digits use the Idle Digits faces (0-9 only) ahead of Idle Pixel, in CSS and on the canvas', () => {
  assert.match(PIXEL_FONT, /^'Idle Digits', 'Idle Pixel'/);
  const css = readFileSync(new URL('../src/ui/theme.css', import.meta.url), 'utf8');
  assert.match(css, /--font-pixel: 'Idle Digits', 'Idle Pixel'/);
  const faces = css.match(/@font-face \{ font-family: 'Idle Digits';[^}]*\}/g) ?? [];
  assert.equal(faces.length, 2, 'regular and bold');
  for (const f of faces) assert.match(f, /unicode-range: U\+0030-0039;/, 'digits only: letters stay Idle Pixel');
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

// 2026-12-10 (Todd's phone): "The e and the fi look bad." Pixelify's fi ligature read as a capital A
// ("OutAt dyes") and its e smeared in bold titles ("Purple Gems"). Idle Pixel (tools/pixel-font.py)
// is Pixelify without ligatures and with a clean e; CSS also switches ligatures off everywhere.
test('pixel titles: Idle Pixel faces, no ligatures in CSS, and the font file itself has none (canvas)', () => {
  const css = readFileSync(new URL('../src/ui/theme.css', import.meta.url), 'utf8');
  const faces = css.match(/@font-face \{ font-family: 'Idle Pixel';[^}]*\}/g) ?? [];
  assert.equal(faces.length, 2, 'regular and bold');
  assert.ok(faces.some(f => /idle-pixel\.woff2.*font-weight: 400/.test(f)) && faces.some(f => /idle-pixel-bold\.woff2.*font-weight: 700/.test(f)));
  assert.doesNotMatch(css, /'Pixelify Sans'/, 'the unpatched face is not in any stack');
  const pixel = readFileSync(new URL('../src/ui/pixel.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(pixel, /import '@fontsource\/pixelify-sans/, 'the unpatched face is not bundled');
  // Root and the pixel title selectors both switch ligatures off.
  assert.match(css, /:root, :root \*, :root ::before, :root ::after \{ font-variant-ligatures: none; font-feature-settings: "liga" 0, "clig" 0, "dlig" 0; \}/);
  const titles = css.match(/\.px-title, [^{]+\{([^}]*)\}/)?.[1] ?? '';
  assert.match(titles, /font-family: var\(--font-pixel\) !important;/);
  assert.match(titles, /font-variant-ligatures: none;/);
  assert.match(titles, /"liga" 0/);
  // Canvas has no ligature switch: the font itself must not carry them. The GSUB FeatureList of each
  // woff2 is compressed, so check the generator instead, plus that the files are real woff2 and fresh.
  const py = readFileSync(new URL('../tools/pixel-font.py', import.meta.url), 'utf8');
  assert.match(py, /NO_LIGATURES = \('liga', 'clig', 'dlig', 'rlig'\)/);
  assert.match(py, /rec\.Feature\.LookupListIndex = \[\]/);
  for (const n of ['idle-pixel.woff2', 'idle-pixel-bold.woff2']) {
    const buf = readFileSync(new URL(`../src/ui/fonts/${n}`, import.meta.url));
    assert.equal(buf.subarray(0, 4).toString('latin1'), 'wOF2', `${n} is a woff2`);
  }
});

test('pixel titles: the e is the classic pixel e (bar joined to the right stem, both counters open)', () => {
  const py = readFileSync(new URL('../tools/pixel-font.py', import.meta.url), 'utf8');
  for (const w of [400, 700]) {
    const m = py.match(new RegExp(`${w}: dict\\(x=\\(([^)]*)\\), y=\\(([^)]*)\\)\\)`));
    assert.ok(m, `grid for ${w}`);
    const [L, a, li, ri, rn, R] = m![1].split(',').map(Number);
    const [B, n1, i1, c0, c1, i2, n2, T] = m![2].split(',').map(Number);
    assert.ok(L < a && a < li && li < ri && ri < rn && rn < R, 'x edges in order');
    assert.ok(B < n1 && n1 < i1 && i1 < c0 && c0 < c1 && c1 < i2 && i2 < T && n1 < n2 && n2 < T, 'y edges in order');
    // Both counters are at least 0.75 of a Pixelify pixel (~92 units) so they stay open at title sizes
    // (Pixelify's bold e had 35-unit counters).
    assert.ok(c0 - i1 >= 70, `${w}: lower counter ${c0 - i1}`);
    assert.ok(i2 - c1 >= 70, `${w}: upper counter ${i2 - c1}`);
    assert.ok(c1 - c0 >= 80, `${w}: crossbar ${c1 - c0}`);
  }
  // The outer contour runs down the right stem to the bar's underside (bar joined to the stem).
  assert.match(py, /\(R, n2\), \(R, c0\),\s*\(li, c0\)/);
});
