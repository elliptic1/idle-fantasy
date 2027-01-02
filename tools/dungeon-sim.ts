// Whole dungeon runs in the real headless World (Todd 2027-01-02: "I only always fight one monster at a time.
// There's never a group, and so it makes it really easy for me to kill them all"). Every party walks in at full
// health with a few potions and plays until it clears the place, falls, or turns back. Each run is played twice
// from the same seed: `before` takes the escorts out of every fight, which is exactly how dungeons were.
//   npx tsx tools/dungeon-sim.ts [runs=16] [party]
// All parties at once, one process each:
//   npx tsx tools/dungeon-sim.ts 0 names | tr '\n' '\0' | xargs -0 -P4 -I{} npx tsx tools/dungeon-sim.ts 16 {}
import * as E from '../src/economy';
import { bagOf } from '../src/vitals';
import { PARTIES } from './combat-parties';

const noop = () => {};
const fakeCtx: unknown = new Proxy({}, {
  get: (_t, k) => k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }) : k === 'measureText' ? () => ({ width: 10 }) : noop,
  set: () => true,
});
const g0 = globalThis as unknown as { document?: unknown; ImageData?: unknown };
g0.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => fakeCtx }) };
g0.ImageData ??= class { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} };
const { World } = await import('../src/world');
const { planInterior } = await import('../src/bigworld/interior');
const { STARFORGE_ID } = await import('../src/bigworld/places');
const { STARFORGE_THREAT } = await import('../src/bigworld/pacing');

export interface Run {
  cleared: boolean; wiped: boolean; secs: number; xp: number; gold: number; fights: number; won: number; kos: number;
  /** Damage taken, in whole-party health bars; and the least health the party was down to. */
  hurt: number; low: number; sizes: number[];
}

/** One dungeon whose entrance sits at encounter level `level`, from full health until cleared, beaten or left (`forge`: the Starforge). */
export function run(party: E.Game, level: number, seed: number, single = false, forge = false): Run {
  const g = structuredClone(party);
  g.seed = 3000 + seed; g.hp = 1; g.vitals = undefined; g.totalKills = Math.max(g.totalKills, 50);
  Object.assign(bagOf(g), { potions: 5, feathers: 1 });
  const w = new World({ getContext: () => fakeCtx } as never, g, new Proxy({}, { get: () => noop }) as never) as unknown as Record<string, any>;
  const poi = { id: forge ? STARFORGE_ID : `2:${seed}:${seed * 5}:0`, kind: 'dungeon' as const, name: 'Testdeep', region: seed % 8 };
  w.planFor = () => ({ castle: null, plan: planInterior(g.seed, poi, level, seed % 8) });
  const r: Run = { cleared: false, wiped: false, secs: 0, xp: 0, gold: 0, fights: 0, won: 0, kos: 0, hurt: 0, low: 1, sizes: [] };
  const start = w.startBattle.bind(w), finish = w.finish.bind(w);
  w.startBattle = (foe: any) => {
    if (single && foe.group) { foe.group = undefined; }
    start(foe);
    r.fights++; r.sizes.push(w.battle.foes.length);
  };
  w.finish = (won: boolean, why?: string) => { if (won) r.won++; finish(won, why); };
  const xp0 = g.xpTotal, gold0 = g.goldTotal ?? g.gold;
  if (!w.enterInterior({ ...poi, p: w.pos })) throw new Error('no way in');
  let hp = 1, ko = 0;
  while (r.secs < (forge ? 5400 : 1800) && w.inside && !w.defeat) {
    w.update(1 / 15, 0); r.secs += 1 / 15;
    const now = g.hp ?? 1, k = (g as any).vitals?.ko.filter(Boolean).length ?? 0;
    if (now < hp) r.hurt += hp - now;
    if (k > ko) r.kos += k - ko;
    hp = now; ko = k; r.low = Math.min(r.low, now);
  }
  r.wiped = !!w.defeat;
  r.cleared = !!g.world!.interiors?.[poi.id]?.b;
  r.xp = g.xpTotal - xp0; r.gold = (g.goldTotal ?? g.gold) - gold0;
  return r;
}

const avg = (xs: number[]) => xs.reduce((a, v) => a + v, 0) / Math.max(1, xs.length);
export function stats(rs: Run[]) {
  const secs = avg(rs.map(r => r.secs));
  return {
    clear: avg(rs.map(r => +r.cleared)), wipe: avg(rs.map(r => +r.wiped)), winFight: avg(rs.map(r => r.won)) / Math.max(1e-9, avg(rs.map(r => r.fights))),
    fights: avg(rs.map(r => r.fights)), hurt: avg(rs.map(r => r.hurt)), low: avg(rs.map(r => r.low)), kos: avg(rs.map(r => r.kos)),
    secs, xp: avg(rs.map(r => r.xp)), xpMin: avg(rs.map(r => r.xp)) / secs * 60, goldMin: avg(rs.map(r => r.gold)) / secs * 60,
    size: avg(rs.flatMap(r => r.sizes)), grouped: avg(rs.flatMap(r => r.sizes.map(n => +(n > 1)))),
  };
}

const CASUAL = [1, 3, 7, 14, 30];
/** A new party, the recorded Todd-stage ones (combat-parties.ts) and a casual player's saves by day (progress.ts). */
export const NAMES = ['new', ...Object.keys(PARTIES), ...CASUAL.map(d => `casual day ${d}`)];
export async function party(name: string): Promise<E.Game> {
  if (name === 'new') return E.newGame(0, 7);
  if (PARTIES[name]) return PARTIES[name]();
  const day = Number(name.split(' ').at(-1)), { simulate } = await import('./progress');
  const g = simulate(7, day, [day]).saves.get(day)!;
  g.world!.inside = undefined; g.world!.dest = undefined;
  return g;
}

if (process.argv[1]?.endsWith('dungeon-sim.ts')) {
  const runs = Number(process.argv[2] ?? 16), want = process.argv[3] ?? '';
  if (want === 'names') { console.log(NAMES.join('\n')); process.exit(0); }
  const p = (x: number) => `${(x * 100).toFixed(0)}%`.padStart(4);
  console.log('party / dungeon'.padEnd(52) + '         clear wipe fights won  foes grouped | hurt  low  KOs |  min   XP     XP/min gold/min');
  for (const name of NAMES) {
    if (want && name !== want) continue;
    const g = await party(name), P = E.partyPower(g);
    for (const [label, lvl] of [['easier', Math.max(0, P - 1)], ['even', P], ...(P > STARFORGE_THREAT - 1 ? [['Starforge', STARFORGE_THREAT] as const] : [])] as const) for (const single of process.env.ONLY === 'after' ? [false] : [true, false]) {
      const s = stats(Array.from({ length: runs }, (_, k) => run(g, lvl, k + 1, single, label === 'Starforge')));
      console.log(`${name} Lv ${E.partyLevel(g).toFixed(0)}, ${label} (${lvl.toFixed(1)})`.padEnd(52), single ? 'before' : 'after ', p(s.clear), p(s.wipe), s.fights.toFixed(1).padStart(5), p(s.winFight), s.size.toFixed(2).padStart(5), p(s.grouped).padStart(7), '|', s.hurt.toFixed(2).padStart(5), p(s.low), s.kos.toFixed(1).padStart(4), '|', (s.secs / 60).toFixed(1).padStart(4), E.format(s.xp).padStart(7), E.format(s.xpMin).padStart(7), E.format(s.goldMin).padStart(7));
    }
  }
}
