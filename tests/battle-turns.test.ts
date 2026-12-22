// GB-136: in battle the heroes turn round. They run 2x+ further to the foe, strike, run home facing
// the camera (or side-on), and every won fight ends in a dance generated afresh per hero.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';

const noop = () => {};
const drawn = new Set<unknown>();
let m = [1, 0, 0, 1, 0, 0];
const stack: number[][] = [];
const mul = (a: number[], b: number[]) => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
const api: Record<string, unknown> = {
  canvas: { width: 360, height: 640 }, __base: 1,
  save: () => stack.push(m.slice()), restore: () => { m = stack.pop() ?? m; },
  translate: (x: number, y: number) => { m = mul(m, [1, 0, 0, 1, x, y]); },
  scale: (x: number, y: number) => { m = mul(m, [x, 0, 0, y, 0, 0]); },
  rotate: noop,
  setTransform: (a: number, b: number, c: number, d: number, e: number, f: number) => { m = typeof a === 'number' ? [a, b, c, d, e, f] : [1, 0, 0, 1, 0, 0]; },
  getTransform: () => ({ a: m[0], b: m[1], c: m[2], d: m[3], e: m[4], f: m[5] }),
  drawImage: (img: unknown) => { drawn.add(img); },
  measureText: () => ({ width: 10 }),
};
const ctx: any = new Proxy(api, { get: (t, k: string) => k in t ? t[k] : noop, set: () => true });
const g0 = globalThis as unknown as { document?: unknown; ImageData?: unknown };
g0.document ??= { createElement: () => { const c: any = { width: 0, height: 0, getContext: () => new Proxy({ createImageData: (w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }), putImageData: (img: unknown) => { c.img = img; } }, { get: (t: any, k: string) => k in t ? t[k] : k === 'getTransform' ? () => ({ a: 1, b: 0, c: 0, d: 1 }) : k === 'measureText' ? () => ({ width: 10 }) : noop }) }; return c; } };
g0.ImageData ??= class { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} };
const P = await import('../src/party');
const M = await import('../src/battle-moves');
const { walkerSprites, heroDress } = await import('../src/art');
const { FACINGS } = await import('../src/walk-facing');

/** Before GB-136 a melee hero stepped 0.62 world units toward a lone foe, a ranged one 0.25. */
const OLD_MELEE = 0.62, OLD_RANGED = 0.25;
const DT = 1 / 120;

const lone = (): any => ({ elapsed: 0, hp: 100, max: 100, done: 0, foe: { boss: false, look: { size: 1, seed: 1 } },
  foes: [{ look: { size: 1, seed: 1, hue: 0 }, hp: 90, max: 100, side: 0, fwd: 1.95 }] });
const group = (): any => ({ elapsed: 0, hp: 300, max: 300, done: 0, foe: { boss: false, look: { size: 1, seed: 1 } },
  foes: [{ look: { size: 1, seed: 1, hue: 0 }, hp: 100, max: 100, side: -0.6, fwd: 1.9 }, { look: { size: 1, seed: 2, hue: 0 }, hp: 100, max: 100, side: 0.7, fwd: 1.9 },
    { look: { size: 1, seed: 3, hue: 0 }, hp: 100, max: 100, side: 0, fwd: 2.7 }] });

/** The sprite canvases hero i can be drawn with, by facing (res 3: the battle stage). */
function spritesOf(g: E.Game, i: number) {
  const job = g.heroes[i].job, dress = heroDress(g, i);
  return Object.fromEntries(FACINGS.map(f => {
    const s = walkerSprites(job, f, 3, dress);
    return [f, new Set<unknown>([...s.walk, ...s.idle, ...s.cheer].map(x => x.c))];
  })) as Record<string, Set<unknown>>;
}
function facingDrawn(sets: Record<string, Set<unknown>>) {
  return FACINGS.filter(f => [...drawn].some(c => sets[f].has(c)));
}
/** Draw hero i at the battle stage raster (hero scale 1.5 over the 2x base: res 3). */
function draw(g: E.Game, i: number, b: any, clock: number) {
  drawn.clear();
  m = [3, 0, 0, 3, 90, 240];
  P.drawHero(ctx, g, i, b, clock);
}

