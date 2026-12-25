// Castle life (Todd 2026-12-25: "make them more interesting, adventurous, mysterious, and exciting to explore").
// castle-life.ts decides what every room, feature and person in a keep does, and each castle's mysteries;
// castle-gen.ts castleTour orders the visit. All pure: these tests pin the logic down without the game.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { distances, generateFloor, SOLID, type Floor, type Stop } from '../src/bigworld/interior';
import { castles, CONTRACT_FEATURES, CONTRACT_ROLES, CONTRACT_ROOMS, ctxOf, fits, HEROES, withFeatures } from './castle-fixture';
import { castleTour, castleVisitMax, rulerLine, sayLines, secretBits, PERSONALITIES, type CastleStyle, type KeepProgress, type Say } from '../src/bigworld/castle-gen';
import { cleanRec, type TownRec } from '../src/bigworld/town-life';
import { resetLayout, type InteriorProgress } from '../src/bigworld/explore';
import {
  castleMysteries, cleanKeepRec, courtFolk, courtLine, featureEvent, featureKey, featureSeen, FEATURE_KINDS, gateFarewell, gateGreeting, markFeature, markRoom, roomSeen, markStep,
  MYSTERY_KINDS, mysteryAt, mysteryEvent, mysterySecrets, refRoom, refStop, ROLE_KINDS, roomEvent, roomKey, solved, solvedCount, stopEvent, type Mystery, type Ref,
} from '../src/bigworld/castle-life';

test('every room and feature kind in the contract has an event of its own; lines fit a bubble', () => {
  for (const k of CONTRACT_ROOMS) assert.ok(roomKey(k), `room kind "${k}" is known`);
  for (const k of CONTRACT_FEATURES) assert.ok(featureKey(k), `feature kind "${k}" is known`);
  assert.equal(new Set(CONTRACT_FEATURES.map(featureKey)).size, CONTRACT_FEATURES.length, 'each feature kind its own event');
  assert.ok(FEATURE_KINDS.length >= 39);
  const { plan } = castles(4242)[0];
  const f = withFeatures(generateFloor(plan, 0));
  assert.equal(f.features!.length, CONTRACT_FEATURES.length, 'the fixture placed every kind');
  const c = ctxOf(plan, f);
  const lines = new Set<string>();
  f.features!.forEach((ft, i) => {
    for (let n = 0; n < 40; n++) for (const seen of [false, true]) {
      const ev = featureEvent(c, f, i, seen, n)!;
      fits(ev.line, ft.kind);
      lines.add(ev.line);
      assert.ok(ev.dur >= 1.5 && ev.dur <= 4, 'short');
      assert.deepEqual(ev.at, ft.at, 'the bubble hangs at the thing');
      if (seen) { assert.equal(ev.gain, undefined, `${ft.kind}: nothing is paid twice`); assert.equal(ev.feature, undefined); }
      else assert.equal(ev.feature, i, 'a first look is marked');
    }
    assert.deepEqual(featureEvent(c, f, i, false, 3), featureEvent(c, f, i, false, 3), 'same castle, day and try: same event');
  });
  assert.ok(lines.size >= 3 * CONTRACT_FEATURES.length, `plenty to read (${lines.size} different lines)`);
  // Rooms: a remark on the first walk in, quiet (mostly) afterwards; a few rooms do something.
  f.rooms!.forEach((rm, k) => {
    const ev = roomEvent(c, f, k, true)!;
    fits(ev.line, rm.kind);
    assert.ok(HEROES.some(h => ev.line.startsWith(`${h}: `)), 'a hero says it');
    assert.equal(ev.at, null, 'over the leader');
  });
  let quiet = 0, n = 0;
  f.rooms!.forEach((_, k) => { for (let t = 0; t < 12; t++) { n++; if (!roomEvent(c, f, k, false, t)) quiet++; } });
  assert.ok(quiet > n * 0.6, `known rooms are mostly passed through (${quiet}/${n})`);
  const fake: Floor = { ...f, rooms: [{ kind: 'bathhouse' as never, name: 'the baths', x: 1, y: 1, w: 5, h: 5 }, { kind: 'no-such-room' as never, name: 'a room', x: 1, y: 1, w: 5, h: 5 }], features: [{ kind: 'no-such-thing', at: { x: 2, y: 2 }, room: 0 }] };
  assert.ok(roomEvent(c, fake, 0, true)!.gain?.heal, 'the bathhouse heals');
  fits(roomEvent(c, fake, 1, true)!.line, 'an unknown room kind');
  fits(featureEvent(c, fake, 0, false)!.line, 'an unknown feature kind');
});

