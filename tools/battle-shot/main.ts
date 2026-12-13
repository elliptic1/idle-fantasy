// GB-136 contact sheet: the real party.ts battle presentation (drawHero, partySide/partyFwd, the
// turn queue) on a plain battle stage, frozen at chosen moments: the long run in, the strike, the
// run home facing the camera, the turn back to the foe, and victory dances from two fights.
// Run by tools/battle-shot.mjs (headless Chrome), which saves the PNG.
import { heroDress, monster, type MonsterLook } from '../../src/art';
import { newGame } from '../../src/economy';
import { JOBS } from '../../src/jobs/data';
import * as P from '../../src/party';
import { setBase, stageFeet } from '../../src/projection';

const S = 2, PW = 180, PH = 140, TOP = 118;           // panel: world px (stage band), extra zoom S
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
const COLS = 3, ROWS = 4;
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
  ctx.fillStyle = '#6f9a58'; ctx.fillRect(0, 0, off.width, off.height);
  ctx.setTransform(2, 0, 0, 2, 0, 0); setBase(ctx, 2);
  ctx.fillStyle = '#7da864'; for (let y = 120; y < 262; y += 12) ctx.fillRect(0, y, 180, 6);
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
if (new URLSearchParams(location.search).get('sheet') === 'turn') {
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
