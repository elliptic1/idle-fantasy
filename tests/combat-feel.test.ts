// Todd 2026-12-10: "I haven't been upgrading or leveling up my characters at all. They are having no
// trouble at all with these random fights ... It should be a close fight in the level one part of
// it, and if I don't level up my guys, then a level two area bad guy could take them out. Maybe not
// if there's one, but if there's two or three, then they'll take out my whole party."
// Seeded live fights through the real World battle (tools/fight-sim.ts), from full HP.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import { freshParty, LV1_DANGER, LV2_DANGER, series, stats, fight, wipeThenPlay } from '../tools/fight-sim';
import { simulate } from '../tools/progress';

const pct = (x: number) => `${(x * 100).toFixed(0)}%`;
const show = (s: ReturnType<typeof stats>) => `win ${pct(s.win)} wipe ${pct(s.wipe)} HP left ${pct(s.hp)} down ${s.down.toFixed(2)}`;
const N = 12;

test('a fresh, never-upgraded Lv 1 party: close fights in the Lv 1 lands, outclassed in the Lv 2 lands', () => {
  const p = freshParty();
  const lv1 = [1, 2, 3].map(n => series(p, LV1_DANGER, n, N));
  const lv2 = [1, 2, 3].map(n => series(p, LV2_DANGER, n, N));
  const log = [...lv1.map((s, k) => `Lv 1 x${k + 1}: ${show(s)}`), ...lv2.map((s, k) => `Lv 2 x${k + 1}: ${show(s)}`)].join('\n');
  console.log(log);
  // 1. Lv 1 lands: the party wins, but it costs: typically 30-80% HP left, now and then a hero down.
  const mixHp = lv1.reduce((t, s) => t + s.hp, 0) / 3;
  assert.ok(lv1.every(s => s.win >= 0.6), `Lv 1 lands are winnable\n${log}`);
  assert.ok(mixHp >= 0.3 && mixHp <= 0.7, `Lv 1 lands: ${pct(mixHp)} HP left on average (30-70%)\n${log}`);
  assert.ok(lv1[0].hp <= 0.9, `even a lone Lv 1 foe hurts (${pct(lv1[0].hp)} left)\n${log}`);
  assert.ok(lv1[2].down >= 0.3, `three Lv 1 foes knock heroes down now and then\n${log}`);
  // 2. Lv 2 lands: one foe is a narrow win, two or three usually beat the party.
  assert.ok(lv2[0].win >= 0.75 && lv2[0].hp <= 0.5, `one Lv 2 foe: a narrow win\n${log}`);
  assert.ok(lv2[1].win <= 0.4 && lv2[2].win <= 0.2, `two or three Lv 2 foes usually win\n${log}`);
  assert.ok(lv2[1].wipe + lv2[2].wipe >= 0.6, `and they wipe the party\n${log}`);
});

test('a party at the intended level and gear wins comfortably but takes real damage (pacing sim saves, even match)', () => {
  const { saves } = simulate(7, 7, [1, 3, 7]);
  const rows: string[] = [];
  for (const [day, g] of saves) {
    // On level: foes at the party's own power (its gear and levels are the pacing sim's for that day).
    const L = E.partyPower(g), lo = Math.floor(L), n0 = 1 + (lo >= 4 ? 1 : 0) + (lo >= 8 ? 1 : 0);
    const s = stats([n0, n0 + 1].flatMap(n => Array.from({ length: 8 }, (_, k) => fight(g, L, n, k))));
    rows.push(`day ${day} (Lv ${g.heroes[0].level}, P ${L.toFixed(2)}) x${n0}-${n0 + 1}: ${show(s)}`);
    assert.ok(s.win >= 0.85, `wins: ${rows.at(-1)}`);
    assert.ok(s.hp >= 0.35, `comfortably: ${rows.at(-1)}`);
    assert.ok(s.hp <= 0.92, `but with real damage: ${rows.at(-1)}`);
  }
  console.log(rows.join('\n'));
});

test('a wipe is not the end: the party wakes at a camp, rests and carries on winning fights', () => {
  // Seed 5: three Lv 2 foes that do beat the party on their own. (Seed 3's party scrapes through on
  // 16% HP; until 2026-12-11 the start-area guardian's boss fight, now kept away from the start,
  // finished it off and stood in for the wipe.) 2026-12-11 FF rules: no MP, no potions, thief down.
  // 2026-12-27: 8 minutes, not 4: wild fights are over a minute apart now (bigworld/fight-pace.ts).
  const r = wipeThenPlay(8, 5);
  assert.ok(r.wiped, 'three Lv 2 foes beat a fresh party with no MP or potions');
  assert.ok(r.respawned && r.camp, 'it wakes at a camp with HP');
  assert.ok(r.kills >= 3 && r.xp > 0, `then walks on and wins fights (${r.kills} kills, +${r.xp} XP in 8 min)`);
});
