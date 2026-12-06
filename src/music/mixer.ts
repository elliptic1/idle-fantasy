// Output graph shared by the live game and the offline renderer:
//   music bus (level) ─┬─────────────────────────► master ─► compressor ─► out
//                      ├─ verb send ─► convolver ─┘
//                      └─ echo send ─► 2 cross-panned delays ─┘
// SFX use their own bus and sends into the same reverb/echo.

export const MUSIC_LEVEL = 0.126; // about -18 dB, the 1.0 level
export const SFX_LEVEL = 0.2;

export interface OutputGraph {
  master: GainNode;
  musicBus: GainNode;
  musicVerb: GainNode;
  musicEcho: GainNode;
  sfxBus: GainNode;
}

function impulse(c: BaseAudioContext, seconds: number, decay: number): AudioBuffer {
  const len = Math.floor(c.sampleRate * seconds);
  const buf = c.createBuffer(2, len, c.sampleRate);
  let seed = 777;
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    for (let i = 0; i < len; i++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      d[i] = (seed / 2147483648 - 1) * Math.pow(1 - i / len, decay);
    }
  }
  return buf;
}

export function buildOutput(c: BaseAudioContext, musicOn: boolean, muted: boolean): OutputGraph {
  const comp = c.createDynamicsCompressor();
  comp.threshold.value = -12;
  comp.knee.value = 6;
  comp.ratio.value = 12;
  comp.attack.value = 0.003;
  comp.release.value = 0.2;
  comp.connect(c.destination);

  const master = c.createGain();
  master.gain.value = muted ? 0 : 1;
  master.connect(comp);

  const musicBus = c.createGain();
  musicBus.gain.value = musicOn ? MUSIC_LEVEL : 0;
  const sfxBus = c.createGain();
  sfxBus.gain.value = SFX_LEVEL;
  musicBus.connect(master);
  sfxBus.connect(master);

  // Echo: two cross-panned delay lines with ~0.25 feedback.
  const musicEcho = c.createGain();
  musicEcho.gain.value = 0.14;
  musicBus.connect(musicEcho);
  const sfxEcho = c.createGain();
  sfxEcho.gain.value = 0.08;
  sfxBus.connect(sfxEcho);
  for (const [time, pan] of [[0.29, -0.6], [0.43, 0.6]] as const) {
    const dl = c.createDelay(1);
    dl.delayTime.value = time;
    const fb = c.createGain();
    fb.gain.value = 0.25;
    const tone = c.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.value = 2400;
    const p = c.createStereoPanner();
    p.pan.value = pan;
    musicEcho.connect(dl);
    sfxEcho.connect(dl);
    dl.connect(tone);
    tone.connect(fb);
    fb.connect(dl);
    tone.connect(p);
    p.connect(master);
  }

  // Short generated reverb.
  const verb = c.createConvolver();
  verb.buffer = impulse(c, 1.8, 3);
  const musicVerb = c.createGain();
  musicVerb.gain.value = 0.22;
  const verbSfx = c.createGain();
  verbSfx.gain.value = 0.15;
  musicBus.connect(musicVerb);
  sfxBus.connect(verbSfx);
  musicVerb.connect(verb);
  verbSfx.connect(verb);
  verb.connect(master);

  return { master, musicBus, musicVerb, musicEcho, sfxBus };
}
