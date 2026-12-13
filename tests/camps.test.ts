// Castle camps (Todd, 2026-12-10): graded checkpoints across the globe. Reaching one unlocks it and
// heals the party; a wipe carries the party to the nearest unlocked camp it can handle (never the
// death spot); a camp's free warp only ever falls back to an easier camp; unlocked camps are warp
// targets; older saves start with Hearth Camp unlocked.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import * as V from '../src/vitals';
import { campById, campsOf, ensureCamps, fallbackCamp, HEARTH_ID, hearthOf, respawnCamp, RING_LEVELS, unlockCamp } from '../src/bigworld/camps';
import { BLOCKED, danger, displayLevel, planet, terrain, WATER } from '../src/bigworld/gen';
import { homeOf, placeDanger, placesOf } from '../src/bigworld/places';
import { angle, RADIUS, tangent, type V3 } from '../src/bigworld/sphere';
import { warpable } from '../src/ui/travel';
import type { WorldSave } from '../src/bigworld/explore';

const noop = () => {};
const fakeCtx: unknown = new Proxy({}, {
  get: (_t, k) => k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }) : noop,
  set: () => true,
});
const g0 = globalThis as unknown as { document?: unknown };
g0.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => fakeCtx }) };
(globalThis as unknown as { ImageData?: unknown }).ImageData ??= class { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} };
const { World } = await import('../src/world');
const { offlineWalk, respawnPoint } = await import('../src/bigworld/offline');

const tiles = (a: V3, b: V3) => angle(a, b) * RADIUS;

for (const seed of [7, 1337, 4242]) {
  test(`camp layout (seed ${seed}): deterministic, Hearth Camp first, every ring graded by level and further out`, () => {
    const list = campsOf(seed);
    assert.ok(list.length >= 60, `${list.length} camps`);
    assert.equal(list[0].id, HEARTH_ID);
    assert.equal(list[0].ring, 0);
    assert.equal(new Set(list.map(c => c.id)).size, list.length, 'unique ids');
    const pl = planet(seed);
    for (const c of list) {
      assert.ok(Math.abs(c.danger - danger(seed, c.p, pl.spawn)) < 1e-9, 'danger is the local danger');
      if (c.ring > 0) assert.ok(Math.abs(c.level - RING_LEVELS[c.ring]) <= 4, `${c.name}: Lv ${c.level} on the Lv ${RING_LEVELS[c.ring]} ring`);
    }
    // Every ring but possibly the antipode's has camps, and rings climb in level and distance.
    for (let r = 1; r < RING_LEVELS.length - 1; r++) assert.ok(list.some(c => c.ring === r), `ring ${r} (Lv ${RING_LEVELS[r]}) has camps`);
    const mean = (r: number, f: (c: (typeof list)[number]) => number) => { const x = list.filter(c => c.ring === r); return x.reduce((s, c) => s + f(c), 0) / x.length; };
    for (let r = 2; r < RING_LEVELS.length - 1; r++) {
      assert.ok(mean(r, c => c.danger) > mean(r - 1, c => c.danger), `ring ${r} is harder than ring ${r - 1}`);
      assert.ok(mean(r, c => tiles(c.p, pl.spawn)) > mean(r - 1, c => tiles(c.p, pl.spawn)), `ring ${r} is further from home`);
    }
    // A Lv 60 camp exists for a party that warps deep and wants a checkpoint there.
    assert.ok(list.some(c => c.level >= 58), 'camps reach the Lv 60 lands');
    // Deterministic: a fresh build would give the same answer (cached list is stable).
    assert.deepEqual(campsOf(seed).map(c => [c.id, c.p]), list.map(c => [c.id, c.p]));
  });

  test(`Hearth Camp (seed ${seed}) is a few steps from home, on open walkable ground, at Lv ~1-2`, () => {
    const c = hearthOf(seed), pl = planet(seed);
    assert.ok(tiles(c.p, pl.spawn) < 40, `${tiles(c.p, pl.spawn).toFixed(1)} tiles from the starting clearing`);
    assert.ok(tiles(c.p, homeOf(seed).p) < 70, 'near the home town');
    assert.ok(tiles(c.p, homeOf(seed).p) > 8, 'not inside the home town');
    const t = terrain(seed, c.p);
    assert.ok(!BLOCKED[t] && !WATER[t], 'walkable land');
    assert.ok(c.level <= 2);
  });
}

