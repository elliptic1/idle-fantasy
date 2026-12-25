// The quest story scroll (Todd 2026-12-13: "the text is kind of small ... make the whole presentation
// bigger, more ornate, and more fun to look at and read"). A near-full-screen parchment scroll that
// unrolls over the game: wooden rods with gold knobs, an illuminated border with jewelled corners
// (pixel art drawn on a canvas, used as a 9-slice border-image), the quest's title in the pixel title
// face, a drop cap, big typewriter text, the speaker's portrait on a ribbon, page gems, and candles
// in the corners. Floating dust and the candle flicker stop under prefers-reduced-motion.
// What a tap / Next / Skip / Back does lives in reader.ts; this file only draws.
import { PixelButton, typewrite, type Typewriter } from '../ui/pixel';
import { pushBack } from '../ui/backstack';
import { beatQuest, SPEAKER_NAME, STORY_TITLE, type Beat, type Speaker } from './story';
import { roman } from './reader';
import './scroll.css';

export interface ScrollOpts {
  /** Where the scroll goes (#game). */
  host: HTMLElement;
  portrait(who: Speaker): HTMLElement;
  blip(): void;
  /** A tap on the page, or Next / Done. */
  onTap(): void;
  onSkip(): void;
  /** System Back / Escape. */
  onBack(): void;
  /** The page finished typing by itself. */
  onRevealed(): void;
}

const reducedMotion = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = '') => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
};

// ---- pixel art (drawn once, at 1x, then scaled by --px with image-rendering: pixelated) ----------
type Paint = (put: (x: number, y: number, c: string) => void) => void;
function art(w: number, h: number, paint: Paint) {
  try {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    if (!ctx) return '';
    paint((x, y, col) => { ctx.fillStyle = col; ctx.fillRect(x, y, 1, 1); });
    return c.toDataURL();
  } catch { return ''; }
}
const INK = '#2a1408', GOLD_LO = '#a86c28', GOLD = '#e0a838', GOLD_HI = '#fff0a0', RED = '#9a2020', RED_HI = '#e05040', BLUE = '#2b42a4';

/** The border: 32x32, 12-pixel corners (border-image-slice 12). Gold bands, a red inner rule with a dotted
 *  edge, and a jewelled boss with curls at each corner. */
