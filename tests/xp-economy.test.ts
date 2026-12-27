// XP economy rebalance (Todd, 2026-12-10): "came back to 1,000 banked XP at +30 XP/min, and a
// landmark gave 16 XP". One-off rewards are now minutes of the CURRENT idle rate (XP_MINUTES), the
// raw idle rate is lower (IDLE_XP) and offline banking tapers harder (AWAY_TAPER), so exploring
// clearly beats idling while idle still pays. The pacing table lives in tests/progress.test.ts; the
// last test here drives the real World headless and prints XP per hour, idle-only vs exploring.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import { hallFor } from '../src/bigworld/landmark-interior';
import { fightXp } from '../src/combat';
import { LIVE_XP_MULT, simulate } from '../tools/progress';

const noop = () => {};
const fakeCtx: unknown = new Proxy({}, {
  get: (_t, k) => k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }) : noop,
  set: () => true,
});
const g0 = globalThis as unknown as { document?: unknown };
g0.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => fakeCtx }) };
(globalThis as unknown as { ImageData?: unknown }).ImageData ??= class { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} };
const { World } = await import('../src/world');

const { saves } = simulate(7, 7, [1, 7]);
const save = (d: number) => structuredClone(saves.get(d)!);
const toasts: { title: string; detail: string }[] = [];
const signals = new Proxy({}, { get: (_t, k) => k === 'toast' ? (t: { title: string; detail: string }) => toasts.push(t) : noop }) as never;
const world = (g: E.Game) => { const w = new World({ getContext: () => fakeCtx } as never, g, signals); return { w, W: w as unknown as Record<string, any> }; };

test("Todd's targets: one-off rewards in minutes of the current idle rate", () => {
  const M = E.XP_MINUTES;
  assert.ok(M.discover >= 10 && M.discover <= 20, 'a landmark-type discovery: 10-20 min');
  assert.equal(M.first, 2 * M.discover, 'first-time landmark or city: 2x');
  // Todd 2026-12-10: "This shouldn't be finding experience points in treasure chests": no chest XP at
  // all; fights carry the live XP chests used to (a normal fight 3 min, 2.25-6 by group and threat).
  assert.equal('chest' in M, false, 'chests pay no XP');
  assert.equal('interiorChest' in M, false, 'dungeon chests pay no XP');
  assert.ok(M.fight === 3 && M.fightMax <= 6 && !('fightMin' in M), 'a normal fight: 3 min, at most 6, no minimum (weak foes: level gap)');
  assert.ok(M.rare >= 30 && M.jelly >= 30 && M.guardian >= 30 && M.dungeonBoss >= 30, 'rares and bosses: 30+ min');
  // Rests are repeatable every 30 min, so they stay small.
  assert.ok(M.rest <= 5);
});

test('rewards scale with the idle rate, which grows with level', () => {
  const lo = save(1), hi = save(7);
  // (One-off rewards are minutes of the rate before the level gap, economy.baseXpPerMin.)
  assert.ok(E.baseXpPerMin(hi) > 1.3 * E.baseXpPerMin(lo), 'a week in, the idle rate is higher');
  for (const g of [lo, hi]) {
    const per = E.baseXpPerMin(g);
    assert.equal(E.xpMinutes(g, 15), Math.ceil(per * 15));
    assert.ok(E.xpMinutes(g, E.XP_MINUTES.first) >= 30 * per - 1);
  }
  assert.ok(E.xpMinutes(hi, E.XP_MINUTES.first) > E.xpMinutes(lo, E.XP_MINUTES.first));
});

/** The encounter level whose foes match the party's level (no level gap: full XP). */
const evenLevel = (g: E.Game) => { let lo = 0, hi = 12; for (let k = 0; k < 40; k++) { const m = (lo + hi) / 2; if (E.foeLevel(m) < E.partyLevel(g)) lo = m; else hi = m; } return hi; };