test('camps are chunk places: the world scene and the party can find them', async () => {
  const { Chart } = await import('../src/bigworld/stream');
  const seed = 7, c = campsOf(seed)[3];
  const chart = new Chart(seed);
  const poi = chart.globalTile(c.p).chunk.pois.find(q => q.id === c.id);
  assert.ok(poi, 'the camp is in its chunk');
  assert.equal(poi!.kind, 'camp');
  assert.ok(warpable('camp'));
});

function world(seed = 7) {
  const g = E.newGame(0, seed);
  const toasts: { title: string; detail: string }[] = [];
  const signals = new Proxy({}, { get: (_t, k) => k === 'toast' ? (n: { title: string; detail: string }) => toasts.push(n) : noop }) as never;
  const w = new World({ getContext: () => fakeCtx } as never, g, signals);
  const W = w as unknown as Record<string, any>;
  W.nextEnemy = 1e9; W.nextChest = 1e9;
  return { g, w, W, toasts };
}
const ringCamp = (seed: number, ring: number, near?: V3) => campsOf(seed).filter(c => c.ring === ring).sort((a, b) => near ? angle(a.p, near) - angle(b.p, near) : 0)[0];

test('a new game: Hearth Camp unlocked, the nearest camps heard of (on the Map)', () => {
  const { g, w } = world();
  assert.deepEqual(g.world!.camps, [HEARTH_ID]);
  assert.ok(campsOf(7).some(c => c.ring > 0 && w.explorer.rumored(c.id)), 'a camp further out is a rumour');
});

test('reaching a camp unlocks it as a checkpoint, heals the party fully and points to the next ring', () => {
  const { g, w, W, toasts } = world();
  const c = ringCamp(7, 3);
  W.jump(c.p, tangent(c.p, [0, 0, 1]));
  g.hp = 0.2;
  W.checkPlaces();
  assert.ok(g.world!.camps!.includes(c.id), 'unlocked');
  assert.equal(g.hp, 1, 'fully healed');
  assert.ok(w.explorer.known(c.id), 'in the journal');
  assert.ok(toasts.some(t => t.title === `Checkpoint: ${c.name}`));
  const next = campsOf(7).find(x => x.ring === 4 && w.explorer.rumored(x.id));
  assert.ok(next, 'a camp of the next ring is heard of');
  // Standing there: the camp is "here" and offers its free warp home (nothing easier unlocked yet).
  assert.equal(W.campHere?.id, c.id);
  assert.equal(W.campFallback?.id, HEARTH_ID);
});

