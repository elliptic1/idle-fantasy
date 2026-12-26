// Quests UI (docs/quests-design.md §6): the Quests tab button + badge, the one-line HUD tracker,
// the Quests sheet (story, dailies, weekly, board, side questlines), pixel dialogue beats,
// and quest markers on the globe. Everything is mounted from here so index.html stays untouched.
import { avatar, heroDress } from '../art';
import { paintFrontPortrait } from '../hero-front';
import type { Sfx } from '../audio';
import { format } from '../economy';
import { projectGlobe, type GlobeView } from '../bigworld/mapview';
import { msUntilNextDay, msUntilNextWeek } from './calendar';
import type { QuestNotice, QuestSystem } from './engine';
import { HERO_SLOT, MAIN, STORY_TITLE, type Beat, type Speaker } from './story';
import { ALL_CHAINS, chainKey } from './side';
import { cardModel, claimDetail, closestQuest, questSections, rewardChips, shortTitle, SOURCE_GLYPH, trackerRepeatsDest, trackerText } from './cards';
import { current, FAMILY_NAMES, MAX_BOARD_ACTIVE, MAX_SIDE_ACTIVE, type Quest } from './types';
import { pixelButtonFor, PixelIcon } from '../ui/pixel';
import { StoryReader } from './reader';
import { openStoryScroll, type StoryScroll } from './scroll';
import { TRAVEL, travelLabel } from '../ui/travel';
import { warpGems } from '../gems';
import { JOB_INDEX, JOBS, toJobId } from '../jobs/data';
import './quests.css';

/** A rewarded job's display name (rewards carry ids, 'dark_knight' style too). */
const jobName = (id: string) => { const j = toJobId(id); return j ? JOBS[JOB_INDEX[j]].name : id; };

export interface QuestHost {
  /** Open the shared sheet as `name` with a title; returns the (emptied) content element. */
  open(name: string, title: string): HTMLElement;
  /** Name of the open sheet ('' when closed). */
  panel(): string;
  close(): void;
  toast(n: QuestNotice): void;
  sfx(name: Sfx): void;
  save(): void;
  /** Warp (free fast travel) to a discovered town; returns true if it started, else toasts why. */
  travel(id: string): boolean;
}

