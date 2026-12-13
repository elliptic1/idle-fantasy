// The game analytics API (src/analytics/game.ts): typed events, sessions, snapshots, rollups,
// battles, throttle, user properties and the never-throw guarantees. Driven with a MemoryBackend.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AnalyticsCore, MemoryBackend } from '../src/analytics/core';
import {
  bridgeWorldEvents, GameAnalytics, jobsSink, memoryStore, questSink, ROLLUP_MS, WILD_STARTS_PER_SESSION,
  type FightFacts, type Probe,
} from '../src/analytics/game';
import { RateLimiter } from '../src/analytics/throttle';
import { ledger, setLedgerSink } from '../src/analytics/ledger';
import * as M from '../src/analytics/metrics';
import { lootSource } from '../src/analytics/hooks';

const probe = (over: Partial<Probe> = {}): Probe => ({
  heroLevels: [3, 4, 5, 6], jobNames: ['Warrior', 'Thief', 'White Mage', 'Black Mage'], gearRowLevels: Array(12).fill(5),
  gold: 120, gems: 7, zone: 'forest_lv5', zoneBand: 5, threat: 'fair', partyAlive: 4, state: 'walking', payer: false, ...over,
});
const setup = (start = 1_000_000, p: Partial<Probe> = {}) => {
  const mem = new MemoryBackend();
  let t = start;
  const store = memoryStore();
  const a = new GameAnalytics(new AnalyticsCore(mem), store, () => t);
  a.setProbe(() => probe(p));
  return { a, mem, store, advance: (ms: number) => { t += ms; }, now: () => t };
};
const fight = (over: Partial<FightFacts> = {}): FightFacts => ({
  zone: 'forest_lv5', threat_band: 'fair', enemy_id: 'slime', enemy_level: 6, party_level: 4.5, gear_score: 60, level: 6,
  source: 'wild', outcome: 'normal', hp: 1, party_alive: 4, job: 'BM-TH-WA-WM', ...over,
});

// ---- pure metrics ---------------------------------------------------------------------------
test('metrics: party level, gear score, job mix, bands, zone keys', () => {
  assert.equal(M.partyLevel([3, 4, 5, 6]), 4.5);
  assert.equal(M.playerLevel([3, 9, 5]), 9);
  assert.equal(M.gearScore([1.4, 2.6, 3]), 7);
  assert.equal(M.jobMix(['Warrior', 'Black Mage', 'Knight', 'Blue Mage']), 'BM-BU-KN-WA');
  assert.equal(M.jobMix(['knight', 'warrior']), M.jobMix(['Warrior', 'Knight']), 'order and spelling do not matter');
  assert.equal(M.jobKey('blackmage'), 'black_mage');
  assert.equal(M.gearBand(0), 'gs_0000');
  assert.equal(M.gearBand(74), 'gs_0050');
  assert.equal(M.threatBand(5, 5), 'easy');
  assert.equal(M.threatBand(9, 5), 'fair');
  assert.equal(M.threatBand(15, 5), 'hard');
  assert.equal(M.threatBand(16, 5), 'deadly');
  assert.equal(M.zoneKey({ biome: 'forest', bandLevel: 15 }), 'forest_lv15');
  assert.equal(M.zoneKey({ biome: 'forest', bandLevel: 1, home: true }), 'home_lv1');
  assert.equal(M.zoneKey({ biome: 'coast', bandLevel: 20, sea: true }), 'sea_lv20');
  assert.equal(M.zoneKey({ biome: 'lava', bandLevel: 30, inside: 'dungeon' }), 'dungeon_lv30');
  assert.equal(M.zoneBandLabel(5), 'lv05');
  assert.equal(M.sessionsBand(1), 's01');
  assert.equal(M.sessionsBand(5), 's04_07');
  assert.equal(M.sessionsBand(100), 's61_plus');
  assert.equal(M.playtimeBand(5), 'p_lt10m');
  assert.equal(M.playtimeBand(90), 'p_1_3h');
  assert.equal(M.playtimeBand(5000), 'p_30h_plus');
  assert.equal(M.gearId(7, 3), 'h2_armor_t3');
  assert.equal(M.itemSlot(11), 'trinket');
  assert.equal(lootSource('Dropped by the Slime'), 'battle');
  assert.equal(lootSource('From a treasure chest'), 'chest');
});

