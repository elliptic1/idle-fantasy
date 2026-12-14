// Economy balance sim (Todd 2026-12-14: "when I'm in an easy part of the map and I'm not getting experience
// anymore, I'm still getting gold ... I can upgrade all my armor ... [level-matched foes are] not doing any
// damage to me at all"). Three parts, all on the casual-player saves of tools/progress.ts (seed 7):
//   gold   - the headless World walks for `minutes` on several seeds, once in the party's own lands (frontier)
//            and once back home (outgrown lands, no XP), the player spending on "Upgrade best" every 2 min.
//            Gold per hour by source (ledger tags), overworld chests per hour, power before / after.
//   fights - real live battles (job AI, foe turns) from full HP: party HP lost per fight, rounds to win,
//            rounds the foes would need to wipe the party, KOs and wipes, for foes at the party's hero level
//            and at the lifted level of outgrown lands (power - 1.5), with the save's gear and over-geared.
//   gear   - an outgrown-lands party spending a steady income on upgrades: power vs hero level by hour.
//   npx tsx tools/econ-sim.ts [gold|fights|gear|all] [minutes=12] [seeds=7,1337,3]   (SRC=<dir with src/> for another tree)
import { pathToFileURL } from 'node:url';
const SRC = process.env.SRC ?? new URL('..', import.meta.url).pathname;
const mod = (p: string) => import(pathToFileURL(`${SRC}/src/${p}`).href);
const noop = () => {};
const stub: any = new Proxy(function () {}, {
  get: (_t, k) => k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h })
    : k === 'getTransform' ? () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 })
    : k === 'measureText' ? (t: string) => ({ width: String(t).length * 4 })
    : k === 'getImageData' ? (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(Math.max(1, w * h * 4)), width: w, height: h })
    : k === Symbol.toPrimitive ? () => 0 : stub,
  apply: () => stub, set: () => true,
});
const g0 = globalThis as any;
g0.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => stub }) };
g0.ImageData ??= class { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} };
g0.DOMMatrix ??= class { a = 1; b = 0; c = 0; d = 1; e = 0; f = 0; };
g0.OffscreenCanvas ??= class { constructor(public width: number, public height: number) {} getContext() { return stub; } };

const E = await mod('economy.ts');
const Gen = await mod('bigworld/gen.ts');
const M = await mod('bigworld/migrate.ts');
const L = await mod('analytics/ledger.ts');
const FG = await mod('foe-group.ts');
const C = await mod('combat.ts');
const { World } = await mod('world.ts');
const P = await import(pathToFileURL(`${SRC}/tools/progress.ts`).href);

const signals = () => new Proxy({}, { get: () => noop }) as never;
const pct = (x: number) => `${(x * 100).toFixed(0)}%`;
const avg = (xs: number[]) => xs.reduce((a, v) => a + v, 0) / Math.max(1, xs.length);
const lv = (g: any) => E.partyLevel(g);

/** Casual-player saves (tools/progress.ts, seed 7). */
export function saves(days = [3, 7, 14], seed = 7) {
  const { saves } = P.simulate(seed, Math.max(...days), days);
  return days.map(d => ({ day: d, g: saves.get(d) }));
}

