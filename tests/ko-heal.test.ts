// KO and healing (Todd, 2026-12-11: "Final Fantasy rules"). No HP comes back by walking; a hero KO'd
// in a fight stays down after it (no XP) until Raise, a Phoenix Feather, a church, a fairy spring or a
// castle camp; a full wipe wakes the party at its last castle camp, a tenth of the gold lost; a party
// that cannot heal itself walks to a healer and picks no fights; the KO'd ride a sled behind the living.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as E from '../src/economy';
import * as V from '../src/vitals';
import { sledPlan, sledLength } from '../src/sled';
import { JobBattle } from '../src/jobs/battle';
import { JOB_INDEX } from '../src/jobs/data';
import { campsOf, unlockCamp } from '../src/bigworld/camps';
import { homeSpring, springsInChunk } from '../src/bigworld/springs';
import { homeOf } from '../src/bigworld/places';
import { planet } from '../src/bigworld/gen';
import { angle, RADIUS, tangent, tileOf, walk, type V3 } from '../src/bigworld/sphere';

const noop = () => {};
const any: unknown = new Proxy(noop, { get: (_t, k) => k === Symbol.toPrimitive ? () => 0 : any, apply: () => any, set: () => true });
const fakeCtx: unknown = new Proxy({}, {
  get: (_t, k) => k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h })
    : k === 'measureText' ? () => ({ width: 10 }) : k === 'getTransform' ? () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }) : any,
  set: () => true,
});
const g0 = globalThis as unknown as { document?: unknown };
g0.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => fakeCtx }) };
(globalThis as any).DOMMatrix ??= class { a: number; b: number; c: number; d: number; e: number; f: number; constructor(m: number[] = [1, 0, 0, 1, 0, 0]) { [this.a, this.b, this.c, this.d, this.e, this.f] = m; } };
(globalThis as unknown as { ImageData?: unknown }).ImageData ??= class { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} };
const { World } = await import('../src/world');
const { offlineWalk } = await import('../src/bigworld/offline');
const W0 = await import('../src/bigworld/migrate');

const tiles = (a: V3, b: V3) => angle(a, b) * RADIUS;

function world(seed = 7, setup?: (g: E.Game) => void) {
  const g = E.newGame(0, seed);
  g.hometown = true;
  setup?.(g);
  const toasts: { title: string; detail: string }[] = [];
  const signals = new Proxy({}, { get: (_t, k) => k === 'toast' ? (n: { title: string; detail: string }) => toasts.push(n) : noop }) as never;
  const w = new World({ getContext: () => fakeCtx } as never, g, signals);
  const W = w as unknown as Record<string, any>;
  W.nextEnemy = 1e9; W.nextChest = 1e9;
  for (const q of W.chart.pois) if (q.kind === 'lair') W.lairBlock.set(q.id, 1e12);
  return { g, w, W, toasts };
}
/** No fights at all (a test about walking): nothing can start a battle. */
function peaceful(W: Record<string, any>) { W.startBattle = () => {}; W.enemy = null; W.nextEnemy = 1e12;
}
const run = (w: { update(dt: number, s: number): void }, secs: number) => { for (let f = 0; f < secs * 10; f++) w.update(0.1, 0); };
/** A party with no way to heal itself: no healer MP, no potions or feathers. */
const helpless = (g: E.Game) => { const v = V.vitalsOf(g); v.mp.fill(0); V.bagOf(g).potions = 0; V.bagOf(g).feathers = 0; };

test('no HP comes back by walking: a hurt party walks a minute and is exactly as hurt', () => {
  const { g, w, W } = world();
  peaceful(W);
  helpless(g);
  const v = V.vitalsOf(g);
  v.hp.splice(0, 4, 0.5, 0.6, 0.55, 0.7);
  V.syncPool(g);
  // 30 s: the White Mage's MP trickles back to under one Cure's worth (MP_WALK x 30 < CURE_MP).
  run(w, 30);
  assert.deepEqual(v.hp.map(h => +h.toFixed(4)), [0.5, 0.6, 0.55, 0.7], 'not a sliver of HP regenerated');
  assert.ok(Math.abs((g.hp ?? 1) - (0.5 + 0.6 + 0.55 + 0.7) / 4) < 1e-9, 'the pool mirrors the heroes');
  assert.equal(W.resting, false, 'no campfire rest any more');
  // The old regen paths are gone: JobBattle has no regen(), and end() revives nobody.
  assert.equal((new JobBattle() as unknown as Record<string, unknown>).regen, undefined);
});

