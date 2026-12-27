// How often the party fights on a live walk, how long it walks between fights and what a fight costs
// and pays: the real World, headless. Usage: npx tsx tools/fight-pace.ts [minutes] [seed]
import * as E from '../src/economy';
import { simulate } from './progress';

const noop = () => {};
const fakeCtx: unknown = new Proxy({}, {
  get: (_t, k) => k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }) : noop,
  set: () => true,
});
const G = globalThis as Record<string, unknown>;
G.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => fakeCtx }) };
G.ImageData ??= class { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} };
const { World } = await import('../src/world');

const mins = Number(process.argv[2] ?? 20), DT = 1 / 30;
for (const seed of [Number(process.argv[3] ?? 7)]) {
  const { saves } = simulate(seed, 7, [1, 3, 7]);
  for (const day of [1, 3, 7]) {
    const g = structuredClone(saves.get(day)!);
    const w = new World({ getContext: () => fakeCtx } as never, g, new Proxy({}, { get: () => noop }) as never), W = w as unknown as Record<string, any>;
    const x0 = g.xpTotal, k0 = g.totalKills;
    const gaps: number[] = [], cost: number[] = [], len: number[] = [];
    let other = 0, otherLast = false, fights = 0, sights = 0, wipes = 0, fighting = false, seen: unknown = null, down = false, end = 0, hp0 = 1, start = 0, battleT = 0;
    for (let f = 0; f < mins * 60 * 30; f++) {
      const t = f * DT;
      w.update(DT, 0);
      if (W.enemy && W.enemy !== seen) { sights++; seen = W.enemy; }
      if (!!W.defeat !== down) { down = !down; if (down) wipes++; }
      const b = !!W.battle;
      if (b) battleT += DT;
      if (b && !fighting) { if (W.battle.foe.interior || W.battle.foe.boss) other++; else if (!otherLast && fights) gaps.push(t - end); otherLast = !!(W.battle.foe.interior || W.battle.foe.boss); fights++; hp0 = g.hp ?? 1; start = t; }
      if (!b && fighting) { end = t; cost.push(hp0 - (g.hp ?? 1)); len.push(t - start); }
      fighting = b;
    }
    const mid = (a: number[]) => [...a].sort((x, y) => x - y)[a.length >> 1] ?? 0, avg = (a: number[]) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
    console.log(`seed ${seed} day ${day} Lv ${E.partyLevel(g).toFixed(0)}: ${(fights / mins).toFixed(1)} fights/min (${other} of ${fights} in dungeons or bosses), ${(sights / mins).toFixed(1)} groups seen/min, median ${mid(gaps).toFixed(0)} s between wild fights (shortest ${Math.min(...gaps).toFixed(0)}), fight ${avg(len).toFixed(0)} s, ${(battleT / mins / 0.6).toFixed(0)}% of play in battle, costs ${(100 * avg(cost)).toFixed(0)}% HP, ${wipes} wipes, ${((g.totalKills - k0) / mins).toFixed(1)} kills/min, ${((g.xpTotal - x0) / mins / E.idleXpPerMin(g)).toFixed(1)}x idle XP`);
  }
}
