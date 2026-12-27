// Town and castle life (Todd 2026-12-11: "spend more time making the towns and castles more fun"):
// seeded determinism, reputation, reward caps (no runaway economy), the grand castle's layout, old
// saves loading, and visits that always end (no soft-locks), with and without input.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import { castleOf, planet, REGION_COUNT } from '../src/bigworld/gen';
import { distances, generateFloor, passable, planInterior, T, type Floor, type InteriorPlan } from '../src/bigworld/interior';
import { armoryStock, autoBuy } from '../src/bigworld/armories';
import { fixtureTown } from './helpers/town-fixture';
import {
  ACTIVITY_COUNT, ACTIVITY_DUR, addRep, castleDecor, castleTitle, chatterLine, cleanRec, cleanTownLife, crierNews, DAILY_TOWN_REWARDS, playActivity, rareMerchantChance,
  rareStall, REP_MAX, REP_TIERS, repDiscount, repTier, restMult, spawnFolk, stepFolk, takeDaily, townActivities, townSecrets, visitRep, type TownRec,
  REP_GAIN,
} from '../src/bigworld/town-life';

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

const townPlan = (k: number, theme: 'town' | 'port' = 'town', tier?: 'hamlet' | 'town' | 'city'): InteriorPlan =>
  ({ id: `pl:${900 + k}`, kind: 'town', theme, name: `Town ${k}`, floors: 1, level: 1, seed: 4242, region: 0, palette: 0, ...(tier ? { tier } : {}) });
const castleFloor = (): { f: Floor; plan: InteriorPlan } => {
  const seed = 4242;
  for (let id = 0; id < REGION_COUNT; id++) {
    const c = castleOf(seed, id);
    if (c && !c.ruined) { const plan = planInterior(seed, { id: `c:${id}`, kind: 'castle', name: c.name, region: id }, 3, 0, c)!; return { f: generateFloor(plan, 0), plan }; }
  }
  throw new Error('no castle');
};
const sig = (x: unknown) => JSON.stringify(x);

test('activities: seeded per town, 2 in a hamlet and a few more elsewhere, on reachable free cells; ports fish', () => {
  let ports = 0, fish = 0;
  const kinds = new Set<string>();
  for (let k = 0; k < 24; k++) {
    for (const theme of ['town', 'port'] as const) {
      const plan = townPlan(k, theme), f = generateFloor(plan, 0);
      const a = townActivities(f, plan), b = townActivities(generateFloor({ ...plan }, 0), { ...plan });
      assert.equal(sig(a), sig(b), 'same town, same activities');
      // 2026-12-25: bigger towns hold more shows (was 2 / 3 / 3): the count is town-life.ts ACTIVITY_COUNT.
      assert.ok(a.length >= 1 && a.length <= ACTIVITY_COUNT[f.tier!], `${a.length} activities in a ${f.tier}`);
      const d = distances(f, f.start);
      const cells = new Set<string>();
      for (const x of a) {
        kinds.add(x.kind);
        assert.ok(passable(f, x.at.x, x.at.y) && d[x.at.y * f.w + x.at.x] > 0, `${x.kind}: stands on reachable open floor`);
        assert.ok(!f.npcs.some(n => n.at.x === x.at.x && n.at.y === x.at.y), 'not on an NPC');
        assert.ok(!f.stops.some(s => s.at.x === x.at.x && s.at.y === x.at.y), 'not on another stop');
        assert.ok(x.dur >= 5 && x.dur <= 15, 'a 5-15 s show');
        for (const c of [x.at, x.prop]) { assert.ok(!cells.has(`${c.x},${c.y}`), 'activities never overlap'); cells.add(`${c.x},${c.y}`); }
        if (x.kind === 'fish' || x.kind === 'wish') assert.equal(f.tiles[x.prop.y * f.w + x.prop.x], T.Hazard, 'fishing and wishing into the water');
      }
      if (theme === 'port' && f.spots?.some(s => s.kind === 'docks')) { ports++; if (a.some(x => x.kind === 'fish')) fish++; }
      assert.ok(!a.some(x => x.kind === 'fish') || theme === 'port', 'only ports fish');
    }
  }
  assert.ok(ports > 0 && fish === ports, `every port with a pier fishes (${fish}/${ports})`);
  // The five open-air shows; the venue games (darts, dice...) come with their buildings and are tested below.
  for (const k of ['wish', 'wrestle', 'fortune', 'fish', 'dummy']) assert.ok(kinds.has(k), `${k} appears somewhere (${[...kinds]})`);
});

