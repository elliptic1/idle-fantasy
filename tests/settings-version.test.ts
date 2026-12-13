// Settings shows the real installed version (Todd 2026-12-12: no update section, footer said "v1.0").
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');

test('the Settings footer uses the real version, not a hardcoded v1.0', () => {
  assert.ok(!main.includes('Idle Fantasy v1.0'));
  assert.match(main, /'Idle Fantasy ' \+ appVersionLabel \+ ' · free to play/);
  assert.match(main, /appVersionLabel = 'v' \+ i\.version \+ ' \(build ' \+ i\.build \+ '\)'/);
});

test('on Android the version line and update check sit at the top of Settings, before the toggles', () => {
  const at = main.indexOf('if (native) body.append(...updateRows());');
  assert.ok(at > 0);
  assert.ok(at < main.indexOf("toggle(() => game.muted ? 'Sound: off'"));
});
