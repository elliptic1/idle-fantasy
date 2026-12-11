// Seeded live fights (Todd 2026-12-10: "I've never leveled them up or upgraded their weapons, and
// the enemies are doing no damage to them"). Runs the real World battle (rounds, job AI, foe turns)
// headless from full HP and reports win rate and the party HP left.
// Run: npx tsx tools/fight-sim.ts
import * as E from '../src/economy';
import { groupSlots } from '../src/foe-group';
import { dangerAt, levelOf } from '../src/bigworld/gen';

const noop = () => {};
const fakeCtx: unknown = new Proxy({}, {
  get: (_t, k) => k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }) : k === 'measureText' ? () => ({ width: 10 }) : noop,
  set: () => true,
});
const g0 = globalThis as unknown as { document?: unknown };
g0.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => fakeCtx }) };
(globalThis as unknown as { ImageData?: unknown }).ImageData ??= class { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} };
const { World } = await import('../src/world');
const signals = new Proxy({}, { get: () => noop }) as never;

export interface FightResult { won: boolean; wiped: boolean; hp: number; down: number; rounds: number }

/** One live fight of `party` (cloned) against `n` normal foes of `size` at encounter level `level`, from full HP. */
export function fight(party: E.Game, level: number, n: number, seed: number, size = 1): FightResult {
  const g: E.Game = structuredClone(party);
  g.seed = 1000 + seed; g.hp = 1; g.totalKills = Math.max(g.totalKills, 50);
  const w = new World({ getContext: () => fakeCtx } as never, g, signals) as unknown as Record<string, any>;
  w.nextEnemy = 1e9; w.nextChest = 1e9;
  const look = (k: number) => ({ archetype: (seed * 7 + k * 3) % 12, hue: 40 + k * 30, size: k === 0 ? size : 1, seed: seed * 13 + k });
  let group: unknown;
  if (n > 1) {
    const slots = groupSlots(Array.from({ length: n }, (_, k) => look(k).size))!;
    group = Array.from({ length: n }, (_, k) => ({ look: look(k), name: 'Foe', side: slots[k].side, fwd: slots[k].fwd }));
  }
  w.startBattle({ p: w.ahead(1.2, 0), look: look(0), name: 'Foe', boss: false, level, group });
  const b = w.battle, jb = w.jobs;
  let down = 0, wiped = false;
  for (let f = 0; f < 30 * 600 && w.battle; f++) {
    w.update(1 / 30, 0);
    if (w.battle) down = jb.down.filter(Boolean).length;
    if (w.defeat) { wiped = true; break; }
  }
  return { won: b.hp <= 0 && !wiped, wiped, hp: wiped ? 0 : g.hp ?? 1, down: wiped ? 4 : down, rounds: b.round };
}

/**
 * A wipe, then live play: the party is beaten (three Lv 2 foes), wakes at a camp and must carry on
 * (rest, walk, win fights). Returns what happened over `minutes` of play after the fight.
 */
