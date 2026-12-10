// Hero screen reveal (Todd: the hero changed off screen after Job level up). src/ui/heroReveal.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { REVEAL, revealFor, revealFrame, sparkAt, sparkBurst, type HeroSnap } from '../src/ui/heroReveal';

const base: HeroSnap = { level: 18, job: 0, jl: 3, adult: false };

test('reveal: names what changed (job beats job level beats level), nothing on first sight', () => {
  assert.equal(revealFor(undefined, base, 'Warrior'), null);
  assert.equal(revealFor(base, { ...base }, 'Warrior'), null);
  assert.deepEqual(revealFor(base, { ...base, level: 19 }, 'Warrior'), { kind: 'level', text: 'Lv 19!' });
  assert.deepEqual(revealFor(base, { ...base, jl: 4 }, 'Warrior'), { kind: 'jl', text: 'Job Lv 4!' });
  assert.deepEqual(revealFor(base, { ...base, job: 5, jl: 1 }, 'Thief'), { kind: 'job', text: 'Thief!' });
  assert.equal(revealFor(base, { ...base, adult: true }, 'Knight')!.kind, 'adult');
});

test('reveal timeline: flash, then the swap with a hop, then sparkles, then the words', () => {
  const at = (t: number) => revealFrame(t);
  assert.equal(at(0).swapped, false);
  assert.ok(at(REVEAL.swap - 20).flash > 0.8 && !at(REVEAL.swap - 20).swapped, 'whitens before the swap');
  assert.ok(at(REVEAL.swap).swapped);
  assert.ok(at(REVEAL.swap + REVEAL.hop / 2).hop > 0, 'hops after the swap');
  assert.equal(at(REVEAL.swap + REVEAL.hop + 10).hop, 0);
  assert.ok(at(REVEAL.swap).sparkT < 0 && at(REVEAL.swap + REVEAL.sparkAt + 1).sparkT > 0, 'sparkles after the swap');
  assert.ok(!at(REVEAL.swap + REVEAL.textAt - 1).text && at(REVEAL.swap + REVEAL.textAt + 1).text, 'words last');
  assert.ok(REVEAL.sparkAt < REVEAL.textAt);
  let t = 0; while (!revealFrame(t).done) t += 16;
  assert.ok(t < 3000, `ends (${t} ms)`);
});

test('reveal, reduced motion: instant swap, no hop or sparkles, a fading highlight', () => {
  for (let t = 0; t < 2000; t += 50) {
    const f = revealFrame(t, true);
    assert.ok(f.swapped); assert.equal(f.hop, 0); assert.ok(f.sparkT < 0);
  }
  assert.ok(revealFrame(0, true).flash > 0 && revealFrame(REVEAL.calmLife, true).flash === 0);
  assert.ok(revealFrame(100, true).text);
});

test('sparkles: deterministic burst that spreads out and fades', () => {
  const a = sparkBurst(20, 40, 60, ['#fff'], 7), b = sparkBurst(20, 40, 60, ['#fff'], 7);
  assert.deepEqual(a, b);
  assert.equal(a.length, 20);
  for (const p of a) {
    const q0 = sparkAt(p, p.delay + 10), q1 = sparkAt(p, p.delay + 500);
    assert.ok(q0 && q1 && q1.a < q0.a);
    assert.ok(Math.hypot(q1.x, q1.y) > Math.hypot(p.x, p.y) * 0.5);
    assert.equal(sparkAt(p, REVEAL.sparkLife + 1), null);
  }
});
