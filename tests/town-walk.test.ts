// GB-135: everyone walking in town faces the way they move: front view walking down the screen,
// back view walking up, profiles left and right, each with a walk cycle and an idle pose.
import { test } from 'node:test';
import assert from 'node:assert/strict';

// Pix.canvas() draws through a 2D canvas: a stand-in that keeps the ImageData.
(globalThis as any).document ??= { createElement: () => { const c: any = { width: 0, height: 0, getContext: () => ({ createImageData: (w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }), putImageData: (img: any) => { c.img = img; } }) }; return c; } };

const { facingFrom, facingToward, FacingTracker, FACINGS, CARDINALS, DIAGONALS, HOLD, cardinalFrom, toCardinal } = await import('../src/walk-facing');
const { walkerSprites, viewOf, heroDress } = await import('../src/art');
const { EYE_HEX, buildHeroHD, POSE, hdGrip, hdFarGrip, hdOffGrip } = await import('../src/hero-hd');
const { TOWN_LOOKS, NPC_LOOK, FOLK_LOOK, townsfolkFrames } = await import('../src/townsfolk');
const { NPC_KINDS } = await import('../src/bigworld/fieldtap');
const { castleOf, REGION_COUNT } = await import('../src/bigworld/gen');
const { generateFloor, planInterior } = await import('../src/bigworld/interior');
const { newGame } = await import('../src/economy');
const { JOBS } = await import('../src/jobs/data');

type S = { c: any; ox: number; oy: number };
const px = (s: S) => s.c.img.data as Uint8ClampedArray;
const same = (a: S, b: S) => a.c.img.width === b.c.img.width && px(a).every((v, i) => v === px(b)[i]);
const filled = (s: S) => { let n = 0; const d = px(s); for (let i = 3; i < d.length; i += 4) if (d[i]) n++; return n; };
const eyeRgb = [1, 3, 5].map(k => parseInt(EYE_HEX.slice(k, k + 2), 16));
const eyes = (s: S) => { let n = 0; const d = px(s); for (let i = 0; i < d.length; i += 4) if (d[i + 3] && d[i] === eyeRgb[0] && d[i + 1] === eyeRgb[1] && d[i + 2] === eyeRgb[2]) n++; return n; };

// ---------------------------------------------------------------- (1) facing from the movement vector

test('facing: the nearest of eight 45° sectors (screen space, +y down)', () => {
  assert.equal(facingFrom(1, 0), 'right');
  assert.equal(facingFrom(-1, 0), 'left');
  assert.equal(facingFrom(0, 1), 'down');
  assert.equal(facingFrom(0, -1), 'up');
  assert.equal(facingFrom(3, -1, 'up'), 'right', 'mostly sideways: a profile even if it was walking up');
  assert.equal(facingFrom(-0.2, 0.9, 'left'), 'down');
  assert.equal(facingFrom(0.5, -2, 'right'), 'up');
});

test('facing: standing still (a ~zero vector) keeps the last facing', () => {
  for (const f of FACINGS) {
    assert.equal(facingFrom(0, 0, f), f);
    assert.equal(facingFrom(1e-7, -1e-7, f), f);
    assert.equal(facingFrom(NaN, 1, f), f);
  }
  assert.equal(facingFrom(0, 0), 'down', 'nobody faced yet: face the camera');
});

test('facing: the corners (2026-12-14): a diagonal path shows the 3/4 view', () => {
  assert.equal(facingFrom(1, 1), 'down-right');
  assert.equal(facingFrom(-1, 1), 'down-left');
  assert.equal(facingFrom(1, -1), 'up-right');
  assert.equal(facingFrom(-1, -1), 'up-left');
  assert.equal(facingFrom(1, 0.95, 'up'), 'down-right', 'a facing that does not fit the path is dropped');
  assert.equal(facingFrom(1, 0.5, 'up'), 'down-right', '26.6° below the horizontal: the corner');
  assert.equal(facingFrom(1, 0.3, 'up'), 'right', '16.7°: still the profile');
});

