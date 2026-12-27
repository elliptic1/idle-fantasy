// DOM for the chosen hero's card on the Heroes screen (t387u; one at a time above their gear since
// 2026-12-27). The content comes from heroCards.ts (pure); main.ts passes the action. Layout (2026-12-27: as few lines as fit, so the
// Heroes screen never scrolls):
//   Name  Warrior         Details ›
//   ♥ ▬▬▬▬▬▬ 52    ▬▬▬▬ 45 / 120 XP
//   ⚔ 6   ⛨ 10   ⏵ 0.91   ◆ 6    ★ Lv 5: Sunder      (the ability wraps to its own line on a narrow phone)
// Tapping the card opens the Hero detail sheet with every stat and text.
import { PixelBar, PixelIcon } from './pixel';
import type { HeroCardModel, HeroXp } from './heroCards';

export interface HeroCardDeps {
  open: (i: number) => void;
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = '') => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
};

/** The XP toward the next level: its bar and the numbers. */
function xpMeter(xp: HeroXp, id: string) {
  const box = el('div', 'hc-xp');
  box.id = id;
  box.append(PixelBar('hc-xpbar', 'xp').el, el('span', 'hc-xp-num'));
  setXpMeter(box, xp);
  return box;
}
/** Update a card's XP in place (main.ts, while the Heroes screen is open). */
export function setXpMeter(box: HTMLElement, xp: HeroXp) {
  const num = box.querySelector('.hc-xp-num')!, bar = box.querySelector<HTMLElement>('.hc-xpbar')!, p = Math.round(xp.frac * 100);
  if (num.textContent !== xp.text) num.textContent = xp.text;
  bar.querySelector('i')!.style.width = `${p}%`;
  bar.setAttribute('aria-valuenow', String(p));
  bar.setAttribute('aria-label', xp.label);
}

export function heroCard(m: HeroCardModel, d: HeroCardDeps) {
  const card = el('div', 'hero-card');
  card.id = `hero-${m.i}`;
  card.setAttribute('role', 'button');
  card.tabIndex = 0;
  card.setAttribute('aria-label', `${m.name}, ${m.job}, level ${m.level}${m.ko ? ', knocked out' : ''}. Open hero details`);
  if (m.ko) card.classList.add('ko');
  card.addEventListener('click', () => d.open(m.i));
  card.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target === card) { e.preventDefault(); d.open(m.i); } });

  const body = el('div', 'hc-body');
  const head = el('div', 'hc-head');
  head.append(el('strong', 'hc-name', m.name), el('span', 'hc-jobname', m.job));   // (the level is on the hero's tab)
  if (m.ko) head.append(el('span', 'hc-ko', 'KO'));
  head.append(el('span', 'hc-more', 'Details ›'));

  const hp = el('div', 'hc-hp');
  const bar = PixelBar('hc-hpbar', 'hp');
  bar.set(m.hp.frac);
  bar.el.setAttribute('aria-label', `HP ${m.hp.now} of ${m.hp.max}`);
  hp.append(PixelIcon('heart'), bar.el, el('span', 'hc-hpnum', m.hp.max.toLocaleString('en-US')));

  const stats = el('div', 'hc-stats');
  for (const s of m.stats) {
    const chip = el('span', 'hc-stat');
    chip.title = s.label;
    chip.setAttribute('aria-label', s.label);
    chip.append(PixelIcon(s.icon), el('b', '', s.text));
    stats.append(chip);
  }
  // After the stats: the next job ability and the level that teaches it.
  const next = el('div', 'hc-next');
  next.id = `next-${m.i}`;
  if (m.next) {
    next.title = m.next.label;
    next.setAttribute('aria-label', m.next.label);
    next.append(PixelIcon('star'), el('span', 'hc-next-v', `${m.next.lv}: ${m.next.name}`));
  } else {
    next.append(el('span', 'hc-next-k', 'All job abilities learned'));
  }
  const meters = el('div', 'hc-meters'), line = el('div', 'hc-line');
  meters.append(hp, xpMeter(m.xp, `xp-${m.i}`));
  line.append(stats, next);
  body.append(head, meters, line);
  card.append(body);
  return card;
}
