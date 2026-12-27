// GB-136 contact sheet: the real party.ts battle presentation (drawHero, partySide/partyFwd, the
// turn queue) on a plain battle stage, frozen at chosen moments: the long run in, the strike, the
// run home facing the camera, the turn back to the foe, and victory dances from two fights.
// Run by tools/battle-shot.mjs (headless Chrome), which saves the PNG.
import { heroDress, monster, type MonsterLook } from '../../src/art';
import { newGame } from '../../src/economy';
import { JOBS } from '../../src/jobs/data';
import * as P from '../../src/party';
import { setBase, stageFeet } from '../../src/projection';
import { setPartyLights } from '../../src/lights';

const S = 2, PW = 180, PH = 140, TOP = 118;           // panel: world px (stage band), extra zoom S
const sheet = new URLSearchParams(location.search).get('sheet');
const g = newGame(0, 4242);
g.heroes[0].job = 7; g.heroes[1].job = 0; g.heroes[2].job = 8; g.heroes[3].job = 3;   // Paladin, Knight-ish, Ranger, Black Mage
for (let k = 0; k < 12; k++) { g.gear[k].tier = 5; g.gear[k].level = 40; }
const look: MonsterLook = { archetype: 3, hue: 260, size: 2, seed: 7 };
const noop = () => {};
const DT = 1 / 120;
let clock = 0;
const lone = (): P.BattleView => ({ elapsed: 0, hp: 100, max: 100, done: 0, foe: { boss: false, look: { size: 2, seed: 7 } },
  foes: [{ look: { size: 2, seed: 7, hue: 260, archetype: 3 }, hp: 90, max: 100, side: 0, fwd: 1.95 }] });
function tick(b: P.BattleView | null) { clock += DT; P.partyFrame(clock, g, b); if (b) P.stepTurns(b, DT, noop); }
function settle(b: P.BattleView) { for (let k = 0; k < 240; k++) tick(b); }