/** Run one hero turn through party.ts, recording the hero's offsets and what it is drawn as. */
function runTurn(g: E.Game, hero: number, b: any, opts: { draw?: boolean } = {}) {
  let clock = 0;
  for (let k = 0; k < 240; k++) { clock += DT; P.partyFrame(clock, g, b); P.stepTurns(b, DT, noop); }
  const bs = P.partySide(hero), bf = P.partyFwd(hero, b);
  P.queueTurn(b, hero, 10, false, null, null, 0);
  const hp0 = P.shownFoeHp(b, 0);
  let t = 0, hit = -1, turn = -1, far = 0;
  const frames: { t: number; out: boolean; k: number; back: number; faces: string[] }[] = [];
  const sets = opts.draw ? spritesOf(g, hero) : null;
  while (t < 2.5) {
    clock += DT; t += DT;
    P.partyFrame(clock, g, b); P.stepTurns(b, DT, noop);
    if (hit < 0 && P.shownFoeHp(b, 0) !== hp0) hit = t;
    if (turn < 0 && !P.turnsBusy(b)) turn = t;
    far = Math.max(far, Math.hypot(P.partySide(hero) - bs, P.partyFwd(hero, b) - bf));
    const s = P.stepInfo(hero);
    let faces: string[] = [];
    if (sets) { draw(g, hero, b, clock); faces = facingDrawn(sets); }
    frames.push({ t, out: s.out, k: s.k, back: s.back, faces });
    if (turn >= 0 && s.back < 0 && !s.out && s.k === 0) break;
  }
  return { hit, turn, far, frames, home: Math.hypot(P.partySide(hero) - bs, P.partyFwd(hero, b) - bf) };
}

test('the attack run is at least twice the old step, out and all the way home again', () => {
  const g = E.newGame(0, 4242);   // jobs 0, 2, 4, 3
  for (const hero of [0, 1, 2, 3]) {
    const r = runTurn(g, hero, lone());
    const ranged = r.far < 1;   // ranged / casting heroes step the short way
    const old = ranged ? OLD_RANGED : OLD_MELEE;
    assert.ok(r.far >= 2 * old - 1e-6, `hero ${hero} runs ${r.far.toFixed(3)} (old ${old})`);
    assert.ok(r.home < 1e-6, `hero ${hero} gets back to its spot (${r.home})`);
  }
  assert.ok(P.FORMATION.stepMelee >= 2 * OLD_MELEE && P.FORMATION.stepMelee <= 3 * OLD_MELEE);
  assert.ok(P.FORMATION.stepRanged >= 2 * OLD_RANGED && P.FORMATION.stepRanged <= 3 * OLD_RANGED);
});

test('group fights: the melee run is longer than before and ends short of the foe', () => {
  const g = E.newGame(0, 4242);
  const b = group();
  const r = runTurn(g, 0, b);
  // old: 0.85 of the way to a spot 0.9 short of the front row (0.873 for hero 0 here); now all the way to 0.35 short of its target
  assert.ok(r.far >= 1.6 * 0.873, `ran ${r.far.toFixed(3)} (old 0.873)`);   // the foe line caps it: 1.7x
  assert.ok(r.home < 1e-6);
});

test('turn timing and damage are unchanged (measured on big-world before GB-136)', () => {
  const g = E.newGame(0, 4242);
  const before = [[0.8583, 0.4], [0.8667, 0.4], [0.8667, 0.4], [0.875, 0.4]];
  for (const hero of [0, 1, 2, 3]) {
    const b = lone();
    const r = runTurn(g, hero, b);
    assert.ok(Math.abs(r.turn - before[hero][0]) < 1e-3, `hero ${hero} turn ${r.turn}`);
    assert.ok(Math.abs(r.hit - before[hero][1]) < 1e-3, `hero ${hero} blow lands at ${r.hit}`);
    assert.equal(P.shownFoeHp(b, 0), 90, 'the foe bar shows exactly the queued damage');
  }
});

