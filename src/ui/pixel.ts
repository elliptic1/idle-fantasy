// The 16-bit UI kit: one look for every menu, button, bar and dialog, matching the overworld
// (classic SNES-era RPG menus: blue gradient windows with a light pixel frame, bevelled buttons,
// a hand cursor). The look lives in theme.css as tokens + .px-* classes; these helpers build the
// DOM for them so screens never hand-roll styles:
//   PixelPanel   a framed window              PixelButton  a bevelled button (variants below)
//   PixelBar     a pixel meter (HP/XP/progress)  PixelDialog  a dialogue box with typewriter text
//   PixelTabBar  pixel icons + highlight box on the bottom tabs
// installPixelTheme() bundles the pixel font (no network), publishes the icons as CSS variables
// and snaps --px (one UI pixel) to the game canvas's integer scale.
// The pixel title face (Pixelify Sans, patched: tools/pixel-font.py) is declared in theme.css as Idle Pixel.
import { ModalQueue } from './overlayLayout';
import '@fontsource/atkinson-hyperlegible/latin-400.css';   // t398u: body text, numbers, buttons
import '@fontsource/atkinson-hyperlegible/latin-700.css';
import './theme.css';
import { FRAMES, frameUrl, ICONS, iconUrl, type IconName } from './icons';
import { pushBack } from './backstack';

/** Canvas text in the scene uses the same pixel font as the menus. */
export { PIXEL_FONT } from './font';

/**
 * Button looks. 'stone' is the default action, 'gold' the main call to action, 'xp' spends XP,
 * 'menu' a full-width menu entry (settings, toggles), 'chip' a small toggle/filter.
 */
export type ButtonVariant = 'stone' | 'gold' | 'xp' | 'menu' | 'chip';

const VARIANT_CLASS: Record<ButtonVariant, string> = {
  stone: 'px-btn', gold: 'px-btn px-btn--gold', xp: 'px-btn px-btn--xp', menu: 'px-btn px-btn--menu', chip: 'px-btn px-btn--chip',
};

/** Variant for the legacy class names screens still pass (buy, gold-button, nav-action, chip, xp-buy). */
export function variantOf(className: string): ButtonVariant {
  const c = ` ${className} `;
  if (c.includes(' gold-button ')) return 'gold';
  if (c.includes(' xp-buy ')) return 'xp';
  if (c.includes(' chip ')) return 'chip';
  if (c.includes(' nav-action ')) return 'menu';
  return 'stone';
}

/** A bevelled pixel button. `extra` keeps screen-specific hooks (e.g. 'buy found', 'q-skip'). */
export function PixelButton(label: string, variant: ButtonVariant, onClick?: () => void, extra = '') {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = `${VARIANT_CLASS[variant]}${extra ? ` ${extra}` : ''}`;
  b.textContent = label;
  if (onClick) b.addEventListener('click', onClick);
  return b;
}

/** A framed window. `tone` picks the window colour (theme.css .px-panel--<tone>). */
export function PixelPanel(className = '', tone?: 'gold' | 'green' | 'red' | 'purple' | 'dark', tag: keyof HTMLElementTagNameMap = 'div') {
  const el = document.createElement(tag);
  el.className = `px-panel${tone ? ` px-panel--${tone}` : ''}${className ? ` ${className}` : ''}`;
  return el;
}

/** A pixel meter. Returns the element and a setter (0..1). */
export function PixelBar(className = '', tone: 'gold' | 'xp' | 'hp' = 'gold') {
  const el = document.createElement('div');
  el.className = `px-bar px-bar--${tone}${className ? ` ${className}` : ''}`;
  el.setAttribute('role', 'progressbar');
  el.setAttribute('aria-valuemin', '0');
  el.setAttribute('aria-valuemax', '100');
  const fill = document.createElement('i');
  el.append(fill);
  const set = (v: number) => {
    const p = Math.round(Math.max(0, Math.min(1, v)) * 100);
    fill.style.width = `${p}%`;
    el.setAttribute('aria-valuenow', String(p));
  };
  set(0);
  return { el, set };
}

/** A pixel icon element (background image from the icon set, drawn at integer scale). */
export function PixelIcon(name: IconName, className = '') {
  const i = document.createElement('i');
  i.className = `px-icon px-icon--${name}${className ? ` ${className}` : ''}`;
  i.setAttribute('aria-hidden', 'true');
  return i;
}

