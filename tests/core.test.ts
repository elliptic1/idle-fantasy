import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generate, TYPES, LEVEL_TIERS } from '../src/sprite-forge.js';
import * as E from '../src/economy';
import { gearFeel, guardOf, matClass } from '../src/gear-fx';
import { isMagic, MAGIC_JOBS, REGIONS, SPELLS } from '../src/content';

const pixKey = (px: Uint8ClampedArray) => Buffer.from(px).toString('base64');

test('forge: deterministic, readable icons, a new look and a new name at every level', () => {
  for (const seed of ['alpha', 'zeta-9:4']) {
    for (const type of TYPES) {
      let prev = '';
      const names = new Set<string>();
      for (let level = 1; level <= 600; level++) {
        const it = generate(seed, type, level, 2);
        const key = pixKey(it.pixels);
        assert.notEqual(key, prev, `${seed} ${type} ${level} looks like level ${level - 1}`);
        prev = key;
        assert.ok(!names.has(it.name), `${seed} ${type} name repeats: ${it.name}`);
        names.add(it.name);
        if (level % 50 === 1) {
          assert.ok(it.kind.filter(k => k === 1).length >= 15, 'enough body pixels to read');
          for (let i = 0; i < it.size; i++) {   // nothing solid touches the icon edge
            for (const j of [i, i * it.size, (i + 1) * it.size - 1, (it.size - 1) * it.size + i]) assert.notEqual(it.kind[j], 1);
          }
          assert.equal(it.palette.metal.length, 4);
        }
      }
    }
  }
  // Same seed, type, level and rarity: identical (also after the memo is cycled).
  const a = generate('det', 'sword', 321, 3);
  for (let i = 0; i < 500; i++) generate('flush', 'axe', i + 1);
  const b = generate('det', 'sword', 321, 3);
  assert.equal(pixKey(a.pixels), pixKey(b.pixels));
  assert.equal(a.name, b.name);
  assert.ok(TYPES.includes('cloak'));
  assert.equal(LEVEL_TIERS.length, 8);
});

test('forge: no level cap; names stay unique far past 1000', () => {
  for (const type of ['sword', 'cloak', 'ring'] as const) {
    const names = new Set<string>();
    for (let level = 900; level < 3900; level++) names.add(generate('hi', type, level, 5).name);
    assert.equal(names.size, 3000, `${type}: every level from 900 to 3899 has its own name`);
    const looks = new Set([10_000, 10_001, 1_000_000, 1_000_001].map(l => pixKey(generate('hi', type, l, 5).pixels)));
    assert.equal(looks.size, 4, 'very high levels still change');
  }
  assert.match(generate('hi', 'sword', 1_000 + 2_000_000, 5).name, / Mk [IVXLCDM]+$/);
  assert.equal(generate('hi', 'sword', 5e9).level, 1e9);
});

test('XP is divided evenly and levels heroes by itself (Todd 2026-12-27); gold upgrades items only when tapped', () => {
  const g = E.newGame(0, 1);
  const cost = E.levelCost(1);
  E.earnXp(g, 4 * cost - 4); E.earnGold(g, 10_000);
  assert.deepEqual(g.heroes.map(h => [h.level, h.xp]), Array(4).fill([1, cost - 1]), 'one short of a level each');
  E.earnXp(g, 40);
  assert.deepEqual(g.heroes.map(h => [h.level, h.xp]), Array(4).fill([2, 9]), 'the rest counts toward the next level');
  assert.equal(g.xp, 0, 'nothing waits in a pool');
  assert.equal(g.xpTotal, 4 * cost + 36);
  assert.equal(g.gold, 10_000, 'levelling costs no gold');
  assert.equal(g.gear[0].level, 1, 'gold is never auto-spent');
  const gc = E.upgradeCost(0, g.gear[0]);
  assert.ok(E.upgrade(g, 0));
  assert.equal(g.gold, 10_000 - gc);
  assert.equal(g.gear[0].level, 2);
});

test('fight XP is divided among the heroes still standing: the fallen get none, the others more', () => {
  const g = E.newGame(0, 1);
  E.earnXp(g, 90, 'battle', [0, 2, 3]);
  assert.deepEqual(g.heroes.map(h => h.xp ?? 0), [30, 0, 30, 30]);
});

