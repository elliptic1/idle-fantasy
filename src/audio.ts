// Idle Fantasy: original 16-bit style chiptune soundtrack and SFX, synthesized
// at runtime with WebAudio. No samples, no third-party music. Every melody
// here is composed for this game.
//
// Music lives in src/music/ (theory, composer, synth, engine, director and
// one module per theme); this file is the stable facade the game calls, and
// it keeps the SFX. Every public function is a safe no-op when AudioContext
// is unavailable (Node tests, very old browsers) and none of them throw.

import { ClassFanfare } from './music/classFanfare';
import type { FanfareCue } from './jobs/cutscene';
import { buildOutput, MUSIC_LEVEL, SFX_LEVEL } from './music/mixer';
import { MusicEngine, getScore, preloadScores, type EngineInfo, type TransitionKind } from './music/engine';
import { Director, DEFAULT_CONTEXT, battleTheme, isBattleTheme, type MusicContext } from './music/director';
import { splitVariant, variantId } from './music/variants';
import { noteToMidi } from './music/theory';
import type { ThemeId } from './music/types';
import { QUIET, RAIN_LEVEL, RainSound, type RainParams } from './music/rain';
import { workerStems } from './music/rainStems';

export type { MusicContext } from './music/director';
export type { ThemeId } from './music/types';

/** Legacy 1.0 track names, still accepted by setMusic(). */
export type Track = 'title' | 'overworld' | 'battle' | 'camp' | 'prologue';
export type Sfx =
  | 'hit' | 'crit' | 'spell' | 'heal' | 'coin' | 'xp' | 'levelup'
  | 'loot' | 'chest' | 'select' | 'upgrade' | 'region' | 'victory'
  | 'embark' | 'land' | 'wave'
  // dialogue typewriter (src/ui/pixel.ts typewrite)
  | 'blip'
  // per-material / element weapon hits and guard blocks (see gear-fx.ts)
  | 'thunk' | 'clang' | 'chime' | 'sizzle' | 'frost' | 'zap' | 'block';

type Wave = 'p125' | 'p25' | 'p50' | 'triangle' | 'sine';
interface Inst { wave: Wave }

// ---------------------------------------------------------------------------
// The player's mix (the audio button in the HUD tools)
// ---------------------------------------------------------------------------

/** Volume of each kind of sound, 0 (off) to MIX_MAX; 1 = the game's own balance. */
export interface Mix { rain: number; music: number; battle: number }
export const MIX_MAX = 2;
/** A usable mix from whatever a save holds: missing or broken levels are 1. */
export function cleanMix(m?: Partial<Mix> | null): Mix {
  const level = (v: unknown) => typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(MIX_MAX, v)) : 1;
  return { rain: level(m?.rain), music: level(m?.music), battle: level(m?.battle) };
}
let mix: Mix = cleanMix();

// ---------------------------------------------------------------------------
// Audio graph state
// ---------------------------------------------------------------------------

type Ctx = AudioContext;

let ctx: Ctx | null = null;
let master: GainNode | null = null;
let musicBus: GainNode | null = null;
let sfxBus: GainNode | null = null;
let noiseBuf: AudioBuffer | null = null;
let fanfare: ClassFanfare | null = null;
let engine: MusicEngine | null = null;
let distantBattle: MusicEngine | null = null;
let distantSfx: GainNode | null = null;
/** The far-off fight's tune in peaceful view: a battle sound, so it has its own bus beside the music. */
let battleBus: GainNode | null = null;
/** Rain ambience (t390u) and the gain that lets the area music give way to it. */
let rain: RainSound | null = null;
let duck: GainNode | null = null;
let duckTo = 1;
let weather: RainParams = { ...QUIET };
const waves: Partial<Record<Wave, PeriodicWave>> = {};

let muted = false;
/** True while the app is in the background or the screen is off: nothing may resume the context. */
let background = false;
let musicOn = true;
/** False after setMusic(null): the game asked for silence. */
let musicWanted = true;
let timer: ReturnType<typeof setInterval> | null = null;
let sfxVoices = 0;
const lastSfx: Partial<Record<Sfx, number>> = {};

/**
 * How far ahead (seconds of AudioContext time) music notes and rain events are placed. The scheduler
 * runs on the main thread, which a busy frame (chart rebuilds, battles, phone CPU) can hold for
 * 100-250 ms; with 0.2 s, notes that came due during such a stall were skipped, so the music
 * stopped and started. A full second rides out any normal hitch; the notes themselves are timed on
 * the audio clock, so a late tick never moves them.
 */
