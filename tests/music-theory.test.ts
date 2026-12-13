import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  MODES, key, scalePcs, parseRoman, parallelPerfects, voiceChord, bassNote, pivotChords, noteToMidi, midiToName, stepToMidi,
} from '../src/music/theory.ts';
import { hero, HERO_STEPS, HERO_RHYTHM, tokenSteps } from '../src/music/leitmotif.ts';
import { parseLine } from '../src/music/compose.ts';

const pcs = (sym: string, k = key('C', 'ionian')) => parseRoman(sym, k).pcs;

test('modes have the right interval patterns', () => {
  assert.deepEqual(scalePcs(key('F', 'lydian')), [5, 7, 9, 11, 0, 2, 4]);
  assert.deepEqual(scalePcs(key('D', 'dorian')), [2, 4, 5, 7, 9, 11, 0]);
  assert.deepEqual(scalePcs(key('E', 'phrygianDominant')), [4, 5, 8, 9, 11, 0, 2]);
  assert.deepEqual(scalePcs(key('C', 'octatonic')), [0, 1, 3, 4, 6, 7, 9, 10]);
  for (const [name, s] of Object.entries(MODES)) {
    assert.equal(s[0], 0, name);
    for (let i = 1; i < s.length; i++) assert.ok(s[i] > s[i - 1] && s[i] < 12, name);
  }
});

test('note names round-trip', () => {
  assert.equal(noteToMidi('C4'), 60);
  assert.equal(noteToMidi('A4'), 69);
  assert.equal(midiToName(61), 'C#4');
  assert.equal(stepToMidi(key('D', 'ionian'), 4, 4), noteToMidi('A4'));
  assert.equal(stepToMidi(key('D', 'ionian'), -1, 4), noteToMidi('C#4'));
});

test('roman numerals: diatonic, sevenths, secondary, borrowed, Neapolitan, augmented sixths', () => {
  assert.deepEqual(pcs('I'), [0, 4, 7]);
  assert.deepEqual(pcs('ii7'), [2, 5, 9, 0]);
  assert.deepEqual(pcs('V7'), [7, 11, 2, 5]);
  assert.deepEqual(pcs('viiø7'), [11, 2, 5, 9]);
  assert.deepEqual(pcs('vii°7', key('A', 'harmonicMinor')), [8, 11, 2, 5]);
  assert.deepEqual(pcs('Imaj7'), [0, 4, 7, 11]);
  assert.deepEqual(pcs('Vsus4'), [7, 0, 2]);
  const vv = parseRoman('V/V', key('C', 'ionian'));
  assert.deepEqual(vv.pcs, [2, 6, 9]);
  assert.ok(vv.tags.includes('secondary'));
  assert.deepEqual(pcs('V7/ii'), [9, 1, 4, 7]);
  const bVI = parseRoman('bVI', key('C', 'ionian'));
  assert.deepEqual(bVI.pcs, [8, 0, 3]);
  assert.ok(bVI.tags.includes('borrowed'));
  assert.ok(parseRoman('iv', key('C', 'ionian')).tags.includes('borrowed'));
  assert.ok(!parseRoman('IV', key('C', 'ionian')).tags.includes('borrowed'));
  const n6 = parseRoman('N6', key('C', 'harmonicMinor'));
  assert.deepEqual(n6.pcs, [1, 5, 8]);
  assert.equal(n6.bass, 5);
  assert.deepEqual(parseRoman('Ger6', key('C', 'harmonicMinor')).pcs, [8, 0, 3, 6]);
  assert.deepEqual(parseRoman('It6', key('C', 'harmonicMinor')).pcs, [8, 0, 6]);
  assert.deepEqual(parseRoman('Fr6', key('C', 'harmonicMinor')).pcs, [8, 0, 2, 6]);
  assert.equal(parseRoman('I^1', key('C', 'ionian')).bass, 4);
  // Lydian II is diatonic (the mode's colour chord).
  assert.ok(!parseRoman('II', key('F', 'lydian')).tags.includes('borrowed'));
  assert.ok(parseRoman('bVI', key('C', 'ionian')).tags.includes('chromaticMediant'));
  assert.throws(() => parseRoman('VIII', key('C', 'ionian')));
});