test('an older save: its unspent XP pool is shared out once', () => {
  const g = E.newGame(0, 1);
  g.xp = 4 * E.levelCost(1);
  E.shareOldPool(g); E.shareOldPool(g);
  assert.equal(g.xp, 0);
  assert.deepEqual(g.heroes.map(h => [h.level, h.xp]), Array(4).fill([2, 0]));
});

test('XP stops at the engine bound; Upgrade best drains gold but respects renown caps', () => {
  const g = E.newGame(0, 2);
  E.earnXp(g, 1e9); E.earnGold(g, 1e9);
  assert.ok(g.heroes.every(h => h.level === E.levelCap(g)));
  assert.ok(E.upgradeBest(g) > 0);
  assert.ok(g.gear.every(r => r.level === E.gearCap(g)));
  assert.equal(E.upgradeBest(g), 0);
});

test('spells unlock with hero level and every name is original to this game', () => {
  const h = { job: 3, level: 1 };
  assert.equal(E.spells(h).length, 0);
  h.level = 30;
  assert.deepEqual(E.spells(h).map(s => s.name), ['Ember Dart', 'Frost Needle', 'Storm Lash', 'Starfall']);
  const banned = /(aga|ara)$|^(fire|blizzard|thunder|cure|holy|flare|ultima|meteor)$/i;
  for (const s of SPELLS.flat()) assert.ok(!banned.test(s.name), s.name);
  assert.equal(REGIONS.length, 10);
});

test('renown: watched wins raise the gear cap (hero level has none); levels are continuous and stay readable', () => {
  const g = E.newGame(0, 3);
  assert.equal(E.levelCap(g), E.MAX_HERO_LEVEL, 'no hero level cap (Todd 2026-12-11), only the engine bound');
  assert.ok(!E.recordKill(g, 0.4));
  assert.ok(E.recordKill(g, 2.4));
  assert.equal(g.renown, 2);
  assert.equal(E.gearCap(g), 10 + 12 * 2);
  assert.equal(E.levelCap(g), E.MAX_HERO_LEVEL);
  assert.ok(!E.recordKill(g, 1.9), 'renown never drops');
  assert.equal(E.encounterLevel(3, 2), 3);
  assert.equal(E.encounterLevel(1, 6), 4.5, 'party floor keeps old lands worth fighting');
  assert.ok(E.monsterHp(2.5, 1) > E.monsterHp(2, 1) && E.monsterHp(2.5, 1) < E.monsterHp(3, 1));
  assert.ok(E.monsterHp(30, 3) < Number.MAX_SAFE_INTEGER, 'deep levels stay finite');
  // Party power: a normal foe at level P falls in about 4 s.
  E.earnXp(g, 1e7);
  const P = E.partyPower(g);
  assert.ok(Math.abs(E.monsterHp(P, 1) / E.partyDps(g) - 4) < 0.05);
});

test('offline (t423u, tapered 2026-12-10): full 2 h, then 0.4 rate, credit stops at 8 h away (4.4 equivalent hours)', () => {
  const H = 3600, near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, `${a} vs ${b}`);
  assert.equal(E.effectiveSeconds(1 * H), 1 * H);
  assert.equal(E.effectiveSeconds(2 * H), 2 * H);
  near(E.effectiveSeconds(4 * H), 2.8 * H);
  near(E.effectiveSeconds(8 * H), 4.4 * H);
  near(E.effectiveSeconds(24 * H), 4.4 * H);
  near(E.MAX_EFFECTIVE_HOURS, 4.4);
  assert.equal(E.effectiveSeconds(15 * 24 * H), E.effectiveSeconds(48 * H));
});

