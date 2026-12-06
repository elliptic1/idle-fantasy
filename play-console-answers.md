# Idle Fantasy · Google Play Console answers

## 1. Create app

| Field | Answer |
| --- | --- |
| App name | Idle Fantasy: Pixel Quest |
| Default language | English (United States), en-US |
| App or game | Game |
| Free or paid | Free |
| Package in the Android build | `com.tbse.idlefantasy` |

Todd reviews and confirms the Play Console account and legal declarations himself.

## 2. Policy and programs → App content

| Section / field | Answer |
| --- | --- |
| Privacy policy URL | https://elliptic1.github.io/idle-fantasy/privacy.html |
| App access | All functionality is available without special access. No login, credentials, or special instructions. |
| Ads | No, my app does not contain ads. |

### Content rating

Email **elliptic1@gmail.com**. Select **Game**.

| Question topic | Answer |
| --- | --- |
| Violence | Yes. Cartoon 16-bit pixel battles and spells against fantasy monsters. Defeated monsters vanish. Use the applicable fantasy or non-realistic options. |
| Realistic violence, blood or gore | No |
| Sexual content, nudity, profanity, drugs, alcohol, tobacco | No |
| Real-money or simulated gambling, paid random items | No |
| User interaction, chat, or user-generated content | No |
| Shares precise location with other users | No |
| Digital or in-app purchases | No |
| Unrestricted web access | No |

Expected rating is **ESRB Everyone 10+ (Fantasy Violence)** and **PEGI 7** for mild, non-realistic combat. This is an estimate. Verify the calculated territory ratings in the IARC Summary. [Play rating instructions](https://support.google.com/googleplay/android-developer/answer/9859655), [ESRB guide](https://www.esrb.org/ratings-guide/), [PEGI labels](https://pegi.info/what-do-the-labels-mean)

### Target audience and content

Recommend **13–15**, **16–17**, and **18 and over**, given the intended audience for a retro RPG with inventory and upgrade progression. Todd should confirm the intended audience and answer child-appeal questions based on the game and listing. Selecting an under-13 group triggers Google Play’s Families Policy requirements, including child-appropriate content and data practices, even for an ad-free game. [Target audience guidance](https://support.google.com/googleplay/android-developer/answer/9867159), [Families Policy](https://support.google.com/googleplay/android-developer/answer/9893335)

### Data safety

| Field | Answer |
| --- | --- |
| Does the app collect or share any required user data types? | No |
| Data collected | None |
| Data shared | None |
| Account creation | No accounts |
| Data deletion request | Not applicable. Progress is stored locally. Players can clear it from Android’s App info → Storage → Clear storage. |
| Is data encrypted in transit? | Not applicable (nothing is transmitted) |

The game has no analytics, advertising, crash reporting, or cloud-save integration, and the merged manifest has no INTERNET permission (lead confirmed, main@3c63406). The manifest sets `android:allowBackup="true"`, so Android Auto Backup may include the local save in the user’s own Google backup. That transfer is handled by Android, and the developer never receives the data, so “No data collected” is still my reading of Google’s guidance. If Todd wants no ambiguity at all, the lead can set `allowBackup="false"`. [Data safety guidance](https://support.google.com/googleplay/android-developer/answer/10787469)

### Other declarations

| Field | Answer |
| --- | --- |
| Government app | No |
| Financial features | My app doesn’t provide any financial features. |
| Health features | My app doesn’t provide any health features. |
| News or magazine app | No |
| Foreground services | None. The manifest declares no foreground service. |
| Special, sensitive, or restricted permissions | None. The merged manifest has no permissions except AndroidX’s library-internal `com.tbse.idlefantasy.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION`, which is a signature-level permission scoped to this app and needs no declaration. INTERNET was removed. |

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
- **Screenshots** — captured by the lead from the release build.

## 5. Release notes · 1.0.0

```text
<en-US>
The first release of Idle Fantasy. Four heroes roam a tiny 16-bit world on their own, fighting monsters and finding loot. Spend experience to level up your heroes and gold to reforge their gear. Your party keeps exploring while you're away.
</en-US>
```

Only use this note once the XP pool, gold upgrades, and offline summary are in the build. Otherwise, trim it to match the claims checklist in [store-listing.md](play-assets/store-listing.md).