export const PANEL = 'quests';

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = '') => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
};
const btn = (label: string, cls: string, fn: () => void) => {
  const b = pixelButtonFor(label, cls);
  b.addEventListener('click', e => { e.stopPropagation(); fn(); });
  return b;
};
const hm = (ms: number) => {
  const m = Math.max(1, Math.round(ms / 60_000));
  return m < 60 ? `${m}m` : m < 48 * 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${Math.floor(m / 1440)}d ${Math.floor(m / 60) % 24}h`;
};

export function mountQuestUi(sys: QuestSystem, host: QuestHost) {
  // ---- tab button + badge -----------------------------------------------------------------
  const nav = document.querySelector('nav');
  const tab = el('button', 'tab quests-tab');
  tab.id = 'quests-tab';
  tab.setAttribute('aria-label', 'Quests');
  // Like Heroes/Gear: a yellow label (style.css .tab.ready) when a quest is ready to claim or a
  // story beat is unread. No pip.
  tab.append(PixelIcon('quests', 'tab-icon'), el('span', '', 'Quests'));
  tab.addEventListener('click', () => { host.sfx('select'); open(); });
  if (nav) { nav.append(tab); nav.classList.add('has-quests'); }

  // ---- HUD tracker ------------------------------------------------------------------------
  const tracker = el('button', 'quest-tracker px-panel px-panel--dark');
  tracker.id = 'quest-tracker';
  tracker.hidden = true;
  tracker.addEventListener('click', () => { host.sfx('select'); open(); });
  const hud = document.querySelector('.hud');
  const journey = hud?.querySelector('.journey');
  if (journey) journey.after(tracker); else hud?.append(tracker);

  let renderedKey = '';
  let updaters: (() => void)[] = [];
  let reading: { beat: Beat; line: number } | null = null;
  // The story scroll (scroll.ts draws it, reader.ts decides what taps do).
  let scroll: StoryScroll | null = null;
  const reader = new StoryReader(sys, {
    show: (b, line, fresh) => {
      scroll ??= openStoryScroll({
        host: document.getElementById('game') ?? document.body,
        portrait, blip: () => host.sfx('blip'),
        onTap: () => { const s = reader.tap(); if (s !== 'reveal') host.sfx('select'); },
        onSkip: () => { host.sfx('select'); reader.skip(); },
        onBack: () => reader.dismiss(),
        onRevealed: () => reader.revealed(),
      });
      reading = { beat: b, line };
      scroll.show(b, line, fresh);
    },
    finish: () => scroll?.finish(),
    close: () => { scroll?.close(); scroll = null; reading = null; render(); },
    save: () => host.save(),
  });

  function key() {
    const s = sys.st, b = sys.board();
    return JSON.stringify([
      s.quests.map(q => [q.id, q.state, q.step]), s.tracked, s.autopilot, s.side, s.pendingBeats.length,
      sys.streak, b && [b.town.townId, b.offers.map(o => o.id), b.inRange, b.full], s.dayKey, s.weekKey,
      sys.headingQuest()?.id ?? null, s.quests.filter(q => sys.canGo(q)).map(q => q.id),
    ]);
  }

  function refresh() {
    const ready = sys.readyCount, text = ready > 0 ? `Claim! ${ready}` : sys.badge ? 'New story' : '';
    tab.classList.toggle('ready', !!text);
    if (tab.title !== text) tab.title = text;
    tab.setAttribute('aria-label', text ? `Quests, ${text}` : 'Quests');
    updateTracker();
    if (host.panel() !== PANEL) { if (reader.open) reader.dismiss(); reading = null; return; }
    if (reading) return;
    if (key() !== renderedKey) render(); else for (const u of updaters) u();
  }

  function updateTracker() {
    const ready = sys.readyCount;
    // Every quest progresses at once (t620u): the HUD line shows the active quest closest to done.
    const t = closestQuest(sys.st.quests);
    let text = '';
    if (ready && (!t || t.state === 'ready')) text = ready === 1 && t ? `✓ Ready to claim · ${t.title}` : `✓ ${ready} quest${ready > 1 ? 's' : ''} ready to claim`;
    else if (t) {
      text = (sys.heading(t) ? '➜ ' : '') + trackerText(t);
    }
    // The travel line above already says "→ Brookmere · 4 min": a step that only means going there is not repeated.
    const pin = document.getElementById('dest');
    if (!(ready && (!t || t.state === 'ready')) && pin && !pin.hidden && t && t.state === 'active' && trackerRepeatsDest(t, sys.goName(t), pin.dataset.name)) text = '';
    tracker.hidden = !text;
    if (tracker.textContent !== text) tracker.textContent = text;
    tracker.classList.toggle('ready', ready > 0 && (!t || t.state === 'ready'));
    tracker.setAttribute('aria-label', text ? `Quest: ${text}. Open quests.` : 'Quests');
  }

  /** The quest the HUD line showed when the sheet opened: listed first. Fixed while open, so cards don't move under a finger. */
  let pinned: string | null = null;

  function open() {
    if (reader.open) reader.dismiss();
    reading = null;
    pinned = closestQuest(sys.st.quests)?.id ?? null;
    host.open(PANEL, 'Quests');
    render();
  }

  // ---- the sheet --------------------------------------------------------------------------
  /** t621u: quest id whose card should animate up to the top after the next render (Go was tapped). */
  let animateTo: string | null = null;
  const reduceMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

  function render() {
    const root = host.panel() === PANEL ? document.getElementById('sheet-content') : null;
    if (!root) return;
    const scroll = root.scrollTop;
    const before = new Map<string, number>();
    for (const c of root.querySelectorAll<HTMLElement>('.q-card[data-qid]')) before.set(c.dataset.qid!, c.getBoundingClientRect().top);
    root.replaceChildren();
    updaters = [];
    renderedKey = key();
    const st = sys.st;
    const now = Date.now();

    // t398u: compact cards. Ready first, then active (tracked, story, side, board, daily, weekly),
    // then the board and side questlines on offer; finished things collapse into "Done".
    const beat = sys.nextBeat();
    if (beat) {
      const row = el('div', 'q-card q-beat');
      const main = el('div', 'q-main');
      const body = el('div', 'q-body');
      body.append(el('strong', 'q-title', 'New story scene'));
      main.append(el('span', 'q-icon', '✉'), body);
      const actions = el('div', 'q-actions');
      actions.append(btn('Read', 'gold-button small', () => { host.sfx('select'); startBeat(beat); }));
      row.append(main, actions);
      root.append(row);
    }

    // t620u: one short line so the old Track buttons are not missed.
    root.append(el('p', 'panel-meta q-all', 'All quests progress at once'));

    // t621u: the quest the party is heading to sits at the very top, with its status on the card.
    const hq = sys.headingQuest();
    const heading = hq && hq.state === 'active' ? hq : null;
    // Right after it, the quest the HUD line shows, so tapping that line lands on it (Todd 2026-12-22).
    const top = [heading, st.quests.find(q => q.id === pinned && q.state === 'active' && q !== heading)].filter(q => !!q);
    if (top.length) root.append(el('h2', 'hero-label', 'Now'));
    for (const q of top) root.append(card(q));

    const sections = questSections(st.quests, null);
    const ready = sections.ready;
    const active = sections.active.filter(q => !top.includes(q));
    if (ready.length) {
      root.append(el('h2', 'hero-label', 'Ready'));
      for (const q of ready) root.append(card(q));
    }

    const ah = el('h2', 'hero-label', 'Active');
    ah.append(el('span', 'q-resets', `☀ ${hm(msUntilNextDay(now))} · ❖ ${hm(msUntilNextWeek(now))}`));
    ah.title = 'Dailies and weeklies reset in';
    root.append(ah);
    for (const q of active) root.append(card(q));
    if (!active.length && !top.length) root.append(el('p', 'panel-meta', st.story.done ? 'The Starforge burns again. Every board stays open.' : 'New quests soon.'));
    if (![...active, ...top].some(q => q.source === 'board' || q.source === 'side')) root.append(el('p', 'panel-meta q-tip', 'Town boards have more quests.'));

    if (st.story.chapter > 0) {
      const history = el('details', 'q-done');
      history.open = expanded.has('story');
      history.addEventListener('toggle', () => {
        if (history.open) expanded.add('story'); else expanded.delete('story');
      });
      history.append(el('summary', 'q-done-sum', 'Replay story · ' + STORY_TITLE));
      for (const q of MAIN.slice(0, st.story.chapter)) {
        const row = el('div', 'q-card');
        row.append(el('strong', 'q-title', q.title), btn('Replay', 'gold-button small', () => {
          host.sfx('select');
          reader.replay(q);
        }));
        history.append(row);
      }
      root.append(history);
    }
    root.append(boardSection());
    root.append(sideSection());
    root.append(doneSection());
    if (animateTo) {
      const id = animateTo;
      animateTo = null;
      const c = root.querySelector<HTMLElement>('[data-qid="' + CSS.escape(id) + '"]');
      if (c) {
        root.scrollTop = 0;
        const prev = before.get(id);
        const dy = prev === undefined ? -Math.min(root.clientHeight, 240) : prev - c.getBoundingClientRect().top;
        if (!reduceMotion() && typeof c.animate === 'function') {
          c.animate([{ transform: 'translateY(' + dy + 'px)', opacity: prev === undefined ? 0.2 : 1 }, { transform: 'none', opacity: 1 }],
            { duration: 420, easing: 'cubic-bezier(.2,.8,.2,1)' });
        }
      } else root.scrollTop = scroll;
    } else root.scrollTop = scroll;
  }

  /** Expanded cards (tap a card for its story and full objective); kept across re-renders. */
  const expanded = new Set<string>();

  /** One compact card: icon, short title, objective icon + bar + 3/5, reward chips; details on tap. */
  function cardShell(id: string, glyph: string, title: string, fullTitle: string, details: string[], cls = '') {
    const row = el('div', `q-card${cls ? ` ${cls}` : ''}`);
    const main = el('button', 'q-main');
    main.type = 'button';
    const body = el('div', 'q-body');
    const head = el('strong', 'q-title', title);
    body.append(head);
    main.append(el('span', 'q-icon', glyph), body);
    const more = el('div', 'q-details');
    if (fullTitle !== title) more.append(el('p', 'q-full', fullTitle));
    for (const d of details) more.append(el('p', '', d));
    const open = expanded.has(id);
    more.hidden = !open;
    main.setAttribute('aria-expanded', String(open));
    main.setAttribute('aria-label', `${fullTitle}. ${open ? 'Hide' : 'Show'} details`);
    main.addEventListener('click', () => {
      const now = !expanded.has(id);
      if (now) expanded.add(id); else expanded.delete(id);
      more.hidden = !now;
      main.setAttribute('aria-expanded', String(now));
      main.setAttribute('aria-label', `${fullTitle}. ${now ? 'Hide' : 'Show'} details`);
      row.classList.toggle('open', now);
    });
    row.dataset.qid = id;
    row.classList.toggle('open', open);
    const actions = el('div', 'q-actions');
    row.append(main, actions, more);
    return { row, body, actions, more };
  }

  function chips(r: ReturnType<QuestSystem['rewardFor']>) {
    const box = el('div', 'q-rewards');
    const list = rewardChips(r, format);
    box.setAttribute('aria-label', `Reward: ${list.map(c => c.label).join(', ')}`);
    for (const c of list) {
      const chip = el('span', c.wide ? 'q-chip q-chip-wide' : 'q-chip');
      chip.title = c.label;
      chip.append(PixelIcon(c.icon));
      if (c.text) chip.append(el('b', '', c.text));
      box.append(chip);
    }
    return box;
  }

  function progressRow(q: Quest) {
    const m = cardModel(q);
    const row = el('div', 'q-prog');
    const bar = el('div', 'q-bar');
    const fill = el('i');
    bar.append(fill);
    const num = el('span', 'q-num');
    row.append(PixelIcon(m.objIcon, 'q-obj'), bar, num);
    const upd = () => {
      const c = cardModel(q);
      num.textContent = c.ready ? '✓' : c.progress;
      fill.style.width = `${c.pct}%`;
      row.title = current(q)?.label ?? '';
    };
    upd();
    return { row, upd };
  }

  function card(q: Quest, extra: string[] = []) {
    const m = cardModel(q);
    const going = sys.heading(q);
    const step = q.state === 'active' ? current(q) : undefined;
    // The objective is on the card itself, so the details only add which step it is.
    const lore = step ? m.details.slice(1) : [...m.details];
    if (step && q.steps.length > 1) lore.unshift(`Step ${q.step + 1} of ${q.steps.length}`);
    if (q.source === 'story') {
      const mq = MAIN.find(x => `main:${x.n}` === q.id);
      if (mq) lore.push(`${STORY_TITLE} · Chapter ${mq.chapter} of ${MAIN[MAIN.length - 1].chapter}: ${mq.chapterTitle}`);
    }
    const { row, body, actions, more } = cardShell(q.id, m.glyph, m.title, m.fullTitle, [...lore, ...extra], `${q.state}${going ? ' going' : ''}`);
    const prog = progressRow(q);
    updaters.push(prog.upd);
    if (step) body.append(el('span', 'q-step', step.label));
    body.append(prog.row, chips(sys.rewardFor(q)));
    if (going) {
      const st = el('div', 'q-going');
      st.setAttribute('role', 'status');
      st.append(PixelIcon('boot'), el('span', '', 'Party heading there now'));
      body.append(st);
    }
    if (q.state === 'ready') {
      actions.append(btn('Claim', 'gold-button small', () => claim(q)));
    } else if (going) {
      const h = btn('Stop', 'buy q-go on', () => stop());
      h.title = `Heading to ${placeName(q)}`;
      h.setAttribute('aria-label', `Heading to ${placeName(q)}. Stop`);
      actions.append(h);
    } else if (sys.canGo(q)) {
      const g = btn('➜ Go', 'gold-button small q-go', () => go(q));
      g.setAttribute('aria-label', `Go: walk to ${placeName(q)}`);
      actions.append(g);
    }
    if (q.state === 'active' && (q.source === 'board' || q.source === 'side')) {
      more.append(btn('Abandon', 'buy q-abandon', () => {
        if (!confirmAbandon(q)) return;
        sys.abandon(q.id); host.sfx('select'); host.save(); render();
      }));
    }
    return row;
  }

  /** "Brookmere", or the quest's short title when its step names no place. */
  function placeName(q: Quest) { return sys.goName(q) ?? shortTitle(q.title); }

  /**
   * Go (t621u): head to this quest and keep the sheet open. The quest moves to the top with a short
   * animation and says "Party heading there now". Only one quest is the destination: Go on another
   * quest switches it.
   */
  function go(q: Quest) {
    if (!sys.go(q.id)) return;
    host.sfx('select');
    animateTo = q.id;
    host.save();
    render();
  }

  function stop() {
    sys.stopGoing();
    host.sfx('select');
    host.save();
    render();
  }

  function boardSection() {
    const box = el('section', 'q-board');
    const b = sys.board();
    const h = el('h2', 'hero-label', b ? `${b.town.name}` : 'Quest board');
    h.append(el('span', '', `⚑ ${sys.activeOf('board').length}/${MAX_BOARD_ACTIVE}`));
    box.append(h);
    if (!b) { box.append(el('p', 'panel-meta', 'Visit a town to see its board.')); return box; }
    if (!b.inRange) {
      const { row, body, actions } = cardShell(`board:${b.town.townId}`, '⚑', `${b.distance.toLocaleString('en-US')} pace${b.distance === 1 ? '' : 's'} away`,
        `${b.town.name}'s board`, ['Boards can be read in town.', TRAVEL.warp.hint]);
      body.append(el('small', 'q-sub', 'Board is in town'));
      const warp = btn(travelLabel('warp', warpGems(b.distance)), 'buy travel-btn', () => { if (host.travel(b.town.townId)) host.save(); });
      warp.prepend(PixelIcon(TRAVEL.warp.icon));
      warp.append(PixelIcon('pgem'));   // t378u: warps cost Purple Gems
      warp.setAttribute('aria-label', TRAVEL.warp.hint);
      actions.append(warp);
      box.append(row);
      return box;
    }
    if (!b.offers.length) box.append(el('p', 'panel-meta', 'Nothing here for your party today. New notices at midnight.'));
    if (sys.readNotices()) host.save();
    for (const o of b.offers) {
      const m = cardModel(o);
      const steps = o.steps.length > 1 ? [o.steps.map(s => s.label).join(' → ')] : [];
      const { row, body, actions } = cardShell(`offer:${o.id}`, m.glyph, m.title, m.fullTitle, [...steps, ...m.details], 'offer');
      body.append(progressRow(o).row, chips(sys.rewardFor(o)));
      const acc = btn(b.full ? 'Full' : 'Accept', 'buy', () => {
        if (!sys.accept(o.id)) return;
        host.sfx('select');
        host.toast({ title: 'Quest accepted', detail: o.title });
        host.save();
        render();
      });
      acc.disabled = b.full;
      actions.append(acc);
      box.append(row);
    }
    if (b.full) box.append(el('p', 'panel-meta', `Board quests full (${MAX_BOARD_ACTIVE}).`));
    return box;
  }

  function sideSection() {
    const box = el('section', 'q-side');
    const st = sys.st;
    const offered = sys.sideOffers();
    const hidden = !offered.length && ALL_CHAINS.some(c => st.side[chainKey(c)] === 'offered');
    const h = el('h2', 'hero-label', 'Side quests');
    h.append(el('span', '', `❧ ${sys.sideSlots()}/${MAX_SIDE_ACTIVE}`));
    box.append(h);
    for (const c of offered) {
      const k = chainKey(c);
      const { row, body, actions } = cardShell(`side:${k}`, SOURCE_GLYPH.side, shortTitle(c.title), c.title,
        [c.blurb, `${FAMILY_NAMES[c.family]} · ${c.steps.length} steps`, 'One-time reward on completion.'], 'offer');
      // The real reward (XP, gold, gems, gear tier), as on active quest cards.
      const preview = sys.sideRewardPreview(k);
      if (preview) body.append(chips(preview));
      const b = btn('Start', 'buy', () => { if (sys.startSide(k)) { host.sfx('select'); host.save(); render(); } });
      b.disabled = sys.sideSlots() >= MAX_SIDE_ACTIVE;
      actions.append(b);
      box.append(row);
    }
    const locked = ALL_CHAINS.filter(c => !st.side[chainKey(c)]).length;
    if (!offered.length) box.append(el('p', 'panel-meta', hidden ? 'Too easy here. More in tougher lands.' : locked ? 'More wait in far lands.' : 'None on offer.'));
    return box;
  }

  /** Finished things and the fine print, collapsed by default. */
  function doneSection() {
    const st = sys.st;
    const d = el('details', 'q-done');
    if (expanded.has('done')) d.open = true;
    d.addEventListener('toggle', () => { if (d.open) expanded.add('done'); else expanded.delete('done'); });
    const sum = el('summary', 'q-done-sum');
    sum.append(el('span', '', `✓ Done · ${st.claimed}`));
    d.append(sum);
    // Todd 2026-12-13: no titles (old saves may still hold some; they are not shown).
    const doneChains = ALL_CHAINS.filter(c => st.side[chainKey(c)] === 'done');
    for (const c of doneChains) d.append(el('p', 'q-done-row', `❧ ${c.title} ✓`));
    const streak = sys.streak;
    d.append(el('p', 'panel-meta', streak
      ? `Streak: ${streak} day${streak > 1 ? 's' : ''} · daily and weekly rewards +${Math.round(sys.streakBonus * 100)}%`
      : 'Finish a daily each day to build a streak (up to +50% rewards).'));
    d.append(el('p', 'panel-meta', 'Hunts, travel and exploring move on while you\'re away. Dungeons, wrecks, guardians, sea monsters, ocean crossings and Star Shards wait for you.'));
    return d;
  }

  function confirmAbandon(q: Quest) {
    try { return window.confirm(`Abandon “${q.title}”? Progress on it will be lost.`); } catch { return true; }
  }

  function claim(q: Quest) {
    // The reward popup goes first, ahead of anything the claim hook has to say.
    const r = sys.claim(q.id, paid => {
      host.sfx('loot');
      host.toast({ title: `${q.title} claimed!`, detail: claimDetail(paid, format), tone: 'loot' });
    });
    if (!r) return;
    for (const u of r.unlocks) {
      host.toast(u.type === 'unlockJob'
        ? { title: 'New job unlocked!', detail: `${jobName(u.jobId)} · change jobs in town`, tone: 'level' }
        : { title: 'A job trial is complete', detail: 'See the Heroes screen for newly available jobs.', tone: 'level' });
    }
    host.save();
    const next = sys.nextBeat();
    if (next && q.source === 'story') startBeat(next); else render();
  }

  // ---- dialogue beats: the story scroll (scroll.ts draws it, reader.ts decides what taps do) ------
  function startBeat(b: Beat) {
    if (host.panel() !== PANEL) return;
    reader.start(b);
  }

  function portrait(who: Speaker) {
    const c = el('canvas', 'portrait q-portrait');
    c.width = c.height = 32;
    const ctx = c.getContext('2d');
    if (!ctx) return c;
    ctx.imageSmoothingEnabled = false;
    const slot = HERO_SLOT[who];
    if (slot !== undefined) {
      paintFrontPortrait(c, sys.game.heroes[slot]?.job ?? slot, { dress: sys.game.heroes[slot] ? heroDress(sys.game, slot) : undefined }, 'bust');   // GB-134: what they wear
    } else if (who === 'pell') drawPell(ctx);
    else drawGlim(ctx);
    return c;
  }

  // ---- globe markers ----------------------------------------------------------------------
  function drawGlobe(ctx: CanvasRenderingContext2D, view: GlobeView) {
    // The flag marks where the party is heading (its Go destination), not a tracked quest.
    const tracked = sys.headingQuest()?.id ?? null;
    const list = sys.quests.filter(q => q.state === 'active' && current(q)?.p).sort(a => a.id === tracked ? 1 : -1);
    for (const q of list) {
      const s = projectGlobe(view, current(q)!.p!);
      if (!s) continue;
      const x = Math.round(s.x), y = Math.round(s.y);
      if (q.id === tracked) {
        ctx.fillStyle = '#1c1830';
        ctx.fillRect(x - 1, y - 8, 7, 6); ctx.fillRect(x - 1, y - 8, 3, 10);
        ctx.fillStyle = '#ffd34d';
        ctx.fillRect(x, y - 7, 5, 4);
        ctx.fillStyle = '#fff0d3';
        ctx.fillRect(x, y - 7, 1, 8);
      } else {
        ctx.fillStyle = '#1c1830';
        ctx.fillRect(x - 2, y - 1, 5, 3); ctx.fillRect(x - 1, y - 2, 3, 5);
        ctx.fillStyle = '#fff0d3';
        ctx.fillRect(x - 1, y, 3, 1); ctx.fillRect(x, y - 1, 1, 3);
      }
    }
  }

  return { refresh, open, drawGlobe, tab, tracker };
}

