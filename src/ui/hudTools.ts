// The HUD tools (Todd 2026-12-27: "put them into a three dots menu that's collapsible and expandable"): one ⋯ button
// under the gear opens a list of them by name. The two that are worked with a finger, look around and zoom, close
// the list and stay on until Done or Back, with the room they need: the whole world view, or a tall slider.
// main.ts wires them to the world.
import { pushBack } from './backstack';

export interface ToolMenu { readonly open: boolean; close(): void }

/**
 * The ⋯ button and its list: starts closed; ⋯, a tap outside, Back or picking a tool closes it. The tap that
 * closes it does nothing else on `world`, where it would send the party off.
 */
export function initToolMenu(toggle: HTMLElement, list: HTMLElement, world: EventTarget, page: EventTarget = document): ToolMenu {
  let release: (() => void) | null = null;
  const show = (open: boolean) => { list.hidden = !open; toggle.setAttribute('aria-expanded', String(open)); };
  function close() {
    if (!release) return;
    show(false);
    release(); release = null;
  }
  show(false);
  toggle.addEventListener('click', () => {
    if (release) { close(); return; }
    show(true);
    release = pushBack({ name: 'hud-tools', close });
  });
  // Bubbling, so the tool's own click handler has run.
  list.addEventListener('click', e => { if ((e.target as Element).closest('button')) close(); });
  page.addEventListener('pointerdown', e => {
    const t = e.target as Node;
    if (!release || list.contains(t) || toggle.contains(t)) return;
    close();
    if (t === world) e.stopPropagation();
  }, true);
  return { get open() { return !!release; }, close };
}

export type ToolMode = 'look' | 'zoom';
export interface ModeHost { start(mode: ToolMode): void; end(mode: ToolMode): void }

/** The tool that is on, one at a time, until Done, Back or `end`. */
export function createToolMode(host: ModeHost) {
  let mode: ToolMode | null = null, release: (() => void) | null = null;
  function end() {
    if (!mode) return;
    const was = mode;
    mode = null;
    release?.(); release = null;
    host.end(was);
  }
  return {
    get mode() { return mode; },
    start(next: ToolMode) {
      if (mode === next) return;
      end();
      mode = next;
      release = pushBack({ name: `tool-${next}`, close: end });
      host.start(next);
    },
    end,
  };
}

/**
 * Must looking around end now? A fight that begins takes the camera, unless Peaceful View keeps it; picked during
 * a fight, it circles that fight (fight-view.ts). A scene, a building or the way to the map ends it too (`free`).
 */
export const lookOver = (was: { fighting: boolean }, now: { fighting: boolean; peaceful: boolean; free: boolean }) =>
  !now.free || (now.fighting && !was.fighting && !now.peaceful);

export interface ZoomHost {
  /** Length of the scale, and where the camera is on it: 0 closest. */
  span: number;
  place(): number;
  /** Dragged to `place` (live). */
  drag(place: number): void;
  /** Let go: the camera settles. */
  settle(): void;
  /** One stop out (1) or in (-1). */
  step(dir: 1 | -1): void;
}

/** The slider's top and height: at mid-height of a screen `h` tall, kept (and shortened) between `top` and `bottom`. */
export function fitSlider(h: number, top: number, bottom: number) {
  const height = Math.round(Math.max(150, Math.min(340, Math.max(210, h * 0.38), bottom - top)));
  return { top: Math.round(Math.max(top, Math.min(bottom - height, (h - height) / 2))), height };
}

/** The slider: − (see more) at the top, + (closer) at the bottom; drag anywhere on the track. */
export function initZoomSlider(el: { track: HTMLElement; thumb: HTMLElement; out: HTMLElement; in: HTMLElement }, host: ZoomHost) {
  const { track, thumb } = el;
  let held: number | null = null, shown = -1;
  const draw = (place: number) => {
    const pct = Math.round(place / host.span * 1000) / 10;
    if (pct === shown) return;
    shown = pct;
    thumb.style.bottom = `${pct}%`;
    track.setAttribute('aria-valuenow', String(Math.round(pct)));
  };
  /** The thumb's middle runs the whole track. */
  const at = (e: PointerEvent) => {
    const r = track.getBoundingClientRect();
    return Math.max(0, Math.min(1, (r.bottom - e.clientY) / r.height)) * host.span;
  };
  const move = (e: PointerEvent) => { const p = at(e); host.drag(p); draw(p); };
  function drop() {
    if (held === null) return;
    held = null;
    track.classList.remove('held');
    host.settle();
  }
  track.addEventListener('pointerdown', e => {
    if (held !== null) return;
    e.preventDefault();
    try { track.setPointerCapture(e.pointerId); } catch { /* a synthetic pointer */ }
    held = e.pointerId;
    track.classList.add('held');
    move(e);
  });
  track.addEventListener('pointermove', e => { if (e.pointerId === held) move(e); });
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) track.addEventListener(name, e => { if (e.pointerId === held) drop(); });
  el.out.addEventListener('click', () => host.step(1));
  el.in.addEventListener('click', () => host.step(-1));
  track.addEventListener('keydown', e => {
    const dir = e.key === 'ArrowUp' ? 1 : e.key === 'ArrowDown' ? -1 : 0;
    if (dir) { e.preventDefault(); host.step(dir); }
  });
  return {
    /** Each frame while it shows: follow a pinch, a double tap or the camera settling (not under the thumb). */
    sync() { if (held === null) draw(host.place()); },
    drop,
    get held() { return held !== null; },
  };
}
