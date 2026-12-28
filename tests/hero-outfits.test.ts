// GB-134: heroes start in plain kid clothes and dress more like their job with each Armor tier;
// the world sprite (hero-hd.ts) and the Hero screen portrait (hero-front.ts) both draw the one
// outfit outfit.ts heroLook derives from the equipped gear, so they always match.
import { test } from 'node:test';
import assert from 'node:assert/strict';

// Pix.canvas() draws through a 2D canvas: a stand-in that keeps the ImageData.
(globalThis as any).document ??= { createElement: () => { const c: any = { width: 0, height: 0, getContext: () => ({ createImageData: (w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }), putImageData: (img: any) => { c.img = img; } }) }; return c; } };

const { heroLook, classness, outfitStage } = await import('../src/outfit');
const { heroDress: dressAt, isChristmas, item, itemHD, gearHD, heroKit } = await import('../src/art');
/** An ordinary day, so these tests also pass on December 25 (Santa hats, below). */
const JUNE = new Date(2026, 5, 1, 12).getTime(), XMAS = new Date(2026, 11, 25, 12).getTime();
const heroDress = (g: Parameters<typeof dressAt>[0], h: number) => dressAt(g, h, JUNE);
const { buildHeroHD, POSE } = await import('../src/hero-hd');
const { buildFront } = await import('../src/hero-front');
const { newGame, gearLevel } = await import('../src/economy');
const { JOBS, jobOf } = await import('../src/jobs/data');
const { rampFrom } = await import('../src/pix');

/** Hero 0 as `job` with the Armor and trinket rows at `tier`. */
function dressed(job: number, tier: number) {
  const g = newGame();
  g.heroes[0].job = job;
  g.gear[1].tier = tier; g.gear[2].tier = tier;
  return heroDress(g, 0);
}

test('a new game: everyday clothes in the job colours with one signature touch, no wardrobe yet', () => {
  const g = newGame();
  for (let h = 0; h < 4; h++) assert.equal(heroLook(g.heroes[h].job, heroDress(g, h)).stage, 0);
  const near = (a: string, b: string) => { const p = (h: string) => [1, 3, 5].map(k => parseInt(h.slice(k, k + 2), 16)); return Math.hypot(...p(a).map((v, k) => v - p(b)[k])); };
  for (let j = 0; j < JOBS.length; j++) {
    const o = heroLook(j, dressed(j, 1)), L = o.look, full = jobOf(j).look, n = JOBS[j].name;
    assert.equal(L.body, 'light', `${n}: no robe, gi or armour`);
    assert.ok(L.head === 'hair' || L.head === 'bandana', `${n}: no hat, helm or hood (${L.head})`);
    assert.ok(!L.cape && !L.pauldrons && o.cloak === null && o.idJob === -1, `${n}: no cape, pauldrons or cloak`);
    assert.ok(L.scarf || L.sash || L.head === 'bandana', `${n}: one signature touch`);
    assert.notEqual(L.main, full.main, `${n}: everyday clothes, not the job's own outfit colour`);
    // fighters wear a leather vest tinted with the job colour; everyone else a tunic in it
    if (full.body !== 'heavy') assert.ok(near(L.main, full.main) < near(L.main, '#8a6446'), `${n}: the tunic reads as the job colour (${L.main} for ${full.main})`);
    else assert.ok(near(L.main, '#8a6446') > 20, `${n}: a tinted vest, not plain brown`);
  }
  // Todd's examples
  const at = (id: string) => heroLook(JOBS.findIndex(x => x.id === id), dressed(JOBS.findIndex(x => x.id === id), 1)).look;
  assert.ok(at('blackmage').scarf, 'Black Mage: a purple-toned tunic and a scarf');
  assert.ok(at('whitemage').sash && at('whitemage').trim === jobOf(4).look.trim, 'White Mage: a white shirt, red trim and sash');
  assert.ok(at('warrior').sash && at('warrior').accent === jobOf(0).look.accent, 'Warrior: a leather vest with a red sash');
  assert.ok(at('thief').head === 'bandana' && at('thief').accent === jobOf(2).look.main, 'Thief: a green bandana');
});

