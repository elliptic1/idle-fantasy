import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { generate, TYPES, LEVEL_TIERS } from '../src/sprite-forge.js';
import * as E from '../src/economy';
import { isMagic, MAGIC_JOBS, REGIONS, SPELLS } from '../src/content';

test('forge matches the reference pixels, kind buffer, and names for all tiers', () => {
  const html = readFileSync(new URL('../design/sprite-forge.html', import.meta.url), 'utf8');
  const ref = {};
  runInNewContext(html.match(/<script id="forge">([\s\S]*?)<\/script>/)![1], ref);
  for (const seed of ['alpha', 'zeta-9', '12345']) {
    for (const type of TYPES) {
      const seen = new Set();
      for (const level of LEVEL_TIERS) {
        const actual = generate(seed, type, level);
        const expected = (ref as { SpriteForge: { generate: typeof generate } }).SpriteForge.generate(seed, type, level);
        const key = Buffer.from(actual.pixels).toString('base64');
        assert.equal(key, Buffer.from(expected.pixels).toString('base64'));
        assert.equal(actual.name, expected.name);
        assert.deepEqual(Buffer.from(actual.kind), Buffer.from(expected.kind));
        assert.ok(actual.kind.filter(k => k === 1).length >= 15);
        for (let i = 0; i < actual.size; i++) {
          for (const j of [i, i * actual.size, (i + 1) * actual.size - 1, (actual.size - 1) * actual.size + i]) {
            assert.notEqual(actual.kind[j], 1);
          }
        }
        assert.ok(!seen.has(key));
        seen.add(key);
      }
      assert.deepEqual(generate(seed, type, 51).pixels, generate(seed, type, 54).pixels);
    }
  }
});


test('XP levels heroes only when tapped; gold upgrades items only when tapped', () => {
  const g = E.newGame(0, 1);
  E.earnXp(g, 10_000); E.earnGold(g, 10_000);
  assert.equal(g.heroes[0].level, 1, 'earning never auto-levels');
  assert.equal(g.gear[0].level, 1, 'earning never auto-upgrades');
  const cost = E.levelCost(1);
  assert.ok(E.levelUp(g, 0));
  assert.equal(g.heroes[0].level, 2);
  assert.equal(g.xp, 10_000 - cost);
  assert.equal(g.gold, 10_000, 'levelling spends XP, not gold');
  const gc = E.upgradeCost(0, g.gear[0]);
  assert.ok(E.upgrade(g, 0));
  assert.equal(g.gold, 10_000 - gc);
  assert.equal(g.gear[0].level, 2);
});