test('userProperties computes every registered property', () => {
  const props = M.userProperties({
    heroLevels: [3, 4, 5, 6], jobNames: ['Warrior', 'Thief', 'White Mage', 'Black Mage'], gearRowLevels: Array(12).fill(5),
    installedAt: 0, now: 3.5 * 86_400_000, gemSpent: 0, maxZoneBand: 15, debugBuild: true, sessions: 2, playtimeMin: 45, payer: false,
  });
  assert.deepEqual(props, {
    player_level: '6', job_mix: 'BM-TH-WA-WM', days_since_install: '3', gem_spender: 'no', gear_band: 'gs_0050',
    max_zone_reached: 'lv15', build_channel: 'debug', sessions_band: 's02_03', playtime_band: 'p_30_60m', payer: 'no',
  });
});

// ---- throttle -------------------------------------------------------------------------------
test('rate limiter: global and per-event caps, critical bypass, drop counters', () => {
  let t = 0;
  const r = new RateLimiter(5, () => t);
  for (let i = 0; i < 5; i++) assert.ok(r.allow('a'));
  assert.ok(!r.allow('a'));
  assert.ok(!r.allow('b'));
  assert.ok(r.allow('c', { critical: true }), 'critical events always pass');
  assert.equal(r.takeDropped(), 2);
  assert.equal(r.takeDropped(), 0);
  t += 60_001;
  assert.ok(r.allow('a'));
  assert.ok(r.allow('x', { perMinute: 1 }));
  assert.ok(!r.allow('x', { perMinute: 1 }));
});

test('throttle in the API: a flood of a capped event is dropped and reported in session_end', () => {
  const { a, mem } = setup();
  a.appOpen('cold');
  for (let i = 0; i < 50; i++) a.log('npc_talk', { npc_id: 'villager' });   // perMinute 10
  assert.equal(mem.named('npc_talk').length, 10);
  a.appBackground();
  assert.equal(mem.named('session_end')[0].params.events_dropped, 40);
});

// ---- never throw / no plugin ------------------------------------------------------------------
test('no plugin / throwing backend / throwing probe: nothing escapes into the game', () => {
  const boom = { name: 'boom', logEvent() { throw new Error('x'); }, setUserProperty() { throw new Error('y'); } };
  const a = new GameAnalytics(new AnalyticsCore(boom), memoryStore(), () => 5);
  a.setProbe(() => { throw new Error('probe'); });
  assert.doesNotThrow(() => {
    a.appOpen('cold'); a.tick('chase'); a.snapshot('hourly_playtime');
    a.battleStart(fight()); a.battleEnd('win', undefined, { hp: 1, party_alive: 4, duration_s: 3, damage_dealt: 10 });
    a.onLedger('gold', 5, 'chest', 5); a.flush(); a.appBackground();
    a.log('settings_change', { setting_name: 'music', setting_value: 'on' });
  });
  const broken = { get: () => { throw new Error('storage'); }, set: () => { throw new Error('storage'); } };
  assert.doesNotThrow(() => new GameAnalytics(new AnalyticsCore(), broken).appOpen('cold'));
  setLedgerSink(() => { throw new Error('sink'); });
  assert.doesNotThrow(() => ledger('gold', 5, 'chest', 5));
  setLedgerSink(null);
});

