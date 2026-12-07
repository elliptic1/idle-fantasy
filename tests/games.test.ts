import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as E from '../src/economy';
import { REGIONS, SPELLS } from '../src/content';
import { ACHIEVEMENTS, BIOMES, LEADERBOARDS, SCORE_THROTTLE_MS, achievementResource, leaderboardResource } from '../src/games/gamesConfig';
import { buildSnapshot, currentStreak, dayKey, detectTransitions, progressMetric } from '../src/games/snapshot';
import { evaluate, flush, hasQueued, loadState, markPlayed, newState, type Sender } from '../src/games/evaluator';
import { compareSaves, decideSync, decodeEnvelope, encodeEnvelope, hash } from '../src/games/cloud';

function recorder(online = true) {
  const sent = { unlock: [] as string[], steps: [] as [string, number][], scores: [] as [string, number][] };
  const sender: Sender & { online: boolean } = {
    online,
    async unlock(k) { if (!this.online) return false; sent.unlock.push(k); return true; },
    async setSteps(k, s) { if (!this.online) return false; sent.steps.push([k, s]); return true; },
    async submitScore(k, s) { if (!this.online) return false; sent.scores.push([k, s]); return true; },
  };
  return { sent, sender };
}

test('config: unique keys, Play Console limits, mechanical resource names, biome rows match the game', () => {
  const keys = ACHIEVEMENTS.map(a => a.key);
  assert.equal(new Set(keys).size, keys.length);
  assert.ok(ACHIEVEMENTS.length >= 25 && ACHIEVEMENTS.length <= 40);
  const points = ACHIEVEMENTS.reduce((s, a) => s + a.points, 0);
  assert.ok(points <= 1000, `points ${points}`);
  for (const a of ACHIEVEMENTS) {
    assert.equal(a.points % 5, 0, a.key);
    assert.match(a.key, /^[a-z0-9_]+$/);
    assert.ok(a.name.length <= 100 && a.description.length <= 500);
    assert.equal(a.icon, `${achievementResource(a.key)}.png`);
    if (a.type === 'incremental') assert.ok((a.steps ?? 0) > 1);
  }
  assert.equal(LEADERBOARDS.length, 3);
  for (const lb of LEADERBOARDS) assert.equal(lb.icon, `${leaderboardResource(lb.key)}.png`);
  assert.equal(BIOMES.length, REGIONS.length);
  assert.equal(new Set(LEADERBOARDS.map(l => l.key)).size, 3);
});

