// The story's road round the globe (Todd 2026-12-22: "Make sure all the quest locations are spread around
// the globe so at the end of the game I've been everywhere. Design a path that starts at the top and ends
// at the bottom and covers the whole globe").
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import { armoriesOf, storyArmories } from '../src/bigworld/armories';
import { EventBus } from '../src/bigworld/events';
import { coarseElevation, danger, planet, randomUnit } from '../src/bigworld/gen';
import { freshWorld } from '../src/bigworld/migrate';
import { ihash } from '../src/bigworld/noise';
import { placeById, placesOf, STARFORGE_ID, STORY_TURNS, storyPath } from '../src/bigworld/places';
import { angle, norm, RADIUS, tangent, walk, type V3 } from '../src/bigworld/sphere';
import { FORGE_REV } from '../src/bigworld/starforge-interior';
import { FORGE_TOWNS_MIN, FORGE_TOWNS_R, forgeTowns, legStops, storyRoute, straightRoute, wayRound } from '../src/bigworld/story-route';
import type { QuestWorld, StoryDest } from '../src/quests/adapter';
import { QuestSystem } from '../src/quests/engine';
import { MAIN } from '../src/quests/story';
import { STORY_ROAD, STORY_SPINE, type Objective, type Quest } from '../src/quests/types';

const DEG = Math.PI / 180, SEEDS = [7, 1337, 42, 99, 4242];

test('the path runs from home to the far side, winding round the globe, ever farther from home', () => {
  for (const seed of SEEDS) {
    const home = planet(seed).spawn;
    assert.ok(angle(storyPath(seed, 0), home) < 1e-6 && Math.abs(angle(storyPath(seed, 1), home) - Math.PI) < 1e-6);
    let round = 0;
    for (let k = 1; k <= 400; k++) {
      const a = storyPath(seed, (k - 1) / 400), b = storyPath(seed, k / 400);
      assert.ok(wayRound(seed, b) > wayRound(seed, a));
      if (k > 1 && k < 400) round += angle(tangent(home, a), tangent(home, b));
    }
    assert.ok(Math.abs(round / (2 * Math.PI) - STORY_TURNS) < 0.05, `winds ${(round / (2 * Math.PI)).toFixed(2)} times round`);
  }
});

test('the quests\' stops cover the globe: no land is far from the road, which was not so on the straight one', () => {
  for (const seed of SEEDS) {
    const pl = planet(seed), land: V3[] = [];
    for (let k = 0; land.length < 800; k++) { const p = randomUnit(ihash(1, k, 1), ihash(1, k, 2)); if (coarseElevation(seed, p) > pl.seaLevel + 0.01) land.push(p); }
    const cover = (stops: V3[]) => {
      const road: V3[] = [];
      stops.forEach((b, i) => { const a = i ? stops[i - 1] : pl.spawn; for (let k = 0; k <= 12; k++) road.push(norm([0, 1, 2].map(j => a[j] * (1 - k / 12) + b[j] * k / 12) as V3)); });
      const d = land.map(p => Math.min(...road.map(q => angle(p, q))) / DEG).sort((a, b) => a - b);
      return { median: d[400], worst: d[799] };
    };
    const route = storyRoute(seed), now = cover(route.flatMap(legStops).map(q => q.p)), was = cover(straightRoute(seed).flatMap(legStops).map(q => q.p));
    assert.ok(now.median < 22 && now.worst < 60, `seed ${seed}: median ${now.median.toFixed(0)}, worst ${now.worst.toFixed(0)} degrees`);
    assert.ok(was.worst > 80, `the straight road left land ${was.worst.toFixed(0)} degrees off`);
    // Every stop is a different place, and the last is the Starforge.
    const ids = route.slice(3).flatMap(legStops).map(q => q.id);
    assert.equal(new Set(ids).size, ids.length);
    assert.equal(ids.at(-1), STARFORGE_ID);
  }
});

test('the armories are visited in tier order, and going to them adds little to the walk', () => {
  for (const seed of SEEDS) {
    const stops = storyRoute(seed).map(l => legStops(l).map(q => q.p));
    assert.deepEqual(storyArmories(seed, stops).flat(), armoriesOf(seed).map(a => a.tier));
    const on = new Set(storyRoute(seed).flatMap(legStops).map(q => q.id));
    assert.ok(armoriesOf(seed).filter(a => a.tier > 1 && on.has(a.place.id)).length >= 4, 'most stand in towns the road stops at');
  }
});