test('facing: hysteresis at the 22.5° sector edges (no flicker on a near-45° heading)', () => {
  const at = (deg: number, last: any) => facingFrom(Math.sin(deg * Math.PI / 180), -Math.cos(deg * Math.PI / 180), last);
  const hold = HOLD * 180 / Math.PI;
  // held a little past the edge, either way, then let go
  assert.equal(at(22.5 + hold - 1, 'up'), 'up');
  assert.equal(at(22.5 + hold + 1, 'up'), 'up-right');
  assert.equal(at(22.5 - hold + 1, 'up-right'), 'up-right');
  assert.equal(at(22.5 - hold - 1, 'up-right'), 'up');
  assert.equal(at(67.5 + hold - 1, 'up-right'), 'up-right');
  assert.equal(at(67.5 - hold + 1, 'right'), 'right');
  assert.equal(at(-112.5 - hold + 1, 'left'), 'left');
  assert.equal(at(-112.5 - hold - 1, 'left'), 'down-left');
  // a heading wobbling ±5° round 22.5° never flips back and forth
  for (const start of FACINGS) {
    let f = facingFrom(Math.sin(0.3927), -Math.cos(0.3927), start);
    const seen = new Set([f]);
    for (let k = 0; k < 200; k++) { const a = (22.5 + 5 * Math.sin(k * 0.7)) * Math.PI / 180; f = facingFrom(Math.sin(a), -Math.cos(a), f); seen.add(f); }
    assert.equal(seen.size, 1, `from ${start}: ${[...seen]}`);
  }
  // a full sweep round visits all eight, each once, in compass order
  let f: any = 'up';
  const order: string[] = [f];
  for (let d = 0; d <= 360; d += 2) { f = at(d, f); if (order.at(-1) !== f) order.push(f); }
  assert.deepEqual(order, ['up', 'up-right', 'right', 'down-right', 'down', 'down-left', 'left', 'up-left', 'up']);
});

test('facing: townsfolk keep four ways (cardinalFrom / toCardinal)', () => {
  assert.equal(cardinalFrom(1, 0.95, 'down'), 'down', 'near-diagonal: the last fitting cardinal holds');
  assert.equal(cardinalFrom(1, 0.95, 'up'), 'right');
  assert.equal(cardinalFrom(1, 0.5, 'down'), 'right');
  for (const f of DIAGONALS) assert.ok(CARDINALS.includes(toCardinal(f)) && toCardinal(f) !== 'up' && toCardinal(f) !== 'down');
  for (const f of CARDINALS) assert.equal(toCardinal(f), f);
});

test('facing toward: an NPC turns to whoever came to talk', () => {
  assert.equal(facingToward(5, 5, 5, 8), 'down');
  assert.equal(facingToward(5, 5, 5, 2), 'up');
  assert.equal(facingToward(5, 5, 2, 5.5), 'left');
  assert.equal(facingToward(5, 5, 9, 4), 'right');
  assert.equal(facingToward(5, 5, 5, 5, 'left'), 'left');
});

test('facing tracker: follows each walker, keeps its facing while it stands, ignores teleports', () => {
  const t = new FacingTracker();
  assert.equal(t.update('a', 0, 0), 'down');
  assert.equal(t.update('a', 0.07, 0), 'right');
  assert.equal(t.update('a', 0.07, 0), 'right', 'standing: still facing right');
  assert.equal(t.update('a', 0.07, -0.07), 'up');
  assert.equal(t.update('b', 3, 3), 'down', 'walkers are separate');
  assert.equal(t.update('a', 20, 40), 'up', 'a new map is not a step');
  assert.equal(t.update('a', 19.93, 40), 'left');
  // tiny per-frame moves add up rather than being lost
  for (let i = 1; i <= 10; i++) t.update('a', 19.93, 40 + i * 0.001);
  assert.equal(t.get('a'), 'down');
});

// ---------------------------------------------------------------- views

