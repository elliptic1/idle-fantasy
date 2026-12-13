// KO / healing balance (Todd 2026-12-11: Final Fantasy rules, no HP back from walking). Drives the real
// World headless from a fresh save for `hours` of active play: the player levels everyone and buys gear
// as soon as they can (as tools/early-xp.ts). Counts wipes, KOs, revivals by source, Cures and potions,
// and prints levels and gold every `every` minutes, so a death spiral at Lv 1-5 shows at a glance.
// Run: npx tsx tools/ko-sim.ts [hours=3] [seed=7] [every=15]   (env NO_NUDGE=1, DLOG=1: see the stall nudge below)
import * as E from '../src/economy';
import * as V from '../src/vitals';

const noop = () => {};
const fakeCtx: unknown = new Proxy({}, {
  get: (_t, k) => k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }) : noop,
  set: () => true,
});
const g0 = globalThis as unknown as { document?: unknown };
g0.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => fakeCtx }) };
(globalThis as unknown as { ImageData?: unknown }).ImageData ??= class { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} };

export interface KoTally {
  wipes: number; kos: number; fights: number;
  revive: { raise: number; feather: number; church: number; spring: number; camp: number; other: number };
  cures: number; potions: number; churchGold: number; wipeGold: number; fledToHeal: number;
}
export interface KoRow { nudges: number; minute: number; levels: number[]; gold: number; kills: number; ko: number; hp: number; potions: number; feathers: number; t: KoTally }

