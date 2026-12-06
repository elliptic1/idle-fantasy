# 01: Core Loop and Economy

> **Superseded in part (2026-12-06):** the shipped loop is XP-first and idle-first. See `05-idle-first-16bit.md` §4–§7 for the currencies, offline taper/cap and region gates actually implemented. The tuning notes below remain as background.

Scope: what the player does, what they buy, how numbers grow, offline rules, why steering matters, and monetization. All numbers come from `econ_sim.py` in this folder. Change the tunables at the top of that file and re-run it; it asserts the guardrails.

Naming: all names here are placeholders and original. Coins are the only currency in v1. The prestige layer is called **Legacy**.

---

## 1. Loops

### 30-second loop (open the app, enjoy it right away)
1. **Open the app.** No title screen tap-through. The party is already running across the overworld. If you were away for more than 2 minutes, the Welcome Back card shows first (section 4), and one tap dismisses it.
2. **What you see:** four sprites walking on a top-down pixel map that curves at the horizon. Coins pop out of monsters. The coin counter and income rate sit at the top. A chest glints a little off to the left.
3. **What you do:** drag your thumb to steer toward the chest. You hit a monster pack, an auto-battle plays in about 3 seconds (swings, a spell flash, coin burst), and you open the chest: *"Iron Helm! Mira's helmet now looks different, x2 income."* If a shop button is glowing, tap it and buy a level or two.

That covers the whole skill floor: steer toward shiny things, tap glowing buttons.

### 5-minute session loop
- About 2 to 3 chests (one every ~2 minutes while steering), each with a 25% chance of new gear.
- Spend the Welcome Back payout plus live earnings in the shop. "Best buy" rows are highlighted, so the player never has to do math.
- Watch the **Journey meter** fill toward the next region. Crossing into a new biome is the session's big moment: new palette, new monsters, and a new gear tier dropping from chests.
- Optionally take one rewarded ad for a short boost.
- Close the app. Nothing is lost by closing, and the next visit pays out.

### Long-term loop (days to weeks)
- **Regions** (biomes) unlock as all-time coins pass 10K x 40^n. Each region brings a new gear tier (x2 output and a new look), x4 monster coin drops, and +1 hour of offline cap. Sim: region 4 around day 7, region 6 around day 30.
- **Party growth:** recruits #2 to #4 cost 300 / 15K / 400K coins (in the sim they arrive on day 1, day 3 and in week 2; job perks are not in the sim yet).
- **Legacy (prestige)** unlocks around day 5 to 7. The party "retires" to the Hall of Legends and a fresh party starts out. You keep found gear (looks and tiers), regions and map progress. You lose coins, gear levels and recruits. You gain Legacy points: `floor(cbrt(coins earned this run / 1e6))`, each worth +10% income. The cube root means each Legacy needs a longer run than the last, which naturally slows growth over months. The sim shows about 4 resets by day 30.
- **Collection:** each found gear piece is a visible sprite. The Armory screen (a grid of silhouettes filling in) gives players a long goal that costs nothing to balance.

---

## 2. What the player buys

| System | v1? | Notes |
|---|---|---|
| **Gear levels**: 3 slots per hero (Weapon, Armor, Trinket) x 4 heroes = 12 shop rows | v1 | The whole shop. Each level adds idle income (CpS). |
| **Recruits** (heroes 2 to 4) | v1 | One-time purchases. Each opens 3 more rows at higher cost and higher output (cost x3/x9/x27, output x2/x4/x8). |
| **Gear tiers**, found (not bought) | v1 | Drop from chests at the current region's tier, each x2 output for that slot plus a new sprite. Tiers are kept forever. This is the "loot that looks different" hook, and it ties the economy to steering. |
| **Job change** | v1 | Free and instant in the party screen. Jobs are **sidegrades** with no extra raw power, each with one economy perk (below). Same total power keeps balance trivial. |
| **Legacy** | v1 (unlocks around day 5) | Single prestige layer with a flat bonus and no Legacy shop. |
| Global upgrades shop (one-time "+50% all weapons" items, like the upgrades screenshot) | Later | Adds a second shop to balance. Add it once v1 retention data says players run out of things to want. |
| Legacy shop (spend points on perks) | Later | Points are a flat multiplier for now. |
| Job levels and skills, towns with vendors, dungeons, quests/achievements | Later | See section 5 for the v1 versions. |