test('views: up is the back, down the front, right the profile and left that profile mirrored', () => {
  assert.deepEqual(viewOf('up'), { view: 'back', flip: false });
  assert.deepEqual(viewOf('down'), { view: 'front', flip: false });
  assert.deepEqual(viewOf('right'), { view: 'side', flip: false });
  assert.deepEqual(viewOf('left'), { view: 'side', flip: true });
  // the corners: the 3/4 builds, down-left / up-right mirrored
  assert.deepEqual(viewOf('down-right'), { view: 'front3', flip: false });
  assert.deepEqual(viewOf('down-left'), { view: 'front3', flip: true });
  assert.deepEqual(viewOf('up-left'), { view: 'back3', flip: false });
  assert.deepEqual(viewOf('up-right'), { view: 'back3', flip: true });
  // 3/4 front: the right hand is screen-left of the left hand; 3/4 back: screen-right of it
  assert.ok(hdGrip(POSE.IDLE, false, 'front3')[0] < hdOffGrip(POSE.IDLE, false, 'front3')[0]);
  assert.ok(hdGrip(POSE.IDLE, false, 'back3')[0] > hdOffGrip(POSE.IDLE, false, 'back3')[0]);
  // walking left carries the weapon on the far side: the two grips differ as the arms swing
  const p = POSE.WALK + 2;
  assert.notDeepEqual(hdGrip(p, false, 'side'), hdFarGrip(p));
  // from the front the right hand is on screen-left; from behind on screen-right
  assert.ok(hdGrip(POSE.IDLE, false, 'front')[0] < 0 && hdGrip(POSE.IDLE, false, 'back')[0] > 0);
});

/** All eight directions: >= 2 distinct walk frames each, an idle pose, a face only where one shows. */
function checkWalker(name: string, frames: (f: any) => { walk: S[]; idle: S; flip: boolean }) {
  const by = Object.fromEntries(FACINGS.map(f => [f, frames(f)])) as Record<string, { walk: S[]; idle: S; flip: boolean }>;
  for (const f of FACINGS) {
    const { walk, idle } = by[f];
    assert.ok(walk.length >= 2, `${name} ${f}: a walk cycle`);
    const distinct = walk.filter((s, i) => walk.findIndex(o => same(o, s)) === i).length;
    assert.ok(distinct >= 2, `${name} ${f}: at least 2 different walk frames (${distinct})`);
    assert.ok(idle && filled(idle) > 200, `${name} ${f}: an idle pose`);
    for (const s of walk) assert.ok(filled(s) > 200, `${name} ${f}: walk frames are drawn`);
  }
  assert.ok(!same(by.down.idle, by.up.idle), `${name}: front and back differ`);
  assert.ok(!same(by.right.idle, by.down.idle) && !same(by.right.idle, by.up.idle), `${name}: the profile is its own view`);
  assert.equal(by.left.flip, true, `${name}: left mirrors the profile`);
  assert.equal(eyes(by.up.idle), 0, `${name}: from behind, no face (back of the head)`);
  assert.ok(eyes(by.down.idle) >= 8, `${name}: from the front, both eyes show (${eyes(by.down.idle)})`);
  assert.ok(eyes(by.right.idle) >= 4, `${name}: in profile, one eye shows (${eyes(by.right.idle)})`);
  for (const s of by.up.walk) assert.equal(eyes(s), 0, `${name}: no face from behind while walking either`);
  // the corners: their own 3/4 builds (not a reused front, back or profile), the left ones mirrored
  const dr = by['down-right'].idle, ul = by['up-left'].idle;
  for (const o of ['down', 'up', 'right'] as const) assert.ok(!same(dr, by[o].idle) && !same(ul, by[o].idle), `${name}: the 3/4 views are not the ${o} view`);
  assert.ok(!same(dr, ul), `${name}: 3/4 front and 3/4 back differ`);
  assert.ok(by['down-left'].flip && by['up-right'].flip && !by['down-right'].flip && !by['up-left'].flip, `${name}: down-left / up-right mirror the corners`);
  assert.ok(eyes(dr) >= 6 && eyes(dr) < eyes(by.down.idle), `${name}: 3/4 front: both eyes, the far one foreshortened (${eyes(dr)})`);
  assert.equal(eyes(ul), 0, `${name}: 3/4 back: no face`);
  for (const s of by['up-left'].walk) assert.equal(eyes(s), 0, `${name}: 3/4 back walking: no face`);
}

// ---------------------------------------------------------------- (2) every townsperson

