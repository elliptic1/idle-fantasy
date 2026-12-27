// The overlay host: knows what is on screen and puts every transient message where it covers
// nothing (Todd 2026-12-12: "these pop-up messages are always covering up something"). It measures
// the live DOM (HUD, tab bar, hint, the open panel, buttons floating in the world, other pop-ups)
// and the Android safe-area insets, then asks overlayLayout.ts for a free spot for:
//   - the toast bar (#notice in .notice-dock): just above the tab bar, or just above an open panel;
//     a panel too tall to leave room shrinks from its top edge so its bottom buttons stay put;
//   - the item reveal card (#loot-card): the free band nearest its usual place;
//   - the monster banner (.bst-banner): the first free band under the HUD.
// Behind a takeover (title, cutscene, modal window) toasts wait: they are hidden and the queue's
// clock stops (NoticeQueue.freeze), so nothing is shown unseen. Item cards and monster banners wait
// behind every panel too. Elements can opt in as obstacles with data-overlay="avoid"; things painted
// on the world canvas (the interior action bar and its Leave button) are reported by their owner
// through setCanvasBlockers, in screen px.
import { type Rect, type Surface, holdsPopups, holdsToasts, intersects, placeBand, placeCard, rectH, sheetNaturalHeight, sheetReserve, surfaceOf } from './overlayLayout';

export interface OverlayState { surface: Surface; toastsHeld: boolean; popupsHeld: boolean }
export interface OverlayHost {
  /** Re-measure and re-place now (also runs on DOM changes, resizes and a short timer). */
  update(): void;
  state(): OverlayState;
  /** Every blocker the host currently knows (for tests and debugging). */
  blockers(): { name: string; rect: Rect }[];
  /**
   * Things painted on the world canvas that messages must not cover (the interior action bar with its
   * Leave button): the DOM cannot be measured for them, so their owner reports them in screen px.
   */
  setCanvasBlockers(fn: () => { name: string; rect: Rect }[]): void;
  destroy(): void;
}

/** Buttons and labels that float over the world; nothing else may land on top of them. */
const WORLD_FLOATERS = ['.app-update', '.camp-btn', '.rally-btn', '.dest-pin', '.hurry-pin', '.encounter', '[data-overlay="avoid"]'];
/**
 * The Hero status screen fills the whole game, so the parts that matter are the obstacles, not the
 * window: its header, buttons, banner and text panels. The hero's picture between them is free.
 */
const HERO_PARTS = ['.hero-view-head', '.hv-actions', '.hv-prev', '.hv-next', '.hv-banner', '.hv-gear-strip', '.hero-view-body .px-panel', '.hero-view-body details', '.hero-view-body summary'];
/** Windows that take over the whole screen. */
const BLOCKING = ['.intro-layer', '.class-change', '.vfx-gallery'];
/**
 * Windows are found by what they are, not by a list of class names (Todd 2026-12-12, the away window):
 * any visible dialog, aria-modal window or role=dialog window anywhere in the page, plus the known
 * backdrops. A window that is not the sheet, the hero screen or the full-screen map is a blocking modal.
 */
const WINDOW_SEL = 'dialog[open], [aria-modal="true"], [role="dialog"], [role="alertdialog"], .px-modal-back, .intro-layer, .class-change, .vfx-gallery';
const BACKDROP_SEL = '.scrim, .px-modal-back, .hero-view-backing';

const px = (s: string) => { const n = parseFloat(s); return Number.isFinite(n) ? n : 0; };

/** The visible rect of an element, or null when it is hidden, collapsed or see-through. */
function visibleRect(el: Element | null | undefined): Rect | null {
  if (!el) return null;
  const h = el as HTMLElement;
  if (h.hidden) return null;
  const cs = getComputedStyle(el);
  if (cs.display === 'none' || cs.visibility === 'hidden' || px(cs.opacity) < 0.05) return null;
  const b = el.getBoundingClientRect();
  if (b.width < 1 || b.height < 1) return null;
  return { left: b.left, top: b.top, right: b.right, bottom: b.bottom };
}

