// The 16-bit UI kit's pixel icons and window frames (src/ui/icons.ts): every grid is a clean
// rectangle drawn only with palette colours, and becomes a crisp SVG.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, statSync } from 'node:fs';
import { FRAMES, frameUrl, ICON_PALETTE, ICONS, iconSvg, iconUrl } from '../src/ui/icons';
import { PIXEL_FONT } from '../src/ui/font';

test('icon grids are rectangular and use only palette colours', () => {
  for (const [name, grid] of Object.entries(ICONS)) {
    assert.ok(grid.length > 0, name);
    for (const row of grid) {
      assert.equal(row.length, grid[0].length, `${name}: ragged row "${row}"`);
      for (const ch of row) assert.ok(ch === '.' || ICON_PALETTE[ch], `${name}: unknown colour "${ch}"`);
    }
  }
});

test('tab and HUD icons exist at 16x16 or 8x8', () => {
  for (const n of ['world', 'heroes', 'gear', 'map', 'quests', 'shop', 'settings'] as const) {
    assert.equal(ICONS[n].length, 16, n); assert.equal(ICONS[n][0].length, 16, n);
  }
  for (const n of ['coin', 'gem', 'hourglass', 'chest'] as const) { assert.equal(ICONS[n].length, 8, n); }
});

test('SVGs are crisp and sized to the grid', () => {
  const svg = iconSvg(ICONS.coin);
  assert.match(svg, /shape-rendering="crispEdges"/);
  assert.match(svg, /viewBox="0 0 8 8"/);
  assert.ok(!svg.includes('NaN'));
  assert.match(iconUrl('world'), /^url\("data:image\/svg\+xml,/);
  for (const f of Object.keys(FRAMES) as (keyof typeof FRAMES)[]) assert.match(frameUrl(f), /^url\("data:image\/svg\+xml,/);
});

test('the pixel font and its symbol companion are bundled locally', () => {
  // t372u: the digits-only face comes first, then Idle Pixel (patched Pixelify Sans), then the symbols.
  assert.match(PIXEL_FONT, /^'Idle Digits', 'Idle Pixel', 'Idle Symbols'/);
  assert.ok(existsSync('node_modules/@fontsource/pixelify-sans/files/pixelify-sans-latin-400-normal.woff2'), 'tools/pixel-font.py source');
  for (const f of ['src/ui/fonts/idle-pixel.woff2', 'src/ui/fonts/idle-pixel-bold.woff2']) assert.ok(existsSync(f) && statSync(f).size > 2000, f);
  const sym = 'src/ui/fonts/idle-symbols.woff2';
  assert.ok(existsSync(sym) && statSync(sym).size > 200);
});
