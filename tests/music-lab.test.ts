// Music lab overlay (Todd, 2026-12-11: "its controls are up off the top of the screen under the
// status bar and I can't close it"). The lab must sit inside the Android edge-to-edge safe area, and
// System Back must close it (releasing the audition) before Back reaches the game.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { backDepth, backStack, handleBack, resetBack } from '../src/ui/backstack';

// A tiny fake DOM: enough for openMusicLab() to build its tree in node.
class El {
  children: El[] = [];
  parent: El | null = null;
  attrs: Record<string, string> = {};
  style: Record<string, string> = {};
  listeners: Record<string, Array<() => void>> = {};
  textContent = '';
  className = '';
  id = '';
  value = '';
  constructor(public tag: string) {}
  append(...els: Array<El | string>) { for (const e of els) if (typeof e !== 'string') { e.parent = this; this.children.push(e); } }
  setAttribute(k: string, v: string) { this.attrs[k] = v; }
  addEventListener(k: string, fn: () => void) { (this.listeners[k] ??= []).push(fn); }
  remove() { if (this.parent) { this.parent.children = this.parent.children.filter(c => c !== this); this.parent = null; } }
  click() { for (const fn of this.listeners.click ?? []) fn(); }
  find(pred: (e: El) => boolean): El | undefined {
    for (const c of this.children) { if (pred(c)) return c; const f = c.find(pred); if (f) return f; }
    return undefined;
  }
}
const body = new El('body');
const intervals = new Set<number>();
let nextIv = 1;
Object.assign(globalThis, {
  document: { body, createElement: (t: string) => new El(t), createTextNode: (t: string) => t },
  window: {
    setInterval: () => { const id = nextIv++; intervals.add(id); return id; },
    clearInterval: (id: number) => { intervals.delete(id); },
  },
});

const { musicLab } = await import('../src/audio');
const lab = await import('../src/music/debug');
let released = 0;
const realRelease = musicLab.release.bind(musicLab);
musicLab.release = () => { released++; realRelease(); };

beforeEach(() => { lab.closeMusicLab(); resetBack(); released = 0; });

const labRoot = () => body.children.find(c => c.id === 'music-lab');

test('music lab: stays inside the edge-to-edge safe area and scrolls', () => {
  const css = lab.MUSIC_LAB_CSS;
  for (const side of ['top', 'right', 'bottom', 'left']) {
    assert.ok(css.includes(`var(--sa-${side}`), `uses --sa-${side}`);
    assert.ok(css.includes(`env(safe-area-inset-${side}`), `falls back to env(safe-area-inset-${side})`);
    assert.ok(css.includes(`var(--safe-area-inset-${side}`), `falls back to Capacitor's --safe-area-inset-${side}`);
  }
  assert.match(css, /#music-lab\{[^}]*top:calc\(var\(--sa-top/, 'panel top clears the status bar');
  assert.match(css, /max-height:calc\(100dvh - var\(--sa-top[^;]*var\(--sa-bottom/, 'height clears both bars');
  assert.match(css, /#music-lab\{[^}]*overflow:auto/, 'scrolls');
  assert.match(css, /\.ml-head\{[^}]*position:sticky;top:0/, 'Close bar stays pinned while scrolling');
  assert.doesNotMatch(css, /top:8px/, 'no bare top:8px');
});

test('music lab: the Close button sits in the pinned header and releases the audition', () => {
  lab.openMusicLab();
  const root = labRoot()!;
  assert.ok(root, 'opened');
  assert.ok(!root.style.top && !root.style.cssText, 'no inline top that bypasses the insets');
  const head = root.find(e => e.className === 'ml-head')!;
  const close = head.find(e => e.className === 'ml-close')!;
  assert.ok(close, 'Close lives in the sticky header');
  assert.deepEqual(backStack(), ['music-lab']);
  close.click();
  assert.equal(labRoot(), undefined, 'removed');
  assert.equal(released, 1, 'audition released');
  assert.equal(backDepth(), 0, 'off the back stack');
  assert.equal(intervals.size, 0, 'info timer stopped');
  assert.equal(lab.musicLabOpen(), false);
});

test('music lab: System Back closes it first, exactly like Close', () => {
  lab.openMusicLab();
  assert.equal(handleBack(), true, 'Back is consumed by the lab');
  assert.equal(labRoot(), undefined, 'removed');
  assert.equal(released, 1, 'audition released');
  assert.equal(intervals.size, 0, 'info timer stopped');
  assert.equal(handleBack(), false, 'next Back falls through to the game default');
  lab.openMusicLab();
  assert.ok(labRoot(), 'can reopen after Back');
});
