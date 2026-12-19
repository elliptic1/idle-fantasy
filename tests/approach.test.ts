// Todd 2026-12-16: time away stops ~30 s of walking short of each stop, so the arrival plays live.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import { planet } from '../src/bigworld/gen';
import { freshWorld } from '../src/bigworld/migrate';
import { APPROACH_SECS, offlineWalk } from '../src/bigworld/offline';
import { forecast } from '../src/notify/forecast';
import { SPEED } from '../src/bigworld/seek';
import { angle, RADIUS, tangent, walk } from '../src/bigworld/sphere';
import { storyRoute } from '../src/bigworld/story-route';

for (const [label, start, coarse] of [['long road (coarse walk)', 3000, true], ['last mile (tile by tile)', 150, false]] as const) {
  test(`approach: ${label} waits outside the door instead of reaching it`, () => {
    const seed = 7, leg = storyRoute(seed)[4];
    const g = E.newGame(0, seed);
    g.world = freshWorld(seed);
    g.heroes.forEach(h => h.level = 45);
    g.gear.forEach(r => { r.tier = 6; });
    const p = walk(leg.site.p, tangent(leg.site.p, planet(seed).spawn), -start).p;
    g.world.p = p; g.world.f = tangent(p, leg.site.p);
    g.world.dest = { id: leg.site.id, name: leg.site.name, p: leg.site.p, story: true,
      then: [{ id: 'next', name: 'Next stop', p: planet(seed).spawn, hold: true }] };
    assert.equal(APPROACH_SECS, 30);
    const events = forecast(g, 1e12);
    assert.deepEqual(events.map(e => [e.kind, e.place]), [['arrive', leg.site.name]]);
    assert.ok(events[0].at < 1e12 + 3600_000);
    const before = structuredClone(g.world.dest);
    const final = structuredClone(g);
    final.world!.dest = { id: leg.site.id, name: leg.site.name, p: leg.site.p, story: true, hold: true };
    const last = offlineWalk(final, 2 * 86400, 1e12, Infinity, { coarse, approach: true });
    assert.ok(last.approachAfter !== undefined && !last.arrived);
    const r = offlineWalk(g, 2 * 86400, 1e12, Infinity, { coarse, approach: true });
    assert.deepEqual(g.world.dest, before);
    assert.equal(r.passed, undefined);
    assert.deepEqual(g.world.reached ?? [], []);
    const left = angle(g.world.p, leg.site.p) * RADIUS;
    assert.equal(r.arrived, undefined, 'not reached while away');
    assert.equal(g.world.dest?.id, leg.site.id, 'still the destination: live play walks in');
    assert.ok(left > APPROACH_SECS * SPEED * 0.6 && left < 200, `waits ${left.toFixed(0)} tiles out`);
    assert.ok(r.journal?.some(j => /in sight/.test(j.text)));
    assert.deepEqual(forecast(g, 1e12), [], 'no repeat alert on resume');
    // Gone again before walking in: it stays where it waits (no second note).
    const again = offlineWalk(g, 3600, 1e12 + 2 * 86400_000, Infinity, { coarse, approach: true });
    assert.ok(Math.abs(angle(g.world.p, leg.site.p) * RADIUS - left) < 1);
    assert.ok(!again.journal?.some(j => /in sight/.test(j.text)));
  });
}