export const LOOKAHEAD = 1.0;
/** Scheduler tick (ms). With a 1 s lookahead it need not be frequent. */
const TICK_MS = 50;
const MAX_SFX_VOICES = 24;

const state: MusicContext = { ...DEFAULT_CONTEXT };
// One loop of the tune playing: the land and biome themes take turns a whole loop each.
const director = new Director(id => { const s = getScore(id); return s.totalSteps * s.stepSec; });
let lastEnergy = -1;
let lastPresence = 1;
/** Audition override from the music lab (debug only). */
let audition: { theme: ThemeId | null; energy: number } | null = null;

type CtxCtor = new (opts?: AudioContextOptions) => Ctx;
function getCtor(): CtxCtor | null {
  const g = globalThis as unknown as { AudioContext?: CtxCtor; webkitAudioContext?: CtxCtor };
  return g.AudioContext ?? g.webkitAudioContext ?? null;
}

function pulseWave(c: Ctx, duty: number): PeriodicWave {
  const N = 32;
  const real = new Float32Array(N);
  const imag = new Float32Array(N);
  for (let n = 1; n < N; n++) real[n] = (2 / (n * Math.PI)) * Math.sin(n * Math.PI * duty);
  return c.createPeriodicWave(real, imag);
}

function buildGraph(c: Ctx): void {
  const out = buildOutput(c, musicOn, muted);
  master = out.master;
  musicBus = out.musicBus;
  sfxBus = out.sfxBus;
  distantSfx = c.createGain();
  distantSfx.gain.value = 0.12;
  distantSfx.connect(sfxBus);
  distantBattle = null;
  battleBus = c.createGain();
  battleBus.connect(out.master);
  battleBus.connect(out.musicVerb);
  battleBus.connect(out.musicEcho);
  duck = c.createGain();
  const backing = c.createGain();
  duck.connect(backing);
  backing.connect(out.musicBus);
  engine = new MusicEngine(c, duck, { verb: out.musicVerb, echo: out.musicEcho });
  fanfare = new ClassFanfare(engine.res, out.musicBus, backing);
  rain = new RainSound(c, out.master, Math.random, workerStems());
  applyLevels(0);

  noiseBuf = c.createBuffer(1, c.sampleRate, c.sampleRate);
  const nd = noiseBuf.getChannelData(0);
  for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;

  waves.p125 = pulseWave(c, 0.125);
  waves.p25 = pulseWave(c, 0.25);
  waves.p50 = pulseWave(c, 0.5);
}

/** Send the player's mix (and Music on/off) to the buses. `glide` = seconds to settle, 0 = at once. */
function applyLevels(glide: number): void {
  if (!ctx) return;
  const now = ctx.currentTime;
  const levels: [GainNode | null | undefined, number][] = [
    [musicBus, musicOn ? MUSIC_LEVEL * mix.music : 0],
    [battleBus, musicOn ? MUSIC_LEVEL * mix.battle : 0],
    [sfxBus, SFX_LEVEL * mix.battle],
    [rain?.out, RAIN_LEVEL * mix.rain],
  ];
  for (const [bus, level] of levels) {
    if (!bus) continue;
    if (!glide) { bus.gain.value = level; continue; }
    bus.gain.cancelScheduledValues(now);
    bus.gain.setTargetAtTime(level, now, glide);
  }
}

function running(): boolean {
  return !!ctx && ctx.state === 'running';
}

const mtof = (m: number): number => 440 * Math.pow(2, (m - 69) / 12);

function makeOsc(c: Ctx, wave: Inst['wave'], freq: number, t: number): OscillatorNode {
  const o = c.createOscillator();
  if (wave === 'triangle' || wave === 'sine') o.type = wave;
  else {
    const w = waves[wave];
    if (w) o.setPeriodicWave(w); else o.type = 'square';
  }
  o.frequency.setValueAtTime(freq, t);
  return o;
}

