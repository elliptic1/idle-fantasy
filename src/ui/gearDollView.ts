// DOM for the Heroes screen (Heroes and Gear are one screen since 2026-12-27): the hero is the screen.
// Hero tabs (portraits) on top; under them the chosen hero, big and wearing their gear (heroStage.ts);
// swipe it left/right to switch heroes. Each item has a tag beside the hero ("T3 Lv 12", an arrow when
// an upgrade or a found item is ready); a tap on the tag, or on the item itself, picks it. The bar below
// the hero names the picked item and upgrades it; its name opens the item's detail sheet (main.ts).
// The hero takes the height that is left, so nothing scrolls (tools/heroes-fit.mjs measures it).
import { PixelButton, PixelIcon } from './pixel';
import { dollSlots, type DollSlot } from './gearDoll';
import { heroStage } from './heroStage';
import type { Game } from '../economy';

/** An item as it looks at one moment (its picture is a copy). */
export interface ItemLook { picture: HTMLCanvasElement; name: string; color: string; tier: number; level: number }
/** The item "Upgrade best" is on: about to change (no `after` yet), or just changed. */
export interface Reveal { row: number; before: ItemLook; after?: ItemLook; since: number }
/** "T3 · Lv 12" before the change, "Lv 12 → Lv 18" (with the tiers if the tier changed) after it. */
export function revealText({ before: b, after: a }: Reveal) {
  if (!a) return `T${b.tier} · Lv ${b.level}`;
  return a.tier === b.tier ? `Lv ${b.level} → Lv ${a.level}` : `T${b.tier} Lv ${b.level} → T${a.tier} Lv ${a.level}`;
}

export interface GearDollDeps {
  game: Game;
  heroName: (hero: number) => string;
  /** The line over the picture: name, job, Details. */
  banner: (hero: number) => HTMLElement;
  /** The hero's numbers (heroCardView.ts): HP, XP, stats. */
  card: (hero: number) => HTMLElement;
  portrait: (hero: number) => HTMLCanvasElement;
  gearPicture: (row: number) => HTMLCanvasElement;
  gearName: (row: number) => string;
  rarityColor: (row: number) => string;
  upgrade: (row: number) => void;
  equip: (row: number) => void;
  detail: (row: number) => void;
  /** Set while "Upgrade best" plays: the hero, the picked item, the spotlight and the bar follow it. */
  reveal: () => Reveal | null;
}

let current = 0;
/** The item picked on the hero (0 weapon, 1 armor, 2 trinket), kept from hero to hero. */
let picked = 0;
/** The hero the Heroes screen shows (kept across re-renders and reopenings). */
export const dollHero = () => current;

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = '') => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
};

/** An item's tag beside the hero. */
function tagEl(s: DollSlot, d: GearDollDeps, pick: () => void) {
  const t = el('button', 'doll-slot');
  t.type = 'button';
  t.id = `row-${s.row}`;
  t.style.setProperty('--rar', d.rarityColor(s.row));
  t.setAttribute('aria-label', `${d.gearName(s.row)}, ${s.slotName}, tier ${s.tier.slice(1)}, level ${s.level}`);
  t.append(el('b', '', s.tier), el('span', '', `Lv ${s.level}`));
  t.append(PixelIcon('up'));   // shown while it can be upgraded (main.ts updateGear: .can)
  t.addEventListener('click', pick);
  return t;
}

/** The picked item: picture and name (its details), and the one upgrade / equip button. */
function barEl(s: DollSlot, d: GearDollDeps) {
  const bar = el('div', 'doll-bar');
  const info = el('button', 'doll-info');
  info.type = 'button';
  info.style.setProperty('--rar', d.rarityColor(s.row));
  const words = el('span', 'doll-words');
  words.append(el('strong', '', d.gearName(s.row)), el('small', '', `${s.slotName} · ${s.tier} · Lv ${s.level}`));
  info.append(d.gearPicture(s.row), words);
  info.setAttribute('aria-label', `${d.gearName(s.row)}, ${s.slotName}, tier ${s.tier.slice(1)}, level ${s.level}. Details`);
  info.addEventListener('click', () => d.detail(s.row));
  const b = PixelButton(s.btn.kind === 'upgrade' ? 'Upgrade' : s.btn.text, s.btn.kind === 'equip' ? 'gold' : 'stone', () => (s.btn.kind === 'equip' ? d.equip(s.row) : d.upgrade(s.row)), 'doll-btn');
  b.id = `buy-${s.row}`;
  if (s.btn.kind === 'upgrade') { const cost = el('span', 'doll-cost', s.btn.text); cost.append(PixelIcon('coin')); b.append(cost); }
  b.disabled = s.btn.disabled;
  b.setAttribute('aria-label', s.btn.label);
  b.title = s.btn.label;
  bar.append(info, b);
  return bar;
}

/** The bar during "Upgrade best": the item's old look, then its new one beside it. The button stays, unseen, to keep the bar's height. */
function revealBar(bar: HTMLElement, r: Reveal) {
  const look = r.after ?? r.before, info = el('div', 'doll-info'), words = el('span', 'doll-words');
  info.style.setProperty('--rar', look.color);
  words.append(el('strong', '', look.name), el('small', '', revealText(r)));
  r.after?.picture.classList.add('doll-new');
  info.append(r.before.picture, el('span', 'doll-to', '→'), r.after?.picture ?? el('span', 'gear doll-empty'), words);
  bar.classList.add('reveal');
  bar.firstElementChild!.replaceWith(info);
  return bar;
}

/** Hero tabs, the big hero with their gear, the picked item and the hero's numbers. Re-call to refresh. */
export function gearDoll(d: GearDollDeps, hero = current): HTMLElement {
  const g = d.game, reveal = d.reveal();
  if (reveal) { hero = Math.floor(reveal.row / 3); picked = reveal.row % 3; }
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

  const doll = el('div', 'doll-hero');
  doll.setAttribute('role', 'tabpanel');
  doll.setAttribute('aria-label', `${d.heroName(current)}'s gear`);
  const slots = dollSlots(g, current);
  let bar = barEl(slots[picked], d);
  if (reveal) revealBar(bar, reveal);
  const show = () => tags.forEach((t, k) => { t.classList.toggle('on', k === picked); t.setAttribute('aria-pressed', String(k === picked)); });
  const pick = (k: number) => {
    picked = k;
    show();
    const next = barEl(slots[k], d);
    bar.replaceWith(next);
    bar = next;
    stage.flash(k, 0.5);
  };
  const tags = slots.map((s, k) => tagEl(s, d, () => pick(k)));
  show();
  if (reveal) tags[picked].classList.add('up-next', ...(reveal.after ? ['changed'] : []));
  doll.append(d.banner(current), ...tags);
  const stage = heroStage(doll, g, current, slots.map((s, k) => ({ spot: s.spot, el: tags[k], since: reveal?.since })), pick);

  // Swipe to switch heroes (a clear horizontal drag; taps still reach the items).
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
  wrap.append(tabs, doll, bar, d.card(current));
  return wrap;
}
