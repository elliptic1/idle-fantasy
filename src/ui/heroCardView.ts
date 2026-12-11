// DOM for one Heroes-screen card (t387u). The content comes from heroCards.ts (pure); main.ts
// passes the portrait painter and the actions. Layout (2026-12-10: the buttons have their own row,
// so they never cover the HP number or the stats, down to 360 px):
//   [portrait]  Name                 Lv 3
//               Warrior
//               ♥ ▬▬▬▬▬▬▬▬▬ 52
//               ⚔ 6   ⛨ 10   ⏵ 0.91   ◆ 6
//   [▲ Level up      120 XP]  ★ Next ability
//                              Lv 5: Sunder
// Tapping the card (not a button) opens the Hero detail sheet with every stat and text.
import { PixelBar, PixelButton, PixelIcon } from './pixel';
import type { CardButton, HeroCardModel } from './heroCards';
import type { IconName } from './icons';

export interface HeroCardDeps {
  portrait: (i: number) => HTMLCanvasElement;
  open: (i: number) => void;
  levelUp: (i: number) => void;
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = '') => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
};

function actionButton(b: CardButton, icon: IconName, id: string, onClick: () => void) {
  const btn = PixelButton('', 'xp', onClick, 'hc-btn');
  btn.id = id;
  btn.textContent = '';
  const words = el('span', 'hc-btn-words');
  words.append(el('span', 'hc-btn-what', b.what), el('span', 'hc-btn-cost', b.text));
  btn.append(PixelIcon(icon), words);
  btn.disabled = b.disabled;
  btn.setAttribute('aria-label', b.label);
  btn.title = b.label;
  return btn;
}

export function heroCard(m: HeroCardModel, d: HeroCardDeps) {
  const card = el('div', 'hero-card');
  card.id = `hero-${m.i}`;
  card.setAttribute('role', 'button');
  card.tabIndex = 0;
  card.setAttribute('aria-label', `${m.name}, ${m.job}, level ${m.level}${m.ko ? ', knocked out' : ''}. Open hero details`);
  if (m.ko) card.classList.add('ko');
  const open = (e: Event) => { if ((e.target as HTMLElement).closest('button')) return; d.open(m.i); };
  card.addEventListener('click', open);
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
  // Beside the button: the next job ability and the level that teaches it.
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
  acts.append(actionButton(m.levelBtn, 'up', `level-${m.i}`, () => d.levelUp(m.i)), next);
  card.append(face, body, acts);
  return card;
}
