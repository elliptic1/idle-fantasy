// Monster forms (monsters/forms.ts): ten times the monsters to meet, each a real change of look.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Pix, ramp } from '../src/pix';
import { drawTraits } from '../src/monsters/traits';
import { FORMS, FORM_CHANCE, formName, formsOf, formTrait, monsterCount, pickForm } from '../src/monsters/forms';
import { HOME, SPECIES, speciesById, type SpawnCtx } from '../src/monsters/species';
import { lookOf, memberOf, wildSpecies } from '../src/monsters/spawn';

test('forms: 1000% more monsters to meet, every name its own', () => {
  assert.ok(monsterCount() >= SPECIES.length * 11, `${monsterCount()} monsters from ${SPECIES.length} species`);
  const names = SPECIES.flatMap(s => [s.name, ...formsOf(s).map(f => formName(s, f))]);
  assert.equal(new Set(names).size, names.length);
});

test('forms: only locals have them, never their own trait again, and each land keeps its theme', () => {
  for (const s of SPECIES) {
    const fs = formsOf(s);
    if (s.rank !== 'local' || s.special) { assert.equal(fs.length, 0, s.id); continue; }
    assert.ok(fs.length >= 8, `${s.id} has ${fs.length} forms`);
    for (const f of fs) assert.notEqual(f.trait, s.trait, `${s.id} ${f.id}`);
  }
  assert.ok(!formsOf(speciesById('ash-imp')!).some(f => f.id === 'frosted'));
  assert.ok(!formsOf(speciesById('glacier-golem')!).some(f => f.id === 'blazing'));
  assert.ok(!formsOf(speciesById('shadow-wolf')!).some(f => f.id === 'finned'));
});

test('forms: a form draws over the species\' own trait and changes the sprite', () => {
  const draw = (key: string) => {
    const b = new Pix(40, 40, 20, 36, 1);
    b.ell(0, -8, 10, 7, b.mat(ramp(120, 0.6, 0.5)));
    let n = 0;
    drawTraits(b, key, 120, 300, 1.5, () => (n = (n * 9301 + 49297) % 233280) / 233280, b.mat(ramp(40, 0.9, 0.5)));
    return b.data.join();
  };
  const seen = new Set([draw('spikes')]);
  for (const f of FORMS) if (f.trait !== 'spikes') {
    const d = draw(`spikes+${f.trait}:${f.hue2 ?? 160}`);
    assert.ok(!seen.has(d), `${f.id} looks like another`);
    seen.add(d);
    assert.notEqual(draw(`+${f.trait}:${f.hue2 ?? 160}`), draw(''), `${f.id} alone drew nothing`);
  }
});

test('forms: about half of wild monsters and group members come in a form; gentle first fights, rares and bosses stay plain', () => {
  const ctx: SpawnCtx = { night: false, sea: false, near: {}, alt: 0 };
  let formed = 0, total = 0;
  const met = new Set<string>();
  for (let roll = 1; roll <= 4000; roll++) {
    const w = wildSpecies(HOME.Briarwood, { kind: 'biome' }, 0.5, roll * 7919, roll, 1, ctx);
    total++;
    if (w.form) { formed++; met.add(w.name); assert.equal(w.look.trait2, formTrait(w.species, w.form)); assert.equal(w.look.species, w.species.id); }
    else assert.equal(w.look.trait2, undefined);
    assert.equal(wildSpecies(HOME.Briarwood, { kind: 'biome' }, 0.5, roll * 7919, roll, 1).form, undefined);
    assert.equal(wildSpecies(HOME.Briarwood, { kind: 'biome' }, 0, roll * 7919, roll, 1, ctx).look.trait2, undefined);   // the rare
  }
  assert.ok(Math.abs(formed / total - FORM_CHANCE) < 0.05, `${formed}/${total}`);
  assert.ok(met.size >= 40, `${met.size} different formed monsters in one land`);
  const members = Array.from({ length: 400 }, (_, i) => memberOf(HOME.Dunes, i * 2654435761 >>> 0, i)!);
  assert.ok(members.some(m => m.look.trait2) && members.some(m => !m.look.trait2));
  const s = speciesById('thorn-beetle')!;
  assert.equal(pickForm(s, 0.99), undefined);
  const frosted = FORMS.find(f => f.id === 'frosted')!;
  assert.equal(lookOf(s, 1, 1, frosted).hue, 200);
  assert.equal(lookOf(s, 1).hue, s.hue);
});
