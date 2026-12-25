# Idle Fantasy · Google Play Console answers

## 1. Create app

| Field | Answer |
| --- | --- |
| App name | Idle Fantasy: Pixel Quest |
| Default language | English (United States), en-US |
| App or game | Game |
| Free or paid | Free (contains optional in-app purchases through Google Play Billing) |
| Package in the Android build | `com.tbse.idlefantasy` |

Todd reviews and confirms the Play Console account and legal declarations himself.

## 2. Policy and programs → App content

| Section / field | Answer |
| --- | --- |
| Privacy policy URL | https://elliptic1.github.io/idle-fantasy/privacy.html |
| App access | All functionality is available without special access. No login, credentials, or special instructions. |
| Ads | No, my app does not contain ads. |
| In-app purchases | Yes. Optional digital goods sold only through Google Play Billing (see §2a). |

### Content rating

Email **elliptic1@gmail.com**. Select **Game**.

| Question topic | Answer |
| --- | --- |
| Violence | Yes. Cartoon 16-bit pixel battles and spells against fantasy monsters. Defeated monsters vanish. Use the applicable fantasy or non-realistic options. |
| Realistic violence, blood or gore | No |
| Sexual content, nudity, profanity, drugs, alcohol, tobacco | No |
| Real-money or simulated gambling, paid random items (loot boxes) | No. Every paid product has a fixed, stated reward. |
| User interaction, chat, or user-generated content | No |
| Shares precise location with other users | No |
| Digital or in-app purchases | Yes (digital goods through Google Play Billing) |
| Unrestricted web access | No |

