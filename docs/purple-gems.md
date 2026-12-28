# Purple Gems (t378u)

Purple Gems are Idle Fantasy's premium middle currency. Real money buys gems, and gems buy conveniences. The code is in `src/gems.ts`, which has no DOM. The UI is the "Purple Gems" sheet in `src/main.ts`.

## Where gems come from

| Source | Gems | Notes |
| --- | --- | --- |
| Gem packs (IAP) | 80 / 500 / 1,200 / 2,500 / 6,500 / 14,000 | $0.99 to $99.99: the ladder Clash of Clans sells. Consumables. Each purchase token is granted once. |
| Starter grant | 3 | A new party starts with them. Older saves get them when warping first unlocks. |
| Chapter boss | 1 | Paid once per main-story quest that has a boss step, when the quest is claimed. |
| Rare monsters | 1 | One rare in four drops a gem. The Golden Jelly always does. |
| Side quests and trials | 1 to 3 | By quest family. |
| Bestiary | 1, 2 or 5 | A finished page pays 1 (2 for the isle), the whole book 5. |
| Chests | 1 | About one chest in eight (overworld and dungeon chests). It was one in a hundred from the days of a chest a minute; a party now opens about five an hour. |

In the headless world (`tools/econ-sim.ts`) a party that plays without paying picks up about 1 to 4 gems an hour, mostly from rare monsters, plus about one every two hours from chests. That is a warp or a Rally every hour or two and an hour of Haste every week or two. For scale: an active Clash of Clans player finds about 10 gems a day, 4% of what skipping a day costs there (260). A casual party here finds 2 to 5 a day, 2 to 6% of a one-day Hurry (80).

## What gems buy

| Sink | Cost | Effect |
| --- | --- | --- |
| Warp | 3 / 6 / 10 / 15 | Instant travel to a visited town, port or castle. The cost depends on the walking time saved at idle pace: under 1 day, 1–3 days, 3–10 days, more than 10 days. Walking there is always free. |
| Gem travel | 3 to 50 | Instant travel to any place on the map, visited or not: `2 + 2.5 × √hours`. No XP or gold for the way (`src/gemtravel.ts`). |
| Hurry | 12 to 300 | Skips time on a "Walk there" journey and pays at least the XP being away that long would (`waitXp`) and a chest an hour: `12 × hours^0.6` rounded down, so 1 h 12, 4 h 27, 1 day 80, 3 days 156, 8 days 281. |
| Gem → gold | 25 / 80 | One hour or four hours of the gold the party earns while playing (`goldOffer` and `goldHour` in `iap/packs.ts`), 3.6 boss fights an hour. The amount is frozen when the sheet opens. |
| Haste | 30 | 2× XP and gold for one hour of real time, both live and while away. Away time pays 2× only for the part of the absence the hour covers. Buying again adds an hour. |
| Rally | 5 | After a wipe: while the heroes are falling, they get up where they are at full HP and are not sent back to camp. Right after they regroup, it heals them fully. |
| Outfit dye | 20 | One of 6 cosmetic palettes, bought per hero and worn for free after that. "Own colours" is always free. |

## What a dollar buys (2026-12-25)

Everything sold is counted in the party's own income, so it means the same on day 1 and day 27. `npx tsx tools/gem-value.ts` prints the table for a simulated casual player. `tests/price-book.test.ts` keeps the rules below.

| For $0.99 | You get | Notes |
| --- | --- | --- |
| Pouch of Gems (80) | 4 hours of gold, or 2.7 hours of Haste, or a 1-day Hurry | Bigger gem packs add 24%, 49%, 55%, 61% and 73% more gems per dollar. |
| Gold Sack | 4 hours of gold | Chest ($2.99) 13 hours, Vault ($4.99) 26 hours. |
| XP Scroll | Half a day of XP | Tome ($2.99) a day and a half, Grimoire ($4.99) three days. A day is a day away plus a 30-minute session. |

An hour of gold is an hour of play. `rates().gold` is the old pace of a chest a minute. Since chests moved to ruins, dungeons and lairs (2026-12-14), a party earns 0.18 to 0.36 of that while it plays (`tools/econ-sim.ts gold`), so gold for sale is counted at `PLAY_GOLD` = 0.3 of it (`economy.ts`). Until 2026-12-25 "an hour of gold" was a full chest-a-minute hour, three to four hours of play.

The yardsticks are the two games Todd named (2026-12-25), which sell time the same way:

| | Clash of Clans | AdVenture Capitalist | Idle Fantasy |
| --- | --- | --- | --- |
| Smallest pack | 80 gems, $0.99 | 20 gold, $1.99 | 80 gems, $0.99 |
| Biggest pack | 14,000 gems, $99.99 (73% more per dollar) | 1,300 gold (30% more) | 14,000 gems, $99.99 (73% more) |
| An hour | 20 gems | | gold: 25 gems, or 20 an hour for four |
| A day | 260 gems | 10 gold ($1) | Hurry: 80 gems ($0.99) |
| A week | 1,000 gems | 25 gold ($2.50) | Hurry: 259 gems ($3.20) |

Gold is priced like Clash of Clans time (an hour of play is an hour of work there). Hurry skips waiting and pays what the wait would have, which is what an AdVenture Capitalist time warp does, and it costs what a time warp costs.

The rules:

1. **A bigger pack is never a worse deal per dollar.** Until 2026-12-25 the $2.99 XP Tome was one day against the $0.99 Scroll's half day, so three Scrolls beat it.
2. **A gold pack is never less gold than its price buys as gems.** The gem packs from $9.99 up, a size no gold pack comes in, do 15 to 35% better than the Gold Vault: whoever buys in bulk buys gems. Until 2026-12-25 a gold pack was counted in gear upgrades (Sack 1, Chest 3.3, Vault 6). A $0.99 Gold Sack paid a third of one boss fight, and the same dollar as gems paid over a hundred times more.
3. **Bundles.** The Hero Pack ($2.99) is half a Tome, half a Chest and a gear item: one pack's worth, so it never beats the Tome for XP or the Chest for gold. The one-time Starter Bundle ($4.99) is about $16 of single packs.
4. **Gold has a ceiling, XP does not.** Gold in a pack stops at what the Armory can still use (gear caps follow renown, which only fights raise). Gold past that is paid as XP at the same price. Filling the Armory to its caps takes 100 to 250 hours of play, which is about 2,000 to 5,000 gems.
5. **A day's Hurry fits a Pouch.** Hurry prices round down; a day was 81 gems, one more than a Pouch holds.

To make gold dearer or cheaper everywhere, change `GOLD_OFFERS` (gems.ts) and `GOLD_HOURS` (iap/packs.ts) together.

## Product IDs

All six are INAPP consumables. Ids never change, so three of them keep the size they first had in their name. The first four are live on Google Play and the App Store, and the two big ones on Google Play; on the App Store they were sent to App Review on 2026-12-25. Until a store lists a pack, the shop shows it at its reference price, greyed, and tapping it says why ("not on the App Store yet"). Debug builds (`com.tbse.idlefantasy.debug`) never use Play for gem packs unless Play lists them: tapping a pack opens a "Dev build - test purchase, no charge" confirm sheet that grants the gems and saves.

The store titles carry no amounts ("Bag of Gems"), so a size can change without a store edit. On Google Play the descriptions carry none either. On the App Store the approved descriptions of the first twelve products still state old amounts ("450 gems", "About one gear upgrade of gold"); the purchase sheet does not show them, and changing one sends the product back to App Review. `scripts/iap-products.py` reports and sets what the stores have (the "Store products" workflow runs it).

| Product id | Name | Gems | Reference price |
| --- | --- | --- | --- |
| `com.tbse.idlefantasy.gems.80` | Pouch of Gems | 80 | $0.99 |
| `com.tbse.idlefantasy.gems.450` | Bag of Gems | 500 | $4.99 |
| `com.tbse.idlefantasy.gems.1000` | Chest of Gems | 1,200 | $9.99 |
| `com.tbse.idlefantasy.gems.2200` | Hoard of Gems | 2,500 | $19.99 |
| `com.tbse.idlefantasy.gems.6500` | Trove of Gems | 6,500 | $49.99 |
| `com.tbse.idlefantasy.gems.14000` | Mountain of Gems | 14,000 | $99.99 |

Grants go through the existing ledger:

1. `markGranted(token)` records the token in the save before Play finishes the purchase.
2. If the save fails, the change is rolled back and the purchase is retried on the next restore.
3. Pending purchases grant nothing until Play reports them as purchased.

## Save

`Game.gems` is optional and additive, so the save stays at version 4. On every load, `sanitizeGems` repairs a missing or damaged block. Older saves load with 0 gems, plus the starter grant when warping is already unlocked.