test('wipe after warping into a Lv 60 zone: carried to a safe unlocked camp, never the death spot, every time', () => {
  const seed = 7;
  const { g, w, W, toasts } = world(seed);
  const pl = planet(seed);
  // A Lv ~20 party in Tier 3 gear (power ~4.3: it handles Lv ~18 lands) ...
  g.heroes.forEach(h => h.level = 20); g.gear.forEach(r => r.tier = 3);
  const power = E.partyPower(g);
  // ... has made camp on rings 1-3 near its way out, and warps deep into the Lv 60 lands.
  const unlocked = [1, 2, 3].map(r => ringCamp(seed, r));
  for (const c of unlocked) unlockCamp(seed, g.world!, c.id);
  const deep = placesOf(seed).filter(q => q.kind === 'town' || q.kind === 'port').find(q => displayLevel(placeDanger(seed, q)) >= 58)!;
  assert.ok(deep, 'a Lv 60 town to warp to');
  const far = ringCamp(seed, 12, deep.p);   // a Lv 60 camp is NOT unlocked: it must not be used
  g.world!.dest = { id: deep.id, name: deep.name, p: deep.p };   // a Walk there that would lead straight back
  for (let round = 0; round < 3; round++) {
    W.jump(deep.p, tangent(deep.p, [0, 0, 1]));
    W.checkRegion(true);
    const fell = w.pos, fellAt = g.level;
    assert.ok(displayLevel(W.placeLevel) >= 58, `fighting at Lv ${displayLevel(W.placeLevel)}`);
    W.wipe();
    for (let f = 0; f < 30 * 4 && W.defeat; f++) w.update(1 / 30, 0);
    assert.equal(W.defeat, null, 'the defeat sequence ended');
    const at = campsOf(seed).find(c => tiles(c.p, w.pos) < 1);
    assert.ok(at, 'woke at a camp');
    assert.ok(g.world!.camps!.includes(at!.id), 'an unlocked camp');
    assert.notEqual(at!.id, far.id);
    assert.ok(tiles(w.pos, fell) > 100_000, 'far from the death spot');
    assert.ok(at!.ring > 0, 'a checkpoint out on the way, not all the way home');
    assert.ok(at!.danger <= E.retreatLevel(power, fellAt) + 1e-9, `a camp the party can handle (Lv ${at!.level})`);
    assert.ok(danger(seed, w.pos, pl.spawn) < power, 'lands easier than the party');
    // 2026-12-11 (FF rules, vitals.ts): the castle's people raise everyone, weak, and the party rests at the
    // fire (GB-137's campfire scene); a tenth of the gold is the cost.
    assert.ok(g.hp! < E.REST_UNTIL && W.resting, `wakes weak (${g.hp}) and rests at the camp`);
    assert.ok(V.vitalsOf(g).ko.every(k => !k), 'everyone back up');
    assert.equal(toasts.at(-1)!.title, `The party wakes up at ${at!.name}`);
    assert.equal(g.world!.dest, undefined, 'the deadly Walk there is dropped');
  }
});

test('respawn rule: nearest unlocked camp within the retreat level, else Hearth Camp', () => {
  const seed = 1337, w: WorldSave = { p: planet(seed).spawn, f: [0, 0, 1] };
  ensureCamps(seed, w);
  const r2 = ringCamp(seed, 2), r5 = ringCamp(seed, 5), r6 = ringCamp(seed, 6, r5.p);
  for (const c of [r2, r5, r6]) unlockCamp(seed, w, c.id);
  // A party of power ~ring 6's danger wipes beside the ring-6 camp: ring 6 is too hard (two zones back), ring 5 is fine.
  const power = r6.danger;
  const limit = E.retreatLevel(power, r6.danger + 1);
  const got = respawnCamp(seed, w, r6.p, limit);
  assert.ok(got.danger <= limit, `${got.name} Lv ${got.level} within the limit`);
  assert.notEqual(got.id, r6.id);
  // Nothing unlocked is easy enough: Hearth Camp.
  assert.equal(respawnCamp(seed, w, r6.p, 0.1).id, HEARTH_ID);
  // offline.respawnPoint uses the same rule and names the camp.
  const rp = respawnPoint(seed, w, power, r6.p, r6.danger + 1);
  assert.equal(rp.id, got.id);
  assert.equal(rp.name, got.name);
});

test('free warp: only ever to a strictly easier unlocked camp (the next ring down), Hearth Camp last, none from Hearth Camp', () => {
  const seed = 4242, w: WorldSave = { p: planet(seed).spawn, f: [0, 0, 1] };
  ensureCamps(seed, w);
  const [r2, r4, r7, r9] = [2, 4, 7, 9].map(r => ringCamp(seed, r));
  for (const c of [r2, r4, r7, r9]) unlockCamp(seed, w, c.id);
  assert.equal(fallbackCamp(seed, w, r9.id)!.id, r7.id);
  assert.equal(fallbackCamp(seed, w, r7.id)!.id, r4.id);
  assert.equal(fallbackCamp(seed, w, r4.id)!.id, r2.id);
  assert.equal(fallbackCamp(seed, w, r2.id)!.id, HEARTH_ID);
  assert.equal(fallbackCamp(seed, w, HEARTH_ID), null, 'nothing easier than home');
  // A camp not unlocked offers nothing, and no fallback is ever as hard or harder.
  const locked = ringCamp(seed, 11);
  assert.equal(fallbackCamp(seed, w, locked.id), null);
  for (const c of campsOf(seed)) {
    const to = fallbackCamp(seed, w, c.id);
    if (to) assert.ok(to.ring < c.ring, `${c.name} -> ${to.name} goes down`);
  }
});

