// Town visits walked headless through the real World, over the bigger towns (town-gen.ts 2026-12-25): many towns,
// seeds and tiers. No visit stalls, every visit ends by its time budget (plus the walk to the gate), what a day of
// visits pays is capped, the venues' scenes play, and old or damaged saves load and play.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import { DAILY_TOWN_REWARDS, type TownRec } from '../src/bigworld/town-life';
import { VENUE_PERKS_PER_DAY } from '../src/bigworld/town-venues';
import { TOUR_BUDGET } from '../src/bigworld/town-tour';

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

const DT = 1 / 20;
// A clock of our own (the World seeds companions and the tour's old favourites by the minute, and counts days by it):
// it starts at a fixed moment and runs with the simulated time, so every run of this test walks the same walks.
const realNow = Date.now;
let clock = Date.UTC(2026, 11, 25, 12);
Date.now = () => clock;
process.on('exit', () => { Date.now = realNow; });
/** How long after its budget a visit may still be going: the walk back to the gate from the last stop, and the party gathering there. */
const HOME = 12;
function setup(seed: number, level = 30) {
  const g = E.newGame(0, seed);
  for (const h of g.heroes) h.level = level;
  const w = new World({ getContext: () => fakeCtx } as never, g, signals);
  return { g, w, W: w as unknown as Record<string, any> };
}
interface Visit { t: number; cap: number; cap0: number; tier: string; size: string; stops: number; scenes: number; stay: boolean; fx: Set<string>; kinds: Set<string>; stuck: number; enterMs: number; folk: number; shows: Set<string>; log: string[] }
function runVisit(w: InstanceType<typeof World>, W: Record<string, any>, poi: { id: string; kind: string; name: string; region: number; p: unknown }, tapEvery = 0): Visit {
  W.lastTownVisit = -1e9;
  const t0 = performance.now();
  assert.ok(W.enterInterior(poi), `entered ${poi.name}`);
  const enterMs = performance.now() - t0;
  const s0 = W.inside, cap = s0.visitMax;
  const v: Visit = { t: 0, cap, cap0: cap, tier: s0.map.tier, size: `${s0.map.w}x${s0.map.h}`, stops: s0.map.stops.length, scenes: 0, stay: !!s0.stay, fx: new Set(), kinds: new Set(), stuck: 0, enterMs, folk: s0.life?.folk.length ?? 0, shows: new Set(), log: [] };
  let lastScene: unknown = null, still = 0, px = -1, py = -1, lastGoal = '';
  while (W.inside && v.t < cap + 200) {
    w.update(DT, 0);
    v.t += DT; clock += DT * 1000;
    if (W.battle) W.battle = null;   // keep the test about the visit
    const s = W.inside;
    if (!s) break;
    v.cap = Math.max(v.cap, s.visitMax);   // reading at the library is not taken from the visit (world.ts)
    // The visit's last minute, for a failure's message: each new goal, and the call to the gate.
    const gk = s.regroup ? 'regroup' : s.goal ? `${s.goal.kind}${s.goal.kind === 'stop' ? ':' + (s.map.stops[s.goal.index]?.kind ?? 'tap') : ''}@${s.goal.at.x},${s.goal.at.y}` : '';
    if (gk && gk !== lastGoal) { lastGoal = gk; v.log.push(`${v.t.toFixed(0)}s ${gk}`); }
    const sc = s.life?.scene;
    if (sc && sc !== lastScene) { v.scenes++; if (sc.fx) v.fx.add(sc.fx); v.kinds.add(s.map.stops[s.stop]?.kind ?? 'tap'); }
    lastScene = sc ?? null;
    if (s.life?.play) v.shows.add(s.life.acts[s.life.play.k].kind);
    // Standing about with nothing going on (no scene, no show, no wait, nobody gathering): a stall when it lasts.
    const busy = s.wait > 0 || s.fade || s.regroup || s.life?.play || W.opening || W.resting || s.x !== px || s.y !== py;   // (a treasure reveal holds the party)
    still = busy ? 0 : still + DT;
    if (still > v.stuck) { v.stuck = still; if (still > 2.9 && !v.log.some(x => x.includes('STILL'))) v.log.push(`${v.t.toFixed(0)}s STILL at ${s.cell.x},${s.cell.y} goal ${s.goal?.kind} stop ${s.map.stops[s.stop]?.kind} battle ${!!W.battle} resting ${W.resting} opening ${W.opening} reading ${s.reading} offer ${!!s.offer} shop ${W.shopHold}`); }
    px = s.x; py = s.y;
    if (tapEvery && Math.round(v.t / DT) % tapEvery === 0 && W.inside) w.tap(20 + (v.t * 37) % 140, 60 + (v.t * 53) % 180);
  }
  assert.equal(W.inside, null, `${poi.name} (${v.tier} ${v.size}) left after ${v.t.toFixed(0)} s (budget ${cap})`);
  return v;
}
const poiOf = (w: InstanceType<typeof World>, k: number, port = false) => ({ id: `pl:${700 + k}`, kind: port ? 'port' : 'town', name: `Walkton ${k}`, region: 0, p: w.pos });

