// Todd 2026-12-15: "I want there to be a ton of individual people across the world, and they should all
// have unique things to say."
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { firstName, folkLine } from '../src/bigworld/folk-lines';
import { NPC_KINDS } from '../src/bigworld/fieldtap';

const ctx = { area: 'Sunpetal Downs', home: 'The Old Oak', town: { name: 'Amberfall', dir: 'north' }, dest: 'Brookmere', rare: 'Golden Jelly' };

test('a thousand people open with a thousand different stories', () => {
  const first = new Set<string>(), all = new Set<string>();
  for (let n = 0; n < 1000; n++) {
    // As in the world: two or so neighbours by each place, everyone with their own name.
    const kind = NPC_KINDS[n % NPC_KINDS.length].kind, me = firstName(n * 7919), here = { ...ctx, home: `The Stone of ${n >> 1}` };
    first.add(folkLine(7, n, kind, me, here, 0));
    for (const v of [0, 1, 3]) all.add(folkLine(7, n, kind, me, here, v));   // (chat 2 may be local news, shared by design)
  }
  assert.ok(first.size >= 990, `${first.size} distinct first lines`);
  assert.ok(all.size >= 2800, `${all.size} distinct stories over three chats each`);
});

test('a person keeps their stories, and tells a new one each chat', () => {
  for (let n = 0; n < 50; n++) {
    assert.equal(folkLine(3, n, 'farmer', 'Bo', ctx, 1), folkLine(3, n, 'farmer', 'Bo', ctx, 1));
    assert.notEqual(folkLine(3, n, 'farmer', 'Bo', ctx, 0), folkLine(3, n, 'farmer', 'Bo', ctx, 1));
  }
});

test('every line reads: no unfilled slots, no missing places', () => {
  const bare = { area: 'Briarwood' };
  for (let n = 0; n < 400; n++) for (let v = 0; v < 5; v++) for (const c of [ctx, bare]) {
    const s = folkLine(11, n, NPC_KINDS[n % 6].kind, 'Wren', c, v);
    assert.ok(s.length > 10 && !/\{|\}|undefined/.test(s), s);
    if (c === bare) assert.ok(!/Old Oak|Amberfall|Brookmere|Golden Jelly/.test(s), s);
  }
});
