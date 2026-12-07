import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generate, TYPES, LEVEL_TIERS } from '../src/sprite-forge.js';
import * as E from '../src/economy';
import { gearFeel, guardOf, matClass } from '../src/gear-fx';
import { BiomeBlend, BLEND_WALK_SECONDS, blendBiome } from '../src/biome-blend';
import { BIOMES } from '../src/palettes';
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

test('Level all and Upgrade best drain pools but respect region caps', () => {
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

test('boss gate: only the watched party can unlock a region', () => {
  const g = E.newGame(0, 3);
  for (let i = 0; i < E.KILLS_FOR_BOSS; i++) E.recordKill(g, 1);
  assert.ok(E.bossReady(g));
  E.bossRetreat(g);
  assert.ok(!E.bossReady(g));
  for (let i = 0; i < 10; i++) E.recordKill(g, 1);
  assert.ok(E.defeatBoss(g));
  assert.equal(g.unlocked, 1);
  assert.equal(g.region, 1);
  assert.ok(E.travel(g, 0));
  assert.ok(!E.travel(g, 2));
});

test('offline: full 8h, tapering, hard cap at 48h away (24.8 equivalent hours)', () => {
  const H = 3600;
  assert.equal(E.effectiveSeconds(4 * H), 4 * H);
  assert.equal(E.effectiveSeconds(8 * H), 8 * H);
  assert.ok(Math.abs(E.effectiveSeconds(24 * H) - 17.6 * H) < 1e-6);
  assert.ok(Math.abs(E.MAX_EFFECTIVE_HOURS - 24.8) < 1e-9);
  assert.equal(E.effectiveSeconds(15 * 24 * H), E.effectiveSeconds(48 * H));
});

test('15 days away never unlocks a region or applies levels; pools are added on collect', () => {
  const g = E.newGame(0, 4);
  const day = 86_400_000;
  E.settleAbsence(g, 15 * day);
  const p = g.pending!;
  assert.ok(p && p.capped);
  assert.ok(Math.abs(p.effective - E.MAX_EFFECTIVE_HOURS * 3600) < 1e-6);
  assert.equal(g.unlocked, 0);
  assert.ok(g.kills[0] <= E.KILLS_FOR_BOSS);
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
  assert.equal(E.readSave(JSON.stringify({ ...g, region: 5 }), 450_000).region, 0);
});

test('loot auto-equips higher tiers and salvages the rest; numbers stay readable', () => {
  const g = E.newGame(0, 6);
  assert.deepEqual(E.loot(g, 0, 2), { equipped: true, gold: 0 });
  assert.equal(g.gear[0].tier, 2);
  const r = E.loot(g, 0, 1);
  assert.ok(!r.equipped && r.gold > 0);
  assert.ok(E.lootTier(0, 0) <= E.tierCap(0));
  assert.ok(E.monsterXp(g, 9, 3) < 1e9, 'endgame boss XP stays far below billions');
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
  assert.equal(g.unlocked, 0, 'time skips never unlock regions');
  assert.ok(g.kills[0] <= E.KILLS_FOR_BOSS);
  assert.ok(g.gear.every(r => r.tier <= E.tierCap(0)), 'loot from skips respects tier caps');
  assert.ok(E.markGranted(g, 'tok-1'));
  assert.ok(!E.markGranted(g, 'tok-1'));
  const loaded = E.readSave(JSON.stringify(g), 0);
  assert.ok(!E.markGranted(loaded, 'tok-1'), 'ledger survives reload');
  const legacy = JSON.parse(JSON.stringify(g)); delete legacy.iap;
  assert.deepEqual(E.readSave(JSON.stringify(legacy), 0).iap, { granted: [], owned: [] });
});

test('rounds: speed order, no one-shots, guardian check unchanged, underpowered parties lose', async () => {
  const C = await import('../src/combat');
  const E = await import('../src/economy');
  const g = E.newGame(0, 5);
  // Speed order: an armored hero acts before slower ones; the foe is actor 4.
  g.gear[2 * 3 + 1].tier = 4;
  const order = C.turnOrder(g, 0, 0, false, []);
  assert.equal(order.length, 5);
  assert.equal(order[0], 2);
  assert.ok(order.includes(4));
  // Overpowered party in region 0: HP is raised so the fight still takes >= 2 rounds.
  for (const h of g.heroes) h.level = 40;
  const hp = C.battleHp(g, 0, 1);
  const sim = C.roundSim(g, hp, false, E.BOSS_TIME);
  assert.ok(hp / (E.partyDps(g) * sim) >= 2 - 1e-9);
  // Guardian rounds cover exactly the old time limit.
  assert.equal(C.roundSim(g, 1, true, E.BOSS_TIME) * C.BOSS_ROUNDS, E.BOSS_TIME);
  // A fresh party deep in region 6 takes heavy hits; at par far lighter.
  const weak = E.newGame(0, 5);
  assert.ok(C.foeHit(weak, 6, 1, 0, 1) > 3 * C.foeHit(g, 0, 1, 0, 1));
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
    while (r.busy && t < 5) { if (skipAt >= 0 && t >= skipAt && t < skipAt + 0.01) r.skip(); r.update(1 / 120); t += 1 / 120; }
    return { t, sounds, done };
  };
  const common = run(1), epic = run(5);
  assert.ok(Math.abs(common.t - 1.4) < 0.02 && Math.abs(epic.t - 1.8) < 0.02);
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

test('biome blend: walking slowly turns the land into the next region, reversibly, with no pops', () => {
  assert.ok(BLEND_WALK_SECONDS >= 45 && BLEND_WALK_SECONDS <= 90);
  const bl = new BiomeBlend(0);
  const fps = 30, step = 1 / (BLEND_WALK_SECONDS * fps);
  // Waystone relit: nothing changes at once.
  bl.update(1, 0);
  assert.equal(bl.from, 0); assert.equal(bl.to, 1); assert.equal(bl.k, 0);
  let maxJump = 0, prevK = bl.k, prevSky = bl.colours().sky[0];
  const skyJump = (a: string, b: string) => Math.max(...[1, 3, 5].map(i => Math.abs(parseInt(a.slice(i, i + 2), 16) - parseInt(b.slice(i, i + 2), 16))));
  for (let f = 0; f < BLEND_WALK_SECONDS * fps * 0.4; f++) {
    bl.update(1, step);
    maxJump = Math.max(maxJump, skyJump(prevSky, bl.colours().sky[0])); prevSky = bl.colours().sky[0];
    assert.ok(bl.k >= prevK); prevK = bl.k;
  }
  assert.ok(Math.abs(bl.k - 0.4) < 0.01, 'progress follows walking distance');
  assert.ok(maxJump <= 2, `sky colour moves at most 2 levels a frame (${maxJump})`);
  // Standing still (battle, rest) pauses the blend.
  bl.update(1, 0); assert.ok(Math.abs(bl.k - 0.4) < 0.01);
  // Retreat back to region 0: it reverses from where it is (same picture, no jump).
  const before = bl.colours();
  bl.update(0, 0);
  assert.equal(bl.from, 1); assert.equal(bl.to, 0);
  assert.deepEqual(bl.colours().turf, before.turf);
  for (let f = 0; f < BLEND_WALK_SECONDS * fps; f++) bl.update(0, step);
  assert.equal(bl.blending, false); assert.equal(bl.to, 0);
  // A third target mid-blend: rewinds (under half) and then heads there; never jumps.
  bl.update(1, 0); for (let f = 0; f < BLEND_WALK_SECONDS * fps * 0.2; f++) bl.update(1, step);
  let last = bl.colours().turf;
  for (let f = 0; f < BLEND_WALK_SECONDS * fps * 1.5; f++) {
    bl.update(2, step);
    const c = bl.colours().turf;
    assert.ok(Math.max(...c.map((v, i) => Math.abs(v - last[i]))) <= 2, 'turf colour never jumps');
    last = c;
  }
  assert.equal(bl.to, 2); assert.equal(bl.blending, false);
  // Ends match the real biomes exactly; the horizon leads only mid-blend.
  assert.deepEqual(blendBiome(BIOMES[0], BIOMES[1], 0).turf, BIOMES[0].turf);
  assert.deepEqual(blendBiome(BIOMES[0], BIOMES[1], 1).sky, BIOMES[1].sky);
  const b2 = new BiomeBlend(0); b2.update(1, 0);
  assert.equal(b2.localK(20), 0, 'no new tiles appear the instant a blend starts');
  b2.update(1, 0.5);
  assert.ok(b2.localK(20) > b2.localK(6) && b2.localK(6) === b2.k, 'the road ahead changes first');
  // Scatter: about k of things use the new region.
  let n = 0; for (let i = 0; i < 1000; i++) n += b2.regionFor(i / 1000) === 1 ? 1 : 0;
  assert.ok(Math.abs(n - 500) < 5);
});