test('every job dresses strictly more like its job with each tier, up to its full outfit', () => {
  for (let j = 0; j < JOBS.length; j++) {
    const score = [1, 2, 3, 4, 5, 8].map(t => classness(j, heroLook(j, dressed(j, t))));
    for (let s = 1; s < 4; s++) assert.ok(score[s] > score[s - 1], `${JOBS[j].name}: tier ${s + 1} (${score[s]}) over tier ${s} (${score[s - 1]})`);
    assert.ok(score[4] >= score[3] && score[5] === score[4], `${JOBS[j].name}: tier 5+ is the top look`);
    const top = heroLook(j, dressed(j, 8)).look, full = jobOf(j).look;
    assert.equal(top.head, full.head); assert.equal(top.body, full.body); assert.equal(top.main, full.main);
    assert.equal(!!top.cape, !!full.cape || full.body === 'robe', `${JOBS[j].name}: casters add a cloak at the top`);
  }
  // stage by Armor tier; Tier 1 hint stage is the first found armour
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8].map(outfitStage), [0, 1, 2, 3, 4, 4, 4, 4]);
  // the Black Mage: tunic + scarf, a stole, robe and hood, the hat, then the hat and a cloak
  const bm = JOBS.findIndex(x => x.id === 'blackmage');
  assert.deepEqual([1, 2, 3, 4, 5].map(t => { const L = heroLook(bm, dressed(bm, t)).look; return `${L.body}/${L.head}/${L.cape ? 'cape' : '-'}`; }),
    ['light/hair/-', 'light/hair/-', 'robe/hood/-', 'robe/hat/-', 'robe/hat/cape']);
});

test('no gear (NPCs, the title splash): the job as the job data draws it', () => {
  for (let j = 0; j < JOBS.length; j++) {
    assert.equal(heroLook(j).look, jobOf(j).look);
    assert.equal(heroLook(j, { ...dressed(j, 1), full: true }).look, jobOf(j).look);
  }
});

/** Colours in an RGBA buffer, as 'r,g,b'. */
function colours(rgba: Uint8ClampedArray) {
  const s = new Set<string>();
  for (let i = 0; i < rgba.length; i += 4) if (rgba[i + 3]) s.add(`${rgba[i]},${rgba[i + 1]},${rgba[i + 2]}`);
  return s;
}
const rampOf = (hex: string) => rampFrom(hex).map(c => c.join(','));

test('the world sprite and the portrait wear the same outfit at every tier', () => {
  for (let j = 0; j < JOBS.length; j++) for (const t of [1, 2, 3, 4, 5]) {
    const dress = dressed(j, t);
    const O = heroLook(j, dress);
    const world = colours((buildHeroHD(j, POSE.IDLE, dress, false, 2) as any).c.img.data);
    const face = colours(buildFront(j, { dress }).rgba);
    const main = rampOf(O.look.main);
    // from behind a cape (the job's, or the Warrior's and Thief's trinket cloak) may cover the tunic
    const cloak = O.cloak ? O.cloak.body.map(c => c.join(',')) : O.look.cape ? rampOf(O.look.accent) : [];
    assert.ok([...main, ...cloak].some(c => world.has(c)), `${JOBS[j].name} tier ${t}: world sprite wears ${O.look.main}`);
    assert.ok(main.some(c => face.has(c)), `${JOBS[j].name} tier ${t}: portrait wears ${O.look.main}`);
    if (t === 1) {
      // the signature touch (scarf, sash, bandana) shows from behind and from the front
      const sig = rampOf(O.look.accent).slice(1);
      assert.ok(sig.some(c => world.has(c)), `${JOBS[j].name}: world sprite shows its ${O.look.accent} touch`);
      assert.ok(sig.some(c => face.has(c)), `${JOBS[j].name}: portrait shows its ${O.look.accent} touch`);
    }
  }
});

test('equipped body armour is worn as its icon shows it, by robed jobs too, in the portrait and every world view', async () => {
  const { generate } = await import('../src/sprite-forge.js');
  const { gearLevel } = await import('../src/economy');
  const { rampHex } = await import('../src/pix');
  for (let j = 0; j < JOBS.length; j++) for (const t of [1, 2, 3, 4, 6, 8]) {
    const g = newGame();
    g.heroes[0].job = j; g.gear[1].tier = t; g.gear[2].tier = t;
    const dress = heroDress(g, 0), name = `${JOBS[j].name} tier ${t}`;
    if (JOBS[j].armor !== 'armor' || t === 1) { assert.ok(!dress.armor, `${name}: no body armour (or just the everyday jerkin)`); continue; }
    const icon = generate(`${g.seed}:1`, 'armor', gearLevel(g.gear[1]), t);
    const suit = icon.suit!, onIcon = colours(icon.pixels);
    for (const [part, ramp] of [['suit', suit.body], ['pauldrons', suit.pads]] as const) {
      const cols = rampHex(...ramp).map(c => c.join(','));
      assert.ok(cols.some(c => onIcon.has(c)), `${name}: the icon has the ${part}`);
      const worn = (rgba: Uint8ClampedArray, where: string) => assert.ok(cols.some(c => colours(rgba).has(c)), `${name}: ${where} shows the ${part}`);
      worn(buildFront(j, { dress }).rgba, 'portrait');
      for (const v of ['back', 'front', 'side', 'front3', 'back3'] as const) worn((buildHeroHD(j, POSE.IDLE, dress, false, 2, v) as any).c.img.data, `${v} view`);
    }
  }
});

