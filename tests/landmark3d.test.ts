// 3D landmarks (Todd 2026-12-20: "I want each landmark to be 3D and to be generated somehow so that it's
// unique"): every archetype builds a monument with the structure engine; the same landmark always builds the
// same way, two landmarks of one kind differ, and parts hanging over open ground never block the walk.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildLandmark, type LmKit } from '../src/bigworld/landmark3d';
import { ARCHETYPES, landmarkSpec, type Archetype } from '../src/bigworld/landmarks';
import type { Elem } from '../src/bigworld/structures';

function build(arch: Archetype, id: string) {
  const s = { ...landmarkSpec(7, id, 'The Old Stone', 0), archetype: arch };
  const out: Elem[] = [];
  const mk = (o: object) => ({ z0: 0, open: false, base: 0, ...o }) as unknown as Elem;
  const k: LmKit = {
    box: (cx, cy, ax, ay, hl, hw, h, roof, rh, wall, roofc, pat, side = 0) => mk({ shape: 'box', cx, cy, ax, ay, hl, hw, h, roof, rh, wall, roofc, pat, side }),
    cyl: (cx, cy, r, h, roof, rh, wall, roofc, pat) => mk({ shape: 'cyl', cx, cy, r, h, roof, rh, wall, roofc, pat }),
    core: e => { out.push(e); },
    decor: e => { out.push(e); return true; },
    street: () => {}, clear: () => {}, walkable: () => true,
  };
  buildLandmark(k, s);
  return out;
}
const key = (es: Elem[]) => JSON.stringify(es.map(e => [e.cx, e.cy, e.h, e.z0].map(v => +(v as number).toFixed(3))));

test('every landmark archetype builds a 3D monument, the same way each time', () => {
  for (const a of ARCHETYPES) {
    const es = build(a, 'lm:1:2:3');
    assert.ok(es.length >= 3, `${a}: ${es.length} parts`);
    assert.ok(es.every(e => Number.isFinite(e.cx) && Number.isFinite(e.cy) && e.h > 0), `${a}: finite parts`);
    assert.equal(key(es), key(build(a, 'lm:1:2:3')), `${a}: deterministic`);
    for (const e of es) if (e.z0 > 0) assert.ok(e.open, `${a}: a part hanging over open ground does not block the walk`);
  }
});

test('two landmarks of one kind are not alike', () => {
  for (const a of ARCHETYPES) {
    const keys = new Set(['lm:1:2:3', 'lm:4:9:1', 'lm:2:30:7', 'lm:5:11:12'].map(id => key(build(a, id))));
    assert.ok(keys.size >= 3, `${a}: only ${keys.size} different layouts of 4`);
  }
});