test('15 days away never raises renown; its XP reaches the heroes on collect, once', () => {
  const g = E.newGame(0, 4);
  g.renown = 3;   // past the early-game 4-hour cap
  const day = 86_400_000;
  E.settleAbsence(g, 15 * day);
  const p = g.pending!;
  assert.ok(p && p.capped);
  assert.ok(Math.abs(p.effective - E.MAX_EFFECTIVE_HOURS * 3600) < 1e-6);
  assert.equal(g.renown, 3);
  assert.deepEqual(g.heroes.map(h => h.level), [1, 1, 1, 1]);
  const xp = p.xp;
  const loaded = E.readSave(JSON.stringify(g), 15 * day);
  assert.deepEqual(loaded.pending, g.pending);
  assert.ok(E.collect(loaded));
  assert.equal(loaded.xpTotal, xp);
  assert.ok(loaded.heroes.every(h => h.level > 1 && h.level === loaded.heroes[0].level), 'all four level alike');
  assert.equal(E.collect(loaded), null);
  assert.equal(loaded.xpTotal, xp);
});

test('repeated peeks cannot reset the offline taper', () => {
  const day = 86_400_000;
  const a = E.newGame(0, 5);
  a.renown = 3;
  E.settleAbsence(a, 3 * day);
  const b = E.newGame(0, 5);
  b.renown = 3;
  for (let t = 6 * 3_600_000; t <= 3 * day; t += 6 * 3_600_000) E.settleAbsence(b, t);
  assert.ok(Math.abs(a.pending!.effective - b.pending!.effective) < 1);
});

test('backwards clock leaves the high-water timestamp intact; bad saves reset', () => {
  const g = E.newGame(450_000);
  E.settleAbsence(g, 1);
  assert.equal(g.stamp, 450_000);
  assert.equal(g.pending, null);
  assert.equal(E.readSave('{', 321).stamp, 321);
  assert.equal(E.readSave(JSON.stringify({ ...g, renown: -1 }), 450_000).renown, 0);
  assert.equal(E.readSave(JSON.stringify({ ...g, world: { p: [0, 0, 0], f: [1, 0, 0] } }), 450_000).xp, 0, 'corrupt world block resets safely');
});

test('found loot waits in the stash until equipped; paid grants equip; numbers stay readable', () => {
  const g = E.newGame(0, 6);
  assert.deepEqual(E.loot(g, 0, 2), { equipped: false, stashed: true, gold: 0 });
  assert.equal(g.gear[0].tier, 1, 'no auto-equip: power only rises when the player acts');
  assert.deepEqual(E.stashed(g), [0]);
  assert.ok(E.equipFound(g, 0));
  assert.equal(g.gear[0].tier, 2);
  assert.deepEqual(E.stashed(g), []);
  const r = E.loot(g, 0, 1);
  assert.ok(!r.equipped && !r.stashed && r.gold > 0);
  assert.ok(E.loot(g, 1, 3, true).equipped, 'paid grants equip directly');
  assert.ok(E.lootTier(0, 0) <= E.tierCap(0) + 1 && E.lootTier(0, 99) >= 1);
  assert.ok(E.monsterXp(g, 9, 3) < 1e9, 'endgame boss XP stays far below billions');
});

test('fights hurt: damage scales with level, offence and defence both matter', () => {
  const g = E.newGame(0, 6);
  const P = E.partyPower(g);
  const even = E.fightDamage(g, P, 1);
  assert.ok(even > 0.04 && even < 0.12, `even fight costs ${even}`);
  assert.ok(E.fightDamage(g, P + 0.5, 1) > even * 2.5, 'half a level above hurts a lot more');
  assert.ok(E.fightDamage(g, P + 0.5, 2) > 0.7, 'a great foe above the party nearly wipes it');
  assert.ok(E.fightDamage(g, P - 1.5, 1) < 0.01, 'the party floor is safe');
  const before = E.fightDamage(g, 2, 1);
  for (const i of [1, 4, 7, 10]) g.gear[i] = { tier: 8, level: 45 };   // +52%: gear tops out near +60% since 2026-12-27
  assert.ok(E.fightDamage(g, 2, 1) < before * 0.6, 'armor reduces damage');
});

test('format abbreviates six-digit values without scientific notation or rounding into the next unit', () => {
  assert.equal(E.format(1234), '1,234');
  assert.equal(E.format(2_320_000), '2.32M');
  assert.equal(E.format(100_000), '100K');
  assert.equal(E.format(193_137), '193K');
  assert.equal(E.format(999_999), '999K');
  assert.equal(E.format(99_999), '99.9K');
  assert.equal(E.format(9_999), '9,999');
  assert.equal(E.format(12_345), '12.3K');
  assert.equal(E.format(4_567_890), '4.56M');
  assert.equal(E.format(1_200_000_000), '1.2B');
  assert.equal(E.format(7e12), '7T');
  assert.equal(E.format(3.14e15), '3.14Qa');
  assert.equal(E.format(999_999_999), '999M');
  assert.equal(E.format(-12_345), '-12.3K');
  assert.ok(E.format(1e40).length <= 8);
  assert.equal(E.format(1_000_000), '1M');
});