test('a worn party makes camp (GB-137): the standing heroes heal, the KO\'d stay down, then it walks on', () => {
  const { g, w, W } = world();
  peaceful(W);
  helpless(g);
  const v = V.vitalsOf(g);
  v.hp.splice(0, 4, 0.2, 0, 0.25, 0.15); v.ko[1] = true;
  V.syncPool(g);
  run(w, 1);
  assert.equal(W.resting, true, 'below REST_AT: camp');
  let n = 0;
  while (W.resting && n++ < 60) run(w, 1);
  assert.equal(W.resting, false, 'the rest ends');
  assert.ok(V.livingHp(g) >= E.REST_UNTIL, `the living are well (${V.livingHp(g).toFixed(2)})`);
  assert.equal(v.ko[1], true, 'a rest raises nobody');
  assert.equal(v.hp[1], 0);
});

test('a hero KO\'d in a fight stays KO\'d after it, through a long walk, and earns no XP', () => {
  const { g, w, W } = world();
  helpless(g);
  const jb: JobBattle = W.jobs;
  jb.begin(g, { boss: false, guardian: false, size: 1, family: 'Slime', level: 0, seed: 1, biome: 0, atSea: false });
  jb.hp[1] = 0; jb.down[1] = true; jb.hp[3] = 0.4;
  jb.end(g);
  const v = V.vitalsOf(g);
  assert.equal(v.ko[1], true); assert.equal(v.hp[1], 0); assert.equal(v.hp[3], 0.4);
  // Out in the wilds, nowhere to heal: walking alone must not bring the hero back.
  peaceful(W); W.checkHealGoal = () => {}; W.checkPlaces = () => {};
  W.jump(W.ahead(400), W.heading);
  run(w, 90);
  assert.equal(v.ko[1], true, 'still down after 90 s of walking');
  assert.equal(v.hp[1], 0);
  assert.deepEqual(V.livingOf(g), [0, 2, 3], 'the three standing share a fight\'s XP');
  // The next fight starts with that hero down.
  jb.begin(g, { boss: false, guardian: false, size: 1, family: 'Slime', level: 0, seed: 2, biome: 0, atSea: false });
  assert.equal(jb.down[1], true);
  assert.equal(jb.act(g, 1, { atk: 10, crit: false, roll: 1, special: null, foeGold: 1 }, 1).skip, true, 'a KO\'d hero takes no turn');
});

test('Raise: a White Mage of Lv 8 with the MP raises the fallen between fights; at Lv 1 she cannot', () => {
  const g = E.newGame(0, 7);
  const wm = g.heroes.findIndex(h => h.job === JOB_INDEX.whitemage);
  assert.ok(wm >= 0, 'the starting party has a White Mage');
  const v = V.vitalsOf(g), clock = V.newCareClock();
  const other = (wm + 1) % 4;
  v.ko[other] = true; v.hp[other] = 0;
  V.bagOf(g).feathers = 0;
  V.fieldCare(g, 1, clock);
  assert.equal(v.ko[other], true, 'Lv 1: no field Raise');
  assert.equal(V.needsCare(g), 'ko', 'so the party must find a healer');
  g.heroes[wm].level = V.RAISE_LV;
  v.mp[wm] = 0.3;
  V.fieldCare(g, 1, clock);
  assert.equal(v.ko[other], true, 'not enough MP yet');
  assert.equal(V.needsCare(g), null, 'a raiser is coming (MP trickles back)');
  v.mp[wm] = 1;
  const ev = V.fieldCare(g, 5, clock);
  assert.ok(ev.some(e => e.kind === 'raise' && e.target === other));
  assert.equal(v.ko[other], false);
  assert.ok(v.hp[other] >= V.RAISE_HP);
  assert.ok(v.mp[wm] < 0.5, 'Raise costs a lot of MP');
});

test('Cure costs MP; potions are drunk only when no Cure is coming', () => {
  const g = E.newGame(0, 7);
  const v = V.vitalsOf(g), clock = V.newCareClock();
  const wm = g.heroes.findIndex(h => h.job === JOB_INDEX.whitemage);
  v.hp[0] = 0.3;
  const ev = V.fieldCare(g, 1, clock);
  assert.ok(ev.some(e => e.kind === 'cure' && e.target === 0), 'the White Mage casts Cure');
  assert.ok(v.hp[0] > 0.3 && v.mp[wm] < 1);
  // No MP left: the wounded hero drinks a potion instead.
  v.mp.fill(0); v.hp[0] = 0.2;
  const before = V.bagOf(g).potions;
  const ev2 = V.fieldCare(g, 1, V.newCareClock());
  assert.ok(ev2.some(e => e.kind === 'potion' && e.target === 0));
  assert.equal(V.bagOf(g).potions, before - 1);
});

