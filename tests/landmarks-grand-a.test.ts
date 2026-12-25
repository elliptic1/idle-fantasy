// Grand land landmarks (Todd 2026-12-24: "make all the landmarks castles towns bigger and better with more
// interesting details"): the ruined tower, stone arch, ancient tree, forest shrine, crystal spire and dwarven
// gate (landmark-parts-a.ts), laid out by the real engine on an open meadow and on a slope.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { landmarkSpec, type Archetype, type LandmarkSpec } from '../src/bigworld/landmarks';
import {
  C_GOLD, clearStructures, CODE_SOLID, codeAt, CYL, DOME, LM_EXT, structureOf, W_BARK, W_CRYSTAL, W_GLOW, W_GATE, W_GLOW, W_LEAF, W_WATER, type Elem, type RawTerrain, type Structure,
} from '../src/bigworld/structures';
import { fromFace } from '../src/bigworld/sphere';

const F = 1, I = 200000, J = 210000;
const MINE: Archetype[] = ['ruined-tower', 'stone-arch', 'ancient-tree', 'forest-shrine', 'crystal-spire', 'dwarven-gate'];
/** Usual look height of each kind (landmark3d.ts BASE_H), and how tall it used to stand at its usual size (tiles, measured before). */
const USUAL: Record<string, number> = { 'ruined-tower': 46, 'stone-arch': 34, 'ancient-tree': 50, 'forest-shrine': 30, 'crystal-spire': 46, 'dwarven-gate': 38 };
const OLD_TOP: Record<string, number> = { 'ruined-tower': 16.6, 'stone-arch': 9.9, 'ancient-tree': 12, 'forest-shrine': 6.4, 'crystal-spire': 11.8, 'dwarven-gate': 12.9 };

function lay(arch: Archetype, k: number, o: Partial<LandmarkSpec> = {}, slope = 0, name = 'The Quiet Place'): Structure {
  clearStructures();
  const look = { ...landmarkSpec(7, `grand:${k}`, name, 1), archetype: arch, h: USUAL[arch], variant: k % 4, ...o };
  const raw: RawTerrain = { tile: () => 0, alt: (_f, i) => 20 + (i - I) * slope, walkable: t => t === 0, keep: () => [], palette: () => 1 };
  return structureOf(7, { id: `t:${arch}:${k}`, kind: 'landmark', name, p: fromFace(F, I + 0.5, J + 0.5), look }, raw)!;
}
const near = (a: Elem, b: Elem) => Math.hypot(a.cx - b.cx, a.cy - b.cy) <= a.bound + b.bound + 0.25;

test('each kind stands well above its old height, inside its raster', () => {
  for (const a of MINE) {
    let sum = 0;
    for (let k = 0; k < 12; k++) {
      const s = lay(a, k, { wear: 0.2 });
      sum += s.top;
      assert.ok(s.elems.length >= 25 && s.elems.length <= 150, `${a} ${k}: ${s.elems.length} parts`);
      for (const e of s.elems) {
        assert.ok(Math.hypot(e.cx, e.cy) < LM_EXT, `${a} ${k}: a part ${Math.hypot(e.cx, e.cy).toFixed(1)} tiles out`);
        assert.ok(e.h > e.z0, `${a} ${k}: a part with its top (${e.h}) under its foot (${e.z0})`);
        if (e.z0 > 0) assert.ok(e.open, `${a} ${k}: a hanging part never blocks the walk`);
      }
    }
    assert.ok(sum / 12 >= OLD_TOP[a] * 1.35, `${a}: ${(sum / 12).toFixed(1)} tiles tall on average, was ${OLD_TOP[a]}`);
  }
});

