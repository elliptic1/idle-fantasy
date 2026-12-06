# Idle Fantasy Google Play listing

| Field | Value |
| --- | --- |
| App title | Idle Fantasy: Pixel Quest |
| Default language | English (United States), en-US |
| Package | `com.tbse.idlefantasy` |
| Type / category | Game / Role Playing |
| Price | Free (no ads, no in-app purchases) |
| Store support email | elliptic1@gmail.com |
| Website | https://elliptic1.github.io/idle-fantasy/ |
| Privacy policy | https://elliptic1.github.io/idle-fantasy/privacy.html |
| Store listing URL | https://play.google.com/store/apps/details?id=com.tbse.idlefantasy |

**Tags to pick in Manage tags:** Idle, Pixelated, Fantasy, Single player, Offline. Use up to five that the Console offers. Role Playing is the closest category because the game has a party of heroes, experience levels, spells and gear tiers. Casual would also be defensible, but it would put the game next to puzzle and merge games. [Google Play category and tag guidance](https://support.google.com/googleplay/android-developer/answer/9859673?hl=en)

A US Play search for “Idle Fantasy” on December 6, 2026 returned similar names, including Emberford: Idle Fantasy RPG and Fantasy Idle RPG - Adventure. No exact “Idle Fantasy: Pixel Quest” came up. The subtitle keeps the game's name and makes it easier to tell apart in search. [Google Play search](https://play.google.com/store/search?q=Idle%20Fantasy&c=apps&hl=en_US&gl=US)

## Listing files

- [Short description](short.txt) · 76 characters
- [Full description](full.txt) · about 1,800 characters
- [App icon](icon-512.png) · 512 × 512, 32-bit PNG, full bleed
- [Feature graphic](feature-graphic-1024x500.png) · 1024 × 500, 24-bit PNG, no alpha
- [Icon comparisons](../icon-options/contact-sheet.png) · three variants at 96 and 48 px with launcher masks
- Phone screenshots come from the lead's release build (`play-assets/screenshots/`).

## Claims to confirm before release

The copy describes the idle-first design (design/05, t169u and t170u). Each line below must be true in the build that gets uploaded. If a feature misses 1.0.0, delete or soften its sentence in `full.txt`. The status column was last checked against `main` at 93e23bc.

| Claim in full.txt | Feature it needs | Status |
| --- | --- | --- |
| “plays itself”, “roams on its own”, “No tapping required” | Party roams and fights with zero input | Partly live: the party auto-runs and auto-fights. Auto-roam with no steering is pending. |
| “open chests, and equip better loot as they find it” | Chests plus auto-equip of found loot | Partly live: chests drop coins. Loot items and auto-equip are pending. |
| “experience to your party's pool … spend it to level up … stats, skills and spells” | XP pool, tap to level heroes, skills and spells | Pending |
| “Level All” | Convenience button | Pending |
| “Spend [gold] to upgrade weapons, armor and accessories … the forge redraws each item's pixel art” | Gold pool, tap to upgrade items, art changes | Partly live: coins upgrade gear and art changes at milestones. Gold naming and armor/accessory slots are pending. |
| “Upgrade Best” | Convenience button | Pending |
| “New regions open … each with its own monsters”, “choose where to explore next” | Region gates, monster sets, planet map | Partly live: six biomes exist. Gating, distinct monster sets and map selection are pending. |
| “nudge the party left or right” | Optional steering | Live |
| “summary shows the experience and gold … slow down after several hours and stop at a cap … regions still have to be reached in play” | While-you-were-away summary, taper, hard cap, zone gating | Pending. Live build has a simple capped coin payout. |
| “A short prologue … skip it at any time” | Story intro under 60 s, skippable | Pending (text and art delivered in `play-assets/title/`) |
| “An original chiptune soundtrack … mute it in Settings” | Music plus mute toggle | Pending |
| “16-bit pixel RPG” | 16-bit art pass in game | Pending in game. Store art is 16-bit now. |
| “free … no ads, no in-app purchases, no accounts and no data collection … fully offline … saved on your device” | No SDKs, no INTERNET permission, localStorage save | Live (lead confirmed the merged manifest has no INTERNET permission) |

## Artwork

**Sword Forward** is the store and launcher icon. Its glowing crystal blade is the largest, brightest shape, so it still reads at 48 px under a circle or rounded-square mask. Beneath it the planet's curve and the four full-colour heroes show the core idea: a tiny round world with a party running along it. Planet Forward has the most distinctive concept, a whole globe with a blade planted in it, but at 48 px the globe's terrain turns to noise. Party Forward has the chunkiest heroes, but the four overlapping figures merge into one shape at small sizes.

The art follows a 16-bit (SNES-era) style. Every material has a 5–6 tone hue-shifted ramp, with violet shadows and warm highlights. Tones blend with 4 × 4 ordered dithering. Edges use selective outlines: the lit side takes the material's own dark tone and the shadow side gets ink. The planet is a lit sphere with seeded biomes, an atmosphere rim and cloud shadows. Hero sprites are 20 × 22 material maps whose shading the renderer computes automatically. The feature graphic shows four forge tiers in a rising trail: bronze, steel, gold, then crystal.

[pixelkit.py](pixelkit.py) and [render-art.py](render-art.py) draw everything on small pixel grids with Pillow, then enlarge it with nearest-neighbour scaling. The logo uses original 7 × 9 bitmap glyphs defined in pixelkit.py, and button text uses an original 3 × 5 font. No external fonts, third-party art, or AI image generation or editing tools were used. Rerun with `python3 play-assets/render-art.py`.

The [Android resource tree](adaptive/res/) has the adaptive icon XML (`ic_launcher` and `ic_launcher_round`), foreground, background and monochrome layers in five densities, and legacy square and round PNGs. The standalone 432 × 432 layers are in [adaptive](adaptive/). The 128-px icon composition sits centred inside the 72dp safe zone of a 216-px grid, which is scaled 2× to 432.

Title screen and prologue assets are in [title/](title/). See `design/06-art-title-soundtrack.md` for how to use them.
