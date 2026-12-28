// Inside the Starforge (Todd 2026-12-28): "I choose it on the map and walk there, but when they get there, they just
// tag it and keep walking ... I should be able to go inside of it and spend quite a long time inside of it".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import { BLOCKED, terrain, WATER } from '../src/bigworld/gen';
import { generateFloor, pathTo, planInterior, SOLID, T } from '../src/bigworld/interior';
import { freshWorld } from '../src/bigworld/migrate';
import { placeById, STARFORGE_ID } from '../src/bigworld/places';
import { bearingTo, tangent, turn, walk } from '../src/bigworld/sphere';
import { FORGE_REV, forgeReach, HALLS, VAULT } from '../src/bigworld/starforge-interior';

const stub: any = new Proxy(function () {}, {
  get: (_t, k) => k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h })
    : k === 'getTransform' ? () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 })
    : k === 'measureText' ? (t: string) => ({ width: String(t).length * 4 })
    : k === 'getImageData' ? (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(Math.max(1, w * h * 4)), width: w, height: h })
    : k === Symbol.toPrimitive ? () => 0 : stub,
  apply: () => stub, set: () => true,
});
const g0 = globalThis as any;
g0.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => stub }) };
g0.ImageData ??= class { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} };
g0.DOMMatrix ??= class { a = 1; b = 0; c = 0; d = 1; e = 0; f = 0; };
g0.OffscreenCanvas ??= class { constructor(public width: number, public height: number) {} getContext() { return stub; } };
const { World } = await import('../src/world');

const SEED = 7, DT = 1 / 20, forge = placeById(SEED, STARFORGE_ID)!;
/** Dry ground `r` tiles from the forge. */
function near(r: number) {
  for (let a = 0; a < 24; a++) {
    const p = walk(forge.p, turn(forge.p, tangent(forge.p, [0.3, 0.2, 0.9]), a * Math.PI / 12), r).p, t = terrain(SEED, p);
    if (!BLOCKED[t] && !WATER[t]) return p;
  }
  throw new Error('no dry ground');
}
/** A strong party by the forge; `fights`: whether halls have their fights (won at once either way). */
function play(progress?: Record<string, unknown>) {
  const g = E.newGame(0, SEED); g.world = freshWorld(SEED); g.world.vehicles = { m: 1 } as never;
  for (const h of g.heroes) h.level = 70;
  if (progress) (g.world.interiors ??= {})[STARFORGE_ID] = { f: 0, c: [], at: 1, ...progress } as never;
  const toasts: string[] = [], fights: string[] = [];
  const w = new World({ width: 0, height: 0, getContext: () => stub } as never, g, new Proxy({}, { get: (_t, k) => k === 'toast' ? (n: { title: string }) => toasts.push(n.title) : () => {} }) as never), W = w as unknown as Record<string, any>;
  W.bossTooStrong = () => false;
  W.interiorFight = (kind: string) => { fights.push(kind === 'boss' ? W.bossName() : kind); if (kind !== 'fight') W.interiorWon({ foe: { interior: kind, name: W.bossName() } }, 60); };
  const quiet = () => { W.battle = null; W.enemy = null; W.treasure = null; W.opening = null; W.nextEnemy = W.nextChest = 1e9; };
  const step = (secs: number, until: () => boolean = () => false) => { let t = 0; for (; t < secs && !until(); t += DT) { quiet(); w.update(DT, 0); } return t; };
  const at = (r: number) => { const p = near(r); w.jump(p, tangent(p, bearingTo(p, forge.p))); quiet(); W.pauseUntil = 0; W.checkRegion(); };
  const leave = () => { W.leaveInterior(undefined, true); step(10, () => !W.inside); assert.equal(W.inside, null); };
  const send = () => w.setDestination({ id: forge.id, name: forge.name, p: forge.p });
  return { g, w, W, toasts, fights, step, at, leave, send, rec: () => g.world!.interiors![STARFORGE_ID] as Record<string, any> };
}

test('nine named halls, each several screens across: every chest, sight, captain and stair can be reached; the same every time', () => {
  assert.equal(HALLS.length, 9);
  for (const seed of [1, 7, 11, 2024, 4242]) {
    const plan = planInterior(seed, forge, 9, 5)!;
    assert.equal(plan.floors, HALLS.length);
    for (let i = 0; i < plan.floors; i++) {
      const f = generateFloor(plan, i), last = i === plan.floors - 1;
      assert.deepEqual(f.tiles, generateFloor(plan, i).tiles);
      assert.deepEqual(forgeReach(f), [], `seed ${seed} ${f.name}: out of reach`);
      assert.ok(f.w * f.h >= 1600 && f.chests.length >= 4 && f.sights!.length >= 3, f.name);
      assert.equal(!!f.boss && !!f.portal, last); assert.equal(!!f.down && !!f.miniBoss && !!f.captain, !last);
      for (const c of [f.miniBoss, f.boss, f.start]) if (c) assert.ok(!SOLID[f.tiles[c.y * f.w + c.x]], `${f.name}: stands on open floor`);
      for (const o of f.sights!) assert.ok(SOLID[f.tiles[o.at.y * f.w + o.at.x]], `${f.name}: a sight is a thing`);
      for (const c of f.chests) assert.equal(f.tiles[c.y * f.w + c.x], T.Chest);
      assert.ok(pathTo(f, f.start, (f.down ?? f.portal)!).length > 25, `${f.name}: a real walk`);
    }
  }
});