test('Level all and Upgrade best drain pools but respect renown caps', () => {
  const g = E.newGame(0, 2);
  E.earnXp(g, 1e9); E.earnGold(g, 1e9);
  assert.ok(E.levelAll(g) > 0);
  assert.ok(g.heroes.every(h => h.level === E.levelCap(g)));
  assert.ok(E.upgradeBest(g) > 0);
  assert.ok(g.gear.every(r => r.level === E.gearCap(g)));
  assert.equal(E.levelAll(g), 0);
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

test('renown: watched wins raise the caps; levels are continuous and stay readable', () => {
  const g = E.newGame(0, 3);
  assert.equal(E.levelCap(g), 12);
  assert.ok(!E.recordKill(g, 0.4));
  assert.ok(E.recordKill(g, 2.4));
  assert.equal(g.renown, 2);
  assert.equal(E.levelCap(g), 32);
  assert.ok(!E.recordKill(g, 1.9), 'renown never drops');
  assert.equal(E.encounterLevel(3, 2), 3);
  assert.equal(E.encounterLevel(1, 6), 4.5, 'party floor keeps old lands worth fighting');
  assert.ok(E.monsterHp(2.5, 1) > E.monsterHp(2, 1) && E.monsterHp(2.5, 1) < E.monsterHp(3, 1));
  assert.ok(E.monsterHp(30, 3) < Number.MAX_SAFE_INTEGER, 'deep levels stay finite');
  // Party power: a normal foe at level P falls in about 4 s.
  E.earnXp(g, 1e7); E.levelAll(g);
  const P = E.partyPower(g);
  assert.ok(Math.abs(E.monsterHp(P, 1) / E.partyDps(g) - 4) < 0.05);
});

test('offline: full 8h, tapering, hard cap at 48h away (24.8 equivalent hours)', () => {
  const H = 3600;
  assert.equal(E.effectiveSeconds(4 * H), 4 * H);
  assert.equal(E.effectiveSeconds(8 * H), 8 * H);
  assert.ok(Math.abs(E.effectiveSeconds(24 * H) - 17.6 * H) < 1e-6);
  assert.ok(Math.abs(E.MAX_EFFECTIVE_HOURS - 24.8) < 1e-9);
  assert.equal(E.effectiveSeconds(15 * 24 * H), E.effectiveSeconds(48 * H));
});

test('15 days away never raises renown or applies levels; pools are added on collect', () => {
  const g = E.newGame(0, 4);
  const day = 86_400_000;
  E.settleAbsence(g, 15 * day);
  const p = g.pending!;
  assert.ok(p && p.capped);
  assert.ok(Math.abs(p.effective - E.MAX_EFFECTIVE_HOURS * 3600) < 1e-6);
  assert.equal(g.renown, 0);
  assert.deepEqual(g.heroes.map(h => h.level), [1, 1, 1, 1]);
  const xp = p.xp;
  const loaded = E.readSave(JSON.stringify(g), 15 * day);
  assert.deepEqual(loaded.pending, g.pending);
  assert.ok(E.collect(loaded));
  assert.equal(loaded.xp, xp);
  assert.equal(E.collect(loaded), null);
  assert.deepEqual(loaded.heroes.map(h => h.level), [1, 1, 1, 1]);
});

test('repeated peeks cannot reset the offline taper', () => {
  const day = 86_400_000;
  const a = E.newGame(0, 5);
  E.settleAbsence(a, 3 * day);
  const b = E.newGame(0, 5);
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
  assert.ok(E.lootTier(0, 0) <= E.tierCap(0));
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
  g.gear[1].tier = 3; g.gear[4].tier = 3; g.gear[7].tier = 3; g.gear[10].tier = 3;
  assert.ok(E.fightDamage(g, 2, 1) < before * 0.6, 'armor reduces damage');
});

test('format abbreviates six-digit values without scientific notation or rounding into the next unit', () => {
  assert.equal(E.format(1234), '1,234');
  assert.equal(E.format(2_320_000), '2.32M');
  assert.equal(E.format(100_000), '100K');
  assert.equal(E.format(193_137), '193K');
  assert.equal(E.format(999_999), '999K');
  assert.equal(E.format(99_999), '99,999');
  assert.equal(E.format(1_000_000), '1M');
});

test('IAP: grants fill pools only, never spend, never pass gates; tokens grant once', async () => {
  const { PRODUCTS, productById } = await import('../src/iap/catalog');
  assert.equal(new Set(PRODUCTS.map(p => p.id)).size, PRODUCTS.length);
  assert.ok(PRODUCTS.every(p => p.id.startsWith('com.tbse.idlefantasy.')));
  assert.equal(PRODUCTS.filter(p => !p.consumable).map(p => p.id).join(), 'com.tbse.idlefantasy.bundle.starter');
  const g = E.newGame(0, 9);
  const before = E.rates(g);
  const tome = E.applyGrant(g, productById('com.tbse.idlefantasy.xp.tome')!.grant);
  assert.equal(tome.xp, Math.floor(8 * 3600 * before.xp));
  assert.equal(tome.gold, 0);
  assert.equal(g.xp, tome.xp);
  assert.deepEqual(g.heroes.map(h => h.level), [1, 1, 1, 1], 'purchased XP is not auto-spent');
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
  for (const k of ['seed', 'xp', 'gold', 'xpTotal', 'goldTotal', 'distance', 'totalKills', 'chests', 'muted', 'music', 'introSeen', 'stamp'] as const) {
    assert.deepEqual(g[k], v2[k], k);
  }
  assert.deepEqual(g.heroes, v2.heroes);
  assert.deepEqual(g.gear, v2.gear);
  assert.deepEqual(g.iap, v2.iap, 'IAP ledger untouched');
  assert.equal(g.renown, 4, 'renown = unlocked, so caps are unchanged');
  assert.equal(E.levelCap(g), 12 + 10 * 4);
  assert.deepEqual(g.legacy, { region: 4, unlocked: 4, kills: v2.kills, x: 0.4, z: 2280, distance: 9120 });
  const t = terrain(1337, g.world!.p);
  assert.ok(!BLOCKED[t] && !WATER[t], 'placed on walkable land');
  const lvl = danger(1337, g.world!.p, planet(1337).spawn);
  assert.ok(Math.abs(lvl - 4) <= 1.25, `placed at a level near 4 (got ${lvl.toFixed(2)})`);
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

test('offline walk: capped at 600 tiles, reveals fog, same fights and wipes as live play', async () => {
  const { offlineWalk, farming, FARM_RETRY } = await import('../src/bigworld/offline');
  const { planet, danger } = await import('../src/bigworld/gen');
  const { angle, RADIUS, tangent } = await import('../src/bigworld/sphere');
  const seed = 2024;
  const pl = planet(seed);
  const g = E.newGame(0, seed);
  g.world = { p: pl.spawn, f: tangent(pl.spawn, [0, 0, 1]) };
  const r = offlineWalk(g, 8 * 3600, 1e12);
  assert.ok(r.walked <= 600 && r.walked > 50, `walked ${r.walked}`);
  assert.ok(r.cells > 50);
  assert.ok(angle(g.world.p, pl.spawn) * RADIUS <= 601);
  assert.ok(g.hp! > 0 && g.hp! <= 1);
  // A weak party dropped near the antipode is beaten, regroups far back, and ends up farming.
  const far = E.newGame(0, seed);
  const anti = [-pl.spawn[0], -pl.spawn[1], -pl.spawn[2]] as [number, number, number];
  far.world = { p: anti, f: tangent(anti, [1, 0, 0]) };
  const lost = offlineWalk(far, 4 * 3600, 1e12);
  assert.ok(lost.wipes >= 2, `wipes ${lost.wipes}`);
  assert.ok(danger(seed, far.world.p, pl.spawn) < 3, 'regrouped in easier lands');
  const last = far.world.wipes!.at(-1)!;
  far.world.farm = true; // the sim may have let it lapse after FARM_RETRY; re-arm and check both edges
  assert.ok(farming(far.world, E.partyPower(far), last + 60_000), 'repeated wipes switch on farm mode');
  assert.ok(!farming(far.world, E.partyPower(far), last + FARM_RETRY + 1), 'farm mode lapses so a capped party retries');
  assert.ok(far.world.camp, 'camp recorded');
});

test('a party that never spends stalls near the start, even left running for two days', async () => {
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
  assert.ok(max < 2500, `never-spending party reached ${Math.round(max)} tiles (antipode is 16,384)`);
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
  assert.equal(g.xp, 10); assert.equal(g.gold, 0);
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

test('not everybody has everything: only magic jobs know spells', () => {
  for (const [job, list] of SPELLS.entries()) {
    for (const s of list) {
      if (!MAGIC_JOBS.includes(job)) assert.ok(!isMagic(s.element), `job ${job} (non-mage) must not cast ${s.name} (${s.element})`);
    }
  }
  assert.ok(SPELLS[3].some(s => isMagic(s.element)), 'the Arcanist still casts');
});