const FRAME_CORNER = [
  '..kkkkk..',
  '.kgGGGgk.',
  'kgGrRrGgk',
  'kGrRhRrGk',
  'kGRhRRRGk',
  'kGrRRRrGk',
  'kgGrRrGgk',
  '.kgGGGgk.',
  '..kkkkk..',
];
function frameArt() {
  return art(32, 32, put => {
    const S = 32;
    const ring = (i: number, c: string) => {
      for (let k = i; k < S - i; k++) { put(k, i, c); put(k, S - 1 - i, c); put(i, k, c); put(S - 1 - i, k, c); }
    };
    ring(0, INK); ring(1, GOLD_LO); ring(2, GOLD); ring(3, GOLD_HI); ring(4, GOLD); ring(5, INK); ring(8, RED);
    // A dotted rule inside the red one (period 4: it repeats cleanly in the 8-pixel middle slice).
    for (let k = 12; k < S - 12; k++) if (k % 4 === 1) { put(k, 10, RED); put(k, S - 11, RED); put(10, k, RED); put(S - 11, k, RED); }
    const pal: Record<string, string> = { k: INK, g: GOLD_LO, G: GOLD, r: RED, R: RED_HI, h: GOLD_HI };
    for (const [fx, fy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const at = (x: number, y: number, c: string) => put(fx ? S - 1 - x : x, fy ? S - 1 - y : y, c);
      FRAME_CORNER.forEach((row, y) => [...row].forEach((ch, x) => { if (pal[ch]) at(x + 1, y + 1, pal[ch]); }));
      // Curls off the boss, along the red rule.
      at(10, 7, RED); at(11, 7, RED); at(11, 6, RED); at(7, 10, RED); at(7, 11, RED); at(6, 11, RED);
    }
  });
}
/** Parchment grain: a 16x16 tile of darker and lighter flecks. */
function grainArt() {
  let s = 7;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  return art(16, 16, put => {
    for (let i = 0; i < 22; i++) put(Math.floor(rnd() * 16), Math.floor(rnd() * 16), rnd() < 0.7 ? '#c8a86a55' : '#fff8e077');
  });
}
/** A candle in a brass holder, two flame frames side by side (12x24 each). */
const CANDLE = [
  // frame 0                frame 1
  '.....h......', '......h.....',
  '....hYh.....', '.....hYh....',
  '....YyY.....', '.....YyY....',
  '...oYyYo....', '....oYyYo...',
  '...oyyyo....', '...oyyyo....',
  '....ooo.....', '....ooo.....',
  '.....k......', '.....k......',
  '...kwwwk....', '...kwwwk....',
  '...kwwsk....', '...kwwsk....',
  '...kwwsk....', '...kwwsk....',
  '...kwwsk....', '...kwwsk....',
  '...kwwsk....', '...kwwsk....',
  '...kwwsk....', '...kwwsk....',
  '...kwwsk....', '...kwwsk....',
  '...kwwsk....', '...kwwsk....',
  '...kwwsk....', '...kwwsk....',
  '..kgGGGgk...', '..kgGGGgk...',
  '.kgGhGGGgk..', '.kgGhGGGgk..',
  'kgGGGGGGGgk.', 'kgGGGGGGGgk.',
  '.kkkkkkkkk..', '.kkkkkkkkk..',
];
function candleArt() {
  const pal: Record<string, string> = { h: '#fff8d0', Y: '#ffd34d', y: '#fff0a0', o: '#ff8a2a', k: INK, w: '#f4ead0', s: '#d8c8a0', g: GOLD_LO, G: GOLD };
  return art(24, 20, put => {
    for (let r = 0; r < 20; r++) for (let f = 0; f < 2; f++) {
      const row = CANDLE[r * 2 + f];
      [...row].forEach((ch, x) => { if (pal[ch]) put(f * 12 + x, r, pal[ch]); });
    }
  });
}
let ART: { frame: string; grain: string; candle: string } | null = null;
function installArt(root: HTMLElement) {
  ART ??= { frame: frameArt(), grain: grainArt(), candle: candleArt() };
  if (ART.frame) root.style.setProperty('--qs-frame', `url(${ART.frame})`);
  if (ART.grain) root.style.setProperty('--qs-grain', `url(${ART.grain})`);
  if (ART.candle) root.style.setProperty('--qs-candle', `url(${ART.candle})`);
}

// ---- the scroll ---------------------------------------------------------------------------------
export interface StoryScroll {
  show(beat: Beat, line: number, fresh: boolean): void;
  finish(): void;
  close(): void;
  readonly el: HTMLElement;
}

export function openStoryScroll(o: ScrollOpts): StoryScroll {
  const back = el('div', 'qs-back');
  back.setAttribute('role', 'dialog');
  back.setAttribute('aria-modal', 'true');
  installArt(back);
  const calm = reducedMotion();
  if (calm) back.classList.add('qs-calm');

  // Dust drifting through the candlelight.
  const motes = el('div', 'qs-motes');
  motes.setAttribute('aria-hidden', 'true');
  if (!calm) for (let i = 0; i < 10; i++) {
    const m = el('i');
    m.style.left = `${(i * 37 + 11) % 100}%`;
    m.style.animationDelay = `${-(i * 1.7) % 9}s`;
    m.style.animationDuration = `${8 + (i % 4) * 1.5}s`;
    motes.append(m);
  }

  const scroll = el('div', 'qs-scroll');
  const rodTop = el('div', 'qs-rod qs-rod--top');
  const rodBottom = el('div', 'qs-rod qs-rod--bottom');
  const sheet = el('div', 'qs-sheet');
  const head = el('header', 'qs-head');
  const chapter = el('p', 'qs-chapter');
  const title = el('h2', 'qs-title');
  const rule = el('div', 'qs-rule');
  rule.setAttribute('aria-hidden', 'true');
  rule.append(el('i'));
  head.append(chapter, title, rule);
  const page = el('div', 'qs-page');
  const gems = el('div', 'qs-gems');
  sheet.append(head, page, gems);
  scroll.append(rodTop, sheet, rodBottom);

  const bar = el('div', 'qs-bar');
  const candleL = el('i', 'qs-candle'), candleR = el('i', 'qs-candle');
  candleL.setAttribute('aria-hidden', 'true'); candleR.setAttribute('aria-hidden', 'true');
  const skip = PixelButton('Skip', 'stone', undefined, 'qs-skip');
  const next = PixelButton('Next', 'gold', undefined, 'qs-next is-cursor');
  skip.addEventListener('click', e => { e.stopPropagation(); o.onSkip(); });
  next.addEventListener('click', e => { e.stopPropagation(); o.onTap(); });
  bar.append(candleL, skip, next, candleR);

  back.append(motes, scroll, bar);
  sheet.addEventListener('click', e => { e.stopPropagation(); o.onTap(); });
  back.addEventListener('click', e => e.stopPropagation());
  o.host.append(back);
  const release = pushBack({ name: 'story-scroll', close: () => o.onBack() });

  // The unroll: the rods start together in the middle and part as the parchment opens.
  if (!calm) {
    back.style.setProperty('--qs-h', `${sheet.getBoundingClientRect().height}px`);
    back.classList.add('qs-unroll');
    setTimeout(() => back.classList.remove('qs-unroll'), 900);
  }

  let tw: Typewriter | null = null;
  let shownBeat = '';

  function show(beat: Beat, line: number, fresh: boolean) {
    tw?.stop();
    const l = beat.lines[line];
    const q = beatQuest(beat.id);
    if (beat.id !== shownBeat) {
      shownBeat = beat.id;
      chapter.textContent = q ? `Chapter ${roman(q.chapter)} · ${q.chapterTitle}` : '';
      chapter.hidden = !q;
      title.textContent = q?.title ?? STORY_TITLE;
      back.setAttribute('aria-label', title.textContent);
      if (!fresh) { head.classList.remove('qs-turn'); void head.offsetWidth; head.classList.add('qs-turn'); }
    }
    const last = line >= beat.lines.length - 1;
    next.textContent = last ? 'Done' : 'Next';
    next.classList.toggle('qs-done', last);

    page.replaceChildren();
    page.classList.remove('is-done', 'qs-turn');
    page.classList.toggle('qs-narrator', l.who === 'narrator');
    if (l.who !== 'narrator') {
      const who = el('div', 'qs-who');
      const medal = el('div', 'qs-medal');
      medal.append(o.portrait(l.who));
      who.setAttribute('aria-hidden', 'true');
      who.append(medal, el('strong', 'qs-name', SPEAKER_NAME[l.who]));
      page.append(who);
    }
    // Screen readers get the whole line at once; the typed letters, cap and caret are hidden from them.
    page.append(el('span', 'sr-only', `${l.who === 'narrator' ? '' : `${SPEAKER_NAME[l.who]}: `}${l.text}`));
    const text = el('div', 'qs-text');
    text.setAttribute('aria-hidden', 'true');
    // An illuminated capital for the page's first letter.
    const first = /^\p{L}/u.test(l.text) ? [...l.text][0] : '';
    if (first) { const cap = el('span', 'qs-cap', first); cap.setAttribute('aria-hidden', 'true'); text.append(cap); }
    const p = el('p');
    p.setAttribute('aria-hidden', 'true');
    text.append(p);
    const more = el('i', 'qs-more');
    more.setAttribute('aria-hidden', 'true');
    page.append(text, more);
    void page.offsetWidth;
    page.classList.add('qs-turn');
    tw = typewrite(p, first ? l.text.slice(first.length) : l.text, {
      cps: 40, blip: o.blip,
      onDone: () => { page.classList.add('is-done'); o.onRevealed(); },
    });
    p.removeAttribute('aria-label');

    gems.replaceChildren();
    gems.setAttribute('role', 'img');
    gems.setAttribute('aria-label', `Page ${line + 1} of ${beat.lines.length}`);
    if (beat.lines.length > 8) gems.textContent = `${line + 1} / ${beat.lines.length}`;
    else beat.lines.forEach((_, i) => gems.append(el('i', `qs-gem${i < line ? ' is-read' : i === line ? ' is-now' : ''}`)));
    gems.hidden = beat.lines.length < 2;
    next.focus({ preventScroll: true });
  }

  let closed = false;
  function close() {
    if (closed) return;
    closed = true;
    tw?.stop();
    release();
    // Rolling up is only a picture: it is no longer a window (toasts may show) and takes no taps.
    back.removeAttribute('role'); back.removeAttribute('aria-modal');
    back.setAttribute('aria-hidden', 'true');
    back.style.pointerEvents = 'none';
    if (calm) { back.remove(); return; }
    back.style.setProperty('--qs-h', `${sheet.getBoundingClientRect().height}px`);
    back.classList.add('qs-rollup');
    sheet.addEventListener('animationend', () => back.remove(), { once: true });
    setTimeout(() => back.remove(), 420);
  }

  return { show, finish: () => tw?.finish(), close, el: back };
}
