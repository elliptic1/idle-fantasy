// Weather (t389u): a deterministic, seeded roll per region and time bucket (world seed, region,
// palette, wall-clock bucket), so the offline sim, screenshots and two phones on the same save all
// agree. Rain in the woods, plains and fens; snow on Rimecrest and at altitude; mostly clear in the
// desert. A rainbow sometimes follows a daytime shower. WeatherState eases the rolled weather into
// what is drawn and heard (rain builds over ~20 s, clears over ~25 s).

export type Precip = 'rain' | 'snow' | null;
export interface Roll {
  precip: Precip;
  /** 0..1 how hard (0 when clear). */
  intensity: number;
  /** Grey cloud cover 0..1 (also on dry, overcast buckets). */
  cloud: number;
  /** Heavy rain with thunder. */
  storm: boolean;
}

/** One weather spell lasts a bucket. */
export const BUCKET_MS = 15 * 60_000;
/** A rainbow lasts this long into the first dry bucket after rain. */
export const RAINBOW_MS = 6 * 60_000;

/** Per palette (palettes.ts order): chance of rain or snow, and of a dry overcast spell. */
export const CLIMATE: { wet: number; cloudy: number; snow?: boolean }[] = [
  { wet: 0.24, cloudy: 0.16 },              // Sunpetal Downs: plains
  { wet: 0.32, cloudy: 0.2 },               // Briarwood: forest
  { wet: 0.03, cloudy: 0.06 },              // Amber Dunes: desert, mostly clear
  { wet: 0.34, cloudy: 0.24 },              // Moonfen: fen
  { wet: 0.42, cloudy: 0.2, snow: true },   // Rimecrest: snow
  { wet: 0.06, cloudy: 0.24 },              // Ember Ruins: ash skies, little rain
  { wet: 0.2, cloudy: 0.14 },               // Glasscoral Shoals
  { wet: 0.16, cloudy: 0.14 },              // Skyspire Steppe (snow up high)
  { wet: 0.1, cloudy: 0.12 },               // Starfall Crater
  { wet: 0.22, cloudy: 0.2 },               // Veilward Rim
  // Climates (2026-12-14).
  { wet: 0.55, cloudy: 0.25 },              // Emerald Jungle: tropical downpours
  { wet: 0.04, cloudy: 0.06 },              // Redstone Mesas: dry, clear
  { wet: 0.07, cloudy: 0.1 },               // Sunscar Canyons
  { wet: 0.36, cloudy: 0.22, snow: true },  // Frostpeak Range: snow
  { wet: 0.38, cloudy: 0.34 },              // Greyshingle Coast: grey and drizzly
];
/** Ground altitude (tiles) above which rain falls as snow. */
export const SNOW_LINE = 9;

export function mixHash(...n: number[]) {
  let h = 0x811c9dc5;
  for (const v of n) {
    h = Math.imul(h ^ (v | 0), 0x01000193);
    h = Math.imul(h ^ (h >>> 13), 0x5bd1e995);
    h ^= h >>> 15;
  }
  return (h >>> 0) / 4294967296;
}

export const bucketOf = (ms: number) => Math.floor(ms / BUCKET_MS);

/** The weather in a region during a bucket (pure). `alt` turns high rain into snow. */
export function rollWeather(seed: number, region: number, palette: number, bucket: number, alt = 0): Roll {
  const cl = CLIMATE[palette] ?? CLIMATE[0];
  const r = mixHash(seed, region, bucket, 0x7e1);
  if (r < cl.wet) {
    const intensity = 0.45 + 0.55 * mixHash(seed, region, bucket, 0x1a7);
    const snow = !!cl.snow || alt >= SNOW_LINE;
    return { precip: snow ? 'snow' : 'rain', intensity, cloud: 0.55 + intensity * 0.4, storm: !snow && intensity > 0.82 };
  }
  if (r < cl.wet + cl.cloudy) return { precip: null, intensity: 0, cloud: 0.35 + 0.3 * mixHash(seed, region, bucket, 0xc10), storm: false };
  return { precip: null, intensity: 0, cloud: 0, storm: false };
}

