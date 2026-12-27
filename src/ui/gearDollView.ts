// DOM for the Heroes screen's paper doll (t397u; Heroes and Gear are one screen since 2026-12-27). Pick a
// hero, read their card, upgrade what they wear. Per hero: the hero in the middle column, items packed down
// both sides (gearDoll.ts dollLayout).
// Hero tabs (portraits) on top; swipe the doll left/right to switch heroes. Each slot is a big
// item picture with its tier ("T3") and level, and one compact button under it: ▲ + gold cost
// (greyed when unaffordable), "Max", or "Equip T4" for found loot. Tapping the picture opens the
// item's detail sheet (main.ts).
import { PixelButton, PixelIcon } from './pixel';
import { dollLayout, dollSlots, type DollCell, type DollSlot } from './gearDoll';
import type { Game } from '../economy';

export interface GearDollDeps {
  game: Game;
  heroName: (hero: number) => string;
  /** The hero's card (heroCardView.ts): name, job, level, HP, stats, XP. */
  card: (hero: number) => HTMLElement;
  portrait: (hero: number) => HTMLCanvasElement;
  gearPicture: (row: number) => HTMLCanvasElement;
  gearName: (row: number) => string;
  rarityColor: (row: number) => string;
  upgrade: (row: number) => void;
  equip: (row: number) => void;
  detail: (row: number) => void;
}

let current = 0;
/** The hero the Heroes screen shows (kept across re-renders and reopenings). */
export const dollHero = () => current;

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = '') => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
};

function slotEl(s: DollSlot, at: DollCell, d: GearDollDeps) {
  const box = el('div', `doll-slot doll-${s.spot}`);
  box.id = `row-${s.row}`;
  box.style.gridColumn = String(at.col);
  box.style.gridRow = `${at.row} / span ${at.span}`;
  const name = d.gearName(s.row);
  const pic = el('button', 'doll-pic');
  pic.type = 'button';
  pic.setAttribute('aria-label', `${name}, ${s.slotName}, tier ${s.tier.slice(1)}, level ${s.level}. Details`);
  pic.style.setProperty('--rar', d.rarityColor(s.row));
  pic.append(d.gearPicture(s.row), el('b', 'doll-tier', s.tier), el('span', 'doll-lv', `Lv ${s.level}`));
  pic.addEventListener('click', () => d.detail(s.row));
  const b = PixelButton(s.btn.text, s.btn.kind === 'equip' ? 'gold' : 'stone', () => (s.btn.kind === 'equip' ? d.equip(s.row) : d.upgrade(s.row)), 'doll-btn');
  b.id = `buy-${s.row}`;
  if (s.btn.kind === 'upgrade') { b.prepend(PixelIcon('up')); b.append(PixelIcon('coin')); }
  b.disabled = s.btn.disabled;
  b.setAttribute('aria-label', s.btn.label);
  b.title = s.btn.label;
  box.append(pic, b);
  return box;
}

/** Hero tabs, the card and the doll for the selected hero. Re-call to refresh. */
export function gearDoll(d: GearDollDeps, hero = current): HTMLElement {
  const g = d.game;
  current = Math.max(0, Math.min(g.heroes.length - 1, hero));
  const wrap = el('section', 'doll-wrap');
  const tabs = el('div', 'doll-tabs');
  tabs.setAttribute('role', 'tablist');
  g.heroes.forEach((_, h) => {
    const t = el('button', `doll-tab${h === current ? ' on' : ''}`);
    t.type = 'button';
    t.setAttribute('role', 'tab');
    t.setAttribute('aria-selected', String(h === current));
    t.setAttribute('aria-label', `${d.heroName(h)}, level ${g.heroes[h].level}`);
    t.append(d.portrait(h), el('span', '', d.heroName(h)), el('small', '', `Lv ${g.heroes[h].level}`));
    t.addEventListener('click', () => wrap.replaceWith(gearDoll(d, h)));
    tabs.append(t);
  });

  const doll = el('div', 'doll');
  doll.setAttribute('role', 'tabpanel');
  doll.setAttribute('aria-label', `${d.heroName(current)}'s gear`);
  const me = el('div', 'doll-hero');
  me.append(d.portrait(current));
  doll.append(me);
  const worn = dollSlots(g, current), lay = dollLayout(worn.map(s => s.spot));
  me.style.gridColumn = '2';
  me.style.gridRow = `1 / span ${lay.rows}`;
  worn.forEach((s, k) => doll.append(slotEl(s, lay.cells[k], d)));

  // Swipe to switch heroes (a clear horizontal drag; taps still reach the slots).
  let x0 = 0, y0 = 0, down = false;
  doll.addEventListener('pointerdown', e => { down = true; x0 = e.clientX; y0 = e.clientY; });
  doll.addEventListener('pointerup', e => {
    if (!down) return;
    down = false;
    const dx = e.clientX - x0, dy = e.clientY - y0;
    if (Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    const n = g.heroes.length;
    wrap.replaceWith(gearDoll(d, (current + (dx < 0 ? 1 : -1) + n) % n));
  });
  doll.addEventListener('pointercancel', () => { down = false; });
  wrap.append(tabs, d.card(current), doll);
  return wrap;
}
