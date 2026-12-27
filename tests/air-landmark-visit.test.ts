// Landmarks tapped from the airship (the report and the scene: air-landmark-scene.ts): the whole visit.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { peekStructure } from '../src/bigworld/structures';
import { aloft, DT, far, open, SEED, stopsAt, tiles } from './air-landmark-scene';

for (const q of open) {
  const name = q.name;
  test(`${name}: the airship lands, the party walks to it, finds it, looks round and flies on`, t => {
    const s = aloft(q, 45), at = s.seen();
    assert.equal(s.tap(at.x, at.mid), true);
    stopsAt(s, q, name);
    let landed = -1, found = -1, there = -1, off = -1, f = 0;
    assert.equal(s.w.travelDest?.id, q.id, 'the banner names it on the way');
    for (; f < 30 * 300 && off < 0; f++) {
      s.w.update(DT, 0); s.quiet();
      if (landed < 0 && !s.W.flight) landed = f * DT;
      if (found < 0 && s.W.explorer.known(q.id)) found = f * DT;
      if (there < 0 && s.gw.dest?.id === 'airship-stop') { there = f * DT; assert.ok(tiles(s.W.pos, q.p) < peekStructure(SEED, q.id)!.R + 8, `at its foot: ${tiles(s.W.pos, q.p).toFixed(1)} tiles`); }
      // Todd 2026-12-27: "at the top of the screen it still said the Singing Pillar under one minute", already found.
      if (there >= 0 && s.gw.dest?.id === 'airship-stop') assert.equal(s.w.travelDest, null, 'no banner to a place already reached');
      if (landed >= 0 && s.W.flight) off = f * DT;
    }
    t.diagnostic(`landed ${landed.toFixed(0)} s, found ${found.toFixed(0)} s, there ${there.toFixed(0)} s, off again ${off.toFixed(0)} s`);
    assert.ok(landed >= 0 && found > landed && there >= landed, 'landed, then found on foot');
    assert.ok(off - there >= 44, 'time to look round');
    assert.equal(s.gw.dest?.id, far.id, 'on to where it was going');
  });
}