test('idle visits to many towns, three seeds, every tier: none stalls, each ends by its budget, scenes play, the day’s prizes are capped', t => {
  const tiers = new Map<string, { n: number; over: number; t: number; ms: number; scenes: number; stops: number; size: string }>();
  const fx = new Set<string>(), kinds = new Set<string>(), shows = new Set<string>();
  for (const seed of [4242, 77, 190331]) {
    const { g, w, W } = setup(seed);
    for (let k = 0; k < 7; k++) {
      const v = runVisit(w, W, poiOf(w, k, k % 3 === 2));
      const [lo, hi] = TOUR_BUDGET[v.tier as keyof typeof TOUR_BUDGET];
      assert.ok(v.stay ? v.t > hi : v.cap0 >= lo && v.cap0 <= hi, `a ${v.tier}: a long stay, or ${lo}-${hi} s (${v.t.toFixed(0)} s of ${v.cap0})`);
      assert.ok(v.t <= v.cap + HOME, `seed ${seed} town ${k} (${v.tier} ${v.size}): ended ${v.t.toFixed(0)} s, budget ${v.cap} s`);
      assert.ok(v.stuck < 3, `seed ${seed} town ${k}: never stands about with nothing to do (${v.stuck.toFixed(1)} s: ${v.log.filter(x => x.includes('STILL')).concat(v.log.slice(-4)).join(' · ')})`);
      assert.ok(v.scenes >= 2, `seed ${seed} town ${k} (${v.tier}): venue and feature scenes play (${v.scenes})`);
      const a = tiers.get(v.tier) ?? { n: 0, over: -Infinity, t: 0, ms: 0, scenes: 0, stops: 0, size: v.size };
      a.n++; a.over = Math.max(a.over, v.t - v.cap); a.t += v.t; a.ms = Math.max(a.ms, v.enterMs); a.scenes += v.scenes; a.stops += v.stops;
      tiers.set(v.tier, a);
      for (const x of v.fx) fx.add(x);
      for (const x of v.kinds) kinds.add(x);
      for (const x of v.shows) shows.add(x);
      const rec = g.world!.interiors![`pl:${700 + k}`] as TownRec;
      assert.ok((rec.vc ?? 0) <= VENUE_PERKS_PER_DAY, `at most ${VENUE_PERKS_PER_DAY} paid venue gifts a day in one town (${rec.vc})`);
    }
    assert.ok(g.world!.townDay!.n <= DAILY_TOWN_REWARDS, `seed ${seed}: within the day's town budget (${g.world!.townDay!.n}/${DAILY_TOWN_REWARDS})`);
  }
  for (const tier of ['hamlet', 'town', 'city']) assert.ok(tiers.has(tier), `a ${tier} was visited (${[...tiers.keys()]})`);
  assert.ok(kinds.has('venue') && kinds.has('feature') && kinds.has('talk'), `venues, features and people all have scenes (${[...kinds]})`);
  assert.ok(fx.size >= 5, `scenes have their effects (${[...fx]})`);
  for (const [tier, a] of tiers) t.diagnostic(`${tier} ${a.size}: ${a.n} visits, mean ${(a.t / a.n).toFixed(0)} s, latest end ${a.over.toFixed(0)} s past the budget, ${(a.scenes / a.n).toFixed(1)} scenes and ${(a.stops / a.n).toFixed(1)} stops a visit, slowest entry ${a.ms.toFixed(0)} ms`);
  t.diagnostic(`effects: ${[...fx].join(' ')} · shows: ${[...shows].join(' ')}`);
});

