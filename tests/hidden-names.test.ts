// A landmark's name stays unknown until the party has been there or heard of it (Todd 2026-12-24:
// "Landmark names shouldn't be known until I discover them in the game").
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import { nameKnown, shownName, unknownPhrase } from '../src/bigworld/known-names';
import { freshWorld } from '../src/bigworld/migrate';
import { siteCue, siteOfPoi } from '../src/bigworld/chestSites';
import { placesOf } from '../src/bigworld/places';
import { armoryAt } from '../src/bigworld/armories';
import type { Poi } from '../src/bigworld/gen';
import { generateBoard, makeQuest } from '../src/quests/generate';
import { loadQuestSave } from '../src/quests/engine';
import { norm } from '../src/bigworld/sphere';

const SEED = 7, noop = () => {};
const newGame = () => { const g = E.newGame(0, SEED); g.world = freshWorld(SEED); return g; };
const entry = (q: { id: string; kind: string; name: string; region: number; p: Poi['p'] }) => ({ id: q.id, kind: q.kind as Poi['kind'], name: q.name, region: q.region, p: q.p, at: 1 });
const LM: Poi = { id: '0:3:1:0', kind: 'landmark', p: norm([1, -0.01, 0.2]), name: 'The Weeping Stone', region: 0 };
const TOWER = placesOf(SEED).find(q => q.kind === 'tower')!;
const TOWN = placesOf(SEED).filter(q => q.kind === 'town' && !armoryAt(SEED, q.id)).at(-1)!;

test('an undiscovered place shows only what it is; reaching it gives the name', () => {
  const g = newGame();
  assert.equal(shownName(g, LM), 'Unknown landmark');
  assert.equal(shownName(g, { ...TOWER }), 'Unknown tower');
  // The skyline calls ruins and walled cities "castle": the label says what the place really is.
  const ruin = placesOf(SEED).find(q => q.kind === 'ruins')!;
  assert.equal(shownName(g, { id: ruin.id, kind: 'castle', name: ruin.name }), 'Unknown ruins');
  g.world!.journal = [entry(LM), entry(TOWER)];
  assert.equal(shownName(g, LM), LM.name);
  assert.equal(shownName(g, TOWER), TOWER.name);
});

test('a place heard of, or named by an accepted quest, has its name; a sight quest gives nothing away', () => {
  const g = newGame();
  assert.equal(nameKnown(g, TOWN.id), false);
  g.world!.rumored = [TOWN.id];
  assert.equal(nameKnown(g, TOWN.id), true);
  g.world!.rumored = [];
  const st = loadQuestSave(g, 0);
  st.quests.push(makeQuest('b:1', 'board', 'deliver', 'Letters', '', 1, [{ kind: 'town', count: 1, targetId: TOWN.id, label: 'x' }], { xpMin: 1, goldMin: 1 }),
    makeQuest('b:2', 'board', 'explore', 'Sight', '', 1, [{ kind: 'landmark', count: 1, targetId: LM.id, label: 'x' }], { xpMin: 1, goldMin: 1 }));
  assert.equal(nameKnown(g, TOWN.id), true);
  assert.equal(nameKnown(g, LM.id), false);
});

test('quest boards do not name an undiscovered landmark, and do name a discovered one', () => {
  const region = { id: 0, p: LM.p, level: 1, sea: false, palette: 0, name: 'Land', guardian: 'G' };
  const world = (known: boolean) => ({ seed: SEED, regions: [region], levelAt: () => 1, poisNear: () => [{ ...LM }], nameKnown: () => known });
  const town = { townId: 't', name: 'T', regionId: 0, p: LM.p, port: false };
  let seen = 0;
  for (let d = 0; d < 60; d++) {
    const text = (known: boolean) => JSON.stringify(generateBoard(world(known) as never, town as never, d));
    assert.ok(!text(false).includes('Weeping Stone'), text(false));
    if (text(false).includes('unknown landmark')) { seen++; assert.ok(text(true).includes('Weeping Stone')); }
  }
  assert.ok(seen > 5);
});

test('a quest accepted before this change loses the name too', () => {
  const make = () => {
    const g = newGame();
    loadQuestSave(g, 0).quests.push(
      makeQuest('b:1', 'board', 'explore', `Visit ${LM.name}`, `Is ${LM.name} still there?`, 1, [{ kind: 'landmark', count: 1, targetId: LM.id, label: `Reach ${LM.name}` }], { xpMin: 1, goldMin: 1 }),
      makeQuest('b:2', 'board', 'escort', 'See the Pilgrim to the Weeping Stone', '', 1, [{ kind: 'landmark', count: 1, targetId: LM.id, label: `Escort the pilgrim to ${LM.name}` }], { xpMin: 1, goldMin: 1 }));
    return g;
  };
  const hidden = loadQuestSave(make(), 0).quests;
  assert.ok(!/weeping stone/i.test(JSON.stringify(hidden)), JSON.stringify(hidden));
  assert.equal(hidden[0].title, 'Visit an unknown landmark');
  const g = make();
  g.world!.journal = [entry(LM)];
  assert.equal(loadQuestSave(g, 0).quests[0].title, `Visit ${LM.name}`);
});