export function wipeThenPlay(minutes = 4, seed = 3) {
  const g = freshParty(); g.seed = 2000 + seed; g.hp = 1; g.totalKills = 50;
  // 2026-12-11 (FF rules, vitals.ts): a fresh party now Cures and drinks potions between fights, so
  // the beaten party here is one with no MP, an empty bag and its thief (Slip Away) already down.
  g.bag = { potions: 0, feathers: 0 }; g.vitals = { hp: [1, 0, 1, 1], mp: [0, 0, 0, 0], ko: [false, true, false, false] };
  const w = new World({ getContext: () => fakeCtx } as never, g, signals) as unknown as Record<string, any>;
  w.nextEnemy = 1e9; w.nextChest = 1e9;
  const look = (k: number) => ({ archetype: (seed + k * 3) % 12, hue: 40, size: 1, seed: seed * 13 + k });
  const slots = groupSlots([1, 1, 1])!;
  const level = E.encounterLevel(LV2_DANGER + 0.3, E.partyPower(g));
  w.startBattle({ p: w.ahead(1.2, 0), look: look(0), name: 'Foe', boss: false, level, group: [0, 1, 2].map(k => ({ look: look(k), name: 'Foe', side: slots[k].side, fwd: slots[k].fwd })) });
  let wiped = false, respawned = false;
  for (let f = 0; f < 30 * 120 && !(wiped && !w.defeat); f++) { w.update(1 / 30, 0); if (w.defeat) wiped = true; }
  respawned = wiped && !w.defeat && (g.hp ?? 0) > 0;
  const camp = w.game.world?.camp, k0 = g.totalKills, x0 = g.xpTotal;
  w.nextEnemy = w.clock + 5;
  let minHp = 1;
  for (let f = 0; f < minutes * 60 * 30; f++) { w.update(1 / 30, 0); if (!w.defeat) minHp = Math.min(minHp, g.hp ?? 1); if (f % 300 === 0) { E.levelAll(g); E.upgradeBest(g); } }
  return { wiped, respawned, camp: !!camp, kills: g.totalKills - k0, xp: g.xpTotal - x0, hp: g.hp ?? 1, minHp };
}

export function stats(rs: FightResult[]) {
  const avg = (xs: number[]) => xs.reduce((a, v) => a + v, 0) / Math.max(1, xs.length);
  const wins = rs.filter(r => r.won);
  return { win: wins.length / rs.length, wipe: rs.filter(r => r.wiped).length / rs.length, hp: avg(wins.map(r => r.hp)), down: avg(rs.map(r => r.down)), rounds: avg(rs.map(r => r.rounds)) };
}

/** A fresh party: Lv 1, starting gear, never upgraded. */
export const freshParty = () => E.newGame(0, 7);
/** Danger in the middle of the "Lv 1" and "Lv 2" home lands (gen.levelOf). */
export const LV1_DANGER = 0.1, LV2_DANGER = 0.5;

export function series(party: E.Game, danger: number, n: number, count = 24, size = 1) {
  const level = E.encounterLevel(danger, E.partyPower(party));
  return stats(Array.from({ length: count }, (_, k) => fight(party, level, n, k, size)));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const fmt = (s: ReturnType<typeof stats>) => `win ${(s.win * 100).toFixed(0).padStart(3)}% wipe ${(s.wipe * 100).toFixed(0).padStart(3)}% | HP left (wins) ${(s.hp * 100).toFixed(0).padStart(3)}% | down ${s.down.toFixed(2)} | rounds ${s.rounds.toFixed(1)}`;
  const p = freshParty();
  console.log(`FRESH Lv 1 party (P ${E.partyPower(p).toFixed(2)})`);
  for (const [label, d] of [['Lv 1 land', LV1_DANGER], ['Lv 2 land', LV2_DANGER]] as const) {
    for (const n of [1, 2, 3]) console.log(`  ${label} (danger ${d}, shown Lv ${levelOf(d)}) x${n}: ${fmt(series(p, d, n))}`);
  }
  if (process.argv.includes('--fresh')) process.exit(0);
  const { simulate } = await import('./progress');
  const { saves } = simulate(7, 14, [1, 2, 3, 5, 7, 10, 14]);
  console.log('ON-LEVEL parties (pacing sim saves, seed 7) at their own encounter level, typical group sizes');
  for (const [day, s] of saves) {
    const P = E.partyPower(s), lo = Math.floor(s.level);
    const ns = [1 + (lo >= 4 ? 1 : 0) + (lo >= 8 ? 1 : 0)]; ns.push(ns[0] + 1, ns[0] + 2);
    for (const n of ns) console.log(`  day ${String(day).padStart(2)} Lv ${s.heroes.map(h => h.level).join('/')} P ${P.toFixed(2)} L ${s.level.toFixed(2)} x${n}: ${fmt(stats(Array.from({ length: 12 }, (_, k) => fight(s, s.level, n, k))))}`);
  }
  void dangerAt;
}
