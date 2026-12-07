// Combat numbers dump (Todd's dungeon bug: foes hit for ~0 while each foe takes 4-5 rounds).
// For a few parties at Todd's stage, prints per encounter (overworld at even / +-30% power,
// dungeon floors, mini-boss, boss): rounds for the party to kill one foe, and one foe hit as a %
// of the struck hero's max HP, using the live battle formulas (combat.ts + world.ts foeAction +
// jobs/battle.ts land()). Run: npx tsx tools/combat-dump.ts
import * as E from '../src/economy';
import { combatRow, PARTIES } from './combat-parties';

const pct = (x: number) => `${(x * 100).toFixed(1)}%`.padStart(7);
for (const [name, make] of Object.entries(PARTIES)) {
  const g = make();
  const P = E.partyPower(g), T = E.partyToughness(g);
  console.log(`\n== ${name}: power P ${P.toFixed(2)} · toughness T ${T.toFixed(2)} · dps ${E.partyDps(g).toFixed(0)} · party HP ${E.partyHp(g).toFixed(0)}`);
  console.log('encounter'.padEnd(26) + 'level'.padStart(7) + 'ratio'.padStart(7) + 'rounds'.padStart(8) + 'hit/maxHP'.padStart(11) + 'hits to KO'.padStart(11));
  for (const r of combatRow(g)) {
    console.log(r.label.padEnd(26) + r.level.toFixed(2).padStart(7) + r.ratio.toFixed(2).padStart(7) + r.rounds.toFixed(1).padStart(8) + pct(r.hit).padStart(11) + (r.hit > 0 ? (1 / r.hit).toFixed(1) : '∞').padStart(11));
  }
}