// ---- quests on the road ------------------------------------------------------------------------
function system(g: E.Game, at: V3) {
  const seed = g.seed, pl = planet(seed);
  let dest: StoryDest | null = null;
  const world: QuestWorld & { at: V3 } = {
    seed, at, regions: pl.regions, pos: () => world.at, region: () => 0, levelAt: p => danger(seed, p, pl.spawn),
    poisNear: () => [], journal: () => [], events: new EventBus(), getBias: () => null, setBias: () => {},
    destination: () => dest, setDestination: d => { dest = d; },
  };
  const sys = new QuestSystem(g, world, { now: () => 1e12, notify: () => {} });
  sys.start();
  return { sys, world };
}
function save(seed: number, chapter: number, story: object, quests: Quest[], at: V3) {
  const g = E.newGame(0, seed);
  g.world = freshWorld(seed);
  g.world.p = at;
  g.world.vehicles = { canoe: 1, ship: 1, airship: 1, m: 1 };
  g.modules = { ...g.modules, armories: { version: 1, known: 8, visited: 8 }, quests: { version: 1, story: { chapter, done: false, beats: [], v: STORY_SPINE, ...story }, quests } } as unknown as E.Game['modules'];
  return g;
}
/** A main quest as it was laid on the straight road. */
function oldQuest(seed: number, n: number, step: number): Quest {
  const m = MAIN[n - 1], leg = straightRoute(seed)[n - 1];
  const steps: Objective[] = m.steps.map(s => { const q = s.role === 'giver' || s.role === 'return' ? leg.giver : leg.site; return { kind: s.role === 'boss' ? 'dungeon' : 'reach', count: 1, targetId: q.id, p: q.p, label: s.label }; });
  return { id: `main:${n}`, source: 'story', type: 'story', title: m.title, blurb: m.blurb, tier: 1, steps, step, have: 0, reward: { ...m.reward }, state: 'active', acceptedAt: 0 };
}

test('a main quest leads through every stop of its leg, in order, and plays its story scenes', () => {
  const seed = 7, leg = storyRoute(seed)[5];
  const { sys, world } = system(save(seed, 5, { road: STORY_ROAD }, [], planet(seed).spawn), planet(seed).spawn);
  const q = sys.mainQuest!;
  assert.deepEqual([...new Set(q.steps.map(o => o.targetId))], legStops(leg).map(p => p.id));
  while (q.steps[q.step].kind === 'reach') { world.at = q.steps[q.step].p!; sys.tick(); }
  assert.equal(q.steps[q.step].kind, 'dungeon');
  world.events.emit('dungeon_cleared', { id: leg.site.id, regionId: 0 } as never);
  assert.ok(sys.st.pendingBeats.includes('m6:s2'), `the boss scene plays: ${sys.st.pendingBeats}`);
});

test('a save on the straight road joins the new one: steps done are kept, no stop is back toward home', () => {
  const seed = 7, old = straightRoute(seed), giver = old[5].giver.p;
  const g = save(seed, 5, {}, [oldQuest(seed, 6, 1)], giver);
  const { sys } = system(g, giver), q = sys.mainQuest!;
  assert.equal(sys.st.story.road, STORY_ROAD);
  assert.equal(q.step, 1);
  assert.equal(q.steps[0].targetId, old[5].giver.id, 'the town already heard from stays done');
  assert.ok(q.steps.some(o => o.kind === 'dungeon' && o.targetId === storyRoute(seed)[5].site.id));
  for (const o of q.steps.slice(1)) if (o.via) assert.ok(wayRound(seed, o.p!) > wayRound(seed, giver));
  // Loading again changes nothing.
  const before = JSON.stringify(q.steps);
  assert.equal(JSON.stringify(system(E.readSave(JSON.stringify(g), 1e12), giver).sys.mainQuest!.steps), before);
});

