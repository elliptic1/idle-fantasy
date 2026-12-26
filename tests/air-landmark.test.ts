// Landmarks tapped from the airship (the report and the scene: air-landmark-scene.ts): what a tap does.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { offlineWalk } from '../src/bigworld/offline';
import { aloft, DT, far, open, stopsAt, tiles } from './air-landmark-scene';

test('from the airship: a landmark, its name label, and a tap a finger off either all stop there', () => {
  for (const [i, d] of [[0, 30], [1, 45], [2, 45]]) {
    const q = open[i], name = q.name, s = aloft(q, d, 0.3), at = s.seen(), b = s.mark(), l = s.label();
    assert.ok(b, `${name}: a tap box`); assert.ok(l, `${name}: a label`);
    const reset = () => { s.gw.dest = { id: far.id, name: far.name, p: far.p }; };
    for (const [what, x, y] of [['its middle', at.x, at.mid], ['its label', l.x + 4, l.y + 6], ['beside its label', l.x + l.w / 2, l.y - 5], ['beside it', b.x + b.w / 2 + Math.max(b.w / 2, 22) - 1, b.y + b.h / 2]] as const) {
      reset();
      assert.equal(s.tap(x, y), true);
      stopsAt(s, q, `${name}, ${what}`);
    }
  }
});

test('tapped while already setting down somewhere else: it climbs again and lands by the landmark', () => {
  const q = open[0], s = aloft(q, 45), at = s.seen();
  Object.assign(s.W.flight, { phase: 2, alt: 0.8, land: s.W.pos, route: [s.W.pos], checked: true });
  s.tap(at.x, at.mid);
  stopsAt(s, q, 'on the way down');
  for (let f = 0; f < 3000 && s.W.flight; f++) { s.w.update(DT, 0); s.quiet(); }
  assert.ok(tiles(s.gw.airship!.p, q.p) < 60, 'landed by it');
});

test('no way to it: the party explores where it is once the walk\'s time is up, then the trip goes on', () => {
  const q = open[0], s = aloft(q, 45), at = s.seen();
  s.tap(at.x, at.mid);
  for (let f = 0; f < 3000 && s.W.flight; f++) { s.w.update(DT, 0); s.quiet(); }
  s.gw.dest!.stop!.walk = DT / 2;
  s.w.update(DT, 0);
  assert.equal(s.gw.dest?.id, 'airship-stop');
  assert.equal(s.gw.dest?.stop?.walk, undefined);
  assert.equal(s.gw.dest?.stop?.onward.id, far.id);
});

test('the place it flies to anyway, tapped: no stop, and a stop on the way is dropped', () => {
  const q = open[0], s = aloft(q, 45), at = s.seen();
  s.gw.dest = { id: q.id, name: q.name, p: q.p };
  s.tap(at.x, at.mid);
  assert.equal(s.gw.dest?.stop, undefined);
  s.gw.dest = { id: 'airship-stop', name: 'here', p: s.W.pos, stop: { seconds: 45, onward: { id: q.id, name: q.name, p: q.p } } };
  s.tap(at.x, at.mid);
  assert.deepEqual([s.gw.dest?.id, s.gw.dest?.stop], [q.id, undefined]);
});

test('away: the airship lands, the party walks to the landmark and takes the trip up again', () => {
  const q = open[0], s = aloft(q, 45), at = s.seen();
  s.tap(at.x, at.mid);
  const g = JSON.parse(JSON.stringify(s.g)), r = offlineWalk(g, 6 * 3600, 1e12, Infinity, { coarse: true });
  assert.ok(r.passed?.length, 'went by the landmark');
  assert.equal(g.world.dest?.id, far.id);
  assert.ok((r.flights ?? 0) >= 1 || g.world.flight, 'and flew on');
});
