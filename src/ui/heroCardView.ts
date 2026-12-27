// DOM for one Heroes-screen card (t387u). The content comes from heroCards.ts (pure); main.ts
// passes the portrait painter and the actions. Layout (2026-12-10: the last line has its own row,
// so it never covers the HP number or the stats, down to 360 px):
//   [portrait]  Name                 Lv 3
//               Warrior
//               ♥ ▬▬▬▬▬▬▬▬▬ 52
//               ⚔ 6   ⛨ 10   ⏵ 0.91   ◆ 6
//   Next level  45 / 120 XP   ★ Next ability
//   ▬▬▬▬▬▬▬▬                   Lv 5: Sunder
// Tapping the card opens the Hero detail sheet with every stat and text.
import { PixelBar, PixelIcon } from './pixel';
import type { HeroCardModel, HeroXp } from './heroCards';

export interface HeroCardDeps {
  portrait: (i: number) => HTMLCanvasElement;
  open: (i: number) => void;
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = '') => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
};

/** "Next level", the XP toward it and its bar. */
function xpMeter(xp: HeroXp, id: string) {
  const box = el('div', 'hc-xp');
  box.id = id;
  box.append(el('span', 'hc-next-k', 'Next level'), el('span', 'hc-xp-num'), PixelBar('hc-xpbar', 'xp').el);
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

  const face = d.portrait(m.i);
  face.classList.add('hc-face');

  const body = el('div', 'hc-body');
  const head = el('div', 'hc-head');
  head.append(el('strong', 'hc-name', m.name), el('span', 'hc-lv', `Lv ${m.level}`));
  if (m.ko) head.append(el('span', 'hc-ko', 'KO'));
  const job = el('div', 'hc-job');
  job.append(el('span', 'hc-jobname', m.job));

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
  body.append(head, job, hp, stats);

  const acts = el('div', 'hc-acts');
  // Beside the XP: the next job ability and the level that teaches it.
  const next = el('div', 'hc-next');
  next.id = `next-${m.i}`;
  if (m.next) {
    next.title = m.next.label;
    next.setAttribute('aria-label', m.next.label);
    const words = el('span', 'hc-next-words');
    words.append(el('span', 'hc-next-k', 'Next ability'), el('span', 'hc-next-v', `${m.next.lv}: ${m.next.name}`));
    next.append(PixelIcon('star'), words);
  } else {
    next.append(el('span', 'hc-next-k', 'All job abilities learned'));
  }
  acts.append(xpMeter(m.xp, `xp-${m.i}`), next);
  card.append(face, body, acts);
  return card;
}