// ---- fights -------------------------------------------------------------------------------------------
export interface Fight { won: boolean; wiped: boolean; lost: number; ko: number; rounds: number }
/** One live fight from full HP against `n` foes (lead of `size`) at encounter level `level`. */
export function fight(party: any, level: number, n: number, seed: number, size = 1): Fight {
  const g = structuredClone(party);
  g.seed = 1000 + seed; g.hp = 1; g.vitals = undefined; g.bag = { potions: 0, feathers: 0 }; g.totalKills = Math.max(g.totalKills, 50);
  const w = new World({ getContext: () => stub } as never, g, signals()) as any;
  w.nextEnemy = 1e9; w.nextChest = 1e9;
  const look = (k: number) => ({ archetype: (seed * 7 + k * 3) % 12, hue: 40 + k * 30, size: k === 0 ? size : 1, seed: seed * 13 + k });
  let group: unknown;
  if (n > 1) {
    const slots = FG.groupSlots(Array.from({ length: n }, (_, k) => look(k).size))!;
    group = Array.from({ length: n }, (_, k) => ({ look: look(k), name: 'Foe', side: slots[k].side, fwd: slots[k].fwd }));
  }
  w.startBattle({ p: w.ahead(1.2, 0), look: look(0), name: 'Foe', boss: false, level, group });
  const b = w.battle, jb = w.jobs;
  let ko = 0, wiped = false, minHp = 1;
  for (let f = 0; f < 15 * 600 && w.battle; f++) {
    w.update(1 / 15, 0);
    if (w.battle) { ko = Math.max(ko, jb.down.filter(Boolean).length); minHp = Math.min(minHp, g.hp ?? 1); }
    if (w.defeat) { wiped = true; break; }
  }
  return { won: b.hp <= 0 && !wiped, wiped, lost: wiped ? 1 : 1 - Math.min(minHp, g.hp ?? 1), ko: wiped ? 4 : ko, rounds: b.round };
}
/** Foe turns an even, fresh pool lasts: the HP pool over one foe round's pain (economy.foePain x normalPain), for n foes. */
export function roundsToWipe(g: any, level: number, n: number, size = 1) {
  const lvl = E.combatLevel(level);
  const per = (E.livePain ?? E.foePain)(g, lvl, size) * E.normalPain(level) * (n > 1 ? C.groupHitScale(n) : 1) * n;
  return 1 / Math.max(1e-9, per);
}

export function fightTable(label: string, g: any, rows: { name: string; level: number }[], count = 10) {
  const Pw = E.partyPower(g);
  console.log(`  ${label}: hero Lv ${lv(g).toFixed(0)}, power ${Pw.toFixed(2)} (a Lv ${Gen.levelAt(Pw).toFixed(0)} party's), gear ${g.gear.map((r: any) => `${r.tier}.${r.level}`).slice(0, 3).join(' ')}..., armor edge ${E.partyEdge(g).toFixed(2)}`);
  for (const r of rows) for (const [n, size] of [[1, 1], [2, 1], [3, 1], [1, 2]] as const) {
    const fs = Array.from({ length: count }, (_, k) => fight(g, r.level, n, k, size));
    const won = fs.filter(f => f.won);
    console.log(`    ${r.name.padEnd(28)} foe Lv ${String(Gen.displayLevel(r.level)).padStart(2)} ${size === 2 ? 'Great ' : ''}x${n}${size === 2 ? '' : '      '}: HP lost/fight ${pct(avg(fs.map(f => f.lost))).padStart(4)} (max ${pct(Math.max(...fs.map(f => f.lost))).padStart(4)}) | rounds to win ${avg(won.map(f => f.rounds)).toFixed(1).padStart(4)} | foe rounds to wipe ${roundsToWipe(g, r.level, n, size).toFixed(1).padStart(5)} | KO/fight ${avg(fs.map(f => f.ko)).toFixed(2)} | any KO ${pct(fs.filter(f => f.ko > 0).length / fs.length).padStart(4)} | wipe ${pct(fs.filter(f => f.wiped).length / fs.length).padStart(3)}`);
  }
}

/** The save's gear levelled `hours` of outgrown-lands income further (gold/hour in upgrades of the cheapest row), renown lifted by the fights at power - 1.5. */
export function overgear(base: any, upgradesPerHour: number, hours: number) {
  const g = structuredClone(base);
  for (let h = 0; h < hours; h++) {
    for (let k = 0; k < upgradesPerHour; k++) { E.earnGold(g, E.goldUnit(g), 'sim'); E.upgradeBest(g); }
    E.recordKill(g, E.encounterLevel(0, E.partyPower(g)));
  }
  return g;
}

