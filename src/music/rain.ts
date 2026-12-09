// Procedural rain (t390u), Web Audio only, no samples. Layered the way a rainy afternoon sounds:
//
//   hiss    the wash of rain on everything: stereo pink noise, band-limited, breathing with slow gusts
//   body    distant rain on far trees and fields: brown noise under 500 Hz
//   roof    in towns: a brighter band of patter on tiles and shutters (plus extra close ticks)
//   drops   close single drops: tiny filtered noise ticks, panned across the field
//   plinks  water dripping off leaves and eaves into puddles: short rising sine "plip"s
//   leaves  soft rustle bursts as heavier drops hit foliage (outside towns)
//   thunder rare and distant in heavy rain; nearer, after a lightning flash, in storms
//   after   when the rain stops: a few birds come back and the eaves keep dripping for a while
//   wind    snow is quiet: only a soft moving wind
//
// Beds run only while there is weather (stopped after a few silent seconds). Events are scheduled
// ahead from audio.ts's 25 ms tick with a voice cap. Everything goes to one gain into the master
// bus, so the mute setting silences it like every other sound.

export interface RainParams {
  precip: 'rain' | 'snow' | null;
  /** 0..1 how hard it falls (0 indoors). */
  wet: number;
  storm: boolean;
  inTown: boolean;
  /** Seconds since the rain stopped (Infinity if it hasn't rained). */
  sinceRain: number;
  /** Lightning counter: each increment rolls one near thunder. */
  bolts: number;
}

export const QUIET: RainParams = { precip: null, wet: 0, storm: false, inTown: false, sinceRain: Infinity, bolts: 0 };
/** Overall ambience level into the master bus (music sits at 0.126, SFX at 0.2). */
export const RAIN_LEVEL = 0.22;
/** Birds and drips last this long after the rain stops. */
export const AFTER_SECS = 45;
const MAX_VOICES = 30;

type Ctx = BaseAudioContext;

function noiseBuffer(c: Ctx, seconds: number, kind: 'pink' | 'brown', seed: number): AudioBuffer {
  const len = Math.floor(c.sampleRate * seconds);
  const buf = c.createBuffer(2, len, c.sampleRate);
  let s = seed >>> 0;
  const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 2147483648 - 1; };
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, last = 0;
    for (let i = 0; i < len; i++) {
      const w = rnd();
      if (kind === 'pink') {
        // Paul Kellet's refined pink filter.
        b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852;
        b3 = 0.8665 * b3 + w * 0.3104856; b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898;
        d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
        b6 = w * 0.115926;
      } else {
        last = (last + 0.02 * w) / 1.02;
        d[i] = last * 3.5;
      }
    }
    // Crossfade the loop seam.
    const fade = Math.min(2048, len >> 3);
    for (let i = 0; i < fade; i++) { const k = i / fade; d[i] = d[i] * k + d[len - fade + i] * (1 - k); }
  }
  return buf;
}

interface Bed { src: AudioBufferSourceNode; gain: GainNode; nodes: AudioNode[] }

export class RainSound {
  readonly out: GainNode;
  private pink: AudioBuffer;
  private brown: AudioBuffer;
  private beds: Record<'hiss' | 'body' | 'roof' | 'wind', Bed> | null = null;
  private lfos: OscillatorNode[] = [];
  private p: RainParams = { ...QUIET };
  private quietSince = 0;
  private voices = 0;
  private at = { drop: 0, plink: 0, leaf: 0, bird: 0, rumble: 0 };
  private bolts = 0;
  /** Last bed targets sent to the graph (-1 = none yet). */
  private sent = { hiss: -1, body: -1, roof: -1, wind: -1 };
  private seed = 0x1234567;

  constructor(private c: Ctx, dest: AudioNode, private rnd: () => number = Math.random) {
    this.out = c.createGain();
    this.out.gain.value = RAIN_LEVEL;
    this.out.connect(dest);
    this.pink = noiseBuffer(c, 4, 'pink', 0x51);
    this.brown = noiseBuffer(c, 4, 'brown', 0x77);
  }

