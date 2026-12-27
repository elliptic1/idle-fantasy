// Todd (2026-12-12): "they do walk around trees and objects and sometimes the two people walk on either
// side of an object and then the sled strings or chains just go right through it." The sled crew (the
// pullers, their ropes and the sled) steers round trunks and rocks as one rigid unit (haul.ts): no rope
// segment, puller or the sled itself ever crosses a footprint, and it still moves smoothly.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { footprint, Sidestep, type Obstacle, type Pt } from '../src/bigworld/sidestep';
import { Drift } from '../src/bigworld/squad';
import { formation } from '../src/bigworld/view3d';
import { crossings, crewParts, HaulRig, PULL_HALF, SLED_BACK, sledTiles, type HaulPose } from '../src/bigworld/haul';

/** A seeded wood like the chart's (see sidestep.test.ts): candidates at density, none outranked by a neighbour. */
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

/** Frames the crew takes to form up from the heroes' own spots (a fight just ended); smoothness is judged after. */
const WARM = 120;
interface Stats { vis: number; side: number; sledFrames: number; frames: number; rope: number; sled: number; feet: number; maxStep: number; flips: number; jumps: number; modes: Set<number>; maxLat: number; worstPose: HaulPose | null }

/** Walk the party `dist` tiles heading `ang` through `obs` with the given pullers hauling `riders` KO'd heroes. */
function haulWalk(obs: Obstacle[], ang: number, dist: number, pullers: number[], riders = 1, seed = 7, speed = 2.25, independent = false): Stats {
  const fx = Math.cos(ang), fy = Math.sin(ang), rx = -fy, ry = fx, dt = 1 / 60;
  const sd = new Sidestep(), rig = new HaulRig(), drift = new Drift(seed), spots: { lat: number; fwd: number }[] = [];
  const base: Pt[] = [0, 1, 2, 3].map(() => ({ x: 0, y: 0 })), out: Pt[] = [];
  const pose: HaulPose = { pullers: [], front: { x: 0, y: 0 }, tail: { x: 0, y: 0 } };
  const st: Stats = { vis: 0, side: 0, sledFrames: 0, frames: 0, rope: 0, sled: 0, feet: 0, maxStep: 0, flips: 0, jumps: 0, modes: new Set(), maxLat: 0, worstPose: null };
  let cx = 2, cy = 2, t = 0, prevLat = NaN, prevV = 0;
  const frames = Math.round(dist / speed / dt);
  for (let f = 0; f < frames; f++) {
    t += dt; cx += fx * speed * dt; cy += fy * speed * dt;
    formation(t, 1, 0, spots);
    drift.apply(spots, dt, true, 1);
    for (let i = 0; i < 4; i++) { base[i].x = cx + fx * spots[i].fwd + rx * spots[i].lat; base[i].y = cy + fy * spots[i].fwd + ry * spots[i].lat; }
    const near = obs.filter(q => Math.abs(q.x - cx) < 6 && Math.abs(q.y - cy) < 6);
    sd.step(base, fx, fy, rx, ry, near, dt, out);
    if (independent) {
      // The old way: each puller on its own; the sled just behind the pair's middle.
      const [a, b] = pullers.map(i => out[i]);
      const front = { x: (a.x + b.x) / 2 - fx * SLED_BACK, y: (a.y + b.y) / 2 - fy * SLED_BACK };
      const tail = { x: front.x - fx * sledTiles(riders), y: front.y - fy * sledTiles(riders) };
      const c = crossings({ pullers: [a, b], front, tail }, near);
      st.rope += c.rope; st.sled += c.sled; st.feet += c.feet; st.frames++;
      continue;
    }
    rig.step(pullers.map(i => base[i]), pullers.map(i => out[i]), fx, fy, rx, ry, near, dt, riders, pose);
    const c = crossings(pose, near);
    st.rope += c.rope; st.sled += c.sled; st.feet += c.feet; st.frames++; if (c.sled) st.sledFrames++;
    if (c.rope + c.sled + c.feet > 0 && !st.worstPose) st.worstPose = JSON.parse(JSON.stringify(pose));
    st.modes.add(rig.mode);
    st.maxLat = Math.max(st.maxLat, Math.abs(rig.lat));
    if (f > WARM) {
      const v = rig.lat - prevLat;
      // A slide that shows: leaning more than 15 degrees off the walk. Reversals of those read as the crew swerving back and forth.
      const vis = Math.abs(v) / dt > Math.tan(15 * Math.PI / 180) * speed ? Math.sign(v) : 0;
      if (vis) { if (st.side && vis !== st.side) st.vis++; st.side = vis; }
      st.maxStep = Math.max(st.maxStep, Math.abs(v));
      if (Math.abs(v) > 0.06) st.jumps++;
      if (Math.abs(v) > 1e-3 && Math.abs(prevV) > 1e-3 && Math.sign(v) !== Math.sign(prevV)) st.flips++;
      if (Math.abs(v) > 1e-3) prevV = v;
    }
    prevLat = rig.lat;
  }
  return st;
}

