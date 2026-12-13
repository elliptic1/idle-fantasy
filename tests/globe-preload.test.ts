import test from 'node:test';
import assert from 'node:assert/strict';
import { GlobeTerrain, levelFor } from '../src/bigworld/globe-terrain';
import { revealSize, revealZoom, Warmer, warmReveal, warmMapView, REVEAL_ZOOM_FROM, REVEAL_ZOOM_TO } from '../src/bigworld/globe-warm';
import { unprojectGlobe, type GlobeView } from '../src/bigworld/mapview';
import { faceCoords, faceOf, tileOf } from '../src/bigworld/sphere';
import { planet } from '../src/bigworld/gen';

const SEED = 1337;
const spawn = planet(SEED).spawn;
const UP = (() => { const d = spawn[2], r = [-d * spawn[0], -d * spawn[1], 1 - d * spawn[2]], m = Math.hypot(r[0], r[1], r[2]); return [r[0] / m, r[1] / m, r[2] / m] as [number, number, number]; })();
const base = (): GlobeView => ({ c: spawn, u: UP, zoom: REVEAL_ZOOM_FROM });
/** Misses: how many pixels of a view would have to fall back to a coarser cell (budget 0 = nothing computed). */
function misses(t: GlobeTerrain, v: GlobeView, lvl: number) {
  const old = t.budget; t.budget = 0;
  let miss = 0;
  for (let y = 0; y < v.h!; y++) for (let x = 0; x < v.w!; x++) {
    const p = unprojectGlobe(v, x + 0.5, y + 0.5);
    if (!p) continue;
    const face = faceOf(p), fc = faceCoords(p, face);
    if (t.at(face, fc.a, fc.b, lvl).k < lvl) miss++;
  }
  t.budget = old;
  return miss;
}

test('reveal size keeps about 150 px on the short side', () => {
  assert.deepEqual(revealSize(1), { w: 150, h: 150 });
  assert.deepEqual(revealSize(2), { w: 300, h: 150 });
  assert.deepEqual(revealSize(0.5), { w: 150, h: 300 });
  assert.ok(Math.abs(revealZoom(0) - REVEAL_ZOOM_FROM) < 1e-9);
  assert.ok(Math.abs(revealZoom(1) - REVEAL_ZOOM_TO) < 1e-9);
});

test('globe preload: after warming, no frame of the reveal falls back to a coarser cell', () => {
  const t = new GlobeTerrain(SEED);
  const w = new Warmer(t, () => warmReveal(t, base(), 0.46));   // a tall phone
  const before = misses(t, { ...base(), ...revealSize(0.46), zoom: revealZoom(0.3) }, levelFor(revealZoom(0.3)));
  assert.ok(before > 1000, 'cold: the globe would be coarse (' + before + ' pixels)');
  let calls = 0;
  while (!w.step(50)) calls++;
  assert.ok(calls >= 1, 'it works in slices, not one long block');
  const { w: bw, h: bh } = revealSize(0.46);
  for (let i = 0; i <= 20; i++) {
    const k = i / 20, zoom = revealZoom(k), lvl = levelFor(zoom);
    // Only a few pixels right on the limb (cells squashed to slivers) may still fall back to the coarser level.
    assert.ok(misses(t, { ...base(), w: bw, h: bh, zoom }, lvl) <= 40, 'k=' + k);
  }
  assert.ok(t.size < 2_000_000, 'stays under the cell cap: ' + t.size);
  t.dropFiner(2);
  assert.ok(t.size < 300_000, 'dropping the finest levels frees memory: ' + t.size);
});

test('globe preload: the Map first view', () => {
  const t = new GlobeTerrain(SEED);
  const shapes = [{ w: 180, h: 180 }, { w: 130, h: 290 }];
  const w = new Warmer(t, () => warmMapView(t, base(), shapes, 6));
  while (!w.step(50)) { /* slices */ }
  for (const s of shapes) assert.equal(misses(t, { ...base(), w: s.w, h: s.h, zoom: 6 }, levelFor(6)), 0);
  assert.ok(tileOf(spawn).face >= 0);
});

test('a Warmer restores the terrain budget and finishes when empty', () => {
  const t = new GlobeTerrain(SEED);
  const w = new Warmer(t, function* () { /* nothing to do */ });
  assert.equal(w.step(5), true);
  assert.equal(t.budget, 2500);
});
