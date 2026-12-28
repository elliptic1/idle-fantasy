// Bestiary screen and the "New monster!" banner (t416u). The screen is a sheet page (main.ts
// showSheet): one page per home, a card per species: its sprite, name and note once met, a dark
// ??? silhouette with the place to look until then. The banner slides in over the world the first
// time a species is met; page and book completions pay Purple Gems (monsters/bestiary.ts) and toast.
// t416u: text uses var(--font), the readable face from par/ui-screens (t398u); sheet titles keep the pixel face.
import { bulkOf } from '../foe-group';
import { monster, type MonsterLook } from '../art';
import type { Game } from '../economy';
import type { EventBus } from '../bigworld/events';
import { seaMonster } from '../bigworld/sprites';
import { pixelButtonFor } from '../ui/pixel';
import { bestiary, bookProgress, pageGems, pageProgress, BOOK_GEMS } from './bestiary';
import { HOME, HOMES, ruleHint, SPECIES, speciesById, speciesOf, type Species } from './species';
import { lookOf } from './spawn';
import { ISLE_ID } from './isle';
import { sparkle } from './sparkle';
import './bestiary.css';

export interface BestiaryHost {
  game: Game;
  events: EventBus;
  /** Open the sheet page and return its content element (main.ts showSheet). */
  open: (name: string, title: string) => HTMLElement;
  /** Where the banner goes (the game root). */
  root: HTMLElement;
  toast: (n: { title: string; detail: string; tone?: 'region' | 'level' | 'boss' | 'loot' }) => void;
  sfx?: (s: 'region' | 'loot') => void;
  save: () => void;
  /** Places the party has discovered (the journal): the isle's page stays hidden until it is. */
  known: (id: string) => boolean;
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = '') => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
};

/** A species sprite on its own little canvas (`dark`: the ??? silhouette). */
export function speciesCanvas(s: Species, px: number, dark: boolean, clock = 0.2) {
  const c = el('canvas', 'bst-sprite');
  const scale = 2;
  c.width = c.height = px * scale;
  c.style.width = c.style.height = `${px}px`;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  const look: MonsterLook = lookOf(s, 3, 1);
  // Feet near the bottom; 2 backing pixels per unit, scaled to fit a ~30-unit monster.
  // Solo giants come at size 2 (1.4x): shrink them to fit the same card.
  const k = (px * scale) / 34 / (look.size === 2 ? 1.4 : 1) / bulkOf(look);
  ctx.setTransform(k, 0, 0, k, px * scale / 2, px * scale - 4 * k);
  if (look.special) seaMonster(ctx, look.special, 1, clock, false);
  else monster(ctx, look, clock, false);
  if (!dark && look.shiny) sparkle(ctx, 1, 0.3, 1);
  if (dark) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'source-atop';
    ctx.fillStyle = '#34315e';
    ctx.fillRect(0, 0, c.width, c.height);
  }
  return c;
}

const isleKnown = (h: BestiaryHost) => h.known(ISLE_ID) || speciesOf(HOME.Isle).some(s => (bestiary(h.game).seen[s.id] ?? 0) > 0);
const RANK: Record<Species['rank'], string> = { local: '', rare: 'Rare', boss: 'Boss' };

/** The Bestiary sheet. `page` picks a home (default: the first page with something left to find). */
export function showBestiary(h: BestiaryHost, page?: number) {
  const g = h.game, st = bestiary(g);
  const body = h.open('bestiary', 'Bestiary');
  body.replaceChildren();
  const book = bookProgress(g);
  const head = el('div', 'bst-head');
  head.append(el('strong', '', `${book.seen} of ${book.total} monsters met`),
    el('small', '', `Meet every monster of a land for ${pageGems(0)} Purple Gem; the whole book pays ${BOOK_GEMS} more.`));
  body.append(head);
  const tabs = el('div', 'bst-tabs');
  const shown = HOMES.map((_, i) => i);
  const cur = page ?? shown.find(i => { const p = pageProgress(g, i); return p.seen > 0 && p.seen < p.total; }) ?? 0;
  for (const i of shown) {
    const p = pageProgress(g, i), hidden = HOMES[i].hidden && !isleKnown(h);
    const name = hidden ? '???' : HOMES[i].name;
    const b = pixelButtonFor(`${name} ${p.seen}/${p.total}`, `chip${i === cur ? ' on' : ''}${p.seen === p.total ? ' done' : ''}`, () => showBestiary(h, i));
    tabs.append(b);
  }
  body.append(tabs);
  const home = HOMES[cur], hidden = home.hidden && !isleKnown(h);
  const p = pageProgress(g, cur);
  const sub = el('div', 'bst-page');
  sub.append(el('strong', '', hidden ? '??? (somewhere out at sea)' : home.name),
    el('small', '', `${hidden ? 'Sailors whisper of an isle hidden in the mist. Ask in port towns.' : home.hint} · ${p.seen}/${p.total}${st.paid.includes(cur) && p.seen >= p.total ? ' · complete!' : ''}`));
  body.append(sub);
  const grid = el('div', 'bst-grid');
  for (const s of speciesOf(cur)) {
    const met = (st.seen[s.id] ?? 0) > 0, won = st.won[s.id] ?? 0;
    const card = el('div', `bst-card ${s.rank}${met ? '' : ' unmet'}`);
    card.append(speciesCanvas(s, 64, !met));
    const info = el('div', 'bst-info');
    const tag = RANK[s.rank];
    info.append(el('strong', '', met ? s.name : '???'));
    if (tag) info.append(el('em', `bst-tag ${s.rank}`, tag));
    const hint = ruleHint(s), place = hidden ? 'a hidden place' : home.name;
    let note = s.note;
    if (!met) {
      if (s.home === HOME.Sea) note = hint + (s.rank === 'rare' ? ' Look for the sparkle.' : '');
      else if (s.rank === 'boss') note = `Guards a lair in ${place}.`;
      else if (s.rank === 'rare') note = `A rare sight in ${place}. Look for the sparkle.`;
      else {
        const habitat = s.home === HOME.Riverbanks ? 'Along rivers, lakes and marshes.' : `Lives in ${place}.`;
        note = hint ? `${habitat} ${hint}` : habitat;
      }
    }
    info.append(el('small', '', note));
    if (met && hint) info.append(el('small', 'bst-count', hint));
    if (met) info.append(el('small', 'bst-count', `Met ${st.seen[s.id]} · defeated ${won}`));
    card.append(info);
    grid.append(card);
  }
  body.append(grid);
}