const reducedMotion = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };

export interface Typewriter {
  /** True once every character is shown. */
  readonly done: boolean;
  /** Show the whole line now. */
  finish(): void;
  /** Stop the animation (the element keeps whatever is shown). */
  stop(): void;
}

/**
 * Typewriter reveal: characters appear at `cps` per second, with an optional soft blip every
 * other letter. The full text is set as the accessible name up front, so screen readers read it
 * at once; the hidden remainder keeps the box from reflowing while it types.
 */
export function typewrite(el: HTMLElement, text: string, opts: { cps?: number; blip?: () => void; onDone?: () => void } = {}): Typewriter {
  const cps = opts.cps ?? 45;
  const shown = document.createElement('span');
  const rest = document.createElement('span');
  rest.className = 'px-type-rest';
  rest.setAttribute('aria-hidden', 'true');
  shown.setAttribute('aria-hidden', 'true');
  el.replaceChildren(shown, rest);
  el.setAttribute('aria-label', text);
  const chars = [...text];
  let n = 0, raf = 0, stopped = false;
  const start = performance.now();
  const paint = (k: number) => {
    shown.textContent = chars.slice(0, k).join('');
    rest.textContent = chars.slice(k).join('');
  };
  const tw: Typewriter = {
    get done() { return n >= chars.length; },
    finish() {
      if (n >= chars.length) return;
      n = chars.length; paint(n); cancelAnimationFrame(raf); el.classList.add('is-done'); opts.onDone?.();
    },
    stop() { stopped = true; cancelAnimationFrame(raf); },
  };
  const tick = (now: number) => {
    if (stopped || !el.isConnected && now - start > 100) return;
    const want = Math.min(chars.length, Math.floor((now - start) / 1000 * cps));
    if (want > n) {
      for (let k = n; k < want; k++) if (k % 2 === 0 && /\S/.test(chars[k])) { opts.blip?.(); break; }
      n = want; paint(n);
    }
    if (n >= chars.length) { el.classList.add('is-done'); opts.onDone?.(); return; }
    raf = requestAnimationFrame(tick);
  };
  el.classList.remove('is-done');
  if (reducedMotion()) { n = chars.length; paint(n); el.classList.add('is-done'); queueMicrotask(() => opts.onDone?.()); }
  else { paint(0); raf = requestAnimationFrame(tick); }
  return tw;
}

/**
 * A dialogue box: optional portrait, speaker name and typewriter text, with a bobbing "more"
 * caret once the line is out. Tapping while it types shows the whole line; tapping again calls
 * `onNext` (like the classic menus). Returns the box and its typewriter.
 */
export function PixelDialog(opts: { speaker?: string; text: string; portrait?: HTMLElement; narrator?: boolean; blip?: () => void; onNext?: () => void; className?: string }) {
  const box = PixelPanel(`px-dialog${opts.narrator ? ' px-dialog--narrator' : ''}${opts.className ? ` ${opts.className}` : ''}`);
  if (opts.portrait) box.append(opts.portrait);
  const words = document.createElement('div');
  words.className = 'px-dialog-words';
  if (opts.speaker) { const s = document.createElement('strong'); s.textContent = opts.speaker; words.append(s); }
  const p = document.createElement('p');
  words.append(p);
  const more = PixelIcon('more', 'px-dialog-more');
  box.append(words, more);
  const tw = typewrite(p, opts.text, { blip: opts.blip, onDone: () => box.classList.add('is-done') });
  box.addEventListener('click', () => { if (!tw.done) tw.finish(); else opts.onNext?.(); });
  return { box, typewriter: tw };
}

const modalQueue = new ModalQueue<{ show: () => void }>();
/**
 * A modal pixel window over the game (job picker, info "?", class-change details): a dimmed
 * backdrop, a framed panel with a title and a close X. Tap the backdrop, the X, Escape or Back to
 * close. Returns the panel's body (fill it) and close().
 */
