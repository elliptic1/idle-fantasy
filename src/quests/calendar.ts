// Local-time period keys for dailies and weeklies (docs/quests-design.md §2.3).
// A day is a *calendar* day in the player's local zone, never "24 h since", so DST days of 23/25 h
// and timezone changes are handled by reading the local date and converting it to a day number.

export interface YMD { y: number; m: number; d: number }
/** Maps an instant (ms) to the local calendar date. */
export type Calendar = (ms: number) => YMD;

/** The device's local calendar (what the game uses). */
export const localCalendar: Calendar = ms => {
  const t = new Date(ms);
  return { y: t.getFullYear(), m: t.getMonth(), d: t.getDate() };
};

/** A calendar for a named IANA zone (tests; also handy for QA). */
export function zonedCalendar(timeZone: string): Calendar {
  const fmt = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
  return ms => {
    const parts = fmt.formatToParts(new Date(ms));
    const get = (t: string) => Number(parts.find(p => p.type === t)!.value);
    return { y: get('year'), m: get('month') - 1, d: get('day') };
  };
}

/** Local calendar date as a day number (days since 1970-01-01 of that date). */
export function dayKey(ms: number, cal: Calendar = localCalendar) {
  const { y, m, d } = cal(ms);
  return Math.round(Date.UTC(y, m, d) / 86_400_000);
}

/** 0 = Monday … 6 = Sunday, for a day key. */
export const weekday = (day: number) => (new Date(day * 86_400_000).getUTCDay() + 6) % 7;

/** Day key of the Monday that starts the week containing `ms`. */
export function weekKey(ms: number, cal: Calendar = localCalendar) {
  const d = dayKey(ms, cal);
  return d - weekday(d);
}

/**
 * Milliseconds until the local day key next changes (for "resets in 5h 12m"). Found by stepping,
 * so it is exact for any calendar, including 23/25 h DST days and 30-minute shifts.
 */
export function msUntilNextDay(ms: number, cal: Calendar = localCalendar) {
  const now = dayKey(ms, cal);
  let lo = ms, hi = ms + 26 * 3_600_000;
  if (dayKey(hi, cal) === now) return hi - ms; // clock oddity: report the bound
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    if (dayKey(mid, cal) === now) lo = mid; else hi = mid;
  }
  return hi - ms;
}

export function msUntilNextWeek(ms: number, cal: Calendar = localCalendar) {
  let t = ms, total = 0;
  const wk = weekKey(ms, cal);
  for (let k = 0; k < 8; k++) {
    const step = msUntilNextDay(t, cal);
    total += step; t += step;
    if (weekKey(t, cal) !== wk) return total;
  }
  return total;
}