test('features: a modest result the first time only; now and then a surprise; the menagerie can get loose', () => {
  const { plan } = castles(4242)[1];
  const f = withFeatures(generateFloor(plan, 0));
  const c = ctxOf(plan, f);
  const gains = new Map<string, string>();
  let surprises = 0, fights = 0, total = 0;
  f.features!.forEach((ft, i) => {
    for (let n = 0; n < 60; n++) {
      const ev = featureEvent(c, f, i, false, n)!;
      total++;
      if (ev.surprise) surprises++;
      if (ev.fight) { fights++; assert.ok(ev.fight.foes >= 1 && ev.fight.foes <= 2 && /loose/.test(ev.fight.note)); assert.ok(['cage', 'summoning-circle'].includes(ft.kind)); }
      // One fight a visit: after it the same feature is only a sight, and still pays its first-time result.
      const calm = featureEvent(c, f, i, false, n, true)!;
      assert.ok(!calm.fight && calm.feature === i, `${ft.kind} keeps calm`);
      if (ev.gain) {
        gains.set(ft.kind, Object.keys(ev.gain).sort().join('+'));
        // Modest: never more than half a chest of gold, five idle minutes of XP, two points of reputation.
        assert.ok((ev.gain.gold ?? 0) <= 0.5 && (ev.gain.xpMin ?? 0) <= 5 && (ev.gain.rep ?? 0) <= 2 && (ev.gain.rest ?? 0) <= 20, `${ft.kind} is modest`);
      }
    }
  });
  assert.ok(surprises > total * 0.02 && surprises < total * 0.2, `surprises are the exception (${surprises}/${total})`);
  assert.ok(fights > 0, 'something got out');
  for (const [k, want] of [['telescope', 'rumour'], ['harp', 'heal'], ['cauldron', 'rest'], ['well', 'gold'], ['bookcase', 'xpMin'], ['bell', 'rep'], ['balcony', 'rumour'], ['fountain', 'heal']]) assert.equal(gains.get(k), want, `${k} gives ${want}`);
  assert.ok(new Set(gains.values()).size >= 6, `many kinds of result (${[...new Set(gains.values())]})`);
  assert.ok(!gains.has('lever') && !gains.has('portrait'), 'some things are only strange');
});