// ---- gold -----------------------------------------------------------------------------------------------
export interface GoldRun { secs: number; gold: Record<string, number>; chests: Record<string, number>; fights: { lost: number; ko: number; level: number }[]; wipes: number; upgrades: number; p0: number; p1: number; unit0: number; xp: number }
export function goldRun(base: any, minutes: number, home: boolean): GoldRun {
  const g = structuredClone(base);
  g.bag = { potions: 3, feathers: 1 }; g.hp = 1; g.vitals = undefined;
  // Home: back in the start lands (outgrown); else where tools/progress.ts left it, lands that fit it.
  if (home) { g.world = M.freshWorld(g.seed); g.land = 0; }
  const run: GoldRun = { secs: minutes * 60, gold: {}, chests: {}, fights: [], wipes: 0, upgrades: 0, p0: E.partyPower(g), p1: 0, unit0: E.goldUnit(g), xp: 0 };
  L.setLedgerSink((c: string, d: number, tag: string) => { if (c === 'gold' && d > 0) run.gold[tag] = (run.gold[tag] ?? 0) + d; if (c === 'xp' && d > 0) run.xp += d; });
  const realNow = Date.now; let ms = Date.UTC(2026, 11, 14, 13); Date.now = () => ms;
  try {
    const w = new World({ width: 0, height: 0, getContext: () => stub } as never, g, signals()) as any;
    const open = w.openChest.bind(w);
    w.openChest = (tier: number, at: unknown, site?: { kind?: string; poiKind?: string }) => {
      const k = site ? (site.kind === 'stash' ? 'stash' : site.poiKind ?? 'site') : 'open';
      run.chests[k] = (run.chests[k] ?? 0) + 1;
      return open(tier, at, site);
    };
    let inFight = false, hp0 = 1, minHp = 1, ko = 0, flvl = 0;
    const fps = 15;
    for (let f = 0; f < minutes * 60 * fps; f++) {
      ms += 1000 / fps;
      w.update(1 / fps, 0);
      if (w.battle && !inFight) { inFight = true; hp0 = g.hp ?? 1; minHp = hp0; ko = 0; flvl = w.battle.foe.level ?? g.level; }
      if (w.battle) { minHp = Math.min(minHp, g.hp ?? 1); ko = Math.max(ko, w.jobs.down.filter(Boolean).length); }
      if (!w.battle && inFight) { inFight = false; run.fights.push({ lost: Math.max(0, hp0 - minHp), ko, level: flvl }); }
      if (w.defeat && !run.wipes) run.wipes++;
      if (f % (120 * fps) === 0) { E.levelAll(g); run.upgrades += E.upgradeBest(g); }
    }
  } finally { Date.now = realNow; L.setLedgerSink(null); }
  run.p1 = E.partyPower(g);
  return run;
}