test('activity results: deterministic per town/day/try, small, and never all wins', () => {
  assert.equal(Object.keys(ACTIVITY_DUR).length, 11, 'five open-air shows and six venue games');
  for (const kind of Object.keys(ACTIVITY_DUR) as (keyof typeof ACTIVITY_DUR)[]) {
    assert.equal(sig(playActivity(kind, 7, 'pl:1', 100, 20)), sig(playActivity(kind, 7, 'pl:1', 100, 20)), `${kind}: same inputs, same result`);
    let wins = 0, lines = new Set<string>();
    for (let d = 0; d < 200; d++) {
      const r = playActivity(kind, 7, 'pl:1', d, 20);
      if (r.win) wins++;
      lines.add(r.line);
      assert.ok(r.gold >= 0 && r.gold <= 0.7, 'gold at most 0.7 of a chest');
      assert.ok(r.xpMin >= 0 && r.xpMin <= 3, 'xp at most 3 idle minutes');
    }
    assert.ok(lines.size >= 3, `${kind}: varied lines (${lines.size})`);
    if (['darts', 'dice', 'duel', 'potion'].includes(kind)) assert.ok(wins > 40 && wins < 190, `${kind}: won some, lost some (${wins}/200)`);
    if (kind === 'wrestle') assert.ok(wins > 80 && wins < 190, `arm-wrestling is a contest (${wins}/200 won)`);
    assert.ok(ACTIVITY_DUR[kind] >= 5 && ACTIVITY_DUR[kind] <= 15);
  }
});

test('secrets, folk and the rare merchant are seeded and stay on open ground', () => {
  for (let k = 0; k < 12; k++) {
    const plan = townPlan(k), f = generateFloor(plan, 0);
    const s1 = townSecrets(f, plan), s2 = townSecrets(generateFloor(plan, 0), plan);
    assert.equal(sig(s1), sig(s2));
    assert.ok(s1.length >= 1 && s1.length <= 3);
    const d = distances(f, f.start);
    for (const c of s1) assert.ok(passable(f, c.x, c.y) && d[c.y * f.w + c.x] >= 0, 'a stash is reachable');
    for (const hour of [3, 9, 15, 21]) {
      const folk = spawnFolk(f, plan, hour);
      assert.equal(sig(folk), sig(spawnFolk(f, plan, hour)), 'same hour, same folk');
      assert.ok(folk.length >= 2, `someone is about at ${hour}h`);
      assert.equal(folk.some(p => p.kind === 'crier'), hour >= 7 && hour < 20, 'the crier works days');
      assert.equal(folk.some(p => p.kind === 'kid'), hour >= 7 && hour < 20, 'kids are home at night');
      for (let t = 0; t < 600; t++) stepFolk(f, folk, 0.1);
      for (const p of folk) {
        const x = Math.round(p.x), y = Math.round(p.y), tile = f.tiles[y * f.w + x];
        assert.ok(tile !== T.Wall && tile !== T.BWall && tile !== T.Hazard && tile !== T.Up, `${p.kind} walks on open ground`);
      }
      assert.equal(f.npcs.length, generateFloor(plan, 0).npcs.length, 'folk never join the NPCs (they block nothing)');
    }
    const st = rareStall(f, townActivities(f, plan));
    if (st) assert.ok(passable(f, st.at.x, st.at.y), 'the rare merchant can be walked up to');
  }
  assert.ok(rareMerchantChance(0) < rareMerchantChance(4) && rareMerchantChance(4) <= 20, 'a rare sight, likelier for friends');
});

