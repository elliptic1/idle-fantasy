# Rounds and enemy turns (fix-gold-hud, interim)

Todd's feedback: fights were far too fast and monsters never attacked. On `fix-gold-hud`, on-screen battles now run in readable FF-style rounds with real enemy turns. The enemy damage is a **stand-in until the big-world lead's §4.5 (party HP, wipes) lands**.

## What players see

- **Rounds in speed order.** Each round, the four heroes and the foe act once each, fastest first.
  - Hero speed is 1 / `interval` (armor plus Knights).
  - Foe speed comes from its archetype and rises with the region.
  - A knocked-out hero skips its turn.
- **Pacing.** About 0.8–0.9 s per action: wind-up, hit, number, settle. A guardian's flurry takes 1.35 s, and there is a 0.45 s pause between rounds.
  - Settings → Battle speed offers 1x (default) and 2x.
  - Offline and timeskip math is untouched and stays instant.
- **Enemy attacks by type**, each with its name shown above the foe:
  - lunge/bite (Slime, Wolf, Bat, Crab);
  - charge, which winds back and kicks up dust (Beetle, Golem, Treant, Boar);
  - spit/projectile (Mushroom, Serpent, Scorpion, Drake);
  - spell cast, a gathering ring of motes followed by a bolt (Wisp, Imp, Crystal, Moth);
  - guardian multi-hit, 2–3 blows per turn.
- **Getting hit.** The struck hero braces behind its shield or staggers back. A red number rises over it and the HP bar under its feet drops. At 0 HP the hero lies down (KO) until the fight ends.
- **Wipes.** When all four are down, the status reads "The party has fallen…" and a toast follows.
  - There is no reward. A guardian retreats as before.
  - The party regroups at 60% HP and rests ("Resting…") before walking on.
- **Recovery.** Walking heals 3%/s. Below 35% average HP the party stops and rests at 8%/s until everyone is at 95%. Heroes knocked out in a won fight get back up at 15%.

## Balance (measured with the tools/sim.ts progression)

- **Damage per round.** One round stands for the old continuous fight's length divided by the round count. Each hero's hit is its old DPS share over that time, so kills, XP and gold per kill are unchanged.
- **Round count.**
  - About 3 rounds at par.
  - Longer fights grow with the square root of how far behind the party is: normal 3–5, great 5–8.
  - At least 2 rounds: foe HP is raised so an overpowered party can't one-shot.
  - No upper cap, so a party far below its region takes many hits and wipes, and can't farm it.
- **Guardians.** 10 rounds, each worth BOSS_TIME / 10 sim seconds, so the old 40 s damage check is unchanged. The HUD shows "N rounds left".
- **Enemy hit.** 13% of the struck hero's max HP, times:
  - √pressure, where pressure = the old normal-fight time relative to the 3.47 s median;
  - a size factor: great 1.3, guardian 0.5 per blow;
  - the Knight guard;
  - divided by sturdiness (job × armor tier).
- **Measured results:**
  - At par, a normal fight costs about 6–10% of party HP and a great one about 15–20%.
  - At region entry it's about 18% and 40%, so the party rests and can wipe on a great foe.
  - At its damage check, a guardian costs about 40–55%.
  - A level 1 party wins in regions 1–2 and wipes every time from region 3 on.

## For the lead (big-world §4.5)

- All the interim numbers live in `src/combat.ts`:
  - `foeHit`, `heroMaxHp`, `partyHp`, `regen`, the rest thresholds and the KO/wipe revive values.
- **Replace** these with §4.5's toughness, shared HP, camp respawn and farm mode.
- **Keep** the round scheduler and the presentation hooks:
  - `turnOrder`, `roundSim`, `battleHp`;
  - world.ts `fight()` / `heroAction()` / `foeAction()`;
  - party.ts `queueTurn` / `queueFoeTurn` / `shownHeroHp`.
- If §4.5 keeps one shared HP pool, `foeAction` can subtract from `game.hp` and still pass a target hero for the animation.
- `partyHp` is not saved; a reload starts at full HP. §4.5's `game.hp` should replace it in the save.
- There is still one foe per battle. `turnOrder` takes the foe as actor 4, so more enemies would be more actor ids.
- `bossPhaseChange()` in party.ts gives the single stronger nudge for real guardian phases.
