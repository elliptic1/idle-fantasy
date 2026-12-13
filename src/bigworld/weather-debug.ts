// Debug-build settings buttons to hear the rain and pin the light (t389u/t390u): next to the
// Music lab button (debug APKs, or ?music-debug in a browser). The browser also takes
// ?weather=rain|rainsong|storm|snow|rainbow|clear and ?hour=7.5.
import { cycleForcedHour, cycleForcedWeather, readForced } from './weather';

type Button = (label: string, className: string, onClick: () => void) => HTMLElement;

export function weatherDebugButtons(button: Button): HTMLElement[] {
  const f = readForced();
  const w: HTMLElement = button(`Weather: ${f.kind ?? 'auto'}`, 'nav-action', () => { w.textContent = `Weather: ${cycleForcedWeather()}`; });
  const h: HTMLElement = button(`Time: ${f.hour === undefined ? 'real clock' : `${f.hour}h`}`, 'nav-action', () => { h.textContent = `Time: ${cycleForcedHour()}`; });
  return [w, h];
}
