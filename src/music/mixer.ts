// Output graph shared by the live game and the offline renderer:
//   music bus (level) ─┬─────────────────────────► master ─► compressor ─► soft limiter ─► out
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

/**
 * The limiter curve: unity up to 0.7, then a smooth knee toward 0.98. The WaveShaper maps inputs
 * -1..1 across the curve and holds the end values (about 0.92) beyond that, so its output never
 * leaves [-0.98, 0.98] whatever goes in.
 */
export function softClipCurve(n = 2049): Float32Array<ArrayBuffer> {
  const curve = new Float32Array(n);
  for (let i = 0; i < n; i++) curve[i] = softClip((i / (n - 1)) * 2 - 1);
  return curve;
}

/** The limiter's transfer function on its own (the curve input is -1..1 = signal -1..1). */
export function softClip(x: number): number {
  const a = Math.abs(x), knee = 0.7, ceil = 0.98;
  if (a <= knee) return x;
  return Math.sign(x) * (knee + (ceil - knee) * Math.tanh((a - knee) / (ceil - knee)));
}

export function buildOutput(c: BaseAudioContext, musicOn: boolean, muted: boolean): OutputGraph {
  const comp = c.createDynamicsCompressor();
  comp.threshold.value = -12;
  comp.knee.value = 6;
  comp.ratio.value = 12;
  comp.attack.value = 0.003;
  comp.release.value = 0.2;
  // The compressor's 3 ms attack lets the first few ms of a sharp transient (a thunder crack, a
  // stack of hits) overshoot; a soft clipper after it keeps every sample inside [-1, 1] without
  // the hard edges that sound scratchy.
  const limit = c.createWaveShaper();
  limit.curve = softClipCurve();
  limit.oversample = 'none';
  comp.connect(limit);
  limit.connect(c.destination);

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