test('a save at the old dungeon, or nearly there, finishes that quest first', () => {
  const seed = 7, site = straightRoute(seed)[5].site;
  const near = walk(site.p, tangent(site.p, planet(seed).spawn), 20_000).p;
  for (const [at, step] of [[site.p, 2], [near, 1]] as [V3, number][]) {
    assert.ok(angle(at, site.p) * RADIUS < 80_000);
    const { sys } = system(save(seed, 5, {}, [oldQuest(seed, 6, step)], at), at);
    const q = sys.mainQuest!;
    assert.equal(q.steps.at(-1)!.targetId, site.id);
    assert.equal(sys.st.story.road, undefined);
    q.state = 'ready';
    sys.claim(q.id);
    assert.equal(sys.st.story.road, STORY_ROAD, 'the next quest is on the new road');
    assert.ok(sys.mainQuest!.steps.some(o => o.targetId === storyRoute(seed)[6].site.id));
  }
});

// ---- the big towns round the Starforge (Todd 2026-12-26: "visiting all the big towns around the Star forge before we go to it")
test('every big town round the Starforge is a stop on the road before it', () => {
  for (const seed of [...SEEDS, 7919, 15838, 31676]) {
    const forge = placeById(seed, STARFORGE_ID)!, stops = storyRoute(seed).flatMap(legStops).map(q => q.id);
    const big = placesOf(seed).filter(q => (q.kind === 'town' || q.kind === 'port') && q.tier !== 'hamlet' && angle(q.p, forge.p) <= FORGE_TOWNS_R);
    for (const q of big) assert.ok(stops.includes(q.id), `seed ${seed}: ${q.name}`);
    assert.ok(forgeTowns(seed).length >= Math.max(FORGE_TOWNS_MIN, big.length));
    for (const q of forgeTowns(seed)) assert.ok(stops.indexOf(q.id) >= 0 && stops.indexOf(q.id) < stops.indexOf(STARFORGE_ID));
  }
});

test('the last quest goes round those towns before the forge, and only then plays its scenes', () => {
  for (const seed of SEEDS) {
    const leg = storyRoute(seed)[8], start = storyRoute(seed)[7].site.p;
    const { sys, world } = system(save(seed, 8, { road: STORY_ROAD }, [], start), start);
    const q = sys.mainQuest!;
    assert.deepEqual([...new Set(q.steps.map(o => o.targetId))], legStops(leg).map(p => p.id));
    for (const t of leg.ring!) {
      while (q.steps[q.step].targetId !== t.id) { world.at = q.steps[q.step].p!; sys.tick(); }
      assert.ok(!sys.st.pendingBeats.includes('m9:s0'));
      world.at = t.p; sys.tick();
    }
    while (q.steps[q.step].kind === 'reach') { world.at = q.steps[q.step].p!; sys.tick(); }
    assert.equal(q.steps[q.step].targetId, STARFORGE_ID);
    assert.ok(sys.st.pendingBeats.includes('m9:s0') && sys.st.pendingBeats.includes('m9:s1'));
  }
});

test('a save already on the last quest gets the towns once, before the forge; one at its door is left alone', () => {
  const seed = 7, leg = storyRoute(seed)[8], ring = leg.ring!.map(t => t.id), m = MAIN[8], start = storyRoute(seed)[7].site.p;
  const old = (step: number): Quest => ({
    id: 'main:9', source: 'story', type: 'story', title: m.title, blurb: m.blurb, tier: 1, step, have: 0, reward: { ...m.reward }, state: 'active', acceptedAt: 0,
    steps: m.steps.map(s => { const p = s.role === 'giver' ? leg.giver : leg.site; return { kind: s.role === 'boss' ? 'dungeon' : 'reach', count: 1, targetId: p.id, p: p.p, label: s.label }; }),
  });
  for (const [step, at] of [[0, start], [1, leg.giver.p]] as [number, V3][]) {
    const g = save(seed, 8, { road: STORY_ROAD }, [old(step)], at), q = system(g, at).sys.mainQuest!;
    assert.equal(q.step, step);
    assert.deepEqual(q.steps.slice(step, step + ring.length).map(o => o.targetId), ring);
    const before = JSON.stringify(q.steps);
    assert.equal(JSON.stringify(system(E.readSave(JSON.stringify(g), 1e12), at).sys.mainQuest!.steps), before, 'loading again adds nothing');
  }
  const near = walk(leg.site.p, tangent(leg.site.p, start), 20_000).p;
  for (const [step, at] of [[1, near], [2, leg.site.p]] as [number, V3][]) {
    assert.equal(system(save(seed, 8, { road: STORY_ROAD }, [old(step)], at), at).sys.mainQuest!.steps.length, 3);
  }
});