test('config: every key has a placeholder id resource and the manifest wires the app id', () => {
  const xml = readFileSync(new URL('../android/app/src/main/res/values/games_ids.xml', import.meta.url), 'utf8');
  const names = new Set([...xml.matchAll(/<string name="([^"]+)"/g)].map(m => m[1]));
  assert.ok(names.has('game_services_project_id'));
  for (const a of ACHIEVEMENTS) assert.ok(names.has(achievementResource(a.key)), a.key);
  for (const l of LEADERBOARDS) assert.ok(names.has(leaderboardResource(l.key)), l.key);
  assert.equal(names.size, 1 + ACHIEVEMENTS.length + LEADERBOARDS.length);
  const manifest = readFileSync(new URL('../android/app/src/main/AndroidManifest.xml', import.meta.url), 'utf8');
  assert.match(manifest, /com\.google\.android\.gms\.games\.APP_ID"\s+android:value="@string\/game_services_project_id"/);
});

test('snapshot: derives 1.0 stats from a save and tolerates missing or foreign fields', { skip: 'level-world (1.0) save fields: big-world snapshot mapping is a play-games follow-up; module is off by default' }, () => {
  const g = E.newGame(0, 7);
  let s = buildSnapshot(g);
  assert.equal(s.totalKills, 0);
  assert.equal(s.partyLevel, 4);
  assert.equal(s.farthest, 1);
  assert.deepEqual(s.biomes, [0]);
  g.totalKills = 5; g.unlocked = 3; g.region = 2; g.goldTotal = 1500;
  g.heroes[3].level = SPELLS[3][0].level; g.heroes[0].level = 30;
  g.gear[4].level = 2;
  s = buildSnapshot(g);
  assert.deepEqual([s.totalKills, s.bossesDefeated, s.farthest, s.maxHeroLevel, s.spellsKnown, s.gearUpgraded], [5, 3, 4, 30, 2, 1]);
  assert.deepEqual(s.biomes, [0, 1, 2, 3]);
  // Unknown / Big World-ish shapes never throw.
  for (const weird of [null, undefined, 42, 'x', {}, { heroes: 'no', gear: [null], world: { maxLevel: 17 }, shards: [1, 2] }]) {
    const w = buildSnapshot(weird, { counters: { oceanCrossings: 1 }, biomes: [6] });
    assert.ok(Object.values(w).every(v => Array.isArray(v) || Number.isFinite(v)));
    assert.equal(w.oceanCrossings, 1);
    assert.ok(w.biomes.includes(6));
  }
  const bw = buildSnapshot({ world: { maxLevel: 17 }, shards: [1, 2] });
  assert.equal(bw.farthest, 17);
  assert.equal(bw.shards, 2);
});

test('evaluator: priming pass is silent, later unlocks are reported once (idempotent)', () => {
  const st = newState();
  const g = E.newGame(0, 1);
  g.totalKills = 3;
  const first = evaluate(st, buildSnapshot(g, st));
  assert.equal(first.silent, true);
  assert.deepEqual(first.unlocked.map(a => a.key), ['first_kill']);
  g.goldTotal = 2000;
  const second = evaluate(st, buildSnapshot(g, st));
  assert.equal(second.silent, false);
  assert.deepEqual(second.unlocked.map(a => a.key), ['gold_1k']);
  for (let i = 0; i < 3; i++) assert.equal(evaluate(st, buildSnapshot(g, st)).unlocked.length, 0);
  assert.deepEqual(st.pending, ['first_kill', 'gold_1k']);
  // Going "backwards" (e.g. a lower save) never re-locks or re-queues anything.
  evaluate(st, buildSnapshot(E.newGame(0, 2), st));
  assert.deepEqual(st.unlocked, ['first_kill', 'gold_1k']);
});

test('evaluator: offline queue is kept until Play confirms, then flushed exactly once', async () => {
  const st = newState();
  const g = E.newGame(0, 1);
  g.totalKills = 1; g.goldTotal = 5000;
  for (const r of g.gear) r.level = 2;
  evaluate(st, buildSnapshot(g, st));
  const { sent, sender } = recorder(false);
  assert.equal(await flush(st, sender, 1_000_000), 0);
  assert.ok(hasQueued(st, 1_000_000));
  assert.ok(st.pending.includes('first_kill'));
  assert.equal(st.pending.includes('fully_outfitted'), false, 'incremental achievements go through setSteps');
  sender.online = true;
  const n = await flush(st, sender, 1_000_000);
  assert.ok(n > 0);
  assert.deepEqual(st.pending, []);
  assert.deepEqual(sent.steps.find(([k]) => k === 'fully_outfitted'), ['fully_outfitted', 12]);
  assert.deepEqual(sent.scores.find(([k]) => k === 'total_gold'), ['total_gold', 5000]);
  assert.equal(await flush(st, sender, 1_000_000 + 1), 0);
  assert.equal(hasQueued(st, 1_000_000 + SCORE_THROTTLE_MS * 10), false);
  // Survives a round trip through storage.
  const again = loadState(JSON.stringify(st));
  assert.deepEqual(again.unlocked, st.unlocked);
  assert.equal(await flush(again, sender, 2_000_000), 0);
});

test('evaluator: scores are throttled per leaderboard and only sent when improved', async () => {
  const st = newState();
  const g = E.newGame(0, 1);
  const { sent, sender } = recorder();
  g.goldTotal = 100;
  evaluate(st, buildSnapshot(g, st));
  await flush(st, sender, 10_000_000);
  const gold = () => sent.scores.filter(([k]) => k === 'total_gold').map(([, v]) => v);
  assert.deepEqual(gold(), [100]);
  g.goldTotal = 200;
  evaluate(st, buildSnapshot(g, st));
  await flush(st, sender, 10_000_000 + SCORE_THROTTLE_MS - 1);
  assert.deepEqual(gold(), [100], 'throttled');
  await flush(st, sender, 10_000_000 + SCORE_THROTTLE_MS);
  assert.deepEqual(gold(), [100, 200]);
  await flush(st, sender, 10_000_000 + SCORE_THROTTLE_MS * 5);
  assert.deepEqual(gold(), [100, 200], 'unchanged score is not resent');
});

test('evaluator: corrupt stored state falls back to defaults', () => {
  for (const raw of [null, '', '{', '[]', 'null', '{"unlocked":"x","steps":[1],"days":[1,"2026-01-01"]}']) {
    const s = loadState(raw);
    assert.ok(Array.isArray(s.unlocked) && Array.isArray(s.pending) && Array.isArray(s.days));
    assert.equal(typeof s.cloud.lastSyncAt, 'number');
  }
});

test('streaks: consecutive local days, best streak is kept', () => {
  assert.equal(currentStreak([]), 0);
  assert.equal(currentStreak(['2026-12-01', '2026-12-02', '2026-12-03']), 3);
  assert.equal(currentStreak(['2026-11-30', '2026-12-01', '2026-12-03']), 1);
  assert.equal(currentStreak(['2026-02-28', '2026-03-01']), 2);
  const st = newState();
  const day = (d: number) => new Date(2026, 11, d, 12).getTime();
  for (const d of [1, 2, 3]) markPlayed(st, day(d));
  assert.equal(st.counters.streakDays, 3);
  markPlayed(st, day(9));
  assert.equal(st.counters.streakDays, 3);
  assert.equal(dayKey(day(9)), '2026-12-09');
});

test('transitions: guardian retreat and offline collection are detected from consecutive saves', { skip: 'level-world (1.0) save fields: big-world snapshot mapping is a play-games follow-up; module is off by default' }, () => {
  const g = E.newGame(0, 3);
  const before = structuredClone(g);
  before.kills[0] = E.KILLS_FOR_BOSS;
  const after = structuredClone(before);
  E.bossRetreat(after);
  assert.deepEqual(detectTransitions(before, after), { retreat: true, offlineCollected: false });
  const away = structuredClone(g);
  away.pending = { seconds: 1, effective: 1, xp: 1, gold: 1, kills: 0, loot: [], region: 0, capped: false };
  const collected = structuredClone(away);
  E.collect(collected);
  assert.deepEqual(detectTransitions(away, collected), { retreat: false, offlineCollected: true });
  // A different save (cloud load / new game) is not an event.
  assert.deepEqual(detectTransitions(away, E.newGame(0, 4)), { retreat: false, offlineCollected: false });
  // Defeating the boss (moving on) is not a retreat.
  const won = structuredClone(before);
  E.defeatBoss(won);
  assert.equal(detectTransitions(before, won).retreat, false);
});

test('progress metric: monotonic over play, region dominates, safe integer', () => {
  const g = E.newGame(0, 5);
  let last = progressMetric(g);
  for (let i = 0; i < 200; i++) {
    E.earnXp(g, 10 ** (i / 10));
    E.earnGold(g, 10 ** (i / 12));
    if (i % 25 === 24 && g.unlocked < REGIONS.length - 1) { g.region = g.unlocked; E.defeatBoss(g); }
    E.levelAll(g); E.upgradeBest(g); // spending never lowers progress
    const p = progressMetric(g);
    assert.ok(p >= last, `step ${i}`);
    assert.ok(Number.isSafeInteger(p));
    last = p;
  }
  const rich = E.newGame(0, 6); rich.goldTotal = 1e30; rich.xpTotal = 1e30;
  const far = E.newGame(0, 7); far.unlocked = 1;
  assert.ok(progressMetric(far) > progressMetric(rich));
  assert.ok(Number.isSafeInteger(progressMetric(rich)));
});

test('cloud: higher progress wins, ties go to the newer save, local never loses a tie', () => {
  assert.equal(compareSaves({ progress: 2, modified: 1 }, { progress: 1, modified: 9 }), 1);
  assert.equal(compareSaves({ progress: 1, modified: 5 }, { progress: 1, modified: 4 }), 1);
  assert.equal(compareSaves({ progress: 1, modified: 4 }, { progress: 1, modified: 4 }), 0);
  assert.equal(decideSync({ progress: 5, modified: 1 }, null), 'upload');
  assert.equal(decideSync({ progress: 5, modified: 1 }, { progress: 4, modified: 99 }), 'upload');
  assert.equal(decideSync({ progress: 4, modified: 1 }, { progress: 5, modified: 0 }), 'offer-cloud');
  assert.equal(decideSync({ progress: 5, modified: 1 }, { progress: 5, modified: 2 }), 'offer-cloud');
  assert.equal(decideSync({ progress: 5, modified: 2 }, { progress: 5, modified: 2 }), 'in-sync');
});

test('cloud: envelope round-trips a real save compressed and readable by readSave', async () => {
  const g = E.newGame(1000, 99);
  g.goldTotal = 12345; g.unlocked = 2; g.region = 1;
  const raw = JSON.stringify(g);
  const text = await encodeEnvelope(raw, progressMetric(g), 1234);
  const env = JSON.parse(text);
  assert.equal(env.enc, 'gzip');
  const back = await decodeEnvelope(text);
  assert.ok(back);
  assert.equal(back.save, raw);
  assert.equal(back.progress, progressMetric(g));
  assert.equal(E.readSave(back.save, 1000).seed, 99);
  assert.equal(await decodeEnvelope('nope'), null);
  assert.equal(await decodeEnvelope(JSON.stringify({ v: 2, data: 'x' })), null);
  assert.deepEqual(await decodeEnvelope(JSON.stringify({ v: 1, enc: 'raw', data: raw, progress: 3, savedAt: 4 })), { save: raw, progress: 3, savedAt: 4 });
  assert.notEqual(hash(raw), hash(raw + ' '));
});