/** Every NPC role the town and castle generators actually place. */
function placedRoles() {
  const roles = new Set<string>();
  for (let k = 0; k < 12; k++) {
    const plan = planInterior(500 + k, { id: `t:${k}`, kind: k % 3 ? 'town' : 'port', name: 'T', region: 2 }, 3, k % 10)!;
    for (const n of generateFloor(plan, 0, k).npcs) roles.add(n.role);
  }
  for (let seed = 1; seed < 40 && roles.size < 99; seed++) for (let id = 0; id < REGION_COUNT; id++) {
    const c = castleOf(seed, id);
    if (c && !c.ruined) { for (const n of generateFloor(planInterior(seed, { id: `c:${id}`, kind: 'castle', name: 'C', region: id }, 3, 0, c)!, 0).npcs) roles.add(n.role); break; }
  }
  return roles;
}

test('townsfolk table: every NPC role in towns and castles and every wayside kind has a look', () => {
  for (const r of placedRoles()) assert.ok(NPC_LOOK[r as keyof typeof NPC_LOOK], `town role ${r} has a look`);
  for (const k of NPC_KINDS) assert.ok(FOLK_LOOK[k.kind], `wayside kind ${k.kind} has a look`);
  for (const r of Object.keys(NPC_LOOK)) assert.ok(TOWN_LOOKS[`role:${r}`]);
  for (const k of NPC_KINDS) assert.ok(TOWN_LOOKS[`folk:${k.kind}`]);
});

test('every townsperson walks four ways (and has the 3/4 builds): front, back, left, right, a walk cycle and an idle pose each', () => {
  const ids = Object.keys(TOWN_LOOKS);
  assert.ok(ids.length >= Object.keys(NPC_LOOK).length + NPC_KINDS.length);
  for (const id of ids) checkWalker(id, f => townsfolkFrames(id, f, 2));
});

// ---------------------------------------------------------------- (3) heroes, every job, in their outfit

test('heroes: every job walks eight ways at the town raster and the low chase camera raster', () => {
  for (let job = 0; job < JOBS.length; job++) {
    for (const tier of [1, 8]) {
      const g = newGame();
      g.heroes[0].job = job; g.gear[1].tier = tier; g.gear[2].tier = tier;
      const dress = heroDress(g, 0);
      for (const res of [2, 3]) {
        checkWalker(`${JOBS[job].name} tier ${tier} @${res}x`, f => { const s = walkerSprites(job, f, res, dress); return { walk: s.walk, idle: s.idle[0], flip: s.flip }; });
      }
    }
    // grown-up (class-changed) heroes too
    const g = newGame(); g.heroes[0].job = job;
    checkWalker(`${JOBS[job].name} adult`, f => { const s = walkerSprites(job, f, 2, heroDress(g, 0), true); return { walk: s.walk, idle: s.idle[0], flip: s.flip }; });
  }
});

test('heroes: the outfit (GB-134, armour tier) shows from every side', () => {
  for (let job = 0; job < JOBS.length; job++) {
    const dressAt = (tier: number) => { const g = newGame(); g.heroes[0].job = job; g.gear[1].tier = tier; g.gear[2].tier = tier; return heroDress(g, 0); };
    const lo = dressAt(1), hi = dressAt(8);
    for (const v of ['back', 'front', 'side', 'front3', 'back3'] as const)
      assert.ok(!same(buildHeroHD(job, POSE.IDLE, lo, false, 2, v), buildHeroHD(job, POSE.IDLE, hi, false, 2, v)), `${JOBS[job].name} ${v}: top-tier outfit differs from the starting clothes`);
  }
});

// ---------------------------------------------------------------- GB-135b: kit and the hometown