test('a city over a week of visits: all of it seen the first time, the stories move on, and it never pays more than the caps', t => {
  const { g, w, W } = setup(4242);
  // Find a city.
  let k = 0, v: Visit | null = null;
  for (; k < 40; k++) { v = runVisit(w, W, poiOf(w, 100 + k)); if (v.tier === 'city') break; }
  assert.equal(v!.tier, 'city', 'found a city');
  const id = `pl:${700 + 100 + k}`, poi = poiOf(w, 100 + k);
  const seenOf = (r: TownRec) => [r.vb, r.vf, r.vn].map(m => (m ?? []).reduce((n, x) => { for (let b = x; b; b &= b - 1) n++; return n; }, 0));
  let day = 0, last = 0;
  const lens: string[] = [];
  {
    for (day = 1; day <= 9; day++) {
      clock += 86_400_000;
      const gold0 = g.gold;
      const r = runVisit(w, W, poi);
      const rec = g.world!.interiors![id] as TownRec, seen = seenOf(rec).reduce((a, b) => a + b, 0);
      assert.ok(r.t <= r.cap + HOME, `day ${day}: ended ${r.t.toFixed(0)} s, budget ${r.cap} s (${r.log.slice(-8).join(' · ')})`);
      assert.ok(seen >= last, 'what has been seen stays seen');
      if (day > 1) assert.ok(!r.stay && seen - last < 6, `day ${day}: nothing much was left for later (${last} -> ${seen})`);
      assert.ok((rec.vc ?? 0) <= VENUE_PERKS_PER_DAY && g.world!.townDay!.n <= DAILY_TOWN_REWARDS, `day ${day}: caps hold`);
      // A visit's gold: a handful of small gifts and shows, a story's payoff now and then, and the chests found on the way (the old once-ever finds).
      assert.ok(g.gold - gold0 <= E.chestGold(g, 1) * 14, `day ${day}: a visit's gold stays small (${Math.round(g.gold - gold0)} vs a chest ${Math.round(E.chestGold(g, 1))})`);
      lens.push(`d${day}:${r.t.toFixed(0)}s/${r.cap} seen ${seen} scenes ${r.scenes}`);
      last = seen;
    }
  }
  const rec = g.world!.interiors![id] as TownRec;
  t.diagnostic(lens.join(' · '));
  t.diagnostic(`stories after nine days: ${JSON.stringify(rec.st)}`);
  assert.ok(rec.st && Object.keys(rec.st).length >= 2, `the town's small stories have begun (${JSON.stringify(rec.st)})`);
});

test('taps everywhere, quest-free: a tapped-about visit still ends; old and damaged saves load and play', () => {
  const { g, w, W } = setup(4242);
  for (let k = 0; k < 3; k++) {
    const v = runVisit(w, W, poiOf(w, 40 + k), 7);
    assert.ok(v.t <= v.cap + 50, `tapped visit ${k} ended within the failsafe (${v.t.toFixed(0)} s, budget ${v.cap})`);
  }
  // An old save: the town was known before venues existed (old layout revision, old fields only).
  const interiors = g.world!.interiors!;
  interiors['pl:760'] = { f: 0, c: [3], x: 5, rep: 12, a: { wish: 1 }, s: 1 } as never;
  const a = runVisit(w, W, poiOf(w, 60));
  const ra = interiors['pl:760'] as TownRec;
  assert.equal(ra.rep! >= 12, true, 'reputation is kept');
  assert.ok(a.scenes >= 1 && (ra.vb || ra.vf || ra.vn), 'and the new places are visited and remembered');
  // A damaged save: every new field is the wrong shape.
  interiors['pl:761'] = { f: 0, c: [], vb: 'x', vf: { a: 1 }, vn: [-5, 'q', 1e99], vk: [1, 2], vd: 'today', vc: -3, st: { c: 'open', g: 99, o: 7, w: {}, h: -2 }, rep: 3 } as never;
  const b = runVisit(w, W, poiOf(w, 61));
  const rb = interiors['pl:761'] as TownRec;
  assert.ok(b.t <= b.cap + HOME && b.scenes >= 1, 'the damaged town plays');
  for (const m of [rb.vb, rb.vf, rb.vn]) assert.ok(m === undefined || (Array.isArray(m) && m.every(x => Number.isInteger(x) && x >= 0)), 'seen-marks are whole numbers again');
  assert.ok(rb.vk === undefined || (typeof rb.vk === 'object' && !Array.isArray(rb.vk)), 'the day’s gift marks are a table again');
  assert.ok((rb.vc ?? 0) >= 0 && (rb.vc ?? 0) <= VENUE_PERKS_PER_DAY);
});