test('parallel fifths/octaves detection', () => {
  // C-G → D-A: parallel fifths.
  assert.equal(parallelPerfects([48, 55], [50, 57]).length, 1);
  // Contrary motion into a fifth is fine.
  assert.equal(parallelPerfects([48, 57], [50, 57]).length, 0);
  // Octaves moving in similar motion.
  assert.equal(parallelPerfects([48, 60], [53, 65]).length, 1);
  // Repeated chord: no motion, no parallels.
  assert.equal(parallelPerfects([48, 55], [48, 55]).length, 0);
});

test('voiceChord leads smoothly and avoids parallels against the bass', () => {
  const k = key('C', 'ionian');
  const prog = ['I', 'IV', 'V7', 'I', 'vi', 'ii7', 'V7/V', 'V', 'I'].map(s => parseRoman(s, k));
  let prev: number[] | null = null;
  let prevBass: number | null = null;
  let motion = 0;
  for (const c of prog) {
    const b = bassNote(c.bass, 36, 52, prevBass);
    const v = voiceChord(c, 3, 55, 74, b, prev, prevBass);
    assert.equal(v.length, 3);
    for (const m of v) assert.ok(c.pcs.includes(m % 12), `${c.symbol} voice ${m}`);
    assert.ok(v.includes(v.find(m => m % 12 === c.pcs[1])!), `${c.symbol} has its third`);
    if (prev && prevBass !== null) {
      assert.deepEqual(parallelPerfects([prevBass, ...prev], [b, ...v]), [], `${c.symbol}`);
      motion += v.reduce((a, m, i) => a + Math.abs(m - prev![i]), 0);
    }
    prev = v;
    prevBass = b;
  }
  assert.ok(motion / (prog.length - 1) <= 7, `average upper-voice motion ${motion / (prog.length - 1)}`);
});

test('pivot chords are diatonic to both keys', () => {
  const p = pivotChords(key('C', 'ionian'), key('G', 'ionian'));
  assert.ok(p.length >= 3);
  const both = new Set([...scalePcs(key('C', 'ionian'))].filter(x => scalePcs(key('G', 'ionian')).includes(x)));
  for (const c of p) for (const x of c.pcs) assert.ok(both.has(x));
});

test('leitmotif and its transformations', () => {
  assert.equal(hero(), '1:2 5:2 4:1 3:1 4:2 5:3 6:1 5:2 r:2');
  assert.equal(tokenSteps(hero()), 16);
  assert.equal(tokenSteps(hero({ unit: 2 })), 32); // augmentation
  assert.equal(hero({ invert: true }), "1:2 4,:2 5,:1 6,:1 5,:2 4,:3 3,:1 4,:2 r:2");
  assert.equal(hero({ retro: true, tail: 0 }), '5:2 6:1 5:3 4:2 3:1 4:1 5:2 1:2');
  assert.equal(hero({ take: 2, tail: 0 }), '1:2 5:2');
  assert.equal(hero({ chroma: { 1: -1 }, take: 2, tail: 0 }), '1:2 b5:2'); // tritone variant
  assert.equal(hero({ start: 4, take: 3, tail: 0 }), "5:2 2':2 1':1");
  assert.equal(hero({ scaleLen: 6, take: 3, tail: 0 }), "1:2 5:2 4:1");
  assert.equal(HERO_STEPS.length, HERO_RHYTHM.length);
});

test('degree-token parser validates bars', () => {
  const n = parseLine('1:4 3:4 | 5:8', 7, 8, 't');
  assert.equal(n.length, 3);
  assert.equal(n[2].step, 4);
  assert.throws(() => parseLine('1:4 3:3 | 5:8', 7, 8, 't'), /bar 1/);
  assert.throws(() => parseLine('9:8', 7, 8, 't'), /degree/);
  assert.equal(parseLine("5':2 b3,:2 -:4", 7, 8, 't')[1].d, 6);
});