/** `hours` of active play on a fresh save; one row every `every` minutes (and a tally of the whole run). */
export async function koGame(hours = 3, seed = 7, every = 15, fps = 15): Promise<KoRow[]> {
  const { World } = await import('../src/world');
  const realNow = Date.now;
  let simMs = Date.UTC(2026, 11, 10, 13);
  Date.now = () => simMs;
  try {
    const g = E.newGame(Date.now(), seed);
    g.introSeen = true;
    const t: KoTally = { wipes: 0, kos: 0, fights: 0, revive: { raise: 0, feather: 0, church: 0, spring: 0, camp: 0, other: 0 }, cures: 0, potions: 0, churchGold: 0, wipeGold: 0, fledToHeal: 0 };
    let lastReviveSource: keyof KoTally['revive'] | null = null;
    const signals = new Proxy({}, {
      get: (_o, k) => k !== 'toast' ? noop : (n: { title?: string; detail?: string }) => {
        const s = `${n.title ?? ''} ${n.detail ?? ''}`;
        if (/church|priest/i.test(s) && /revived/i.test(s)) { lastReviveSource = 'church'; const m = /took ([\d,]+) gold/.exec(s); if (m) t.churchGold += Number(m[1].replace(/,/g, '')); }
        else if (/Spring|Oasis/.test(s) && /revived/i.test(s)) lastReviveSource = 'spring';
        else if (/^Revived at/.test(n.title ?? '')) lastReviveSource = 'camp';
        else if (/wakes up/.test(n.title ?? '')) { const m = /Lost ([\d,]+) gold/.exec(s); if (m) t.wipeGold += Number(m[1].replace(/,/g, '')); }
        else if (/ to |Off to .* to heal/.test(n.title ?? '') && /church|spring|camp/i.test(n.detail ?? '')) t.fledToHeal++;
      },
    }) as never;
    const w = new World({ getContext: () => fakeCtx } as never, g, signals);
    const W = w as unknown as Record<string, any>;
    const care = W.careEvent.bind(W);
    W.careEvent = (e: V.CareEvent) => {
      if (e.kind === 'cure' || e.kind === 'cureAll') t.cures++;
      else if (e.kind === 'potion') t.potions++;
      else lastReviveSource = e.kind;   // raise | feather
      care(e);
    };
    const rows: KoRow[] = [];
    let ko = V.vitalsOf(g).ko.slice(), defeat = false, battle = false, lastPos = '', lastKills = 0, still = 0, nudges = 0;
    const frames = Math.round(60 * fps);
    for (let m = 1; m <= hours * 60; m++) {
      for (let f = 0; f < frames; f++) {
        simMs += 1000 / fps;
        w.update(1 / fps, 0);
        const now = V.vitalsOf(g).ko;
        if (W.defeat && !defeat) t.wipes++;
        defeat = !!W.defeat;
        if (!!W.battle && !battle) t.fights++;
        battle = !!W.battle;
        for (let i = 0; i < 4; i++) {
          if (now[i] && !ko[i]) t.kos++;
          else if (!now[i] && ko[i] && !defeat) t.revive[lastReviveSource ?? 'other']++;
        }
        if (!now.some((k, i) => ko[i] && !k)) { /* keep the source for a later rising edge */ } else lastReviveSource = null;
        ko = now.slice();
        if (f % (5 * fps) === 0) { E.levelAll(g); E.upgradeBest?.(g); }
      }
      if (process.env.DIAG) console.error(m, 'pos', W.pos?.map((x: number) => x.toFixed(4)).join(','), 'hp', g.hp?.toFixed(2), 'ko', V.koCount(g), 'battle', !!W.battle, 'inside', !!W.interior || !!W.inside, 'town', W.town?.name ?? W.inTown ?? '', 'heal', W.healGoal?.name ?? '', 'dest', W.dest ? 'y' : '', 'defeat', !!W.defeat, 'arrival', !!W.arrival, 'pause', ((W.pauseUntil ?? 0) - W.clock).toFixed(1), 'kills', g.totalKills, 'enemy', !!W.enemy, 'next', ((W.nextEnemy ?? 0) - W.clock).toFixed(0));
      const here = String(W.pos);
      if (here === lastPos && !process.env.NO_NUDGE) W.setDestination?.(null);
      lastPos = here;
      // A headless stall used to need this (an ignored passive group on the party's own tile, which the
      // berth detour sidestepped for ever); fixed 2026-12-11 (world.ts berth + checkStuck). NO_NUDGE=1
      // turns these nudges off to check that; DLOG=1 prints the decision log after 3 min without a kill.
      if (process.env.DLOG && g.totalKills === lastKills && !W.battle && still === 2) {
        const { decideLog, formatLine } = await import('../src/bigworld/decide-log');
        console.error(`--- minute ${m}: no kills for 3 min, last decisions:`);
        for (const e of decideLog.entries().slice(-40)) console.error(formatLine(e));
      }
      if (g.totalKills === lastKills && !W.battle && ++still >= 3 && !process.env.NO_NUDGE) { W.enemy = null; nudges++; still = 0; }
      else if (g.totalKills !== lastKills) still = 0;
      lastKills = g.totalKills;
      if (m % every === 0) {
        const bag = V.bagOf(g);
        rows.push({ nudges, minute: m, levels: g.heroes.map(h => h.level), gold: Math.floor(g.gold), kills: g.totalKills, ko: V.koCount(g), hp: V.livingHp(g), potions: bag.potions, feathers: bag.feathers, t: JSON.parse(JSON.stringify(t)) });
      }
    }
    if (process.env.DUMP) {
      const flat: Record<string, unknown> = {};
      for (const k of Object.keys(W)) { const x = W[k]; if (x == null || ['number', 'boolean', 'string'].includes(typeof x)) flat[k] = x; }
      console.error(JSON.stringify(flat));
      console.error('enemy', JSON.stringify(W.enemy, (k, x) => k === 'look' || k === 'group' ? undefined : x));
    }
    return rows;
  } finally { Date.now = realNow; }
}

if (process.argv[1]?.endsWith('ko-sim.ts')) {
  const [hours = 3, seed = 7, every = 15] = process.argv.slice(2).map(Number);
  const rows = await koGame(hours, seed, every);
  console.log('min  levels        gold  kills fights wipes KOs  raise feath church spring camp other  cures pots  KO now  potions');
  for (const r of rows) {
    const v = r.t.revive;
    console.log(`${String(r.minute).padStart(3)}  ${r.levels.join('/').padEnd(12)} ${String(r.gold).padStart(6)} ${String(r.kills).padStart(5)} ${String(r.t.fights).padStart(6)} ${String(r.t.wipes).padStart(5)} ${String(r.t.kos).padStart(4)}  ${String(v.raise).padStart(5)} ${String(v.feather).padStart(5)} ${String(v.church).padStart(6)} ${String(v.spring).padStart(6)} ${String(v.camp).padStart(4)} ${String(v.other).padStart(5)}  ${String(r.t.cures).padStart(5)} ${String(r.t.potions).padStart(4)}  ${String(r.ko).padStart(6)}  ${r.potions}p ${r.feathers}f`);
  }
  const last = rows.at(-1)!;
  console.log(`church gold ${last.t.churchGold}, wipe gold lost ${last.t.wipeGold}, trips to heal ${last.t.fledToHeal}, stall nudges ${last.nudges}`);
}
