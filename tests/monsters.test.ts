// t416u: region-exclusive monster rosters, spawn tables, rares and their trait art.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { REGIONS } from '../src/content';
import { ARCHETYPES } from '../src/art';
import { bossOf, everydayOf, HOME, HOME_COUNT, HOMES, localsOf, RARE_CHANCE, raresOf, spawnSpecies, SPECIES, speciesById, speciesOf, homeFamilies, type Trait } from '../src/monsters/species';
import { guardianLook, lookOf, memberOf, spawnHome, wildSpecies } from '../src/monsters/spawn';
import { drawTrait } from '../src/monsters/traits';
import { rosterTypes } from '../src/quests/generate';
import { Pix, ramp } from '../src/pix';

const rolls = function* (n: number) { for (let i = 0; i < n; i++) yield [((i * 7919) % 10007) / 10007, ((i * 104729 + 13) % 10009) / 10009] as const; };

test('rosters: every biome has 3-5 classic locals of its own, one rare and a named boss', () => {
  for (let h = 0; h < REGIONS.length; h++) {
    // The classic family-bodied locals (the variety pass adds body-plan species on top: monster-variety.test.ts).
    const locals = localsOf(h).filter(s => !s.body);
    assert.ok(locals.length >= 3 && locals.length <= 5, `${HOMES[h].name}: ${locals.length} locals`);
    assert.equal(raresOf(h).length, 1, `${HOMES[h].name} rare`);
    assert.equal(bossOf(h)?.name, REGIONS[h].bossName, `${HOMES[h].name} boss`);
    assert.equal(bossOf(h)?.family, REGIONS[h].boss);
    // One species per family, all from the biome's content.ts roster (quests ask for these).
    const fams = locals.map(s => s.family);
    assert.equal(new Set(fams).size, fams.length);
    for (const f of fams) assert.ok(REGIONS[h].roster.includes(f), `${HOMES[h].name} family ${ARCHETYPES[f]}`);
    assert.deepEqual(rosterTypes(h), homeFamilies(h).map(f => ARCHETYPES[f]));
    for (const f of REGIONS[h].roster.filter(f => locals.some(s => s.family === f))) assert.ok(homeFamilies(h).includes(f));
  }
  assert.ok(bossOf(HOME.Sea) && bossOf(HOME.Isle));
  assert.equal(localsOf(HOME.Isle).length, 4, 'the isle: four monsters found nowhere else');
});

test('rosters: no species lives in two places; ids and names are unique; looks are distinct, not recolours', () => {
  const ids = new Set(SPECIES.map(s => s.id)), names = new Set(SPECIES.map(s => s.name));
  assert.equal(ids.size, SPECIES.length);
  assert.equal(names.size, SPECIES.length);
  for (const s of SPECIES) assert.ok(s.home >= 0 && s.home < HOME_COUNT && speciesById(s.id) === s);
  const looks = SPECIES.filter(s => !s.special).map(s => `${s.body ?? s.family}|${Math.round(s.hue / 10)}|${s.trait ?? ''}`);
  assert.equal(new Set(looks).size, looks.length, 'two species share a body, palette and trait');
  // Species drawn with the same body differ by trait or by a clearly different hue.
  for (const a of SPECIES) for (const b of SPECIES) {
    if (a === b || (a.body ?? a.family) !== (b.body ?? b.family) || a.special || b.special) continue;
    const dh = Math.abs(((a.hue - b.hue + 540) % 360) - 180);
    assert.ok(a.trait !== b.trait || dh >= 30, `${a.name} vs ${b.name}`);
  }
});

test('spawn tables: each home only yields its own roster plus its rares, rares about 2% of fights', () => {
  for (let h = 0; h < HOME_COUNT; h++) {
    const own = new Set(speciesOf(h).filter(s => s.rank !== 'boss').map(s => s.id));
    let rare = 0, n = 0;
    const got = new Set<string>();
    for (const [a, b] of rolls(20000)) {
      const s = spawnSpecies(h, a, b);
      assert.ok(own.has(s.id), `${HOMES[h].name} spawned ${s.name} (${HOMES[s.home].name})`);
      assert.equal(s.home, h);
      got.add(s.id);
      n++; if (s.rank === 'rare') rare++;
    }
    // Without a spawn context only the everyday locals come (the rule-bound ones need one: monster-variety.test.ts).
    for (const s of everydayOf(h)) assert.ok(got.has(s.id), `${HOMES[h].name}: ${s.name} never spawns`);
    for (const s of localsOf(h).filter(x => !everydayOf(h).includes(x))) assert.ok(!got.has(s.id), `${HOMES[h].name}: ${s.name} spawned without its conditions`);
    if (raresOf(h).length) assert.ok(Math.abs(rare / n - RARE_CHANCE) < 0.006, `${HOMES[h].name} rare share ${rare / n}`);
    else assert.equal(rare, 0);
  }
});