/** One enveloped voice; cleans itself up when it ends. */
function voice(
  c: Ctx, dest: AudioNode, wave: Inst['wave'], freq: number, t: number, hold: number,
  env: { a: number; d: number; s: number; r: number }, peak: number,
  _kind: 'sfx', slideTo?: number,
): void {
  if (sfxVoices >= MAX_SFX_VOICES) return;
  const o = makeOsc(c, wave, freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + hold);
  const g = c.createGain();
  const end = t + Math.max(hold, env.a + 0.005);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(peak, t + env.a);
  g.gain.setTargetAtTime(peak * env.s, t + env.a, Math.max(0.001, env.d / 3));
  g.gain.setTargetAtTime(0, end, Math.max(0.001, env.r / 3));
  o.connect(g);
  g.connect(dest);
  sfxVoices++;
  o.onended = () => {
    o.disconnect();
    g.disconnect();
    sfxVoices--;
  };
  o.start(t);
  o.stop(end + env.r * 2 + 0.02);
}

/** Filtered noise burst. */
function noise(
  c: Ctx, dest: AudioNode, t: number, dur: number, type: BiquadFilterType, freq: number,
  peak: number, _kind: 'sfx', freqTo?: number, q = 1, attack = 0,
): void {
  if (!noiseBuf) return;
  if (sfxVoices >= MAX_SFX_VOICES) return;
  const src = c.createBufferSource();
  src.buffer = noiseBuf;
  const f = c.createBiquadFilter();
  f.type = type;
  f.frequency.setValueAtTime(freq, t);
  f.Q.value = q;
  if (freqTo) f.frequency.exponentialRampToValueAtTime(freqTo, t + dur);
  const g = c.createGain();
  if (attack > 0) {
    g.gain.setValueAtTime(0.0008, t);
    g.gain.linearRampToValueAtTime(peak, t + attack);
  } else g.gain.setValueAtTime(peak, t);
  g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
  src.connect(f);
  f.connect(g);
  g.connect(dest);
  sfxVoices++;
  src.onended = () => {
    src.disconnect();
    f.disconnect();
    g.disconnect();
    sfxVoices--;
  };
  src.start(t, Math.random() * 0.5);
  src.stop(t + dur + 0.02);
}

function kick(c: Ctx, dest: AudioNode, t: number, vol: number, kind: 'sfx' = 'sfx'): void {
  voice(c, dest, 'sine', 150, t, 0.13, { a: 0.002, d: 0.12, s: 0.0, r: 0.05 }, 0.9 * vol, kind, 42);
}

// ---------------------------------------------------------------------------
// Music direction
// ---------------------------------------------------------------------------

function musicAudible(): boolean {
  return musicOn && !muted && musicWanted;
}

/** Called every scheduler tick: pick the theme, set energy, schedule notes. */
function tick(): void {
  try {
    const c = ctx;
    const e = engine;
    if (!c || !e) return;
    if (background) { holdSilent(); return; }
    if (c.state !== 'running') return;
    rain?.schedule(c.currentTime + LOOKAHEAD);
    const audible = musicAudible();
    // A dry, quiet layer under the uninterrupted area score. No shared effect
    // sends or battle stinger, and no hold between fights.
    if (audible && !audition && state.peacefulView && state.scene === 'world' && state.inBattle && state.battleMusic !== false && battleBus) {
      if (!distantBattle) {
        const far = c.createGain();
        far.gain.value = 0.05;
        far.connect(battleBus);
        distantBattle = new MusicEngine(c, far);
      }
      distantBattle.play(battleTheme(state), 'cut');
    } else if (distantBattle?.theme) distantBattle.stop(0.65);
    distantBattle?.schedule(c.currentTime + LOOKAHEAD);
    if (!audible) {
      if (e.theme) e.stop(0.5);
      e.schedule(c.currentTime + LOOKAHEAD);
      return;
    }
    let theme: ThemeId;
    let energy: number;
    let kind: TransitionKind;
    let presence = 1;
    if (audition) {
      if (!audition.theme) { if (e.theme) e.stop(0.4); e.schedule(c.currentTime + LOOKAHEAD); return; }
      theme = audition.theme;
      energy = audition.energy;
      kind = 'bar';
    } else {
      const d = director.update(state, c.currentTime);
      theme = d.theme;
      energy = d.energy;
      kind = d.transition;
      presence = d.presence;
    }
    if (Math.abs(presence - lastPresence) > 0.01) { lastPresence = presence; e.setPresence(presence); }
    if (Math.abs(energy - lastEnergy) > 0.01) { lastEnergy = energy; e.setEnergy(energy); }
    if (e.theme !== theme) { e.play(theme, e.theme ? kind : 'cut'); preloadSiblings(theme); }
    // Rain outdoors: the area music fades out under the rain (the rain theme and fights stay).
    const want = rainDucks(theme) ? 0 : 1;
    if (duck && want !== duckTo) {
      duckTo = want;
      duck.gain.cancelScheduledValues(c.currentTime);
      duck.gain.setTargetAtTime(want, c.currentTime, want ? 2.2 : 1.6);
    }
    e.schedule(c.currentTime + LOOKAHEAD);
  } catch { /* never let the timer throw */ }
}