test('running out faces the foe; running home turns to the camera or side-on; then back to the foe', () => {
  const g = E.newGame(0, 4242);
  for (const hero of [0, 1, 2, 3]) {
    const r = runTurn(g, hero, lone(), { draw: true });
    const outRun = r.frames.filter(f => f.out && f.t < 0.15 && f.k > 0.1);
    const home = r.frames.filter(f => !f.out && f.back >= 0 && f.back < M.RUN_BACK * 0.9);
    assert.ok(outRun.length && home.length, 'both runs happen');
    for (const f of outRun) assert.ok(f.faces.length && f.faces.every(x => x !== 'down'), `hero ${hero} runs out facing ${f.faces}`);
    for (const f of home) assert.ok(f.faces.length && f.faces.every(x => x !== 'up'), `hero ${hero} runs home facing ${f.faces} (not its back)`);
    assert.ok(home.some(f => f.faces.some(x => x.startsWith('down'))) || home.every(f => f.faces.some(x => x === 'left' || x === 'right')), 'front (or 3/4 front) or profile on the way home');
    const last = r.frames.at(-1)!;
    assert.equal(last.k, 0);
  }
  // the inner heroes run straight at the foe: back view out, face to the camera home
  assert.equal(M.runFacing(0.3, 1.2, false), 'up');
  assert.equal(M.runFacing(0.3, 1.2, true), 'down');
  // the outer ones cut across: side-on both ways
  assert.equal(M.runFacing(1.2, 0.2, false), 'right');
  assert.equal(M.runFacing(1.2, 0.2, true), 'left');
  // 2026-12-14: a foe at a diagonal: the 3/4 back view running out, the 3/4 front coming home
  assert.equal(M.runFacing(1.2, 0.5, false), 'up-right');
  assert.equal(M.runFacing(1.2, 0.5, true), 'down-left');
  assert.equal(M.runFacing(-1, 1, false), 'up-left');
  assert.equal(M.runFacing(-1, 1, true), 'down-right');
});

test('dances differ fight to fight and hero to hero, turn the heroes round, and stay bounded', () => {
  const seqs = new Set<string>();
  for (let fight = 0; fight < 40; fight++) {
    const inFight = new Set<string>();
    for (let hero = 0; hero < 4; hero++) {
      const d = M.makeDance(M.danceSeed(fight, hero), hero);
      const key = d.map(s => `${s.move}${s.side}`).join(',');
      seqs.add(key); inFight.add(key);
      const len = M.danceLength(d);
      assert.ok(len >= M.DANCE_MIN && len <= M.DANCE_MAX, `length ${len}`);
      for (let k = 1; k < d.length; k++) assert.notEqual(d[k].move, d[k - 1].move, 'no move twice in a row');
      const faces = new Set<string>();
      for (let t = 0; t < len; t += 0.02) faces.add(M.danceAt(d, t).face);
      assert.ok([...faces].some(f => f !== 'up'), 'faces away from the foe');
      assert.ok(faces.has('down') || faces.has('left') || faces.has('right'));
      // a normal win shows ~1.15 s of it: that part turns round too
      const early = new Set<string>();
      for (let t = 0; t < 1.15; t += 0.02) early.add(M.danceAt(d, t).face);
      assert.ok([...early].filter(f => f !== 'up').length >= 1);
    }
    assert.ok(inFight.size >= 3, `fight ${fight}: the four heroes dance differently`);
  }
  assert.ok(seqs.size >= 120, `${seqs.size} different dances in 160`);
  const all = new Set<string>();
  for (const s of seqs) for (const x of s.split(',')) all.add(x.replace(/-?1$/, ''));
  assert.deepEqual([...all].sort(), [...M.DANCE_MOVES].sort(), 'every move gets used');
  // same seed, same dance (repeatable)
  assert.deepEqual(M.makeDance(77, 2), M.makeDance(77, 2));
});

test('a won fight: party.ts draws each hero dancing with directional sprites, a new dance next fight', () => {
  const g = E.newGame(0, 4242);
  P.setDanceFight(1000);
  const b = lone();
  let clock = 0;
  for (let k = 0; k < 240; k++) { clock += DT; P.partyFrame(clock, g, b); P.stepTurns(b, DT, noop); }
  b.hp = 0; b.foes[0].hp = 0; b.done = 0.45;
  const seen: Set<string>[] = [0, 1, 2, 3].map(() => new Set());
  const sets = [0, 1, 2, 3].map(i => spritesOf(g, i));
  for (let k = 0; k < 140; k++) {
    clock += DT; b.done = Math.max(0.001, b.done - DT);
    P.partyFrame(clock, g, b);
    for (let i = 0; i < 4; i++) { draw(g, i, b, clock); for (const f of facingDrawn(sets[i])) seen[i].add(f); }
  }
  for (let i = 0; i < 4; i++) assert.ok([...seen[i]].some(f => f !== 'up'), `hero ${i} turns round to dance (${[...seen[i]]})`);
  const first = [0, 1, 2, 3].map(i => JSON.stringify(P.heroDance(i).steps));
  assert.ok(P.heroDance(0).t > 1, 'dance clock runs');
  // the cheer ends; the next win dances something else
  b.done = 0; b.hp = 100;
  for (let k = 0; k < 60; k++) { clock += DT; P.partyFrame(clock, g, null); }
  assert.equal(P.heroDance(0).t, -1);
  P.setVictory(true);
  clock += DT; P.partyFrame(clock, g, null);
  P.setVictory(false);
  const second = [0, 1, 2, 3].map(i => JSON.stringify(P.heroDance(i).steps));
  assert.ok(second.some((s, i) => s !== first[i]), 'a different dance next fight');
});