export function PixelModal(title: string, opts: { host?: HTMLElement; className?: string; onClose?: () => void } = {}) {
  const host = opts.host ?? document.getElementById('game') ?? document.body;
  const back = document.createElement('div');
  back.className = 'px-modal-back';
  const win = PixelPanel(`px-modal${opts.className ? ` ${opts.className}` : ''}`);
  win.setAttribute('role', 'dialog');
  win.setAttribute('aria-modal', 'true');
  win.setAttribute('aria-label', title);
  const head = document.createElement('div');
  head.className = 'px-modal-head';
  const h = document.createElement('h2');
  h.textContent = title;
  const x = PixelButton('', 'stone', undefined, 'icon-button px-modal-x');
  x.setAttribute('aria-label', 'Close');
  x.append(PixelIcon('close'));
  head.append(h, x);
  const body = document.createElement('div');
  body.className = 'px-modal-body';
  win.append(head, body);
  back.append(win);
  let open = true;
  let release = () => {};
  // Modal windows never stack (Todd 2026-12-12): a second one waits, unseen, until the first closes.
  const turn = { show: () => {
    // System Back and Escape close the topmost overlay (src/ui/backstack.ts, wired in main.ts).
    release = pushBack({ name: `modal:${title}`, close });
    host.append(back);
    queueMicrotask(() => x.focus());
  } };
  const close = () => {
    if (!open) return;
    open = false;
    release();
    back.remove();
    modalQueue.release(turn)?.show();
    opts.onClose?.();
  };
  x.addEventListener('click', close);
  back.addEventListener('click', e => { if (e.target === back) close(); });
  if (modalQueue.request(turn)) turn.show();
  return { body, close, window: win };
}

/** Tab icons per tab element id (the Quests tab is mounted by the quests module). */
const TAB_ICONS: Record<string, IconName> = { 'world-tab': 'world', heroes: 'heroes', gear: 'gear', map: 'map', 'quests-tab': 'quests', shop: 'shop', settings: 'settings', 'close-sheet': 'close' };

/**
 * Pixel tab bar: swaps each tab's glyph for its pixel icon. Safe to call again after a tab is
 * added (it only touches tabs it hasn't seen).
 */
export function PixelTabBar(root: ParentNode = document) {
  for (const [id, icon] of Object.entries(TAB_ICONS)) {
    const tab = root.querySelector<HTMLElement>(`#${id}`);
    if (!tab || tab.dataset.pxIcon) continue;
    tab.dataset.pxIcon = icon;
    const glyph = tab.querySelector('.tab-icon');
    const i = PixelIcon(icon, glyph ? 'tab-icon' : '');
    if (glyph) glyph.replaceWith(i);
    else {
      // Icon buttons (Shop, Settings, Close): drop the text glyph, keep any visible label.
      for (const n of [...tab.childNodes]) if (n.nodeType === Node.TEXT_NODE) n.remove();
      tab.prepend(i);
    }
  }
}

/** Publish the icons as CSS variables and keep --px on the canvas's integer scale. */
export function installPixelTheme(game: HTMLElement, canvasWidth = 180) {
  const css = Object.keys(ICONS).map(n => `--icon-${n}: ${iconUrl(n as IconName)};`).join('')
    + Object.keys(FRAMES).map(n => `--frame-${n}: ${frameUrl(n as keyof typeof FRAMES)};`).join('');
  const style = document.createElement('style');
  style.dataset.pixelIcons = '';
  style.textContent = `:root{${css}}`;
  document.head.append(style);
  const snap = () => {
    const w = game.getBoundingClientRect().width || innerWidth;
    // One UI pixel = the whole-number part of the game's canvas scale (2 css px on most phones).
    game.style.setProperty('--px', `${Math.max(1, Math.floor(w / canvasWidth))}px`);
  };
  snap();
  addEventListener('resize', snap);
  PixelTabBar();
}

const LEGACY = new Set(['gold-button', 'nav-action', 'chip', 'xp-buy']);
/**
 * PixelButton from a screen's semantic class list ('buy', 'gold-button small', 'chip on',
 * 'nav-action q-toggle'...): the look comes from the variant, the rest stay as layout hooks.
 */
export function pixelButtonFor(label: string, className: string, onClick?: () => void) {
  const extra = className.split(/\s+/).filter(c => c && !LEGACY.has(c)).join(' ');
  return PixelButton(label, variantOf(className), onClick, extra);
}