test('IAP: grants never spend gold, never pass gates; tokens grant once', async () => {
  const { PRODUCTS } = await import('../src/iap/catalog');
  assert.equal(new Set(PRODUCTS.map(p => p.id)).size, PRODUCTS.length);
  assert.ok(PRODUCTS.every(p => p.id.startsWith('com.tbse.idlefantasy.')));
  assert.equal(PRODUCTS.filter(p => !p.consumable).map(p => p.id).join(), 'com.tbse.idlefantasy.bundle.starter');
  const g = E.newGame(0, 9);
  const before = E.rates(g);
  const tome = E.applyGrant(g, { xpHours: 8 }); // legacy hours grant (the shop now sells packs: iap/packs.ts)
  assert.equal(tome.xp, Math.floor(8 * 3600 * before.xp));
  assert.equal(tome.gold, 0);
  assert.equal(g.xpTotal, tome.xp);
  assert.equal(new Set(g.heroes.map(h => `${h.level} ${h.xp}`)).size, 1, 'purchased XP goes to all four alike');
  for (let i = 0; i < 20; i++) E.applyGrant(g, { skipHours: 4 });
  assert.equal(g.renown, 0, 'time skips never raise renown');
  assert.ok(g.gear.every(r => r.tier <= E.tierCap(0)), 'loot from skips respects tier caps');
  assert.ok(E.markGranted(g, 'tok-1'));
  assert.ok(!E.markGranted(g, 'tok-1'));
  const loaded = E.readSave(JSON.stringify(g), 0);
  assert.ok(!E.markGranted(loaded, 'tok-1'), 'ledger survives reload');
  const legacy = JSON.parse(JSON.stringify(g)); delete legacy.iap;
  assert.deepEqual(E.readSave(JSON.stringify(legacy), 0).iap, { granted: [], owned: [] });
});

