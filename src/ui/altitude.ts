// The airship's altitude slider (Todd 2026-12-26: "let me control the altitude just for fun"): on the left
// edge while the party flies, up to climb and down to skim the land. It changes the view, not the trip.

export interface AltitudeHost {
  /** The altitude 0..1 and in paces over the ground; null while not flying. */
  altitude: { at: number; paces: number } | null;
  setAltitude(at: number): void;
}

/** Fills `panel`; the returned function shows, hides and refreshes it (call it each frame). */
export function initAltitude(panel: HTMLElement, world: AltitudeHost): () => void {
  const track = document.createElement('div'), input = document.createElement('input'), out = document.createElement('output');
  track.className = 'altitude-track';
  input.type = 'range'; input.min = '0'; input.max = '100'; input.step = '1';
  input.setAttribute('aria-label', 'Airship altitude');
  input.setAttribute('aria-orientation', 'vertical');
  track.append(input);
  panel.append(track, out);
  let shown = -1;
  const sync = () => {
    const a = world.altitude;
    if (panel.hidden !== !a) panel.hidden = !a;
    if (!a || a.at === shown) return;
    shown = a.at;
    input.value = String(Math.round(a.at * 100));
    out.textContent = String(a.paces);
    input.setAttribute('aria-valuetext', `${a.paces} paces up`);
  };
  input.addEventListener('input', () => { world.setAltitude(Number(input.value) / 100); sync(); });
  // Arrow keys on the slider set the altitude; they must not steer the ship too (main.ts, window).
  panel.addEventListener('keydown', e => e.stopPropagation());
  return sync;
}