test('log() drops params that are not in the event catalog entry', () => {
  const { a, mem } = setup();
  a.log('settings_change', { setting_name: 'music', setting_value: 'on', ...({ email: 'x@y.z', zone: 'z' } as object) } as never);
  assert.deepEqual(mem.events[0].params, { setting_name: 'music', setting_value: 'on' });
});

// ---- sessions & snapshots -----------------------------------------------------------------------
test('sessions: app_open / session_end once per session, counters, snapshots, playtime', () => {
  const { a, mem, store, advance } = setup();
  a.appOpen('cold');
  a.appOpen('cold');   // ignored: already open
  const open = mem.named('app_open');
  assert.equal(open.length, 1);
  assert.equal(open[0].params.app_session_n, 1);
  assert.equal(open[0].params.outcome, 'new_install');
  assert.deepEqual(mem.named('state_snapshot').map(e => e.params.snapshot_reason), ['session_start']);
  for (let i = 0; i < 10; i++) { advance(6_000); a.tick('chase'); }
  a.appBackground();
  a.appBackground();   // idempotent
  const end = mem.named('session_end');
  assert.equal(end.length, 1);
  assert.equal(end[0].params.app_session_n, 1);
  assert.equal(end[0].params.duration_s, 60);
  assert.equal(end[0].params.playtime_min, 1);
  assert.match(String(end[0].params.last_state), /^walking\|/);
  assert.deepEqual(mem.named('state_snapshot').map(e => e.params.snapshot_reason), ['session_start', 'session_end']);
  // A resume is session 2, with minutes away; the install time and playtime persist.
  advance(10 * 60_000);
  const b = new GameAnalytics(new AnalyticsCore(mem), store, () => 1_000_000 + 11 * 60_000);
  b.setProbe(() => probe());
  b.appOpen('resume', 10 * 60_000);
  const o2 = mem.named('app_open')[1].params;
  assert.equal(o2.app_session_n, 2);
  assert.equal(o2.outcome, 'resume');
  assert.equal(o2.minutes_away, 10);
  assert.equal(o2.minutes_since_install, 11);
  assert.equal(o2.playtime_min, 1);
});

test('hourly_playtime snapshot after an hour of foreground play (not wall time)', () => {
  const { a, mem, advance } = setup();
  a.appOpen('cold');
  for (let i = 0; i < 61; i++) { advance(60_000); a.tick(); }
  assert.equal(mem.named('state_snapshot').filter(e => e.params.snapshot_reason === 'hourly_playtime').length, 1);
  const snap = mem.named('state_snapshot').at(-1)!.params;
  for (const k of ['level', 'party_level', 'gold_balance', 'gem_balance', 'gear_score', 'zone', 'playtime_min', 'minutes_since_install', 'app_session_n', 'party_alive', 'job']) assert.ok(k in snap, k);
  assert.equal(snap.job, 'BM-TH-WA-WM');
});

// ---- economy ----------------------------------------------------------------------------------
test('economy: per-source rollups with balance_after; xp_gain separate; never per tick', () => {
  const { a, mem, advance } = setup();
  a.appOpen('cold');
  for (let i = 0; i < 100; i++) { a.onLedger('xp', 2, 'battle', 0); a.onLedger('gold', 3, 'chest', 100 + i); a.tick(); }
  a.onLedger('gold', -50, 'armory', 250);
  a.onLedger('gems', -2, 'warp', 5);
  assert.equal(mem.named('earn_virtual_currency').length, 0, 'buffered');
  advance(ROLLUP_MS);
  a.tick();
  const xp = mem.named('xp_gain');
  assert.equal(xp.length, 1);
  assert.deepEqual([xp[0].params.source, xp[0].params.xp_gained, xp[0].params.duration_s], ['battle', 200, 300]);
  const earn = mem.named('earn_virtual_currency')[0].params;
  assert.deepEqual([earn.virtual_currency_name, earn.value, earn.source, earn.balance_after], ['gold', 300, 'chest', 199]);
  const spends = mem.named('spend_virtual_currency').map(e => [e.params.virtual_currency_name, e.params.value, e.params.sink, e.params.balance_after]);
  assert.deepEqual(spends, [['gold', 50, 'armory', 250], ['gems', 2, 'warp', 5]]);
});

