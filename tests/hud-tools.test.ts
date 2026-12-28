// The ⋯ menu of HUD tools, looking around and the zoom slider (Todd 2026-12-27: "put them into a three dots menu
// that's collapsible and expandable ... if I want to do one of the look around buttons, I need more space").
// The real thing in a browser: tools/hud-tools-shot.mjs (run here when PLAYWRIGHT is set, as overlay-dom.test.ts).
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createToolMode, fitSlider, initToolMenu, initZoomSlider, lookOver, type ToolMode } from '../src/ui/hudTools';
import { backStack, handleBack, resetBack } from '../src/ui/backstack';
import { CHASE_SPAN, ZOOM_SPAN, ZOOM_STOPS, zoomFrom, zoomPlace, zoomStep } from '../src/bigworld/zoomscale';
import { LEVEL, ScoutCam } from '../src/bigworld/scoutcam';
import { MAP_ENTER } from '../src/bigworld/maphandoff';
import { LookAround, YAW_PX } from '../src/bigworld/lookaround';
import { ZOOM_CHASE } from '../src/bigworld/view3d';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const TOOLS: [string, string][] = [['talk-log', 'Journal'], ['zoom-tool', 'Zoom'], ['look-around', 'Look around'], ['peaceful-view', 'Peaceful view'], ['share-x', 'Share'], ['audio-mix', 'Volume']];

/** As much of an element as hudTools.ts uses. */
class El extends EventTarget {
  hidden = false;
  attrs: Record<string, string> = {};
  style: Record<string, string> = {};
  classes = new Set<string>();
  classList = { add: (c: string) => this.classes.add(c), remove: (c: string) => this.classes.delete(c) };
  constructor(public box = { top: 0, bottom: 0, height: 0 }) { super(); }
  setAttribute(k: string, v: string) { this.attrs[k] = v; }
  contains(o: unknown) { return o === this; }
  closest() { return this; }
  setPointerCapture() {}
  getBoundingClientRect() { return this.box; }
  fire(type: string, o: object = {}) { this.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), o)); }
}
const as = (e: El) => e as unknown as HTMLElement;
beforeEach(resetBack);

