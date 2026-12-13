// Threat labels and level bands (Todd, 2026-12-10, World Map places list): "with the party at Lv 16,
// places up to Lv 27 are 'easy' and a Lv 35 place is 'Fair' while saying 'Dangerous: Lv 49 monsters
// on the way'. Do we have to have so many levels?" Threat is now relative to the party's level and
// takes the worse of the place and the way there; places and route monsters show banded levels.
import test from 'node:test';
import assert from 'node:assert/strict';
import { displayLevel, levelOf, planet, danger, DANGER_MAX } from '../src/bigworld/gen';
import { DANGER_COLOR, DANGER_LABEL, dangerTier, threatTier } from '../src/bigworld/glyphs';
import { placeThreat } from '../src/bigworld/atlas';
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

test('the card header is the place\'s own monster level (no banding, no "worse of the way")', () => {
  const power = at(16);
  const t = placeThreat(at(35), power);
  assert.equal(t.level, 35);
  assert.equal(t.label, 'Deadly');
  assert.equal(placeThreat(at(17), power).level, 17, 'Lv 17 shows as Lv 17');
  assert.equal(placeThreat(at(17), power).label, 'Fair', 'Lv 17 against a Lv 16 party: +1');
  assert.equal(placeThreat(at(15), power).label, 'Easy');
  assert.equal(placeThreat(at(20), power).label, 'Fair', 'Lv 20: +4');
  assert.equal(placeThreat(at(21), power).label, 'Hard', 'Lv 21: +5');
});

test('levels are whole rings 1..60 (distance levels, 2026-12-12), not bands of 5', () => {
  assert.equal(displayLevel(DANGER_MAX), 60, 'the antipode shows Lv 60');
  assert.equal(displayLevel(0), 1);
  assert.deepEqual([1, 2, 3, 16, 27, 49, 60].map(lv => displayLevel(at(lv))), [1, 2, 3, 16, 27, 49, 60]);
  assert.equal(displayLevel(at(70)), 60, 'capped at 60');
  // A whole planet's places use a wide spread of distinct numbers, every one of them the ring level.
  for (const seed of [7, 1337]) {
    const pl = planet(seed);
    const shown = new Set(placesOf(seed).map(q => displayLevel(danger(seed, q.p, pl.spawn))));
    assert.ok(shown.size > 25, shown.size + ' distinct place levels');
  }
});