  private r(a: number, b: number) { return a + (b - a) * this.rnd(); }

  private bed(src: AudioBuffer, chain: AudioNode[]): Bed {
    const c = this.c;
    const s = c.createBufferSource();
    s.buffer = src; s.loop = true;
    const g = c.createGain();
    g.gain.value = 0;
    let prev: AudioNode = s;
    for (const n of chain) { prev.connect(n); prev = n; }
    prev.connect(g);
    g.connect(this.out);
    s.start(c.currentTime, this.r(0, 3));
    return { src: s, gain: g, nodes: chain };
  }

  private filter(type: BiquadFilterType, f: number, q = 0.7) {
    const n = this.c.createBiquadFilter();
    n.type = type; n.frequency.value = f; n.Q.value = q;
    return n;
  }

  private startBeds() {
    if (this.beds) return;
    const c = this.c;
    const hissLp = this.filter('lowpass', 5200);
    this.beds = {
      hiss: this.bed(this.pink, [this.filter('highpass', 450), hissLp]),
      body: this.bed(this.brown, [this.filter('lowpass', 480)]),
      roof: this.bed(this.pink, [this.filter('bandpass', 2600, 0.6)]),
      wind: this.bed(this.pink, [this.filter('bandpass', 520, 1.1)]),
    };
    // Slow gusts: the hiss swells and its brightness drifts; the wind band wanders.
    const gust = c.createOscillator(); gust.frequency.value = 0.071;
    const gustAmt = c.createGain(); gustAmt.gain.value = 900;
    gust.connect(gustAmt); gustAmt.connect(hissLp.frequency);
    const howl = c.createOscillator(); howl.frequency.value = 0.043;
    const howlAmt = c.createGain(); howlAmt.gain.value = 260;
    howl.connect(howlAmt); howlAmt.connect((this.beds.wind.nodes[0] as BiquadFilterNode).frequency);
    gust.start(); howl.start();
    this.lfos = [gust, howl];
  }

  private stopBeds() {
    if (!this.beds) return;
    for (const b of Object.values(this.beds)) {
      try { b.src.stop(); } catch { /* already */ }
      b.src.disconnect(); b.gain.disconnect();
      for (const n of b.nodes) n.disconnect();
    }
    for (const o of this.lfos) { try { o.stop(); } catch { /* already */ } o.disconnect(); }
    this.beds = null; this.lfos = [];
    this.sent = { hiss: -1, body: -1, roof: -1, wind: -1 };
  }

  /** Bed levels for the current weather. */
  static levels(p: RainParams) {
    const rain = p.precip === 'rain' ? p.wet : 0, snow = p.precip === 'snow' ? p.wet : 0;
    return {
      hiss: rain * (p.inTown ? 0.4 : 0.55),
      body: rain * 0.75,
      roof: p.inTown ? rain * 0.42 : 0,
      wind: snow * 0.55 + (p.storm ? rain * 0.35 : 0),
    };
  }

  /** New weather. Cheap to call every frame: only real changes touch the audio graph. */
  set(p: RainParams) {
    this.p = { ...p };
    if (p.bolts !== this.bolts) {
      const n = p.bolts - this.bolts;
      this.bolts = p.bolts;
      // A new flash: thunder follows 0.6-2.5 s later (the strike is near).
      if (n > 0 && n < 4 && p.wet > 0.3) this.thunder(this.c.currentTime + this.r(0.6, 2.5), true);
    }
    const audible = p.wet > 0.004;
    if (audible && !this.beds) this.startBeds();
    if (!this.beds) return;
    const b = RainSound.levels(p);
    const now = this.c.currentTime;
    for (const k of Object.keys(b) as (keyof typeof b)[]) {
      if (Math.abs(this.sent[k] - b[k]) < 0.01 && (b[k] > 0 || this.sent[k] === 0)) continue;
      this.sent[k] = b[k];
      this.beds[k].gain.gain.setTargetAtTime(b[k], now, 1.2);
    }
  }