/** A rainbow after rain: the previous bucket rained, this one is dry, and (3 times in 5) the sky obliges. */
export function rainbowAt(seed: number, region: number, palette: number, ms: number, alt = 0) {
  const b = bucketOf(ms);
  if (ms - b * BUCKET_MS > RAINBOW_MS) return false;
  const now = rollWeather(seed, region, palette, b, alt), before = rollWeather(seed, region, palette, b - 1, alt);
  return before.precip === 'rain' && now.precip === null && mixHash(seed, region, b, 0xb0) < 0.6;
}

/** Some rainy days (one in three, per region and local day) play the soft rain theme. */
export function rainThemeDay(seed: number, region: number, day: number) {
  return mixHash(seed, region, day, 0x2a1) < 1 / 3;
}

// ---------------------------------------------------------------------------
// Debug override: ?weather=rain|rainsong|snow|storm|clear|rainbow and ?hour=19.5 and ?moon=180 (phase, degrees; or the debug settings
// button, kept in localStorage) so the rain can be heard and screenshots pinned.
// ---------------------------------------------------------------------------

/** 'rainsong' is rain with the rain theme; plain 'rain' is rain alone. */
export type ForceKind = 'rain' | 'rainsong' | 'storm' | 'snow' | 'clear' | 'rainbow';
export interface Forced { kind?: ForceKind; hour?: number; moon?: number }
const FORCE_KEY = 'idle-fantasy.weather-debug';

export function readForced(): Forced {
  const f: Forced = {};
  try {
    const raw = (globalThis as { localStorage?: Storage }).localStorage?.getItem(FORCE_KEY);
    if (raw) Object.assign(f, JSON.parse(raw));
  } catch { /* none */ }
  try {
    const q = new URLSearchParams((globalThis as { location?: Location }).location?.search ?? '');
    const k = q.get('weather');
    if (k && ['rain', 'rainsong', 'storm', 'snow', 'clear', 'rainbow'].includes(k)) f.kind = k as ForceKind;
    const h = q.get('hour');
    if (h !== null && Number.isFinite(+h)) f.hour = +h;
    const m = q.get('moon');
    if (m !== null && Number.isFinite(+m)) f.moon = +m;
  } catch { /* none */ }
  return f;
}

export function writeForced(f: Forced) {
  try {
    const ls = (globalThis as { localStorage?: Storage }).localStorage;
    if (!ls) return;
    if (f.kind === undefined && f.hour === undefined) ls.removeItem(FORCE_KEY);
    else ls.setItem(FORCE_KEY, JSON.stringify(f));
  } catch { /* private mode */ }
}

const CYCLE: (ForceKind | undefined)[] = [undefined, 'rain', 'rainsong', 'storm', 'snow', 'rainbow', 'clear'];
/** Step the debug weather: auto -> rain -> rain + theme -> storm -> snow -> rainbow -> clear -> auto. */
export function cycleForcedWeather() {
  const f = readForced();
  f.kind = CYCLE[(CYCLE.indexOf(f.kind) + 1) % CYCLE.length];
  writeForced(f);
  return f.kind ?? 'auto';
}
const HOURS: (number | undefined)[] = [undefined, 7, 12, 17.2, 22];
/** Step the debug clock: real time -> sunrise -> noon -> sunset -> night -> real time (December light). */
export function cycleForcedHour() {
  const f = readForced();
  f.hour = HOURS[(HOURS.indexOf(f.hour) + 1) % HOURS.length];
  writeForced(f);
  return f.hour === undefined ? 'real clock' : `${f.hour}h`;
}

