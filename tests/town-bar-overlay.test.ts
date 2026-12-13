// Todd 2026-12-13: "There's still overlap in the messages": inside Cinderford the "Cinderford /
// Town · Sunpetal Downs" toast sat on the blue action bar ("Cinderford / Hamlet: all 4 found",
// Leave). The bar is painted on the world canvas, so the DOM-measuring overlay host never saw it.
// Now the World reports the bar (logical canvas px), main.ts maps it to screen px (canvasToScreen)
// and registers it with the host as a blocker for every toast, card and banner; the town / castle
// arrival is said in the bar itself instead of a toast on top of it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { canvasToScreen, intersects, placeBand, placeCard, type Rect } from '../src/ui/overlayLayout';

const read = (p: string) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const BAR = { x: 4, y: 257, w: 172, h: 27 }, LEAVE = { x: 116, y: 257, w: 60, h: 27 };

test('canvasToScreen: logical 180x320 px to screen px, each axis scaled on its own, offset by the box', () => {
  const box = { left: 10, top: 20, right: 10 + 360, bottom: 20 + 960 };   // 2x wide, 3x tall
  assert.deepEqual(canvasToScreen({ x: 4, y: 257, w: 172, h: 27 }, box), { left: 18, top: 20 + 771, right: 18 + 344, bottom: 20 + 852 });
  assert.deepEqual(canvasToScreen({ x: 0, y: 0, w: 180, h: 320 }, box), box);
});

/** The phone screens Todd uses and the tall 20:9 ones, with and without Android insets. */
const PHONES: { w: number; h: number; saTop: number; saBottom: number }[] = [];
for (const [w, h] of [[412, 915], [360, 800], [412, 732], [393, 873], [360, 640]]) for (const [t, b] of [[0, 0], [24, 24], [32, 48]]) PHONES.push({ w, h, saTop: t, saBottom: b });

/** #world spans the game box down to the bottom inset; the tab bar is ~78 px above it (as in the real CSS, give or take). */
function layout(p: typeof PHONES[number]) {
  const gw = Math.min(p.w, Math.max(440, 0.5625 * p.h), 650);
  const left = (p.w - gw) / 2;
  const canvas: Rect = { left, top: 0, right: left + gw, bottom: p.h - p.saBottom };
  const tabs: Rect = { left, top: p.h - p.saBottom - Math.max(8, 0) - 70, right: left + gw, bottom: p.h - Math.max(8, p.saBottom) };
  const hud = { left, top: 0, right: left + gw, bottom: p.saTop + 70 };
  return { canvas, tabs, hud, bar: canvasToScreen(BAR, canvas), leave: canvasToScreen(LEAVE, canvas) };
}

test('the toast band never intersects the town bar (or Leave), on every phone size and inset', () => {
  for (const p of PHONES) {
    const L = layout(p);
    assert.ok(L.leave.left >= L.bar.left && L.leave.right <= L.bar.right && L.leave.top >= L.bar.top && L.leave.bottom <= L.bar.bottom, 'Leave is inside the bar');
    for (const h of [40, 56, 72, 96, 130]) {
      const placed = placeBand({ lo: L.hud.bottom, hi: p.h - p.saBottom, blockers: [{ ...L.tabs, top: L.tabs.top + 4 }, L.bar], h, gap: 4, hug: 'bottom' });
      if (placed.top === null) continue;   // held, never on top of the bar
      const toast = { left: L.canvas.left, right: L.canvas.right, top: placed.top, bottom: placed.top + h };
      assert.ok(!intersects(toast, L.bar), `${p.w}x${p.h} insets ${p.saTop}/${p.saBottom} toast h${h} at ${placed.top} hits bar ${L.bar.top}-${L.bar.bottom}`);
      assert.ok(!intersects(toast, L.leave));
      assert.ok(toast.bottom <= L.bar.top - 4 || toast.top >= L.bar.bottom + 4, 'kept a gap from the bar');
    }
    // A second message (item card) placed with the toast and the bar as blockers never lands on either.
    const t = placeBand({ lo: L.hud.bottom, hi: p.h - p.saBottom, blockers: [L.tabs, L.bar], h: 56, gap: 4 });
    const toastRect = t.top === null ? null : { left: L.canvas.left, right: L.canvas.right, top: t.top, bottom: t.top + 56 };
    const cardTop = placeCard({ lo: L.hud.bottom, hi: L.tabs.top, blockers: [L.bar, ...(toastRect ? [toastRect] : [])], h: 180, prefer: p.h * 0.45, gap: 6 });
    if (cardTop !== null) {
      const card = { left: L.canvas.left, right: L.canvas.right, top: cardTop, bottom: cardTop + 180 };
      assert.ok(!intersects(card, L.bar) && (!toastRect || !intersects(card, toastRect)), `${p.w}x${p.h} card`);
    }
  }
});

