// Threat labels and level bands (Todd, 2026-12-10, World Map places list): "with the party at Lv 16,
// places up to Lv 27 are 'easy' and a Lv 35 place is 'Fair' while saying 'Dangerous: Lv 49 monsters
// on the way'. Do we have to have so many levels?" Threat is now relative to the party's level and
// takes the worse of the place and the way there; places and route monsters show banded levels.
import test from 'node:test';
import assert from 'node:assert/strict';
import { bandLevel, displayLevel, LEVEL_SHOWN_MAX, levelOf, planet, danger, DANGER_MAX } from '../src/bigworld/gen';
import { DANGER_COLOR, DANGER_LABEL, dangerTier, threatTier } from '../src/bigworld/glyphs';
import { dangerWarning, placeThreat } from '../src/bigworld/atlas';
import { placesOf } from '../src/bigworld/places';

// Invert levelOf: the danger / power value whose level is `lv`.
const at = (lv: number) => { let lo = 0, hi = 12; for (let k = 0; k < 60; k++) { const m = (lo + hi) / 2; if (levelOf(m) < lv) lo = m; else hi = m; } return hi; };

test('tiers: Easy at or below the party, Fair to +4, Hard +5..+10, Deadly beyond; one colour each', () => {
  assert.deepEqual([0, -7, 1, 4, 5, 10, 11, 30].map(d => DANGER_LABEL[threatTier(20 + d, 20)]), ['Easy', 'Easy', 'Fair', 'Fair', 'Hard', 'Hard', 'Deadly', 'Deadly']);
  assert.equal(DANGER_LABEL.length, DANGER_COLOR.length);
  assert.equal(new Set(DANGER_COLOR).size, DANGER_COLOR.length);
});

test("Todd's case: a Lv 16 party sees Lv 25+ places as Hard or worse, never Easy", () => {
  const power = at(16);
  assert.equal(levelOf(power), 16);
  for (const lv of [25, 27]) assert.ok(dangerTier(at(lv), power) >= 2, `Lv ${lv}`);
  assert.equal(DANGER_LABEL[dangerTier(at(35), power)], 'Deadly');
  assert.equal(DANGER_LABEL[dangerTier(at(15), power)], 'Easy');
  assert.equal(DANGER_LABEL[dangerTier(at(18), power)], 'Fair');
});

test('the card header agrees with the route warning (the worse of place and way)', () => {
  const power = at(16);
  const t = placeThreat(at(35), at(49), power);
  assert.equal(t.level, 35);
  assert.equal(t.way, 50, 'route monsters are banded too (49 -> 50)');
  assert.equal(t.label, 'Deadly');
  const warn = dangerWarning(at(49), power, displayLevel)!;
  assert.match(warn, /^Deadly: Lv 50 monsters on the way/);
  // An easy place behind a hard pass reads Hard, like its warning.
  const pass = placeThreat(at(15), at(25), power);
  assert.equal(pass.label, 'Hard');
  assert.match(dangerWarning(at(25), power, displayLevel)!, /^Hard: Lv 25/);
  // A safe way: no warning, and the header is the place's own tier.
  assert.equal(dangerWarning(at(17), power, displayLevel), null);
  assert.equal(placeThreat(at(17), at(17), power).label, 'Easy', 'Lv 17 shows as Lv 15');
  assert.equal(placeThreat(at(19), at(19), power).label, 'Fair', 'Lv 19 shows as Lv 20: +4');
});

test('levels come in bands of 5 (Lv 1-4 at home), capped at 60', () => {
  for (const lv of [1, 2, 3, 4]) assert.equal(bandLevel(lv), lv);
  assert.equal(bandLevel(16), 15);
  assert.equal(bandLevel(27), 25);
  assert.equal(bandLevel(49), 50);
  assert.equal(bandLevel(70), LEVEL_SHOWN_MAX);
  assert.equal(displayLevel(DANGER_MAX), 60, 'the antipode shows Lv 60');
  // A whole planet's places use only a handful of distinct numbers.
  for (const seed of [7, 1337]) {
    const pl = planet(seed);
    const shown = new Set(placesOf(seed).map(q => displayLevel(danger(seed, q.p, pl.spawn))));
    for (const lv of shown) assert.ok(lv < 5 || lv % 5 === 0, `Lv ${lv}`);
    assert.ok(shown.size <= 16, `${shown.size} distinct place levels`);
  }
});
