# 08 · Enemy groups (fix-gold-hud, 1.1)

Encounters are now 1-6 monsters instead of always one.

## Size
- `foe-group.ts groupSize(region, gateProgress, roll, early)`:
  - region 0 opens at 1-2 monsters and grows to 3 late in the region;
  - the far regions field 3-6;
  - the first 6 kills of a new game are single monsters.
- Guardians bring escorts: none before region 3, one from region 3, two from region 6.
- A Great (size 2) monster can lead a group of up to 5.
- About 55% of members share the leader's kind (a pack). The rest are other monsters from the same biome roster, including during a biome blend.

## Layout
- A lone foe keeps the classic arc.
- A group stands in two rows (canvas feet y 182 / 152), with each spot picked greedily in screen space:
  - the boxes are the measured sprite extents plus the HP bar;
  - the result is mapped back to the ground with `projection.groundAt`.
- During group fights the heroes drop into a low line (feet y ≈ 240), so every hero's head and gear sits below every foe.
- Group members draw at a fixed 1x scale.
- `tests/groups.test.ts` checks every composition: no overlap, nothing over the heroes, everything on screen.

## Balance (interim, combat.ts — the big-world lead's §4.5 math may replace it)
- **HP:** each member has `n^-0.35` of its normal HP, so a group's total is ≈ `n^0.65` single monsters. The no-one-shot floor applies to the total.
- **Rewards:** XP and gold use the same share, so reward per HP is unchanged. Loot chance rises +25% per extra member.
- **Damage:** each member hits at `n^-0.55`. A full round of 6 deals ≈ 2.2× one foe, and it falls off as members drop.
- **Rounds:** a group fight runs +8% more rounds per extra member. Group foe turns play at 75% length.
- **Guardians:** escorts take 7% each of the guardian's HP budget, so the 10-round check is unchanged. Escorts hit at 0.6× and are worth half a monster each.
- **Kill counts:** the guardian gate still counts battles (24). The HUD now says "battles" instead of "foes". `totalKills` counts every monster.
- **Offline/timeskip** (`economy.rates`) is untouched.

## Flow
- Every member has its own turn in speed order (`turnOrder` actors 4 + j). Knocked-out members are skipped.
- **Hero targeting:**
  - finish a foe this blow can kill (the toughest such foe);
  - otherwise hit the weakest;
  - ties go to the foe on the hero's side.
- **Splash:**
  - magic spells hit the two nearest other foes at 50%;
  - earth skills hit two at 35%;
  - slash skills hit one at 40%.
- Overkill is wasted, and HP bars only hold back the HP actually lost.
- **Knockout:** a hop, then a squash-and-fade with motes in the foe's colour (`party.ts KO_TIME`). The encounter pill shows "· N left".

## Dungeons (2027-01-02)
Until now a dungeon fight was always one monster: `interiorFight` never rolled a group.
- **Size:** `foe-group.ts dungeonGroupSize(level, depth, roll, early)`, a mix of loners and groups. The chance and the
  largest size grow with the dungeon's level and with every floor down. Under level 1 there are only loners.
- **Captains** bring one escort from level 2, two from level 5. Dungeon bosses stay alone.
- **Damage:** the group numbers above, and `fight-pace.ts packPain`: up to x1.5 as far as the party outclasses the
  group, nothing extra at an even match.
- **Saves:** a fight is never saved, only the floor, so the save format is unchanged.
- **Measure it:** `tools/dungeon-sim.ts` plays whole dungeons with and without groups.