test('the page starts with one ⋯ button, its list closed, every tool in it by name', () => {
  assert.match(html, /<button id="tools-toggle"[^>]*aria-expanded="false" aria-controls="tools-list"/);
  const list = html.match(/<div id="tools-list"[^>]* hidden>([\s\S]*?)\n {8}<\/div>/)?.[1] ?? '';
  assert.deepEqual([...list.matchAll(/<button id="([^"]+)"[\s\S]*?<span>([^<]+)<\/span>[\s\S]*?<\/button>/g)].map(m => [m[1], m[2]]), TOOLS);
  const strip = html.match(/<div class="hud-tools[^>]*>([\s\S]*?)<div id="tools-list"/)![1];
  assert.equal(strip.match(/<button/g)!.length, 1, 'nothing but ⋯ outside the list');
});

test('⋯ opens and closes the list; so do a tap outside, Back and picking a tool', () => {
  const toggle = new El(), list = new El(), page = new El(), menu = initToolMenu(as(toggle), as(list), page, page);
  const open = () => { assert.equal(menu.open, !list.hidden); assert.equal(toggle.attrs['aria-expanded'], String(!list.hidden)); return !list.hidden; };
  assert.equal(open(), false, 'closed by default');
  const ways: [string, () => void][] = [['⋯ again', () => toggle.fire('click')], ['outside', () => page.fire('pointerdown')], ['Back', () => void handleBack()], ['a tool', () => list.fire('click')]];
  for (const [name, close] of ways) {
    toggle.fire('click');
    assert.equal(open(), true, name); assert.deepEqual(backStack(), ['hud-tools']);
    close();
    assert.equal(open(), false, name); assert.deepEqual(backStack(), [], name);
  }
  // The tap that closes it is used up; the next one is the world's again.
  toggle.fire('click');
  for (const stopped of [true, false]) {
    let used = false;
    page.fire('pointerdown', { stopPropagation: () => { used = true; } });
    assert.equal(used, stopped);
  }
});

test('look around and zoom are on one at a time, until Done or Back', () => {
  const log: string[] = [], tool = createToolMode({ start: m => log.push(`+${m}`), end: m => log.push(`-${m}`) });
  tool.start('look'); tool.start('look');
  tool.start('zoom');
  assert.equal(tool.mode, 'zoom' satisfies ToolMode);
  assert.ok(handleBack());
  assert.equal(tool.mode, null);
  tool.start('look'); tool.end(); tool.end();
  assert.deepEqual(log, ['+look', '-look', '+zoom', '-zoom', '+look', '-look']);
  assert.equal(handleBack(), false, 'nothing left for Back');
});

test('looking around, the view stays when the finger lifts and the next drag goes on from there; Done brings it back', () => {
  const l = new LookAround(), run = (s: number) => { for (let t = 0; t < s; t += 1 / 60) l.step(1 / 60, true); };
  l.press();
  for (const n of [1, 2, 3]) {
    l.drag(150, 0); run(1);
    assert.ok(Math.abs(l.yaw - n * 150 * YAW_PX) < 1e-3, `drag ${n}`);
    run(5);   // finger up
    assert.ok(Math.abs(l.yaw - n * 150 * YAW_PX) < 1e-3, 'kept');
  }
  l.release(); run(1);
  assert.equal(l.on, false);
});

test('a fight that begins ends looking around, but not in Peaceful View nor when picked during it; a scene always does', () => {
  const now = (fighting: boolean, peaceful = false, free = true) => ({ fighting, peaceful, free });
  assert.equal(lookOver({ fighting: false }, now(false)), false);
  assert.equal(lookOver({ fighting: false }, now(true)), true);
  assert.equal(lookOver({ fighting: false }, now(true, true)), false);
  assert.equal(lookOver({ fighting: true }, now(true)), false);
  assert.equal(lookOver({ fighting: false }, now(false, true, false)), true);
});

test('the zoom scale runs from the low chase camera to the high view and stops short of the map', () => {
  assert.deepEqual(zoomFrom(0), { zoom: ZOOM_CHASE, level: 0 });
  assert.deepEqual(zoomFrom(CHASE_SPAN), { zoom: 1, level: 0 });
  assert.deepEqual(zoomFrom(99), { zoom: 1, level: LEVEL.high });
  assert.ok(LEVEL.high < MAP_ENTER);
  for (let v = 0; v <= ZOOM_SPAN; v += 0.1) { const z = zoomFrom(v); assert.ok(Math.abs(zoomPlace(z.zoom, z.level) - v) < 1e-9); }
  let p = 0;
  const seen = [p];
  while (p < ZOOM_SPAN) seen.push(p = zoomStep(p, 1));
  assert.deepEqual(seen, ZOOM_STOPS);
  const back = [p];
  while (p > 0) back.push(p = zoomStep(p, -1));
  assert.deepEqual(back.reverse(), ZOOM_STOPS);
  assert.equal(zoomStep(0, -1), 0); assert.equal(zoomStep(ZOOM_SPAN, 1), ZOOM_SPAN);
  // Held at the very top, let go, and left alone: the map is never asked for.
  const s = new ScoutCam();
  s.nudge(zoomFrom(ZOOM_SPAN).level, true); s.release();
  for (let t = 0; t < 10; t += 1 / 30) { s.step(1 / 30); assert.equal(s.takeMap(), false); }
  assert.equal(s.stop, 'high');
});

test('zooming in during a fight is not undone when the fight ends', () => {
  const s = new ScoutCam(), run = (battle: boolean) => { for (let t = 0; t < 4; t += 1 / 30) s.step(1 / 30, { battle }); };
  s.nudge(4, true); s.release(); run(false); run(true);
  assert.equal(s.goal, 0, 'the fight brought it down');
  s.nudge(zoomFrom(0).level - s.goal, true); s.release(); run(true); run(false);   // world.zoomTo
  assert.equal(s.goal, 0);
});

test('the slider stands at mid-height, and between the ⋯ button and the chips above the tab bar on a short phone', () => {
  assert.deepEqual(fitSlider(900, 170, 760), { top: 280, height: 340 });
  const s = fitSlider(568, 148, 366);
  assert.ok(s.height >= 210 && s.top >= 148 && s.top + s.height <= 366, JSON.stringify(s));
  const tight = fitSlider(568, 148, 320);
  assert.ok(tight.top === 148 && tight.height === 172);
});

test('the slider: up sees more, past its ends stays on it, the ends step, and it follows the camera when let go', () => {
  const track = new El({ top: 100, bottom: 300, height: 200 }), thumb = new El(), out = new El(), inn = new El();
  let place = 0, settled = 0;
  const steps: number[] = [];
  const bar = initZoomSlider({ track: as(track), thumb: as(thumb), out: as(out), in: as(inn) }, { span: 10, place: () => place, drag: p => { place = p; }, settle: () => { settled++; }, step: d => steps.push(d) });
  track.fire('pointerdown', { pointerId: 1, clientY: 200 }); assert.equal(place, 5);
  track.fire('pointermove', { pointerId: 1, clientY: 150 }); assert.equal(place, 7.5); assert.equal(thumb.style.bottom, '75%');
  track.fire('pointermove', { pointerId: 2, clientY: 300 }); assert.equal(place, 7.5, 'another finger');
  track.fire('pointermove', { pointerId: 1, clientY: -50 }); assert.equal(place, 10);
  place = 2; bar.sync(); assert.equal(thumb.style.bottom, '100%', 'under the thumb it does not jump');
  track.fire('pointerup', { pointerId: 1 }); track.fire('lostpointercapture', { pointerId: 1 });
  assert.equal(settled, 1);
  bar.sync(); assert.equal(thumb.style.bottom, '20%');
  out.fire('click'); inn.fire('click'); track.fire('keydown', { key: 'ArrowUp' });
  assert.deepEqual(steps, [1, -1, 1]);
});

const playwright = process.env.PLAYWRIGHT;
test('in the real game, at two phone sizes', { skip: !playwright && 'set PLAYWRIGHT=/path/to/playwright to run the browser check', timeout: 10 * 60_000 }, () => {
  const r = spawnSync(process.execPath, ['tools/hud-tools-shot.mjs', '--check'], { encoding: 'utf8', env: process.env, timeout: 9 * 60_000 });
  assert.equal(r.status, 0, r.stdout + r.stderr);
});