test('mysteries: every castle has 2-4, of its own choosing; each is a chain of places in different rooms, each with a stop', () => {
  const sets = new Set<string>(), kinds = new Map<string, number>(), byStyle = new Map<CastleStyle, Set<string>>();
  let n = 0;
  for (const seed of [4242, 7, 99]) for (const { plan } of castles(seed)) {
    for (const feat of [false, true]) {
      const f0 = generateFloor(plan, 0), f = feat ? withFeatures(f0) : f0;
      const c = ctxOf(plan, f), ms = castleMysteries(f, c);
      assert.deepEqual(ms, castleMysteries(f, c), 'same castle, same mysteries');
      assert.ok(ms.length >= 2 && ms.length <= 4, `${plan.name}: 2-4 mysteries (${ms.length}${feat ? ', with features' : ''})`);
      const used = new Set<string>();
      for (const m of ms) {
        assert.ok(m.steps.length >= 2 && m.steps.length <= 3, `${m.kind}: two or three steps`);
        assert.ok(m.title.length > 5 && m.gossip.length > 20 && m.won.length > 5);
        fits(m.gossip, `${m.kind} gossip`);
        const g = m.gain;
        assert.ok((g.gold ?? 0) <= 0.6 && (g.xpMin ?? 0) <= 5 && (g.rep ?? 0) <= 2 && (g.rest ?? 0) <= 20 && Object.keys(g).length >= 1, `${m.kind}: a modest reward`);
        const rooms = m.steps.map(s => refRoom(f, s.ref));
        assert.ok(rooms.every(r => r >= 0), `${m.kind}: every step is in a room`);
        assert.ok(new Set(rooms).size >= 2, `${m.kind}: it spans rooms (${rooms})`);
        for (const s of m.steps) {
          assert.ok(f.stops.some(st => refStop(s.ref, st)), `${m.kind}: the party can get to every step`);
          fits(s.line.replace('{hero}', 'Mira'), `${m.kind} step`);
          if (s.early) fits(s.early.replace('{hero}', 'Mira'), `${m.kind} hint`);
        }
        // No two mysteries share a place (a step may return to its own first place).
        for (const key of new Set(m.steps.map(s => JSON.stringify(s.ref)))) { assert.ok(!used.has(key), `${m.kind}: its places are its own`); used.add(key); }
        kinds.set(m.kind, (kinds.get(m.kind) ?? 0) + 1);
        if (feat) (byStyle.get(f.keep!.style) ?? byStyle.set(f.keep!.style, new Set()).get(f.keep!.style)!).add(m.kind);
      }
      if (!feat) { sets.add(ms.map(m => m.kind).sort().join('+')); n++; }
      else assert.ok(ms.some(m => m.steps.some(s => 'feature' in s.ref)), `${plan.name}: features carry the mysteries when the keep has them`);
    }
  }
  assert.ok(sets.size >= Math.min(8, n / 3), `castles differ in what they hide (${sets.size} sets over ${n} castles)`);
  assert.ok(kinds.size >= 10, `most kinds of mystery turn up somewhere (${[...kinds.keys()]})`);
  assert.equal(MYSTERY_KINDS.length, 15);
  // Each style has a mystery only it has.
  const own: Record<CastleStyle, string> = { stone: 'founder', ice: 'frozen', elven: 'pool', sand: 'shadow', dark: 'circle', sea: 'tide' };
  for (const [style, kindsHere] of byStyle) {
    assert.ok(kindsHere.has(own[style]), `${style} castles have "${own[style]}"`);
    for (const [other, k] of Object.entries(own)) if (other !== style) assert.ok(!kindsHere.has(k), `"${k}" is only in ${other} castles`);
  }
  assert.ok(byStyle.size >= 4, `several styles seen (${[...byStyle.keys()]})`);
});

/** Walk a mystery's steps on the floor's own stops. */
const stopOf = (f: Floor, ref: Ref): Stop => f.stops.find(s => refStop(ref, s))!;

test('a mystery plays in order: too early is a hint, each step moves it on once, the last one pays once', () => {
  for (const { plan } of castles(4242).slice(0, 8)) {
    const f = withFeatures(generateFloor(plan, 0)), c = ctxOf(plan, f), ms = castleMysteries(f, c);
    const rec: { my?: number[] } = {};
    ms.forEach((m, k) => {
      // Before anything: a later step with a hint gives the hint and no progress.
      m.steps.forEach((s, j) => {
        if (j === 0) return;
        const st = stopOf(f, s.ref), hit = mysteryAt(ms, rec.my, st);
        if (refStop(m.steps[0].ref, st)) return;   // the step comes back to where it began
        if (s.early) {
          assert.deepEqual(hit && { k: hit.k, turn: hit.turn }, { k, turn: 'early' }, `${m.kind}: early at step ${j}`);
          const ev = mysteryEvent(c, f, ms, rec.my, st)!;
          assert.equal(ev.mystery, undefined, 'a hint is not progress'); assert.equal(ev.gain, undefined); fits(ev.line, 'hint');
        } else assert.ok(!hit || hit.k !== k, `${m.kind}: nothing there before its time`);
      });
      m.steps.forEach((s, j) => {
        const st = stopOf(f, s.ref);
        const ev = stopEvent(c, f, ms, { my: rec.my, seen: () => false, fresh: () => true }, st)!;
        assert.ok(ev.mystery, `${m.kind}: step ${j} plays`);
        assert.equal(ev.mystery!.k, k); assert.equal(ev.mystery!.step, j + 1);
        assert.equal(ev.mystery!.solved, j === m.steps.length - 1);
        assert.deepEqual(ev.gain, j === m.steps.length - 1 ? m.gain : undefined, 'the reward comes with the last step only');
        fits(ev.line, `${m.kind} step ${j}`);
        if (s.fight) assert.equal(ev.fight?.foes, s.fight);
        if (s.opens !== undefined) assert.equal(ev.mystery!.opens, s.opens);
        assert.ok(markStep(rec, k, j + 1), 'noted');
        assert.ok(!markStep(rec, k, j + 1), 'noted once: a second time pays nothing');
      });
      assert.ok(solved(ms, rec.my, k));
      for (const s of m.steps) { const hit = mysteryAt(ms, rec.my, stopOf(f, s.ref)); assert.ok(!hit || hit.k !== k, `${m.kind}: solved, nothing more there`); }
    });
    assert.equal(solvedCount(ms, rec.my), ms.length);
  }
});