test('fights pay 3 idle minutes (up to 6: groups and tougher foes more; weaker foes by the level gap), Haste doubles', () => {
  const g = save(7); g.level = evenLevel(g);
  const per = E.baseXpPerMin(g);
  const one = fightXp(g, g.level, [1]);
  assert.equal(one, E.xpMinutes(g, 3), 'one ordinary foe at the party level: 3 min');
  const group = fightXp(g, g.level, [2, 1, 1]);
  assert.ok(group > one && group <= Math.ceil(per * 6) + 1, `a group pays more, at most 6 min (${(group / per).toFixed(2)})`);
  assert.ok(fightXp(g, g.level - 0.5, [1]) < one, 'weaker foes pay less (level gap)');
  assert.equal(fightXp(g, g.level - 3, [1]), 0, 'far weaker foes pay nothing (no minimum)');
  assert.ok(fightXp(g, g.level + 3, [3, 1]) <= Math.ceil(per * 6) + 1, 'capped at 6 min');
  assert.equal(fightXp(g, g.level, [1], 2), Math.round(E.xpMinutes(g, 3) * 2));
});

test('quests pay 30-60 idle minutes (the big story chapters up to 90)', () => {
  for (const xpMin of [2.4, 3, 4, 5, 7, 8, 9, 12]) {
    const m = E.questXpMinutes(xpMin);
    assert.ok(m >= 30 && m <= 60, `quest weight ${xpMin} -> ${m} min`);
  }
  assert.equal(E.questXpMinutes(45), 90, 'the last story chapter is capped');
});

test('offline banking tapers: 2 h at full rate, then 0.4, at most 4.4 h of credit', () => {
  assert.equal(E.effectiveSeconds(2 * 3600), 2 * 3600);
  assert.ok(Math.abs(E.MAX_EFFECTIVE_HOURS - 4.4) < 1e-9);
  assert.equal(E.effectiveSeconds(48 * 3600), E.effectiveSeconds(8 * 3600));
});

test('discovering a landmark pays ~30 idle minutes (first time, by the lands\' level gap), shown in its popup', () => {
  const g = save(7);
  const { w, W } = world(g);
  W.nextEnemy = 1e9; W.nextChest = 1e9;
  // A streamed landmark if one is near, else one made up beside the party (discover() needs only these fields).
  const near = W.chart.pois.find((q: { id: string; kind: string }) => q.kind === 'landmark' && !W.explorer.known(q.id) && !hallFor(g.seed, q as never));   // (one to go into pays the same inside: landmark-interior-live.test.ts)
  const any = W.chart.pois[0];
  const made = (n: number) => ({ ...any, id: `test:landmark${n}`, kind: 'landmark', name: 'The Test Stone', p: w.pos });
  let n = 0;
  while (hallFor(g.seed, made(n))) n++;
  const poi = near ?? made(n);
  assert.ok(poi && !W.explorer.known(poi.id), 'an undiscovered landmark');
  const want = E.xpMinutesHere(g, E.XP_MINUTES.first), xp0 = g.xpTotal;
  toasts.length = 0;
  W.discover(poi, Date.now());
  assert.equal(g.xpTotal - xp0, want);
  assert.ok(want > 250, `a day-7 landmark in its own lands is worth hundreds of XP (${want}), not 16`);
  const shown = W.arrival ? W.arrival.reward : toasts.map(t => t.detail).join(' ');
  assert.match(shown, new RegExp(`\\+${E.format(want).replace(/[.,]/g, '.')} XP`), shown);
  // A second visit pays nothing more.
  const xp1 = g.xpTotal;
  W.discover(poi, Date.now() + 3600_000);
  assert.equal(g.xpTotal, xp1);
});

