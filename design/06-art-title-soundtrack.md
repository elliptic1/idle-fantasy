# 06 — 16-bit art direction, title screen, prologue and soundtrack

Companion to `05-idle-first-16bit.md`, from the art/listing thread, 2026-12-06. Everything here is original. Do not use franchise names, logos, crystals as branding, monsters, spells, melodies, or sprites. Do not use the word “Final” in any text.

## 1. Visual rules for the 16-bit look

The target is SNES-era richness at the game's native 180 × 320 canvas, scaled up with nearest-neighbour only.

| Rule | How |
| --- | --- |
| Colour depth | Give every material a **5–6 tone hue-shifted ramp**. Shadows lean violet or blue, and highlights lean warm yellow. Never darken by mixing in black. Ramps live in `RAMPS` in `play-assets/pixelkit.py`; reuse them in game code. |
| Shading | Use one light direction everywhere: **from the upper left**. Shade each sprite with a bright edge toward the light and a dark edge away from it (`Grid.render()` does this automatically). |
| Outlines | Use **selective outlines**. The lit side of a sprite gets the material's own darkest tone, and only the shadow side gets ink `#140f26`. Avoid flat black outlines all round; they read as 8-bit. |
| Gradients | Blend skies, water, and large surfaces with **4 × 4 ordered (Bayer) dithering** between neighbouring ramp tones. Don't smooth-blend. |
| Sprite scale | Heroes are **20 × 22** with big heads (chibi). Monsters are 16–32 px, and bosses up to 48 px. Items are 24 px forge sprites. |
| Planet | Draw it as a lit sphere with an atmosphere rim. The party runs along its top, where a light dirt path traces the curve. Biome ramps are in `BIOMES` in `pixelkit.py`: sea, shore, sand, grass, forest, rock, snow, amber. |
| UI windows | Use SNES-menu-style panels: a blue vertical gradient, a bevelled cream/gold frame, and an ink border (`panel()` in `pixelkit.py`, or `title/story-panel-164x46.png`). |
| Text | Use the original 3 × 5 caps pixel font (`SMALL` in `pixelkit.py`) for in-canvas labels. Long text can stay HTML. Use the logo glyphs only for the logo. |

**Gear tiers on screen.** The store art uses these tiers, so the in-game forge should match them in spirit: **bronze** (brown guard, no gem), then **steel** (bronze guard), then **gold** (gold blade, violet guard, ruby), then **crystal** (cyan crystal blade, gold guard, ruby, glowing violet runes, halo). Each tier past bronze adds a halo of its colour. Keep the sprite-forge silhouette changes every five levels.

**Heroes.** These match the in-game jobs and colours. The Warrior has red cloth, red-orange hair and a sword. The Knight wears blue cloth and steel armour with a red plume. The Rogue wears a green hood with a teal scarf and carries a dagger. The Arcanist has a purple hat and robe, lilac hair and a staff with a crystal tip. The sheet is `play-assets/title/party-run-sheet.png`: 2 frames × 4 rows, 22 × 24 cells, rows in the order Warrior, Knight, Rogue, Arcanist. Alternate the frames at about 8 fps.

## 2. Title screen

**Asset:** `play-assets/title-art.png` (180 × 320, the full still without the prompt). `title-art-360x640.png` is the same image at 2×. A mock with the prompt and footer is at `title/title-mock-720x1280.png`.

The layers below are all 180 × 320, with transparent backgrounds except the sky. Stack them in this order to animate:

| Order | File | Notes |
| --- | --- | --- |
| 1 | `title/title-sky-180x320.png` | Night-to-dawn sky with stars and clouds. Optionally twinkle a few stars by swapping one pixel every 0.5 s. |
| 2 | `title/title-sword-180x320.png` | Crystal sword emblem with its halo; the blade points up and the hilt sits at (90, 120). Bob it 1 px up and down every 1.2 s, and run a 1-px glint up the blade every 4 s. |
| 3 | `title/title-planet-180x320.png` | The world; its top is at y ≈ 250. You can also draw the live planet with the game renderer here. |
| 4 | `title/party-run-sheet.png` | Draw the heroes at x = 60, 80, 100, 120, standing on the horizon (feet at about y = 252). Running in place on a slowly spinning world gives the right feel. |
| 5 | `title/logo.png` | Centre it at y = 66. |
| 6 | Tagline “A TINY WORLD. FOUR HEROES.” | Centre it at y = 146 in the 3 × 5 font with an ink outline. It is baked into `title-art.png`. |
| 7 | `title/prompt-tap-to-begin.png` | Centre it at y = 176 and blink it at 1 Hz (0.7 s on, 0.3 s off). |
| 8 | Footer “2026 TBS ENTERPRISES” | Centre it at y = 309. |