type Panel = { label: string; b: P.BattleView | null; mark?: number };
let shot = 0;
const COLS = 3, ROWS = sheet === 'lantern' ? 5 : sheet === 'ready' ? 7 : 4;
const c = document.getElementById('c') as HTMLCanvasElement;
c.width = COLS * PW * 2 * S; c.height = ROWS * (PH + 12) * 2 * S;
const out = c.getContext('2d')!;
out.imageSmoothingEnabled = false;
out.fillStyle = '#1d1b26'; out.fillRect(0, 0, c.width, c.height);
const off = document.createElement('canvas');
off.width = PW * 2; off.height = 320 * 2;
const ctx = off.getContext('2d')!;
function snap(pn: Panel) {
  const n = shot++;
  // the scene, drawn exactly as world.ts's stage does (base 2: heroes at raster 3)
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = sheet === 'lantern' ? '#26364a' : '#6f9a58'; ctx.fillRect(0, 0, off.width, off.height);
  ctx.setTransform(2, 0, 0, 2, 0, 0); setBase(ctx, 2);
  ctx.fillStyle = sheet === 'lantern' ? '#2b3d50' : '#7da864'; for (let y = 120; y < 262; y += 12) ctx.fillRect(0, y, 180, 6);
  const b = pn.b!;
  const objs: { y: number; draw: () => void }[] = [];
  const fs = stageFeet(0, P.foeDistance(b));
  objs.push({ y: fs.y, draw: () => { ctx.save(); ctx.translate(fs.x, fs.y); P.foePose(ctx as never, b, 0); monster(ctx as never, look, clock, false); ctx.restore(); } });
  for (let i = 0; i < 4; i++) {
    const at = stageFeet(P.partySide(i), P.partyFwd(i, b));
    objs.push({ y: at.y + 0.01 * i, draw: () => {
      ctx.save(); ctx.translate(at.x, at.y); ctx.scale(P.HERO_SCALE, P.HERO_SCALE);
      P.drawHero(ctx as never, g, i, b, clock);
      ctx.restore();
    } });
    const h = P.partyHome(i), hs = stageFeet(h.side, h.fwd);
    objs.push({ y: hs.y - 0.5, draw: () => { ctx.save(); ctx.translate(hs.x, hs.y); ctx.scale(P.HERO_SCALE, P.HERO_SCALE); P.drawLanternDown(ctx as never, i, clock); ctx.restore(); } });
  }
  objs.sort((a, z) => a.y - z.y).forEach(o => o.draw());
  const cx = (n % COLS) * PW * 2 * S, cy = Math.floor(n / COLS) * (PH + 12) * 2 * S;
  out.drawImage(off, 0, TOP * 2, PW * 2, PH * 2, cx, cy + 12 * 2 * S, PW * 2 * S, PH * 2 * S);
  out.fillStyle = '#fff'; out.font = `${11 * S}px monospace`;
  out.fillText(pn.label, cx + 6 * S, cy + 16 * S);
  void heroDress;
}
const turnUntil = (hero: number, when: (s: ReturnType<typeof P.stepInfo>, t: number) => boolean, label: string) => {
  const b = lone(); settle(b);
  P.queueTurn(b, hero, 10, false, null, null, 0);
  let t = 0;
  while (t < 3) { tick(b); t += DT; if (when(P.stepInfo(hero), t)) break; }
  snap({ label, b, mark: hero });
};
const name = (i: number) => JOBS[g.heroes[i].job].name;
// GB-136b (?sheet=turn): the turn home, short way round: left heroes clockwise, right counterclockwise
if (sheet === 'lantern') {
  // Todd 2026-12-22: at night the lanterns go down and the shields come out; after the win, back again
  [1, 7, 3, 2].forEach((j, i) => { g.heroes[i].job = j; });   // two with shields, a mage and a thief
  setPartyLights(1, false);
  const b = lone();
  let t = 0;
  for (const at of [0.3, 0.7, 0.85, 1.0, 1.2, 1.35, 1.6]) { while (t < at) { tick(b); t += DT; } snap({ label: `fight +${at.toFixed(2)} s`, b }); }
  P.queueTurn(b, 1, 10, false, null, null, 0);
  t = 0; while (t < 0.42) { tick(b); t += DT; }
  snap({ label: 'striking: the lantern stays', b });
  settle(b);
  b.done = 1.1; t = 0;
  for (const at of [0.15, 0.35, 0.5, 0.64, 0.9]) { while (t < at) { tick(b); t += DT; } snap({ label: `won +${at.toFixed(2)} s`, b }); }
  // walking on, from the front and the side
  for (const face of ['down', 'down-right'] as const) {
    tick(null);
    const n = shot++, cx = (n % COLS) * PW * 2 * S, cy = Math.floor(n / COLS) * (PH + 12) * 2 * S;
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#26364a'; ctx.fillRect(0, 0, off.width, off.height);
    for (let i = 0; i < 4; i++) { ctx.setTransform(3, 0, 0, 3, 60 + i * 80, 460); setBase(ctx, 2); P.drawHeroFacing(ctx as never, g, i, i === 3 ? 'up' : i === 2 ? 'left' : i === 1 && face === 'down' ? 'right' : face, 1); }
    out.drawImage(off, 0, TOP * 2, PW * 2, PH * 2, cx, cy + 24 * S, PW * 2 * S, PH * 2 * S);
    out.fillStyle = '#fff'; out.fillText(`walking: ${face}`, cx + 6 * S, cy + 16 * S);
  }
} else if (sheet === 'ready') {
  // Todd 2026-12-27: weapons held out beside the body, ready to fight, not lying across the back
  const trio = (): P.BattleView => ({ ...lone(), foes: [-1, 0, 1].map(side => ({ look: { size: 2, seed: 7, hue: 260, archetype: 3 }, hp: 90, max: 100, side, fwd: 1.95 })) } as P.BattleView);
  for (const [jobs, cls] of [[[0, 2, 4, 3], 'a'], [[1, 7, 5, 8], 'b']] as const) {
    jobs.forEach((j, i) => { g.heroes[i].job = j; });
    const b = trio(); settle(b);
    snap({ label: `${cls} ready`, b });
    for (const hero of [0, 1, 2, 3]) for (const at of hero === 0 || cls === 'a' ? [0.29, 0.36, 0.47] : [0.36]) {
      const f = trio(); settle(f);
      P.queueTurn(f, hero, 10, false, null, null, 0);
      let t = 0; while (t < at) { tick(f); t += DT; }
      snap({ label: `${name(hero)} +${at}`, b: f });
    }
  }
} else if (sheet === 'turn') {
  for (const hero of [1, 2, 3]) for (const [at, what] of [[0.02, 'turning out'], [0.2, 'running home'], [0.42 + 0.03, 'turning in'], [0.42 + 0.12, 'turning in, late']] as const) {
    turnUntil(hero, s => s.back >= at, `${hero} ${name(hero)}: ${what} ${at.toFixed(2)}`);
  }
} else {
turnUntil(1, (_s, t) => t >= 0.13, `${name(1)}: running in (2x the old step)`);
turnUntil(0, (_s, t) => t >= 0.13, `${name(0)}: running in, side-on`);
turnUntil(1, (_s, t) => t >= 0.42, `${name(1)}: the strike, at the foe`);
turnUntil(1, s => s.back >= 0.16, `${name(1)}: running home, face to camera`);
turnUntil(0, s => s.back >= 0.16, `${name(0)}: running home, side-on`);
turnUntil(1, s => s.back >= 0.47, `${name(1)}: home, turning back to the foe`);
for (const [fight, label] of [[500, 'fight A'], [9001, 'fight B']] as const) {
  for (const at of [0.2, 0.55, 0.95]) {
    const b = lone(); settle(b);
    P.setDanceFight(fight);
    b.hp = 0; b.foes[0].hp = 0; b.done = 0.45;
    let t = 0;
    while (t < at) { clock += DT; t += DT; b.done = Math.max(0.001, b.done - DT); P.partyFrame(clock, g, b); }
    snap({ label: `victory dance, ${label}, ${at.toFixed(2)} s`, b });
  }
}
}

(window as unknown as { done: boolean }).done = true;