/** A region tune's other versions (its battle and day/night) compile a moment after it starts, off
 *  the transition, so the first fight or nightfall there never waits on composition. */
function preloadSiblings(theme: ThemeId): void {
  const { region, kind } = splitVariant(theme);
  if (!region || kind === 'battle') return;
  const ids = [variantId(region, 'battle'), kind === 'night' ? region : variantId(region, 'night')];
  try { setTimeout(() => preloadScores(ids), 1500); } catch { /* compiled on first play instead */ }
}

const UNDUCKED = new Set<ThemeId>(['rain', 'airship', 'title', 'prologue', 'camp']);
/** After rain stops, birds and drips get this long before the area music crossfades back. */
const MUSIC_BACK_AFTER = 9;
function rainy(): boolean {
  return weather.precip === 'rain' && (weather.wet > 0.3 || weather.sinceRain < MUSIC_BACK_AFTER);
}
function rainDucks(theme: ThemeId): boolean {
  // Once the player sets the rain or the music themselves, those levels are the balance: the music
  // must be there to turn up, and must not stay silent under rain that is turned down.
  if (mix.rain !== 1 || mix.music !== 1) return false;
  return rainy() && !UNDUCKED.has(theme) && !isBattleTheme(theme) && !audition;
}

function ensureTimer(): void {
  if (timer === null && ctx && !background) timer = setInterval(tick, TICK_MS);
}

function stopTimer(): void {
  if (timer !== null) { clearInterval(timer); timer = null; }
}

/** Background: stop the scheduler and suspend the context (safe to call any number of times). */
function holdSilent(): void {
  stopTimer();
  if (ctx && ctx.state !== 'suspended' && ctx.state !== 'closed') void ctx.suspend().catch(() => {});
}

/** Wake the context if sound is wanted (not muted, not in the background). */
function wake(): void {
  if (!ctx || background || muted || ctx.state === 'closed') return;
  if (ctx.state !== 'running') void ctx.resume().catch(() => {});
  syncMusic();
}

function syncMusic(): void {
  if (ctx) { ensureTimer(); tick(); }
}

/**
 * The title music starts on the splash with no tap (MainActivity lets the WebView start audio
 * without a user gesture). If the context still comes up suspended (the WebView setting reached the
 * page a moment late, or a browser's autoplay policy), keep asking it to resume for a few seconds;
 * the first touch, focus or return to the app also resumes it (initAudio / setAppBackground).
 */
export const AUTOPLAY_RETRY_MS = 250;
export const AUTOPLAY_RETRIES = 24;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
let retriesLeft = 0;
function retryStart(): void {
  if (retryTimer !== null) return;
  retriesLeft = AUTOPLAY_RETRIES;
  const again = () => {
    retryTimer = null;
    const c = ctx;
    if (!c || background || muted || c.state === 'running' || c.state === 'closed') return;
    if (retriesLeft-- <= 0) return;
    wake();
    retryTimer = setTimeout(again, AUTOPLAY_RETRY_MS);
  };
  retryTimer = setTimeout(again, AUTOPLAY_RETRY_MS);
}

// ---------------------------------------------------------------------------
// SFX
// ---------------------------------------------------------------------------

type Env = { a: number; d: number; s: number; r: number };
const PLUCK: Env = { a: 0.003, d: 0.08, s: 0.4, r: 0.06 };
const BELL: Env = { a: 0.002, d: 0.35, s: 0.0, r: 0.2 };