  private start(src: AudioScheduledSourceNode, end: number, nodes: AudioNode[]) {
    this.voices++;
    src.onended = () => { this.voices--; for (const n of nodes) n.disconnect(); };
    src.stop(end);
  }

  /** A few-ms tick of filtered noise: one drop on a leaf, a stone, a roof tile. */
  private drop(t: number, bright: number, peak: number) {
    const c = this.c;
    const s = c.createBufferSource(); s.buffer = this.pink;
    const f = this.filter('bandpass', bright, this.r(1.5, 5));
    const g = c.createGain();
    const p = c.createStereoPanner(); p.pan.value = this.r(-0.9, 0.9);
    const d = this.r(0.006, 0.016);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.001);
    g.gain.exponentialRampToValueAtTime(0.0005, t + d);
    s.connect(f); f.connect(g); g.connect(p); p.connect(this.out);
    s.start(t, this.r(0, 3.5));
    this.start(s, t + d + 0.02, [s, f, g, p]);
  }

  /** A drip into a puddle: a short sine that rises as the bubble rings. */
  private plink(t: number, peak: number) {
    const c = this.c;
    const o = c.createOscillator(); o.type = 'sine';
    const f0 = this.r(900, 2300);
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f0 * this.r(1.4, 2.1), t + 0.03);
    const g = c.createGain();
    const p = c.createStereoPanner(); p.pan.value = this.r(-0.8, 0.8);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0005, t + 0.07);
    o.connect(g); g.connect(p); p.connect(this.out);
    o.start(t);
    this.start(o, t + 0.09, [o, g, p]);
  }

  /** Heavier drops shaking foliage: a soft, short rustle. */
  private leaf(t: number, peak: number) {
    const c = this.c;
    const s = c.createBufferSource(); s.buffer = this.pink;
    const f = this.filter('bandpass', this.r(1200, 2600), 0.9);
    const g = c.createGain();
    const p = c.createStereoPanner(); p.pan.value = this.r(-1, 1);
    const d = this.r(0.05, 0.12);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + d * 0.3);
    g.gain.exponentialRampToValueAtTime(0.0005, t + d);
    s.connect(f); f.connect(g); g.connect(p); p.connect(this.out);
    s.start(t, this.r(0, 3.5));
    this.start(s, t + d + 0.02, [s, f, g, p]);
  }

  /** A small songbird: 2-5 quick notes sweeping up or down. */
  private bird(t: number, peak: number) {
    const c = this.c;
    const o = c.createOscillator(); o.type = 'sine';
    const g = c.createGain();
    const p = c.createStereoPanner(); p.pan.value = this.r(-0.85, 0.85);
    const base = this.r(2600, 4200), notes = 2 + Math.floor(this.r(0, 4));
    g.gain.setValueAtTime(0, t);
    let at = t;
    for (let i = 0; i < notes; i++) {
      const d = this.r(0.05, 0.11), f = base * this.r(0.85, 1.2), up = this.rnd() < 0.5;
      o.frequency.setValueAtTime(up ? f * 0.8 : f * 1.15, at);
      o.frequency.exponentialRampToValueAtTime(up ? f * 1.15 : f * 0.8, at + d);
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(peak, at + 0.01);
      g.gain.linearRampToValueAtTime(0, at + d);
      at += d + this.r(0.02, 0.08);
    }
    o.connect(g); g.connect(p); p.connect(this.out);
    o.start(t);
    this.start(o, at + 0.02, [o, g, p]);
  }

  /** Thunder: an optional crack, then a long low roll made of a few swells. */
  thunder(t: number, near: boolean) {
    const c = this.c;
    if (this.voices >= MAX_VOICES) return;
    const len = near ? this.r(5, 7.5) : this.r(4, 6.5);
    const s = c.createBufferSource(); s.buffer = this.brown; s.loop = true;
    const f = this.filter('lowpass', near ? 320 : 170, 0.8);
    f.frequency.setValueAtTime(near ? 520 : 220, t);
    f.frequency.exponentialRampToValueAtTime(near ? 140 : 90, t + len);
    const g = c.createGain();
    const p = c.createStereoPanner(); p.pan.value = this.r(-0.6, 0.6);
    const N = 64, curve = new Float32Array(N), peak = near ? 1.6 : 0.8;
    const bumps = Array.from({ length: 3 + Math.floor(this.r(0, 3)) }, (_, i) => ({ at: i === 0 ? this.r(0.02, 0.1) : this.r(0.1, 0.75), w: this.r(0.04, 0.14), h: i === 0 ? 1 : this.r(0.35, 0.85) }));
    for (let i = 0; i < N; i++) {
      const x = i / (N - 1);
      let v = 0;
      for (const b of bumps) v = Math.max(v, b.h * Math.exp(-(((x - b.at) / b.w) ** 2)));
      curve[i] = peak * v * (1 - x) * (i === 0 || i === N - 1 ? 0 : 1);
    }
    g.gain.setValueAtTime(0, t);
    g.gain.setValueCurveAtTime(curve, t + 0.01, len);
    s.connect(f); f.connect(g); g.connect(p); p.connect(this.out);
    s.start(t, this.r(0, 3));
    this.start(s, t + len + 0.1, [s, f, g, p]);
    if (near) {
      // The crack: a bright tearing burst right at the start.
      const k = c.createBufferSource(); k.buffer = this.pink;
      const kf = this.filter('highpass', 1400, 0.7);
      const kg = c.createGain();
      kg.gain.setValueAtTime(0, t);
      kg.gain.linearRampToValueAtTime(0.5, t + 0.01);
      kg.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
      k.connect(kf); kf.connect(kg); kg.connect(p);
      k.start(t, this.r(0, 3));
      this.start(k, t + 0.4, [k, kf, kg]);
    }
  }

  /** Poisson-ish event times: next gap for a rate (per second). */
  private gap(rate: number) { return -Math.log(1 - this.rnd() * 0.999) / rate; }

  /** Schedule events up to `until` (AudioContext time). Call from the audio tick. */
  schedule(until: number) {
    const now = this.c.currentTime, p = this.p;
    const rain = p.precip === 'rain' ? p.wet : 0;
    const after = rain < 0.25 && Number.isFinite(p.sinceRain) ? Math.max(0, 1 - p.sinceRain / AFTER_SECS) : 0;
    // Stop the beds after a few silent seconds (cheap when the sky is clear).
    if (p.wet < 0.004 && after <= 0) {
      if (this.quietSince === 0) this.quietSince = now;
      else if (this.beds && now - this.quietSince > 6) this.stopBeds();
    } else this.quietSince = 0;
    const lanes: [keyof RainSound['at'], number, (t: number) => void][] = [
      ['drop', rain * (p.inTown ? 34 : 15), t => this.drop(t, p.inTown ? this.r(2200, 6500) : this.r(1500, 5200), this.r(0.05, p.inTown ? 0.3 : 0.2) * (0.4 + rain * 0.6))],
      ['plink', rain * 2.2 + after * 2.6, t => this.plink(t, this.r(0.04, 0.1) * (rain > 0.05 ? 0.6 + rain * 0.4 : 0.6 + after * 0.8))],
      ['leaf', p.inTown ? 0 : rain * 4, t => this.leaf(t, this.r(0.04, 0.12) * rain)],
      ['bird', after > 0 && after < 0.97 ? 0.25 + after * 0.6 : 0, t => this.bird(t, this.r(0.07, 0.16) * Math.min(1, after * 2))],
      ['rumble', rain > 0.6 ? 1 / 75 : 0, t => this.thunder(t, false)],
    ];
    for (const [k, rate, fire] of lanes) {
      if (rate <= 0) { this.at[k] = 0; continue; }
      if (this.at[k] < now) this.at[k] = now + this.gap(rate);
      while (this.at[k] < until) {
        if (this.voices < MAX_VOICES) fire(this.at[k]);
        this.at[k] += this.gap(rate);
      }
    }
  }

  /** Live event voices (tests). */
  get active() { return this.voices; }
  get running() { return !!this.beds; }
}