**Job perks** (one line each, all economic):
- Warrior: +25% monster coin drops.
- Knight: beats big packs 30% faster, so more drops per minute in tough areas.
- Rogue: chests appear 30% more often and show on the map from farther away.
- Arcanist: offline rate 50% -> 60%, and area spells hit whole packs, giving +1 extra coin burst per pack.

Stacking the same job is allowed but has diminishing returns (the second copy of a perk is worth half). That pushes players toward a mixed party without forcing it.

---

## 3. Economy math

### Formulas (v1)
```
row cost(L)    = baseCost[slot] * memberCostMult[hero] * 1.12^L
row output(L)  = baseOut[slot]  * memberOutMult[hero] * L
                 * 1.5^floor(L/25)            # milestone every 25 levels
                 * 2^(tier-1)                 # found gear tier
idle CpS       = sum(rows) * (1 + 0.10 * legacyPoints)
active income  = idle CpS + bounty            # bounty = 1 coin/s * 4^(region-1), only while app is open
offline payout = idle CpS * 0.50 * min(away, cap)    cap = min(8h, 2h + 1h * (region-1))
legacy points  = floor((coinsThisRun / 1e6)^(1/3))
region n+1 at  = all-time coins >= 1e4 * 40^(n-1)
```
Base values: Weapon 10 coins / +0.02 CpS, Armor 40 / +0.05, Trinket 160 / +0.12.

### How the climb is slowed (and why "lower cost multiplier" is a trap)
The obvious lever is backwards. A leading side-scrolling idle runner raises costs ~15% per level, but output **doubles** at milestones, so the deciding factor is the gap between cost growth and output growth. Dropping cost growth to 1.09 made numbers *faster*: the first sim run hit 2.6M CpS on day 1. What actually works, in order of impact:

1. **Small idle output per level, with a flat "bounty" while playing.** Monsters dropping coins (the thing you watch) gives a flat 1 coin/s early, so the first buys come every few seconds. Gear CpS starts tiny, so offline lumps stay modest. This alone cut day-1 CpS from about 1M to about 40.
2. **Weak milestones (x1.5 per 25 levels, not x2)** against 1.12 cost growth. Each row's payback time grows about 6% per level, so idle CpS grows roughly like the sqrt of time within a run.
3. **Big jumps happen only at meaningful moments:** a new region (x4 bounty), found gear (x2 for one slot), a recruit, or a Legacy. Each gets a fanfare, so growth feels earned instead of constant inflation.
4. **Offline cap grows with regions** (2h -> 8h). This stops day-1 overnight payouts from skipping the early game.
5. **Cube-root prestige.** A sqrt curve blew up (trillions by day 14 in testing). Cube root plus "only reset if it doubles your bonus" keeps it to 4 resets a month.
6. **Ad coins don't count toward Legacy points.** Without that rule, ad watchers snowballed to 2.5x and more.

**Number display:** show exact integers with commas up to 999,999 (players see real numbers like "36,273" for the first several days), then `1.23M`, `4.56B`. Under 10, show one decimal (`3.4/s`).

### Simulation output (`python3 econ_sim.py`)
Strategy: greedy best value (lowest cost per CpS gained), buying whenever affordable. Play pattern: 4 check-ins a day (~25 minutes active), sleeping 22:00 to 08:00, a chest every 2 minutes while active. "Bank" is low because the greedy bot spends everything; "lifetime" is total coins earned.

```
== No ads (~25 min/day active, 4 check-ins) ==
 day        CpS   peak CpS       bank   lifetime region party legacy pts resets
   1         39         39        401    273,723      2     2          0      0
   3        240        240     36,273      7.83M      3     3          0      0
   7         87      1,702        632    131.13M      4     2          5      1
  14      4,356     18,332    207,175      1.31B      5     3         20      3
  30    235,439    235,439    431.85M     61.49B      6     4         40      4

== Watches 1 welcome-back ad/day (2x that offline payout) ==
 day        CpS   peak CpS       bank   lifetime region party legacy pts resets
   1         40         40      8,462    315,391      2     2          0      0
   3        248        248      1,580      9.78M      3     3          0      0
   7      1,221      2,666      4,355    193.50M      4     3          5      1
  14     24,954     24,954      6.44M      2.50B      5     4         20      3
  30    450,347    450,347     89.42M    117.85B      6     4         80      5

Ad watcher lifetime coins at day 30 = 1.92x the no-ads player
guardrails OK
```
(Day-7 CpS of 87 is a snapshot taken right after the first Legacy reset. The peak column shows the real level.)