test('v2 (1.0) saves migrate to v3: progress, purchases and settings kept, backup written once', async () => {
  const { placeForRegion } = await import('../src/bigworld/place');
  const { terrain, planet, BLOCKED, WATER, danger } = await import('../src/bigworld/gen');
  const v2 = {
    version: 2, seed: 1337, xp: 48250, gold: 21300, xpTotal: 900000, goldTotal: 500000, distance: 9120, x: 0.4, z: 2280,
    heroes: [{ job: 0, level: 31 }, { job: 1, level: 30 }, { job: 2, level: 29 }, { job: 3, level: 31 }],
    gear: Array.from({ length: 12 }, (_, i) => ({ level: 10 + i, tier: 1 + (i % 4) })),
    region: 4, unlocked: 4, kills: [24, 24, 24, 24, 13, 0, 0, 0, 0, 0], totalKills: 340, chests: 22,
    muted: true, music: false, introSeen: true, stamp: 1000, pending: null,
    iap: { granted: ['tok-a', 'tok-b'], owned: ['com.tbse.idlefantasy.bundle.starter'] },
  };
  const raw = JSON.stringify(v2);
  const store = new Map<string, string>([[E.SAVE_KEY, raw]]);
  const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
  const place = (r: number, seed: number) => ({ ...placeForRegion(seed, r) });
  const g = E.loadSave(storage, 1000, place);
  assert.equal(store.get(E.BACKUP_KEY), raw, 'raw v2 JSON backed up');
  assert.equal(g.version, 4); // v2 -> v3 -> v4 (jobs)
  for (const k of ['seed', 'distance', 'totalKills', 'chests', 'muted', 'music', 'introSeen', 'stamp'] as const) {
    assert.deepEqual(g[k], v2[k], k);
  }
  // t423u: the pools move onto the small-numbers curve (same buying power, smaller numbers).
  assert.equal(g.econ, E.ECON_SCALE);
  for (const k of ['xp', 'gold', 'xpTotal', 'goldTotal'] as const) assert.ok(g[k] > 0 && g[k] < v2[k], `${k} ${g[k]} rescaled from ${v2[k]}`);
  assert.deepEqual(g.heroes, v2.heroes);
  assert.deepEqual(g.gear, v2.gear);
  assert.deepEqual(g.iap, v2.iap, 'IAP ledger untouched');
  assert.equal(g.renown, 4, 'renown = unlocked');
  assert.equal(E.gearCap(g), 10 + 12 * 4);
  assert.deepEqual(g.legacy, { region: 4, unlocked: 4, kills: v2.kills, x: 0.4, z: 2280, distance: 9120 });
  const t = terrain(1337, g.world!.p);
  assert.ok(!BLOCKED[t] && !WATER[t], 'placed on walkable land');
  // World rev 7: the old world is re-laid on the big planet; the party starts again at home, knowing
  // home and the three nearby places (design §11.8). Renown, heroes and gear are kept (above).
  assert.equal(g.world!.gen, 7);
  assert.ok(danger(1337, g.world!.p, planet(1337).spawn) < 0.5, 'back at home');
  assert.equal(g.world!.rumored?.filter(id => !id.startsWith('camp:')).length, 3);   // (+ the nearest castle camps)
  assert.ok(g.world!.journal?.some(j => j.id === 'pl:0'), 'home visited');
  assert.ok(g.world!.relaid, 'the player is told once');
  // A second load (now v3) keeps the backup and round-trips.
  store.set(E.SAVE_KEY, JSON.stringify(g));
  store.set(E.BACKUP_KEY, 'original');
  const again = E.loadSave(storage, 1000, place);
  assert.equal(store.get(E.BACKUP_KEY), 'original', 'backup is written only once');
  assert.deepEqual(again.world!.p, g.world!.p);
  assert.deepEqual(again.iap, v2.iap);
  // Pending away summaries survive migration.
  const away = E.readSave(JSON.stringify({ ...v2, pending: { seconds: 7200, effective: 7200, xp: 10, gold: 5, kills: 3, loot: [], region: 4, capped: false } }), 1000, place);
  assert.equal(away.pending!.level, 4);
  assert.ok(E.collect(away));
});

test('offline walk: tile by tile for 600 tiles then the coarse walk, reveals fog, same fights and wipes as live play', async () => {
  const { offlineWalk, farming, FARM_RETRY } = await import('../src/bigworld/offline');
  const { SPEED_MAX } = await import('../src/bigworld/level-gap');
  const { planet, danger } = await import('../src/bigworld/gen');
  const { angle, RADIUS, tangent } = await import('../src/bigworld/sphere');
  const seed = 2024;
  const pl = planet(seed);
  const g = E.newGame(0, seed);
  // A party that has levelled a little (a fresh one stalls a few thousand tiles out: design §12.3).
  g.heroes.forEach(h => h.level = 10);
  g.world = { p: pl.spawn, f: tangent(pl.spawn, [0, 0, 1]) };
  const r = offlineWalk(g, 8 * 3600, 1e12);
  // Rev 7: real travel. 8 h at the idle pace (IDLE_PACE tiles/s, terrain and sea change it) is ~23,000 tiles,
  // unless the frontier stops the party first.
  // [level-gap] A party far over the home lands walks them faster (up to SPEED_MAX).
  assert.ok(r.walked > 600 && r.walked <= 8 * 3600 * 0.8 * 1.6 * SPEED_MAX + 600, `walked ${r.walked}`);
  assert.ok(r.cells > 50);
  assert.ok(angle(g.world.p, pl.spawn) * RADIUS <= r.walked + 1);
  assert.ok((g.world.trail?.length ?? 0) >= 2, 'the path is sampled for the Map');
  // A short absence stays within the tile-by-tile walk.
  const near = E.newGame(0, seed);
  near.world = { p: pl.spawn, f: tangent(pl.spawn, [0, 0, 1]) };
  const short = offlineWalk(near, 300, 1e12);
  assert.ok(short.walked > 50 && short.walked <= 600, `short walk ${short.walked}`);
  assert.ok(g.hp! > 0 && g.hp! <= 1);
  // A weak party dropped near the antipode is beaten, regroups far back, and ends up farming.
  const far = E.newGame(0, seed);
  const anti = [-pl.spawn[0], -pl.spawn[1], -pl.spawn[2]] as [number, number, number];
  far.world = { p: anti, f: tangent(anti, [1, 0, 0]) };
  const lost = offlineWalk(far, 4 * 3600, 1e12);
  // Rev 7: the retreat goes all the way back to lands it can handle (two zones under its power), so one wipe is enough.
  assert.ok(lost.wipes >= 1, `wipes ${lost.wipes}`);
  assert.ok(danger(seed, far.world.p, pl.spawn) < 3, 'regrouped in easier lands');
  const last = far.world.wipes!.at(-1)!;
  far.world.farm = true; // the sim may have let it lapse after FARM_RETRY; re-arm and check both edges
  assert.ok(farming(far.world, E.partyPower(far), last + 60_000), 'repeated wipes switch on farm mode');
  assert.ok(!farming(far.world, E.partyPower(far), last + FARM_RETRY + 1), 'farm mode lapses so a capped party retries');
  assert.ok(far.world.camp, 'camp recorded');
});

