// Music lab: a small audition overlay for every theme. Lazy-loaded only from
// `?music-debug` / `#music` in the URL or the Settings button in debug APKs,
// so release players never see it. Plain DOM, no styles leak (scoped ids).

import { musicLab } from '../audio';
import { BASE_THEME_IDS, THEMES } from './themes';
import { baseTheme, isRegion, variantId } from './variants';
import type { ThemeId } from './types';
import type { TransitionKind } from './engine';
import { pushBack } from '../ui/backstack';

const GROUPS: Array<[string, ThemeId[]]> = [
  ['Menus', ['title', 'prologue', 'camp']],
  ['Lands', ['meadow', 'forest', 'desert', 'swamp', 'snow', 'volcanic', 'shoals', 'steppe', 'crater', 'veil']],
  ['Places', ['town', 'port', 'dungeon', 'ocean', 'airship']],
  ['Danger', ['dread', 'maelstrom']],
  ['Battle', ['battle', 'seaBattle', 'guardian', 'seaGuardian']],
];

let open = false;
let closeLab: (() => void) | null = null;

// Edge to edge (Todd, 2026-12-11: "its controls are up off the top of the screen under the status
// bar and I can't close it"). The lab used to sit at a bare top:8px, so on Android edge to edge it
// slid under the status bar / cutout. It now uses the same --sa-* insets as the HUD (theme.css),
// with fallbacks in case the lab is opened on a page without theme.css, clears the gesture / nav
// bar at the bottom, scrolls inside the safe area, and keeps its Close bar pinned at the top.
const SA = (side: 'top' | 'right' | 'bottom' | 'left') =>
  `var(--sa-${side}, max(env(safe-area-inset-${side}, 0px), var(--safe-area-inset-${side}, 0px)))`;

/** The lab's scoped stylesheet (exported for tests). */
export const MUSIC_LAB_CSS = `#music-lab{position:fixed;z-index:99999;box-sizing:border-box;
top:calc(${SA('top')} + 8px);right:calc(${SA('right')} + 8px);
width:min(360px,calc(100vw - ${SA('left')} - ${SA('right')} - 16px));
max-height:calc(100dvh - ${SA('top')} - ${SA('bottom')} - 16px);overflow:auto;overscroll-behavior:contain;
background:#14121cee;color:#f2ead8;font:13px/1.35 system-ui,sans-serif;border:1px solid #6b5b95;border-radius:10px;
padding:0 12px 10px;box-shadow:0 6px 24px #0008}
#music-lab .ml-head{position:sticky;top:0;z-index:1;display:flex;align-items:center;gap:8px;margin:0 -12px;padding:8px 12px 6px;background:#14121c;border-bottom:1px solid #6b5b9566}
#music-lab .ml-head h2{flex:1;min-width:0}
#music-lab .ml-close{min-width:44px;min-height:40px;font-weight:700}
#music-lab button,#music-lab select{font:inherit;color:#f2ead8;background:#2a2540;border:1px solid #6b5b95;border-radius:6px;padding:5px 8px;margin:2px}
#music-lab button:active{background:#4a3f70}#music-lab .row{display:flex;flex-wrap:wrap;align-items:center;gap:4px;margin:6px 0}
#music-lab dl{display:grid;grid-template-columns:auto 1fr;gap:2px 10px;margin:6px 0}#music-lab dt{color:#b9a8e8}#music-lab dd{margin:0}
#music-lab h2{font-size:15px;margin:0}#music-lab small{color:#c8bfa8}`;

/** True while the lab is open. */
export const musicLabOpen = () => open;

/** Close the lab (Close button, Android Back / Escape via the back stack): hands music back to the game. */
export function closeMusicLab(): void {
  closeLab?.();
}

