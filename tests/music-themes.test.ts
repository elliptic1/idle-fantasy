import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compileTheme, parseForm } from '../src/music/compose.ts';
import { BASE_THEME_IDS, THEMES, THEME_IDS } from '../src/music/themes/index.ts';
import { splitVariant } from '../src/music/variants.ts';
import { MODES, parallelPerfects } from '../src/music/theory.ts';
import type { ThemeId } from '../src/music/types.ts';

const BATTLE: ThemeId[] = ['battle', 'seaBattle', 'guardian', 'seaGuardian'];
const SHORT: ThemeId[] = [...BATTLE, 'prologue', 'camp', ...THEME_IDS.filter(id => splitVariant(id).kind === 'battle')];

test('all 32 hand-written themes are registered, plus a night and a battle version of the 18 regions', () => {
  assert.equal(BASE_THEME_IDS.length, 32);
  assert.equal(THEME_IDS.length, 32 + 36);
  for (const id of THEME_IDS) assert.equal(THEMES[id].id, id);
});

for (const id of THEME_IDS) {
  test(`theme ${id}: valid, varied, in range, no parallel perfects in pad/bass`, () => {
    const def = THEMES[id];
    assert.ok(def.mode in MODES, 'mode');
    assert.ok(def.bpm >= 40 && def.bpm <= 320, 'bpm');
    assert.ok(def.mood.length > 5 && def.motif.length > 10, 'mood/motif documented');
    assert.ok(def.mood !== 'placeholder', 'composed');
    const s = compileTheme(def); // throws on any bar/meter/grammar error
    const secs = s.totalSteps * s.stepSec;
    const [lo, hi] = SHORT.includes(id) ? [45, 200] : [80, 240];
    assert.ok(secs >= lo && secs <= hi, `loop ${secs.toFixed(1)} s outside ${lo}-${hi}`);
    assert.equal(s.totalSteps % s.stepsPerBar, 0);

    // Ranges: everything playable and not shrill/muddy.
    for (const e of s.events) {
      if (!('midi' in e)) continue;
      assert.ok(e.midi >= 24 && e.midi <= 100, `note ${e.midi} out of range on ${def.channels[e.ch].role}`);
      if (def.channels[e.ch].role === 'bass') assert.ok(e.midi <= 64, `bass note ${e.midi}`);
    }

    // Polyphony stays within the voice budget (30, including tails).
    const sounding = new Map<number, number>();
    for (const e of s.events) {
      const d = 'midi' in e ? Math.max(1, Math.ceil(e.d)) : 1;
      for (let k = 0; k < d; k++) {
        const t = Math.floor(e.t) + k;
        sounding.set(t, (sounding.get(t) ?? 0) + 1);
      }
    }
    assert.ok(Math.max(...sounding.values()) <= 24, `polyphony ${Math.max(...sounding.values())}`);

    // Voice leading of the structural bass + pad voices.
    for (let i = 1; i < s.chords.length; i++) {
      const a = s.chords[i - 1];
      const b = s.chords[i];
      const par = parallelPerfects([a.bass, ...a.voices], [b.bass, ...b.voices]);
      assert.deepEqual(par, [], `parallel perfects into ${b.symbol} at bar ${b.t / s.stepsPerBar + 1}`);
    }

    // Harmony is more than diatonic triads, and at least one modulation.
    const colours = s.chords.filter(c => c.tags.length > 0);
    // Symmetric-scale themes (whole-tone/octatonic) get their colour from the
    // scale itself: tritone-related triads there are diatonic, not borrowed.
    const symmetric = Object.values(def.sections).some(x => x.mode === 'octatonic' || x.mode === 'wholeTone') ||
      def.mode === 'octatonic' || def.mode === 'wholeTone';
    assert.ok(colours.length > 0 || symmetric, 'no secondary/borrowed/Neapolitan/aug6 chord');
    assert.ok(new Set(s.sections.map(x => x.key)).size >= 2, 'no modulation');

    // The form varies its repeats: a section that recurs appears with different ops.
    const form = parseForm(def.form);
    const seen = new Map<string, Set<string>>();
    for (const f of form) {
      const k = f.ops.slice().sort().join(',');
      if (!seen.has(f.section)) seen.set(f.section, new Set());
      seen.get(f.section)!.add(k);
    }
    for (const [sec, variants] of seen) {
      const n = form.filter(f => f.section === sec).length;
      if (n > 1) assert.ok(variants.size >= Math.min(n, 2), `section ${sec} repeats without variation`);
    }
    // Layered for danger: something lives on layer 1+.
    assert.ok(def.channels.some(c => (c.layer ?? 0) > 0), 'no danger layer');
  });
}

test('compilation is deterministic', () => {
  const a = compileTheme(THEMES.meadow);
  const b = compileTheme(THEMES.meadow);
  assert.deepEqual(a.events.slice(0, 200), b.events.slice(0, 200));
  assert.equal(a.events.length, b.events.length);
});

test('distinct identities: every land/place theme has its own key+mode or meter', () => {
  const sig = new Map<string, ThemeId>();
  for (const id of BASE_THEME_IDS) {
    const d = THEMES[id];
    const k = `${d.tonic} ${d.mode} ${d.meter.beats}/${d.meter.unit}`;
    assert.ok(!sig.has(k), `${id} duplicates ${sig.get(k)} (${k})`);
    sig.set(k, id);
  }
});