test('venue games: darts or dice in the tavern, a taste at the bakery, a duel at the guild, a potion, a song; indoors on free planks', () => {
  const kinds = new Set<string>();
  for (let k = 0; k < 12; k++) {
    const f = fixtureTown({ tier: 'city', venues: ['tavern', 'bakery', 'guild', 'alchemist', 'theatre', 'bank'], features: ['bandstand', 'statue', 'pond'] });
    const plan = townPlan(k), a = townActivities(f, plan);
    assert.equal(sig(a), sig(townActivities(f, plan)), 'same town, same games');
    assert.ok(a.length >= 3 && a.length <= ACTIVITY_COUNT.city, `${a.length} shows in a city`);
    assert.ok(a.some(x => ['wish', 'wrestle', 'fortune', 'dummy'].includes(x.kind)), 'an open-air show keeps its place');
    const d = distances(f, f.start), cells = new Set<string>();
    for (const x of a) {
      kinds.add(x.kind);
      assert.ok(passable(f, x.at.x, x.at.y) && d[x.at.y * f.w + x.at.x] > 0, `${x.kind}: the party can stand there`);
      for (const c of [x.at, x.prop]) {
        assert.ok(!cells.has(`${c.x},${c.y}`), 'games never overlap'); cells.add(`${c.x},${c.y}`);
        assert.ok(!f.npcs.some(n => n.at.x === c.x && n.at.y === c.y) && !f.stops.some(s => s.at.x === c.x && s.at.y === c.y), `${x.kind}: clear of people and stops`);
        assert.notEqual(f.tiles[c.y * f.w + c.x], T.Door, 'never in a doorway');
      }
      if (['darts', 'dice', 'taste', 'duel', 'potion'].includes(x.kind)) {
        const b = f.buildings!.find(o => x.at.x > o.x && x.at.x < o.x + o.w - 1 && x.at.y > o.y && x.at.y < o.y + o.h - 1);
        assert.ok(b, `${x.kind} is played indoors`);
        assert.equal(b!.kind, { darts: 'tavern', dice: 'tavern', taste: 'bakery', duel: 'guild', potion: 'alchemist' }[x.kind], `${x.kind} in its own house`);
      }
    }
  }
  for (const k of ['taste', 'duel', 'potion', 'song']) assert.ok(kinds.has(k), `${k} is played somewhere (${[...kinds]})`);
  assert.ok(kinds.has('darts') || kinds.has('dice'), 'the tavern has a game');
});

