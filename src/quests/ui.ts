// Quests UI (docs/quests-design.md §6): the Quests tab button + badge, the one-line HUD tracker,
// the Quests sheet (story, dailies, weekly, board, side questlines, titles), pixel dialogue beats,
// and quest markers on the globe. Everything is mounted from here so index.html stays untouched.
import { avatar } from '../art';
import type { Sfx } from '../audio';
import { format } from '../economy';
import { projectGlobe, type GlobeView } from '../bigworld/mapview';
import { msUntilNextDay, msUntilNextWeek } from './calendar';
import type { QuestNotice, QuestSystem } from './engine';
import { HERO_SLOT, MAIN, SPEAKER_NAME, STORY_TITLE, type Beat, type Speaker } from './story';
import { ALL_CHAINS, chainKey } from './side';
import { current, FAMILY_NAMES, MAX_BOARD_ACTIVE, MAX_SIDE_ACTIVE, percent, type Quest } from './types';
import { pixelButtonFor, PixelDialog, PixelIcon } from '../ui/pixel';
import { TRAVEL, travelLabel } from '../ui/travel';
import { warpGems } from '../gems';
import './quests.css';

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
const SOURCE_ICON: Record<Quest['source'], string> = { story: '✦', board: '⚑', daily: '☀', weekly: '❖', side: '❧' };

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
const count = (q: Quest) => {
  const o = current(q);
  if (!o || q.state !== 'active') return '';
  return `${Math.floor(Math.min(q.have, o.count)).toLocaleString('en-US')}/${o.count.toLocaleString('en-US')}`;
};

