# Idle Fantasy — music design (1.1 "themes")

Every area of the world now has its own theme: 23 pieces in all, composed by hand in code and synthesized at runtime with Web Audio. There are no audio files, and the APK grows by only a few tens of KB of JavaScript. Each theme uses a deliberate mode and key, real harmonic devices and a form long enough that it doesn't feel like a loop. Each one also quotes the **heroes' leitmotif** in a different transformation.

## The heroes' leitmotif

```
C major, 4/4, eighth = 1 unit           (scale degrees)
| C q  G q  F e E e  F q | G q.  A e  G q  rest q |
  1    5    4   3    4     5     6    5
```

A rising perfect fifth (the call to adventure) opens it. A turning figure then leans back toward the fifth, and it ends on a hopeful 6-5 upper-neighbour sigh. `src/music/leitmotif.ts` stores it as scale steps and rhythm, and `hero(opts)` derives each transformation:

- **inversion** (`invert`), **retrograde** (`retro`);
- **augmentation/diminution** (`unit`);
- **re-barring** into other meters (`rhythm`);
- **sequence** (`start`);
- **fragmentation** (`take`);
- **chromatic alteration** (`chroma`, e.g. the tritone Dread version);
- **mode change**, which happens for free: the steps are read in each theme's mode, so the same tune turns Lydian, Dorian, Phrygian-dominant, whole-tone and so on.

Each theme section below says how the motif appears.

## Themes at a glance

| Theme | Where it plays | Keys (sections, in order) | Meter, tempo, loop |
| --- | --- | --- | --- |
| Idle Fantasy (Title) | Title screen | D ionian → B harmonicMinor → E ionian | 4/4, 84 bpm/quarter, ~114 s loop |
| Before the Mist (Prologue) | Intro / prologue | A aeolian → C ionian | 4/4, 66 bpm/quarter, ~116 s loop |
| Campfire (Rest) | "While you were away" camp | G ionian → C ionian | 3/4, 72 bpm/quarter, ~90 s loop |
| Sunpetal Downs (Grassland) | Grassland biome (Sunpetal-like) | F lydian → D dorian → F ionian → G lydian | 4/4, 112 bpm/quarter, ~124 s loop |
| Briarwood (Forest) | Forest biome (Briarwood-like) | D dorian → G ionian → E dorian | 3/4, 96 bpm/quarter, ~113 s loop |
| Amber Dunes (Desert) | Desert biome (Amber Dunes-like) | E phrygianDominant → A harmonicMinor → F# phrygianDominant | 7/8 (2+2+3), 220 bpm/eighth, ~107 s loop |
| Moonfen (Swamp) | Swamp/fen biome (Moonfen-like) | G mixolydian → C dorian → A mixolydian | 4/4, swing, 80 bpm/quarter, ~168 s loop |
| Rimecrest (Snowfields) | Snow biome (Rimecrest-like) | E aeolian → G ionian → F# aeolian | 3/4, 88 bpm/quarter, ~139 s loop |
| Ember Ruins (Volcanic) | Volcanic/ash biome (Ember Ruins-like) | C harmonicMinor → Eb ionian → D harmonicMinor | 4/4, 132 bpm/quarter, ~109 s loop |
| Glasscoral Shoals (Coast) | Coast/shoals biome (Glasscoral-like) | A ionian → F ionian → B ionian | 8/8 (3+3+2), 216 bpm/eighth, ~129 s loop |
| Skyspire Steppe | Highland steppe biome (Skyspire-like) | D lydianDominant → A dorian → E lydianDominant | 5/4 (3+2), 120 bpm/quarter, ~145 s loop |
| Starfall Crater | Starfall crater biome | Ab ionian → E lydian → C ionian | 4/4, 70 bpm/quarter, ~165 s loop |
| The Veilward Rim | Veil-like lands near the antipode | B aeolian → D ionian → B phrygian | 3/4, 72 bpm/quarter, ~140 s loop |
| Dread Zone | Dread zones on land | C# locrian → C# octatonic → G locrian | 7/8 (3+2+2), 180 bpm/eighth, ~112 s loop |
| The Maelstrom | Maelstrom waters (Dread at sea) | Bb wholeTone → Bb octatonic → Bb phrygian | 6/8, 192 bpm/eighth, ~105 s loop |
| Open Sea | Sailing / ocean regions | D mixolydian → G ionian → B aeolian → E mixolydian | 6/8, 228 bpm/eighth, ~101 s loop |
| Town Square | Towns | Bb ionian → F ionian → G dorian → C ionian | 4/4, swing, 108 bpm/quarter, ~124 s loop |
| Harbour Town | Ports | C ionian → F ionian → C mixolydian → D ionian | 4/4, 104 bpm/quarter, ~129 s loop |
| Below the Waystones (Dungeon) | Dungeon delves | D aeolian → D phrygian | 4/4, 72 bpm/quarter, ~133 s loop |
| Steel and Courage (Battle) | Fights in dungeons, towns and the Dread (lands use their own battle version) | E dorian → G harmonicMinor → F# dorian | 4/4, 152 bpm/quarter, ~69 s loop |
| Leviathan Waters (Sea Battle) | Fights in the Maelstrom (the open sea uses the ocean's battle version) | G dorian → C dorian → A dorian | 6/8, 300 bpm/eighth, ~62 s loop |
| The Guardian Wakes (Boss) | Guardian (boss) fights | F harmonicMinor → Bb harmonicMinor → G harmonicMinor | 8/8 (3+3+2), 280 bpm/eighth, ~82 s loop |
| The Deep One Rises (Sea Guardian) | Ocean guardians (great sea monsters) | C# phrygian → A ionian | 12/8, 252 bpm/eighth, ~114 s loop |
| Over the Clouds (Airship) | Flying the airship | Eb lydian → G ionian → Eb ionian → F lydian | 4/4, 138 bpm/quarter, ~101 s loop |

## Day, night and battle: one tune, three moods

Every land (the ten biomes) and the open sea has one tune that you hear three ways:

- **Day** is the theme as written above: bright, at its normal walking pace.
- **Night** is the same melody and the same chord progression, slower (about 75% of the pace) and
  one shade darker. The melody drops an octave onto soft instruments (flute or ocarina, warm pads, a
  sub bass, harp and celesta instead of bright chip leads). The drums turn into brushes: a rim click,
  a shaker, one soft kick a bar. There's more reverb, and half the arpeggio notes rest.
- **Battle** is the same melody again, about 40% faster, with a fighting pulse: an eighth-note bass
  with a run into each new chord, short brass stabs on the strong beats, hats in every gap of the
  groove and a drum fill at the end of every section. Slow lands still fight at 132 beats a minute or
  more, so Starfall, the Veilward Rim and Moonfen speed up more than the others.

**How "darker" works.** Each mode is a set of seven notes. Lowering one of them by a half step gives
the next darker mode with the same home note. At night every section moves one step down this
ladder; in battle a land keeps its mode or tightens it:

| Day mode | Night | Battle |
| --- | --- | --- |
| Lydian (raised 4th, floating) | Ionian (plain major) | Ionian |
| Lydian dominant (Skyspire) | Mixolydian | Mixolydian |
| Ionian (major) | Mixolydian (flat 7th, folk-like) | Ionian |
| Mixolydian | Dorian (minor, with a hopeful 6th) | Mixolydian |
| Dorian | Aeolian (natural minor) | Dorian |
| Aeolian | Phrygian (flat 2nd, the darkest we use) | Harmonic minor (a major V that pulls home) |
| Harmonic minor (Ember Ruins) | Aeolian (softer, no leading tone) | Harmonic minor |
| Phrygian dominant (Amber Dunes) | Phrygian | Phrygian dominant |

When the mode changes, melody notes move with the mode, and that's what makes the night version
sound like the same tune in a different light. Chords that belonged to the old mode turn into the new
mode's chords on the same step (Sunpetal's bright I–II–vi becomes I–ii–vi at night). Borrowed and
passing chords keep their exact notes. Sections in a pentatonic or symmetric scale stay as they are.

