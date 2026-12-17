// The lands of the world each have a walking theme (Todd 2026-12-17): it takes turns with the biome's
// tune a whole loop each, the Last Dark plays only its own, and fights play the version of what was on.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Director, DEFAULT_CONTEXT, type MusicContext } from '../src/music/director.ts';
import { landFor } from '../src/bigworld/music-context.ts';
import { THEMES } from '../src/music/themes/index.ts';
import { compileTheme } from '../src/music/compose.ts';

const walk = (o: Partial<MusicContext> = {}): MusicContext => ({ ...DEFAULT_CONTEXT, scene: 'world', area: 'meadow', land: 'homeland', ...o });
/** Run the director at 20 Hz for `secs`; the theme playing at the end. */
function run(d: Director, c: MusicContext, from: number, secs: number) {
  let theme = '';
  for (let t = from; t <= from + secs; t += 0.05) theme = d.update(c, t).theme;
  return theme;
}

test('lands by monster level, darker the farther from home; islands are the Sunlit Isles', () => {
  assert.equal(landFor(1, false), 'homeland');
  assert.equal(landFor(10, false), 'homeland');
  assert.equal(landFor(11, false), 'wildmarch');
  assert.equal(landFor(25, false), 'oldkingdoms');
  assert.equal(landFor(40, false), 'fallen');
  assert.equal(landFor(50, false), 'strange');
  assert.equal(landFor(55, false), 'lastdark');
  assert.equal(landFor(60, false), 'lastdark');
  assert.equal(landFor(30, true), 'isles');
  assert.equal(landFor(58, true), 'lastdark', 'the Last Dark stays dark, island or not');
});

test('modes: Lydian isles, Mixolydian, Dorian, Aeolian, Phrygian, Locrian at the end', () => {
  assert.deepEqual(['isles', 'homeland', 'wildmarch', 'oldkingdoms', 'fallen', 'strange', 'lastdark'].map(id => THEMES[id as 'isles'].mode),
    ['lydian', 'ionian', 'mixolydian', 'dorian', 'aeolian', 'phrygian', 'locrian']);
});

test('the land theme and the biome theme take turns, one whole loop each', () => {
  const d = new Director(() => 10);
  const c = walk();
  assert.equal(d.update(c, 0).theme, 'homeland', 'a new land announces itself');
  assert.equal(run(d, c, 0, 9), 'homeland');
  assert.equal(run(d, c, 9, 4), 'meadow', 'after its loop the biome tune comes back');
  assert.equal(run(d, c, 13, 8), 'meadow');
  assert.equal(run(d, c, 21, 5), 'homeland');
});

test('fights pause the count and play the battle version of what was on', () => {
  const d = new Director(() => 10);
  run(d, walk(), 0, 6);
  assert.equal(d.update(walk({ inBattle: true }), 6.1).theme, 'homelandBattle');
  run(d, walk({ inBattle: true }), 6.1, 30);
  assert.equal(run(d, walk(), 36.2, 7.5), 'homeland', 'after the battle hold, the four seconds left of its loop');
  assert.equal(run(d, walk(), 43.8, 3.5), 'meadow');
});

test('the Last Dark plays only its own theme; without loop lengths nothing rotates', () => {
  const d = new Director(() => 10);
  assert.equal(run(d, walk({ land: 'lastdark', area: 'veil' }), 0, 60), 'lastdark');
  const plain = new Director();
  assert.equal(run(plain, walk(), 0, 400), 'homeland');
  assert.equal(run(new Director(() => 10), walk({ land: null }), 0, 60), 'meadow', 'no land: the biome tune as before');
});

test('each land tune loops two and a half to three minutes', () => {
  for (const id of ['homeland', 'wildmarch', 'oldkingdoms', 'fallen', 'strange', 'lastdark', 'isles'] as const) {
    const s = compileTheme(THEMES[id]);
    const secs = s.totalSteps * s.stepSec;
    assert.ok(secs >= 135 && secs <= 180, `${id}: ${secs.toFixed(0)} s`);
  }
});
