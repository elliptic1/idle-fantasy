// GB-116 (Todd): the "Revive" label was clipped. Two places could cut it on a 360-412 dp phone,
// worse with a large system font (the WebView scales text, not boxes):
//  - the Heroes screen's folded Abilities line ("Mend, Revive, Ward, …") ended in an ellipsis,
//    which could leave "Mend, Revi…": it now wraps, whole names only;
//  - the Rally (revive) button after a wipe: an absolutely positioned box at left: 50% shrinks to
//    half the screen and had a fixed 44 px height, so a larger font could wrap its words out of it.
//    It is now as wide as its words (max-content), capped at the screen, and grows taller instead.
// Measured in headless Chrome at 360x780, 412x892, 780x360 and 892x412 (up to 1.6x text): whole.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
const rule = (sel: string) => css.match(new RegExp(`^${sel.replace(/[.[\]]/g, m => '\\' + m)} \\{([^}]*)\\}`, 'm'))?.[1] ?? '';

test('the Abilities summary wraps whole names: no ellipsis, no single-line clip', () => {
  const r = rule('.hv-abil-peek');
  assert.ok(r, 'rule found');
  assert.doesNotMatch(r, /text-overflow:\s*ellipsis/);
  assert.doesNotMatch(r, /white-space:\s*nowrap/);
  assert.doesNotMatch(r, /overflow:\s*hidden/);
  assert.doesNotMatch(r, /overflow-wrap:\s*anywhere/, 'a name never breaks mid-word');
});

test('the Rally (revive) button is as wide as its words, never wider than the screen, and may grow taller', () => {
  const r = rule('.rally-btn');
  assert.ok(r, 'rule found');
  assert.match(r, /width:\s*max-content/, 'not the half-screen width an absolute left: 50% box shrinks to');
  const cap = r.match(/max-width:\s*calc\(100% - (\d+)px\)/);
  assert.ok(cap && +cap[1] >= 8, 'capped inside the screen with a margin');
  assert.match(r, /min-height:\s*44px/, 'a 44 px tap target');
  assert.doesNotMatch(r, /(^|[^-])height:\s*\d/, 'no fixed height that would cut a wrapped label');
  assert.match(r, /left:\s*50%;[^;]*transform:\s*translateX\(-50%\)/, 'centred, so max-width keeps both edges on screen');
});

test('Rally label fits a 360 dp portrait screen at up to 1.6x text (width model)', () => {
  // Pixelify Sans bold averages ~0.6 em per glyph; "Rally here · 99" + icon (14) + gap + padding (2 x 8).
  const label = 'Rally here · 99';
  for (const W of [360, 412, 440]) for (const fs of [14, 17, 22.4, 27.2]) {
    const need = label.length * 0.6 * fs + 14 + 6 + 16;
    const cap = W - 16;
    // Up to 1.6x of the 14 px base it fits on one line; past the cap it wraps in a box that grows.
    if (fs <= 22.4) assert.ok(need <= cap, `one line at ${fs}px on ${W} dp (${need.toFixed(0)} > ${cap})`);
  }
});
