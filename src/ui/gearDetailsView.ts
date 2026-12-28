// DOM for the gear detail sheet's body (gearDetails.ts); main.ts adds the upgrade / equip button.
import { statChips } from './foundGearView';
import type { GearDetails } from './gearDetails';

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = '') => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
};

export function gearDetailsView(x: GearDetails, picture: HTMLCanvasElement): HTMLElement[] {
  const top = el('div', 'gd-top');
  picture.style.borderColor = x.rarity.color;
  const words = el('div', 'gd-words');
  const rar = el('strong', 'gd-rar', x.rarity.name);
  rar.style.color = x.rarity.color;
  words.append(rar, el('p', '', `${x.heroName}'s ${x.slotName.toLowerCase()}`), el('p', 'gd-blurb', x.blurb));
  top.append(picture, words);

  const facts = el('dl', 'gd-facts');
  const fact = (k: string, v: string) => facts.append(el('dt', '', k), el('dd', '', v));
  fact('Kind', x.kind);
  fact('Tier', `${x.tier} of ${x.maxTier}`);
  fact('Level', `${x.level} of ${x.maxLevel}`);
  if (x.glow) fact('Glow', x.glow);

  const stats = el('div', 'gd-stats');
  for (const s of x.stats) stats.append(el('span', 'gd-k', s.label), el('span', 'gd-v', s.value), el('span', 'gd-bonus', s.bonus ?? ''));
  const out = [top, facts, el('h3', 'gd-h', `On ${x.heroName}`), stats];
  if (x.stats.some(s => s.bonus)) out.push(el('p', 'gd-note', 'Green: gained over a plain Tier 1, Lv 1 item.'));
  if (x.partyLuck) out.push(el('p', 'gd-note', `The party earns extra XP and gold by its four heroes' average luck: ${x.partyLuck} now.`));

  const { nextLevel: lv, nextTier: up } = x;
  if (lv) out.push(el('h3', 'gd-h', `Next level (Lv ${lv.level})`), statChips(lv.deltas));
  else out.push(el('p', 'gd-cap', 'At its upgrade cap for now'));
  if (up) out.push(el('h3', 'gd-h', `Next tier (Tier ${up.tier})`), statChips(up.deltas),
    el('p', 'gd-note', up.found ? 'Found, ready to equip.' : 'Sold at the armories. Your level is kept.'));
  else out.push(el('p', 'gd-cap', 'Highest tier'));
  return out;
}