**Hand corrections** (`OVERRIDES` in `src/music/variants.ts`):

- The sea fights to a shanty: the accordion keeps the ocean tune in battle, with brass on the swapped repeats.
- Ember Ruins at night uses strings rather than a flute, so the glow stays warm.
- Starfall at night puts its v7 in first inversion so the pad doesn't move in parallel fifths.

Soft leads (Starfall's choir, Rimecrest's glass, Briarwood's flute) stay as they are at night; only bright ones change.

**When each version plays.** The world reports how dark it is (0 = day, 1 = deep night). The night
version takes over once it's past 0.6 and hands back to day below 0.35, so dusk and dawn never flicker
between them. Day and night crossfade over about 2.5 s from the next bar line, and the new version
picks up at the same bar of the tune. An ordinary or elite fight plays the battle version of the land
you're in; at sea it's the ocean's. Guardians keep their own themes. Dungeons, towns and the Dread keep
the shared battle themes because they have no land tune. The other two versions of a land compile a
moment after its tune starts, so the first fight or nightfall never waits.

## The lands: a walking theme per band of the world (Todd 2026-12-17)

The world is one great continent and a scatter of islands, so its "continents" for music are bands of
monster level from home (Lv 1) to the far side (Lv 60), each with its own walking theme, darker the
farther out (`bigworld/music-context.ts` `landFor`):

| Land | Levels | Key and mode | Feel |
|---|---|---|---|
| The Homeward Road (`homeland`) | 1-10 | A Ionian, 4/4 | warm, unhurried |
| The Wildmarch (`wildmarch`) | 11-20 | C Mixolydian, 6/8 jig | bold, rustic (flat 7th) |
| The Old Kingdoms (`oldkingdoms`) | 21-32 | A Dorian, 4/4 | noble, wistful (major IV) |
| The Fallen Reaches (`fallen`) | 33-44 | F Aeolian, 4/4 | somber, vast |
| The Strange Lands (`strange`) | 45-54 | F# Phrygian, 5/4 | uncanny (flat 2nd) |
| The Last Dark (`lastdark`) | 55-60 | G Locrian, 4/4 | ominous (diminished tonic) |
| The Sunlit Isles (`isles`) | any island short of the Last Dark | D Lydian, 6/8 | bright (raised 4th) |

Out walking, the land's theme and the biome's theme take turns, one whole loop each (`Director`
`countTurn`; fights, towns and rain pause the count). A new land announces itself with its own theme
first. The Last Dark plays only its own theme. Each land theme has night and battle versions like
every region theme. Islands are told apart with the sea grid (`ports.ts` `landOf`), counted once the
grid exists (the first sea trip builds it).

## Per-theme notes

### Title — "Idle Fantasy"
- **Key/mode:** D major (Ionian) with the Lydian II chord (E major) as a colour. B section in B harmonic minor; final lift to E major.
- **Tempo/meter:** 84 bpm, 4/4.
- **Form:** Intro (4) · A (8) · A′ (thirds counter-line, lead swapped to brass) · B (8, B minor) · A″ up a whole tone with dominant preparation, lead an octave up and ornamented · Coda (4, in E). 40 bars, about 114 s.
- **Progressions:**
  - Intro: I – **II** (Lydian, borrowed) – IV – V over a D pedal (pedal point).
  - A: I – vi7 – IV – **V/V** V – iii – vi – ii7 V7 – I.
  - B (B harmonic minor): i – VI V – iv – V7 – VI – III – iv V – **V7 of E** (dominant prep).
  - Coda: IV – **II** – V7 – vi (**deceptive cadence**, leading back to the D pedal).
- **Modulations:** D → B minor by pivot chord (vi = i). B minor → E major by dominant preparation, the **whole-tone lift**. The loop returns from the coda's C# minor to the D intro.
- **Leitmotif:** the original. The intro has it augmented in half notes over a tonic pedal. In A it is the tune, then sequenced up a third. B plays its **inversion** starting on the 5th of B harmonic minor, which turns the hero tune into a minor lament that reaches the raised 7th (A#). B's counter-line is a **canon** at the octave below, half a bar behind.
- **Instrumentation:** 25% pulse lead (swaps to detuned brass), flute counter-line, string pad, triangle bass, harp arpeggio, timpani in the intro, kit. Layer 1 adds 8th-note hats.

### Prologue: "Before the Mist"
- **Key/mode:** A minor (Aeolian, harmonic-minor V); B section in C major.
- **Tempo/meter:** 66 bpm, 4/4. Loop of 32 bars, ≈116 s.
- **Form:** S (4) – T (4) – A (8) – B (8) – A′ (orn, thirds).
- **Progressions:**
  - S: i – VI – iv – **V** (borrowed major V, harmonic minor).
  - T: i – iv – VI – **V**.
  - A: i – VI – iv ii° – **V** – III – VII – iv **V7** – i.
  - B (C major): I – V I – vi ii – iii – V – ii – IV **bVII** (borrowed) – **V/vi** (secondary dominant, E major).
- **Modulation:** pivot chord into the relative major (A minor III = C major I). B's V/vi (E major) becomes V of A minor on the return.
- **Leitmotif:** fragmentation. S has only the rising fifth (2 notes), then the same on iv. T has the first 3 notes, then 3 notes from the 3rd degree, landing on the leading tone G#. A has the whole motif in A minor, then a sequence from the 3rd. B has the whole motif in C major, then from the 5th.
- **Instrumentation:** flute lead (ocarina alt), glass FM arpeggio, pulse-12 counter (guide tones, then a canon at the octave a beat later in B), warm saw pad, sine sub-bass, a soft kick.
- **Danger layers:** L1 brings sparse hats. L2 is a saw drone on the tonic (on the 5th in B).

### Camp: "Campfire" (the "while you were away" rest)
- **Key/mode:** G major; B section in C major.
- **Tempo/meter:** 72 bpm, 3/4. Loop of 36 bars, 90 s.
- **Form:** A (8) – A′ (thirds, swap to ocarina) – B (8) – A″ (prep, orn) – Coda C (4).
- **Progressions:**
  - A: I – IV – vi – V – IV – I – IV **iv** (borrowed minor iv) – I. Plagal cadence.
  - B (C major): I – ii – vi – I – I – IV – V7 – I. Its last chord becomes **D7 = V7 of G** (dominant preparation into A″).
  - C: I – **bVI** (borrowed) – IV **iv** – I. Plagal again.
- **Modulation:** to the subdominant key, C major. G's I becomes C's V, so the change is heard as a pivot. The return goes through a secondary dominant (D7).
- **Leitmotif:** augmented and re-barred into four 3/4 bars (rhythm 4-2 | 1-1-4 | 5-1 | 6 in eighths). In B it is inverted and augmented, starting on the 5th.
- **Instrumentation:** flute lead (ocarina alt), celesta counter (guide tones / parallel thirds), harp arpeggio, warm pad, sine sub-bass. There are no drums at rest.
- **Danger layers:** L1 is a soft shaker. L2 is a glass "stars" shimmer on the 5th / tonic.

### Grassland — Sunpetal Downs
- **Key/mode:** F Lydian (raised 4th, B natural). B section in D Dorian; C in F major/minor mixture; final lift to G Lydian.
- **Tempo/meter:** 112 bpm, 4/4 walking tempo.
- **Form:** Intro vamp (2) · A · A (thirds) · B · A (ornamented, canon) · C · B (lead swapped to ocarina) · A up a whole tone with dominant preparation, an octave higher. 58 bars, about 124 s. The six A/B repeats all differ.
- **Progressions:**
  - Intro vamp: I – II, the Lydian colour chord.
  - A: I – II – vi – II V – vi iii – I – II V7 – I. Here II (G major) works as **V/V** in a II–V–I.
  - B (D Dorian): i – IV (the Dorian major IV) – i – IV – III bVII – IV – i v – **bVII7** (= V7 of F, the pivot back).
  - C (F major, **modal mixture**): I – **iv** – **bVImaj7** – **bVII** – **bVII bVI** – **iv7** – ii V – **V/V** V7. The melody borrows b3 and b6 from F minor.
- **Modulations:** F Lydian → D Dorian by pivot (vi = i). Back to F by its own dominant (bVII7 of D). C turns from Lydian to Ionian/minor (modal mixture on the same tonic). The final A is lifted a whole tone with prepared V7 of G.
- **Leitmotif:** the original rhythm, read in Lydian, so the turning figure lands on the raised 4th (B natural) and the hero tune itself sparkles. A sequences it up a 4th. In B it appears in **retrograde** (Dorian 6th audible), in call-and-response with the flute. In C it is **augmented** (half notes) with borrowed b3.
- **Instrumentation:** 25% pulse lead / ocarina, flute counter-line (guide tones; thirds, canon or sixths by repeat), pulse pad, triangle bass, 12.5% pulse arpeggio, kit. Layer 1 adds 8th hats and a shaker. Layer 2 adds a marimba ostinato on 1–5.

### Briarwood (forest)
- **Key/mode:** D Dorian (the raised 6th, B natural, colours both tune and IV chord). B section in G major.
- **Tempo/meter:** 96 bpm, 3/4 waltz.
- **Form (60 bars, ~112 s):** intro(4) A A:canon B A:thirds,orn C B:swap A:up2,prep,oct.
- **Progressions:** intro i–IV–i–IV over a D pedal and drone. A: i | IV | v | IV i | IV | i | VII **V** | i, where V (A major) is *borrowed* from D harmonic minor. B (G): I | V7 | I | vi IV V | ii | **V/V** (secondary dominant) | V7 | I. C: i | **bVImaj7** (borrowed from Aeolian) | IV7 | IV7 | **bVI** | VII | **V** | i, all over a D pedal point.
- **Modulations:** A→B is a pivot-chord move: G major is IV in D Dorian and I in G. B→A returns by common root (D7→Dm). The final A is lifted a whole tone to E Dorian, with dominant preparation (B7).
- **Leitmotif:** re-barred as a three-bar 3/4 phrase (2-2-1-1 | 2-3-1 | 6). A:canon sets the reed in canon at the octave, one bar behind. B inverts it from the 5th (D G A B A G F# G). In C the first five notes are augmented over the D pedal.
- **Instrumentation:** flute lead (ocarina on swap), reed counter/canon, warm saw pad, harp arpeggios, triangle bass, saw drone, kick plus rim, tom fills.
- **Danger layers:** layer 1 adds a shaker line; layer 2 adds a low marimba ostinato (1–5–8).

### Amber Dunes (desert)
- **Key/mode:** E Phrygian dominant (E F G# A B C D: b2 plus the F–G# augmented second). B section in A harmonic minor.
- **Tempo/meter:** 7/8 grouped 2+2+3, eighth = 220, sixteenth grid.
- **Form (56 bars, ~107 s):** C(4, drone vamp) A A:orn,thirds B A:swap C B:canon A:up2,prep,oct.
- **Progressions:** C: I–II–I–II (II = F major, the Phrygian "bII" that is diatonic here). A: I | II I | I7 | iv | I | iv | II vii | I. B (A harmonic minor): i | iv V | V7 | i | VI | ii° | V7 | V.
- **Modulations:** A→B recentres on the iv. A harmonic minor uses the same pitches, so the move is a tonal shift with iv acting as the pivot. B ends on its V (E major), which is the desert's own tonic: a dominant-as-tonic return. The final A is lifted to F# Phrygian dominant with dominant preparation.
- **Leitmotif:** diminished to sixteenths and fitted into one 7/8 bar (2-2-1-1-2-2-1-3). It is then sequenced up a third over I7, inverted from the 5th, and restated in A harmonic minor in B. The answers stress F–G# (the augmented 2nd) and the b2→1 sigh.
- **Instrumentation:** reed lead (koto on swap), plucked counter, koto arpeggio ostinato, warm pad, triangle bass, saw drone on E (on E as the 5th of A in B), hand-drum kit (kick, rim, toms).
- **Danger layers:** layer 1 adds shaker/tambourine sixteenths; layer 2 adds a low 1–b2–1 triangle ostinato.

### Moonfen (swamp)
- **Key/mode:** G Mixolydian with blue-note b3 (Bb) inflections. B section in C Dorian.
- **Tempo/meter:** 80 bpm, 4/4, swung eighths (0.25).
- **Form (56 bars, ~168 s):** C(4) A A:orn,thirds B A:swap,halfdrums C B:canon A:up2,prep,oct.
- **Progressions:** C: I | **bVI** | **iv** | **V7** (all borrowed). A (blues-shaped): I7 | **IV7** | I7 | I7 | IV7 | **iv** | I7 | **bVI V7**. IV7's Bb, iv's Eb, bVI (Eb) and the major V7 are all modal mixture. B (C Dorian): i7 | IV7 | i7 | IV7 | VII | IV | v | **II7**. II7 = D7 = V7 of G, a secondary-dominant return.
- **Modulations:** A→B is a pivot chord: iv in G (Cm) is i in C Dorian. B→A goes through II7 as the dominant of G. The final A is lifted to A Mixolydian with dominant preparation.
- **Leitmotif:** retrograde, with its 3rd flattened to a blue b3 (D E D C Bb C D G). Head fragments come back over iv. B inverts it, cuts it to five notes and lets the counter-line answer (call and response).
- **Instrumentation:** reed lead (ocarina on swap), flute counter, warm pad, walking triangle bass, a quiet marimba chromatic ostinato (1–#1–2–#1) creeping underneath, saw drone, brushed-style kit.
- **Danger layers:** layer 1 adds a swung shaker; layer 2 adds an e-piano blue-note (b3) jab at the end of each bar.

### Rimecrest (snow)
- **Key/mode:** E Aeolian. B section in G major (the relative major).
- **Tempo/meter:** 88 bpm, 3/4.
- **Form (68 bars, ~139 s):** intro(4) A A:canon B A:sixths,orn C B:swap A:up2,prep,oct C:up2.
- **Progressions:** intro i–VI over an E pedal. A: i | iv | ii° | **V** i | III | VI | i | **V** (V = B major, the harmonic-minor dominant). B (G): IVmaj7 | V7 | I | vi | ii | **V/V** | V7 | I. C, over an E pedal point: i | iv | V | VI | i | iv | V7 | **I** (a Picardy third: E major, borrowed).
- **Modulations:** A ends on V. B enters on Cmaj7, which is heard first as a deceptive VI in E minor and then as IV in G: a pivot-chord modulation. B→A is a common-chord return (G = III). The final A is lifted to F# minor with dominant preparation, and C follows up a tone to end on F# major.
- **Leitmotif:** inverted ("mirrored like ice") and re-barred in 3/4: E A B C B A G A. B gives the original contour in G major over the IVmaj7 pivot. C augments the first four notes of the inversion to one per bar over the pedal, ending on the Picardy G#.
- **Instrumentation:** FM glass lead (flute on swap), flute counter/canon, choir pad, celesta arpeggios, sine sub-bass, chimes, timpani fills.
- **Danger layers:** layer 1 adds sleigh-bell tambourine eighths; layer 2 adds a low string ostinato.

### Ember Ruins (volcanic)
- **Key/mode:** C harmonic minor. B section in Eb major.
- **Tempo/meter:** 132 bpm, 4/4. 3+3+2 tresillo stabs; C has a 3+3+3+3+3+1 stab pattern that crosses the barline (a hemiola over 4/4).
- **Form (60 bars, ~109 s):** intro(4) A A:thirds,swap B A:orn,canon C B:oct,swap A:up2,prep,oct.
- **Progressions:** intro i–i–VI–V over a C pedal (octave pedal bass). A: i | VI | iv | V | i | VI | **N6** (Neapolitan sixth, Db/F) | V7. B (Eb): IV | V | vi | **V/V** V | iii | I | ii7 V7 | I. C: i | **N6** | **Ger6** (German augmented sixth Ab–C–Eb–F#) | V | i | VI | **It6** | V.
- **Modulations:** A→B is a pivot chord: VI in C minor (Ab) is IV in Eb. B→A returns to the relative minor by common chord (Eb = III). The final A is lifted to D minor with dominant preparation.
- **Leitmotif:** split into brass-stab fragments. First the rising 5th (C–G), then the 5th inverted as a falling 4th (Ab–Eb), then F–C, then the turn figure over V. The full motif appears only in Eb major (B), as a heroic glimpse through the smoke. In C its rising 5th is spread in augmentation through the 4–#4–5 cadence (F–F#–G over N6–Ger6–V).
- **Instrumentation:** saw brass lead (pulse on swap), brass stab pad, string counter (guide tones), octave-jumping triangle bass ostinato, timpani, kit with tom fills.
- **Danger layers:** layer 1 adds hi-hat eighths; layer 2 adds a pulsing square-bass pedal.

### Glasscoral Shoals (coast)
- **Key/mode:** A major with a Mixolydian bVII (G major) colour. B section in F major.
- **Tempo/meter:** 8/8 grouped 3+3+2 (calypso), eighth = 216, sixteenth grid.
- **Form (58 bars, ~129 s):** intro(2) A A:thirds B A:orn,swap C B:canon A:up2,prep,oct C:up2.
- **Progressions:** A: I | IV V I | iii | **bVII** IV V | IV | vi V | **V/V** V7 | I. B (F): Imaj7 | IV V I | IV I | ii V7 | I | **bVI** | **bVII** | **III** (bVI and bVII are borrowed from F minor; III, A major, is a chromatic mediant). C: I | I | **bVII** | IV (Mixolydian vamp).
- **Modulations:** A→B is a chromatic-mediant jump down a major third, A major → F major, with common tone A. B returns the same way: III of F (A major) simply becomes the new tonic. The final A is lifted to B major with dominant preparation.
- **Leitmotif:** diminished into one bar of sixteenths in A, sequenced up a third over iii, and inverted from the octave. In F it starts on the common tone A. C plays it at normal (eighth-note) speed over the Mixolydian vamp.
- **Instrumentation:** 12.5% pulse lead (FM glass on swap), flute counter, marimba arpeggios, soft pulse pad, triangle bass, calypso kit (kick, rim, clap), tom fills.
- **Danger layers:** layer 1 adds shaker/tambourine in 3+3+2; layer 2 adds a high celesta sparkle ostinato.

### Skyspire Steppe
- **Key/mode:** D Lydian dominant (D E F# G# A B C: Lydian #4 plus Mixolydian b7; 4th mode of A melodic minor). B section in A Dorian.
- **Tempo/meter:** 120 bpm, 5/4 grouped 3+2.
- **Form (58 bars, ~145 s):** intro(2) A A:thirds B A:orn,swap C B:canon A:up2,prep,oct C:up2.
- **Progressions:** A: I | I6 | I7 | II | v | II | **VII** | I7. II (E major) is the Lydian "V/V" colour; VII (C major, with G natural) is *borrowed* and makes a backdoor VII→I. B (A Dorian): i | IV | i | IV | VII | IV | i | **V7/IV** (secondary dominant A7→D). C: I7 | II | VII | I.
- **Modulations:** A→B is a pivot chord: v in D (A minor) is i in A Dorian. B returns through V7/IV, the secondary dominant of D (IV in A). The final A is lifted to E Lydian dominant with dominant preparation.
- **Leitmotif:** re-barred in 5/4 (3-2-1-1-3 | 3-1-6), so the turn lands on the #4 (G#). In B it is **augmented** (doubled values) in low brass under the open-fifth plucked ostinato while the lead holds long tones above. C inverts it from the octave.
- **Instrumentation:** ocarina lead (pulse on swap), flute counter, string pad, plucked open-fifth ostinato (1–5–8–5…), low brass for the augmented motif, saw drone on D, kit with a filtered-noise wind gust every four bars.
- **Danger layers:** layer 1 adds hi-hats in 3+2; layer 2 adds a square-bass root–fifth pulse.

### Starfall Crater (`crater`)
- **Key/mode:** Ab major (Ionian). B is in E Lydian (written as Fb, bVI); C is in C Ionian.
- **Tempo/meter:** 70 bpm, 4/4. Loop: 48 bars, about 165 s.
- **Form:** A B C A[canon] B[swap,orn] C[thirds]. The keys travel the major-third cycle Ab → E → C → Ab.
- **Progressions:**
  - A (Ab): I | IV | V | **bVImaj7** (borrowed, chromatic mediant) | vi | V7 | **iv** (borrowed) V7 | I
  - B (E Lydian): Imaj7 | vi | vii | V | vi | iii | II (the Lydian II, V/V colour) | **bVI** (C major, chromatic mediant)
  - C (C): I | iii | **I+** (augmented, whole-tone) | IV | **iv** | **bVI** | **bVII** | **bIII7** (= V7 of Ab)
- **Modulations:**
  - Ab → E: chromatic mediant through bVImaj7 (Fb/E). The common tone Ab = G# becomes the 3rd of E.
  - E → C: chromatic mediant bVI, common tone E.
  - C → Ab: pivot chord bVI(C) = I(Ab), then bIII7 acts as V7 of Ab.
- **Leitmotif:**
  - A: augmentation at half speed as a choir chorale.
  - B: the augmented motif sequenced up a third, in Lydian.
  - C: the original rhythm, followed by a whole-tone run (C D E F# G# A# C) over I+.
- **Instruments:** choir lead (alt: FM glass), glass counter (guide tones / sixths), warm saw pad, sub bass, celesta arpeggios, timpani, chimes, wind and a gong.
- **Danger layers:** L1 soft hats; L2 a quiet pulse-wave ostinato.

### The Veilward Rim (`veil`)
- **Key/mode:** B Aeolian with Phrygian b2 colour. B is in D major; C is in B Phrygian.
- **Tempo/meter:** 72 bpm, 3/4. Loop: 56 bars, 140 s.
- **Form:** A B A[canon] C A[orn,thirds] B[swap] C[sixths].
- **Progressions:**
  - A: i | iv | v | **bII** (Neapolitan/Phrygian, borrowed) | VImaj7 | VII | **bII** v | i. The bII → i is a Phrygian-flavoured cadence.
  - B (D): I | vi | ii | IV | **iv** | **bVI** (both borrowed by modal mixture) | IV | **V7/vi** (secondary, F#7 leading back to Bm)
  - C (B Phrygian): i | iv | II | i | VI | II | vii | i, over a tonic drone
- **Modulations:**
  - Bm → D: relative major, with pivot VI(Bm) = IV(D).
  - D → Bm: through V7/vi.
  - Aeolian → Phrygian: a parallel-mode shift on the same tonic.
- **Leitmotif:** inverted (the rising 5th becomes a falling 4th) and re-barred in 3/4.
  - A: fragmented, with a 3-note head sequenced up a step and a b2 sigh.
  - B: the original-direction head (1–5–4) as one-bar sequences.
  - C: inverted again over a drone. The canon variation shadows it an octave lower, a bar behind.
- **Instruments:** flute lead (alt: ocarina), glass counter, warm pad, sub bass, harp arpeggios, a saw drone, timpani, wind and chimes.
- **Danger layers:** L1 light kick and hats; L2 a pulse ostinato.

### Dread Zone (`dread`)
- **Key/mode:** C# Locrian. B is the C# octatonic (half-whole); C is in G Locrian, a tritone away.
- **Tempo/meter:** 7/8 grouped 3+2+2, eighth = 180. Loop: 48 bars, 112 s.
- **Form:** A B C A[canon] B[swap,orn] C[thirds].
- **Progressions:**
  - A: i° | II | i° | V | iv | II | V | i°, over a **tritone pedal** (C# bass, G drone). V (G major) sits a tritone from the tonic.
  - B (octatonic; numerals measured against C# Aeolian): **I | bV | III | #VI** (major triads a minor third apart, all in one octatonic collection) | bV | I | bV | i°
  - C (G Locrian): i° | i° | II | II | iv | V | V | i°, over an ostinato bass
- **Modulations:**
  - Locrian → octatonic: change of collection over the same tonic.
  - C# → G: tritone transposition. The drone G becomes the new tonic, a common-tone pivot.
- **Leitmotif:** re-barred into 7/8 (3+2,1,1 | 3+2+2).
  - A: in Locrian the rising perfect fifth becomes a tritone on its own. The motif appears once, and the choir answers with its inversion.
  - B: in octatonic degrees, sequenced up a minor third and then inverted.
  - C: the head interval (tritone) is isolated as a lonely call and answered low.
- **Instruments:** reed lead (alt: organ), choir counter, warm pad, FM bass, saw drone, gong, timpani, rim and toms in the fills.
- **Danger layers:** L1 kick/snare/hat in 7/8; L2 pulse stabs on b2.

### The Maelstrom (`maelstrom`)
- **Key/mode:** Bb whole-tone. B is the Bb octatonic; C is in Bb Phrygian ("eye of the storm").
- **Tempo/meter:** 6/8 (3+3), eighth = 192. Loop: 56 bars, 105 s.
- **Form:** A B A[oct] C B[canon,orn] C[swap] A[thirds,orn].
- **Progressions:**
  - A (whole-tone): **I+ | II+** | II+ | II+ | I+ | I+ | **VII+** | I+. Only augmented triads, so the harmony is static and floating.
  - B (octatonic, numerals vs Bb Aeolian): **I | #IV | III | #VI** (minor-third cycle Bb–E–Db–G) | I | III | #IV | I
  - C (Phrygian): i | vii | **II** (Cb major, Neapolitan) | vii | VI | II | II | i (Phrygian cadence)
- **Modulations:** whole-tone → octatonic → Phrygian, each a change of collection over a constant Bb tonic.
- **Leitmotif:** in 6/8 compound rhythm.
  - A: in whole-tone degrees, so the fifth becomes an augmented fifth. Sequenced up a step, then inverted.
  - B: octatonic, sequenced up a minor third and inverted, then a 3-note head augmented.
  - C: inverted in Phrygian, then from the 5th degree.
- **Instruments:** string lead (alt: reed), choir counter, warm pad, FM bass, swirling 16th-note harp arpeggios, wind, and tom rolls in the fills.
- **Danger layers:** L1 rolling toms; L2 a low brass pedal.

### Open Sea (`ocean`)
- **Key/mode:** D Mixolydian. B is in G major, C in B Aeolian, and the last A is lifted to E Mixolydian.
- **Tempo/meter:** 6/8 (3+3), eighth = 228 (dotted quarter = 76): a sea shanty. Loop: 64 bars, about 101 s.
- **Form:** A A[thirds,swap] B A[orn] C A[up2,prep,oct] B[canon] C[sixths].
- **Progressions:**
  - A: I | IV | ii | **VII I** (Mixolydian bVII–I cadence) | I7 | VII | IV **V** (borrowed major V) | I
  - B (G): I | IV | **V/vi** (secondary, E major) | vi | I | V | IV ii | V7 (D7 = I7 of D, the way home)
  - C (Bm): i | VI | III | III | i | iv | V | **I** (Picardy third, borrowed)
- **Modulations:**
  - D → G: common chord (D = I in D = V in G).
  - Bm: relative minor of the D-major family, reached by chromatic-mediant colour from G.
  - Final lift: up a whole tone to E Mixolydian, prepared by its V7 (B7), which replaces C's last chord.
- **Leitmotif:** re-barred in compound 6/8 as the shanty "call", answered by the flute (call and response).
  - A: sequenced up a third, which puts the b7 (C natural) in the tune.
  - B: inverted as the chorus in G.
  - C: the inverted head as a lonely verse.
- **Instruments:** accordion lead (alt: reed), flute response, after-beat accordion chords (oom-pah), triangle bass, harp arpeggios, kick/snare/hat shanty kit and tambourine.
- **Danger layers:** L1 tambourine; L2 high pulse "spray".

### Town Square (`town`)
- **Key/mode:** Bb major. B is in F major (the dominant); C is in G Dorian (the relative minor).
- **Tempo/meter:** 108 bpm, 4/4 on a 16th grid, light swing (0.2). Loop: 56 bars, about 124 s.
- **Form:** seven-part rondo A B A[thirds] C A[orn,swap] B[canon] A[up2,prep,oct].
- **Progressions:**
  - A: I | vi | **V7/ii** (D7) | ii | I | IV **V7/V** (C7) | ii V7 | I
  - B (F): I | V7 I | ii | **V/V** (G major) | IV V | ii V | ii7 V7 | **I7** (= V7 of Bb)
  - C (G Dorian): i | III | v | IV (Dorian major IV) | **iv** (borrowed) | i7 | IV VII | VII7 (= F7, V7 of Bb)
- **Modulations:**
  - Bb ↔ F: the dominant key, entered by the tonic acting as IV and left through I7 = V7/Bb.
  - Bb → Gm Dorian: relative minor; returns through VII7 = V7 of Bb.
  - Final A: lifted a whole tone to C with dominant preparation.
- **Leitmotif:** in diminution (sixteenths), so the whole motif fits in one jaunty bar.
  - A: sequenced up a third and a fourth.
  - B: inverted, with the e-piano answering (call and response).
  - C: in Dorian, then inverted over the borrowed iv.
- **Instruments:** reed lead (alt: accordion), e-piano counter (guide tones / canon), backbeat pad stabs, a walking triangle bass with chromatic approach notes, a swung kit, and shaker.
- **Danger layers:** L1 shaker; L2 brass stabs.

### Harbour Town (`port`)
- **Key/mode:** C major. B is in F major; C is in C Mixolydian.
- **Tempo/meter:** 104 bpm, 4/4 on a 16th grid with dotted hornpipe rhythms. Loop: 56 bars, about 129 s.
- **Form:** A B A[thirds,swap] C A[orn] B[sixths] A[up2,prep,oct].
- **Progressions:**
  - A: I | V | IV **bVII** (borrowed Mixolydian) | I | V | **V/V** | V7 **bVII** | I
  - B (F): I | IV | **bVII** | I | vi | **V/V** | ii V | **V7/V** (G7, which steers back to C)
  - C (C Mixolydian): I | VII | IV | I | IV | I | VII | **V** (borrowed major dominant to return)
- **Modulations:**
  - C → F: pivot chord (C = I in C = V in F).
  - F → C: through V7/V = G7.
  - C Ionian → C Mixolydian: parallel-mode shift.
  - Final A: lifted a whole tone to D with dominant preparation.
- **Leitmotif:**
  - A: the motif in dotted hornpipe rhythm, answered by a Mixolydian (b7) phrase, then restated from the 5th.
  - B: inverted in F (canon variation at the octave below).
  - C: diminution in sixteenths, sequenced from b7 and from 4, then inverted.
- **Instruments:** pulse lead (alt: flute), reed counter, after-beat pad, oom-pah triangle bass, marimba arpeggios, hornpipe kit, ship's-bell chime and wood blocks.
- **Danger layers:** L1 hats/blocks; L2 a square-wave "tugboat" bass.

### Dungeon: "Below the Waystones"
- **Key/mode:** D minor (Aeolian), sinking into D Phrygian for B (a parallel modal shift).
- **Tempo/meter:** 72 bpm, 4/4. Loop of 40 bars, ≈133 s.
- **Form:** C (4) – A (8) – B (8) – A′ (orn, sixths) – C′ (no lead) – B′ (swap to reed, octave up).
- **Progressions:**
  - A: i – iv – III – **V** – i – VII i – **N6** (Neapolitan, Eb/G) **V7** – i.
  - B (Phrygian): i II – i – iii – VI – vii iv – II – II vii – i. The Phrygian bII is the modal cousin of the Neapolitan.
  - C: i – VI – iv – **V7**.
- **Pedal:** a low D drone runs under everything, including against the N6 (a minor-9th rub).
- **Modulation:** D Aeolian → D Phrygian, the same tonic with a darker mode.
- **Leitmotif:**
  - A: inverted (the rising fifth becomes a falling fifth) in the low register (D4 down to G3), then inverted again starting from the 5th.
  - B: a new Phrygian line answered in **canon at the octave**, half a bar later.
  - C: the inverted head as a three-note fragment.
- **Instrumentation:** square lead (reed alt), organ pad, pulse-12 counter, saw drone, sine sub-bass, wood-block and chime "drips".
- **Danger layers:** L1 brings toms. L2 is a choir whisper alternating the tonic with the flat second.

### Battle: "Steel and Courage"
- **Key/mode:** E minor with a Dorian raised 6th (C#); B section in G harmonic minor.
- **Tempo/meter:** 152 bpm, 4/4 on a 16th grid. Loop of 44 bars, ≈70 s.
- **Form:** A (8) – A′ (thirds) – B (8) – A″ (prep, swap to brass, orn) – C breakdown (4) – A‴ (**up 2**, prep, sixths, swap).
- **Progressions:**
  - A (E Dorian): i – IV (Dorian major IV) – v – IV **V** (borrowed) – i – **bVI** (borrowed) IV – ii **V7** – i.
  - B (G minor): i – VI V – i **V7/iv** (secondary dominant) – iv V – i – VI V – iv VI – V. The last chord becomes **B7** (V7 of E) by dominant preparation.
  - C: i – VII – bVI – V.
- **Modulation:** a **chromatic mediant** jump from E minor to G minor (one common tone, G). It comes back through dominant preparation. The final A lifts a **whole tone** to F# Dorian, prepared by C#7.
- **Leitmotif:**
  - A: **diminution**. The 2-bar motif runs in 16ths in a single bar, and its upper neighbour is the Dorian C#. It is sequenced from the 5th below.
  - B: original eighth-note speed in G minor, with a chromatic descent G–F#–F–Eb in the answer.
  - C: the motif fragmented into its head (1–5) as hits.
- **Instrumentation:** pulse-25 lead (brass alt), square counter (guide tones / canon), brass stab pad, FM bass in driving 8ths, pulse-12 arpeggio, full kit.
- **Danger layers:** L1 brings 16th hats. L2 is square-bass octave pulses.

### Sea battle: "Leviathan Waters"
- **Key/mode:** G Dorian; B section in C Dorian.
- **Tempo/meter:** 6/8 at a dotted quarter of 100 (eighth = 300), grouped 3+3. Loop of 52 bars, ≈62 s.
- **Form:** A (8) – A′ (thirds) – B (8) – A″ (prep, swap, orn) – C whirlpool (4) – B′ (canon, swap) – A‴ (**up 2**, prep, sixths).
- **Progressions:**
  - A: i – IV (Dorian IV) – IV – v i – III – VII – IV **V7** (borrowed, F#) – i.
  - B (C Dorian): i – v – IV – i – v – ii – IV VII – i. The last chord becomes **D7** (V7 of G), or **E7** before the lift.
  - C: i – **bVI** (borrowed) – IV – **V7**.
- **Modulation:** pivot chord. G Dorian's v (D minor) is C Dorian's ii. The return uses dominant preparation, and the final A lifts a whole tone to A Dorian.
- **Leitmotif:**
  - A: re-barred into **compound meter** (q e | e e e e | q. e q), with the Dorian E natural as the neighbour note.
  - B: **inverted** in the low register, answered **call-and-response** by the reed counter. In B′ the reed answers in canon instead.
  - C: arpeggiated head figures circling like a whirlpool.
- **Instrumentation:** pulse-25 lead (brass alt), reed counter, string pad, FM bass, pulse-12 arpeggio, kit with **timpani** fills and rolls.
- **Danger layers:** L1 brings driving hats. L2 is a triangle "swell" on the tonic and dominant.

### Guardian / boss: "The Guardian Wakes"
- **Key/mode:** F harmonic minor; C section in Bb harmonic minor.
- **Tempo/meter:** 8/8 grouped **3+3+2** (a hemiola against the 4/4 pulse), eighth = 280 (quarter 140). Loop of 48 bars, ≈82 s.
- **Form:** A (8) – A′ (oct) – B (8) – A″ (orn, swap) – C (8) – A‴ (**up 2**, prep, oct).
- **Progressions:**
  - A: i – iv – V – V7 – i iv – VI V – iv **N6** (Neapolitan, Gb/Bb) – **Ger6** (Db–F–Ab–B) **V**.
  - B: opens on **VI**, a **deceptive cadence** after A's V. Then iv – vii°7 – V – VI – **N6** – **Ger6** – V. Melody and stabs move in 3+3+2.
  - C (Bb minor): i – VI V – iv VI – V – iv i – iv7 – VI ii° – V7. The last chord becomes **D7** (V7 of G minor) for the lift.
- **Modulation:** to the subdominant minor (pivot: F minor's iv = Bb minor's i). The final A lifts a **whole tone** to G minor by dominant preparation.
- **Leitmotif:** a **stretto**. In A the lead plays the motif in **diminution** (16ths, one bar) while low brass plays it in **augmentation** (quarters, four bars) underneath. Bars 5–8 bring the **inverted augmentation** in the brass, with its last note bent to the leading tone E over V, against an inverted diminution in the lead. C has the motif at eighth-note speed in a tight **canon** at the octave below, a quarter later.
- **Instrumentation:** pulse-25 lead (brass alt), low brass counter, string pad stabbing in 3+3+2, FM bass, war-drum kit.
- **Danger layers:** L1 brings 16th hats. L2 is a plucked pulse bass on the dominant pedal.

### Sea guardian: "The Deep One Rises"
- **Key/mode:** C# Phrygian; B section in A major.
- **Tempo/meter:** 12/8 (3+3+3+3), eighth = 252. A slow, heaving four-beat bar. Loop of 40 bars, ≈114 s.
- **Form:** C (4) – A (8) – B (8) – A′ (prep, thirds) – C′ (half drums) – A″ (swap to choir, orn, sixths).
- **Progressions:**
  - A: i – iv VI – II vii – **N6** (Phrygian bII as a Neapolitan sixth, D/F#) – i – i iv – **Ger6** (A–C#–E–G) **V** (borrowed major V, G#) – V.
  - B (A major): opens on I after the G# major chord, a **deceptive cadence** (V→VI of C#). Then V ii – IV vi – **V/V** (secondary dominant) V – **bVII** **iv** (borrowed) – IV I – vi iii. The last chord becomes **G#7** (V7 of C#) by dominant preparation.
  - C: an i – II (bII) vamp.
- **Modulation:** pivot through the deceptive cadence (C# minor's VI = A major's I). The return uses dominant preparation.
- **Leitmotif:** **inverted and augmented** across two 12/8 bars: a sinking fifth, C#–F#–G#–A… In B it turns upward (original direction, augmented) in A major, answered by a reed canon. C has inverted head fragments.
- **Instrumentation:** pulse-25 lead (choir alt), reed counter, warm pad, harp swirl arpeggio, FM bass, kit with **gong** every other bar plus timpani rolls.
- **Danger layers:** L1 brings hats. L2 is a saw drone pedal on the section tonic.

### Airship: "Over the Clouds" (`airship`)
- **Key/mode:** Eb Lydian (the Lydian **II**, F major with A natural, is the "lift-off" chord). B is in G major (chromatic mediant), C back in Eb with mixture, and the last A is lifted a whole tone to F Lydian.
- **Tempo/meter:** 4/4, 138 bpm, 16th-note grid. Loop: 58 bars, about 101 s.
- **Form:** intro (2) · A · A[thirds] · B[prep] · A[prep,orn,swap] · C · A[up2,prep,sixths] · B[canon].
- **Progressions:**
  - A: I | vi | **II** | V | I | iii | **II** | **V7/V** V7
  - B (G): I | vi | IV | **V7/V** (A7) | V | iii | IV **bVII** (borrowed F) | V (D major slides up a semitone into the Eb intro at the loop seam)
  - C (Eb ionian): I | IV | V | iii | **bVI** | **bVII** | **iv** | V7 (modal mixture)
- **Modulations:** Eb → G by dominant preparation (D7 replaces A's final V7); G → Eb likewise (Bb7); C → F Lydian prepared by C7; F Lydian → G major is a step up (G is F Lydian's II).
- **Leitmotif:** augmented two-fold on brass from the 5th, so the rising fifth is a slow climb (Bb→F) over the propeller; inverted from the top D in G major (B); augmented again in low brass beneath a descant in C.
- **Instrumentation:** brass lead (strings alt), strings counter, warm pad stabs, pick bass in driving eighths, a pulse-25 16th "propeller" arpeggio, wind sweeps on the drums.
- **Danger layers:** L1 brings 16th hats/shaker. L2 is a square-bass drive on the tonic.

## Architecture

```
src/audio.ts            facade: initAudio/setMuted/setMusicEnabled/setMusic/sfx/suspend/resume
                        + setMusicContext(), musicLab, openMusicLab(); SFX live here unchanged
src/music/theory.ts     modes, Roman numerals, pivot chords, voice leading, parallel-5th checks
src/music/leitmotif.ts  the motif + transformations
src/music/types.ts      ThemeDef / SectionDef / Score data model
src/music/compose.ts    ThemeDef → Score (events in steps), validation of every bar
src/music/synth.ts      instruments (pulse/saw/organ/choir waves, FM bells, pads), drums
src/music/engine.ts     MusicEngine: lookahead scheduling, danger layers, transitions
src/music/director.ts   MusicContext → theme / energy / transition, with hysteresis
src/music/mixer.ts      output graph (music bus, reverb, echo, compressor) shared live/offline
src/music/levels.ts     per-theme loudness trims (tools/music-loudness.ts)
src/music/offline.ts    OfflineAudioContext rendering + WAV/stats helpers (tests, previews)
src/music/debug.ts      the music lab overlay (lazy chunk)
src/music/themes/*.ts   one module per theme
```

**How a theme is written.** A theme is a list of sections plus a form string:

- **Harmony** is in Roman numerals: `I | V/V V | bVImaj7 | N6 | Ger6 | V7`.
- **Melodies** are scale-degree tokens in the section's mode: `1:2 5:2 #4:1 3:1 | 5':4`.
- **Bass** uses pattern tokens: `R 5 8 A P` (root, 5th, octave, chromatic approach, pedal).
- **Arpeggios** are chord-tone indices into the voiced chord.
- **Drums** are one character per step.
- **Form** entries add variation ops: `A:orn,thirds`, `B:swap`, `A:up2,prep,oct`, `C:canon`. `prep` replaces the previous bar with the dominant of the next key, which is how the final whole-tone lifts are prepared.

Authoring notes:
- Drone and extra lines are degree tokens in each section's key, so a pedal written as `1` follows modulations. Write the degree that keeps the pitch you want.
- The `thirds`, `sixths` and `canon` ops replace a section's written counter-line for that repeat.

The compiler checks that every bar adds up to the meter. It voices the pad with the voice-leader, which picks the smoothest voicing and penalises parallel fifths and octaves against every voice, including the bass. It derives counter-lines (`thirds`, `sixths`, `canon:delay:shift`, `guide` tones) and returns a flat event list. That runs once per theme, the first time it plays, and takes a few ms.

**Synthesis and CPU.**
- **Scheduling.** A note is one or two oscillators and a gain envelope, scheduled about 200 ms ahead by a 25 ms timer. The audio thread runs no per-sample JS.
- **Channels.** Each channel has one lowpass, one panner and at most one vibrato LFO.
- **Voice cap.** The voice budget is 30 sounding voices including release tails. Low-priority parts (arpeggio, counter, danger layers) drop first after 22.
- **Precompute.** The only precomputed data are the band-limited PeriodicWaves, a 1 s noise buffer and the 1.8 s reverb impulse.

**Mix.**
- **Levels.** The music bus stays at the 1.0 level (−18 dB) under SFX, through the master compressor. `levels.ts` trims every theme to the same RMS (the tests enforce ±3 dB; the calibration lands within about ±1 dB).
- **Headroom.** The raw music sum (before the −18 dB bus) is tested to stay below 2× full scale; it measures at most 1.4×, which is about −17 dBFS after the bus. The full chain is tested with transitions at maximum danger.
- **Reverb and echo** sends are set per theme (dungeon and crater wetter, battles drier).

## Game integration (for the lead)

```ts
import { setMusicContext } from './audio';
setMusicContext({
  scene: 'world',            // 'title' | 'prologue' | 'camp' | 'world' (setMusic() still sets this)
  area: regionIndexOrName,   // 0..9 (1.0 order) or a name: 'meadow', 'Amber Dunes', ...
  biome: paletteIndex,       // optional: big-world region palette, overrides area for theme choice
  danger: 0.0,               // 0..1, e.g. clamp((encounterLevel - partyPower + 1) / 3)
  atSea: false, inTown: false, port: false, inDungeon: false,
  dread: false,              // Dread zone (Maelstrom waters when atSea)
  inBattle: false, battleKind: 'normal', // 'normal' | 'elite' | 'sea' | 'guardian' | 'seaGuardian'
  boss: false,
  blend: null,               // or { to: neighbourAreaOrBiome, mix: 0..1 } inside a border band
});
```

Big-world's `musicContextOf()` output is accepted as is:
- `scene: 'town'` plays `town`, or `port` when `theme === 'port'` or `port` is set.
- `scene: 'castle' | 'dungeon'` plays `dungeon` for now; castle and per-tileset interior themes are a planned follow-up.
- Each interior `floor`/`depth` adds +0.08 energy, up to 0.4.
- Entering or leaving a town, port or interior switches at the next bar, with no 2.5 s settle.
- Unknown scenes are treated as the world, never as silence.

Partial updates merge, and it's cheap to call every frame.

**Merge note.** big-world's `main.ts` calls `setMusicContext(musicContextOf(world.ambience))` every frame. When the branches merge, keep that call and drop music-themes' interim line (`setMusicContext({ area: game.region, ... })`); the interim line would override the planet's held biome with the 1.0 region index. big-world's held biome flips at mix 0.6 and back below 0.4, the same thresholds as the director, and a test replays that stream. On big-world today, `main.ts` calls it each frame with `area: game.region`, `inBattle: world.fighting` and `boss`. Wiring the 1.1 world means passing the new fields from the chart, POIs and boat state. No audio code needs to change.

**Selection order:**
1. The scene: title, prologue or camp.
2. Any fight, from its first frame: the battle themes (`guardian` for guardians/bosses). At sea these are `seaGuardian` / `seaBattle`. After a fight ends the battle theme holds for `BATTLE_HOLD` (4 s) while the party is still in the same place, so chained fights don't flap.
3. A dungeon, then a town or port.
4. Dread: the `dread` theme on land, `maelstrom` at sea.
5. At sea: `ocean`.
6. Otherwise the biome theme.

**Why every fight switches at once.** Todd (2026-12-11): "The fight music is always really late to start." Until then, fights shorter than 9 s kept the area theme (with only its combat layer) and longer ones cut over at 9 s, so most fights had no battle music and the rest got it late. Now the director asks for the battle theme on the fight's first update (stinger transition: the old theme fades over 0.35 s while the dim7 run plays), and the battle themes are compiled during the title splash (`preloadMusic`). Flapping between quick fights is handled by the end-of-fight hold, never by delaying the start.

## Transitions and danger layers

- **Area → area** (`bar`): the change must persist for 2.5 s, so walking along a border doesn't flip themes back and forth. The engine then waits for the next bar line of the playing theme, or the next beat if bars are longer than 2.4 s. The old theme stops adding notes and fades over about one bar. A **bridge** sustains under the join, chosen in this order:
  1. a **pivot chord** diatonic to both keys, preferring the destination's ii/IV/vi;
  2. otherwise a **common tone** shared by the two tonic triads (common-tone modulation);
  3. otherwise the **dominant of the new key**.

  The bridge is a warm pad, sub bass and a soft glass bell. The new theme fades in halfway through it.
- **Across a wide border band** (`blend`): the world passes `blend: { to: neighbourArea, mix }`, sampled as the party walks; 0 means fully in `area`, 1 fully in `to`. The two themes never play over each other: different keys and tempos would clash. Instead:
  - **Thinning.** Texture fullness follows `presenceFor(mix)`: full at either side, thinnest (0.4) through the 0.4–0.6 zone. The melody, counter-line, arpeggio and percussion layers recede, while the pad and bass stay (1 s ramps).
  - **Handover.** At `mix ≥ 0.6` the theme hands over at the next bar line through the pivot-chord bridge above. It hands back only below 0.4. With this dead band, wandering along a border never flip-flops, and the 2.5 s settle isn't needed.
  - **Arrival.** The incoming theme arrives thin and fills in as `mix` moves toward 1.
  - **Flipping sides.** If the world flips `area` to the neighbour at the border and inverts the mix, the choice stays stable.
  - **Clearing.** Send `blend: null` to clear it. Without a blend, plain `area` changes use the 2.5 s settle described above.
- **Day ↔ night** (`fade`): the same tune in its other version. From the next bar line the playing version fades out over 2.5 s while still playing, and the other fades in at the same bar of the form.
- **Into battle** (`stinger`): an immediate diminished-seventh run on the new key's leading tone resolves to a V chord with a crash, and the battle theme enters right after it, about half a second later.
- **Out of battle** (`resume`): the area theme comes back from the start of the section it was playing (remembered for 3 minutes) with a 1.6 s fade-in, JRPG-style.
- **Danger / energy** (0..1) ramps two layers with a 1.4 s time constant, so there are no jumps. Layer 1 fades in from 0.25 to 0.55; it's usually busier percussion (`drumsHi`) and sometimes a doubling. Layer 2 fades in from 0.62 to 0.92; it's a theme-specific threat voice: a low drone, an octave doubling, a minor or diminished colour line, or tom ostinati.
- **Toggles.** Music off ramps the music bus to 0 and stops the engine. Sound off mutes the master and suspends the context. SFX don't depend on the music toggle. All of this works as in 1.0, and the settings persist exactly as before.

## Auditioning

- **Web:** run `npm run dev` and open `http://localhost:5173/?music-debug` (or add `#music`). The music lab shows:
  - a theme picker with Play/Stop, a danger slider and a border thin→full (presence) slider;
  - a **Version** picker (☀ Day / ☾ Night / ⚔ Battle) for every land and the sea. Changing it while a land plays moves there the way the game does: crossfade between day and night, stinger into battle, resume out of it;
  - a battle toggle (stinger into the land's battle version, resume out) and a Guardian button;
  - buttons to transition to the selected theme by pivot, cut, stinger, resume or crossfade;
  - a live readout of key/mode, tempo, meter, section and ops, chord symbol, bar, loop length, the last transition, mood and the leitmotif treatment.

  "Hand back to game" returns control to the director.
- **Debug APK** (`com.tbse.idlefantasy.debug`): Settings → **Music lab**. The button only appears when the app id ends in `.debug` or the URL has `?music-debug`, so release builds never show it.
- **Offline previews:** run `npx tsx tools/render-music.ts <outDir> 45 [ids...]`. It renders WAVs (and MP3s if ffmpeg is present) with the real engine via the `node-web-audio-api` devDependency.
- **Inspection:** `npx tsx tools/music-inspect.ts <id> [-v]` prints the form, keys, voiced chords and any parallel fifths.
- **Loudness:** `npx tsx tools/music-loudness.ts --write` recalibrates `levels.ts`.

## Tests

- `tests/music-theory.test.ts`: modes, Roman numerals (secondary, borrowed, N6, It/Fr/Ger6), voice leading, pivots, the leitmotif transforms and the token parser.
- `tests/music-themes.test.ts`: every theme compiles with every bar adding up. It also checks loop length, note ranges, polyphony and that no parallel 5ths/8ves appear in the pad/bass voice-leading. Each theme must contain at least one secondary/borrowed/Neapolitan/aug-6 chord, a modulation, varied repeats, a danger layer, and a key/mode/meter signature of its own.
- `tests/music-director.test.ts`: theme selection, battle hysteresis, border debounce, resume, and the border blend (thinning, handover at 0.6, hand-back below 0.4, the presence curve), night hysteresis and the day/night crossfade, and region battle versions.
- `tests/music-variants.test.ts`: every land and the sea compiles in all three versions. Night is slower and never brighter in any section, battle is at least 30% faster, and all three share the form, the melody's rhythm and its contour. It also checks the parallel-mode rewrite of chords and melody.
- `tests/music-render.test.ts`: an offline render of every theme must be audible, unclipped, and within ±3 dB of the median loudness. A full-chain render with stinger, resume and pivot transitions at maximum danger must not clip.
- `tests/audio.test.ts`: the public API is a safe no-op without an AudioContext.