test('a party that never spends stalls near the start, even left running for two days', async () => {
  // Rev 7: the frontier of an unspent party is a few hours' walk out (danger ~0.7 at ~1.5% of the way
  // to the antipode); the walk turns along it instead of pushing on.
  const { offlineWalk } = await import('../src/bigworld/offline');
  const { planet } = await import('../src/bigworld/gen');
  const { angle, RADIUS, tangent } = await import('../src/bigworld/sphere');
  const seed = 7;
  const pl = planet(seed);
  const g = E.newGame(0, seed);
  g.world = { p: pl.spawn, f: tangent(pl.spawn, [0, 0, 1]) };
  let max = 0;
  for (let k = 0; k < 48; k++) {
    offlineWalk(g, 3600, 1e12 + k * 3600_000, Infinity);
    max = Math.max(max, angle(g.world.p, pl.spawn) * RADIUS);
  }
  assert.ok(max < 60_000, `never-spending party reached ${Math.round(max)} tiles (antipode is ~1,640,000)`);
  assert.equal(E.partyPower(g), E.partyPower(E.newGame(0, seed)), 'no power without spending');
});

test('module hooks: event bus isolates handlers, rewards and versioned module state', async () => {
  const { EventBus } = await import('../src/bigworld/events');
  const bus = new EventBus();
  const seen: number[] = [];
  const off = bus.on('kill', e => seen.push(e.dangerTier));
  bus.on('kill', () => { throw new Error('bad handler'); });
  const err = console.error; console.error = () => {};
  bus.emit('kill', { monsterType: 'Slime', regionId: 1, dangerTier: 3, atSea: false, size: 1 });
  off();
  bus.emit('kill', { monsterType: 'Slime', regionId: 1, dangerTier: 4, atSea: false, size: 1 });
  console.error = err;
  assert.deepEqual(seen, [3]);

  const g = E.newGame(0, 5);
  E.grantXp(g, 10.7); E.grantGold(g, -5);
  assert.equal(g.xpTotal, 10); assert.equal(g.gold, 0);
  const r = E.grantGear(g, 99);
  assert.ok(r.equipped || r.gold >= 0);

  const a = E.moduleState(g, 'quests', 1, { done: [] as string[] });
  a.done.push('q1');
  const json = JSON.parse(JSON.stringify(g));
  const b = E.moduleState(json, 'quests', 2, { done: [] as string[], titles: [] as string[] });
  assert.deepEqual(b.done, ['q1']);
  assert.deepEqual(b.titles, []);
  assert.equal(b.version, 2);
  const back = E.readSave(JSON.stringify(json), Date.now());
  assert.deepEqual((back.modules!.quests as { done: string[] }).done, ['q1']);
});