function forcedRoll(k: ForceKind): { roll: Roll; rainbow: boolean } {
  switch (k) {
    case 'rain': case 'rainsong': return { roll: { precip: 'rain', intensity: 0.75, cloud: 0.85, storm: false }, rainbow: false };
    case 'storm': return { roll: { precip: 'rain', intensity: 1, cloud: 0.95, storm: true }, rainbow: false };
    case 'snow': return { roll: { precip: 'snow', intensity: 0.8, cloud: 0.8, storm: false }, rainbow: false };
    case 'rainbow': return { roll: { precip: null, intensity: 0, cloud: 0.1, storm: false }, rainbow: true };
    default: return { roll: { precip: null, intensity: 0, cloud: 0, storm: false }, rainbow: false };
  }
}

// ---------------------------------------------------------------------------
// Live state
// ---------------------------------------------------------------------------

export interface WeatherInput {
  seed: number; region: number; palette: number; alt: number;
  /** Wall clock (ms since epoch). */
  ms: number;
  /** Debug override, if any. */
  forced?: Forced;
}

/** What the renderer and the rain audio read each frame. */
export class WeatherState {
  /** Eased precipitation 0..1 and its kind (kept while it fades out). */
  wet = 0;
  precip: Precip = null;
  cloud = 0;
  storm = false;
  rainbow = 0;
  /** Seconds since the last rain stopped (Infinity until it has rained); birds and drips follow it. */
  sinceRain = Infinity;
  /** Lightning: flash brightness 0..1, and a counter the audio uses to roll thunder. */
  flash = 0;
  bolts = 0;
  /** Today's rainy spell plays the rain theme. */
  rainTheme = false;
  private first = true;
  private rng = 0x51ed;

  update(dt: number, inp: WeatherInput) {
    const f = inp.forced?.kind ? forcedRoll(inp.forced.kind) : null;
    const roll = f ? f.roll : rollWeather(inp.seed, inp.region, inp.palette, bucketOf(inp.ms), inp.alt);
    const bow = f ? f.rainbow : rainbowAt(inp.seed, inp.region, inp.palette, inp.ms, inp.alt);
    const day = Math.floor((inp.ms - new Date(inp.ms).getTimezoneOffset() * 60_000) / 86_400_000);
    const fk = inp.forced?.kind;
    this.rainTheme = fk === 'rainsong' ? true : fk === 'rain' || fk === 'storm' ? false : rainThemeDay(inp.seed, inp.region, day);
    // A save that opens mid-shower starts in it; changes after that ease in and out.
    // A snap holds through frames that do not move the clock (dt 0: the world drawn behind the title
    // splash): the first frame that plays is the place's weather now, not an ease from before.
    const k = this.first ? 1 : Math.min(1, dt / (roll.intensity > this.wet ? 20 : 25));
    const kc = this.first ? 1 : Math.min(1, dt / 12);
    if (dt > 0) this.first = false;
    if (roll.precip) this.precip = roll.precip;
    if (roll.intensity >= this.wet) this.wet += (roll.intensity - this.wet) * k;
    else this.wet = Math.max(roll.intensity, this.wet - Math.max((this.wet - roll.intensity) * k, dt * 0.02));
    if (this.wet < 0.01 && !roll.precip) { this.wet = 0; this.precip = null; }
    this.cloud += (roll.cloud - this.cloud) * kc;
    this.storm = roll.storm;
    const raining = this.precip === 'rain' && this.wet > 0.25;
    if (raining) this.sinceRain = 0;
    else if (this.sinceRain !== Infinity) this.sinceRain += dt;
    this.rainbow += ((bow && !raining ? 1 : 0) - this.rainbow) * Math.min(1, dt / 4);
    // Lightning about every 20-40 s in a storm.
    this.flash = Math.max(0, this.flash - dt * 3.5);
    if (this.storm && this.wet > 0.6) {
      this.rng = (Math.imul(this.rng, 1103515245) + 12345) >>> 0;
      if (this.rng / 4294967296 < dt / 28) { this.flash = 1; this.bolts++; }
    }
  }

  /** Teleports, warps and coming back to the app: jump straight to the place's weather now. */
  snap() { this.first = true; }
}