// ---- GB-136b: turning the short way ---------------------------------------------------------
// Todd: "when the guy on the right runs back and spins clockwise, it's like he's going around way
// too far ... have each person, depending on where they're standing, make a better decision about
// how to turn to face the monster again."

const CW = ['up', 'up-right', 'right', 'down-right', 'down', 'down-left', 'left', 'up-left'];
/** 45° steps between two facings (0..4). */
const qdist = (a: string, b: string) => { const d = (CW.indexOf(b) - CW.indexOf(a) + 8) % 8; return d > 4 ? 8 - d : d; };
/** +1 clockwise / -1 counterclockwise for a 45° step a -> b (seen from above). */
const sense = (a: string, b: string) => { const d = (CW.indexOf(b) - CW.indexOf(a) + 8) % 8; return d === 1 ? 1 : d === 7 ? -1 : 0; };

test('shortestTurnSteps: always the fewest 45° steps, a half turn by the hero\'s own side', () => {
  for (const from of FACINGS) for (const to of FACINGS) for (const side of [-1, 1]) {
    const st = M.shortestTurnSteps(from, to, side);
    assert.equal(st.length, qdist(from, to), `${from}->${to} side ${side}: ${st}`);
    let at: string = from;
    for (const f of st) { assert.equal(qdist(at, f), 1, `${from}->${to}: ${at}->${f} is a 45° step`); at = f; }
    assert.equal(at, to);
    // a half turn never goes round through the back view (except from the back itself)
    if (st.length === 4 && from !== 'up' && to !== 'up') assert.ok(!st.includes('up'), `${from}->${to}: ${st}`);
  }
  // home from the camera: the right-hand heroes counterclockwise (via their right), the left clockwise
  assert.deepEqual(M.shortestTurnSteps('down', 'up', 1), ['down-right', 'right', 'up-right', 'up']);
  assert.deepEqual(M.shortestTurnSteps('down', 'up', -1), ['down-left', 'left', 'up-left', 'up']);
  assert.equal(M.turnSense('down', M.shortestTurnSteps('down', 'up', 1)), -1);
  assert.equal(M.turnSense('down', M.shortestTurnSteps('down', 'up', -1)), 1);
  // already side-on: a quarter turn through the 3/4 back view, whichever side it stands
  for (const side of [-1, 1]) {
    assert.deepEqual(M.shortestTurnSteps('right', 'up', side), ['up-right', 'up']);
    assert.deepEqual(M.shortestTurnSteps('left', 'up', side), ['up-left', 'up']);
    assert.deepEqual(M.shortestTurnSteps('up-left', 'up', side), ['up']);
  }
  // profile to profile goes through the front, not the back
  assert.deepEqual(M.shortestTurnSteps('left', 'right', 1), ['down-left', 'down', 'down-right', 'right']);
  assert.deepEqual(M.shortestTurnSteps('up-left', 'down-right', 1), ['left', 'down-left', 'down', 'down-right']);
  // turnFacingAt: holds `from` through a one-step turn, splits a longer turn's time
  assert.equal(M.turnFacingAt('up-right', 'up', 1, 0.5), 'up-right');
  assert.equal(M.turnFacingAt('right', 'up', 1, 0.5), 'up-right');
  assert.equal(M.turnFacingAt('down', 'up', 1, 0.5), 'right');
  assert.equal(M.turnFacingAt('down', 'up', -1, 0.5), 'left');
  assert.equal(M.turnFacingAt('down', 'up', -1, 0.1), 'down-left');
  assert.equal(M.turnFacingAt('down', 'up', -1, 1), 'up');
});