/** A 2D context stand-in that tracks the transform and records every drawImage (image, x, y, w, h in device px). */
function recorder(w = 400, h = 800) {
  let m = [1, 0, 0, 1, 0, 0];
  const stack: number[][] = [];
  const draws: { img: unknown; x: number; y: number; w: number; h: number }[] = [];
  const mul = (a: number[], b: number[]) => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
  const api: Record<string, unknown> = {
    canvas: { width: w, height: h },
    save: () => stack.push(m.slice()), restore: () => { m = stack.pop() ?? m; },
    translate: (x: number, y: number) => { m = mul(m, [1, 0, 0, 1, x, y]); },
    scale: (x: number, y: number) => { m = mul(m, [x, 0, 0, y, 0, 0]); },
    rotate: (a: number) => { m = mul(m, [Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a), 0, 0]); },
    setTransform: (a: number, b: number, c: number, d: number, e: number, f: number) => { m = [a, b, c, d, e, f]; },
    getTransform: () => ({ a: m[0], b: m[1], c: m[2], d: m[3], e: m[4], f: m[5] }),
    drawImage: (img: unknown, ...r: number[]) => {
      const [x, y, ww, hh] = r.length >= 4 ? r.slice(-4) : [r[0], r[1], 0, 0];
      draws.push({ img, x: m[0] * x + m[2] * y + m[4], y: m[1] * x + m[3] * y + m[5], w: m[0] * ww, h: m[3] * hh });
    },
    measureText: () => ({ width: 10 }),
  };
  const ctx = new Proxy(api, { get: (t, k: string) => k in t ? t[k] : () => undefined, set: (t, k: string, v) => { t[k] = v; return true; } });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, draws };
}

const { walker } = await import('../src/art');

test('walker: the weapon and shield go where each facing shows them, and change the picture', () => {
  const sword = { id: 'sword' }, shield = { id: 'shield' }, axe = { id: 'axe' };
  const g = newGame(); g.heroes[0].job = 7;
  const dress = heroDress(g, 0);
  const run = (f: any, kit: Record<string, unknown>) => {
    const r = recorder();
    r.ctx.scale(2, 2);
    walker(r.ctx, 7, f, 0.2, { ...kit, dress, clock: 0 } as never);
    return r.draws;
  };
  for (const f of FACINGS) {
    const bare = run(f, {}), armed = run(f, { gear: sword as never, shield: shield as never }), other = run(f, { gear: axe as never, shield: shield as never });
    assert.equal(bare.length, 1, `${f}: just the body without gear`);
    assert.equal(armed.length, 3, `${f}: body, weapon and shield`);
    assert.ok(armed.some(d => d.img === sword) && armed.some(d => d.img === shield), `${f}: weapon and shield drawn`);
    assert.ok(other.some(d => d.img === axe) && !other.some(d => d.img === sword), `${f}: a different weapon shows`);
    const body = armed.findIndex(d => d.img !== sword && d.img !== shield);
    const iw = armed.findIndex(d => d.img === sword), is = armed.findIndex(d => d.img === shield);
    if (f === 'left' || f === 'down-left') { assert.ok(iw < body && is > body, `${f}: weapon on the far side behind, shield on the near arm`); }
    else if (f === 'right' || f === 'down-right') { assert.ok(iw > body && is < body, `${f}: weapon in front, shield on the far arm behind`); }
    else if (f === 'up-left') { assert.ok(iw < body && is > body, 'up-left: the weapon arm is the far one, the shield across the back'); }
    else assert.ok(iw > body && is > body, `${f}: both over the body`);
  }
  // front: the sword hand is screen-left of the shield arm; back: the shield is slung on the back, centred
  const fr = run('down', { gear: sword as never, shield: shield as never });
  assert.ok(fr.find(d => d.img === sword)!.x < fr.find(d => d.img === shield)!.x, 'from the front the sword is in the right hand (screen-left)');
  const bk = run('up', { gear: sword as never, shield: shield as never }), sb = bk.find(d => d.img === shield)!;
  assert.ok(Math.abs(sb.x + sb.w / 2) < 2, 'walking away the shield is across the back');
  // 2026-12-14: the weapon stays in the hero's right hand in every corner, mirrored ones too: facing
  // the camera it is screen-left of the shield, walking away screen-right of it
  const cx = (d: { x: number; w: number }) => d.x + d.w / 2;
  for (const f of ['down', 'down-right', 'down-left', 'up', 'up-right', 'up-left'] as const) {
    const ds = run(f, { gear: sword as never, shield: shield as never }), w = cx(ds.find(d => d.img === sword)!), sh = cx(ds.find(d => d.img === shield)!);
    assert.ok(f.startsWith('down') ? w < sh : w > sh, `${f}: sword ${w.toFixed(1)} vs shield ${sh.toFixed(1)}`);
  }
  // armour tier: a different body sprite in every direction
  const lo = newGame(); lo.heroes[0].job = 7; lo.gear[1].tier = 1;
  const hi = newGame(); hi.heroes[0].job = 7; hi.gear[1].tier = 7;
  for (const f of FACINGS) {
    const a = recorder(), b = recorder();
    a.ctx.scale(2, 2); b.ctx.scale(2, 2);
    walker(a.ctx, 7, f, 0.2, { dress: heroDress(lo, 0) }); walker(b.ctx, 7, f, 0.2, { dress: heroDress(hi, 0) });
    assert.notEqual(a.draws[0].img, b.draws[0].img, `${f}: the armour tier changes the sprite`);
  }
});