test('gem_spender flips to yes on the first gem spend', () => {
  const { a, mem } = setup();
  a.appOpen('cold');
  assert.equal(mem.props.gem_spender, 'no');
  a.onLedger('gems', -1, 'hurry', 6);
  assert.equal(mem.props.gem_spender, 'yes');
});

// ---- progression ------------------------------------------------------------------------------
test('level_up: one per hero, clock params, flushes the XP window, snapshot at most every 10 min', () => {
  const { a, mem, advance } = setup();
  a.appOpen('cold');
  a.onLedger('xp', 40, 'battle', 40);
  advance(90_000);
  a.levelUps([3, 4, 5, 6], [4, 4, 7, 6], ['Warrior', 'Thief', 'White Mage', 'Black Mage'], 'all', 30);
  const ups = mem.named('level_up');
  assert.deepEqual(ups.map(e => [e.params.level, e.params.job]), [[4, 'warrior'], [7, 'white_mage']]);
  for (const k of ['party_level', 'minutes_since_install', 'playtime_min', 'app_session_n']) assert.ok(k in ups[0].params, k);
  assert.equal(mem.named('xp_gain').length, 1, 'XP per level-up window');
  a.levelUps([4], [5], ['Warrior'], 'single', 5);
  assert.equal(mem.named('state_snapshot').filter(e => e.params.snapshot_reason === 'level_up').length, 1);
});

test('tutorial helpers: begin once, steps with time on the previous step, complete / skip once', () => {
  const { a, mem, advance } = setup();
  a.tutorialStep('hometown', 'meet_elder', 1);   // implies begin
  advance(5_000);
  a.tutorialStep('hometown', 'meet_elder');      // repeat: ignored
  a.tutorialStep('hometown', 'first_battle', 2);
  advance(2_000);
  a.tutorialComplete('hometown');
  a.tutorialComplete('hometown');
  a.tutorialSkip('hometown');
  assert.equal(mem.named('tutorial_begin').length, 1);
  assert.deepEqual(mem.named('tutorial_step').map(e => [e.params.step_name, e.params.duration_s]), [['meet_elder', undefined], ['first_battle', 5]]);
  assert.equal(mem.named('tutorial_complete')[0].params.duration_s, 7);
  assert.equal(mem.named('tutorial_skip').length, 0);
  a.tutorialBegin('prologue'); a.tutorialStep('prologue', 'card_2'); a.tutorialSkip('prologue');
  assert.equal(mem.named('tutorial_skip')[0].params.step_name, 'card_2');
});

// ---- battles ----------------------------------------------------------------------------------
test('battle_win carries the rewards granted right after it; lose/flee are sent at once', () => {
  const { a, mem } = setup();
  a.appOpen('cold');
  a.battleStart(fight());
  a.battleEnd('win', undefined, { hp: 0.7, party_alive: 3, duration_s: 12.34, ttk_s: 8, damage_dealt: 99.6, abilities: { fire: 2, cure: 1 } });
  a.onLedger('xp', 25, 'battle', 25);
  a.onLedger('gold', 7, 'steal', 7);
  a.onLedger('gold', 100, 'chest', 107);   // not the fight's
  a.tick();
  const w = mem.named('battle_win')[0].params;
  assert.deepEqual([w.xp_gained, w.amount, w.damage_taken, w.hp_pct_end, w.party_alive, w.duration_s, w.ttk_s, w.damage_dealt, w.ability_id, w.abilities_used],
    [25, 7, 30, 70, 3, 12.3, 8, 100, 'fire', 3]);
  assert.equal(w.threat_band, 'fair');
  a.battleStart(fight({ source: 'guardian' }));
  a.battleEnd('flee', 'thief_escape', { hp: 0.4, party_alive: 2, duration_s: 5, damage_dealt: 3 });
  assert.equal(mem.named('battle_flee')[0].params.flee_reason, 'thief_escape');
  a.battleStart(fight());
  a.partyWipe('battle');
  a.battleEnd('lose', 'wiped', { hp: 0, party_alive: 0, duration_s: 9, damage_dealt: 3 });
  assert.equal(mem.named('battle_lose')[0].params.cause, 'wiped');
  assert.equal(mem.named('party_wipe')[0].params.enemy_id, 'slime');
  a.partyRevive('camp');
  assert.equal(mem.named('party_revive')[0].params.source, 'camp');
  a.appBackground();
  const end = mem.named('session_end')[0].params;
  assert.deepEqual([end.battles_won, end.battles_fled, end.battles_lost], [1, 1, 1]);
  assert.deepEqual(mem.named('ability_use').map(e => [e.params.ability_id, e.params.amount]), [['fire', 2], ['cure', 1]]);
});

