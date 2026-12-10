// Todd (party-tree-avoid): "They keep walking right through the trees ... It would be cool if all four
// of them were independently walking around the trees." The heroes' visual offsets (sidestep.ts)
// steer each one round trunks and rocks on a simulated walk through dense wood.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { footprint, HARD_MAX, HERO_R, inside, Sidestep, type Obstacle, type Pt } from '../src/bigworld/sidestep';
import { Drift } from '../src/bigworld/squad';
import { formation } from '../src/bigworld/view3d';

/**
 * A seeded wood laid out like the chart's (flora.ts): candidates at `density`, kept only if they outrank
 * their four neighbours (trees may touch diagonally), jittered inside the tile as drawProps does.
 */
function wood(seed: number, density: number, x0: number, x1: number, y0: number, y1: number): Obstacle[] {
  let s = seed >>> 0;
  const r = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; };
  const w = x1 - x0, h = y1 - y0, prio = new Float64Array(w * h).fill(-1);
  for (let k = 0; k < w * h; k++) if (r() < density) prio[k] = r();
  const out: Obstacle[] = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = prio[y * w + x];
    if (p < 0) continue;
    if ((x > 0 && prio[y * w + x - 1] > p) || (x < w - 1 && prio[y * w + x + 1] > p) || (y > 0 && prio[(y - 1) * w + x] > p) || (y < h - 1 && prio[(y + 1) * w + x] > p)) continue;
    const px = x0 + x + 0.25 + Math.floor(r() * 8) / 7 * 0.5, py = y0 + y + 0.35 + Math.floor(r() * 8) / 7 * 0.5;
    const k = r();
    const rad = k < 0.1 ? footprint('rock') : k < 0.25 ? footprint('sapling') : footprint('tree', k < 0.55 ? 1 : k < 0.85 ? 2 : 3);
    out.push({ x: px, y: py, r: rad });
  }
  return out;
}

interface Run { worst: number; maxOff: number; minSep: number; maxStep: number; endOff: number; flips: number; frames: number; jumps: number; lag: number }

/** Walk the party `dist` tiles in direction `ang` through `obs` (open ground after `woodEnd` tiles). */
function walk(obs: Obstacle[], ang: number, dist: number, seed = 7, speed = 2.25): Run {
  const fx = Math.cos(ang), fy = Math.sin(ang), rx = -fy, ry = fx;
  const sd = new Sidestep(), drift = new Drift(seed), spots: { lat: number; fwd: number }[] = [];
  const base: Pt[] = [0, 1, 2, 3].map(() => ({ x: 0, y: 0 })), out: Pt[] = [];
  const dt = 1 / 60;
  let cx = 2, cy = 2, t = 0, worst = 0, maxOff = 0, minSep = Infinity, maxStep = 0, flips = 0, jumps = 0, lag = 0;
  const prevOff = [0, 0, 0, 0], prevV = [0, 0, 0, 0];
  const frames = Math.round(dist / speed / dt);
  for (let f = 0; f < frames; f++) {
    t += dt; cx += fx * speed * dt; cy += fy * speed * dt;
    formation(t, 1, 0, spots);
    drift.apply(spots, dt, true, 1);
    for (let i = 0; i < 4; i++) { base[i].x = cx + fx * spots[i].fwd + rx * spots[i].lat; base[i].y = cy + fy * spots[i].fwd + ry * spots[i].lat; }
    const near = obs.filter(q => Math.abs(q.x - cx) < 5 && Math.abs(q.y - cy) < 5);
    sd.step(base, fx, fy, rx, ry, near, dt, out);
    for (let i = 0; i < 4; i++) {
      const p = out[i];
      for (const q of obs) worst = Math.max(worst, q.r + HERO_R - Math.hypot(p.x - q.x, p.y - q.y));
      const ox = p.x - base[i].x, oy = p.y - base[i].y, m = Math.hypot(ox, oy);
      maxOff = Math.max(maxOff, m);
      lag = Math.max(lag, -(ox * fx + oy * fy));
      const lat = ox * rx + oy * ry;
      if (f > 0) {
        const v = lat - prevOff[i];
        maxStep = Math.max(maxStep, Math.abs(v));
        if (Math.abs(v) > 0.06) jumps++;
        if (Math.abs(v) > 1e-3 && Math.abs(prevV[i]) > 1e-3 && Math.sign(v) !== Math.sign(prevV[i])) flips++;
        if (Math.abs(v) > 1e-3) prevV[i] = v;
      }
      prevOff[i] = lat;
      for (let j = i + 1; j < 4; j++) minSep = Math.min(minSep, Math.hypot(p.x - out[j].x, p.y - out[j].y));
    }
  }
  const endOff = Math.max(...out.map((p, i) => Math.hypot(p.x - base[i].x, p.y - base[i].y)));
  return { worst, maxOff, minSep, maxStep, endOff, flips, frames, jumps, lag };
}