test('the treasure cue does not name it', () => {
  const g = newGame();
  const cave = placesOf(SEED).filter(q => q.kind === 'cave').find(q => siteOfPoi(SEED, q) && !nameKnown(g, q.id))!;
  const site = siteOfPoi(SEED, cave)!;
  assert.equal(siteCue(site, nameKnown(g, cave.id)), 'Treasure at an unknown cave');
  assert.ok(siteCue(site, true).includes(cave.name.replace(/^The /, '')));
});

test('unknownPhrase reads well', () => {
  assert.equal(unknownPhrase('landmark'), 'an unknown landmark');
  assert.equal(unknownPhrase('ruins'), 'unknown ruins');
});

test('in the world: a tap says what it is, and discovering it puts the name on the destination', async () => {
  const ctx: unknown = new Proxy({}, {
    get: (_t, k) => k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }) : noop, set: () => true,
  });
  const g0 = globalThis as unknown as { document?: unknown; ImageData?: unknown };
  g0.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) };
  g0.ImageData ??= class { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} };
  const { World } = await import('../src/world');
  const g = newGame(), toasts: string[] = [];
  const w = new World({ getContext: () => ctx } as never, g, new Proxy({}, { get: (_t, k) => k === 'toast' ? (n: { title: string }) => toasts.push(n.title) : noop }) as never);
  const W = w as unknown as Record<string, any>;
  W.tapBoxes = [];
  W.marks = [{ lm: LM, d: 30, box: { x: 88, y: 100, w: 20, h: 20 } }];
  assert.equal(W.tapView(98, 108, 2), true);
  assert.equal(toasts.at(-1), 'Heading for Unknown landmark');
  W.scoutTap(98, 108);
  assert.equal(g.world!.dest!.name, 'Unknown landmark');
  W.discover({ ...LM, cx: 0, cy: 0 }, Date.now());
  assert.equal(g.world!.dest!.name, LM.name);

  // Told of the place on the way there: the destination takes its name; not told, it stays unknown.
  w.walkTo(TOWER.id, shownName(g, TOWER), TOWER.p);
  W.steerToDest(true);
  assert.equal(g.world!.dest!.name, 'Unknown tower');
  g.world!.rumored = [TOWER.id];
  W.steerToDest(true);
  assert.equal(g.world!.dest!.name, TOWER.name);

  // Arriving counts as finding out, even before the discovery itself.
  g.world!.rumored = [];
  const at = { id: TOWER.id, name: 'Unknown tower', p: w.pos };
  g.world!.dest = at;
  toasts.length = 0;
  W.steerToDest(true);
  assert.ok(toasts.includes(`Arrived at ${TOWER.name}`), toasts.join(' | '));
});

// Todd 2026-12-25: "You should be able to know about the names of things if somebody tells you about it in
// the town ... or if it's already written on a map that you find ... or you read it in books or maps".
async function newWorld() {
  const ctx: unknown = new Proxy({}, {
    get: (_t, k) => k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }) : noop, set: () => true,
  });
  const g0 = globalThis as unknown as { document?: unknown; ImageData?: unknown };
  g0.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) };
  g0.ImageData ??= class { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} };
  const { World } = await import('../src/world');
  const g = newGame(), toasts: { title: string; detail: string }[] = [];
  const w = new World({ getContext: () => ctx } as never, g, new Proxy({}, { get: (_t, k) => k === 'toast' ? (n: { title: string; detail: string }) => toasts.push(n) : noop }) as never);
  return { g, w, W: w as unknown as Record<string, any>, toasts };
}

test('a name said out loud is known from then on; one not said is not', async () => {
  const { g, W } = await newWorld();
  const both = [{ id: TOWER.id, name: TOWER.name }, { id: LM.id, name: LM.name }];
  W.hear(`Lights were moving in ${TOWER.name} last night.`, both);
  assert.equal(shownName(g, TOWER), TOWER.name);
  assert.equal(shownName(g, LM), 'Unknown landmark');
});