test('battle_start: notable fights always, ordinary wild fights only the first few per session', () => {
  const { a, mem, advance } = setup();
  a.appOpen('cold');
  for (let i = 0; i < 12; i++) { advance(61_000); a.battleStart(fight()); }
  advance(61_000); a.battleStart(fight({ source: 'rare' }));
  assert.equal(mem.named('battle_start').length, WILD_STARTS_PER_SESSION + 1);
});

// ---- UI / store -------------------------------------------------------------------------------
test('popups, camera settle, map open/close and store funnel', () => {
  const { a, mem, advance } = setup();
  a.appOpen('cold');
  a.popupShown('item_card', { item_rarity: 'rare' });
  advance(2_500);
  a.popupDismiss('item_card', 'tap');
  assert.equal(mem.named('popup_dismiss')[0].params.duration_s, 2.5);
  a.tick('chase'); advance(2_000); a.tick('chase');
  a.tick('wide'); advance(500); a.tick('chase');   // passes through wide briefly: no event
  advance(2_000); a.tick('bird'); advance(2_000); a.tick('bird');
  assert.deepEqual(mem.named('camera_mode_change').map(e => e.params.camera_mode), ['bird']);
  a.mapOpen('tab'); a.mapOpen('other'); a.mapAction('walk_set'); advance(4_000); a.mapClose();
  assert.equal(mem.named('map_open').length, 1);
  assert.deepEqual([mem.named('map_close')[0].params.outcome, mem.named('map_close')[0].params.duration_s], ['walk_set', 4]);
  const p = { id: 'gems_small', name: 'Pouch', kind: 'gems' };
  a.storeView('gems', 'ready');
  a.beginCheckout(p, 990_000, 'usd');
  assert.ok(a.gemPurchase(p, { transactionId: 'GPA.1', priceMicros: 990_000, currency: 'usd', gems: 50 }));
  assert.ok(!a.gemPurchase(p, { transactionId: 'GPA.1', priceMicros: 990_000, currency: 'usd', gems: 50 }), 'once per transaction');
  const g = mem.named('gem_purchase_complete');
  assert.equal(g.length, 1);
  assert.deepEqual([g[0].params.value, g[0].params.currency, g[0].params.product_key], [0.99, 'USD', 'gems_small']);
  assert.equal(mem.named('purchase').length, 0, 'never the GA4 purchase event: revenue comes from in_app_purchase');
});

test('opt-out stops collection and persists', () => {
  const { a, mem, store } = setup();
  a.setCollectionEnabled(false);
  const n = mem.events.length;
  a.log('settings_change', { setting_name: 'music', setting_value: 'on' });
  assert.equal(mem.events.length, n);
  const b = new GameAnalytics(new AnalyticsCore(mem), store);
  assert.equal(b.collectionEnabled, false);
});

