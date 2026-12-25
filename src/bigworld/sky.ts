// Day and night (t389u): the light follows the device's real local clock. Pure functions, so tests
// and screenshots can pin any hour; world.ts feeds the results to the ground renderer (sky gradient)
// and to its light pass (a multiply tint), and draws lit windows from them (stars, sun and moon: celestial.ts).
//
// The sun: sunrise and sunset move with the season (a ~9.5 h December day to a ~15 h June one, about
// 40° N), around a fixed 12:30 local solar noon. `sun` is a cheap elevation stand-in: 0 at the
// horizon, 1 at noon, down to -1 deep in the night. Warm skies peak right around the horizon.

export interface DayLight {
  /** Local hour 0..24 (fractional). */
  hour: number;
  /** Elevation stand-in, -1 (deep night) .. 0 (horizon) .. 1 (noon). */
  sun: number;
  /** 0..1 daylight (civil twilight in between). */
  day: number;
  /** 0..1 sunrise / sunset glow. */
  warm: number;
  /** 0..1 darkness. */
  night: number;
  /** 0..1 how visible the stars are. */
  stars: number;
  /** True before noon (sunrise colours are a touch pinker than sunset's). */
  morning: boolean;
}

export const smooth = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const lerp = (a: number[], b: number[], k: number) => a.map((v, i) => v + (b[i] - v) * k);

const NOON = 12.5;

/** Sunrise and sunset (local hours) for a day of the year (0 = Jan 1). */
export function sunTimes(doy: number) {
  const len = 12.25 + 2.75 * Math.cos((2 * Math.PI * (doy - 172)) / 365);
  return { rise: NOON - len / 2, set: NOON + len / 2 };
}

export function dayOfYear(d: Date) {
  return Math.floor((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(d.getFullYear(), 0, 1)) / 86_400_000);
}

/** The light at a local hour on a day of the year. */
export function dayLight(hour: number, doy: number): DayLight {
  const h = ((hour % 24) + 24) % 24;
  const { rise, set } = sunTimes(doy);
  let sun: number;
  if (h >= rise && h <= set) sun = Math.sin((Math.PI * (h - rise)) / (set - rise));
  else {
    const toRise = h < rise ? rise - h : rise + 24 - h, fromSet = h > set ? h - set : h + 24 - set;
    sun = -Math.min(1, Math.min(toRise, fromSet) / 1.6);
  }
  const day = smooth(-0.14, 0.2, sun);
  const night = 1 - smooth(-0.5, -0.04, sun);
  const warm = Math.max(0, 1 - Math.abs(sun - 0.03) / 0.24);
  return { hour: h, sun, day, warm: warm * warm * (3 - 2 * warm), night, stars: smooth(0.3, 0.85, night), morning: h < NOON };
}

/** The light right now on this device. */
export function dayLightNow(now = new Date()) {
  return dayLight(now.getHours() + now.getMinutes() / 60 + now.getSeconds() / 3600, dayOfYear(now));
}

const NIGHT_SKY = [[6, 8, 28], [16, 22, 56], [36, 42, 84]];
const DAWN_SKY = [[92, 96, 168], [238, 156, 150], [255, 196, 132]];
const DUSK_SKY = [[74, 70, 146], [234, 132, 110], [255, 170, 84]];
const GREY_SKY = [[118, 126, 140], [146, 152, 162], [172, 176, 184]];

/**
 * The sky gradient (top, middle, horizon) for a biome's day sky under this light and `cloud` cover
 * 0..1 (rain clouds grey it; sunsets still glow through a little).
 */
export function skyGradient(base: number[][], L: DayLight, cloud: number): number[][] {
  const warmSky = L.morning ? DAWN_SKY : DUSK_SKY;
  return base.map((c, i) => {
    let v = lerp(c, GREY_SKY[i], cloud * 0.86);
    v = lerp(v, warmSky[i], L.warm * (i === 0 ? 0.55 : 0.85) * (1 - cloud * 0.6));
    v = lerp(v, lerp(NIGHT_SKY[i], GREY_SKY[i].map(x => x * 0.22), cloud), L.night * 0.92);
    return v.map(Math.round);
  });
}

const NIGHT_TINT = [72, 86, 152], MOON_TINT = [138, 158, 216], MOON_HAZE = [120, 152, 204];

/**
 * Moonlight for the view from high above the land (`high` 0..1): sceneTint lifts the ground, so this
 * takes the same lift back out of the sky (it stays as dark) and turns the far haze silver-blue, which
 * parts the land from the sky at the horizon.
 */
export function moonlight(sky: number[][], haze: number[], L: DayLight, high: number) {
  const k = L.night * high;
  return {
    sky: sky.map(c => c.map((v, i) => Math.round(v * (1 + (NIGHT_TINT[i] / MOON_TINT[i] - 1) * k)))),
    haze: lerp(haze, MOON_HAZE, k * 0.7).map(Math.round),
  };
}

/** Whole-scene light (a multiply tint, 255 = unchanged); `high` 0..1: seen from far above, nights are moonlit. */
export function sceneTint(L: DayLight, cloud: number, high = 0): number[] {
  let t = [255, 255, 255];
  t = lerp(t, L.morning ? [255, 206, 186] : [255, 190, 146], L.warm * 0.9 * (1 - cloud * 0.5));
  t = lerp(t, lerp(NIGHT_TINT, MOON_TINT, high), L.night * 0.92);
  t = lerp(t, t.map((v, i) => v * [196, 202, 216][i] / 255), Math.min(1, cloud));
  return t.map(Math.round);
}

/** Multiply two tints (both 0..255). */
export const tintMul = (a: number[], b: number[]) => a.map((v, i) => Math.round((v * b[i]) / 255));

/** Window spots (sprite-local) on the town/port POI sprite in sprites.ts, lit at night. */
export const TOWN_WINDOWS: [number, number][] = [[-12, -7], [4, -10], [-2, -5]];