test('free warp in play: from a camp, no gems, lands at the easier camp', () => {
  const seed = 7;
  const { g, w, W } = world(seed);
  const r2 = ringCamp(seed, 2), r4 = ringCamp(seed, 4);
  unlockCamp(seed, g.world!, r2.id); unlockCamp(seed, g.world!, r4.id);
  const gems = JSON.stringify(g.gems);
  W.jump(r4.p, tangent(r4.p, [0, 0, 1]));
  assert.equal(W.campFallback?.id, r2.id);
  assert.ok(w.freeWarp());
  for (let f = 0; f < 30 * 6 && W.travel; f++) w.update(1 / 30, 0);
  assert.ok(tiles(w.pos, r2.p) < 10, 'arrived at the easier camp');
  assert.equal(JSON.stringify(g.gems), gems, 'no gems spent');
  // Away from any camp there is no free warp.
  W.jump(homeOf(seed).p, tangent(homeOf(seed).p, [0, 0, 1]));
  assert.equal(W.campFallback, null);
  assert.equal(w.freeWarp(), false);
});

test('unlocked camps are warp targets (normal rules); locked ones are not', () => {
  const seed = 7;
  const { g, w } = world(seed);
  const r3 = ringCamp(seed, 3), r5 = ringCamp(seed, 5);
  unlockCamp(seed, g.world!, r3.id);
  assert.equal(w.warpBlocker(r3.id), null);
  assert.match(w.warpBlocker(r5.id)!, /Reach a camp first/);
  assert.equal(w.warpBlocker(HEARTH_ID), null, 'Hearth Camp is always a warp target');
});

test('save migration: a save from before camps gets Hearth Camp unlocked; camps survive a save round trip', () => {
  const g = E.newGame(0, 7);
  const w = { p: planet(7).spawn, f: tangent(planet(7).spawn, [0, 0, 1]), gen: 7, lmNames: 1, journal: [] } as WorldSave;
  g.world = w;
  const old = JSON.parse(JSON.stringify(g));
  delete old.world.camps;
  const back = E.readSave(JSON.stringify(old), g.stamp);
  assert.deepEqual(back.world!.camps, [HEARTH_ID]);
  assert.equal(back.version, 4, 'additive: the save version is unchanged');
  const r3 = ringCamp(7, 3);
  unlockCamp(7, back.world!, r3.id);
  const again = E.readSave(JSON.stringify(back), back.stamp);
  assert.deepEqual(again.world!.camps, [HEARTH_ID, r3.id]);
  // A damaged block is repaired, keeping valid camp ids.
  const bad = JSON.parse(JSON.stringify(again));
  bad.world.camps = [r3.id, 5, 'nonsense'];
  assert.deepEqual(E.readSave(JSON.stringify(bad), back.stamp).world!.camps, [HEARTH_ID, r3.id]);
  assert.ok(campById(7, r3.id));
});

test('offline: a party left deep in the far lands wipes back to a camp and keeps everything', () => {
  const seed = 2024, pl = planet(seed);
  const g = E.newGame(0, seed);
  const anti = [-pl.spawn[0], -pl.spawn[1], -pl.spawn[2]] as V3;
  g.world = { p: anti, f: tangent(anti, [1, 0, 0]) };
  ensureCamps(seed, g.world);
  const r = offlineWalk(g, 2 * 3600, 1e12);
  assert.ok(r.wipes >= 1);
  assert.ok(g.world.camp && campsOf(seed).some(c => tiles(c.p, g.world!.camp!) < 1), 'regrouped at a camp');
});