function allVisible(root: ParentNode, selectors: readonly string[], skip?: (el: Element) => boolean): { name: string; rect: Rect; el: Element }[] {
  const out: { name: string; rect: Rect; el: Element }[] = [];
  for (const sel of selectors) for (const el of root.querySelectorAll(sel)) {
    const rect = skip?.(el) ? null : visibleRect(el);
    if (rect) out.push({ name: sel, rect, el });
  }
  return out;
}

export function installOverlayHost(root: HTMLElement): OverlayHost {
  const q = <T extends HTMLElement>(s: string) => root.querySelector<T>(s);
  const dock = q('.notice-dock')!;
  const notice = q('#notice')!;
  const sheet = q<HTMLDialogElement>('#sheet')!;
  const content = q('#sheet-content')!;
  const card = q('#loot-card')!;
  // Safe-area insets resolved to pixels (the --sa-* tokens hold env() text until something uses them).
  const probe = document.createElement('div');
  probe.setAttribute('aria-hidden', 'true');
  probe.style.cssText = 'position:absolute;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;padding:var(--sa-top,0px) var(--sa-right,0px) var(--sa-bottom,0px) var(--sa-left,0px)';
  root.append(probe);

  let reserve = 0;
  let last: OverlayState = { surface: 'world', toastsHeld: false, popupsHeld: false };
  let known: { name: string; rect: Rect }[] = [];
  let busy = false;
  let canvasBlockers: () => { name: string; rect: Rect }[] = () => [];
  const painted = () => { try { return canvasBlockers(); } catch { return []; } };

  /** Every visible window / backdrop on the page (generic), minus the messages themselves. */
  const windows = () => allVisible(document, [WINDOW_SEL]).filter(w => !w.el.closest('.notice-dock, #loot-card, .bst-banner'));
  const backdrops = () => allVisible(document, [BACKDROP_SEL]);
  const flags = () => {
    const blocking = BLOCKING.some(s => allVisible(document, [s]).length > 0);
    const mapFull = document.body.classList.contains('map-full') && sheet.open;
    const hero = allVisible(root, ['.hero-view']).length > 0;
    const wins = windows();
    const known = (el: Element) => el === sheet || !!el.closest('#sheet, .hero-view');
    const modal = wins.some(w => !known(w.el));
    const away = sheet.open && sheet.dataset.panel === 'away';
    // A dimming backdrop with no sheet, hero screen or map behind it belongs to some other window.
    const strayBack = !sheet.open && !hero && backdrops().length > 0;
    return surfaceOf({ blocking: blocking || strayBack, modal, away, mapFull, hero, sheet: sheet.open });
  };

  function setHeld(el: HTMLElement, held: boolean) {
    if (held) { if (el.dataset.held !== '1') el.dataset.held = '1'; } else if (el.dataset.held) delete el.dataset.held;
  }
  const setProp = (name: string, value: string) => { if (root.style.getPropertyValue(name) !== value) root.style.setProperty(name, value); };

  function update() {
    if (busy) return;
    busy = true;
    try {
      const surface = flags();
      const mapFull = surface === 'map-full';
      const box = root.getBoundingClientRect();
      const frame: Rect = mapFull ? { left: 0, top: 0, right: innerWidth, bottom: innerHeight } : { left: box.left, top: box.top, right: box.right, bottom: box.bottom };
      const pc = getComputedStyle(probe);
      const safe = { top: px(pc.paddingTop), bottom: px(pc.paddingBottom) };
      root.dataset.ov = surface;

      const hud = visibleRect(q('.hud'));
      const mast = visibleRect(q('.masthead'));
      const tabs = visibleRect(q('.tabs'));
      // Painted on the world canvas (the town / castle / dungeon action bar): only on the open world;
      // a panel, the hero screen or the full-screen map covers the canvas and the bar with it.
      const paintedNow = surface === 'world' ? painted() : [];
      // The gold hint sits in the footer's flow and cannot move: over the bar (it would cover Leave)
      // it waits, held, until the party is out again (Todd 2026-12-13).
      const hintEl = q('#hint');
      const hb = hintEl && !hintEl.hidden ? hintEl.getBoundingClientRect() : null;
      const hintOverBar = !!hb && hb.height > 0 && paintedNow.some(p => intersects({ left: hb.left, top: hb.top, right: hb.right, bottom: hb.bottom }, p.rect));
      if (hintEl) setHeld(hintEl, hintOverBar);
      const hint = hintOverBar ? null : visibleRect(hintEl);
      const controls = visibleRect(q('.controls'));
      // Behind a panel's scrim the world's buttons cannot be pressed, so only the surface itself matters.
      const floaters = surface === 'sheet' || surface === 'hero' || mapFull ? [] : allVisible(root, WORLD_FLOATERS);
      const mapControls = mapFull ? allVisible(document, ['.map-full-col', '.map-fab-exit', '.map-search', '.map-tap', '.map-pinch-hint']) : [];
      const cardRect = visibleRect(card);

      // ---- the toast bar ------------------------------------------------------------------
      const toastOn = !notice.hidden;
      let toastHeld = toastOn && holdsToasts(surface);
      let wantReserve = 0;
      const lo = Math.max(frame.top + safe.top, (surface === 'sheet' ? mast?.bottom : surface === 'hero' ? 0 : hud?.bottom) ?? frame.top + safe.top);
      const hi = frame.bottom - safe.bottom;
      const toastBlockers: { name: string; rect: Rect }[] = [];
      if (!mapFull) {
        // The tab bar: the bar rises flush out of it (the gap the placer keeps is taken back here).
        if (tabs) toastBlockers.push({ name: 'tabs', rect: { ...tabs, top: tabs.top + 4 } });
        if (hint) toastBlockers.push({ name: 'hint', rect: hint });
      }
      toastBlockers.push(...floaters, ...mapControls, ...paintedNow);
      // Every window and backdrop on the page is an obstacle, whatever kind of surface it is.
      for (const w of windows()) if (w.el !== sheet || surface !== 'map-full') toastBlockers.push({ name: 'window', rect: w.rect });
      if (cardRect) toastBlockers.push({ name: 'loot-card', rect: cardRect });
      if (toastOn && !toastHeld) {
        const h = Math.ceil(notice.getBoundingClientRect().height) || 56;
        if (surface === 'sheet' && mast) {
          // The panel is bottom anchored; its top edge gives way when no band above it is tall enough.
          const sb = sheet.getBoundingClientRect();
          const maxH0 = frame.bottom - frame.top - px(root.style.getPropertyValue('--nav-h') || '96') - px(root.style.getPropertyValue('--top-h') || '80');
          const cap = px(getComputedStyle(sheet).maxHeight) || maxH0 - reserve;
          const natural = sheetNaturalHeight({ height: sheet.offsetHeight, clientH: content.clientHeight, scrollH: content.scrollHeight, cap, fullCap: maxH0 });
          const naturalTop = sb.bottom - Math.min(natural, maxH0);
          wantReserve = Math.round(sheetReserve(mast.bottom, naturalTop, h));
        }
        const prev = reserve;
        if (wantReserve !== prev) {
          reserve = wantReserve;
          setProp('--toast-reserve', reserve + 'px');
          // The panel's bottom rows stay where they were: only its top rows scroll out of view.
          if (content.scrollHeight > content.clientHeight) content.scrollTop += reserve - prev;
        }
      } else if (reserve) {
        const prev = reserve;
        reserve = 0;
        setProp('--toast-reserve', '0px');
        if (content.scrollHeight > content.clientHeight) content.scrollTop -= prev;
      }
      if (surface === 'sheet') {
        const r = visibleRect(sheet);
        if (r) toastBlockers.push({ name: surface, rect: r });
      } else if (surface === 'hero') toastBlockers.push(...allVisible(root, HERO_PARTS, el => !!el.querySelector('.hv-scene')));   // the framed stage (the hero's picture) stays free
      if (toastOn && !toastHeld) {
        const h = Math.ceil(notice.getBoundingClientRect().height) || 56;
        const placed = placeBand({ lo, hi, blockers: toastBlockers.map(b => b.rect), h, gap: 4, hug: 'bottom' });
        if (placed.top === null) toastHeld = true;   // nothing free (a full-screen view): wait for it to close
        else dock.style.bottom = (frame.bottom - (placed.top + h)) + 'px';
      }
      setHeld(dock, toastHeld);
      const toastRect = toastOn && !toastHeld ? visibleRect(dock) : null;

      // ---- the item reveal card -------------------------------------------------------------
      const popupsHeld = holdsPopups(surface);
      // Cards and banners have a narrower column beside the HUD tools on the world.
      const popupBlockers = floaters.filter(f => surface !== 'world' || !f.el.matches('.hud-tools')).map(f => f.rect);
      const cardOn = !card.hidden;
      setHeld(card, cardOn && popupsHeld);
      if (cardOn && !popupsHeld) {
        const blockers = [...popupBlockers, ...paintedNow.map(p => p.rect)];
        if (controls) blockers.push({ left: frame.left, right: frame.right, top: controls.top, bottom: controls.bottom });
        if (toastRect) blockers.push(toastRect);
        const h = Math.ceil(card.getBoundingClientRect().height);
        const cardLo = Math.max(frame.top + safe.top, hud?.bottom ?? 0);
        const top = placeCard({ lo: cardLo, hi: controls?.top ?? hi, blockers, h, prefer: frame.top + 0.30 * (frame.bottom - frame.top) + h / 2, gap: 6 });
        if (top === null) setHeld(card, true);
        else card.style.top = (top - frame.top) + 'px';
      }
      const cardNow = cardOn && !popupsHeld ? visibleRect(card) : null;

      // ---- monster banners --------------------------------------------------------------------
      for (const b of root.querySelectorAll<HTMLElement>('.bst-banner')) {
        if (holdsPopups(surface) && surface !== 'sheet') { setHeld(b, true); continue; }
        const blockers = [...popupBlockers, ...paintedNow.map(p => p.rect)];
        if (surface === 'sheet') { const r = visibleRect(sheet); if (r) blockers.push(r); }
        else if (controls) blockers.push(controls);
        if (cardNow) blockers.push(cardNow);
        if (toastRect) blockers.push(toastRect);
        const h = Math.ceil(b.getBoundingClientRect().height);
        const placed = placeBand({ lo: Math.max(frame.top + safe.top, ((surface === 'sheet' ? mast?.bottom : hud?.bottom) ?? 0)), hi, blockers, h, gap: 6, hug: 'top' });
        if (placed.top === null) setHeld(b, true);
        else { setHeld(b, false); b.style.top = (placed.top - frame.top) + 'px'; }
      }
      known = toastBlockers;
      last = { surface, toastsHeld: toastOn ? toastHeld : holdsToasts(surface), popupsHeld };
    } finally { busy = false; }
  }

  // Only what can change the layout of a message: panels opening and closing, windows and banners
  // being added, a message changing its words. Everything else is picked up by the short timer.
  const mo = new MutationObserver(() => update());
  mo.observe(root, { subtree: true, attributes: true, attributeFilter: ['hidden', 'open', 'data-panel'] });
  mo.observe(root, { childList: true });
  mo.observe(notice, { childList: true, attributes: true, attributeFilter: ['class'] });
  mo.observe(card, { childList: true });
  mo.observe(content, { childList: true });
  mo.observe(document.body, { attributes: true, attributeFilter: ['class'] });
  addEventListener('resize', update);
  const timer = setInterval(update, 150);
  update();
  return {
    update,
    state: () => last,
    blockers: () => known,
    setCanvasBlockers(fn) { canvasBlockers = fn; update(); },
    destroy() { mo.disconnect(); removeEventListener('resize', update); clearInterval(timer); probe.remove(); },
  };
}

