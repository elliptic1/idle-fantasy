# Idle Fantasy Google Play listing

| Field | Value |
| --- | --- |
| App title | Idle Fantasy: Pixel Quest |
| Default language | English (United States), en-US |
| Package | `com.tbse.idlefantasy` |
| Type / category | Game / Role Playing |
| Price | Free, no ads. Contains optional in-app purchases (Google Play Billing; eight products, see play-console-answers.md §2a) |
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
- Phone screenshots: `play-assets/screenshots/01-battle.png` … `08-quests.png`, 1080 × 2160 (Play). The App Store set is `play-assets/screenshots-ios/`, 1320 × 2868 (6.9" iPhone). Each has a caption over a shot of the real game (battle, world map, town, map close-up, heroes, night, gear, quests). Remake them with `tools/store-shots.mjs`. Upload the Play set with the **Play listing screenshots** workflow (`.github/workflows/play-listing.yml`).

## Claims to confirm before release

Checked against the commit `19a27b3` build (`com.tbse.idlefantasy` 1.0.0, versionCode 1) by running it at phone size. Lines that were only partly live have been softened in `full.txt`.

| Claim in full.txt | Status in 19a27b3 |
| --- | --- |
| Party roams, fights, casts spells and opens chests with no input | Live. The autopilot steers toward foes and chests. |
| Equips better loot as they find it | Live. Higher-tier drops auto-equip; lower ones are sold for gold. |
| XP pool, tap to level heroes, Level All, spells and skills | Live (Heroes screen) |
| Gold pool, weapon/armor/trinket upgrades, art redraws every few levels, Upgrade Best | Live (Gear screen) |
| Guardians open the next region, each with its own scenery and monsters, plus a map to travel | Live: 10 regions, 16 monster types and a map screen |
| Nudge left or right | Live |
| While-you-were-away summary, taper, cap, guardians only while watching | Live: full rate for 8 h, then tapering, capped at 24.8 h equivalent |
| Short skippable prologue | Live, with a Skip button. Softened to one sentence. |
| Chiptune music and sound effects you can turn off | In the build (synthesized WebAudio, Sound and Music toggles in Settings). Not checked by ear in this pass, so the wording is kept modest. |
| "pixel RPG" | Live. The 16-bit art is not claimed by name in full.txt. |
| Free, no ads, no accounts, optional in-app purchases, saved on the device | Live. The old "no in-app purchases / fully offline / no data collection" wording was removed: the build includes Play Billing, which needs the network. |

## Artwork

**Sword Forward** is the store and launcher icon. Its glowing crystal blade is the largest, brightest shape, so it still reads at 48 px under a circle or rounded-square mask. Beneath it the planet's curve and the four full-colour heroes show the core idea: a tiny round world with a party running along it. Planet Forward has the most distinctive concept, a whole globe with a blade planted in it, but at 48 px the globe's terrain turns to noise. Party Forward has the chunkiest heroes, but the four overlapping figures merge into one shape at small sizes.

The art follows a 16-bit (SNES-era) style. Every material has a 5–6 tone hue-shifted ramp, with violet shadows and warm highlights. Tones blend with 4 × 4 ordered dithering. Edges use selective outlines: the lit side takes the material's own dark tone and the shadow side gets ink. The planet is a lit sphere with seeded biomes, an atmosphere rim and cloud shadows. Hero sprites are 20 × 22 material maps whose shading the renderer computes automatically. The feature graphic shows four forge tiers in a rising trail: bronze, steel, gold, then crystal.

[pixelkit.py](pixelkit.py) and [render-art.py](render-art.py) draw everything on small pixel grids with Pillow, then enlarge it with nearest-neighbour scaling. The logo uses original 7 × 9 bitmap glyphs defined in pixelkit.py, and button text uses an original 3 × 5 font. No external fonts, third-party art, or AI image generation or editing tools were used. Rerun with `python3 play-assets/render-art.py`.

The [Android resource tree](adaptive/res/) has the adaptive icon XML (`ic_launcher` and `ic_launcher_round`), foreground, background and monochrome layers in five densities, and legacy square and round PNGs. The standalone 432 × 432 layers are in [adaptive](adaptive/). The 128-px icon composition sits centred inside the 72dp safe zone of a 216-px grid, which is scaled 2× to 432.

Title screen and prologue assets are in [title/](title/). See `design/06-art-title-soundtrack.md` for how to use them.