test('Phoenix Feather: used when the healer herself is down and nobody can Raise', () => {
  const g = E.newGame(0, 7);
  const v = V.vitalsOf(g);
  const wm = g.heroes.findIndex(h => h.job === JOB_INDEX.whitemage);
  v.ko[wm] = true; v.hp[wm] = 0;
  assert.equal(V.bagOf(g).feathers, V.STARTER_FEATHERS);
  const ev = V.fieldCare(g, 1, V.newCareClock());
  assert.ok(ev.some(e => e.kind === 'feather' && e.target === wm));
  assert.equal(v.ko[wm], false);
  assert.equal(V.bagOf(g).feathers, V.STARTER_FEATHERS - 1);
  // A lone KO'd fighter gets a spare feather, never the last one: then it is a walk to a church.
  const g2 = E.newGame(0, 7);
  V.vitalsOf(g2).ko[0] = true; V.vitalsOf(g2).hp[0] = 0;
  V.bagOf(g2).feathers = 2;
  V.fieldCare(g2, 1, V.newCareClock());
  assert.equal(V.vitalsOf(g2).ko[0], false, 'a spare feather');
  V.vitalsOf(g2).ko[0] = true; V.vitalsOf(g2).hp[0] = 0;
  V.fieldCare(g2, 1, V.newCareClock());
  assert.equal(V.vitalsOf(g2).ko[0], true, 'the last feather is kept');
  assert.equal(V.bagOf(g2).feathers, 1);
});

test('church: raises the fallen for a fee by level (pay what you can), heals everyone', () => {
  const g = E.newGame(0, 7);
  const v = V.vitalsOf(g);
  v.ko[0] = v.ko[3] = true; v.hp[0] = v.hp[3] = 0; v.hp[1] = 0.3;
  g.gold = 500;
  const fee = V.churchFee(g);
  assert.equal(fee, 2 * 16, 'Lv 1: 16 gold a hero');
  const r = V.church(g);
  assert.deepEqual(r.revived, [0, 3]);
  assert.equal(r.paid, fee);
  assert.equal(g.gold, 500 - fee);
  assert.ok(V.allWell(g));
  // Broke: the priest takes what there is and still raises the fallen (no death spiral).
  v.ko[2] = true; v.hp[2] = 0; g.gold = 5;
  const r2 = V.church(g);
  assert.equal(r2.paid, 5); assert.equal(g.gold, 0); assert.equal(v.ko[2], false);
  // Higher levels pay more.
  g.heroes.forEach(h => { h.level = 20; });
  assert.ok(V.churchFee(g, 1) > 100);
});

test('walking into a town: the church revives the fallen (toast), the shop restocks potions', () => {
  const { g, W, toasts } = world();
  const v = V.vitalsOf(g);
  v.ko[2] = true; v.hp[2] = 0;
  V.bagOf(g).potions = 0;
  g.gold = 300;
  const home = homeOf(g.seed);
  W.enterInterior({ id: home.id, kind: home.kind, name: home.name, region: home.region, p: home.p });
  assert.equal(v.ko[2], false, 'revived');
  assert.ok(toasts.some(t => t.title.includes('revived at')), toasts.map(t => t.title).join(' | '));
  assert.ok(V.bagOf(g).potions > 0, 'potions bought');
  assert.ok(g.gold < 300);
});

test('fairy springs: a few near home (one a short walk out), chunk places that revive and heal, then refill', () => {
  const seed = 7, s = homeSpring(seed)!;
  assert.ok(s, 'a home spring');
  const pl = planet(seed);
  assert.ok(tiles(s.p, pl.spawn) > 900 && tiles(s.p, pl.spawn) < 2200, `${tiles(s.p, pl.spawn).toFixed(0)} tiles from the start`);
  const t = tileOf(s.p);
  assert.ok(springsInChunk(seed, t.face, Math.floor(t.i / 32), Math.floor(t.j / 32)).some(x => x.id === s.id), 'in its chunk');
  const { g, W, toasts } = world(seed);
  W.jump(s.p, tangent(s.p, [0, 0, 1]));
  const v = V.vitalsOf(g);
  v.ko[1] = true; v.hp[1] = 0; v.hp[0] = 0.2;
  V.syncPool(g);
  W.checkPlaces();
  assert.equal(v.ko[1], false, 'revived');
  assert.equal(v.hp[0], 1, 'healed');
  assert.ok(toasts.some(x => x.title === `${E.heroNames[1]} was revived at the ${s.name}!`), toasts.map(x => x.title).join(' | '));
  assert.ok(W.explorer.known(s.id), 'on the Map now');
  // Refilling: right away it does nothing.
  v.ko[1] = true; v.hp[1] = 0;
  W.checkPlaces();
  assert.equal(v.ko[1], true, 'the spring is refilling');
});

