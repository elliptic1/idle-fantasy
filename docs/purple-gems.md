# Purple Gems (t378u)

Purple Gems are Idle Fantasy's premium middle currency. Real money buys gems, and gems buy conveniences. Fights and quests pay gold only. The code is in `src/gems.ts`, which has no DOM. The UI is the "Purple Gems" sheet in `src/main.ts`.

## Where gems come from

| Source | Gems | Notes |
| --- | --- | --- |
| Gem packs (IAP) | 80 / 450 / 1000 / 2200 | One-time consumables. Each purchase token is granted once. |
| Starter grant | 15 | Paid once, when warping first unlocks (any town, port or castle visited). Older saves that already have warping unlocked get it on their first load. |
| Chapter boss | 1 | Paid once per main-story quest that has a boss step, when the quest is claimed. |

## What gems buy

| Sink | Cost | Effect |
| --- | --- | --- |
| Warp | 3 / 6 / 10 / 15 | Instant travel to a visited town, port or castle. The cost depends on the walking time saved at idle pace: under 1 day, 1–3 days, 3–10 days, more than 10 days. Walking there is always free. |
| Gem → gold | 60 / 110 | Half a day or a full day of what the party needs next, all as gold. It uses the same scaling as the IAP packs (`exchangeGold` in `iap/packs.ts`). The amount is frozen when the sheet opens. |
| Haste | 30 | 2× XP and gold for one hour of real time, both live and while away. Away time pays 2× only for the part of the absence the hour covers. Buying again adds an hour. |
| Rally | 5 | After a wipe: while the heroes are falling, they get up where they are at full HP and are not sent back to camp. Right after they regroup, it heals them fully. |
| Outfit dye | 20 | One of 6 cosmetic palettes, bought per hero and worn for free after that. "Own colours" is always free. |

## Product IDs

All four are INAPP consumables. **They are not created in Play Console yet.** Until they are, the release app shows each pack at its reference price, greyed, and tapping it says why ("not on Google Play yet", "Google Play Billing is not available right now", ...). Debug builds (`com.tbse.idlefantasy.debug`) never use Play for gem packs unless Play lists them: tapping a pack opens a "Dev build - test purchase, no charge" confirm sheet that grants the gems and saves. The 8 existing pack products and how they are handled are unchanged.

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