**What it feels like:** day 1 is hundreds to thousands of coins with income in the tens. Shop prices and Welcome Back payouts reach **millions around day 7** (1.7K CpS x 50% x 5h cap ≈ 15M). Billions come in week 2 to 3, and the bank sits in the hundreds of millions by day 30. That is weeks, compared with the hour Todd sees in a popular idle runner.

---

## 4. Offline earnings

- **Rate:** 50% of idle CpS (60% with an Arcanist). No bounty while away, which is the reason to open the app.
- **Cap:** 2h at start, +1h per region reached ("campfires" seen on the map as you cross each region), up to 8h. One night's sleep fills the cap by mid-game, so checking in once in the morning and once in the evening is never punished.
- **Minimum:** nothing under 2 minutes away (avoids a Welcome Back card on every app switch).
- **Welcome Back card:** the party sits around a campfire. *"While you were away (5h 12m): 14,820,000 coins. 312 monsters defeated."* Two buttons: **[Collect]** (big, default) and **[Watch ad: x2]** (smaller, once a day). One tap and you're back on the map. No chained popups.
- **Anti-cheat:** use server time when online. Offline, if the device clock jumps backward, pay nothing for that gap. The cap limits the damage from clock-forward cheating anyway.

---

## 5. Why steering matters

Steering is the active layer. A player who never touches the screen still progresses, but more slowly and without loot. Everything worth steering toward shows on the map ahead, so the decision is visible: *left for the chest, right for the shrine?*

| Map feature | Reward | v1? |
|---|---|---|
| **Chest** (glints ahead, ~every 2 min) | 25% gear drop at the region's tier (x2 for that slot, new look); otherwise 90s of income. **The only source of gear tiers**, so steering is the loot game. | v1 |
| **Monster pack**: small / big (big shown with a skull) | Big packs drop 3x coins but take ~3x as long to fight. The choice: fast small kills or burst drops plus spell animations. | v1 |
| **Shrine** | 2-minute buff (x2 bounty, or chests spawn twice as often). Rewards keeping the app open a bit longer. | v1 |
| **Biome / region border** | New tier, x4 drops, +1h offline cap, new palette and music. Reached by the Journey meter (all-time coins). Steering doesn't speed it up; it is the long-term goal. | v1 |
| Biome forks (choose desert vs. forest: different gear sets and looks, same power) | Cosmetic and collection choice | Later |
| Towns (vendor that sells one specific gear piece, inn that fully charges offline) | Targeted loot | Later |
| Dungeons (entrance on the map; a 60-second gauntlet with a boss and a guaranteed tier+1 drop) | Peak excitement moment | Later |

Tuning lever: the sim's chest rate stands for a player who steers. If playtests show steering feels optional, raise the drop chance from 25% to 35%. If it feels mandatory, add a slow auto-steer toward chests as a Legacy perk.

---

## 6. Ads and in-app purchases (non-predatory)

**Rules:** rewarded ads only, always opt-in. No interstitials, no banners, no energy or timers to skip, no gacha or loot boxes, no premium currency. Everything purchasable is listed in plain dollars.

**Rewarded ads (v1):**
- **Welcome Back x2**, once a day. Sim result: a daily watcher earns 1.92x the coins of a non-watcher by day 30. That's a meaningful perk, not a requirement. With 2 a day it rises to about 3x, and with 4 a day about 7x (it compounds through regions), so **keep it at 1 a day**.
- **Haste** (on demand, up to 3 a day): 2 minutes of x2 active income and a faster run animation. It only affects active time, so it hardly moves the long curve.
- Ad bonus coins **never count toward Legacy points** (enforced in the sim).

**In-app purchases (v1, keep it to 2 or 3 SKUs):**
- **Supporter Pack (~$4.99, one time):** removes the "watch" step, so ad rewards are granted with one tap. Includes a cosmetic campfire/banner. The player who pays gets the same edge as the daily ad watcher, never more.
- **Cosmetic outfits (~$1.99 each):** alternate palettes or sprites per job. Pure looks. Fits the "gear looks different" fantasy without touching balance.
- Later: a one-time "Expedition Pass" with cosmetic rewards for crossing regions. No paid power boosters ever.

---

### Open questions for the team
- Should region progress be all-time coins (as simulated, simple) or distance walked (more on-theme, but needs a speed stat)? Recommendation: show it as distance on screen and compute it from coins.
- The shipped job names are Warrior, Knight, Rogue and Arcanist, all original and generic RPG terms.