test('bigger towns: the watch, the baker’s boy, pilgrims, a musician, pigeons and a goose keep their hours and their rounds, and notice the party', () => {
  const f = fixtureTown({ w: 60, h: 46, tier: 'city', venues: ['tavern', 'bakery', 'guild', 'bank', 'mage', 'stable', 'museum'], features: ['bandstand', 'statue', 'pond', 'shrine'] });
  const plan = townPlan(3);
  const open = (x: number, y: number) => { const t = f.tiles[y * f.w + x]; return t !== T.Wall && t !== T.BWall && t !== T.Hazard && t !== T.Up && t !== T.Pillar && t !== T.Counter; };
  const count = (folk: ReturnType<typeof spawnFolk>, k: string) => folk.filter(p => p.kind === k).length;
  const noon = spawnFolk(f, plan, 12), night = spawnFolk(f, plan, 23), dawn = spawnFolk(f, plan, 6);
  assert.equal(sig(noon), sig(spawnFolk(f, plan, 12)), 'same hour, same folk');
  for (const k of ['watchman', 'runner', 'pilgrim', 'musician', 'pigeon', 'goose', 'kid', 'stroller', 'crier', 'dog']) assert.ok(count(noon, k) >= 1, `a ${k} at noon`);
  assert.equal(count(night, 'watchman'), 2, 'two of the watch after dark');
  for (const k of ['pilgrim', 'pigeon', 'goose', 'runner', 'kid', 'crier']) assert.equal(count(night, k), 0, `no ${k} at night`);
  assert.equal(count(dawn, 'runner'), 1, 'the baker’s boy is up before the town');
  assert.ok(noon.length > 14 && noon.length <= 40, `a busy town, not a crowd (${noon.length})`);
  assert.ok(spawnFolk(fixtureTown({ tier: 'hamlet' }), plan, 12).length < noon.length, 'a hamlet is quieter');
  // A minute and a half alone: everyone on open ground; the watch and the baker's boy have been right round the town.
  const far = new Map<number, number>(), from = noon.map(p => ({ ...p.cell }));
  for (let t = 0; t < 900; t++) {
    stepFolk(f, noon, 0.1);
    noon.forEach((p, i) => far.set(i, Math.max(far.get(i) ?? 0, Math.abs(p.cell.x - from[i].x) + Math.abs(p.cell.y - from[i].y))));
  }
  noon.forEach((p, i) => {
    assert.ok(open(Math.round(p.x), Math.round(p.y)), `${p.kind} keeps to open ground`);
    if (p.kind === 'watchman' || p.kind === 'runner') assert.ok(far.get(i)! >= 12, `the ${p.kind} walks a round (${far.get(i)} tiles from where he began)`);
    if (p.kind === 'musician' || p.kind === 'crier') assert.equal(far.get(i), 0, `the ${p.kind} keeps his pitch`);
    if (p.kind === 'pigeon' || p.kind === 'goose') assert.ok(far.get(i)! <= 6, `a ${p.kind} stays about its place`);
  });
  const lead = noon.findIndex(p => p.kind === 'pilgrim' && p.follow === undefined);
  for (const p of noon) if (p.follow !== undefined) assert.ok(Math.abs(p.cell.x - noon[lead].cell.x) + Math.abs(p.cell.y - noon[lead].cell.y) <= 8, 'pilgrims keep together');
  // The party walks up to each of them in turn: pigeons take off and land, a dog tags along, people look up.
  const seen = new Set<string>();
  for (const p of noon.slice()) {
    if (p.kind === 'crier' || p.kind === 'musician') continue;
    for (let t = 0; t < 40; t++) {
      const hero = [{ x: p.x + 0.8, y: p.y }];
      stepFolk(f, noon, 0.1, hero, 3);
      if (p.fly !== undefined) seen.add('flight');
      if (p.pal !== undefined && p.pal > 0) seen.add('pal');
      if (p.emote && p.cool !== undefined && p.cool > 0) seen.add(p.kind);
    }
  }
  assert.ok(seen.has('flight'), 'pigeons scatter');
  assert.ok(seen.has('pal'), 'a dog takes to the party');
  for (const k of ['kid', 'stroller', 'watchman']) assert.ok(seen.has(k), `a ${k} notices the party (${[...seen]})`);
  for (let t = 0; t < 30; t++) stepFolk(f, noon, 0.1);
  for (const p of noon) { assert.equal(p.fly, undefined, 'every pigeon has landed'); assert.ok(open(Math.round(p.x), Math.round(p.y)), `${p.kind} is on open ground after the fuss`); }
});

test('reputation: tiers, clamps, once-a-day visit point, discounts and castle titles', () => {
  const r: TownRec = {};
  assert.equal(repTier(r.rep), 0);
  assert.deepEqual(addRep(r, 4), { from: 0, to: 0 });
  assert.deepEqual(addRep(r, 1), { from: 0, to: 1 });
  assert.ok(visitRep(r, 10)); assert.ok(!visitRep(r, 10), 'one visit point a day'); assert.ok(visitRep(r, 11));
  assert.equal(r.rep, 7);
  addRep(r, 1e9);
  assert.equal(r.rep, REP_MAX, 'capped');
  addRep(r, -50);
  assert.equal(r.rep, REP_MAX, 'never negative gains');
  assert.deepEqual(REP_TIERS.map(t => repTier(t)), [0, 1, 2, 3, 4]);
  assert.deepEqual([0, 1, 2, 3, 4].map(t => Math.round(repDiscount(t) * 100)), [0, 3, 6, 9, 12]);
  assert.equal(repDiscount(99), 0.12, 'discount capped');
  assert.equal(castleTitle(0, 'The Amberhold'), null);
  assert.equal(castleTitle(3, 'The Amberhold'), 'Knight of Amberhold');
  assert.equal(castleTitle(4, 'Castle Stormkeep'), 'Champion of Stormkeep');
  // Friendlier talk with standing; the crier knows the news.
  const ctx = { town: 'Oakhaven', region: 'Sunpetal', level: 5, quests: 0, tier: 0, hour: 12, port: false };
  const stranger = new Set(Array.from({ length: 300 }, (_, h) => chatterLine(ctx, h * 2654435761)));
  const hero = new Set(Array.from({ length: 300 }, (_, h) => chatterLine({ ...ctx, tier: 4, lastQuest: 'Wolves at the Mill' }, h * 2654435761)));
  assert.ok([...hero].some(l => /HEROES OF|statue|Anything you need/.test(l)) && ![...stranger].some(l => /HEROES OF/.test(l)), 'heroes are greeted as heroes');
  assert.ok([...hero].some(l => l.includes('Wolves at the Mill')), 'town talk mentions the last quest');
  assert.ok(crierNews({ ...ctx, rare: true, activities: ['fish'] }).some(l => /rare merchant/.test(l)));
});