test('Haul: a trunk dead ahead between the two pullers: ropes, pullers and sled all pass it on one side', () => {
  for (const r of [footprint('tree', 3), footprint('tree', 1), footprint('rock')]) {
    for (const ang of [0, 0.7, 2.2]) {
      // The trunk sits on the crew's own centre line, 6 tiles on.
      const tree: Obstacle = { x: 2 + Math.cos(ang) * 6, y: 2 + Math.sin(ang) * 6, r };
      const s = haulWalk([tree], ang, 14, [2, 3]);
      assert.equal(s.rope + s.sled + s.feet, 0, 'r=' + r + ' ang=' + ang + ': ' + s.rope + ' rope / ' + s.sled + ' sled / ' + s.feet + ' feet frames inside the trunk');
    }
  }
});

test('Haul: the old way (each puller on its own) did cross a trunk between them, which is what this guards', () => {
  const tree: Obstacle = { x: 8, y: 2, r: footprint('tree', 3) };
  // Pullers 0 and 3 are the outer pair either side of the middle: the trunk on the centre line passes between them.
  const old = haulWalk([tree], 0, 14, [0, 3], 1, 7, 2.25, true);
  assert.ok(old.rope + old.sled > 0, 'independent pullers should clip a trunk on their centre line');
  const now = haulWalk([tree], 0, 14, [0, 3]);
  assert.equal(now.rope + now.sled + now.feet, 0);
});

test('Haul: through dense wood, no rope or puller ever crosses a trunk or rock (and the sled almost never)', () => {
  let frames = 0, sledFrames = 0;
  for (const density of [0.3, 0.6]) for (const seed of [1, 2, 3, 4, 5, 6]) for (const ang of [0, 0.5, Math.PI / 4, 1.2, 2.6]) {
    const obs = wood(seed * 101, density, -10, 90, -10, 90);
    for (const riders of [1, 3]) {
      const s = haulWalk(obs, ang, 50, [2, 3], riders, seed);
      assert.equal(s.rope, 0, 'density ' + density + ' seed ' + seed + ' ang ' + ang + ' riders ' + riders + ': a rope went through a footprint in ' + s.rope + ' obstacle-frames');
      assert.equal(s.feet, 0, 'a puller stood inside a footprint');
      frames += s.frames; sledFrames += s.sledFrames;
    }
  }
  // The sled's body is the one part that may give way: only in a thicket it is wider than (its centre line through a trunk).
  assert.ok(sledFrames / frames < 0.03, 'the sled ran through a trunk in ' + (100 * sledFrames / frames).toFixed(1) + '% of frames');
});

test('Haul: one lone puller steers its sled round trunks too', () => {
  const tree: Obstacle = { x: 8, y: 2, r: footprint('tree', 3) };
  const s = haulWalk([tree], 0, 14, [3]);
  assert.equal(s.rope + s.sled + s.feet, 0);
  let frames = 0, sledFrames = 0;
  for (const seed of [1, 2, 3]) {
    const w = haulWalk(wood(seed * 77, 0.5, -10, 90, -10, 90), 0.6, 50, [3], 2, seed);
    assert.equal(w.rope + w.feet, 0, 'seed ' + seed);
    frames += w.frames; sledFrames += w.sledFrames;
  }
  assert.ok(sledFrames / frames < 0.03);
});

