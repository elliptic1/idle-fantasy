// The audio button in the HUD tools (Todd 2026-12-25): one slider each for the rain, the music and the
// battle sounds, over the running game so every change is heard at once. 100% is the normal level.
import { cleanMix, MIX_MAX, type Mix } from '../audio';
import { pushBack } from './backstack';

const ROWS: [keyof Mix, string][] = [['rain', 'Rain & weather'], ['music', 'Music'], ['battle', 'Battle & effects']];

export interface MixerHost {
  /** What the sliders show: 0 for a channel switched off in Settings. */
  levels(): Mix;
  /** A slider moved (live, many times a drag). */
  change(channel: keyof Mix, level: number): void;
  /** The slider was let go: save. */
  commit(channel: keyof Mix, level: number): void;
}

export function initAudioMixer(btn: HTMLElement, panel: HTMLElement, host: MixerHost): void {
  let release: (() => void) | null = null;
  const inputs = ROWS.map(([id, label]) => {
    const row = document.createElement('label'), name = document.createElement('span'), pct = document.createElement('output'), input = document.createElement('input');
    row.className = 'mixer-row';
    name.textContent = label;
    input.type = 'range'; input.min = '0'; input.max = String(MIX_MAX * 100); input.step = '10';
    input.setAttribute('aria-label', `${label} volume`);
    const show = () => { pct.textContent = input.value === '0' ? 'Off' : `${input.value}%`; input.setAttribute('aria-valuetext', pct.textContent); };
    // Moving one slider can switch the sound back on, which moves the others off zero.
    input.addEventListener('input', () => { host.change(id, Number(input.value) / 100); sync(); });
    input.addEventListener('change', () => host.commit(id, Number(input.value) / 100));
    row.append(name, pct, input);
    panel.append(row);
    return { id, input, show };
  });
  function sync() {
    const mix = cleanMix(host.levels());
    for (const { id, input, show } of inputs) { input.value = String(Math.round(mix[id] * 100)); show(); }
  }
  function close() {
    panel.hidden = true;
    btn.setAttribute('aria-expanded', 'false');
    release?.(); release = null;
  }
  btn.addEventListener('click', () => {
    if (!panel.hidden) { close(); return; }
    sync();
    panel.hidden = false;
    btn.setAttribute('aria-expanded', 'true');
    release = pushBack({ name: 'audio-mixer', close });
  });
  // A tap anywhere else puts it away.
  document.addEventListener('pointerdown', e => {
    const t = e.target as Node;
    if (!panel.hidden && !panel.contains(t) && !btn.contains(t)) close();
  }, true);
  // Arrow keys on a slider set the volume; they must not steer the party too (main.ts, window).
  panel.addEventListener('keydown', e => e.stopPropagation());
}