/** Whether the side-view body sprites drawn this frame were mirrored (facing left). */
const mirrored = new Set<boolean>();
const sideBodies = new Set<unknown>();
const plainDraw = api.drawImage as (img: unknown) => void;
api.drawImage = (img: unknown) => { plainDraw(img); if (sideBodies.has(img)) mirrored.add(m[0] < 0); };

/**
 * Run one turn through party.ts and return the facings hero i is drawn with, frame by frame,
 * collapsed (no repeats). The back view (the arc pose, not a walker sprite) reads 'up'.
 */
function turnFaces(g: E.Game, hero: number, b: any, target: number) {
  let clock = 0;
  for (let k = 0; k < 240; k++) { clock += DT; P.partyFrame(clock, g, b); P.stepTurns(b, DT, noop); }
  P.queueTurn(b, hero, 10, false, null, null, target);
  const sets = spritesOf(g, hero);
  sideBodies.clear(); for (const c of [...sets.right, ...sets['down-right'], ...sets['up-left']]) sideBodies.add(c);
  const seq: string[] = ['up'];
  let t = 0, turnEnd = false, side = 0;
  while (t < 2.5) {
    clock += DT; t += DT;
    P.partyFrame(clock, g, b); P.stepTurns(b, DT, noop);
    mirrored.clear();
    draw(g, hero, b, clock);
    // left and right share the side sprites, mirrored (and so do down-left / down-right, up-left / up-right): tell them apart by the mirror
    const mir: Record<string, boolean> = { left: true, right: false, 'down-left': true, 'down-right': false, 'up-left': false, 'up-right': true };
    const f = facingDrawn(sets).filter(x => x in mir ? mirrored.has(mir[x]) : true);
    assert.ok(f.length <= 1, `one facing at a time (${f})`);
    const face = f[0] ?? 'up';
    if (face !== seq.at(-1)) seq.push(face);
    const s = P.stepInfo(hero);
    if (s.back >= 0) side = P.turnSideOf(hero);
    if (!P.turnsBusy(b)) turnEnd = true;
    if (turnEnd && s.back < 0 && !s.out && s.k === 0) break;
  }
  return { seq, side };
}

test('every hero turns the short way through the real battle code: lone and group fights, melee and ranged', () => {
  const g = E.newGame(0, 4242);
  const jobs0 = g.heroes.map(h => h.job);
  let checked = 0;
  for (let rot = 0; rot < 4; rot++) {   // every job in every place in the line (melee and ranged)
    g.heroes.forEach((h, i) => { h.job = jobs0[(i + rot) % 4]; });
    for (const fight of ['lone', 'group'] as const) for (const target of fight === 'lone' ? [0] : [0, 1, 2]) for (const hero of [0, 1, 2, 3]) {
      const b = fight === 'lone' ? lone() : group();
      const { seq, side } = turnFaces(g, hero, b, target);
      const where = `${fight} tgt ${target} hero ${hero} jobs ${g.heroes.map(h => h.job)}: ${seq.join('>')}`;
      // never a big flip in one frame: every change of facing is a 45° step
      for (let k = 1; k < seq.length; k++) assert.equal(qdist(seq[k - 1], seq[k]), 1, where);
      assert.equal(seq.at(-1), 'up', `${where}: ends back to the foe`);
      // the return turn: from the last facing that is not the back view to the back view, minimal
      const homeAt = seq.lastIndexOf('down') >= 0 ? seq.lastIndexOf('down') : seq.length - 2;
      const ret = seq.slice(homeAt);
      assert.equal(ret.length - 1, qdist(ret[0], 'up'), `${where}: return turn is minimal`);
      // a half turn home goes the hero's way: right of the foe counterclockwise, left clockwise
      if (ret[0] === 'down' && ret.length === 5) assert.equal(sense(ret[0], ret[1]), side > 0 ? -1 : 1, where);
      checked++;
    }
  }
  assert.equal(checked, 4 * 4 * 4);
  g.heroes.forEach((h, i) => { h.job = jobs0[i]; });
});