test('music context adapter maps world ambience to the director shape', async () => {
  const { musicContextOf } = await import('../src/bigworld/music-context');
  const base = { region: 4, neighbor: 9, biome: 1, neighborBiome: 4, mix: 0.3, danger: 6, power: 5, atSea: false, inTown: false, port: false,
    inDungeon: false, dread: false, inBattle: false, battleKind: 'none' as const, boss: false, foeSize: 0 };
  const c = musicContextOf(base);
  assert.deepEqual(c.blend, { to: 4, mix: 0.3 });
  assert.equal(c.area, 1);
  assert.ok(Math.abs(c.danger - 2 / 3) < 0.01);
  assert.equal(musicContextOf({ ...base, neighborBiome: 1 }).blend, null);
  assert.equal(musicContextOf({ ...base, inBattle: true, battleKind: 'guardian', boss: true, atSea: true, foeSize: 3 }).battleKind, 'seaGuardian');
  assert.equal(musicContextOf({ ...base, inBattle: true, battleKind: 'normal', foeSize: 2 }).battleKind, 'elite');
});

test('rounds: speed order, no one-shots, guardian check unchanged, underpowered parties lose', async () => {
  const C = await import('../src/combat');
  const E = await import('../src/economy');
  const g = E.newGame(0, 5);
  // Speed order: a higher-level hero acts before slower ones (levels bring speed, not armor); the foe is actor 4.
  g.heroes[2].level = 20;
  const order = C.turnOrder(g, 0, 0, false, []);
  assert.equal(order.length, 5);
  assert.equal(order[0], 2);
  assert.ok(order.includes(4));
  // Overpowered party in region 0: HP is raised so the foe still lasts a full round (MIN_ROUNDS).
  for (const h of g.heroes) h.level = 40;
  const hp = C.battleHp(g, 0, 1);
  const sim = C.roundSim(g, hp, false, E.BOSS_TIME);
  assert.ok(hp / (E.partyDps(g) * sim) >= 1 - 1e-9);
  // Guardian rounds cover exactly the old time limit.
  assert.equal(C.roundSim(g, 1, true, E.BOSS_TIME) * C.BOSS_ROUNDS, E.BOSS_TIME);
  // A fresh party deep in region 6 takes heavy hits; at par far lighter.
  const weak = E.newGame(0, 5);
  assert.ok(C.expectedFight(weak, 6, 'normal').hit > 3 * C.expectedFight(g, 0, 'normal').hit);
});

test('treasure reveal: timings by rarity, sounds, skip, cancel', async () => {
  const { TreasureReveal, rarityOf } = await import('../src/treasure');
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8].map(t => rarityOf(t).name),
    ['Common', 'Uncommon', 'Rare', 'Rare', 'Epic', 'Epic', 'Legendary', 'Legendary']);
  const run = (tier: number, skipAt = -1) => {
    const r = new TreasureReveal();
    const sounds: string[] = [];
    let done = 0, t = 0;
    r.start({ tier, reward: { kind: 'gold', text: '+5 gold' }, sound: s => sounds.push(s), onDone: () => done++ });
    while (r.busy && t < 8) { if (skipAt >= 0 && t >= skipAt && t < skipAt + 0.01) r.skip(); r.update(1 / 120); t += 1 / 120; }
    return { t, sounds, done };
  };
  const common = run(1), rare = run(3), epic = run(5);
  // Twice the 1.0 timings (Todd: a savoured moment): 2.8 / 3.2 / 3.6 s.
  assert.ok(Math.abs(common.t - 2.8) < 0.02 && Math.abs(rare.t - 3.2) < 0.02 && Math.abs(epic.t - 3.6) < 0.02, `${common.t} ${rare.t} ${epic.t}`);
  // Every beat is stretched, not just the hold: the lid pops at 0.6 s and the prize sound at 0.76 s.
  const beats = new TreasureReveal(), heard: [string, number][] = [];
  let bt = 0;
  beats.start({ tier: 1, reward: { kind: 'gold', text: '+5' }, sound: s => heard.push([s, bt]) });
  while (beats.busy) { beats.update(1 / 120); bt += 1 / 120; }
  assert.ok(Math.abs(heard[0][1] - 0.6) < 0.02 && Math.abs(heard[1][1] - 0.76) < 0.02, JSON.stringify(heard));
  assert.deepEqual(common.sounds, ['chest', 'coin']);
  assert.equal(common.done, 1);
  const skipped = run(5, 0.1);
  assert.ok(skipped.t < 0.4, `skip finishes quickly (${skipped.t})`);
  assert.deepEqual(skipped.sounds, ['chest']);
  assert.equal(skipped.done, 1);
  const r = new TreasureReveal();
  r.start({ tier: 1, reward: { kind: 'gold', text: '+1' }, onDone: () => assert.fail('cancel must not call onDone') });
  r.cancel();
  assert.equal(r.busy, false);
  assert.equal(r.update(1), false);
});