/** Play a tour on a record, purely: what world.ts would mark as the party goes round. */
interface Sim { x: Set<number>; c: Set<number>; fw: Set<number>; ra: Set<number>; cx: number; cv: number; crypt: boolean; my: number[] }
const newSim = (): Sim => ({ x: new Set(), c: new Set(), fw: new Set(), ra: new Set(), cx: 0, cv: 0, crypt: false, my: [] });
const progOf = (s: Sim): KeepProgress => ({ explored: i => s.x.has(i), opened: i => s.c.has(i), seen: i => s.fw.has(i), arrived: k => s.ra.has(k), cx: s.cx, cv: s.cv, crypt: s.crypt, my: s.my });
function play(f: Floor, ms: Mystery[], s: Sim, stops: Stop[]) {
  const owned = mysterySecrets(ms);
  for (const st of stops) {
    const hit = mysteryAt(ms, s.my, st);
    if (hit?.turn === 'advance') {
      while (s.my.length <= hit.k) s.my.push(0);
      s.my[hit.k] = hit.j + 1;
      const o = ms[hit.k].steps[hit.j].opens;
      if (o !== undefined) s.cx |= secretBits(f, o);
      if (st.kind === 'secret') s.cx |= secretBits(f, st.secret!);
    }
    if (st.kind === 'area') { const i = (f.spots ?? []).findIndex(sp => sp.room === st.room); if (i >= 0) s.x.add(i); s.ra.add(st.room!); }
    if (st.kind === 'crate') s.c.add(st.chest!);
    if (st.kind === 'feature') s.fw.add(st.feature!);
    if (st.kind === 'secret' && !owned.has(st.secret!)) s.cx |= secretBits(f, st.secret!);   // (a passage: both its doors)
    if (st.kind === 'crypt') s.crypt = true;
    if (st.kind === 'tower') { const k = f.keep!.towers.findIndex(t => t.at.x === st.at.x && t.at.y === st.at.y); if (k >= 0) s.cv |= 1 << k; }
  }
}