// Small hand-placed pixel portraits for the two story NPCs (original designs).
function px(ctx: CanvasRenderingContext2D, color: string, rects: number[][]) {
  ctx.fillStyle = color;
  for (const [x, y, w, h] of rects) ctx.fillRect(x, y, w, h);
}
function drawPell(ctx: CanvasRenderingContext2D) {
  px(ctx, '#4b3a5a', [[8, 4, 16, 3], [6, 7, 20, 2]]);                  // floppy hat
  px(ctx, '#6d5584', [[10, 2, 12, 3]]);
  px(ctx, '#f0c8a0', [[10, 9, 12, 9]]);                                 // face
  px(ctx, '#1c1830', [[12, 12, 2, 2], [18, 12, 2, 2]]);                 // eyes
  px(ctx, '#c9b8a8', [[11, 11, 4, 1], [17, 11, 4, 1]]);                 // brows
  px(ctx, '#f4f0e8', [[9, 16, 14, 5], [11, 21, 10, 3], [13, 24, 6, 2]]); // beard
  px(ctx, '#b07848', [[7, 22, 3, 8], [22, 22, 3, 8]]);                  // coat
  px(ctx, '#e0b060', [[24, 18, 5, 7]]);                                 // rolled map
  px(ctx, '#a07030', [[24, 18, 5, 1], [24, 24, 5, 1]]);
}
function drawGlim(ctx: CanvasRenderingContext2D) {
  px(ctx, '#7a5a20', [[14, 3, 4, 4], [14, 25, 4, 4], [3, 14, 4, 4], [25, 14, 4, 4]]);
  px(ctx, '#ffd34d', [[14, 5, 4, 22], [5, 14, 22, 4], [10, 9, 12, 14], [8, 11, 16, 10]]);
  px(ctx, '#fff6c0', [[12, 11, 8, 4], [11, 12, 2, 2]]);
  px(ctx, '#1c1830', [[12, 15, 2, 3], [18, 15, 2, 3], [14, 20, 4, 1]]); // face
  px(ctx, '#ff9a8a', [[10, 18, 2, 1], [20, 18, 2, 1]]);                  // blush
}