test('without the bar as a blocker the toast WOULD land on it (the bug, reproduced in geometry)', () => {
  const L = layout({ w: 412, h: 915, saTop: 0, saBottom: 0 });
  const placed = placeBand({ lo: L.hud.bottom, hi: 915, blockers: [{ ...L.tabs, top: L.tabs.top + 4 }], h: 56, gap: 4, hug: 'bottom' });
  assert.ok(placed.top !== null && intersects({ ...L.canvas, top: placed.top, bottom: placed.top + 56 }, L.bar));
});

test('wiring: the World reports the bar, main.ts registers it with the overlay host, the host avoids it', () => {
  const world = read('src/world.ts'), main = read('src/main.ts'), host = read('src/ui/overlayHost.ts');
  assert.match(world, /get barRects\(\)[\s\S]{0,200}this\.inside \? \{ bar: \{ \.\.\.BAR \}, leave: \{ \.\.\.LEAVE_BTN \} \}/);
  assert.match(main, /overlay\.setCanvasBlockers\(/);
  assert.match(main, /canvasToScreen\(r\.bar, box\)/);
  assert.match(host, /toastBlockers\.push\(\.\.\.floaters, \.\.\.mapControls, \.\.\.paintedNow\)/);
  assert.equal((host.match(/paintedNow\.map\(p => p\.rect\)/g) ?? []).length, 2, 'item card and monster banners avoid it too');
  assert.match(host, /const paintedNow = surface === 'world' \? painted\(\) : \[\]/);
});

test('the gold hint (footer flow, cannot move) is held while it would cover the bar, so Leave stays tappable', () => {
  const host = read('src/ui/overlayHost.ts');
  assert.match(host, /const hintOverBar = [^\n]*paintedNow\.some\(p => intersects\(/);
  assert.match(host, /if \(hintEl\) setHeld\(hintEl, hintOverBar\)/);
  assert.match(host, /const hint = hintOverBar \? null : visibleRect\(hintEl\)/, 'a held hint leaves its space to the toast');
  assert.ok(host.indexOf('const paintedNow') < host.indexOf('const hintOverBar'));
  // On a 360x800 phone the hint really lands on the bar (measured in the browser: hint 648-710 vs bar 643-710).
  const L = canvasToScreen(BAR, { left: 0, top: 0, right: 360, bottom: 800 });
  assert.ok(intersects({ left: 10, right: 350, top: 648, bottom: 710 }, L));
});

test('walking into a town or castle: no arrival toast over the bar; the bar itself says where this is', () => {
  const world = read('src/world.ts');
  const enter = world.slice(world.indexOf('private enterInterior('), world.indexOf('private loadFloor('));
  const town = enter.slice(enter.indexOf("} else if (plan.kind === 'town') {"), enter.indexOf("} else if (plan.kind === 'castle') {"));
  const castle = enter.slice(enter.indexOf("} else if (plan.kind === 'castle') {"), enter.indexOf('} else {', enter.indexOf("} else if (plan.kind === 'castle') {")));
  for (const [name, src] of [['town', town], ['castle', castle]] as const) {
    assert.doesNotMatch(src, /signals\.toast\(/, name);
    assert.match(src, /this\.inside\.note = \{ text: /, name);
  }
});