test('full wipe: wake at the nearest camp, everyone up, 10% of the gold lost, a short toast', () => {
  const { g, w, W, toasts } = world();
  // Strong enough for the ring-1 lands, so that camp is a fair place to wake (else the old nearest-safe rule).
  g.heroes.forEach(h => { h.level = 20; }); g.gear.forEach(r => { r.tier = 3; });
  const camp = campsOf(g.seed).filter(c => c.ring === 1).sort((a, b) => tiles(a.p, planet(g.seed).spawn) - tiles(b.p, planet(g.seed).spawn))[0];
  unlockCamp(g.seed, g.world!, camp.id);
  W.jump(camp.p, tangent(camp.p, [0, 0, 1]));
  W.checkPlaces();
  assert.equal(g.world!.lastCamp, camp.id, 'the camp is the save point');
  // A little way on, everybody falls (Todd 2026-12-22: the party wakes at the nearest camp).
  const on = walk(camp.p, tangent(camp.p, [0, 0, 1]), 40);
  W.jump(on.p, on.f);
  g.gold = 1000;
  W.wipe();
  for (let f = 0; f < 30 * 6 && W.defeat; f++) w.update(1 / 30, 0);
  assert.equal(W.defeat, null);
  assert.ok(tiles(w.pos as V3, camp.p) < 2, 'woke at the nearest camp');
  assert.equal(g.gold, 900, 'a tenth of the gold lost');
  const v = V.vitalsOf(g);
  assert.ok(v.ko.every(k => !k) && v.hp.every(h => h < E.REST_UNTIL), 'everyone up, weak');
  const last = toasts.at(-1)!;
  assert.equal(last.title, `The party wakes up at ${camp.name}`);
  assert.ok(last.detail.includes('Lost 100 gold'), last.detail);
  // GB-137: the wake-up rest at the camp's fire plays the campfire scene, then the party walks on well.
  assert.equal(W.resting, true, 'resting at the camp fire');
  peaceful(W);
  for (let f = 0; f < 10; f++) w.update(1 / 30, 0);
  assert.equal(W.camp_.on, true, 'the campfire scene plays for the wake-up rest');
  let n = 0;
  while (W.resting && n++ < 30 * 60) w.update(1 / 30, 0);
  assert.equal(W.resting, false, 'the rest ends');
  assert.ok(v.hp.every(h => h >= E.REST_UNTIL - 1e-9), 'and the party is well');
});

test('party AI: KO\'d and unable to Raise, it heads for the nearest healer and picks no fights on the way', () => {
  const { g, w, W, toasts } = world();
  helpless(g);
  const v = V.vitalsOf(g);
  v.ko[0] = true; v.hp[0] = 0;
  V.syncPool(g);
  const home = homeOf(g.seed);
  W.explorer.record({ id: home.id, kind: home.kind, name: home.name, region: home.region, p: home.p, at: 0 });
  // Away from home a little, so there is a walk to make.
  W.jump(W.ahead(60), W.heading);
  W.nextHealCheck = 0;
  run(w, 1.2);
  assert.ok(W.healingAt, 'a healing goal');
  assert.ok(toasts.some(t => t.title.includes(W.healingAt)), toasts.map(t => t.title).join(' | '));
  // A group shows up: the party keeps clear of it.
  W.nextEnemy = 0;
  for (let f = 0; f < 100 && !W.enemy; f++) w.update(0.1, 0);
  if (W.enemy) assert.notEqual(W.enemy.pick?.choice, 'fight', 'no new fights while off to heal');
  // And it walks there and is raised: within a few minutes.
  for (let s = 0; s < 600 && v.ko[0]; s++) run(w, 1);
  assert.equal(v.ko[0], false, 'revived at the healer');
  assert.equal(W.healingAt, null);
});