A tap anywhere starts the prologue on first launch, or the game afterwards. Start the title music on that first tap, because browsers block audio until the user interacts.

## 3. Prologue (under 60 seconds, skippable)

Six cards at about 7.5 s each, **45 s** in total. The text is in `play-assets/title/intro-story.json` (sentence case, for HTML) and baked into `title/story-card-1…6.png` (caps pixel font, 180 × 320).

1. The world of Orrin is small. Walk far enough and you come home from the other side.
2. For an age, the Starforge at its heart lit every road and warmed every blade.
3. Then the forge-light dimmed. Mist rolled over the far regions, and strange beasts walked out of it.
4. Four friends from Sunpetal Downs set out with a bronze sword, a spear, a knife and a crooked staff.
5. Every battle teaches them something. Every coin can reforge their gear.
6. They will keep walking, even while you rest. Watch over them.

The story maps onto the mechanics. Battles teach, which is experience spent on heroes. Coins reforge gear, which is gold spent on items. The mist hides regions, which are zone gates. The party keeps walking, which is offline progress.

**Behaviour**

- A tap anywhere advances to the next card. A **SKIP ▸** button (`title/button-skip.png`) sits in the top right, 6 px from each edge, and Back also skips.
- Type the text out at about 40 characters per second; a tap finishes the line, and a second tap advances.
- Card dots go under the panel. The `▼` arrow in the panel's bottom-right corner blinks once the line is complete.
- When the player finishes or skips, set `introSeen: true` in the save so the prologue doesn't run on later launches. Settings gets a **Replay prologue** entry.
- Art: use the title layers with the sword dimmed to 40 %, and put the panel at y = 196 − its height. The stills show the layout. Optional per-card touches: dim the stars on card 3, and on card 4 show only the bronze-tier sword.

## 4. Soundtrack direction (original SNES-style, synthesised with WebAudio)

Synthesise everything at runtime. Don't use samples, ripped or commercial tracks, paid libraries, or anything that needs a signup. The melodies below are original sketches written for this game, and the lead can change them freely.

### Sound of the console era, in WebAudio

The SNES sound chip played 8 voices of short, slightly muffled samples through a distinctive echo. You can get close with:

- **Master:** lowpass at about 10 kHz to mimic the muffled 32 kHz output, plus a gentle compressor.
- **Echo bus:** this is the signature sound. Use a `DelayNode` of about 0.24 s with feedback gain 0.30–0.35 and a 2.2 kHz lowpass inside the feedback loop. Send about 25 % of the melody voices to it and none of the bass.
- **Voices** (cap at 8 simultaneous):
  - *Flute/lead:* sine plus a quiet triangle an octave up. Attack 30 ms, release 120 ms, vibrato 5.5 Hz at ±8 cents that starts after 150 ms.
  - *Bell/celesta:* two sines at a 1 : 3.5 ratio with a 0.8 s exponential decay.
  - *Brass stab:* sawtooth into a lowpass whose cutoff sweeps from 300 to 2,400 Hz in 60 ms, then falls back to 900 Hz.
  - *String pad:* three sawtooths detuned by −7, 0 and +7 cents into a 1.8 kHz lowpass, with a 300 ms attack.
  - *Bass:* a 25 % pulse built from a `PeriodicWave`, or a triangle, with a short decay.
  - *Drums:* kick is a sine falling from 150 to 45 Hz over 90 ms. Snare is noise through a 1.5 kHz highpass for 120 ms, plus a 180 Hz triangle blip. Hi-hat is 30 ms of noise through a 7 kHz highpass. Timpani is a sine falling from 110 to 90 Hz over a long decay.
- **Mix:** a music bus at 0.5 and an SFX bus at 0.8, with separate mute toggles saved in the save file. Duck the music by 30 % for 200 ms on the level-up and forge sounds.

### Cues

Notation: e = eighth, q = quarter, h = half, h. = dotted half, w = whole, r = rest.

**Title — “Starforge Dawn”** · 76 BPM · 3/4 · D major · bell lead over a string pad, soft timpani on bar 1 of each phrase.
Chords: D | A/C♯ | G | D/F♯ | Em | D | G A | D
Melody: F♯5 q. E5 e D5 q | A4 h. | B4 q D5 q G5 q | F♯5 h. | E5 q. F♯5 e G5 q | A5 q F♯5 h | E5 q D5 q B4 q | D5 h.
*Don't* use a rising-and-falling harp arpeggio across two octaves. That gesture is strongly tied to a famous franchise's prelude. Keep the title sparse, built on the pad and bell.