test('not everybody has everything: only magic jobs know spells', () => {
  for (const [job, list] of SPELLS.entries()) {
    for (const s of list) {
      if (!MAGIC_JOBS.includes(job)) assert.ok(!isMagic(s.element), `job ${job} (non-mage) must not cast ${s.name} (${s.element})`);
    }
  }
  assert.ok(SPELLS[3].some(s => isMagic(s.element)), 'the Arcanist still casts');
});

test('gear feel: material, element and type drive swing, trail, impact, hit-stop and sound', () => {
  assert.equal(matClass('wood'), 'wood');
  assert.equal(matClass('v_iron_3'), 'iron');
  assert.equal(matClass('p_metal_200_50_50'), 'alloy');
  const find = (pred: (f: ReturnType<typeof gearFeel>) => boolean, from: number, to: number) => {
    for (let s = 0; s < 40; s++) for (let l = from; l <= to; l++) { const f = gearFeel(`fx${s}`, 0, 'sword', l, 1); if (pred(f)) return f; }
    throw new Error('not found');
  };
  const wood = find(f => f.mat === 'wood', 1, 4);
  const iron = find(f => f.mat === 'iron', 1, 4);
  const fire = find(f => f.el === 'fire', 50, 600);
  assert.equal(wood.trail, 0); assert.equal(wood.impact, 'thunk'); assert.equal(wood.sfx, 'thunk');
  assert.equal(iron.trail, 1); assert.equal(iron.impact, 'spark'); assert.equal(iron.sfx, 'clang');
  assert.equal(fire.trail, 3); assert.equal(fire.impact, 'fire'); assert.ok(fire.linger > 0); assert.equal(fire.sfx, 'sizzle');
  assert.ok(wood.windup > iron.windup * 0.95, 'wood winds up at least as long as iron');
  // Axes are heavier than daggers: longer wind-up and more hit-stop.
  const axe = gearFeel('w', 0, 'axe', 30, 3), dagger = gearFeel('w', 0, 'dagger', 30, 3);
  assert.ok(axe.windup > dagger.windup && axe.hitStop > dagger.hitStop);
  // Calm: hit-stop stays short, timings stay inside the attack window, at any level.
  for (const l of [1, 7, 60, 333, 5000, 1e6]) for (const t of ['sword', 'axe', 'spear', 'dagger', 'staff'] as const) {
    const f = gearFeel('calm', 0, t, l, 4);
    assert.ok(f.hitStop > 0.02 && f.hitStop <= 0.095, `${t} ${l} hit-stop ${f.hitStop}`);
    assert.ok(f.windup + f.snap < 0.62 && f.sparks <= 16 && f.trailLen <= 9);
  }
  // Deterministic, and it keeps changing level to level.
  assert.deepEqual(gearFeel('d', 3, 'spear', 77, 2), gearFeel('d', 3, 'spear', 77, 2));
  let same = 0;
  for (let l = 2; l < 300; l++) {
    const a = gearFeel('v', 0, 'sword', l - 1, 3), b = gearFeel('v', 0, 'sword', l, 3);
    if (a.windup === b.windup && a.arc === b.arc && a.sparks === b.sparks && a.trailColor === b.trailColor) same++;
  }
  assert.equal(same, 0, 'neighbouring levels never feel identical');
  // Guards: shields and plate deflect, padded armour puffs.
  assert.equal(guardOf(gearFeel('g', 4, 'shield', 40, 3)).kind, 'shield');
  const kinds = new Set<string>();
  for (let l = 1; l < 200; l += 7) kinds.add(guardOf(gearFeel('g', 1, 'armor', l, 3)).kind);
  assert.ok(kinds.has('cloth') && (kinds.has('plate') || kinds.has('chain')));
});