test('old and damaged saves load: town-life fields default and repair', () => {
  const w = { townDay: { d: NaN, n: 3 }, rested: 'soon' as unknown as number, lastQuest: 7 as unknown as string,
    interiors: { a: { f: 0, c: [], at: 1, rep: -5, a: [] as unknown as TownRec['a'], er: 3 as unknown as string }, b: { f: 0, c: [], at: 1 }, c: { f: 0, c: [], at: 1, rep: 1e9 } } };
  cleanTownLife(w as never);
  assert.equal(w.townDay, undefined); assert.equal(w.rested, undefined); assert.equal(w.lastQuest, undefined);
  assert.equal((w.interiors.a as TownRec).rep, 0); assert.equal((w.interiors.a as TownRec).a, undefined); assert.equal((w.interiors.a as TownRec).er, undefined);
  assert.equal((w.interiors.b as TownRec).rep, 0);
  assert.equal((w.interiors.c as TownRec).rep, REP_MAX);
  assert.equal(cleanRec({ rep: NaN } as TownRec).rep, 0);
  // A save from before town life (no fields anywhere) runs a town and a castle visit.
  const g = E.newGame(0, 4242);
  new World({ getContext: () => fakeCtx } as never, g, signals);   // lays out the world save
  const old = JSON.parse(JSON.stringify(g));
  assert.ok(old.world, 'a world save');
  delete old.world.townDay; delete old.world.rested; delete old.world.lastQuest;
  for (const r of Object.values(old.world.interiors ?? {}) as TownRec[]) { delete r.rep; delete r.a; delete r.s; }
  const wd = new World({ getContext: () => fakeCtx } as never, old, signals);
  const W = wd as unknown as Record<string, any>;
  assert.ok(W.enterInterior({ id: 'town:oldsave', kind: 'town', name: 'Oldsave', region: 0, p: wd.pos }));
  for (let i = 0; i < 200; i++) wd.update(1 / 20, 0);
  assert.ok(W.inside?.life, 'town life is running');
});

test('the daily budget caps town prizes across all towns', () => {
  const w: { townDay?: { d: number; n: number } } = {};
  let n = 0;
  for (let k = 0; k < 100; k++) if (takeDaily(w, 5)) n++;
  assert.equal(n, DAILY_TOWN_REWARDS);
  assert.ok(takeDaily(w, 6), 'a new day, a new budget');
  assert.equal(restMult(Date.now() + 1000, Date.now()), 1.15);
  assert.equal(restMult(undefined, Date.now()), 1);
  assert.equal(restMult(Date.now() - 1, Date.now()), 1, 'the rest buff wears off');
});

test('armory discount: friends pay up to 12 % less, never less than 1 gold', () => {
  const g = E.newGame(0, 4242);
  g.gold = 1e12;
  const full = armoryStock(g, 3), cheap = armoryStock(g, 3, 0.12);
  assert.ok(full.length && full.every((x, i) => cheap[i].price <= x.price && cheap[i].price >= Math.floor(x.price * 0.88) && cheap[i].price >= 1));
  assert.deepEqual(armoryStock(g, 3, 5).map(x => x.price), cheap.map(x => x.price), 'discount clamped at 12 %');
  const g2 = E.newGame(0, 4242); g2.gold = 1e12;
  const before = g.gold;
  autoBuy(g, 3, 0.12); autoBuy(g2, 3, 0);
  assert.ok(before - g.gold < 1e12 - g2.gold, 'the discounted party spent less for the same gear');
  assert.deepEqual(g.gear.map(r => r.tier), g2.gear.map(r => r.tier));
});

