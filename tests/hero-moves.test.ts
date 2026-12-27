// The moves a hero does when tapped on the Hero screen (src/ui/heroMoves.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GLYPHS, MOVE_IDS, MoveDeck, moveAt, moveFx, movesFor, moveSounds, moveTime } from '../src/ui/heroMoves';
import { JOBS } from '../src/jobs/data';

// Pix.canvas() draws through a 2D canvas: a stand-in that keeps the ImageData.
(globalThis as any).document ??= { createElement: () => { const c: any = { width: 0, height: 0, getContext: () => ({ createImageData: (w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }), putImageData: (img: any) => { c.img = img; } }) }; return c; } };
const { buildHeroHD, movePose } = await import('../src/hero-hd');
const { JOB_OUTFIT_GIRL } = await import('../src/art');

const steps = Array.from({ length: 101 }, (_, k) => k / 100);
const seeded = (s: number) => () => (s = Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9 >>> 0) / 4294967296;

test('every job opens with its own signature move, then shows every move before any repeats', () => {
  for (const job of JOBS) {
    const all = movesFor(job.anim, !!job.look.prop), deck = new MoveDeck(all, seeded(7));
    assert.ok(all.length >= 12, `${job.name}: ${all.length} moves`);
    const round = all.map(() => deck.next());
    assert.equal(round[0], `job:${job.anim}`);
    assert.equal(new Set(round).size, all.length, job.name);
  }
});

test('the same move never plays twice running', () => {
  for (let s = 1; s < 60; s++) {
    const deck = new MoveDeck(movesFor('slash', false), seeded(s));
    let last = '';
    for (let k = 0; k < 60; k++) { const m = deck.next(); assert.notEqual(m, last); last = m; }
  }
});

test('bow and harp jobs are not dealt weapon-throwing moves', () => {
  for (const id of movesFor('shoot', true)) assert.ok(steps.every(t => moveAt(id, t).toss === 0), id);
  assert.ok(movesFor('slash', false).includes('toss'));
});

test('every move really moves, comes back to the middle of the floor, and plays each sound once', () => {
  for (const id of MOVE_IDS) {
    assert.ok(new Set(steps.map(t => JSON.stringify(moveAt(id, t)))).size > 1, id);
    const end = moveAt(id, 1);
    assert.ok(end.lift === 0 && end.dx === 0 && end.toss === 0 && !end.hidden && end.turn > 0.99, `${id} ends at rest`);
    assert.ok(moveTime(id) >= 0.8 && moveTime(id) <= 3, id);
    const all = moveSounds(id, -1, 1);
    assert.ok(all.length > 0, `${id} is silent`);
    assert.deepEqual([...moveSounds(id, -1, 0), ...steps.slice(1).flatMap((t, k) => moveSounds(id, steps[k], t))], all, id);
  }
});

test('effects use known glyphs and sane opacity; reduced motion keeps the hero in place', () => {
  for (const id of MOVE_IDS) for (const t of steps) {
    for (const b of moveFx(id, t, '#4488cc')) assert.ok(GLYPHS[b.g] && b.a >= 0 && b.a <= 1 && Number.isFinite(b.x + b.y), id);
    const calm = moveAt(id, t, true);
    assert.ok(calm.lift === 0 && calm.nod === 0 && calm.crouch === 0 && calm.dx === 0 && calm.turn === 1 && calm.toss === 0 && !calm.hidden, id);
  }
});

test('no pose a move uses runs off the sprite, for any job, child or grown-up, and each looks different', () => {
  const poses = new Set(MOVE_IDS.flatMap(id => steps.map(t => movePose(moveAt(id, t)))));
  for (let j = 0; j < JOBS.length; j++) for (const adult of [false, true]) {
    const seen = new Set<string>();
    for (const p of poses) {
      const { width: w, height: h, data } = (buildHeroHD(j, p, JOB_OUTFIT_GIRL, adult, 2, 'front') as any).c.img;
      const ink = (x: number, y: number) => data[(y * w + x) * 4 + 3];
      for (let y = 0; y < h; y++) assert.ok(!ink(0, y) && !ink(w - 1, y), `${JOBS[j].name} pose ${p}: off the side`);
      for (let x = 0; x < w; x++) assert.ok(!ink(x, 0), `${JOBS[j].name} pose ${p}: off the top`);
      seen.add(data.join());
    }
    assert.ok(seen.size > poses.size * 0.8, `${JOBS[j].name}: ${seen.size} pictures for ${poses.size} poses`);
  }
});