// ---- the ending (Todd 2026-12-28: "I'm in the Star Forge and immediately my quest ended ... I hadn't finished the actual game yet")
const forgeRec = (g: E.Game) => g.world!.interiors![STARFORGE_ID] as Record<string, unknown>;
/** The Heart beaten in the halls, as world.ts interiorWon does it. */
function beatHeart(g: E.Game, world: QuestWorld) {
  Object.assign(forgeRec(g), { b: 2, rd: 1, rb: 1 });
  (world.events as EventBus).emit('dungeon_cleared', { id: STARFORGE_ID, regionId: 0 } as never);
}

test('an earlier win in the Starforge does not end the story: the Heart is to be beaten when the story gets there', () => {
  const seed = 7, start = storyRoute(seed)[7].site.p;
  for (const [before, mf] of [[{ f: 4, c: [3], b: 5, m: 1 }, undefined], [{ f: 2, c: [3], b: 5, lv: FORGE_REV, rd: 1, mf: 3 }, 3], [{ f: 8, c: [3], b: 5, lv: FORGE_REV, rd: 1, rb: 1, mf: 255 }, undefined]] as const) {
    const g = save(seed, 8, { road: STORY_ROAD }, [], start);
    g.world!.interiors = { [STARFORGE_ID]: { at: 1, ...structuredClone(before) } } as never;
    const { sys, world } = system(g, start), q = sys.mainQuest!;
    while (q.steps[q.step]?.kind === 'reach') { world.at = q.steps[q.step].p!; sys.tick(); }
    for (let k = 0; k < 5; k++) sys.tick();
    assert.equal(q.state, 'active'); assert.equal(q.steps[q.step].kind, 'dungeon');
    assert.ok(!sys.st.pendingBeats.includes('m9:s2'));
    const r = forgeRec(g);
    assert.ok(!r.b && !r.rb && r.rd === undefined, 'the Heart itself, not an echo'); assert.equal(r.mf, mf);
    beatHeart(g, world); sys.tick();
    assert.equal(q.state, 'ready'); assert.ok(sys.claim(q.id)); assert.ok(sys.st.story.done && sys.st.pendingBeats.includes('m9:outro'));
    sys.tick(); assert.ok(forgeRec(g).b, 'and stays beaten');
  }
});

test('a story that ended early gets its last step back, once; one that ended with the Heart, or before the halls, does not', () => {
  const seed = 7, at = storyRoute(seed)[8].site.p;
  const ended = (rec: object, story: object = {}) => {
    const g = save(seed, 9, { road: STORY_ROAD, done: true, beats: ['m9:s1', 'm9:s2', 'm9:outro'], ...story }, [], at);
    g.world!.interiors = { [STARFORGE_ID]: { f: 1, c: [1], at: 1, b: 5, ...rec } } as never;
    return g;
  };
  const g = ended({ lv: FORGE_REV, rd: 1, mf: 1 }), { sys, world } = system(g, at), q = sys.mainQuest!;
  assert.equal(q.steps[q.step].kind, 'dungeon'); assert.equal(sys.st.story.done, false); assert.equal(sys.tracked, q);
  sys.tick(); assert.equal(q.state, 'active'); assert.equal(forgeRec(g).mf, 1, 'captains already beaten stay so');
  const again = system(E.readSave(JSON.stringify(g), 1e12), at).sys;
  assert.equal(again.mainQuest!.step, q.step); assert.equal(again.st.story.heart, 1);
  beatHeart(g, world);
  assert.ok(sys.st.pendingBeats.includes('m9:s2')); sys.claim(q.id); assert.ok(sys.st.pendingBeats.includes('m9:outro') && sys.st.story.done);
  for (const [rec, story] of [[{ lv: FORGE_REV, rd: 1, rb: 1 }, {}], [{}, {}], [{ lv: FORGE_REV }, {}], [{ lv: FORGE_REV, rd: 1 }, { heart: 1 }]]) {
    const s = system(ended(rec, story), at).sys;
    assert.equal(s.mainQuest, null); assert.ok(s.st.story.done);
  }
});
