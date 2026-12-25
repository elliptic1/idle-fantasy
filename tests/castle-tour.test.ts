// Castle visits in the game itself, headless: every castle of several seeds is visited again and again until
// nothing is left (castle-life.ts events and mysteries, castle-gen.ts castleTour, world.ts applying them).
// No visit stalls, every visit ends within its time, every room is toured in the end, what pays once pays once.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import type { Floor } from '../src/bigworld/interior';
import type { TownRec } from '../src/bigworld/town-life';
import { featureSeen, roomSeen, solvedCount, type KeepVisit } from '../src/bigworld/castle-life';
import { chestTaken, spotFound, type InteriorProgress } from '../src/bigworld/explore';
import { castles } from './castle-fixture';

const noop = () => {};
const fakeCtx: unknown = new Proxy({}, {
  get: (_t, k) => k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }) : k === 'measureText' ? () => ({ width: 10 }) : noop,
  set: () => true,
});
const g0 = globalThis as unknown as { document?: unknown };
g0.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => fakeCtx }) };
(globalThis as unknown as { ImageData?: unknown }).ImageData ??= class { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} };
const { World } = await import('../src/world');
const toasts: { title: string; detail?: string }[] = [];
const signals = new Proxy({}, { get: (_t, k) => k === 'toast' ? (n: { title: string; detail?: string }) => toasts.push(n) : noop }) as never;

const DT = 1 / 20;
type Rec = TownRec & InteriorProgress & { xr?: 1 };
interface Seen { t: number; cap: number; stops: number; kinds: string[]; floor: Floor; keep: KeepVisit; stuck: number; bubbles: number }

function setup(seed: number) {
  const g = E.newGame(0, seed);
  for (const h of g.heroes) h.level = 30;
  const w = new World({ getContext: () => fakeCtx } as never, g, signals);
  return { g, w, W: w as unknown as Record<string, any> };
}
/** One whole visit, left alone (or tapping about). `stuck`: the longest the party stood on one stop. */
function visit(w: InstanceType<typeof World>, W: Record<string, any>, c: { id: string; name: string; region: number }, tapEvery = 0): Seen {
  assert.ok(W.enterInterior({ id: c.id, kind: 'castle', name: c.name, region: c.region, p: w.pos }), `entered ${c.name}`);
  const s = W.inside, floor: Floor = s.map, keep: KeepVisit = s.life.keep, cap: number = s.visitMax, stops = floor.stops.length;
  const kinds: string[] = [];
  let t = 0, last = -1, since = 0, stuck = 0, bubbles = 0, hadBubble = false;
  while (W.inside && t < 420) {
    w.update(DT, 0);
    t += DT;
    if (W.battle) W.battle = null;
    if (!W.inside) break;
    if (W.inside.stop !== last) { last = W.inside.stop; since = t; kinds.push(floor.stops[last]?.kind ?? '?'); }
    stuck = Math.max(stuck, t - since);
    if (!!W.inside.bubble !== hadBubble) { hadBubble = !hadBubble; if (hadBubble) bubbles++; }
    if (tapEvery && Math.round(t / DT) % tapEvery === 0) w.tap(20 + (t * 37) % 140, 60 + (t * 53) % 180);
  }
  return { t, cap, stops, kinds, floor, keep, stuck, bubbles };
}