function playSfx(c: Ctx, out: AudioNode, name: Sfx): void {
  const t = c.currentTime + 0.005;
  const n = (s: string): number => mtof(noteToMidi(s));
  const tone = (wave: Inst['wave'], note: string | number, at: number, hold: number, peak: number, env: Env = PLUCK, slide?: number) =>
    voice(c, out, wave, typeof note === 'number' ? note : n(note), t + at, hold, env, peak, 'sfx', slide);
  const bell = (note: string, at: number, peak: number, decay = 0.35) => {
    const f = n(note);
    const env = { ...BELL, d: decay };
    voice(c, out, 'sine', f, t + at, 0.02, env, peak, 'sfx');
    voice(c, out, 'sine', f * 2.76, t + at, 0.01, { ...env, d: decay * 0.4 }, peak * 0.25, 'sfx');
  };

  switch (name) {
    case 'hit':
      noise(c, out, t, 0.09, 'bandpass', 1400, 0.9, 'sfx', 350, 1.2);
      tone('p50', 240, 0, 0.07, 0.35, { a: 0.001, d: 0.06, s: 0.2, r: 0.03 }, 70);
      break;
    case 'thunk':   // wood / stone: a dull knock
      noise(c, out, t, 0.07, 'lowpass', 700, 0.9, 'sfx', 250);
      tone('triangle', 150, 0, 0.06, 0.45, { a: 0.001, d: 0.06, s: 0.1, r: 0.03 }, 80);
      break;
    case 'clang':   // iron / steel: short bright ring over the hit
      noise(c, out, t, 0.06, 'bandpass', 2600, 0.6, 'sfx', 1200, 2);
      tone('p50', 1180, 0, 0.03, 0.1, { a: 0.001, d: 0.12, s: 0, r: 0.08 });
      tone('sine', 2470, 0, 0.02, 0.08, { a: 0.001, d: 0.16, s: 0, r: 0.1 });
      break;
    case 'chime':   // precious metals, mithril, crystal, holy
      noise(c, out, t, 0.05, 'highpass', 3000, 0.4, 'sfx');
      bell('E6', 0, 0.16, 0.3);
      bell('B6', 0.03, 0.1, 0.25);
      break;
    case 'sizzle':  // fire / venom
      noise(c, out, t, 0.22, 'bandpass', 3200, 0.45, 'sfx', 1600, 1.5);
      tone('p50', 200, 0, 0.06, 0.25, { a: 0.001, d: 0.06, s: 0.2, r: 0.03 }, 90);
      break;
    case 'frost':   // ice: glassy tinkle
      noise(c, out, t, 0.05, 'highpass', 5000, 0.4, 'sfx');
      ['A6', 'E7', 'C#7'].forEach((m, i) => bell(m, i * 0.03, 0.08, 0.15));
      break;
    case 'zap':     // storm: a falling buzz
      tone('p125', 1400, 0, 0.09, 0.12, { a: 0.001, d: 0.08, s: 0.3, r: 0.03 }, 300);
      noise(c, out, t, 0.1, 'highpass', 4000, 0.4, 'sfx');
      break;
    case 'block':   // shield / plate takes the blow
      noise(c, out, t, 0.05, 'bandpass', 1800, 0.7, 'sfx', 700);
      tone('p50', 620, 0, 0.03, 0.12, { a: 0.001, d: 0.09, s: 0, r: 0.05 });
      break;
    case 'crit':
      noise(c, out, t, 0.14, 'highpass', 2400, 0.8, 'sfx', 900);
      tone('p25', 900, 0, 0.1, 0.35, { a: 0.001, d: 0.08, s: 0.3, r: 0.04 }, 200);
      tone('p125', 'E6', 0.05, 0.05, 0.25);
      tone('p125', 'B6', 0.09, 0.08, 0.2);
      break;
    case 'spell':
      ['D5', 'A5', 'E6', 'F#6', 'C#7'].forEach((m, i) => tone('p125', m, i * 0.045, 0.06, 0.18, PLUCK));
      noise(c, out, t, 0.35, 'bandpass', 2500, 0.15, 'sfx', 9000, 3);
      break;
    case 'heal':
      ['F5', 'A5', 'C6', 'F6'].forEach((m, i) => bell(m, i * 0.07, 0.3, 0.45));
      break;
    case 'coin':
      tone('p25', 'C6', 0, 0.045, 0.22, { a: 0.001, d: 0.05, s: 0.5, r: 0.03 });
      tone('p25', 'G6', 0.05, 0.14, 0.2, { a: 0.001, d: 0.15, s: 0.3, r: 0.08 });
      break;
    case 'xp':
      ['E6', 'B6', 'G#6'].forEach((m, i) => bell(m, i * 0.035, 0.12, 0.18));
      break;
    case 'levelup':
      ['F5', 'G5', 'A5', 'C6'].forEach((m, i) => tone('p25', m, i * 0.06, 0.05, 0.24));
      tone('p25', 'F6', 0.24, 0.32, 0.24, { a: 0.003, d: 0.3, s: 0.6, r: 0.15 });
      tone('p50', 'A5', 0.24, 0.32, 0.12, { a: 0.003, d: 0.3, s: 0.6, r: 0.15 });
      tone('triangle', 'F3', 0.24, 0.3, 0.4);
      break;
    case 'loot':
      ['G5', 'C6', 'E6'].forEach((m, i) => tone('p25', m, i * 0.045, 0.05, 0.2));
      bell('G6', 0.14, 0.18, 0.3);
      break;
    case 'chest':
      noise(c, out, t, 0.12, 'lowpass', 400, 0.6, 'sfx', 1500);
      kick(c, out, t, 0.6, 'sfx');
      ['Bb5', 'D6', 'F6', 'Bb6'].forEach((m, i) => bell(m, 0.1 + i * 0.05, 0.22, 0.5));
      break;
    case 'select':
      tone('p125', 1320, 0, 0.025, 0.16, { a: 0.001, d: 0.02, s: 0.5, r: 0.015 }, 1760);
      break;
    case 'blip':    // one soft square-wave tick per couple of letters while dialogue types
      tone('p25', 990, 0, 0.012, 0.05, { a: 0.001, d: 0.012, s: 0.3, r: 0.01 });
      break;
    case 'upgrade':
      for (const [at, pk] of [[0, 1], [0.13, 0.55]] as const) {
        for (const [f, g] of [[2210, 0.22], [3180, 0.14], [5470, 0.08]] as const) {
          tone('sine', f, at, 0.01, g * pk, { a: 0.001, d: 0.28, s: 0, r: 0.15 });
        }
        noise(c, out, t + at, 0.03, 'highpass', 5000, 0.4 * pk, 'sfx');
      }
      break;
    case 'region': {
      const sw: Env = { a: 0.25, d: 0.8, s: 0.6, r: 0.5 };
      ['D5', 'F#5', 'A5', 'E6'].forEach((m, i) => tone('p50', m, i * 0.04, 0.8, 0.09, sw));
      tone('triangle', 'D3', 0, 0.9, 0.35, sw);
      bell('A6', 0.3, 0.12, 0.6);
      break;
    }
    // big-world: boat sounds (embark, landfall, sea swell).
    case 'embark':
      noise(c, out, t, 0.45, 'lowpass', 1800, 0.35, 'sfx', 300);
      tone('triangle', 'G3', 0.02, 0.05, 0.3, { a: 0.002, d: 0.1, s: 0, r: 0.05 });
      tone('triangle', 'D3', 0.12, 0.05, 0.25, { a: 0.002, d: 0.1, s: 0, r: 0.05 });
      ['G5', 'B5', 'D6'].forEach((m, i) => bell(m, 0.18 + i * 0.06, 0.1, 0.3));
      break;
    case 'land':
      noise(c, out, t, 0.25, 'lowpass', 900, 0.25, 'sfx', 200);
      tone('triangle', 'C3', 0.04, 0.06, 0.3, { a: 0.002, d: 0.12, s: 0, r: 0.05 });
      break;
    case 'wave':
      noise(c, out, t, 1.6, 'bandpass', 380, 0.09, 'sfx', 900, 0.6, 0.7);
      noise(c, out, t + 0.6, 1.3, 'lowpass', 1200, 0.06, 'sfx', 250, 1, 0.3);
      break;
    case 'victory': {
      ['C5', 'E5', 'A5', 'G5'].forEach((m, i) => tone('p25', m, i * 0.09, 0.07, 0.24));
      const s1: Env = { a: 0.003, d: 0.15, s: 0.6, r: 0.06 };
      ['F5', 'A5', 'C6'].forEach((m, j) => tone(j === 2 ? 'p25' : 'p50', m, 0.36, 0.15, j === 2 ? 0.22 : 0.1, s1));
      ['G5', 'B5', 'D6'].forEach((m, j) => tone(j === 2 ? 'p25' : 'p50', m, 0.54, 0.15, j === 2 ? 0.22 : 0.1, s1));
      const end: Env = { a: 0.004, d: 0.4, s: 0.55, r: 0.25 };
      ['G5', 'C6', 'E6'].forEach((m, j) => tone(j === 2 ? 'p25' : 'p50', m, 0.72, 0.5, j === 2 ? 0.24 : 0.1, end));
      tone('triangle', 'F3', 0.36, 0.15, 0.35);
      tone('triangle', 'G3', 0.54, 0.15, 0.35);
      tone('triangle', 'C3', 0.72, 0.5, 0.4, end);
      break;
    }
  }
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export function initAudio(): void {
  try {
    if (!ctx) {
      const Ctor = getCtor();
      if (!Ctor) return;
      // 'playback': larger output buffers. Phones under load underrun (crackle) with the default
      // low-latency 'interactive' buffers; a few tens of ms more latency on a tap sound is fine here.
      try { ctx = new Ctor({ latencyHint: 'playback' }); } catch { ctx = new Ctor(); }
      buildGraph(ctx);
      // A context the OS (or our own suspend) stops must stay stopped while the app is away.
      const c = ctx;
      try { c.addEventListener('statechange', () => { if (background && c.state === 'running') holdSilent(); }); } catch { /* old engines */ }
    }
    if (background) { holdSilent(); return; }
    if (muted) { if (ctx.state === 'running') void ctx.suspend().catch(() => {}); preloadMusic(); return; }
    wake();
    if (ctx.state !== 'running') retryStart();
    // After the title's first notes are placed (wake -> tick, 1 s lookahead): compile the battle
    // themes now, under the splash, so the first fight's music starts at once.
    preloadMusic();
  } catch {
    /* audio unavailable; stay silent */
  }
}

let preloaded = false;
/** Compile the battle themes ahead of the first fight (boot calls initAudio under the title
 *  splash). Idempotent; a theme that fails here still compiles on first play. */
export function preloadMusic(): void {
  if (preloaded) return;
  preloaded = true;
  preloadScores();
}

export function setMuted(m: boolean): void {
  try {
    muted = m;
    if (!ctx || !master) return;
    const now = ctx.currentTime;
    master.gain.cancelScheduledValues(now);
    master.gain.setTargetAtTime(m ? 0 : 1, now, 0.02);
    if (m) {
      syncMusic();
      setTimeout(() => { if (muted && ctx) void ctx.suspend().catch(() => {}); }, 120);
    } else {
      wake();
    }
  } catch { /* ignore */ }
}

export function setMusicEnabled(on: boolean): void {
  try {
    musicOn = on;
    if (!ctx) return;
    applyLevels(0.05);
    syncMusic();
  } catch { /* ignore */ }
}

/** The player's volumes for rain, music and battle sounds. Safe before initAudio and during a drag. */
export function setMix(m?: Partial<Mix> | null): void {
  try {
    mix = cleanMix(m);
    applyLevels(0.03);
  } catch { /* ignore */ }
}

/** Legacy entry point: 1.0 track names map onto the music context. */
export function setMusic(track: Track | null): void {
  try {
    musicWanted = track !== null;
    switch (track) {
      case 'title': case 'prologue': case 'camp': state.scene = track; break;
      case 'overworld': state.scene = 'world'; state.inBattle = false; state.boss = false; break;
      case 'battle': state.scene = 'world'; state.inBattle = true; state.boss = true; break;
    }
    if (ctx) syncMusic();
  } catch { /* ignore */ }
}

/** Feed the music director with world state. Partial updates merge; cheap to
 *  call every frame. Fields: scene, area (region index or biome name), biome,
 *  danger 0..1, atSea, inTown, port, inDungeon, dread, inBattle, battleKind,
 *  boss, blend ({ to, mix } across a border band, or null). See
 *  docs/music-design.md for the selection and transition rules. */
export function setMusicContext(next: Partial<MusicContext>): void {
  try {
    for (const k of Object.keys(next) as Array<keyof MusicContext>) {
      const v = next[k];
      if (v !== undefined) (state as unknown as Record<string, unknown>)[k] = v;
    }
  } catch { /* ignore */ }
}

/** Settings → Battle music. Off keeps the area's tune playing through fights (see Director). */
export function setBattleMusic(on: boolean): void {
  state.battleMusic = on;
}

/** Weather at the party, every frame (t390u): drives the rain ambience and lets the music give way
 *  to it. null = no weather (title, prologue). Respects mute (it plays through the master bus). */
export function setWeatherAudio(w: (RainParams & { rainTheme?: boolean }) | null): void {
  try {
    weather = w ? { precip: w.precip, wet: w.wet, storm: w.storm, inTown: w.inTown, sinceRain: w.sinceRain, bolts: w.bolts } : { ...QUIET, bolts: weather.bolts };
    state.weather = rainy() ? 'rain' : 'clear';
    state.rainTheme = !!w?.rainTheme;
    rain?.set(weather);
  } catch { /* ignore */ }
}

/** Return false to keep the original sound cues when music is disabled. */
export function classChangeFanfare(cue: FanfareCue): boolean {
  if (!fanfare || !musicAudible() || !mix.music || background || !running()) return false;
  fanfare.cue(cue);
  return true;
}

export function sfx(name: Sfx, distant = false): void {
  try {
    if (muted || !ctx || !sfxBus || !running()) return;
    const now = ctx.currentTime;
    const last = lastSfx[name];
    if (last !== undefined && now - last < 0.04 && now >= last) return;
    lastSfx[name] = now;
    playSfx(ctx, distant && distantSfx ? distantSfx : sfxBus, name);
  } catch { /* ignore */ }
}

/**
 * The app went to the background or the screen turned off (true), or came back (false). Music and
 * sound effects stop at once; coming back resumes them only if sound is on (setMuted) — music on/off
 * is honoured by the scheduler. Idempotent, so overlapping lifecycle events (visibilitychange,
 * pagehide, native pause / appStateChange) can all call it without double suspends or resumes.
 */
export function setAppBackground(away: boolean): void {
  try {
    if (away === background) {
      if (away) holdSilent();
      return;
    }
    background = away;
    if (away) holdSilent();
    else wake();
  } catch { /* ignore */ }
}

/** True while the app is backgrounded (tests, debug). */
export function audioInBackground(): boolean { return background; }

/** The context state, or null before the first initAudio (tests, debug). */
export function audioState(): string | null { return ctx ? ctx.state : null; }

export function suspendAudio(): void { setAppBackground(true); }

export function resumeAudio(): void { setAppBackground(false); }

// ---------------------------------------------------------------------------
// Music lab hooks (debug audition page only)
// ---------------------------------------------------------------------------

export const musicLab = {
  /** Take over from the director: play a theme (null = silence) at an energy. */
  audition(theme: ThemeId | null, energy = 0): void {
    audition = { theme, energy };
    initAudio();
  },
  transition(theme: ThemeId, kind: TransitionKind): void {
    initAudio();
    if (!audition) audition = { theme, energy: 0 };
    audition.theme = theme;
    try { engine?.play(theme, kind); } catch { /* ignore */ }
  },
  setEnergy(e: number): void { if (audition) audition.energy = e; },
  /** Texture fullness 0.4..1 (what a border blend does near the handover). */
  setPresence(p: number): void { try { engine?.setPresence(p); } catch { /* ignore */ } },
  /** Give control back to the game's director. */
  release(): void { audition = null; },
  distantTheme(): ThemeId | null { return distantBattle?.theme ?? null; },
  info(): EngineInfo | null { return engine ? engine.info() : null; },
  context(): MusicContext { return { ...state }; },
};

/** True in debug APKs (applicationId ends in .debug) or with ?music-debug. */
export async function musicLabAllowed(): Promise<boolean> {
  try {
    const g = globalThis as unknown as {
      location?: Location;
      Capacitor?: { Plugins?: { App?: { getInfo?: () => Promise<{ id?: string }> } } };
    };
    if (g.location && /music-debug|#music/.test(g.location.search + g.location.hash)) return true;
    const info = await g.Capacitor?.Plugins?.App?.getInfo?.();
    return !!info?.id?.endsWith('.debug');
  } catch {
    return false;
  }
}

/** Open the music lab overlay (lazy-loaded; only reachable from debug entry points). */
export function openMusicLab(): void {
  void import('./music/debug').then(m => m.openMusicLab()).catch(() => {});
}

try {
  const loc = (globalThis as { location?: Location }).location;
  if (loc && /music-debug|#music/.test(loc.search + loc.hash)) openMusicLab();
} catch { /* ignore */ }
