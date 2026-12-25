# Purple Gems (t378u)

Purple Gems are Idle Fantasy's premium middle currency. Real money buys gems, and gems buy conveniences. The code is in `src/gems.ts`, which has no DOM. The UI is the "Purple Gems" sheet in `src/main.ts`.

## Where gems come from

| Source | Gems | Notes |
| --- | --- | --- |
| Gem packs (IAP) | 80 / 450 / 1000 / 2200 | One-time consumables. Each purchase token is granted once. |
| Starter grant | 3 | A new party starts with them. Older saves get them when warping first unlocks. |
| Chapter boss | 1 | Paid once per main-story quest that has a boss step, when the quest is claimed. |
| Rare monsters | 1 | One rare in four drops a gem. The Golden Jelly always does. |
| Side quests and trials | 1 to 3 | By quest family. |
| Bestiary | 1, 2 or 5 | A finished page pays 1 (2 for the isle), the whole book 5. |
| Chests | 1 | About one chest in a hundred. |

In the headless world (`tools/econ-sim.ts`) a party that plays without paying picks up about 1 to 4 gems an hour, nearly all from rare monsters. That is a warp or a Rally every hour or two and an hour of Haste every week or two.

## What gems buy

| Sink | Cost | Effect |
| --- | --- | --- |
| Warp | 3 / 6 / 10 / 15 | Instant travel to a visited town, port or castle. The cost depends on the walking time saved at idle pace: under 1 day, 1–3 days, 3–10 days, more than 10 days. Walking there is always free. |
| Gem travel | 3 to 50 | Instant travel to any place on the map, visited or not: `2 + 2.5 × √hours`. No XP or gold for the way (`src/gemtravel.ts`). |
| Hurry | 12 to 300 | Skips time on a "Walk there" journey and pays the skipped time's idle XP and a chest an hour: `12 × hours^0.6` rounded down, so 1 h 12, 4 h 27, 1 day 80, 3 days 156, 8 days 281. |
| Gem → gold | 25 / 80 | One hour or four hours of the party's gold income (`goldOffer` in `iap/packs.ts`), never less than 8 or 30 boss fights. The amount is frozen when the sheet opens. |
| Haste | 30 | 2× XP and gold for one hour of real time, both live and while away. Away time pays 2× only for the part of the absence the hour covers. Buying again adds an hour. |
| Rally | 5 | After a wipe: while the heroes are falling, they get up where they are at full HP and are not sent back to camp. Right after they regroup, it heals them fully. |
| Outfit dye | 20 | One of 6 cosmetic palettes, bought per hero and worn for free after that. "Own colours" is always free. |

## What a dollar buys (2026-12-25)

Everything sold is counted in the party's own income, so it means the same on day 1 and day 27. `npx tsx tools/gem-value.ts` prints the table for a simulated casual player. `tests/price-book.test.ts` keeps the rules below.

| For $0.99 | You get | Notes |
| --- | --- | --- |
| Pouch of Gems (80) | 4 hours of gold, or 2.7 hours of Haste, or a 1-day Hurry | Bigger gem packs add 12%, 24% and 36% more gems per dollar. |
| Gold Sack | 4 hours of gold | Chest ($2.99) 13 hours, Vault ($4.99) 24 hours. |
| XP Scroll | Half a day of XP | Tome ($2.99) a day and a half, Grimoire ($4.99) three days. A day is a day away plus a 30-minute session. |

The rules:

1. **A bigger pack is never a worse deal per dollar.** Until 2026-12-25 the $2.99 XP Tome was one day against the $0.99 Scroll's half day, so three Scrolls beat it.
2. **A gold pack is never less gold than its price buys as gems.** The two biggest gem packs ($9.99 and $19.99, a size no gold pack comes in) do up to 15% better. Until 2026-12-25 a gold pack was counted in gear upgrades (Sack 1, Chest 3.3, Vault 6). A $0.99 Gold Sack paid a third of one boss fight, and the same dollar as gems paid over a hundred times more.
3. **Bundles.** The Hero Pack ($2.99) is half a Tome, half a Chest and a gear item: one pack's worth, so it never beats the Tome for XP or the Chest for gold. The one-time Starter Bundle ($4.99) is about $16 of single packs.
4. **Gold has a ceiling, XP does not.** Gold in a pack stops at what the Armory can still use (gear caps follow renown, which only fights raise). Gold past that is paid as XP at the same price. This is why gold can be cheap without skipping the game, and why XP costs more per hour.
5. **A day's Hurry fits a Pouch.** Hurry prices round down; a day was 81 gems, one more than a Pouch holds.

Gold for gems is priced by `rates().gold`, the pace of a chest a minute. Since chests moved to ruins, dungeons and lairs (2026-12-14), a party earns about a quarter to a third of that while walking, so "an hour of gold" is three or four hours of play. To make gold dearer or cheaper everywhere, change `GOLD_OFFERS` (gems.ts) and `GOLD_HOURS` (iap/packs.ts) together.

## Product IDs

All four are INAPP consumables. Until Play lists them, the release app shows each pack at its reference price, greyed, and tapping it says why ("not on Google Play yet", "Google Play Billing is not available right now", ...). Debug builds (`com.tbse.idlefantasy.debug`) never use Play for gem packs unless Play lists them: tapping a pack opens a "Dev build - test purchase, no charge" confirm sheet that grants the gems and saves. The 8 existing pack products and how they are handled are unchanged.

| Product id | Gems | Reference price |
| --- | --- | --- |
| `com.tbse.idlefantasy.gems.80` | 80 | $0.99 |
| `com.tbse.idlefantasy.gems.450` | 450 | $4.99 |
| `com.tbse.idlefantasy.gems.1000` | 1000 | $9.99 |
| `com.tbse.idlefantasy.gems.2200` | 2200 | $19.99 |

Grants go through the existing ledger:

1. `markGranted(token)` records the token in the save before Play finishes the purchase.
2. If the save fails, the change is rolled back and the purchase is retried on the next restore.
3. Pending purchases grant nothing until Play reports them as purchased.

## Save

`Game.gems` is optional and additive, so the save stays at version 4. On every load, `sanitizeGems` repairs a missing or damaged block. Older saves load with 0 gems, plus the starter grant when warping is already unlocked.
