# Idle Fantasy Google Play listing

| Field | Value |
| --- | --- |
| App title | Idle Fantasy: Pixel Quest |
| Default language | English (United States), en-US |
| Package | `com.tbse.idlefantasy` |
| Type / category | Game / Role Playing |
| Price | Free |
| Store support email | elliptic1@gmail.com |
| Website | https://elliptic1.github.io/idle-fantasy/ |
| Privacy policy | https://elliptic1.github.io/idle-fantasy/privacy.html |
| Store listing URL | https://play.google.com/store/apps/details?id=com.tbse.idlefantasy |

**Tags to look for in Manage tags** are Idle, Pixelated, Fantasy, Single player, and Offline. Use up to five applicable options that the Console offers. Gear progression and a party of heroes make Role Playing the closest category. [Google Play category and tag guidance](https://support.google.com/googleplay/android-developer/answer/9859673?hl=en)

A public US Play search for “Idle Fantasy” on December 6, 2026 surfaced similar names, including Emberford: Idle Fantasy RPG and Fantasy Idle RPG - Adventure. No exact “Idle Fantasy: Pixel Quest” result surfaced. The title keeps the game name and adds a searchable distinction. [Google Play search](https://play.google.com/store/search?q=Idle%20Fantasy&c=apps&hl=en_US&gl=US)

## Listing files

- [Short description](short.txt)
- [Full description](full.txt)
- [App icon](icon-512.png) · 512 × 512, RGBA PNG, full bleed
- [Feature graphic](feature-graphic-1024x500.png) · 1024 × 500, RGB PNG
- [Icon comparisons](../icon-options/contact-sheet.png) · all three variants at small sizes with a circular mask
- Phone and tablet screenshots come from the release build.

## Artwork and launcher assets

**Sword Forward** is the store icon. Its bright diagonal crystal and gold crossguard remain visible at 48 px. Four silhouetted runners sit against the dawn rim, where they separate clearly at 96 px. Planet Forward gives the world more emphasis and Party Forward uses four full-color sprites.

[The renderer](render-art.py) constructs the artwork on pixel grids from shapes, palettes, a seeded landscape, and hand-specified hero sprites. The icon sword follows the reference forge’s diagonal construction, with an elemental crystal blade, wing guard, wrapped grip, central gem, and glow. The feature graphic uses four actual reference-forge swords from the same seed at levels 1, 25, 50, and 500. The logo letterforms are original bitmap glyphs defined in the renderer. No external font is used in the artwork. No AI image-generation or image-editing tool was used.

The [Android resource tree](adaptive/res/) includes the adaptive icon XML, five density buckets for the foreground, background and monochrome layers, and legacy launcher PNGs. The standalone layers in [adaptive](adaptive/) are 432 × 432.
