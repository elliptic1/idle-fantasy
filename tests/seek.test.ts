// Todd: "when the party leader heads for a treasure chest right next to them, they can't turn tightly
// enough. They orbit the chest in a circle whose radius is too large, miss it and keep circling."
// A kinematic walk with the overworld's turn and pace (seek.ts): every chest is picked up quickly,
// wherever it lies (beside, behind, just out of reach), at any frame rate.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ARRIVE, PICKUP, reached, seek, SPEED, STUCK, TURN_BOOST, TURN_RATE } from '../src/bigworld/seek';

interface Walk { ticks: number; got: boolean; minD: number; via: 'reach' | 'stuck' | null }

/**
 * The party at the origin heading +y; a chest at (side, fwd). Each tick: steer (clamped as world.ts
 * does), turn, step at `pace` x the law's pace. `turnK` scales the turn (a hitch, heavy going).
 */
function walkTo(side: number, fwd: number, dt: number, opts: { pace?: number; turnK?: number; law?: 'new' | 'old'; maxTicks?: number } = {}): Walk {
  const { pace = 1, turnK = 1, law = 'new', maxTicks = Math.round(30 / dt) } = opts;
  let x = 0, y = 0, h = 0, near = 0, minD = Infinity;   // h: heading, radians clockwise from +y
  for (let t = 0; t < maxTicks; t++) {
    const dx = side - x, dy = fwd - y;
    const ls = dx * Math.cos(h) - dy * Math.sin(h), lf = dx * Math.sin(h) + dy * Math.cos(h);
    const d = Math.hypot(ls, lf);
    minD = Math.min(minD, d);
    if (law === 'new' ? reached(ls, lf) : d <= PICKUP) return { ticks: t, got: true, minD, via: 'reach' };
    if (law === 'new' && d < ARRIVE && (near += dt) >= STUCK) return { ticks: t, got: true, minD, via: 'stuck' };
    let steer: number, p: number;
    if (law === 'new') { const s = seek(ls, lf); steer = Math.max(-TURN_BOOST, Math.min(TURN_BOOST, s.turn)); p = s.pace; }
    else { steer = d < 0.3 ? 0 : Math.max(-1, Math.min(1, Math.atan2(ls, lf) * 2)); p = 1; }
    h += steer * TURN_RATE * turnK * dt;
    const step = SPEED * pace * p * dt;
    x += Math.sin(h) * step; y += Math.cos(h) * step;
  }
  return { ticks: maxTicks, got: false, minD, via: null };
}

const SPOTS: [number, number][] = [];
for (let k = 0; k < 48; k++) {
  const a = k / 48 * Math.PI * 2;
  for (const r of [1.02, 1.2, 1.5, 2, 3, 5]) SPOTS.push([Math.sin(a) * r, Math.cos(a) * r]);
}

test('Seek: a chest right beside or behind the party is picked up within a couple of seconds', () => {
  const cases: [string, number, number][] = [['beside right', 1.05, 0], ['beside left', -1.05, 0], ['just behind', 0, -1.1],
    ['behind right', 0.6, -1.0], ['far behind', 0.1, -3], ['diagonal back', -1.4, -1.4]];
  for (const dt of [1 / 60, 0.05]) for (const [name, s, f] of cases) {
    const r = walkTo(s, f, dt);
    assert.ok(r.got && r.via === 'reach', `${name} at dt ${dt}: not reached (closest ${r.minD.toFixed(2)})`);
    assert.ok(r.ticks * dt < 2.5, `${name} at dt ${dt}: took ${(r.ticks * dt).toFixed(2)} s`);
  }
});

test('Seek: no chest anywhere nearby is ever circled (all directions, frame rates, slow turns, slow going)', () => {
  for (const dt of [1 / 60, 1 / 30, 0.05]) for (const turnK of [1, 0.6]) for (const pace of [1, 0.5]) for (const [s, f] of SPOTS) {
    const r = walkTo(s, f, dt, { turnK, pace });
    assert.ok(r.got, `chest at (${s.toFixed(2)}, ${f.toFixed(2)}) dt ${dt} turn x${turnK} pace x${pace}: still circling`);
    assert.equal(r.via, 'reach', `chest at (${s.toFixed(2)}, ${f.toFixed(2)}) dt ${dt} turn x${turnK}: only the watchdog got it`);
    // Turning on the spot plus walking up at the slowest approach pace, with slack.
    assert.ok(r.ticks * dt < 1.6 + Math.hypot(s, f) / (SPEED * pace * 0.3), `chest at (${s.toFixed(2)}, ${f.toFixed(2)}) took ${(r.ticks * dt).toFixed(2)} s`);
  }
});

test('Seek: the old turn law did circle a chest beside the party once the turn slowed (the bug)', () => {
  const r = walkTo(1.05, 0, 1 / 60, { law: 'old', turnK: 0.8 });
  assert.equal(r.got, false, 'the old law reached it: this test no longer shows the bug');
  assert.ok(r.minD > PICKUP);
  const n = walkTo(1.05, 0, 1 / 60, { turnK: 0.8 });
  assert.ok(n.got && n.via === 'reach');
});

test('Seek: far targets keep the usual walk (full pace, usual turn); right beside or behind, a sharp turn', () => {
  const s = seek(0.5, 10);
  assert.equal(s.pace, 1);
  assert.ok(Math.abs(s.turn) <= 1);
  // Behind at the edge of ARRIVE, the party slows rather than stopping dead.
  assert.ok(seek(0, -ARRIVE + 0.01).pace > 0.5);
  // Right beside: slower, and a sharper turn than usual; right behind: turn round on the spot.
  const b = seek(1.2, 0);
  assert.ok(b.pace < 0.8 && b.turn > 1.5);
  const r = seek(0.1, -1.2);
  assert.equal(r.pace, 0);
  assert.ok(Math.abs(r.turn) > 1.5);
});