test('Todd 2026-12-10: a chest never pays XP, only gold (x CHEST_GOLD_BONUS) or gear', () => {
  const g = save(7);
  const { W } = world(g);
  // Watch every treasure reveal (what the chest screen shows).
  const shown: { reward: { kind: string; text?: string; note?: string } }[] = [];
  const reveal = W.reveal.bind(W);
  W.reveal = (r: (typeof shown)[number]) => { shown.push(r); reveal(r); };
  // Gear that a chest's tier-3 find beats: since 2026-12-11 a spare (no better than what the hero
  // has) is sold silently and its chest shows only gold, so only a kept item shows as 'item'.
  for (const r of g.gear) r.tier = 1;
  g.stash = Array(12).fill(0);
  for (let k = 0; k < 30; k++) {
    const xt0 = g.xpTotal, floats0 = W.rewardFloats.length;
    W.openChest(3, null);
    assert.equal(g.xpTotal, xt0, 'no XP earned');
    for (const f of W.rewardFloats.slice(floats0)) assert.doesNotMatch(f.text, /XP/, 'no XP float');
  }
  assert.equal(shown.length, 30);
  for (const r of shown) assert.doesNotMatch(JSON.stringify(r.reward), /XP/, 'the reveal never says XP');
  const kinds = shown.map(r => r.reward.kind);
  assert.ok(kinds.filter(x => x === 'gold').length >= 20 && kinds.includes('item'), kinds.join());
  // A gold chest pays CHEST_GOLD_BONUS x the old amount (no Haste in tests).
  for (let k = 0; k < 50; k++) {
    const before = g.goldTotal, n = shown.length;
    W.openChest(1, null);
    if (shown[n]?.reward.kind !== 'gold') continue;
    // 2026-12-14: times the lands' gold share (economy.landGoldShare: outgrown lands pay a sliver).
    const want = Math.max(1, Math.round(E.chestGold(g, E.CHEST_GOLD_BONUS) * E.landGoldShare(g)));
    assert.equal(g.goldTotal - before, want);
    assert.equal(shown[n].reward.text, `+${E.format(want)} gold`);
    break;
  }
});
test('simulation: XP per hour, idle-only vs active exploring (headless World)', () => {
  const rows: string[] = [];
  for (const day of [1, 7]) {
    const g = save(day);
    // The level gap (Todd 2026-12-11) pays nothing for areas the party has outgrown, and the pacing saves
    // run ahead of the land they walk (day 7: Lv 35 heroes in Lv ~30-34 lands, heading back to Lv ~27 ones).
    // This compares idle with active play, not the gap, so the day-7 party is held at Lv 30 (gap ~0).
    for (const h of g.heroes) h.level = Math.min(h.level, 30);
    const perMin = E.idleXpPerMin(g);
    // Idle only: the app open but nothing on screen counts, i.e. the offline rate (HUD XP/min);
    // and an overnight absence (11.5 h, tapered) averaged per real hour.
    const idleHour = perMin * 60;
    const overnight = E.idleRewards(g, E.effectiveSeconds(11.5 * 3600)).xp / 11.5;
    // Active: the real World walking, fighting, opening chests and discovering for 10 minutes.
    const { w } = world(g);
    const mins = 10, x0 = g.xpTotal, k0 = g.totalKills, c0 = g.chests;
    for (let f = 0; f < mins * 60 * 30; f++) { g.hp = Math.max(g.hp, 0.5); w.update(1 / 30, 0); }
    const activeHour = (g.xpTotal - x0) * 60 / mins;
    const mult = activeHour / idleHour;
    rows.push(`  day ${String(day).padStart(2)} | Lv ${E.partyLevel(g)} → region ${g.level.toFixed(2)} gap ${E.xpGap(g, g.level).toFixed(2)} | idle ${E.format(Math.round(idleHour)).padStart(6)}/h (HUD ${E.format(Math.round(perMin))}/min) | overnight ${E.format(Math.round(overnight)).padStart(6)}/h | exploring ${E.format(Math.round(activeHour)).padStart(7)}/h = ${mult.toFixed(1)}x idle | ${g.totalKills - k0} kills, ${g.chests - c0} chests in ${mins} min`);
    assert.ok(mult >= 6, `day ${day}: exploring must clearly beat idling (${mult.toFixed(1)}x)`);
    assert.ok(mult <= 30, `day ${day}: but not absurdly (${mult.toFixed(1)}x)`);
    assert.ok(mult >= LIVE_XP_MULT * 0.6, `the pacing sim's LIVE_XP_MULT ${LIVE_XP_MULT} is not far above the real World (${mult.toFixed(1)}x)`);
  }
  console.log(['XP PER HOUR (seed 7): idle only vs active exploring', ...rows].join('\n'));
});

test('Todd 2026-12-10: no chest path in world.ts grants or shows XP (road, dungeon, gear, gem chests)', async () => {
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('../src/world.ts', import.meta.url), 'utf8');
  const body = (name: string) => {
    const at = src.indexOf(`  private ${name}(`);
    assert.ok(at >= 0, name);
    return src.slice(at, src.indexOf('\n  }\n', at)).replace(/\/\/.*$/gm, '');
  };
  for (const fn of ['openChest', 'interiorChest', 'gemChest']) {
    assert.doesNotMatch(body(fn), /earnXp|xpMinutes|XP_MINUTES|chestXp|XP/, `${fn} pays or shows no XP`);
  }
  assert.doesNotMatch(src, /chestXp/, 'the chest-XP helper is gone');
});