test('spawn: the terrain picks the home; fauna and elders map to the Highlands / Riverbanks species', () => {
  assert.equal(spawnHome(3, false, false, { kind: 'biome' }), 3);
  assert.equal(spawnHome(3, true, false, { kind: 'biome' }), HOME.Sea);
  assert.equal(spawnHome(3, true, true, { kind: 'biome' }), HOME.Isle);
  const harpy = { kind: 'mountain' as const, species: { name: 'Harpy', archetype: 5, hue: 30, min: 0.3 } };
  assert.equal(spawnHome(3, false, false, harpy), HOME.Highlands);
  const w = wildSpecies(HOME.Highlands, harpy, 0.5, 3, 9, 1);
  assert.equal(w.species.name, 'Harpy');
  assert.equal(w.look.archetype, 5);
  const elder = wildSpecies(HOME.Highlands, { kind: 'elder', species: { name: 'Frost Titan', archetype: 9, hue: 190, min: 0.65 } }, 0.5, 3, 9, 1);
  assert.ok(elder.rare && elder.look.shiny && elder.look.size === 2 && elder.name === 'Frost Titan');
  const r = wildSpecies(0, { kind: 'biome' }, 0.001, 5, 9, 1);
  assert.equal(r.species.id, 'golden-jelly');
  assert.ok(r.rare && r.look.shiny);
  const great = wildSpecies(0, { kind: 'biome' }, 0.9, 0, 9, 2);
  // Hashed rolls cover every everyday local of a land (the variety pass picks over the whole roll).
  for (let h = 0; h < REGIONS.length; h++) {
    const got = new Set<string>();
    for (let k = 0; k < 400; k++) got.add(wildSpecies(h, { kind: 'biome' }, 0.9, Math.imul(k + 1, 2654435761) >>> 0, 9, 1).species.id);
    for (const s of everydayOf(h)) assert.ok(got.has(s.id), `${HOMES[h].name}: ${s.name}`);
  }
  assert.ok(great.name.startsWith('Great ') && !great.look.shiny);
  // Group members are the home's locals, never a rare or a hand-drawn sea monster.
  for (let h = 0; h < HOME_COUNT; h++) for (let r2 = 0; r2 < 200; r2++) {
    const m = memberOf(h, r2 * 37, r2);
    assert.ok(m && speciesById(m.look.species)!.home === h && !m.look.shiny && !m.look.special && !speciesById(m.look.species)!.rule?.solo);
  }
  // Lair bosses: the home's boss species (kill quests still read the family).
  const g = guardianLook(4, 7, false)!;
  assert.equal(ARCHETYPES[g.archetype], 'Golem');
  assert.equal(g.size, 3);
  assert.equal(guardianLook(HOME.Sea, 3, true)!.special, 'kraken');
  assert.deepEqual(lookOf(speciesById('shadow-wolf')!, 1).archetype, 3);
});

test('traits: every trait draws on a body without throwing and changes the sprite', () => {
  const traits: Trait[] = ['horns', 'crown', 'spikes', 'leaf', 'flame', 'frost', 'crystal', 'eyes', 'shell', 'stars', 'wings', 'fins', 'moss', 'bubbles', 'rocks', 'glow', 'petals', 'spots', 'coral', 'mask'];
  for (const t of traits) for (const k of [1, 2.8]) {
    const b = new Pix(Math.ceil(40 * k), Math.ceil(40 * k), Math.floor(20 * k), Math.floor(36 * k), k);
    b.ell(0, -8, 10, 7, b.mat(ramp(120, 0.6, 0.5)));
    const before = b.data.slice();
    let n = 0;
    const r = () => (n = (n * 9301 + 49297) % 233280) / 233280;
    drawTrait(b, t, 120, 300, 1.5, r, b.mat(ramp(40, 0.9, 0.5)));
    assert.ok(b.data.some((v, i) => v !== before[i]), `${t} drew nothing`);
  }
});