test('nothing hangs in the air, but the shards round a crystal spire and the wisps', () => {
  for (const a of MINE) for (let k = 0; k < 16; k++) {
    const s = lay(a, k, {}, k % 2 ? 0.08 : 0), held = new Set(s.elems.filter(e => e.z0 <= 0)), rest = new Set(s.elems.filter(e => e.z0 > 0));
    const span = (e: Elem) => [e.base * 0.42 + e.z0, e.base * 0.42 + e.h + e.rh];
    for (let grew = true; grew;) {
      grew = false;
      for (const e of rest) for (const o of held) {
        const [a0, a1] = span(e), [b0, b1] = span(o);
        if (a0 > b1 + 0.3 || b0 > a1 + 0.3 || !near(e, o)) continue;
        held.add(e); rest.delete(e); grew = true; break;
      }
    }
    const loose = [...rest].filter(e => !(a === 'crystal-spire' && e.pat === W_CRYSTAL) && !(e.pat === W_GLOW && e.r < 0.2));
    assert.equal(loose.length, 0, `${a} ${k}: ${loose.length} parts touch nothing, one at ${loose[0]?.cx.toFixed(1)},${loose[0]?.cy.toFixed(1)} from ${loose[0]?.z0.toFixed(1)} to ${loose[0]?.h.toFixed(1)}`);
  }
});

test('landmarks of one kind differ in what they have, not only in size', () => {
  for (const a of MINE) {
    const kinds = new Set<string>();
    for (let k = 0; k < 16; k++) {
      const n: Record<string, number> = {};
      for (const e of lay(a, k).elems) { const m = `${e.pat}/${e.wall}/${e.roof}`; n[m] = 1; }
      kinds.add(Object.keys(n).sort().join(' '));
    }
    assert.ok(kinds.size >= 10, `${a}: ${kinds.size} different sets of parts in 16`);
  }
});

test('a name stays true', () => {
  for (let k = 0; k < 8; k++) {
    // A Sky Arch is whole however worn it is: its span is closed at the middle, and the way under it is open.
    const s = lay('stone-arch', k, { wear: 0.95 }, 0, 'The Sky Arch');
    assert.ok(s.elems.some(e => e.z0 > 4 && Math.hypot(e.cx, e.cy) < 0.6), 'the span meets over the road');
    assert.notEqual(codeAt(s, F, I, J), CODE_SOLID, 'walked under');
    const bell = lay('ruined-tower', k, {}, 0, "The Hermit's Bell");
    assert.ok(bell.elems.some(e => e.shape === CYL && e.roof === DOME && e.wall === C_GOLD && e.z0 > 8), 'a bell in the belfry');
    const willow = lay('ancient-tree', k, {}, 0, 'The Lone Willow');
    assert.ok(willow.elems.filter(e => e.pat === W_LEAF && e.shape !== CYL && e.z0 < 6).length >= 6, 'leaves hanging low');
    assert.ok(willow.elems.some(e => e.pat === W_BARK && e.z0 <= 0 && e.h > 8), 'a trunk');
    assert.ok(lay('forest-shrine', k, {}, 0, 'The Moon Well').elems.some(e => e.pat === W_WATER), 'water in the well');
    assert.ok(lay('dwarven-gate', k, {}, 0, "The Pilgrim's Gate").elems.some(e => e.pat === W_GATE), 'a gate');
    assert.ok(lay('crystal-spire', k, {}).elems.some(e => e.pat === W_CRYSTAL && e.h + e.rh > 14), 'a spire');
  }
});

test('fires and lanterns light them at night', () => {
  for (const a of MINE) {
    let lit = 0;
    for (let k = 0; k < 12; k++) if (lay(a, k).elems.some(e => e.pat === W_GLOW)) lit++;
    assert.ok(lit >= 5, `${a}: ${lit} of 12 have a light of their own`);
  }
});

test('no landmark stands on a camp: every camp near home is on walkable ground (Hearth Camp, seed 1337)', async () => {
  const { BLOCKED, terrain } = await import('../src/bigworld/gen');
  const { campsOf } = await import('../src/bigworld/camps');
  for (const seed of [3, 5, 7, 1337, 4242]) for (const c of campsOf(seed).slice(0, 8)) assert.ok(!BLOCKED[terrain(seed, c.p)], `seed ${seed}: ${c.name}`);
});