test('Christmas Day: every job at every tier wears a Santa hat in the portrait and every world view, and only that day', () => {
  assert.ok(!isChristmas(new Date(2026, 11, 24, 23, 59, 59).getTime()));
  assert.ok(isChristmas(new Date(2026, 11, 25, 0, 0, 0).getTime()));
  assert.ok(isChristmas(new Date(2027, 11, 25, 23, 59, 59).getTime()));
  assert.ok(!isChristmas(new Date(2026, 11, 26, 0, 0, 0).getTime()));
  assert.ok(!isChristmas(new Date(2026, 10, 25, 12).getTime()));
  for (let j = 0; j < JOBS.length; j++) for (const t of [1, 3, 5]) {
    const g = newGame();
    g.heroes[0].job = j; g.gear[1].tier = t; g.gear[2].tier = t;
    const plain = dressAt(g, 0, JUNE), santa = dressAt(g, 0, XMAS), name = `${JOBS[j].name} tier ${t}`;
    assert.notEqual(santa.key, plain.key, `${name}: its own cache key, so the hats come and go at midnight`);
    const a = heroLook(j, plain).look, b = heroLook(j, santa).look;
    assert.deepEqual({ ...b, head: a.head }, a, `${name}: only the headgear changes`);
    assert.equal(b.head, 'santa');
    assert.notDeepEqual(buildFront(j, { dress: santa }).rgba, buildFront(j, { dress: plain }).rgba, `${name}: portrait`);
    for (const adult of [false, true]) for (const v of ['back', 'front', 'side', 'front3', 'back3'] as const) {
      const px = (d: typeof santa) => (buildHeroHD(j, POSE.IDLE, d, adult, 2, v) as any).c.img.data;
      assert.notDeepEqual(px(santa), px(plain), `${name}: ${v} view`);
    }
  }
});

test('Mira and Iona have eyelashes and long hair in every job, in portraits and in the world; Alden and Tavi do not', () => {
  const g = newGame();
  for (let h = 0; h < 4; h++) for (let j = 0; j < JOBS.length; j++) {
    g.heroes[h].job = j;
    const d = heroDress(g, h), bare = { ...d, girl: false }, girl = h === 0 || h === 3;
    assert.equal(!!d.girl, girl);
    const differs = (a: ArrayLike<number>, b: ArrayLike<number>) => Buffer.compare(Buffer.from(a as Uint8Array), Buffer.from(b as Uint8Array)) !== 0;
    for (const blink of [false, true]) assert.equal(differs(buildFront(j, { dress: d, blink }).rgba, buildFront(j, { dress: bare, blink }).rgba), girl, `${JOBS[j].name} portrait`);
    const px = (dress: typeof d, k: number, v: 'front' | 'front3' | 'side' | 'back' | 'back3') => (buildHeroHD(j, POSE.IDLE, dress, false, k, v) as any).c.img.data;
    // a hood hides the hair from behind
    const back = heroLook(j, d).look.head === 'hood' ? [] : ['back', 'back3'] as const;
    for (const k of [2, 3]) for (const v of ['front', 'front3', 'side', ...back] as const) assert.equal(differs(px(d, k, v), px(bare, k, v)), girl, `${JOBS[j].name} ${v} ${k}x`);
  }
});

test('each gear purchase changes rendered pixels even below the forge level floor', () => {
  globalThis.ImageData ??= class {
    constructor(public data: Uint8ClampedArray, public width: number, public height: number) {}
  } as typeof ImageData;
  const pixels = (canvas: HTMLCanvasElement) => (canvas as HTMLCanvasElement & { img: ImageData }).img.data;
  const g = newGame(JUNE, 42);
  for (const [job, entry] of JOBS.entries()) {
    g.heroes[0].job = job;
    for (const slot of [0, 1]) {
      const row = g.gear[slot];
      row.tier = 4;
      row.level = 6;
      const render = () => {
        const icon = item(g, slot, row, false);
        const hd = itemHD(g, slot, 2);
        assert.equal(gearHD(icon, 2), hd);
        return [pixels(icon), pixels(hd)];
      };
      const floor = gearLevel(row), before = render();
      const dress = heroDress(g, 0);
      const prop = slot === 0 ? heroKit(g, 0).propInlay : undefined;
      row.level++;
      assert.equal(gearLevel(row), floor);
      render().forEach((after, n) => assert.notDeepEqual(after, before[n], `${entry.name}, gear slot ${slot}, raster ${n}`));
      if (prop) assert.notEqual(heroKit(g, 0).propInlay, prop, entry.name);
      if (slot === 1 && entry.armor !== 'shield') {
        const after = heroDress(g, 0);
        assert.notEqual(after.key, dress.key);
        for (const view of ['front', 'side', 'back'] as const) {
          const renderBody = (d: typeof dress) => pixels(buildHeroHD(job, POSE.IDLE, d, false, 2, view).c);
          assert.notDeepEqual(renderBody(after), renderBody(dress), `${entry.name}, ${view}`);
        }
      }
    }
  }
});