test('the tour: a beginning, a middle and an end; fits its time; new rooms first; everything is seen and solved over the visits', () => {
  let castlesDone = 0, visitsAll = 0;
  for (const seed of [4242, 7, 99]) for (const { plan } of castles(seed)) for (const feat of [false, true]) {
    if (feat && castlesDone % 3) { castlesDone++; continue; }
    castlesDone++;
    const f0 = generateFloor(plan, 0, 0, { secrets: 0 }), f = feat ? withFeatures(f0) : f0;
    const c = ctxOf(plan, f), ms = castleMysteries(f, c), sim = newSim();
    const nRooms = f.rooms!.filter(r => !r.hidden).length;
    let visits = 0, first = true;
    const roomsSeen = new Set<number>();
    for (; visits < 30; visits++) {
      const t = castleTour(f, progOf(sim), 1000 + visits, { fit: true, mysteries: ms });
      const st = t.stops;
      // The beginning: the ruler, then the treasury. The end: the banquet, then the gate.
      assert.equal(st[0].kind, 'ruler'); assert.equal(st[1].kind, 'treasury');
      assert.equal(st[st.length - 1].kind, 'exit'); assert.equal(st[st.length - 2].kind, 'banquet');
      assert.equal(st.filter(s => s.kind === 'banquet' || s.kind === 'exit' || s.kind === 'ruler').length, 3, 'each once');
      // No stop twice; every stop is one of the floor's own.
      assert.equal(new Set(st.map(s => `${s.kind}:${s.at.x},${s.at.y}:${s.feature ?? s.npc ?? s.chest ?? s.secret ?? ''}`)).size, st.length, 'no stop twice');
      // It fits: the estimate is within the visit's time (a mystery's room may run it over a little), never past about four minutes.
      assert.ok(t.max >= castleVisitMax(t.todo) && t.max <= 240, `the visit's time ${t.max}`);
      assert.ok(t.est <= t.max, `${plan.name}: visit ${visits} fits (${t.est.toFixed(0)} s of ${t.max})`);
      assert.ok(t.est <= 235, `about four minutes at most (${t.est.toFixed(0)} s)`);
      assert.ok(t.est >= 35, `never a dash in and out (${t.est.toFixed(0)} s)`);
      assert.ok(t.rooms.length >= 2, 'a middle: at least two rooms');
      if (first) {
        first = false;
        assert.equal(t.todo, nRooms, 'everything to do on the first visit');
        assert.ok(t.rooms.length < nRooms, 'too big for one visit');
        assert.ok(t.rooms.every(k => t.fresh.includes(k)), 'the first visit is all new rooms');
      }
      // New wings before known ones: while unexplored rooms remain, most of the visit is new.
      if (t.fresh.length >= 6) assert.ok(t.rooms.filter(k => t.fresh.includes(k)).length >= t.rooms.length / 2, `new rooms first (${t.rooms.filter(k => t.fresh.includes(k)).length}/${t.rooms.length})`);
      // A room's stops stay together, its `area` stop first.
      const seenRooms: number[] = [];
      for (const s of st.slice(2, -2)) { const k = s.room!; if (seenRooms[seenRooms.length - 1] !== k) { assert.ok(!seenRooms.includes(k) || f.rooms![k].hidden || seenRooms.some(r => f.rooms![r].hidden), `room ${k} in one go`); seenRooms.push(k); } }
      // Per room: not everyone talks at once, and at most a few features (plus a mystery's).
      for (const k of t.rooms) {
        const here = st.filter(s => s.room === k && !ms.some(m => m.steps.some(x => refStop(x.ref, s))));
        assert.ok(here.filter(s => s.kind === 'talk').length <= 2 && here.filter(s => s.kind === 'feature').length <= 4, 'a room is a short stop');
      }
      // A mystery's own door is never simply searched open.
      const owned = mysterySecrets(ms);
      for (const s of st) if (s.kind === 'secret' && owned.has(s.secret!)) assert.ok(ms.some(m => m.steps.some(x => refStop(x.ref, s))), 'only as a step (or a hint) of its mystery');
      for (const k of t.rooms) roomsSeen.add(k);
      play(f, ms, sim, st);
      if (t.todo === 0) break;
    }
    visitsAll += visits;
    assert.ok(visits < 30, `${plan.name}: finished in ${visits} visits`);
    for (let k = 0; k < f.rooms!.length; k++) if (!f.rooms![k].hidden && (f.spots ?? []).some(sp => sp.room === k)) assert.ok(roomsSeen.has(k) || f.rooms![k].kind === 'throne' || f.rooms![k].kind === 'treasury', `${f.rooms![k].name} toured`);
    assert.equal(sim.x.size, f.spots!.length, 'every room explored');
    assert.equal(sim.c.size, f.chests.length, 'every chest opened');
    assert.equal(sim.cx, (1 << f.keep!.secrets.length) - 1, 'every secret door open');
    assert.equal(solvedCount(ms, sim.my), ms.length, `every mystery solved (${ms.map(m => m.kind)})`);
    if (feat) assert.equal(sim.fw.size, f.features!.length, 'every feature looked at');
    // Finished: a short stroll, nothing left to find.
    const t = castleTour(f, progOf(sim), 77, { fit: true, mysteries: ms });
    assert.equal(t.todo, 0);
    assert.ok(!t.stops.some(s => s.kind === 'crate' || s.kind === 'secret'));
    assert.ok(t.est <= 150 && t.est <= t.max && t.rooms.length === 2, `a stroll (${t.est.toFixed(0)} s, ${t.rooms.length} rooms)`);
    assert.notDeepEqual(castleTour(f, progOf(sim), 78, { fit: true, mysteries: ms }).rooms, castleTour(f, progOf(sim), 91, { fit: true, mysteries: ms }).rooms.concat(-1), 'strolls vary');
  }
  assert.ok(castlesDone >= 20 && visitsAll / castlesDone >= 2, `castles ${castlesDone}, visits each ${(visitsAll / castlesDone).toFixed(1)}`);
});