test('the grand castle: named rooms, every stop and room reachable, decor in place, the royal chest solid', () => {
  // Big castles (castle-gen.ts): checked with every secret door open (hidden rooms open once found).
  const { plan } = castleFloor();
  const f = generateFloor(plan, 0, 0, { secrets: 0xffff });
  assert.ok(f.w >= 45 && f.h >= 50, `far bigger than the old 31x37 (${f.w}x${f.h})`);
  const kinds = new Set(f.rooms!.map(r => r.kind));
  for (const k of ['armory', 'chapel', 'courtyard', 'hall', 'library', 'throne', 'treasury', 'kitchen', 'crypt', 'tower', 'gatehouse', 'secret'] as const) assert.ok(kinds.has(k), `room: ${k}`);
  const d = distances(f, f.start);
  const near = (c: { x: number; y: number }) => d[c.y * f.w + c.x] >= 0 || [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => d[(c.y + dy) * f.w + c.x + dx] >= 0);
  for (const s of f.stops) assert.ok(near(s.at), `stop ${s.kind} reachable`);
  for (const r of f.rooms!) {
    let reach = 0;
    for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) if (d[y * f.w + x] >= 0) reach++;
    assert.ok(reach > 4, `${r.kind} can be walked into`);
  }
  for (let i = 0; i < f.w * f.h; i++) {
    const x = i % f.w, y = (i - x) / f.w;
    if (passable(f, x, y) && f.tiles[i] !== T.Up) assert.ok(d[i] >= 0, `no walled-off pocket at ${x},${y}`);
  }
  assert.ok(!passable(f, f.royal!.x, f.royal!.y), 'the royal chest is solid');
  assert.ok(f.stops.some(s => s.kind === 'treasury' && Math.abs(s.at.x - f.royal!.x) + Math.abs(s.at.y - f.royal!.y) === 1), 'the treasury stop stands at the chest');
  const decor = castleDecor(f);
  for (const k of ['banner', 'torch', 'food', 'gold', 'rack', 'shelf', 'ring', 'dummy', 'chest']) assert.ok(decor.some(x => x.kind === k), `decor: ${k}`);
  assert.equal(f.npcs.filter(n => n.act === 'spar').length, 2, 'two knights spar');
  assert.ok(f.npcs.filter(n => n.act === 'feast').length >= 4, 'guests at the banquet');
  assert.ok(planet(4242).regions.length === REGION_COUNT);
});

// ---- in game -----------------------------------------------------------------------------------

function setup(level = 30) {
  const g = E.newGame(0, 4242);
  for (const h of g.heroes) h.level = level;
  const w = new World({ getContext: () => fakeCtx } as never, g, signals);
  return { g, w, W: w as unknown as Record<string, any> };
}
const DT = 1 / 20;
function runVisit(w: InstanceType<typeof World>, W: Record<string, any>, poi: { id: string; kind: string; name: string; region: number; p: unknown }, tapEvery = 0) {
  assert.ok(W.enterInterior(poi), `entered ${poi.name}`);
  const cap = W.inside.visitMax;
  let t = 0;
  const seen = { acts: 0, played: new Set<string>() };
  while (W.inside && t < cap + 120) {
    w.update(DT, 0);
    t += DT;
    if (W.battle) W.battle = null;   // keep the test about the visit (an interior fight is its own system)
    const pl = W.inside?.life?.play;
    if (pl) seen.played.add(W.inside.life.acts[pl.k].kind);
    if (tapEvery && Math.round(t / DT) % tapEvery === 0 && W.inside) w.tap(20 + (t * 37) % 140, 60 + (t * 53) % 180);
  }
  return { t, cap, seen };
}

test('no soft-locks: town and castle visits always end, idle or with taps everywhere', () => {
  const { w, W } = setup();
  for (let k = 0; k < 4; k++) {
    for (const tap of [0, 7]) {
      W.lastTownVisit = -1e9;
      const { t, cap } = runVisit(w, W, { id: `pl:${900 + k}`, kind: k % 2 ? 'port' : 'town', name: `Town ${k}`, region: 0, p: w.pos }, tap);
      assert.equal(W.inside, null, `town ${k} (taps ${tap}) left after ${t.toFixed(0)} s (cap ${cap})`);
      assert.ok(t <= cap + 50, `ended within the failsafe (${t.toFixed(0)} s, cap ${cap})`);
    }
  }
  const seed = 4242;
  for (let id = 0; id < REGION_COUNT; id++) {
    const c = castleOf(seed, id);
    if (!c || c.ruined) continue;
    const { t } = runVisit(w, W, { id: `c:${id}`, kind: 'castle', name: c.name, region: id, p: w.pos });
    assert.equal(W.inside, null, `castle left after ${t.toFixed(0)} s`);
    assert.ok(t <= 200 + 50, `castle visit ${t.toFixed(0)} s (big castles: up to 200 s, failsafe 45 s more)`);
    break;
  }
});