function goldTable(label: string, rs: GoldRun[], base: any) {
  const h = rs.reduce((a, r) => a + r.secs, 0) / 3600;
  const tags = [...new Set(rs.flatMap(r => Object.keys(r.gold)))].sort();
  const tot = (t: string) => rs.reduce((a, r) => a + (r.gold[t] ?? 0), 0);
  const all = tags.reduce((a, t) => a + tot(t), 0);
  const unit = avg(rs.map(r => r.unit0));
  const kinds = [...new Set(rs.flatMap(r => Object.keys(r.chests)))].sort();
  const fights = rs.flatMap(r => r.fights);
  console.log(`  ${label}: ${(h * 60).toFixed(0)} min on ${rs.length} seeds, hero Lv ${lv(base).toFixed(0)}, power ${avg(rs.map(r => r.p0)).toFixed(2)} -> ${avg(rs.map(r => r.p1)).toFixed(2)}, XP/h ${E.format(Math.round(avg(rs.map(r => r.xp)) * 3600 / rs[0].secs))}`);
  console.log(`    gold/h ${E.format(Math.round(all / h))} = ${(all / h / unit).toFixed(1)} upgrades/h (cheapest upgrade ${E.format(Math.round(unit))} G); upgrades bought/h ${(rs.reduce((a, r) => a + r.upgrades, 0) / h).toFixed(1)}`);
  for (const t of tags) console.log(`      ${t.padEnd(14)} ${E.format(Math.round(tot(t) / h)).padStart(8)} G/h  ${pct(tot(t) / all).padStart(4)}`);
  console.log(`    overworld chests/h ${(kinds.reduce((a, k) => a + rs.reduce((b, r) => b + (r.chests[k] ?? 0), 0), 0) / h).toFixed(1)}: ${kinds.map(k => `${k} ${(rs.reduce((b, r) => b + (r.chests[k] ?? 0), 0) / h).toFixed(1)}`).join(', ')}`);
  console.log(`    fights/h ${(fights.length / h).toFixed(0)}, HP lost/fight ${pct(avg(fights.map(f => f.lost)))} (p90 ${pct(fights.map(f => f.lost).sort((a, b) => a - b)[Math.floor(fights.length * 0.9)] ?? 0)}), fights with a KO ${pct(fights.filter(f => f.ko > 0).length / Math.max(1, fights.length))}, wipes ${rs.reduce((a, r) => a + r.wipes, 0)}, foe Lv ~${Gen.displayLevel(avg(fights.map(f => f.level)))}`);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const what = process.argv[2] ?? 'all', minutes = Number(process.argv[3] ?? 12);
  const seeds = (process.argv[4] ?? '7,1337,3').split(',').map(Number);
  const ss = what === 'gold' ? [] : saves();
  if (what === 'gold' || what === 'all') {
    console.log('GOLD (live World, player spends on Upgrade best every 2 min)');
    const bySeed = seeds.map(s => saves([3, 7], s));
    for (const k of [0, 1]) {
      const day = bySeed[0][k].day, gs = bySeed.map(b => b[k].g);
      goldTable(`day ${day} saves, their own lands`, gs.map(g => goldRun(g, minutes, false)), gs[0]);
      goldTable(`day ${day} saves, back home (outgrown, no XP)`, gs.map(g => goldRun(g, minutes, true)), gs[0]);
    }
  }
  if (what === 'fights' || what === 'all') {
    console.log('FIGHTS (live battles from full HP, no potions; 10 seeds each)');
    for (const { day, g } of ss) {
      const Pw = E.partyPower(g);
      const rows = [
        { name: 'level-matched (hero Lv)', level: Gen.dangerForLevel(lv(g)) },
        { name: 'outgrown lands (P - 1.5)', level: E.encounterLevel(0, Pw) },
      ];
      fightTable(`day ${day} save`, g, rows);
      const og = overgear(g, 30, 3);
      fightTable(`day ${day} save + 3 h of outgrown-lands gold (90 upgrades)`, og, [
        { name: 'level-matched (hero Lv)', level: Gen.dangerForLevel(lv(og)) },
        { name: 'outgrown lands (P - 1.5)', level: E.encounterLevel(0, E.partyPower(og)) },
      ]);
    }
  }
  if (what === 'gear' || what === 'all') {
    console.log('GEAR (outgrown lands, 30 cheapest-upgrades of gold an hour, hero levels frozen)');
    for (const { day, g } of ss.slice(0, 2)) {
      let cur = structuredClone(g);
      const row = (h: number) => console.log(`  day ${day} +${h} h: power ${E.partyPower(cur).toFixed(2)} (= a Lv ${Gen.levelAt(E.partyPower(cur)).toFixed(0)} party; heroes Lv ${lv(cur).toFixed(0)}), renown ${cur.renown}, gear cap ${E.gearCap(cur)}, weapon lv ${cur.gear[0].level} armor lv ${cur.gear[1].level}, armor edge ${E.partyEdge(cur).toFixed(2)}, pain/turn at hero-Lv foe ${pct(E.foePain(cur, E.combatLevel(Gen.dangerForLevel(lv(cur))), 1) * E.FOE_PAIN)}`);
      row(0);
      for (let h = 1; h <= 8; h++) { cur = overgear(cur, 30, 1); if (h % 2 === 0) row(h); }
    }
  }
}