test('the tour copes with a far bigger keep: hundreds of spots, chests and features stay within the time', () => {
  // The same floor, with every room's spot and a pile of extra chests counted past the 30th bit.
  const { plan } = castles(7)[0];
  const f = withFeatures(generateFloor(plan, 0), [...CONTRACT_FEATURES, ...CONTRACT_FEATURES, ...CONTRACT_FEATURES]);
  assert.ok(f.features!.length > 100, `features ${f.features!.length}`);
  const c = ctxOf(plan, f), ms = castleMysteries(f, c), sim = newSim();
  const t0 = performance.now();
  let visits = 0;
  for (; visits < 60; visits++) {
    const t = castleTour(f, progOf(sim), visits, { fit: true, mysteries: ms });
    assert.ok(t.est <= t.max && t.est <= 235, `visit ${visits}: ${t.est.toFixed(0)} s of ${t.max}`);
    play(f, ms, sim, t.stops);
    if (t.todo === 0) break;
  }
  assert.ok(visits < 60, `finished (${visits} visits)`);
  assert.equal(sim.fw.size, f.features!.length, 'every one of them seen in the end');
  assert.ok((performance.now() - t0) / (visits + 1) < 60, `planning a visit is quick (${((performance.now() - t0) / (visits + 1)).toFixed(1)} ms)`);
});

test('talk: every new kind of castle person has lines, by trade, by the ruler and by the castle\'s style', () => {
  const { plan } = castles(4242)[0];
  const f = generateFloor(plan, 0);
  for (const r of CONTRACT_ROLES) assert.ok(ROLE_KINDS.includes(r.replace(/[^a-z]/g, '')), `role ${r} has lines`);
  const all = new Set<string>();
  for (const style of ['stone', 'sand', 'ice', 'elven', 'dark', 'sea'] as CastleStyle[]) for (const personality of PERSONALITIES) {
    const c = { ...ctxOf(plan, f), style, personality, gossip: ['They say the lever in the tower does more than rattle.'] };
    const here = new Set<string>();
    for (const role of CONTRACT_ROLES) for (let h = 0; h < 120; h++) {
      const line = courtLine({ role: role as never, name: 'X' }, c, h * 7919 + 13)!;
      fits(line, role); here.add(line); all.add(line);
    }
    for (const say of ['gate', 'cook', 'captain', 'stable', 'jailer', 'prisoner', 'steward', 'gardener', 'lookout', 'maid', 'knight', 'scribe', 'falconer'] as Say[]) {
      const lines = new Set<string>();
      for (let h = 0; h < 200; h++) { const line = courtLine({ role: 'villager', say, name: 'X' }, c, h * 104729 + 7, sayLines(say))!; fits(line, say); lines.add(line); all.add(line); }
      assert.ok(lines.size >= 6, `${say}: many lines (${lines.size})`);
    }
    assert.ok(here.has(c.gossip[0]), 'now and then, a whisper of an open mystery');
    const ruler = new Set<string>();
    for (let h = 0; h < 400; h++) { const l = rulerLine(personality, h * 31, style); fits(l, 'ruler'); ruler.add(l); }
    assert.ok(ruler.size >= 7, `the ${personality} ruler of a ${style} castle has plenty to say (${ruler.size})`);
  }
  assert.ok(all.size >= 220, `lines in all: ${all.size}`);
  assert.equal(courtLine({ role: 'villager', name: 'X' }, ctxOf(plan, f), 5), null, 'a plain villager keeps the town\'s chatter');
  // The ghost and the prisoner keep to their own business.
  for (let h = 0; h < 60; h++) assert.ok(!/They say the lever/.test(courtLine({ role: 'ghost' as never, name: 'X' }, { ...ctxOf(plan, f), gossip: ['They say the lever in the tower does more than rattle.'] }, h)!));
  const c = ctxOf(plan, f);
  for (let h = 0; h < 6; h++) {
    fits(gateGreeting(c, true, h), 'greeting'); fits(gateGreeting(c, false, h), 'greeting');
    fits(gateFarewell(c, { rooms: 7, mysteries: 2 }, h), 'farewell'); fits(gateFarewell(c, { rooms: 0, mysteries: 2 }, h), 'farewell'); fits(gateFarewell(c, { rooms: 0, mysteries: 0 }, h), 'farewell');
  }
  assert.match(gateFarewell(c, { rooms: 7, mysteries: 2 }, 0), /7/);
});