// scene.ts imports its stylesheet: load .css as an empty module under Node.
const { register } = await import('node:module');
register('data:text/javascript,' + encodeURIComponent("export async function load(url, c, next) { return url.endsWith('.css') ? { format: 'module', source: '', shortCircuit: true } : next(url, c); }"));
const { drawTown, heroFacing, folkFacing } = await import('../src/hometown/scene');
const { heroAt, FOLK_AT, TOTAL } = await import('../src/hometown/plan');

test('hometown intro: heroes face the way they walk; every walker is drawn by the directional renderer', () => {
  const heroes = [7, 3, 8, 0].map((job, i) => ({ name: `H${i}`, job, weapon: 'Sword' }));
  const icons = heroes.map((_, i) => ({ icon: i }) as never);
  const opts = { heroes, icons, town: 'Home', onDone: () => {} } as never;
  const seen = new Set<string>();
  let checked = 0;
  for (let t = 0; t < TOTAL; t += 0.25) {
    for (let i = 0; i < 4; i++) {
      const h = heroAt(i, t);
      if (!h.shown) continue;
      const f = heroFacing(i, t);
      seen.add(f);
      if (h.walking) {
        // the facing matches the hero's actual step on screen
        const a = heroAt(i, t - 0.05).p, b = heroAt(i, t + 0.05).p, dx = b.x - a.x, dy = b.y - a.y;
        if (Math.hypot(dx, dy) > 0.05) assert.equal(f, facingFrom(dx, dy), `hero ${i} at ${t.toFixed(2)}s walks (${dx.toFixed(2)}, ${dy.toFixed(2)})`);
      }
    }
    // draw the real scene and check each visible hero's body sprite is the one for its facing
    if (Math.round(t * 4) % 8 !== 0) continue;
    const r = recorder();
    drawTown(r.ctx, {} as never, { x: 120, y: 120, z: 1 }, t, t, opts);
    // Only what is drawn where the hero stands (the town is full of folk of the same jobs, some walking away).
    const Z = Math.min(400 / 200, 800 / 130), ox = Math.round(400 / 2 - 120 * Z), oy = Math.round(800 * 0.42 - 120 * Z);
    for (let i = 0; i < 4; i++) {
      const h = heroAt(i, t);
      if (!h.shown) continue;
      const sx = ox + h.p.x * Z, sy = oy + h.p.y * Z;
      const drawn = new Set(r.draws.filter(d => Math.abs(d.x + d.w / 2 - sx) < 14 * Z && d.y < sy + 4 * Z && d.y + d.h > sy - 30 * Z).map(d => d.img));
      const f = heroFacing(i, t), job = heroes[i].job;
      const sp = walkerSprites(job, f, 2);
      assert.ok([...sp.walk, ...sp.idle].some(s => drawn.has(s.c)), `hero ${i} at ${t}s is drawn from its ${f} side`);
      if (f !== 'up') {
        const back = walkerSprites(job, 'up', 2);
        assert.ok(![...back.walk, ...back.idle].some(s => drawn.has(s.c)), `hero ${i} facing ${f} is not drawn from behind`);
      }
      checked++;
    }
    for (let i = 0; i < FOLK_AT.length; i++) {
      const f = folkFacing(i, t);
      assert.ok(FACINGS.includes(f));
    }
  }
  assert.ok(checked > 10, `scene draws checked (${checked})`);
  for (const f of ['down', 'left', 'right'] as const) assert.ok(seen.has(f), `the intro shows heroes facing ${f} (${[...seen]})`);
});
