// Proof of Courage. Each cue starts on the visual reveal, so a slow frame or
// a tap to skip can't leave a pre-scheduled hero playing over the finale.
import type { FanfareCue } from '../jobs/cutscene';
import { INSTS, playDrum, playNote, type InstId, type SynthRes } from './synth';

// D – G – Bm – A7. The first beat climbs F# – G – A – C# into the final D.
const phrases = [
  { chord: [38, 57, 62, 66], tune: [66, 69, 74, 73, 69] },
  { chord: [43, 59, 62, 67], tune: [67, 71, 74, 76, 74] },
  { chord: [35, 54, 59, 62], tune: [69, 74, 78, 76, 74] },
  { chord: [33, 55, 61, 64], tune: [73, 76, 81, 79, 76] },
];

export class ClassFanfare {
  private previous?: GainNode;
  private step = 0;

  constructor(private res: SynthRes, private music: GainNode, private backing: GainNode) {}

  cue(cue: FanfareCue, time = this.music.context.currentTime) {
    const c = this.music.context;
    const out = c.createGain();
    out.connect(this.music);
    const note = (voice: InstId, pitch: number, offset: number, length: number, volume: number) =>
      playNote(c, this.res, out, INSTS[voice], pitch, time + offset, length, volume);
    const drum = (id: 'timp' | 'crash' | 'snare', offset: number, volume: number) =>
      playDrum(c, this.res, out, id, time + offset, volume, 38);

    if (cue === 'start') {
      this.step = 0;
      // Suspended A pedal, with a bell pickup into the first reveal at 1.9s.
      for (const pitch of [45, 57, 62, 64]) note('strings', pitch, 0, 1.8, 0.45);
      [57, 64, 69, 74, 76, 81].forEach((p, i) => note('harp', p, i * 0.2, 0.4, 0.48));
      [57, 62, 64].forEach((p, i) => note('brass', p, 1.15 + i * 0.25, 0.23, 0.85));
    } else if (cue === 'hero') {
      const i = this.step++ % phrases.length;
      const { chord, tune } = phrases[i];
      const strength = 0.68 + i * 0.09;
      drum('timp', 0, strength * 0.65);
      note('bass', chord[0], 0, 1.4, 0.44);
      for (const p of chord.slice(1)) note('strings', p, 0, 1.45, strength * 0.8);
      note('bell', tune[0] + 12, 0, 0.15, 0.48);
      // Dotted call and response at 120 bpm. Leave the last beat
      // clear for the group pose, which can follow any hero after 1.5s.
      const offsets = [0, 0.375, 0.5, 1, 1.25, 1.5];
      tune.forEach((p, j) => {
        const length = offsets[j + 1] - offsets[j];
        note('brass', p, offsets[j], length, strength);
        note('pulse25', p, offsets[j], length, strength * 0.38);
        if (i >= 2) note('brass', p - 12, offsets[j], length, 0.55);
      });
      if (i >= 1) drum('snare', 1, 0.32);
      if (i === 3) for (let j = 0; j < 4; j++) drum('snare', 1.25 + j / 16, 0.18 + j * 0.07);
    } else {
      drum('crash', 0, 0.62);
      drum('timp', 0.5, 0.7);
      note('bass', 38, 0, 1.8, 0.62);
      for (const p of [57, 62, 66, 69]) note('strings', p, 0, 1.65, 0.75);
      [74, 78, 81, 86].forEach((p, j) => {
        const offset = [0, 0.25, 0.375, 0.5][j];
        note('brass', p - 12, offset, j === 3 ? 1.1 : 0.14, 1);
        note('pulse25', p, offset, j === 3 ? 0.95 : 0.14, 0.35);
      });
      [74, 78, 81, 86, 90].forEach((p, j) => note('celesta', p, 0.5 + j * 0.09, 0.1, 0.55));
    }

    this.previous?.gain.setTargetAtTime(0, time, 0.012);
    this.previous = out;
    // Separate from the rain fade. Recover even if no further cue arrives.
    const gain = this.backing.gain;
    gain.cancelScheduledValues(time);
    gain.setTargetAtTime(0.035, time, 0.055);
    gain.setTargetAtTime(1, time + (cue === 'finale' ? 1.55 : 2.2), 0.38);
  }
}
