// Todd 2026-12-27: "I just discovered a landmark while in the airship because I passed directly on top of it."
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { aloft, DT, far, open, tiles } from './air-landmark-scene';

const q = open[0];

test(`${q.name}: flying right over it does not discover it`, () => {
  const s = aloft(q, 45), found: string[] = [];
  s.W.events.on('landmark_reached', (e: { id: string }) => found.push(e.id));
  s.W.flight.route = [q.p, far.p]; s.W.flight.checked = true;
  let nearest = Infinity;
  for (let f = 0; f < 30 * 30 && !(nearest < 2 && tiles(s.W.pos, q.p) > 40); f++) {
    s.w.update(DT, 0); s.quiet();
    nearest = Math.min(nearest, tiles(s.W.pos, q.p));
  }
  assert.ok(nearest < 2 && tiles(s.W.pos, q.p) > 40, `passed over it and on: nearest ${nearest.toFixed(1)} tiles`);
  assert.ok(s.W.flight, 'still flying');
  assert.equal(s.W.explorer.known(q.id), false, 'not in the journal');
  assert.deepEqual(found, []);
  assert.deepEqual(s.toasts.filter(t => t.startsWith('Discovered')), []);
});

test(`${q.name}: once on the ground there it is discovered`, () => {
  const s = aloft(q, 45);
  s.W.flight = null; s.gw.flight = undefined;
  s.w.jump(q.p, s.gw.f);
  for (let f = 0; f < 30 * 2 && !s.W.explorer.known(q.id); f++) { s.w.update(DT, 0); s.quiet(); }
  assert.equal(s.W.explorer.known(q.id), true);
});
