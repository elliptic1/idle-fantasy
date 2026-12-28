// A long stay (Todd 2026-12-28): the first time in a town the party sees all of it in one go, by itself, and ends at
// the inn for the night. Also when a quest brought it there: finishing the quest used to end the visit seconds later.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import { stopSeen } from '../src/bigworld/town-venues';
import type { Stop } from '../src/bigworld/interior';

const noop = () => {};
const fakeCtx: unknown = new Proxy({}, {
  get: (_t, k) => k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }) : k === 'measureText' ? () => ({ width: 10 }) : noop,
  set: () => true,
});
const g0 = globalThis as unknown as { document?: unknown };
g0.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => fakeCtx }) };
(globalThis as unknown as { ImageData?: unknown }).ImageData ??= class { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} };
const { World } = await import('../src/world');
const DT = 1 / 20, realNow = Date.now;
let clock = Date.UTC(2026, 11, 28, 12);
Date.now = () => clock;
process.on('exit', () => { Date.now = realNow; });

function setup() {
  const g = E.newGame(0, 4242), toasts: string[] = [];
  for (const h of g.heroes) h.level = 40;
  const signals = new Proxy({}, { get: (_t, k) => k === 'toast' ? (n: { title: string }) => { toasts.push(n.title); } : noop }) as never;
  const w = new World({ getContext: () => fakeCtx } as never, g, signals);
  return { g, w, W: w as unknown as Record<string, any>, toasts };
}
const poiOf = (W: Record<string, any>, id: string, kind = 'town') => ({ id, kind, name: 'Stayford', region: 0, p: W.pos });
/** Play the visit to its end. */
function play(w: InstanceType<typeof World>, W: Record<string, any>) {
  const s = W.inside, m = s.map;
  let t = 0, night = 0;
  while (W.inside && t < 3000) {
    w.update(DT, 0); t += DT; clock += DT * 1000;
    if (W.battle) W.battle = null;
    if (W.inside?.stay?.night && W.inside.wait > 0) night += DT;
  }
  assert.equal(W.inside, null, 'the visit ends by itself');
  const rec = W.game.world.interiors[s.plan.id], left = (s.life.sights as Stop[]).filter(x => !stopSeen(m, rec, x)).length;
  return { t, night, left, all: s.life.sights.length, cap: s.visitMax, tier: m.tier as string };
}

test('a first visit sees everything there is and sleeps at the inn; the next one is short again', t => {
  const { g, w, W, toasts } = setup(), tiers = new Set<string>();
  for (let k = 0; k < 12; k++) {
    const poi = poiOf(W, `town:v${k}`, k % 3 ? 'town' : 'port');
    assert.ok(W.enterInterior(poi));
    const stay = !!W.inside.stay, n = toasts.length, v = play(w, W);
    t.diagnostic(`${v.tier}: ${stay ? 'stay' : 'visit'} ${v.t.toFixed(0)} s of ${v.cap.toFixed(0)}, ${v.all} stops, ${v.left} unseen, night ${v.night.toFixed(0)} s`);
    tiers.add(v.tier);
    if (!stay) continue;
    assert.ok(v.t < v.cap, 'ended because it was done, not cut off');
    assert.equal(v.left, 0, 'nothing left unseen');
    assert.ok(v.night > 10, 'a night at the inn');
    assert.ok(toasts.slice(n).includes('A good night’s rest'));
    assert.ok(g.world!.rested! > clock + 45 * 60_000, 'well rested for the road');
    assert.ok(W.enterInterior(poi));
    assert.equal(W.inside.stay, null, 'seen it all: an ordinary visit');
    assert.ok(play(w, W).t < 200);
  }
  assert.ok(tiers.has('city') && tiers.has('town'), [...tiers].join());
});

test('a quest in town: once it is done the party sees the whole town, without going out and in again', () => {
  const { w, W } = setup();
  const call = { questId: 'q', title: 'Word', label: 'Walk to Stayford', role: 'giver' };
  let open = true;
  W.interiorHooks.questCalls = () => open ? [call] : [];
  W.interiorHooks.questArrive = () => { open = false; return [call]; };
  assert.ok(W.enterInterior(poiOf(W, 'town:v1')));
  assert.ok(W.inside.quest && !W.inside.stay);
  const v = play(w, W);
  assert.equal(open, false, 'the quest is done');
  assert.ok(v.night > 10, 'and the stay ran to its night at the inn');
  assert.ok(v.left <= 3, `the town is seen, the quest's own people aside (${v.left} left)`);
});

test('Leave ends a quest visit at once, and an interrupted stay is taken up again', () => {
  const { g, w, W } = setup();
  const call = { questId: 'q', title: 'Word', label: 'Walk to Stayford', role: 'giver' };
  W.interiorHooks.questCalls = () => [call];
  W.interiorHooks.questArrive = () => [call];
  W.enterInterior(poiOf(W, 'town:v1'));
  for (let k = 0; k < 40; k++) w.update(DT, 0);
  W.leaveInterior();
  assert.ok(W.inside.quest.done && !W.inside.stay, 'the step counts, and no stay begins');
  assert.ok(play(w, W).t < 25);
  W.interiorHooks.questCalls = () => [];
  W.enterInterior(poiOf(W, 'town:v2'));
  assert.equal(g.world!.inside!.stay, 1);
  for (let k = 0; k < 400; k++) w.update(DT, 0);
  w.suspend();
  assert.equal(W.inside, null);
  assert.ok(W.seeking('town:v2'), 'back in as soon as the app is');
});