for (const [name, before] of [['left unbeaten', undefined], ['beaten', { f: 8, b: 5, lv: FORGE_REV }], ['beaten before the halls were rebuilt', { f: 4, c: [3, 1], b: 5, m: 1 }]] as const)
  test(`${name}, then chosen on the Map a moment later: the party goes back in`, () => {
    const s = play(before), { W } = s;
    s.at(3); s.send(); s.step(60, () => !!W.inside); assert.equal(W.inside?.plan.id, STARFORGE_ID, 'in the first time');
    W.claimInside(); s.leave();   // on the Map as visited, like Todd's
    s.at(14);
    s.step(3); assert.equal(W.inside, null, 'not dragged back in on its own');
    s.at(14); s.send(); s.step(90, () => !!W.inside);
    assert.equal(W.inside?.plan.id, STARFORGE_ID, 'sent there: in again');
    assert.ok(!s.toasts.some(t => /^Arrived/.test(t)), 'no "Arrived", then walking on');
  });

test('the Enter button shows at the forge, right after leaving and once beaten, and takes the party in', () => {
  for (const before of [undefined, { b: 5, lv: FORGE_REV }]) {
    const s = play(before), { w, W } = s;
    s.at(12); assert.equal(w.door?.name, forge.name);
    assert.ok(w.enterDoor()); s.leave();
    W.checkRegion(); assert.equal(w.door?.id, STARFORGE_ID); assert.ok(w.enterDoor()); assert.ok(W.inside);
  }
  const s = play(); s.at(60); assert.equal(s.w.door, null, 'not from far off');
});

test('from the gate to the Heart: a long stay, every chest and sight, eight captains; then a quiet walk today and a new round tomorrow', t => {
  const s = play(), { w, W } = s;
  s.at(12); w.enterDoor();
  const secs = s.step(4000, () => !W.inside);
  t.diagnostic(`${(secs / 60).toFixed(1)} min of walking and looking, plus ${s.fights.length} fights`);
  assert.equal(W.inside, null, 'out by the portal');
  assert.ok(secs > 10 * 60, `${secs.toFixed(0)} s without counting fights`);
  assert.ok(s.rec().b && s.rec().rb);
  assert.equal(s.fights.filter(k => k === 'mini').length, 8);
  assert.equal(s.fights.filter(k => k === 'The Hollow Heart').length, 1);
  const plan = planInterior(SEED, forge, 9, 5)!;
  HALLS.forEach((h, i) => { const f = generateFloor(plan, i); assert.equal(s.rec().c[i], (1 << f.chests.length) - 1, `${h.name}: chests`); assert.equal(s.rec().lk[i], (1 << f.sights!.length) - 1, `${h.name}: sights`); });
  // The same day: from the first hall, sights to see, no captains and no Heart.
  const first = s.rec().b;
  s.at(12); assert.ok(w.enterDoor()); assert.equal(W.inside.floor, 0);
  assert.ok(W.captainDown()); assert.equal(s.rec().lk, undefined); s.leave();
  // The next day: captains, the vault's chests (only those) and an echo of the Heart.
  s.rec().rd--;
  s.at(12); assert.ok(w.enterDoor());
  assert.ok(!W.captainDown() && !W.bossDown()); assert.equal(s.rec().c[VAULT], 0); assert.ok(s.rec().c[0] > 0);
  W.loadFloor(HALLS.length - 1); s.step(200, () => !W.inside);
  assert.ok(s.fights.includes('Echo of The Hollow Heart')); assert.equal(s.rec().b, first, 'first beaten then'); assert.ok(s.rec().rb);
});

test('the halls climb no steeper than the five floors did', () => {
  const s = play(), { w, W } = s;
  s.at(12); w.enterDoor();
  assert.equal(W.depth(), 0); W.loadFloor(8); assert.equal(W.depth(), 4);
});

test('a save closed inside the old five floors resumes at the first hall; one closed in a hall resumes there', () => {
  for (const [lv, floor, want] of [[undefined, 3, 0], [FORGE_REV, 6, 6]] as const) {
    const p = near(12), g = E.newGame(0, SEED); g.world = freshWorld(SEED); g.world.p = p;
    g.world.interiors = { [STARFORGE_ID]: { f: floor, c: [1], at: 1, ...(lv ? { lv } : {}) } } as never;
    g.world.inside = { id: forge.id, kind: 'dungeon', name: forge.name, region: forge.region, p: forge.p, floor, entry: { p, f: tangent(p, bearingTo(p, forge.p)) } };
    const w = new World({ width: 0, height: 0, getContext: () => stub } as never, g, new Proxy({}, { get: () => () => {} }) as never) as unknown as Record<string, any>;
    assert.equal(w.inside?.floor, want);
  }
});

test('its foes: fire creatures in the halls, a captain by name at the stairs, the Heart at the end (real fights)', () => {
  const s = play(), { w, W } = s, looks = new Set<string>();
  delete W.interiorFight;
  s.at(12); w.enterDoor();
  for (let i = 0; i < 8; i++) {
    W.loadFloor(i); W.inside.fade = null; W.interiorFight('mini');
    assert.equal(W.battle.foe.name, HALLS[i].captain); looks.add(JSON.stringify(W.battle.foe.look.species ?? W.battle.foe.look.archetype));
    W.battle = null; W.interiorFight('fight'); assert.ok(W.battle.foe.name); W.battle = null;
  }
  assert.ok(looks.size >= 3, `captains differ (${looks.size})`);
  W.loadFloor(8); W.interiorFight('boss');
  assert.equal(W.battle.foe.name, 'The Hollow Heart'); assert.equal(W.battle.foe.look.hue, 8);
});