// Every castle of one world, and the first ten of another (about ten visits each; the pure tour test in
// castle-life.test.ts plans the visits of every castle of three seeds).
for (const [seed, most] of [[4242, 99], [7, 10]]) {
  test(`in game, seed ${seed}: every castle, visit after visit: no stall, on time, everything toured, each reward once`, () => {
    const { g, w, W } = setup(seed);
    const all = castles(seed, most);
    assert.ok(all.length >= 5, `castles (${all.length})`);
    let visitsAll = 0, longest = 0, mysteriesAll = 0;
    const styles = new Set<string>();
    for (const c of all) {
      const rec = () => (g.world!.interiors?.[c.id] ?? {}) as Rec;
      const solvedToasts = () => toasts.filter(x => x.title.startsWith('Mystery solved') && x.detail?.includes(`in ${c.name})`)).length;
      const toasts0 = solvedToasts();
      let f: Floor | null = null, ms: KeepVisit['mysteries'] = [];
      let visits = 0, done = false;
      const toured = new Set<number>();
      for (; visits < 16 && !done; visits++) {
        g.world!.townDay = undefined;   // (a new day each visit: the day's town budget is not what is tested here)
        const before = rec()?.my?.slice() ?? [];
        const tapping = visits === 1;   // (the second visit, the player taps about: the party goes where it is sent, and the failsafe sees it out)
        const r = visit(w, W, c, tapping ? 9 : 0);
        f = r.floor; ms = r.keep.mysteries;
        assert.equal(W.inside, null, `${c.name}: visit ${visits} ended (${r.t.toFixed(0)} s)`);
        // On time: the planned time (never past four minutes), a farewell at the gate, and no failsafe needed.
        assert.ok(r.cap <= 240, `${c.name}: planned for ${r.cap} s`);
        assert.ok(r.t <= r.cap + 50, `${c.name}: visit ${visits} within the failsafe (${r.t.toFixed(0)} s of ${r.cap})`);
        assert.ok(r.t >= 35, `${c.name}: not a dash in and out (${r.t.toFixed(0)} s)`);
        assert.equal(r.kinds[0], 'ruler');
        if (!tapping) {
          assert.ok(r.t <= r.cap + 20 && r.t <= 250, `${c.name}: visit ${visits} took ${r.t.toFixed(0)} s of ${r.cap}`);
          assert.ok(r.stuck < 45, `${c.name}: never stood ${r.stuck.toFixed(0)} s on one stop`);
          // A small adventure: the ruler first, the gate last, things said all the way.
          assert.equal(r.kinds[r.kinds.length - 1], 'exit');
          assert.ok(r.bubbles >= 5, `${c.name}: things happen (${r.bubbles} bubbles)`);
          longest = Math.max(longest, r.t);
        }
        for (const s of r.floor.stops) if (s.kind === 'area' && s.room !== undefined) toured.add(s.room);
        // A mystery only ever moves forward, a step at a time per place.
        const my = rec().my ?? [];
        for (let k = 0; k < ms.length; k++) assert.ok((my[k] ?? 0) >= (before[k] ?? 0) && (my[k] ?? 0) <= ms[k].steps.length, 'mystery steps in range');
        done = !!rec().xr && solvedCount(ms, my) === ms.length && r.floor.chests.every((_, i) => chestTaken(rec(), i))
          && (r.floor.features ?? []).every((_, i) => featureSeen(rec(), i))
          && r.floor.spots!.every(sp => sp.room === undefined || roomSeen(rec(), sp.room));   // (every room stopped in, not only walked past)
      }
      assert.ok(done, `${c.name}: finished within ${visits} visits (rooms ${f!.spots!.filter((_, i) => spotFound(rec(), i)).length}/${f!.spots!.length}, toured ${f!.spots!.filter(sp => roomSeen(rec(), sp.room!)).length}, features ${(f!.features ?? []).filter((_, i) => featureSeen(rec(), i)).length}/${f!.features?.length}, mysteries ${solvedCount(ms, rec().my)}/${ms.length})`);
      assert.ok(visits >= 2, `${c.name}: more than one visit's worth`);
      // Everything reachable was reached: every room toured (its arrival played), every chest, every secret door.
      for (let k = 0; k < f!.rooms!.length; k++) if (f!.spots!.some(sp => sp.room === k)) assert.ok(toured.has(k) || f!.rooms![k].kind === 'throne' || f!.rooms![k].kind === 'treasury', `${c.name}: ${f!.rooms![k].name} toured`);
      assert.equal(rec().cx, (1 << f!.keep!.secrets.length) - 1, `${c.name}: every secret door found`);
      assert.ok(ms.length >= 2 && ms.length <= 4);
      assert.equal(solvedToasts() - toasts0, ms.length, `${c.name}: each mystery announced once`);
      mysteriesAll += ms.length; styles.add(f!.keep!.style);
      // Finished: more visits pay nothing more (a stranger again, so the royal chest stays shut), and change nothing.
      rec().rep = 0;
      const gold = g.gold, chests = g.chests, save = JSON.stringify(rec());
      for (let v = 0; v < 2; v++) {
        const r = visit(w, W, c);
        assert.equal(W.inside, null);
        assert.ok(r.t <= 150, `${c.name}: a stroll (${r.t.toFixed(0)} s)`);
      }
      assert.equal(g.gold, gold, `${c.name}: no more gold from a finished keep`);
      assert.equal(g.chests, chests);
      assert.deepEqual({ ...rec(), rep: 0, at: 0, v: 0 }, { ...JSON.parse(save), rep: 0, at: 0, v: 0 }, 'nothing more to mark');
      assert.equal(solvedToasts() - toasts0, ms.length, 'no mystery solved twice');
      visitsAll += visits;
    }
    console.log(`seed ${seed}: ${all.length} castles, ${visitsAll} visits to finish them (${(visitsAll / all.length).toFixed(1)} each), ${mysteriesAll} mysteries, longest visit ${longest.toFixed(0)} s, styles ${[...styles]}`);
  });
}

test('in game: an old save (no castle-life fields, or damaged ones) loads, and its visits run', () => {
  const { g } = setup(4242);
  const c = castles(4242)[2];
  for (const junk of [{}, { my: 'x', fw: { a: 1 } }, { my: [-4, 99, NaN, 'q', 1.5], fw: [1e12, -1, null] }]) {
    const old = JSON.parse(JSON.stringify(g));
    old.world.interiors = { [c.id]: { f: 0, c: [], rep: 2, ...JSON.parse(JSON.stringify(junk)) } };
    const w = new World({ getContext: () => fakeCtx } as never, old, signals), W = w as unknown as Record<string, any>;
    const r = visit(w, W, c);
    assert.equal(W.inside, null, `a visit ended (${r.t.toFixed(0)} s)`);
    const rec = old.world.interiors[c.id] as Rec;
    for (const v of rec.my ?? []) assert.ok(Number.isInteger(v) && v >= 0 && v <= 8, `steps cleaned (${JSON.stringify(rec.my)})`);
    for (const v of rec.fw ?? []) assert.ok(Number.isInteger(v) && v >= 0 && v < 2 ** 30, `features cleaned (${JSON.stringify(rec.fw)})`);
    const r2 = visit(w, W, c, 11);
    assert.equal(W.inside, null, `and another, tapping (${r2.t.toFixed(0)} s)`);
  }
});