test('villagers talk about nearby landmarks, and what they say sticks', async () => {
  const { g, W } = await newWorld();
  const { villagerLine } = await import('../src/bigworld/town-talk');
  assert.ok(W.enterInterior({ id: 'town:testford', kind: 'town', name: 'Testford', region: 0, p: W.pos }));
  W.walkChart.pois.push({ ...LM, p: norm([W.pos[0] + 0.0005, W.pos[1], W.pos[2]]), cx: 0, cy: 0 });
  const ctx = W.talkContext();
  assert.ok(ctx.places.some((q: { id: string }) => q.id === LM.id), 'a landmark nearby is worth talking about');
  const only = { ...ctx, places: ctx.places.filter((q: { id: string }) => q.id === LM.id), shard: undefined };
  const line = Array.from({ length: 60 }, (_, d) => villagerLine(SEED, 1, 1, d, only)).find(l => l.includes(LM.name))!;
  assert.ok(line);
  W.hear(line, ctx.places);
  assert.equal(shownName(g, LM), LM.name);
});

test('gossip about small places never pushes a Map place off the list of places heard of', async () => {
  const { g, w } = await newWorld();
  const far = placesOf(SEED).filter(q => !w.explorer.known(q.id)).slice(0, 150);
  for (const q of far) w.explorer.addRumour(q.id);
  for (let k = 0; k < 600; k++) w.explorer.addRumour(`0:${k}:1:0`);
  assert.ok(g.world!.rumored!.length <= 400);
  assert.ok(far.every(q => w.explorer.rumored(q.id)));
  assert.ok(w.explorer.rumored('0:599:1:0') && !w.explorer.rumored('0:0:1:0'), 'the oldest gossip goes first');
});

test('small talk never gives away the final dungeon', async () => {
  const { g, W } = await newWorld();
  const last = placesOf(SEED).find(q => q.story === 'final')!;
  W.hear(`They whisper of ${last.name}.`, [last]);
  assert.equal(nameKnown(g, last.id), false);
});

test('in a library the party walks to the shelves, reads, and learns of places to go', async () => {
  const { g, W } = await newWorld();
  const { shelvesBy } = await import('../src/bigworld/books');
  const { passable, T } = await import('../src/bigworld/interior');
  // The first town with a library, entered for real.
  const town = placesOf(SEED).find(q => {
    if (q.kind !== 'town' || q.tier === 'hamlet' || armoryAt(SEED, q.id)) return false;
    return true;
  })!;
  assert.ok(W.enterInterior({ id: town.id, kind: 'town', name: town.name, region: town.region, p: town.p }));
  const s = W.inside, stop = s.map.stops.find((x: { kind: string }) => x.kind === 'sage');
  assert.ok(stop, 'the town has a library');
  const shelves = shelvesBy(s.map, stop.at, 3);
  assert.ok(shelves.length >= 2, `${shelves.length} shelves to read at`);
  for (const c of shelves) { assert.ok(passable(s.map, c.x, c.y)); assert.equal(s.map.tiles[(c.y - 1) * s.map.w + c.x], T.Counter, 'a bookshelf in front of the reader'); }
  W.walkChart.pois.push({ ...LM, p: norm([town.p[0] + 0.0001, town.p[1], town.p[2]]), cx: 0, cy: 0 });
  // Straight to the librarian; the rest of the visit is the game's own.
  s.map.stops = [stop, s.map.stops.at(-1)]; s.stop = 0; s.mates = []; s.visitMax = 60;
  const before = new Set(g.world!.rumored ?? []), stood = new Set<string>(), read: string[] = [];
  for (let k = 0; k < 1200 && W.inside === s && s.stop < 1 || k < 1200 && W.inside === s && s.reads?.length; k++) {
    W.updateInside(0.1);
    if (s.reading) { stood.add(`${s.cell.x},${s.cell.y}`); const t = s.bubble?.lines.join(' '); if (t && read.at(-1) !== t) read.push(t); }
  }
  assert.deepEqual([...stood].sort(), shelves.map((c: { x: number; y: number }) => `${c.x},${c.y}`).sort(), 'stood at every shelf');
  const learned = [...g.world!.rumored!].filter(id => !before.has(id));
  assert.equal(learned.length, shelves.length, `one place a book: ${learned} / ${read.join(' | ')}`);
  assert.ok(learned.every(id => nameKnown(g, id)));
  assert.ok(g.world!.rumours!.some(r => /shelf|book|library/i.test(r.who)), 'and it is in the "heard of" list');
  // Called away from the page (a tap, Leave): the reader turns from the shelf at once.
  if (W.inside === s) { s.reading = true; s.wait = 0; W.updateInside(0.1); assert.ok(!s.reading); }
  assert.equal(W.libraryReads(stop).length, 0, 'the same library has nothing new until tomorrow');
});