test('in town: activities play out and pay once a day; prizes stay small; reputation grows', () => {
  const { g, w, W } = setup(30);
  const gold0 = g.gold, xp0 = g.xpTotal;
  const played = new Set<string>();
  for (let v = 0; v < 6; v++) {
    W.lastTownVisit = -1e9;
    const r = runVisit(w, W, { id: 'pl:901', kind: 'town', name: 'Town 1', region: 0, p: w.pos });
    for (const k of r.seen.played) played.add(k);
  }
  assert.ok(played.size >= 1, `activities played (${[...played]})`);
  const rec = g.world!.interiors!['pl:901'] as TownRec;
  const days = Object.values(rec.a ?? {});
  assert.ok(days.length >= 1 && days.every(d => d === Math.floor(Date.now() / 86_400_000)), 'each paid activity is marked for today');
  assert.ok(g.world!.townDay!.n <= DAILY_TOWN_REWARDS, 'within the daily budget');
  // Six visits in a day: prizes bounded by one payout per activity (3) plus stashes, not six.
  const goldGain = g.gold - gold0;
  assert.ok(goldGain <= E.chestGold(g, 0.7) * 3 + E.chestGold(g, 0.6) * 3 + E.chestGold(g, 1 + 30 / 16) + 10, `town gold stays small (${goldGain})`);
  assert.ok(g.xpTotal - xp0 <= E.xpMinutes(g, 3) * 3 + 5, `town XP stays small (${g.xpTotal - xp0})`);
  // 2026-12-25: a town now holds up to ACTIVITY_COUNT shows (was 3), and one venue a day may notice the party (+1):
  // the day's reputation is still one for the visit, one per show won, and that one.
  const tier = generateFloor(planInterior(4242, { id: 'pl:901', kind: 'town', name: 'Town 1', region: 0 }, 1, 0)!, 0).tier!;
  assert.ok((rec.rep ?? 0) >= 1 && (rec.rep ?? 0) <= 1 + ACTIVITY_COUNT[tier] + 1, `a day of visits is worth a little reputation (${rec.rep})`);
});

test('in a castle: the ruler grants titles by reputation and the royal chest opens for friends, once every three days', () => {
  const seed = 4242;
  let poi: { id: string; kind: 'castle'; name: string; region: number; p: unknown } | null = null;
  const { g, w, W } = setup(30);
  for (let id = 0; id < REGION_COUNT && !poi; id++) { const c = castleOf(seed, id); if (c && !c.ruined) poi = { id: `c:${id}`, kind: 'castle', name: c.name, region: id, p: w.pos }; }
  // A stranger: no title, the chest stays shut.
  runVisit(w, W, poi!);
  const rec = g.world!.interiors![poi!.id] as TownRec;
  assert.equal(rec.rc, undefined, 'locked for strangers');
  assert.ok(rec.rep! <= REP_GAIN.visit + 1, `one for the visit, at most one from a venue a day (${rec.rep})`);
  // A friend: titled, and the chest pays once. Its own gold is counted: other finds in the castle vary by day.
  let royal = 0, asked = 0;
  const open = W.royalChest;
  W.royalChest = () => { const before = g.gold; asked++; open.call(w); royal += g.gold - before; };
  rec.rep = 16;
  runVisit(w, W, poi!);
  assert.equal(rec.tt, 2, 'named Friend of the Crown');
  assert.equal(rec.rc, Math.floor(Date.now() / 86_400_000), 'the chest was opened today');
  assert.ok(royal > 0, 'the royal chest paid');
  royal = asked = 0;
  runVisit(w, W, poi!);
  assert.ok(asked > 0, 'the party went by the chest again');
  assert.equal(royal, 0, 'and not again the same day');
  assert.ok(rec.er || rec.ed !== undefined, 'the ruler gave a royal errand');
});
