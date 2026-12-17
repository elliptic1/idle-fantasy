// Day / night / battle versions of each region's tune (src/music/variants.ts): every region compiles
// in all three, night is slower and never brighter, battle is faster, and all three are the same tune
// (same form, same melody rhythm, same melodic contour).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compileTheme } from '../src/music/compose.ts';
import { THEMES } from '../src/music/themes/index.ts';
import { REGION_IDS, variantId, brightness, remapChords, remapLine, splitVariant, baseTheme } from '../src/music/variants.ts';
import { BIOME_THEMES } from '../src/music/director.ts';
import { parseRoman, pcOf, type ModeName } from '../src/music/theory.ts';
import type { Score } from '../src/music/types.ts';

const modeOf = (key: string) => key.split(' ')[1] as ModeName;
const leadCh = (id: Parameters<typeof variantId>[0], kind?: 'night' | 'battle') => {
  const def = THEMES[kind ? variantId(id, kind) : id];
  return def.channels.findIndex(c => c.role === 'lead');
};
const leadNotes = (s: Score, ch: number) => s.events.filter(e => e.ch === ch && 'midi' in e) as Array<{ t: number; midi: number }>;

test('every overworld region (all biomes and the ocean) has a night and a battle version', () => {
  for (const b of BIOME_THEMES) assert.ok(REGION_IDS.includes(b as never), b);
  assert.ok(REGION_IDS.includes('ocean'));
  for (const r of REGION_IDS) {
    for (const k of ['night', 'battle'] as const) {
      const id = variantId(r, k);
      assert.equal(THEMES[id].id, id);
      assert.deepEqual(splitVariant(id), { region: r, kind: k });
      assert.equal(baseTheme(id), r);
    }
  }
});

for (const r of REGION_IDS) {
  test(`${r}: day, night and battle compile as one tune; night slower and darker-or-equal, battle faster`, () => {
    const day = THEMES[r], night = THEMES[variantId(r, 'night')], battle = THEMES[variantId(r, 'battle')];
    const sd = compileTheme(day), sn = compileTheme(night), sb = compileTheme(battle);
    assert.ok(night.bpm < day.bpm, `night ${night.bpm} bpm vs day ${day.bpm}`);
    assert.ok(night.bpm >= day.bpm * 0.6, 'night is slower, not a crawl');
    assert.ok(battle.bpm >= day.bpm * 1.3, `battle ${battle.bpm} bpm vs day ${day.bpm}`);
    // Same form, bar for bar, in the same keys (tonics); night never brighter in any section.
    assert.equal(sn.totalSteps, sd.totalSteps);
    assert.equal(sb.totalSteps, sd.totalSteps);
    sd.sections.forEach((s, i) => {
      for (const v of [sn, sb]) {
        assert.equal(v.sections[i].name, s.name);
        assert.equal(v.sections[i].key.split(' ')[0], s.key.split(' ')[0], 'same tonic');
      }
      assert.ok(brightness(modeOf(sn.sections[i].key)) <= brightness(modeOf(s.key)), `${s.name}: night ${sn.sections[i].key} brighter than ${s.key}`);
    });
    assert.ok(brightness(night.mode) < brightness(day.mode) || day.mode === 'phrygian' || day.mode === 'locrian', `${day.mode} → ${night.mode} is darker`);
    // Recognisably the same melody: same rhythm, and the same contour (each step moves the same way
    // by at most a semitone's difference: only the mode's colour notes change).
    const ld = leadNotes(sd, leadCh(r)), ln = leadNotes(sn, leadCh(r, 'night')), lb = leadNotes(sb, leadCh(r, 'battle'));
    assert.ok(ld.length > 16);
    for (const v of [ln, lb]) {
      assert.deepEqual(v.map(n => n.t), ld.map(n => n.t), 'same rhythm');
      const shift = Math.round((v[0].midi - ld[0].midi) / 12) * 12;
      let off = 0;
      for (let i = 0; i < ld.length; i++) off = Math.max(off, Math.abs(v[i].midi - shift - ld[i].midi));
      assert.ok(off <= 1, `melody moved ${off} semitones from the day tune`);
    }
    // Night: no bright pulse leads; battle: drums on every step of the groove and a fill every section.
    assert.ok(!night.channels.some(c => c.role === 'lead' && /^pulse|square/.test(c.inst)));
    for (const s of Object.values(battle.sections)) assert.ok(s.fill, 'battle fill');
    assert.ok((night.verb ?? 0) > (day.verb ?? 0.22) - 1e-9, 'more reverb at night');
  });
}

test('parallel-mode rewrite: diatonic chords take the new mode, chromatic chords keep their pitches', () => {
  // Lydian I–II–vi becomes Ionian I–ii–vi.
  assert.equal(remapChords('I | II | vi', pcOf('F'), 'lydian', 'ionian'), 'I | ii | vi');
  // Ionian V7 becomes the Mixolydian v7; the borrowed bVImaj7 keeps Db–F–Ab–C in F.
  const out = remapChords('V7 | bVImaj7 | V/V', pcOf('F'), 'ionian', 'mixolydian');
  const [v, six, vv] = out.split('|').map(x => x.trim());
  assert.equal(v, 'v7');
  const k = { tonic: pcOf('F'), mode: 'mixolydian' as ModeName };
  assert.deepEqual(parseRoman(six, k).pcs, parseRoman('bVImaj7', { tonic: pcOf('F'), mode: 'ionian' }).pcs);
  assert.deepEqual(parseRoman(vv, k).pcs, parseRoman('V/V', { tonic: pcOf('F'), mode: 'ionian' }).pcs, 'secondary dominant unchanged');
  // Aeolian → harmonic minor: v becomes the major V (the leading tone).
  assert.equal(remapChords('i | v | i', pcOf('E'), 'aeolian', 'harmonicMinor'), 'i | V | i');
  // Melody: diatonic degrees follow the mode, chromatic notes keep their pitch.
  assert.equal(remapLine('1:2 b3:2 7:2', 'ionian', 'aeolian'), '1:2 3:2 7:2');
  assert.equal(remapLine('5:2 #7,:2 1:4', 'aeolian', 'phrygian'), '5:2 #7,:2 1:4', 'the raised leading tone stays');
  assert.equal(remapLine('b6:2 | 5:2', 'ionian', 'mixolydian'), 'b6:2 | 5:2');
});