**Overworld — “Round the Rim”** · 112 BPM · 4/4 · G mixolydian (F♮) · flute lead, bouncy root-fifth bass in eighths, light snare on 2 and 4.
Chords: G | C G | C | D | G | C G | F D | G
Melody: D5 e G5 e A5 q B5 q A5 e G5 e | E5 q D5 q G4 h | C5 e D5 e E5 q G5 q E5 e D5 e | D5 h. r q | D5 e G5 e A5 q B5 q D6 q | C6 q B5 e A5 e G5 h | A5 e G5 e F5 q D5 q E5 q | G5 w
For variety per region, transpose up a tone in the Amber Dunes, use the string pad and half-time drums in Moonfen, and put the bell in the lead in Rimecrest.

**Battle — “Mist-Beasts”** · 152 BPM · 4/4 · E minor · brass lead, driving octave bass in eighths, kick on 1 and 3, snare on 2 and 4. A two-bar intro of E2/E3 octave eighths.
Chords: Em | D | C | B | Em | G D | Am C | B7
Melody: E5 q. B4 e E5 e F♯5 e G5 q | F♯5 e E5 e D5 q B4 h | C5 q. D5 e E5 q G5 q | F♯5 h. r q | E5 q. B4 e E5 e F♯5 e G5 e A5 e | B5 q A5 e G5 e F♯5 q D5 q | C6 q B5 q A5 q F♯5 q | G5 h F♯5 h
Idle battles are short, so crossfade back to the overworld cue over 400 ms instead of cutting.

**Town / rest sting — “Hearth”** · 90 BPM · 4/4 · F major · bell music box, 4 bars, no loop. Play it on entering a camp or town, or on opening the While-you-were-away summary.
Chords: F | C | B♭ F | F
Melody: A5 q C6 q F5 h | G5 q A5 e G5 e E5 h | F5 q A5 q C6 q D6 q | C6 w

**Short jingles**
- *Level up:* C5 e E5 e G5 e C6 q, bell plus flute, then a sparkle of noise through a 6 kHz bandpass for 300 ms.
- *Region unlocked:* G4 q D5 q G5 h over a string-pad swell. Keep it slow; don't use a fast triplet fanfare, which is another famous franchise's victory signature.
- *Item reforged:* an anvil hit (noise at 1.2 kHz for 40 ms plus 880 Hz and 1,320 Hz sines decaying over 250 ms), then the bell rising E6 to B6.

### Sound effects

| Event | Recipe |
| --- | --- |
| Hit | Noise burst, 40 ms, bandpass sweeping from 1.8 kHz to 600 Hz, plus a 120 Hz thump |
| Spell cast | Three bell notes rising a fifth apart, sent to the echo bus |
| Gold pickup | Pulse wave, two notes a fourth apart (B5 then E6) at 60 ms each |
| XP tick (when the pool grows) | Very quiet sine blip at 1.6 kHz, at most 4 per second |
| Chest open | Low creak (sawtooth 90 Hz into a 400 Hz lowpass, 150 ms), then a gold pickup |
| UI tap | Pulse at 2 kHz, 15 ms |
| Monster defeated | Downward pitch sweep 600 → 150 Hz over 180 ms, with the noise fading out |
| While you were away | The “Hearth” sting |

## 5. Asset index

All of these are in `play-assets/`, regenerated by `python3 play-assets/render-art.py`.

| Path | Size | Use |
| --- | --- | --- |
| `title-art.png` | 180 × 320 | Title still (no prompt) |
| `title-art-360x640.png` | 360 × 640 | Same at 2× |
| `title/title-sky-180x320.png`, `title-sword-180x320.png`, `title-planet-180x320.png` | 180 × 320 | Title layers |
| `title/logo.png` | 118 × 48 | Logo at title scale (glyph step 2) |
| `title/logo-small.png` | 62 × 28 | Logo at glyph step 1, for HUD and loading |
| `title/party-run-sheet.png` | 44 × 96 | 4 heroes × 2 run frames |
| `title/prompt-tap-to-begin.png`, `title/button-skip.png`, `title/story-panel-164x46.png` | small | UI pieces |
| `title/story-card-1…6.png` | 180 × 320 | Prologue stills with baked text |
| `title/intro-story.json` | — | Prologue text and timings |
| `title/title-mock-720x1280.png`, `title/intro-mock-720x1280.png` | 720 × 1280 | Mocks for review |
| `icon-512.png`, `feature-graphic-1024x500.png`, `adaptive/` | — | Store and launcher art |