Expected rating is **ESRB Everyone 10+ (Fantasy Violence)** and **PEGI 7** for mild, non-realistic combat. This is an estimate. Verify the calculated territory ratings in the IARC Summary. [Play rating instructions](https://support.google.com/googleplay/android-developer/answer/9859655), [ESRB guide](https://www.esrb.org/ratings-guide/), [PEGI labels](https://pegi.info/what-do-the-labels-mean)

### Target audience and content

Recommend **13–15**, **16–17**, and **18 and over**, given the intended audience for a retro RPG with inventory and upgrade progression. Todd should confirm the intended audience and answer child-appeal questions based on the game and listing. Selecting an under-13 group triggers Google Play’s Families Policy requirements, including child-appropriate content and data practices, even for an ad-free game. [Target audience guidance](https://support.google.com/googleplay/android-developer/answer/9867159), [Families Policy](https://support.google.com/googleplay/android-developer/answer/9893335)

### Data safety

Build: `com.tbse.idlefantasy` 1.0.0 (versionCode 1), commit `19a27b3`.

| Field | Answer |
| --- | --- |
> **Updated for the `analytics` branch (Google Analytics for Firebase).** The table below describes builds that include Firebase Analytics. The 1.0.0 answers ("No data collected") apply only to builds without it. Update the Play Console form **before** you upload a build with analytics, and deploy the updated `docs/privacy.html` first.

| Field | Answer |
| --- | --- |
| Does the app collect or share any required user data types? | **Yes** (collected; not shared) |
| Data collected | **App activity → App interactions** (screens, game milestones, settings toggles, purchase-flow events). **App info and performance → Diagnostics**: none. No Crashlytics or Performance Monitoring. Leave unticked. **Device or other IDs**: the Firebase app-instance ID. **Financial info → Purchase history**: the `purchase` event (product, price, Play order id), plus any automatic `in_app_purchase` events. |
| Data shared | **None.** Google processes the data as a service provider for the developer, which Play does not count as "sharing". |
| Purpose (each type) | **Analytics** only. Not advertising or marketing, not personalization, not fraud prevention. |
| Processed ephemerally? | No |
| Required or optional? | **Optional.** Players can turn it off in Settings → Anonymous usage stats. |
| Account creation | No accounts |
| Data deletion request | Analytics data is not linked to a person. Clearing app storage resets the app-instance ID, and GA4 data retention is set to the property's retention period. Progress is stored locally and can be cleared from Android’s App info → Storage → Clear storage. |
| Is data encrypted in transit? | **Yes.** Firebase sends over HTTPS. Google Play Billing traffic goes over Play's own encrypted connection. |
| Advertising ID | **No.** The manifest strips `com.google.android.gms.permission.AD_ID` and the ad-services permissions, and turns off ad-id collection. |

What actually happens:
- **Purchases.** Payments and purchase history are handled by Google Play, under Google's privacy policy. The developer has no server and receives no payment details. The app gets the purchase token and product ID from Play on the device. It stores the tokens in the local save so a purchase can't be granted twice, then acknowledges or consumes the purchase through Play. That on-device processing is not "collection" under Google's data-safety definitions, since nothing is sent to the developer.
- **Analytics (analytics branch and later).** Google Analytics for Firebase logs anonymous gameplay events, with no user ID, no Advertising ID, no Play Games identity and no location params. Every event is listed in [docs/analytics.md](docs/analytics.md). Before submitting, compare with Google's own list of what the SDK collects: [Firebase data disclosure for Google Play](https://firebase.google.com/docs/android/play-data-disclosure). If that page lists "Approximate location" for Analytics (derived from IP), tick **Location → Approximate location** with purpose Analytics as well.
- **Manifest.** The merged manifest has `com.android.vending.BILLING`, `INTERNET` and `ACCESS_NETWORK_STATE`. The Play Billing Library and Firebase use them, and the app manifest also declares the last two explicitly. Firebase also adds `WAKE_LOCK` and the Play Install Referrer binding. `AD_ID`, `ACCESS_ADSERVICES_AD_ID` and `ACCESS_ADSERVICES_ATTRIBUTION` are removed. It has no advertising, crash-reporting or cloud-save SDKs.
- **Backup.** `android:allowBackup="true"` means Android Auto Backup may include the local save, purchase-token ledger included, in the user's own Google backup. That transfer is handled by Android and the developer never receives it.

Todd should confirm these answers against current guidance before submitting: [Data safety guidance](https://support.google.com/googleplay/android-developer/answer/10787469).

#### Changes for builds with Google Play Games (sign-in, achievements, cloud saves)

From the build where `play-internal.yml` passes `VITE_PLAY_GAMES=1` and `-PplayGames=on`, the app uses the Play Games Services v2 SDK. Google's list of what it collects: [Play Games Services data disclosure](https://developer.android.com/games/pgs/data-collection). It collects the player's gamer identity (gamertag, avatar), SDK analytics and diagnostics automatically, and, as this game uses it, achievements, leaderboard scores and the saved game (the whole save: progress, party position, levels, gear). Update the form **before** the first such build reaches testers:

| Field | Before | With Play Games |
| --- | --- | --- |
| Data collected | App interactions; Device or other IDs; Purchase history | Add **Personal info → User IDs** (Play Games player ID and gamertag), purpose **App functionality** (and Account management). Add **App activity → Other actions** (saved game progress, achievements, scores), purpose **App functionality**. Change **App info and performance → Diagnostics** from none to collected, purpose **Analytics** (the PGS SDK's own diagnostics). |
| Data shared | None | **None** (Google runs Play Games as a service provider; the game reads only the signed-in player's own data). |
| Required or optional? | Optional | The new types are **Optional**: the game works fully signed out and offline. |
| Is data encrypted in transit? | Yes | Yes (Play Games uses HTTPS). |
| Account creation | No accounts | Keep **No accounts**: the game has no accounts of its own; the Play Games profile belongs to the player's Google account. Todd to confirm (choosing "OAuth" would require an account-deletion URL). |
| Data deletion request | Local storage | Add: players can delete their Play Games data for this game, cloud save included, from their Play Games profile settings or Google Account. |

Also: the "no cloud-save SDKs" line under What actually happens no longer holds, and `docs/privacy.html` needs a paragraph on Google Play Games (gamertag, achievements, scores and the cloud save stored in the player's Play Games account, deleted from the Play Games profile).

### 2a. In-app products (create in Play Console → Monetize → Products → In-app products)

All fourteen are one-time ("managed") products. Todd approved the prices of the first twelve; the $49.99 and $99.99 gem packs follow the Clash of Clans ladder he asked for on 2026-12-25. The eight XP and gold packs scale with the player's current region, go into the XP and gold pools (nothing is auto-spent), and never unlock regions or bypass the offline cap and region gates. The six gem packs grant a fixed number of Purple Gems. There are no loot boxes and no randomized paid rewards, and the game can be completed without paying.

| Product ID | Name | Type | Price (USD) |
| --- | --- | --- | --- |
| com.tbse.idlefantasy.gold.sack | Gold Sack | Consumable | $0.99 |
| com.tbse.idlefantasy.gold.chest | Gold Chest | Consumable | $2.99 |
| com.tbse.idlefantasy.gold.vault | Gold Vault | Consumable | $4.99 |
| com.tbse.idlefantasy.xp.scroll | XP Scroll | Consumable | $0.99 |
| com.tbse.idlefantasy.xp.tome | XP Tome | Consumable | $2.99 |
| com.tbse.idlefantasy.xp.grimoire | XP Grimoire | Consumable | $4.99 |
| com.tbse.idlefantasy.timeskip.4h | Hero Pack | Consumable | $2.99 |
| com.tbse.idlefantasy.bundle.starter | Starter Bundle | Non-consumable, one per account | $4.99 (was $9.99) |
| com.tbse.idlefantasy.gems.80 | Pouch of Gems | Consumable | $0.99 |
| com.tbse.idlefantasy.gems.450 | Bag of Gems | Consumable | $4.99 |
| com.tbse.idlefantasy.gems.1000 | Chest of Gems | Consumable | $9.99 |
| com.tbse.idlefantasy.gems.2200 | Hoard of Gems | Consumable | $19.99 |
| com.tbse.idlefantasy.gems.6500 | Trove of Gems | Consumable | $49.99 |
| com.tbse.idlefantasy.gems.14000 | Mountain of Gems | Consumable | $99.99 |

These are the names in Play Console since 2026-12-25 (the same names the game and the App Store use). Store names carry no amounts, so a pack's size can change without a store edit: the shop in the game shows the exact amount. (On the App Store the approved descriptions of the first twelve still state old amounts; the purchase sheet does not show them.) `python3 scripts/iap-products.py report` lists what both stores have, and `sync` sets the Play names and creates a missing gem pack; both need the store keys, so run them with the "Store products" workflow (Actions, manual). The two largest gem packs were created on 2026-12-25: active on Google Play, sent to App Review on the App Store.

Sizes (`src/iap/packs.ts`, `src/iap/catalog.ts`, docs/purple-gems.md): Gold Sack 4 hours of gold, Gold Chest 13, Gold Vault 26, where an hour is an hour of play (gold the Armory cannot use yet is paid as XP instead); XP Scroll half a day of XP, XP Tome a day and a half, XP Grimoire three days; the Hero Pack (`timeskip.4h`) most of a day of XP, 6.5 hours of gold and a gear item; the Starter Bundle four days of XP, two days of gold and a gear item; gem packs 80, 500, 1,200, 2,500, 6,500 and 14,000 Purple Gems.

The shop shows Play's localized prices. Before release, test with a license tester on the internal track.

### Other declarations

| Field | Answer |
| --- | --- |
| Government app | No |
| Financial features | My app doesn’t provide any financial features. (Play Billing in-app purchases are not a financial feature.) |
| Health features | My app doesn’t provide any health features. |
| News or magazine app | No |
| Foreground services | None. The manifest declares no foreground service. |
| Special, sensitive, or restricted permissions | None. The merged manifest has these normal permissions: `com.android.vending.BILLING`, `INTERNET` and `ACCESS_NETWORK_STATE` (all from the Play Billing Library). It also has AndroidX’s signature-level `com.tbse.idlefantasy.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION`. None needs a declaration form. |

## 3. Grow users → Store presence → Store settings

| Field | Answer |
| --- | --- |
| App category | Game → Role Playing |
| Tags | Idle, Pixelated, Fantasy, Single player, Offline, using applicable tags available in Manage tags |
| Contact email | elliptic1@gmail.com |
| Website | https://elliptic1.github.io/idle-fantasy/ |
| Contact phone | Leave blank |

## 4. Grow users → Store presence → Main store listing

- **App name** — Idle Fantasy: Pixel Quest
- **Short description** — paste [short.txt](play-assets/short.txt).
- **Full description** — paste [full.txt](play-assets/full.txt).
- **App icon** — use [icon-512.png](play-assets/icon-512.png).
- **Feature graphic** — use [feature-graphic-1024x500.png](play-assets/feature-graphic-1024x500.png).
- **Listing images made using AI image generation** — No. The icon and feature graphic were drawn by Python code (`play-assets/pixelkit.py`, `play-assets/render-art.py`, using Pillow) on small pixel grids, then scaled up with nearest-neighbour sampling. The planet, sky and clouds are procedural. Swords are carved from shape functions with per-pixel bevel shading. The four hero sprites are hand-typed 20 × 22 material maps that the code shades. The logo uses original bitmap glyphs defined in the same code. No AI image generation or editing tool, stock art, or external font was used.
- **Screenshots** — `play-assets/screenshots/` (1080×1920), captured from the commit `19a27b3` web build at phone size, which runs the same game code as the AAB. `04-shop.png` shows the web build's "Unavailable" shop state. Recapture it on an Android device after the in-app products exist in Play Console, or leave it out.

## 5. Release notes · 1.0.0

```text
<en-US>
The first release of Idle Fantasy. Four heroes roam a tiny 16-bit world on their own, fighting monsters and finding loot. Spend experience to level up your heroes and gold to upgrade their gear. Your party keeps exploring while you're away. Optional in-app purchases are available.
</en-US>
```