test('the court walks about: servants, a patrol, a page, the cat; all on open ground, the same every time', () => {
  for (const { plan } of castles(4242).slice(0, 6)) {
    const f = generateFloor(plan, 0), c = ctxOf(plan, f);
    const day = courtFolk(f, c, 13), night = courtFolk(f, c, 23);
    assert.deepEqual(day, courtFolk(f, c, 13));
    assert.ok(day.length >= 5 && day.length <= 9, `by day ${day.length}`);
    assert.ok(night.length >= 3 && night.length <= day.length, `by night ${night.length}`);
    for (const k of ['servant', 'patrol', 'page', 'maid']) assert.ok(day.some(p => p.look === k), `a ${k} by day`);
    assert.ok(day.some(p => p.kind === 'cat') && night.filter(p => p.look === 'patrol').every(p => p.carry === 'torch'));
    assert.ok(!night.some(p => p.look === 'page' || p.look === 'maid'), 'pages and maids sleep');
    const busy = new Set(f.npcs.map(n => n.at.y * f.w + n.at.x).concat(f.stops.map(s => s.at.y * f.w + s.at.x)));
    const d = distances(f, f.start);
    for (const p of [...day, ...night]) for (const h of p.haunts) {
      assert.ok(!SOLID[f.tiles[h.y * f.w + h.x]] && !busy.has(h.y * f.w + h.x), 'on open ground, clear of people and of where the party stands');
      assert.ok(d[h.y * f.w + h.x] >= 0, 'not walled in');
    }
  }
});

test('saves: the castle-life fields are optional, cleaned, and forgotten with the layout', () => {
  const r: { fw?: number[]; my?: number[]; ra?: number[] } = {};
  for (const k of [0, 29, 30, 75]) { assert.ok(!roomSeen(r, k)); markRoom(r, k); assert.ok(roomSeen(r, k)); }
  assert.ok(!roomSeen(r, 1) && !roomSeen(r, -1)); markRoom(r, 9999); assert.ok(r.ra!.length <= 8);
  for (const i of [0, 29, 30, 61, 200, 479]) { assert.ok(!featureSeen(r, i)); markFeature(r, i); assert.ok(featureSeen(r, i)); }
  assert.ok(!featureSeen(r, 1) && !featureSeen(r, 31) && !featureSeen(r, -1));
  markFeature(r, 9999); markFeature(r, -1);
  assert.ok(r.fw!.length <= 16);
  assert.ok(markStep(r, 2, 1) && !markStep(r, 2, 1) && markStep(r, 2, 2) && !markStep(r, 2, 1) && !markStep(r, 99, 1) && !markStep(r, -1, 1));
  assert.deepEqual(r.my, [0, 0, 2]);
  const kept = JSON.parse(JSON.stringify(r));
  cleanKeepRec(kept);
  assert.deepEqual(kept, JSON.parse(JSON.stringify(r)), 'a good record is left alone');
  for (const bad of [{ my: 'x' }, { my: [1, NaN] }, { my: [1, -2] }, { my: [1, 99] }, { my: new Array(40).fill(1) }, { fw: {} }, { fw: [1, 'a'] }, { fw: [2 ** 31] }, { my: null }, { fw: null }, { ra: 'x' }, { ra: [-1] }, { ra: [0.5, 2 ** 31] }]) {
    const b = { ...bad } as { my?: unknown; fw?: unknown; ra?: unknown };
    cleanKeepRec(b);
    assert.ok(b.my === undefined && b.fw === undefined && b.ra === undefined, `dropped: ${JSON.stringify(bad)}`);
  }
  const rec = cleanRec({ rep: 3, my: [1, 2], fw: [5], cx: 1 } as TownRec);
  assert.deepEqual([rec.my, rec.fw], [[1, 2], [5]]);
  assert.equal(cleanRec({ my: 'junk', fw: 7 } as unknown as TownRec).my, undefined);
  assert.equal(cleanRec({} as TownRec).my, undefined, 'an old save has none, and needs none');
  // A new layout: the finds are forgotten (their numbers mean other things now); reputation stays.
  const prog = { f: 0, c: [3], at: 1, rep: 12, my: [2, 1], fw: [9], ra: [5], cx: 3, x: 7 } as InteriorProgress;
  assert.ok(resetLayout(prog, 2));
  assert.deepEqual([prog.my, prog.fw, (prog as { ra?: number[] }).ra, prog.cx, prog.x, prog.rep], [undefined, undefined, undefined, undefined, undefined, 12]);
});
