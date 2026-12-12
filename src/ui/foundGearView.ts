// DOM for the found-gear cards (foundGear.ts): a small section above the paper doll, one compact card
// per found item, a quiet "Equip all best" for the quick path, and a stat pop on the hero after an equip.
import { PixelButton } from './pixel';
import { FOUND_SHOWN, shownCount, type FoundCard, type StatDelta } from './foundGear';

export interface FoundGearDeps {
  /** The item's picture at the found tier. */
  picture: (slot: number, tier: number) => HTMLCanvasElement;
  /** The item's name at the found tier. */
  name: (slot: number, tier: number) => string;
  portrait: (hero: number) => HTMLCanvasElement;
  cards: () => FoundCard[];
  equip: (slot: number) => void;
  equipAll: () => void;
  /** Tap on the hero's name: show that hero on the paper doll. */
  showHero: (hero: number) => void;
}

let expanded = false;

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = '') => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
};

export function statChips(deltas: readonly StatDelta[]) {
  const row = el('div', 'fg-stats');
  if (!deltas.length) row.append(el('span', 'fg-stat same', 'Same stats'));
  for (const d of deltas) row.append(el('span', `fg-stat ${d.good ? 'up' : 'down'}`, d.text));
  return row;
}

function cardEl(c: FoundCard, d: FoundGearDeps) {
  const card = el('div', 'fg-card');
  card.id = `found-${c.slot}`;
  card.style.setProperty('--rar', c.color);
  const name = d.name(c.slot, c.tier);
  const pic = d.picture(c.slot, c.tier);
  pic.classList.add('fg-pic');
  const words = el('div', 'fg-words');
  const title = el('strong', 'fg-name', name);
  const who = el('button', 'fg-who');
  who.type = 'button';
  who.setAttribute('aria-label', `${c.heroName}'s gear`);
  const face = d.portrait(c.hero);
  face.classList.add('fg-face');
  who.append(face, el('span', '', `${c.heroName} · ${c.slotName}`));
  who.addEventListener('click', () => d.showHero(c.hero));
  words.append(title, who, statChips(c.deltas));
  const b = PixelButton('Equip', 'gold', () => d.equip(c.slot), 'fg-equip');
  b.id = `equip-found-${c.slot}`;
  b.setAttribute('aria-label', `Equip ${name} on ${c.heroName}: ${c.deltas.map(x => x.text).join(', ') || 'same stats'}`);
  card.append(pic, words, b);
  return card;
}

/** The found-gear section, or null when nothing is waiting. */
export function foundGear(d: FoundGearDeps): HTMLElement | null {
  const cards = d.cards();
  if (!cards.length) { expanded = false; return null; }
  const sec = el('section', 'found-gear');
  sec.setAttribute('aria-label', 'Found gear');
  const head = el('div', 'fg-head');
  head.append(el('strong', '', `Found gear (${cards.length})`));
  if (cards.length > 1) {
    const all = PixelButton('Equip all best', 'stone', d.equipAll, 'fg-all');
    all.id = 'equip-found';
    head.append(all);
  }
  sec.append(head);
  const n = shownCount(cards.length, expanded);
  for (const c of cards.slice(0, n)) sec.append(cardEl(c, d));
  if (cards.length > FOUND_SHOWN + 1) {
    const more = PixelButton(expanded ? 'Show fewer' : `Show ${cards.length - n} more`, 'stone', () => {
      expanded = !expanded;
      sec.replaceWith(foundGear(d) ?? el('span'));
    }, 'fg-more');
    sec.append(more);
  }
  return sec;
}

/** After an equip: the hero's changed stats pop up over their portrait and fade (about a second). */
export function statPop(host: Element | null, deltas: readonly StatDelta[]) {
  if (!host || !deltas.length) return;
  const pop = el('div', 'fg-pop');
  pop.setAttribute('aria-hidden', 'true');
  deltas.forEach((x, k) => {
    const s = el('span', `fg-stat ${x.good ? 'up' : 'down'}`, x.text);
    s.style.animationDelay = `${k * 0.12}s`;
    pop.append(s);
  });
  host.append(pop);
  setTimeout(() => pop.remove(), 1800);
}