export function mountQuestUi(sys: QuestSystem, host: QuestHost) {
  // ---- tab button + badge -----------------------------------------------------------------
  const nav = document.querySelector('nav');
  const tab = el('button', 'tab quests-tab');
  tab.id = 'quests-tab';
  tab.setAttribute('aria-label', 'Quests');
  // A pip like the Heroes/Gear tabs (style.css .pip) when a quest is ready to claim.
  const badge = el('i', 'pip', 'Claim!');
  badge.id = 'quests-ready';
  badge.setAttribute('aria-hidden', 'true');
  badge.hidden = true;
  tab.append(PixelIcon('quests', 'tab-icon'), el('span', '', 'Quests'), badge);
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

  function key() {
    const s = sys.st, b = sys.board();
    return JSON.stringify([
      s.quests.map(q => [q.id, q.state, q.step]), s.tracked, s.autopilot, s.side, s.titles, s.title, s.pendingBeats.length,
      sys.streak, b && [b.town.townId, b.offers.map(o => o.id), b.inRange, b.full], s.dayKey, s.weekKey,
    ]);
  }

  function refresh() {
    badge.hidden = !sys.badge;
    tab.setAttribute('aria-label', sys.badge ? 'Quests (ready to claim)' : 'Quests');
    updateTracker();
    if (host.panel() !== PANEL) { reading = null; return; }
    if (reading) return;
    if (key() !== renderedKey) render(); else for (const u of updaters) u();
  }

  function updateTracker() {
    const ready = sys.readyCount;
    const t = sys.tracked;
    let text = '';
    if (ready && (!t || t.state === 'ready')) text = ready === 1 && t ? `✓ Ready to claim · ${t.title}` : `✓ ${ready} quest${ready > 1 ? 's' : ''} ready to claim`;
    else if (t) {
      const o = current(t);
      const steer = sys.st.autopilot && sys.target(t) ? '➜ ' : '';
      text = o ? `${steer}${SOURCE_ICON[t.source]} ${o.label} · ${count(t)}` : t.title;
    }
    tracker.hidden = !text;
    if (tracker.textContent !== text) tracker.textContent = text;
    tracker.classList.toggle('ready', ready > 0 && (!t || t.state === 'ready'));
    tracker.setAttribute('aria-label', text ? `Quest: ${text}. Open quests.` : 'Quests');
  }

  function open() {
    reading = null;
    host.open(PANEL, 'Quests');
    render();
  }

  // ---- the sheet --------------------------------------------------------------------------
  function render() {
    const root = host.panel() === PANEL ? document.getElementById('sheet-content') : null;
    if (!root) return;
    const scroll = root.scrollTop;
    root.replaceChildren();
    updaters = [];
    renderedKey = key();
    const st = sys.st;

    const meta = el('p', 'panel-meta q-meta', `${st.claimed} quests done${st.title ? ` · Title: ${st.title}` : ''}`);
    root.append(meta);

    const beat = sys.nextBeat();
    if (beat) {
      const card = el('div', 'q-beat');
      card.append(el('span', 'q-beat-icon', '✉'), el('div', 'row-info'), btn('Read', 'buy', () => { host.sfx('select'); startBeat(beat); }));
      (card.children[1] as HTMLElement).append(el('strong', '', 'A new story scene'), el('small', '', `${sys.unreadBeats} unread`));
      root.append(card);
    }

    // Story
    root.append(el('h2', 'hero-label', `Story · ${STORY_TITLE}`));
    const story = st.quests.find(q => q.source === 'story');
    const m = story ? MAIN.find(x => `main:${x.n}` === story.id) : undefined;
    if (m) root.append(el('p', 'panel-meta', `Chapter ${m.chapter} of ${MAIN[MAIN.length - 1].chapter}: ${m.chapterTitle}`));
    if (story) root.append(card(story));
    else root.append(el('p', 'panel-meta', st.story.done
      ? 'The Starforge burns again. The whole world is yours to roam: every place, side quest and board stays open.'
      : 'The next chapter begins soon.'));

    // Steering toggle
    const steer = btn(st.autopilot ? 'Head toward quest: On' : 'Head toward quest: Off', `nav-action q-toggle${st.autopilot ? ' on' : ''}`, () => {
      sys.setAutopilot(!st.autopilot);
      host.sfx('select');
      host.toast(st.autopilot
        ? { title: 'Heading toward your quest', detail: 'The party leans toward the tracked objective. Drag to steer any time.' }
        : { title: 'Free walking', detail: 'The party walks where it likes again.' });
      host.save();
      render();
    });
    steer.setAttribute('aria-pressed', String(st.autopilot));
    root.append(steer);

    // Ready to claim (all sources)
    const ready = st.quests.filter(q => q.state === 'ready' && q.source !== 'story');
    if (ready.length) { root.append(el('h2', 'hero-label', 'Ready to claim')); for (const q of ready) root.append(card(q)); }

    // Accepted board + side quests
    const mine = st.quests.filter(q => q.state === 'active' && (q.source === 'board' || q.source === 'side'));
    const h = el('h2', 'hero-label', 'Your quests');
    h.append(el('span', '', `${sys.activeOf('board').length}/${MAX_BOARD_ACTIVE} board · ${sys.activeOf('side').length}/${MAX_SIDE_ACTIVE} side`));
    root.append(h);
    if (mine.length) for (const q of mine) root.append(card(q));
    else root.append(el('p', 'panel-meta', 'Pick up quests from town and port boards, or start a side questline below.'));

    // Dailies + weekly
    const now = Date.now();
    const dh = el('h2', 'hero-label', 'Daily');
    dh.append(el('span', '', `resets in ${hm(msUntilNextDay(now))}`));
    root.append(dh);
    const streak = sys.streak;
    root.append(el('p', 'panel-meta q-streak', streak
      ? `Streak: ${streak} day${streak > 1 ? 's' : ''} · daily and weekly rewards +${Math.round(sys.streakBonus * 100)}%`
      : 'Finish a daily each day to build a streak (up to +50% rewards).'));
    for (const q of st.quests.filter(q => q.source === 'daily' && q.state === 'active')) root.append(card(q));
    const wh = el('h2', 'hero-label', 'Weekly');
    wh.append(el('span', '', `resets in ${hm(msUntilNextWeek(now))}`));
    root.append(wh);
    for (const q of st.quests.filter(q => q.source === 'weekly' && q.state === 'active')) root.append(card(q));
    if (!st.quests.some(q => q.source === 'weekly' && q.state === 'active')) root.append(el('p', 'panel-meta', 'This week\'s quests are done. New ones on Monday.'));

    // Board
    root.append(boardSection());

    // Side questlines
    root.append(el('h2', 'hero-label', 'Side questlines'));
    let locked = 0;
    for (const c of ALL_CHAINS) {
      const k = chainKey(c);
      const s = st.side[k];
      if (!s) { locked++; continue; }
      if (s === 'active') continue; // listed under Your quests
      const row = el('div', `party-row q-card${s === 'done' ? ' done' : ''}`);
      const info = el('div', 'row-info');
      info.append(el('strong', '', `${FAMILY_NAMES[c.family]} · ${c.title}`), el('small', '', s === 'done' ? `✓ Title earned: ${c.reward.title}` : c.blurb));
      if (s === 'offered') info.append(el('small', 'q-reward', `${c.steps.length} steps · title “${c.reward.title}”`));
      row.append(el('span', 'q-icon', SOURCE_ICON.side), info);
      if (s === 'offered') {
        const b = btn('Start', 'buy', () => { if (sys.startSide(k)) { host.sfx('select'); host.save(); render(); } });
        b.disabled = sys.activeOf('side').length >= MAX_SIDE_ACTIVE;
        row.append(b);
      }
      root.append(row);
    }
    if (locked) root.append(el('p', 'panel-meta', `${locked} more questline${locked > 1 ? 's' : ''} wait in lands you haven't reached yet.`));

    // Titles
    if (st.titles.length) {
      root.append(el('h2', 'hero-label', 'Titles'));
      const chips = el('div', 'map-filters');
      for (const t of st.titles) chips.append(btn(t, `chip${t === st.title ? ' on' : ''}`, () => { sys.wearTitle(t === st.title ? null : t); host.sfx('select'); host.save(); render(); }));
      root.append(chips);
    }
    root.append(el('p', 'panel-meta', 'Hunts, travel and exploring move on while you\'re away. Dungeons, wrecks, guardians, sea monsters, ocean crossings and Star Shards wait for you. Finished quests wait to be claimed.'));
    root.scrollTop = scroll;
  }

  function boardSection() {
    const box = el('section', 'q-board');
    const b = sys.board();
    const h = el('h2', 'hero-label', b ? `${b.town.name}'s board` : 'Quest board');
    if (b) h.append(el('span', '', b.town.port ? 'Port' : 'Town'));
    box.append(h);
    if (!b) { box.append(el('p', 'panel-meta', 'Visit a town or port to see its quest board.')); return box; }
    if (!b.inRange) {
      const row = el('div', 'party-row q-card');
      const info = el('div', 'row-info');
      info.append(el('strong', '', `${b.town.name} is ${b.distance.toLocaleString('en-US')} tiles away`), el('small', '', 'Boards can be read in town.'), el('small', 'travel-hint', TRAVEL.warp.hint));
      const warp = btn(travelLabel('warp', warpGems(b.distance)), 'buy travel-btn', () => { if (host.travel(b.town.townId)) host.save(); });
      warp.prepend(PixelIcon(TRAVEL.warp.icon));
      warp.append(PixelIcon('pgem'));   // t378u: warps cost Purple Gems
      warp.setAttribute('aria-label', TRAVEL.warp.hint);
      row.append(el('span', 'q-icon', '⚑'), info, warp);
      box.append(row);
      return box;
    }
    if (!b.offers.length) box.append(el('p', 'panel-meta', 'Nothing left on this board today. New notices at midnight.'));
    for (const o of b.offers) {
      const row = el('div', 'party-row q-card offer');
      const info = el('div', 'row-info');
      const r = sys.rewardFor(o);
      info.append(el('strong', '', o.title), el('small', '', o.blurb), el('small', 'q-step', o.steps.map(s => s.label).join(' → ')),
        el('small', 'q-reward', rewardText(r)));
      const acc = btn(b.full ? 'Full' : 'Accept', 'buy', () => {
        if (!sys.accept(o.id)) return;
        host.sfx('select');
        host.toast({ title: 'Quest accepted', detail: `${o.title} · tracked` });
        host.save();
        render();
      });
      acc.disabled = b.full;
      row.append(el('span', 'q-icon', SOURCE_ICON.board), info, acc);
      box.append(row);
    }
    if (b.full) box.append(el('p', 'panel-meta', `You can carry ${MAX_BOARD_ACTIVE} board quests at once. Finish or abandon one to take another.`));
    return box;
  }

  function rewardText(r: ReturnType<QuestSystem['rewardFor']>) {
    return `Reward: ${format(r.xp)} XP · ${format(r.gold)} gold${r.gearTier ? ` · Tier ${r.gearTier} gear` : ''}${r.title ? ` · title “${r.title}”` : ''}${r.unlocks.some(u => u.type === 'unlockJob') ? ' · new job' : r.unlocks.length ? ' · job trial' : ''}`;
  }

  function card(q: Quest) {
    const tracked = sys.st.tracked === q.id;
    const row = el('div', `party-row q-card ${q.state}${tracked ? ' tracked' : ''}`);
    const info = el('div', 'row-info');
    const step = el('small', 'q-step');
    const bar = el('div', 'q-bar');
    const fill = el('i');
    bar.append(fill);
    const steps = q.steps.length > 1 ? ` (step ${Math.min(q.step + 1, q.steps.length)}/${q.steps.length})` : '';
    const upd = () => {
      const o = current(q);
      step.textContent = q.state === 'ready' ? '✓ Complete · ready to claim' : `${o?.label ?? ''}${steps} · ${count(q)}`;
      fill.style.width = `${percent(q)}%`;
    };
    upd();
    updaters.push(upd);
    info.append(el('strong', '', q.title), step, bar);
    if (q.giver) info.append(el('small', 'q-giver', `From ${q.giver.name}`));
    info.append(el('small', 'q-reward', rewardText(sys.rewardFor(q))));
    row.append(el('span', 'q-icon', SOURCE_ICON[q.source]), info);
    const actions = el('div', 'q-actions');
    if (q.state === 'ready') {
      actions.append(btn('Claim', 'gold-button small', () => claim(q)));
    } else {
      if (!tracked) actions.append(btn('Track', 'buy', () => { sys.track(q.id); host.sfx('select'); host.save(); render(); }));
      else actions.append(Object.assign(el('span', 'q-tracked', 'Tracked'), {}));
      if (q.source === 'board' || q.source === 'side') {
        actions.append(btn('Abandon', 'buy q-abandon', () => {
          if (!confirmAbandon(q)) return;
          sys.abandon(q.id); host.sfx('select'); host.save(); render();
        }));
      }
    }
    row.append(actions);
    return row;
  }

  function confirmAbandon(q: Quest) {
    try { return window.confirm(`Abandon “${q.title}”? Progress on it will be lost.`); } catch { return true; }
  }

  function claim(q: Quest) {
    const r = sys.claim(q.id);
    if (!r) return;
    host.sfx('loot');
    const gear = r.gear ? (r.gear.equipped ? ` · Tier ${r.gear.tier} gear equipped` : ` · gear salvaged for ${format(r.gear.gold)} gold`) : '';
    host.toast({ title: `${q.title} claimed!`, detail: `+${format(r.xp)} XP · +${format(r.gold)} gold${gear}`, tone: 'loot' });
    if (r.title) host.toast({ title: `Title earned: ${r.title}`, detail: 'Wear it from the Quests tab.', tone: 'level' });
    for (const u of r.unlocks) {
      host.toast(u.type === 'unlockJob'
        ? { title: 'New job unlocked!', detail: `${u.jobId} · change jobs in town`, tone: 'level' }
        : { title: 'A job trial is complete', detail: 'See the Heroes screen for newly available jobs.', tone: 'level' });
    }
    host.save();
    const next = sys.nextBeat();
    if (next && q.source === 'story') startBeat(next); else render();
  }

  // ---- dialogue beats ---------------------------------------------------------------------
  function startBeat(b: Beat) {
    reading = { beat: b, line: 0 };
    drawBeat();
  }

  function drawBeat() {
    const root = host.panel() === PANEL ? document.getElementById('sheet-content') : null;
    if (!root || !reading) return;
    const { beat, line } = reading;
    const l = beat.lines[line];
    root.replaceChildren();
    root.scrollTop = 0;
    // PixelDialog: typewriter text with a soft blip; a tap while it types shows the whole line,
    // a tap once it is out goes to the next line (like the classic menus).
    const narrator = l.who === 'narrator';
    const { box } = PixelDialog({
      speaker: narrator ? undefined : SPEAKER_NAME[l.who], text: l.text, narrator,
      portrait: narrator ? undefined : portrait(l.who), className: 'q-dialogue',
      blip: () => host.sfx('blip'), onNext: () => next.click(),
    });
    const last = line >= beat.lines.length - 1;
    const next = btn(last ? 'Done' : 'Next ▸', 'gold-button small is-cursor', () => {
      host.sfx('select');
      if (!reading) return;
      if (reading.line < reading.beat.lines.length - 1) { reading.line++; drawBeat(); return; }
      sys.readBeat(reading.beat.id);
      host.save();
      const more = sys.nextBeat();
      if (more) startBeat(more); else { reading = null; render(); }
    });
    const skip = btn('Skip', 'buy q-skip', () => { if (!reading) return; sys.readBeat(reading.beat.id); host.save(); reading = null; render(); });
    const bar = el('div', 'q-dialogue-bar');
    bar.append(el('small', 'panel-meta', `${line + 1} / ${beat.lines.length}`), skip, next);
    root.append(box, bar);
    next.focus();
  }

  function portrait(who: Speaker) {
    const c = el('canvas', 'portrait q-portrait');
    c.width = c.height = 32;
    const ctx = c.getContext('2d');
    if (!ctx) return c;
    ctx.imageSmoothingEnabled = false;
    const slot = HERO_SLOT[who];
    if (slot !== undefined) {
      ctx.translate(16, 29);
      avatar(ctx, sys.game.heroes[slot]?.job ?? slot, 0);
    } else if (who === 'pell') drawPell(ctx);
    else drawGlim(ctx);
    return c;
  }

  // ---- globe markers ----------------------------------------------------------------------
  function drawGlobe(ctx: CanvasRenderingContext2D, view: GlobeView) {
    const tracked = sys.st.tracked;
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