/** The "New monster!" banner: one at a time, ~3.2 s or a tap. */
class Banner {
  private queue: Species[] = [];
  private busy = false;
  private node: HTMLElement | null = null;
  constructor(private host: BestiaryHost) {}

  push(s: Species) {
    this.queue.push(s);
    if (!this.busy) this.next();
  }

  private next() {
    const s = this.queue.shift();
    if (!s) { this.busy = false; return; }
    this.busy = true;
    const n = el('div', `bst-banner px-panel ${s.rank}`);
    n.setAttribute('role', 'status');
    const words = el('div', 'bst-banner-words');
    const where = HOMES[s.home].hidden ? 'Found only on Mistveil Isle' : s.home === HOME.Riverbanks ? 'Along rivers, lakes and marshes' : s.home === HOME.Highlands ? 'Lives in the Highlands' : `Found only in ${HOMES[s.home].name}`;
    const hint = ruleHint(s).replace(/\.$/, '');
    const habitat = s.home === HOME.Sea ? hint : [where, hint].filter(Boolean).join(' · ');
    words.append(el('small', 'bst-banner-kicker', s.rank === 'rare' ? 'Rare monster!' : s.rank === 'boss' ? 'New boss!' : 'New monster!'),
      el('strong', '', s.name), el('small', '', habitat));
    n.append(speciesCanvas(s, 64, false), words);
    let done = false;
    const close = () => {
      if (done) return;
      done = true;
      n.classList.add('out');
      setTimeout(() => { n.remove(); this.next(); }, 220);
    };
    n.addEventListener('pointerdown', e => { e.stopPropagation(); close(); });
    this.host.root.append(n);
    this.node = n;
    // Its ~3.2 s only counts while it is on screen: while the overlay host holds it behind a panel or
    // window (data-held, src/ui/overlayHost.ts) the clock waits, so it is never missed unseen.
    let left = 3200, last = performance.now();
    const tick = () => {
      if (done) return;
      const now = performance.now();
      if (n.dataset.held !== '1') left -= now - last;
      last = now;
      if (left <= 0) close(); else setTimeout(tick, 200);
    };
    setTimeout(tick, 200);
  }
}

/** Wire the bestiary into the game: the banner, page / book rewards, and a way to open the screen. */
export function installBestiary(host: BestiaryHost) {
  const banner = new Banner(host);
  host.events.on('monster_seen', e => {
    const s = speciesById(e.id);
    if (!s) return;
    if (e.first) banner.push(s);
    if (e.page) {
      host.sfx?.('loot');
      host.toast({ title: 'Bestiary page complete!', detail: `Every monster of ${HOMES[e.page.home].name} met · +${e.page.gems} Purple Gem${e.page.gems > 1 ? 's' : ''}`, tone: 'loot' });
    }
    if (e.book) host.toast({ title: 'Bestiary complete!', detail: `You have met every monster in the world · +${e.book.gems} Purple Gems`, tone: 'loot' });
    if (e.first || e.page || e.book) host.save();
  });
  host.events.on('landmark_reached', e => {
    if (e.id === ISLE_ID) host.toast({ title: 'Mistveil Isle!', detail: 'The hidden isle. Monsters live here that live nowhere else.', tone: 'region' });
  });
  return {
    open: (page?: number) => showBestiary(host, page),
    /** A one-line entry for other screens (the Map): "Bestiary 12/94", opens the screen. */
    entry: () => {
      const b = bookProgress(host.game);
      return pixelButtonFor(`Bestiary ${b.seen}/${b.total}`, 'nav-action bst-entry', () => showBestiary(host));
    },
  };
}

export { SPECIES };