test('Haul: in a tight gap the crew narrows (and widens again on open ground); the lane moves smoothly', () => {
  // A row of trunks across the walk with gaps too narrow for two abreast pullers (but wide enough for one file).
  const row: Obstacle[] = [];
  for (let k = -6; k <= 6; k++) row.push({ x: 8, y: 2 + k * 1.55, r: footprint('tree', 3) });
  const s = haulWalk(row, 0, 22, [2, 3]);
  assert.equal(s.rope + s.sled + s.feet, 0, 'through the row');
  assert.ok(s.modes.has(2) || s.modes.has(1), 'the crew narrowed for the gap');
  assert.ok(s.maxStep < 0.1, 'lane jumped ' + s.maxStep + ' tiles in a frame');
  const open = haulWalk([], 0, 10, [2, 3]);
  assert.deepEqual([...open.modes], [0], 'open ground: full width, abreast');
  assert.ok(open.maxLat < 0.05, 'open ground: no lane change');
});

test('Haul: smooth in dense wood (no snapping, no flip-flop of the lane)', () => {
  let frames = 0, jumps = 0, vis = 0, maxStep = 0;
  for (const seed of [1, 2, 3, 4]) for (const ang of [0, 0.7, 2.6]) {
    // 0.4 is a thick wood (the chart's groves, not its open country): a stress test for the lane.
    const s = haulWalk(wood(seed * 101, 0.4, -10, 90, -10, 90), ang, 50, [2, 3], 1, seed);
    frames += s.frames; jumps += s.jumps; vis += s.vis; maxStep = Math.max(maxStep, s.maxStep);
  }
  // Only a true squeeze (two trunks closer than the crew is wide) moves the crew faster than a sidestep.
  assert.ok(maxStep < 1, 'a lane jump of ' + maxStep.toFixed(3) + ' tiles in one frame');
  assert.ok(jumps / frames < 0.008, jumps + ' of ' + frames + ' frames moved the lane fast');
  assert.ok(vis / (frames / 60) < 0.9, (vis / (frames / 60)).toFixed(2) + ' visible swerves back and forth a second');
  // Open ground: not a twitch.
  const open = haulWalk([], 0.3, 20, [2, 3]);
  assert.ok(open.maxStep < 1e-3 && open.jumps === 0, 'open ground: the lane is still');
});

test('Haul: the shape keeps its form (pullers abreast at the crew width, sled centred behind them)', () => {
  const rig = new HaulRig(), pose: HaulPose = { pullers: [], front: { x: 0, y: 0 }, tail: { x: 0, y: 0 } };
  const base = [{ x: 5, y: -1.9 }, { x: 5, y: 1.9 }];
  for (let f = 0; f < 200; f++) rig.step(base, base, 1, 0, 0, 1, [], 1 / 60, 2, pose);
  const [a, b] = pose.pullers;
  assert.ok(Math.abs(Math.abs(a.y - b.y) - 2 * PULL_HALF) < 0.02, 'pullers draw together to the crew width');
  assert.ok(Math.abs(pose.front.y - (a.y + b.y) / 2) < 1e-6, 'sled front on the centre line');
  assert.ok(pose.front.x < Math.min(a.x, b.x) && pose.tail.x < pose.front.x, 'sled trails behind');
  assert.ok(crewParts([-PULL_HALF, PULL_HALF], [0, 0], 1).length > 6);
});

test('Haul: beside a landmark\'s wide wall the crew stays by the party, never thrown round to its far side (Todd 2026-12-27)', () => {
  // A solid block 14 tiles wide and 8 deep; the party walks along it, turning on the spot now and then.
  const wall: Obstacle[] = [];
  for (let y = 0; y < 8; y++) for (let x = -7; x <= 7; x++) wall.push({ x, y, r: 0.62 });
  const rig = new HaulRig(), dt = 1 / 30;
  let far = 0;
  for (let f = 0; f < 900; f++) {
    const c = { x: Math.sin(f * 0.01) * 4, y: -0.9 + 0.5 * Math.sin(f * 0.037) }, a = f * 0.05, fx = Math.cos(a), fy = Math.sin(a), rx = -fy, ry = fx;
    const base = [-0.5, 0.5].map(l => ({ x: c.x + rx * l, y: c.y + ry * l }));
    const near = wall.filter(q => Math.abs(q.x - c.x) < 4 && Math.abs(q.y - c.y) < 4);
    const pose = rig.step(base, base, fx, fy, rx, ry, near, dt, 2);
    for (const p of pose.pullers) far = Math.max(far, Math.hypot(p.x - c.x, p.y - c.y));
  }
  assert.ok(far < 2.5, `pullers up to ${far.toFixed(1)} tiles off the party`);
});