test('the sled: one rider per KO\'d hero, haulers are the rest; a lone survivor walks slower', () => {
  for (let mask = 0; mask < 16; mask++) {
    const ko = [0, 1, 2, 3].map(i => !!(mask & (1 << i)));
    const p = sledPlan(ko);
    assert.equal(p.riders.length, ko.filter(Boolean).length, 'dragged == KO\'d');
    assert.equal(p.riders.length + p.haulers.length, 4);
  }
  assert.ok(sledLength(3) > sledLength(1), 'a bigger sled for three');
  assert.equal(V.dragSpeed(0), 1);
  assert.ok(V.dragSpeed(1) < 1 && V.dragSpeed(2) < V.dragSpeed(1) && V.dragSpeed(3, 1) < V.dragSpeed(2));
  assert.ok(V.dragSpeed(3, 1) >= 0.6, 'slow, not crawling');
  // The World draws the sled (overworld) without trouble, and the KO'd are on it, not in the line.
  const { g, w, W } = world();
  peaceful(W); helpless(g);
  const v = V.vitalsOf(g);
  v.ko[1] = v.ko[2] = v.ko[3] = true; v.hp[1] = v.hp[2] = v.hp[3] = 0;
  V.syncPool(g);
  for (let f = 0; f < 10; f++) { w.update(1 / 30, 0); w.draw(); }
  assert.equal(sledPlan(v.ko).riders.length, 3);
});

test('offline catch-up follows the same rules: no regen, KO\'d hauled to a church, wipes cost gold', () => {
  // No regen: a hurt, helpless party walks 30 s away.
  const g = E.newGame(0, 7); g.hometown = true;
  const { freshWorld } = W0;
  g.world = freshWorld(7);
  helpless(g);
  const v = V.vitalsOf(g);
  v.hp.fill(0.5); V.syncPool(g);
  const r0 = offlineWalk(g, 30, 1e12);
  // Any HP back must come from a healer (a Cure, a potion, a camp, a spring, a church on a detour), never the walk.
  const c0 = r0.care!;
  if (!(c0.cures + c0.potions + c0.camp + c0.spring + c0.church + c0.detours)) assert.ok(v.hp.every(h => h <= 0.5 + 1e-9), `no HP back while away: ${v.hp.map(h => h.toFixed(2))}`);
  else assert.ok(c0.detours + c0.camp + c0.cures + c0.potions > 0, 'healed by somebody');
  // The old walking regen is not used by the offline walk any more (it was hp += REGEN x TRAVEL); a
  // campfire rest is only vitals.ts campRest (the living heal, the KO'd do not).
  const src = readFileSync(new URL('../src/bigworld/offline.ts', import.meta.url), 'utf8');
  assert.ok(!/\bREGEN\b|REST_RATE|RESPAWN_HP/.test(src), 'offline.ts has no regen');
  // A KO'd hero and a known town: the party walks there and the church raises the hero (for gold).
  const g2 = E.newGame(0, 7); g2.hometown = true; g2.world = freshWorld(7); g2.gold = 200;
  helpless(g2);
  const home = homeOf(7);
  g2.world.journal = [{ id: home.id, kind: home.kind, name: home.name, region: home.region, p: home.p, at: 0 }];
  V.vitalsOf(g2).ko[0] = true; V.vitalsOf(g2).hp[0] = 0; V.syncPool(g2);
  const r = offlineWalk(g2, 600, 1e12);
  assert.ok(r.care!.detours >= 1, 'walked to a healer');
  assert.ok(r.care!.church >= 1 && r.care!.churchGold > 0, 'the church raised the fallen for a fee');
  assert.ok(r.koShare! > 0 && r.koShare! < 1, 'KO time is counted (no XP for it)');
});

test('saves: vitals and the bag survive a round trip; damaged blocks are repaired', () => {
  const g = E.newGame(0, 7);
  const v = V.vitalsOf(g);
  v.ko[2] = true; v.hp[2] = 0; v.hp[0] = 0.4; v.mp[1] = 0.25;
  V.bagOf(g).potions = 2;
  V.syncPool(g);
  const back = E.readSave(JSON.stringify(g), g.stamp);
  assert.deepEqual(back.vitals, g.vitals);
  assert.deepEqual(back.bag, g.bag);
  assert.equal(V.sanitizeVitals({ hp: ['x', 2, -1, 0.5], ko: [true, true, true, true] })!.ko.some(Boolean), false, 'never all four down in a save');
  // An old save (no vitals) loads at the old pool's level, nobody KO'd.
  const old = { ...g } as Partial<E.Game>; delete old.vitals; delete old.bag; old.hp = 0.6;
  const o = E.readSave(JSON.stringify(old), g.stamp);
  assert.ok(V.vitalsOf(o).hp.every(h => Math.abs(h - 0.6) < 1e-9) && !V.koCount(o));
  assert.equal(V.bagOf(o).potions, V.STARTER_POTIONS);
});