export function openMusicLab(): void {
  if (open || typeof document === 'undefined') return;
  open = true;
  const root = document.createElement('div');
  root.id = 'music-lab';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', 'Music lab');
  const css = document.createElement('style');
  css.textContent = MUSIC_LAB_CSS;
  root.append(css);

  let iv = 0;
  // System Back closes the lab first (src/ui/backstack.ts), the same way the Close button does.
  const releaseBack = pushBack({ name: 'music-lab', close: () => closeLab?.() });
  closeLab = () => {
    if (!open) return;
    open = false;
    closeLab = null;
    releaseBack();
    window.clearInterval(iv);
    musicLab.release();
    root.remove();
  };

  const head = div('ml-head');
  const h = document.createElement('h2');
  h.textContent = 'Music lab';
  const close = btn('✕ Close', () => closeLab?.());
  close.className = 'ml-close';
  close.setAttribute('aria-label', 'Close music lab');
  head.append(h, close);
  root.append(head);

  const sel = document.createElement('select');
  sel.setAttribute('aria-label', 'Theme');
  for (const [g, ids] of GROUPS) {
    const og = document.createElement('optgroup');
    og.label = g;
    for (const id of ids) {
      if (!THEMES[id]) continue;
      const o = document.createElement('option');
      o.value = id;
      o.textContent = THEMES[id].title;
      og.append(o);
    }
    sel.append(og);
  }
  // Any theme not in a group (future additions). Region night/battle versions use the Version picker.
  for (const id of BASE_THEME_IDS) if (!GROUPS.some(([, ids]) => ids.includes(id))) {
    const o = document.createElement('option'); o.value = id; o.textContent = THEMES[id].title; sel.append(o);
  }
  sel.value = 'meadow';

  // Lands and the ocean come in three versions of one tune (src/music/variants.ts).
  const ver = document.createElement('select');
  ver.setAttribute('aria-label', 'Version');
  for (const [v, label] of [['day', '☀ Day'], ['night', '☾ Night'], ['battle', '⚔ Battle']]) {
    const o = document.createElement('option'); o.value = v; o.textContent = label; ver.append(o);
  }
  ver.value = 'day';
  let shownVer = 'day';

  let energy = 0;
  let battleFrom: ThemeId | null = null;
  const cur = (): ThemeId => {
    const id = sel.value as ThemeId;
    return isRegion(id) && ver.value !== 'day' ? variantId(id, ver.value as 'night' | 'battle') : id;
  };
  // Switching version while a region plays moves to it the way the game would: a crossfade between
  // day and night, a stinger into battle, a resume out of it.
  ver.addEventListener('change', () => {
    const was = shownVer;
    shownVer = ver.value;
    if (!musicLab.info()?.theme || !isRegion(sel.value)) return;
    musicLab.transition(cur(), ver.value === 'battle' ? 'stinger' : was === 'battle' ? 'resume' : 'fade');
  });
  const row1 = div('row');
  row1.append(sel, ver, btn('▶ Play', () => musicLab.audition(cur(), energy)), btn('■ Stop', () => musicLab.audition(null)));
  const row2 = div('row');
  row2.append(document.createTextNode('Transition to selection:'));
  for (const [label, kind] of [['pivot (bar)', 'bar'], ['cut', 'cut'], ['stinger', 'stinger'], ['resume', 'resume'], ['crossfade', 'fade']] as Array<[string, TransitionKind]>) {
    row2.append(btn(label, () => musicLab.transition(cur(), kind)));
  }
  const row3 = div('row');
  const slider = document.createElement('input');
  slider.type = 'range'; slider.min = '0'; slider.max = '1'; slider.step = '0.05'; slider.value = '0';
  slider.setAttribute('aria-label', 'Danger');
  const sv = document.createElement('span');
  sv.textContent = '0.00';
  slider.addEventListener('input', () => { energy = Number(slider.value); sv.textContent = energy.toFixed(2); musicLab.setEnergy(energy); });
  row3.append(document.createTextNode('Danger'), slider, sv);
  const pres = document.createElement('input');
  pres.type = 'range'; pres.min = '0.4'; pres.max = '1'; pres.step = '0.05'; pres.value = '1';
  pres.setAttribute('aria-label', 'Border presence');
  pres.addEventListener('input', () => musicLab.setPresence(Number(pres.value)));
  row3.append(document.createTextNode('Border thin→full'), pres);
  const row4 = div('row');
  const battle = btn('⚔ Battle: off', () => {
    const info = musicLab.info();
    if (battleFrom === null) {
      battleFrom = (info?.theme ?? cur()) as ThemeId;
      // The region's own battle version, as in the game; the shared themes elsewhere.
      const place = baseTheme(battleFrom);
      musicLab.transition(isRegion(place) ? variantId(place, 'battle') : place === 'maelstrom' ? 'seaBattle' : 'battle', 'stinger');
      battle.textContent = '⚔ Battle: on';
    } else {
      musicLab.transition(battleFrom, 'resume');
      battleFrom = null;
      battle.textContent = '⚔ Battle: off';
    }
  });
  const boss = btn('Guardian', () => {
    const from = (musicLab.info()?.theme ?? cur()) as ThemeId;
    battleFrom = battleFrom ?? from;
    const place = baseTheme(from);
    musicLab.transition(place === 'ocean' || place === 'maelstrom' ? 'seaGuardian' : 'guardian', 'stinger');
    battle.textContent = '⚔ Battle: on';
  });
  row4.append(battle, boss, btn('Hand back to game', () => { musicLab.release(); }));

  const dl = document.createElement('dl');
  const fields = ['Theme', 'Key / mode', 'Tempo', 'Meter', 'Section', 'Chord', 'Bar', 'Loop', 'Energy', 'Transition', 'Mood', 'Leitmotif'];
  const dds: Record<string, HTMLElement> = {};
  for (const f of fields) {
    const dt = document.createElement('dt'); dt.textContent = f;
    const dd = document.createElement('dd'); dd.textContent = '-';
    dds[f] = dd;
    dl.append(dt, dd);
  }
  const note = document.createElement('small');
  note.textContent = 'Tap Play once to unlock audio. Music/Sound toggles in Settings still apply.';
  root.append(row1, row2, row3, row4, dl, note);
  document.body.append(root);

  iv = window.setInterval(() => {
    const i = musicLab.info();
    if (!i || !i.theme) { dds.Theme.textContent = '(silent)'; return; }
    dds.Theme.textContent = i.title;
    dds['Key / mode'].textContent = i.key;
    dds.Tempo.textContent = `${i.bpm} bpm`;
    dds.Meter.textContent = i.meter;
    dds.Section.textContent = i.section;
    dds.Chord.textContent = i.chord;
    dds.Bar.textContent = `${i.bar} / ${i.bars}`;
    dds.Loop.textContent = `${i.loopSeconds.toFixed(0)} s`;
    dds.Energy.textContent = i.energy.toFixed(2);
    dds.Transition.textContent = i.transition;
    dds.Mood.textContent = i.mood;
    dds.Leitmotif.textContent = i.motif;
  }, 250);
}

function btn(label: string, fn: () => void): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = label;
  b.addEventListener('click', fn);
  return b;
}
function div(cls: string): HTMLDivElement {
  const d = document.createElement('div');
  d.className = cls;
  return d;
}