test('left and right heroes turn back to the foe opposite ways (lone fight)', () => {
  const g = E.newGame(0, 4242);
  const turnOf = (hero: number) => {
    const { seq } = turnFaces(g, hero, lone(), 0);
    const k = seq.length - 2;   // the facing just before the back view returns
    return sense(seq[k], 'up');
  };
  const senses = [0, 1, 2, 3].map(turnOf);
  assert.deepEqual(senses, [1, 1, -1, -1], `clockwise on the left, counterclockwise on the right (${senses})`);
  // the far-right hero turns away from the foe through its right side, runs home (3/4 front), and
  // turns back the same short way, never round through its left
  const { seq } = turnFaces(g, 3, lone(), 0);
  const after3 = seq.slice(seq.indexOf('up', 1));
  assert.ok(after3.length >= 3 && after3.at(-1) === 'up' && after3.every(f => !f.includes('left')), `hero 3 strikes, runs home on its right, turns back (${seq.join('>')})`);
  assert.ok(after3.some(f => f === 'right' || f.startsWith('down')), `hero 3 shows its side or front going home (${seq.join('>')})`);
  const s0 = turnFaces(g, 0, lone(), 0).seq;
  const after0 = s0.slice(s0.indexOf('up', 1));
  assert.deepEqual(after0, after3.map(f => f.replace('right', 'left')), `hero 0 mirrors it (${s0.join('>')})`);
});

test('the victory dance never flips 180° in one frame (spins still go all the way round)', () => {
  let spins = 0;
  for (let fight = 0; fight < 60; fight++) for (let hero = 0; hero < 4; hero++) {
    const d = M.makeDance(M.danceSeed(fight, hero), hero);
    const side = hero < 2 ? -1 : 1;
    let prev = 'up';
    const seen: string[] = [];
    for (let t = 0; t < M.danceLength(d) + 0.1; t += 0.004) {
      const f = M.danceAt(d, t, side).face;
      if (f !== prev) { assert.equal(qdist(prev, f), 1, `fight ${fight} hero ${hero} t ${t.toFixed(3)}: ${prev}->${f}`); seen.push(f); prev = f; }
    }
    if (d.some(s => s.move === 'spin')) spins++;
  }
  assert.ok(spins > 20, 'spins were in the mix');
  // a spin on its own still turns through all eight facings
  const spin = [{ move: 'spin' as const, dur: 0.4, side: 1 as const }];
  const faces = new Set<string>();
  for (let t = 0; t < 0.4; t += 0.004) faces.add(M.danceAt(spin, t, 1, 'down').face);
  assert.equal(faces.size, 8);
});

test('Peaceful View: a cast is placed the same on the miniature stage as on the full one', async () => {
  const { vfxPlan } = await import('../src/jobs/vfx/gen');
  const g = E.newGame(0, 4242), vfx = vfxPlan({ id: 'holy', family: 'holy', level: 7, seed: 5 });
  const cast = (frame: number[], mini: boolean) => {
    const b = group();
    m = frame.slice();
    if (mini) P.setMiniStage(ctx);
    P.partyFrame(0, g, b);
    P.queueTurn(b, 1, 10, false, 'Holy', null, 0, [0, 5, 0], null, { vfx } as never);
    P.stepTurns(b, 0.01, noop);
    b.foes.forEach((f: any, j: number) => { ctx.save(); ctx.translate(90 + f.side * 40, 150 + j); P.foePose(ctx, b, j); ctx.restore(); });
    for (let i = 0; i < 4; i++) { ctx.save(); ctx.translate(50 + i * 25, 250); P.drawHero(ctx, g, i, b, 0); ctx.restore(); }
    const s = P.castScene(180, 320)!;
    P.setMiniStage(null);
    return s;
  };
  const near = (a: { x: number; y: number }, b: { x: number; y: number }) => assert.ok(Math.hypot(a.x - b.x, a.y - b.y) < 1e-6, `${JSON.stringify(a)} ${JSON.stringify(b)}`);
  const full = cast([1, 0, 0, 1, 0, 0], false), k = 0.28, small = cast([k, 0, 0, k, 65, 186], true);
  near(small.target, full.target); near(small.ground, full.ground); near(small.caster, full.caster);
  small.allies.forEach((a, i) => near(a, full.allies[i]));
  assert.equal(full.mini, undefined);
  assert.equal(small.mini!.foes.length, 2, 'the target and the one other foe it catches');
  assert.ok(Math.abs(small.mini!.top * k + 186) < 1e-6, 'its top is the top of the screen');
});