test('Sidestep: no hero ever stands inside a trunk or rock over long walks through dense wood', () => {
  for (const seed of [1, 2, 3, 4, 5]) for (const ang of [0, 0.5, Math.PI / 4, 1.2, 2.6]) {
    const obs = wood(seed * 101, 1, -10, 90, -10, 90);
    const r = walk(obs, ang, 60, seed);
    assert.ok(r.worst <= 1e-6, `seed ${seed} ang ${ang}: a hero stood ${r.worst.toFixed(3)} tiles inside a footprint`);
    assert.ok(r.maxOff <= HARD_MAX + 1e-6, `offset ${r.maxOff} past the clamp`);
  }
});

test('Sidestep: heroes keep apart, move smoothly and do not flip-flop', () => {
  const obs = wood(77, 1, -10, 90, -10, 90);
  const r = walk(obs, 0.7, 60, 3);
  assert.ok(r.minSep > 0.15, `two heroes came within ${r.minSep.toFixed(3)} tiles`);
  // Sideways slides are eased (LAT_SPEED is 0.04 tiles a frame at 60 fps); only a rare squeeze
  // between touching trunks moves a hero faster, and never by much.
  assert.ok(r.maxStep < 0.2, `a sideways jump of ${r.maxStep.toFixed(3)} tiles in one frame`);
  assert.ok(r.jumps / (r.frames * 4) < 0.002, `${r.jumps} frames slid over 0.06 tiles`);
  // Nobody gets held up behind a trunk: the walk carries on beside it.
  assert.ok(r.lag < 0.3, `a hero fell ${r.lag.toFixed(2)} tiles behind its spot`);
  // Direction changes of the sideways motion: weaving yes, frame-to-frame shaking no.
  const perSec = r.flips / (r.frames / 60) / 4;
  assert.ok(perSec < 2, `${perSec.toFixed(2)} sideways reversals per hero per second`);
});

test('Sidestep: back in formation on open ground after the wood', () => {
  const obs = wood(9, 1, -10, 20, -10, 20);   // the wood ends about 18 tiles in; walk on 22 more
  const r = walk(obs, Math.PI / 4, 40, 5);
  assert.ok(r.worst <= 1e-6);
  assert.ok(r.endOff < 0.02, `still ${r.endOff.toFixed(3)} tiles off formation on open ground`);
});

test('Sidestep: a trunk dead ahead of a hero is passed on one side, without touching it', () => {
  const sd = new Sidestep(), out: Pt[] = [];
  const trunk: Obstacle = { x: 6, y: 0, r: footprint('tree', 3) };
  let minD = Infinity, side = 0;
  for (let f = 0; f < 60 * 6; f++) {
    const x = f / 60 * 2.25;
    const base = [{ x, y: -1.3 }, { x, y: 0 }, { x, y: 1.3 }, { x, y: 2.6 }];
    sd.step(base, 1, 0, 0, 1, [trunk], 1 / 60, out);
    const d = Math.hypot(out[1].x - trunk.x, out[1].y - trunk.y);
    if (d < minD) { minD = d; side = Math.sign(out[1].y); }
  }
  assert.ok(minD >= trunk.r + HERO_R - 1e-6, `hero 1 came within ${minD.toFixed(3)} of the trunk centre`);
  assert.notEqual(side, 0);
  assert.ok(Math.abs(out[1].y) < 0.05, 'and is back on its line once past');
});

test('Sidestep: resting (no walk), a hero spawned in a trunk steps out and stays put', () => {
  const sd = new Sidestep(), out: Pt[] = [];
  const obs: Obstacle[] = [{ x: 0, y: 0, r: footprint('tree', 3) }, { x: 0.55, y: 0.1, r: footprint('tree', 2) }];
  const base = [{ x: 0, y: 0 }, { x: 0.4, y: 0 }, { x: -1.2, y: 0 }, { x: 1.4, y: 0 }];
  let last: Pt[] = [];
  for (let f = 0; f < 240; f++) {
    sd.step(base, 0, 1, 1, 0, obs, 1 / 60, out);
    for (const p of out) assert.ok(!inside(p, obs, 1e-6));
    if (f === 238) last = out.map(p => ({ ...p }));
  }
  out.forEach((p, i) => assert.ok(Math.hypot(p.x - last[i].x, p.y - last[i].y) < 1e-3, `hero ${i} still drifting at rest`));
});

test('Sidestep: footprints match the art (big trunks wider than saplings, grass not solid)', () => {
  assert.ok(footprint('tree', 3) > footprint('tree', 2) && footprint('tree', 2) > footprint('tree', 1));
  assert.ok(footprint('tree', 3) < 0.5, 'an old trunk is under a tile wide');
  assert.equal(footprint('soft'), 0);
});