// ---- adapters -----------------------------------------------------------------------------------
test('quest and jobs sinks map to catalog events with objective ids', () => {
  const { a, mem } = setup();
  const q = questSink(a);
  q('quest_accept', { quest_id: 'main:3', quest_type: 'travel', danger_tier: 2, source: 'story', steps: 2, objective: 'travel', next: 'boss' });
  q('quest_progress', { quest_id: 'main:3', quest_type: 'travel', danger_tier: 2, source: 'story', step: 0, percent: 100, steps: 2, objective: 'travel', next: 'boss' });
  q('quest_complete', { quest_id: 'main:3', quest_type: 'travel', danger_tier: 2, source: 'story' });
  q('quest_claim', { quest_id: 'main:3', quest_type: 'travel', danger_tier: 2, source: 'story', xp: 10, gold: 5, gear_tier: 0 });
  q('quest_accept', { quest_id: 'b:9123', quest_type: 'hunt', danger_tier: 1, source: 'board', steps: 1, objective: 'kill' });
  assert.deepEqual(mem.named('quest_start').map(e => e.params.quest_id), ['main_3', 'board_hunt']);
  assert.deepEqual(mem.named('quest_objective_start').map(e => e.params.objective_id), ['main_3_o0_travel', 'main_3_o1_boss', 'board_hunt_o0_kill']);
  assert.equal(mem.named('quest_objective_complete')[0].params.objective_id, 'main_3_o0_travel');
  assert.equal(mem.named('quest_claim')[0].params.xp_gained, 10);
  const j = jobsSink(a);
  j('job_change', { hero: 0, from_job: 'warrior', to_job: 'blackmage', hero_level: 9, town: 't' });
  assert.deepEqual([mem.named('job_change')[0].params.job, mem.named('job_change')[0].params.source], ['black_mage', 'warrior']);
});

test('world bus bridge: zone, landmark, place, npc, bestiary', () => {
  const { a, mem } = setup();
  const handlers = new Map<string, (e: Record<string, unknown>) => void>();
  const bus = { on: (t: string, fn: (e: Record<string, unknown>) => void) => { handlers.set(t, fn); return () => handlers.delete(t); } };
  const off = bridgeWorldEvents(a, bus);
  handlers.get('region_entered')!({ regionId: 5, name: 'Somewhere Per Seed', biome: 1, sea: false, level: 3 });
  handlers.get('landmark_reached')!({ id: 'lm1', kind: 'marvel', name: 'X', regionId: 5 });
  handlers.get('town_arrived')!({ id: 't', name: 'T', regionId: 5, first: true, fastTravel: false });
  handlers.get('port_arrived')!({ id: 'p', name: 'P', regionId: 5, first: false, fastTravel: true });
  handlers.get('npc_met')!({ castleId: 'road', role: 'villager', name: 'Bob' });
  handlers.get('monster_seen')!({ id: 'cave_bat', first: true, rank: 'local' });
  assert.equal(mem.named('zone_enter')[0].params.zone, 'forest_lv5', 'zone from the probe, never the per-seed region name');
  assert.equal(mem.named('landmark_discovered')[0].params.landmark_id, 'marvel');
  assert.equal(mem.named('place_visit')[0].params.source, 'town');
  assert.equal(mem.named('fast_travel')[0].params.source, 'port');
  assert.deepEqual([mem.named('npc_talk')[0].params.npc_id, mem.named('npc_talk')[0].params.source], ['villager', 'field']);
  assert.equal(mem.named('bestiary_new')[0].params.enemy_id, 'cave_bat');
  assert.ok(!JSON.stringify(mem.events).includes('Bob'), 'no names');
  off();
  assert.equal(handlers.size, 0);
});

test('app_error is rate-limited per session', () => {
  const { a, mem } = setup();
  a.appOpen('cold');
  for (let i = 0; i < 9; i++) a.error('save_failed', 'world');
  assert.equal(mem.named('app_error').length, 5);
});
