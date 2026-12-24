# Where the engine stands

24 December 2026. The design is in `engine.md`, the visual rules in `design-system.md`.

## Works
- **Understanding a song:** `engine/measures.js`, `words.js`, `traits.js`, `understand.js`, measured against 105 reference songs (`reference.js`).
- **The director:** `engine/director.js` with `story.js`. One premise, hero, story, great moment and shot list per song. No language model.
- **The first world, a drowned city:** `engine/world.js` builds it in 1 to 2 seconds. `laws.js` (character of the world), `air.js` (light and medium), `stage/` (route, layout, camera operator), `grow/` (shapes), `draw/` (material, stage, film).
- **Trying it:** `tools/live/` plays a song on your own graphics card. `tools/look/film.mjs` films single moments or clips. `tools/look/shape.mjs` photographs one shape. `tools/look/beside.py` puts our picture next to a reference and measures both.

## Not done, in the order that matters
1. **Speed: reached.** Measured on a laptop at 1080p with the first test song:
   | Card | Before | Now |
   |---|---|---|
   | GeForce RTX 3050 Laptop | 44 to 50 a second, uneven | a steady 48 (144 Hz screen), full size |
   | Radeon built into the processor | 13 a second | 28 to 31, drawn at 70% size |

   What did it: light beams and lamp glow are drawn at half size (`draw/film.js`), and `draw/pace.js` holds an even rhythm and draws fewer points only when it must. WebGPU and WebGL 2 are equally fast; the card decides. Chrome on Linux picks the slow one of two cards by itself. `taau` was tried and dropped: thin lights got torn edges.
2. **The judge: connected.** `draw/rushes.js` draws three small pictures of every shot before the film begins, asks `judge.js` (can the hero be seen? black, empty, flat, mirrored?) and has bad ones done again by `Operator.again(i)`. It takes about 10 seconds on the RTX 3050, 12 at most. Still open: do it while the first shots already play; "mirrored" is what most often stays.
3. **The music moves the world** (`engine/score.js`). Everything that answers the music asks there, so all of it moves together:
   | Heard | Seen |
   |---|---|
   | kick | a ring of light runs out from the hero over the city, the lens leans in |
   | snare | other windows flare, the lens leans back |
   | voice | the hero and the thread of light shine |
   | loudness, ranked within the song | how bright, clear and close the world is |
   | the beat | the whale's stroke, the walker's steps |
   | the great moment | a wave of light wakes every window, and they stay awake |

   `film.mjs --link 120-128` measures it: after a clear hit the light now jumps by 25% (it was 4%) and the movement by 132% (it was 24%). Still open: what the treatment promises for the great moment ("a wave as tall as a house", "the hero becomes what it was looking for") and the motif.
   **A journey, not one place from many sides** (24 December). Until then a song was given one place before it began, and the camera went round in it. Now:
   - `engine/journey.js` asks every part of the song for itself what it sounds like and what is sung in it, and plans a row of 3 to 8 places with their hours, all at once: each suits its part, looks unlike the one before, and comes back only when its music does. Checked on songs that were never used for tuning.
   - `engine/growth.js` gives every thing a moment to come and one to go. At a change a circle runs out from the hero, a leap on every beat; inside it the old place sinks and the new one rises, ground and all, without a cut. After that heavy drums raise large things and light ones small things, and half-way through a longer stay a second circle runs out.
   - The hour moves on during a stay, and the sea has a surface that sinks past us when a song leaves it.
   - The judge remembers what it has seen (`trace`, `differs`) and sends back a picture that has been there before.
   - Speed at 1080p: 55 to 99 pictures a second on an RTX 3050; 27 to 37 on the AMD chip beside it, at 85 to 100% of the size.
   - Still weak: the hero is the same shape in every place; grass and water do not move with the wind; fields and the sea have few things in them; many changes are seen from behind the hero in the middle of the picture (`mirrored`).
   **Being there, not watching a show.** A version with beams, leaping towers and a giant in every party song was tried on 24 December and thrown out: it was large, and it kept you outside. What the GPT-Ada films do instead, and what holds here now:
   - *One take.* The camera passes from shot to shot without a cut (`Operator.at`, `between`); it cuts only where the music tears, 2 to 8 times a song (it was 18 to 74). It goes round the hero one way, never through a wall.
   - *Eye height.* Among people the camera stands where a person would, with shoulders and hands in front of it.
   - *One sun.* It stays where it is for the whole film and does not blink with the drums; people, cloth and wheels move with them.
   - *Plain colours.* Cloth dyed with indigo, madder, turmeric. The one strong colour is the hero's.
   - *Little at once.* At most two things around the hero (`engine/acts.js` decides, `draw/spectacle.js` carries it out), and only what suits the song.
4. **Heroes: eleven can play.** `heroes.js` says who, how fast, how high and how the camera takes them; `draw/actor.js` moves them with the music. The director only casts those (`can: READY`).
   - `grow/machines.js`: `car`, `train` (with `track`), `walker` (the director's `machine`), `drum`. Rigid parts moved by bones: `pose(machine, { time, distance, strikes })`, `posed`, `lightsAt`, and `dress(machine, { THREE, noiseAt, matter })` for the look.
   - `grow/flyers.js`: `cloth`, `dancer` (the director's `masks`), `pages` (the director's `letters`), `lantern`, `bird`, `wolf`. `hero.move(t, cue)` is a pure function of time; `cue` carries path, beat, energy and wind. `draw/flyers.js` has their look: `dress(made, { film, sun, sunLight, age })`.
   - The short pops are gone (`tests/grow-heroes.test.mjs` watches for them): frames were built on "up", which turns over in a loop or a leap. Build them on something that moves with the body.
   - Those on the ground get a level road (`land` in `grow/ground.js`), the train its rails.
   - Still missing: boat, kite, moth, falling star (`comet`), glass crown, seed, bell.
5. **Places: nine, each with its own things** (`engine/places.js`, shapes in `grow/nature.js`): drowned city, city, black canyon, red desert, frozen sea, giant forest, tall grass, ocean of clouds, open water. The hour of the story sets sun, sky, clouds and stars (`air.js`). Until 24 December the director chose both and nothing showed them. Still weak: the city at night is too dark, the sea has no real waves, grass does not move in the wind, trees far away are crude.
6. **Words in the world: they stand there** (`engine/verse.js` for time and place, `draw/letters.js` for the look). Solid letters in Latin, Tamil and Devanagari, beside the hero, dark until they are sung; they shine in dark shots and stand dark in bright ones. The live page finds the lyrics by itself (`tools/live/words.js`). Still open: words sung in one breath have no times of their own in the lyrics, so they are guessed from their length and the voice.
7. **Into the player: done on computers.** `static/muviz/film.js` starts a thread for each song, `engine/painter.js` makes and shows the film there, `app.js` (`openFilm`) talks to it. Phones, reduced motion, songs that can't be read ahead and computers without a real graphics card still get the old engine in `static/muviz/world/`; so does a song whose film fails or crawls. The first time a song needs about 17 seconds, after that 2 to 3, because its recipe (story, laws, camera places) is kept on the device.
   **Raise `RECIPE` in `engine/painter.js` whenever a change makes worlds come out differently,** or kept camera places will not fit them. Still open: phones, then removing the old engine.
8. **The player's own faults** from the audit in `design-system.md`: controls vanish over bright worlds; Tab does nothing while they are hidden.
9. **The exam** (`tools/exam`) still fails: two pairs of songs measure too alike, 16 of 20 expectations are met. Of ten songs four are still set in a city (it was five).

## Known weaknesses in the pictures
Fine surface detail and sharpness are below the reference. Broken walls look like paper. The sea floor is plain close up. No material for wood. Fish are simple. The camera sometimes picks a dull angle when a shot has few good places.

## Running the look tools with a graphics card
They need Playwright (`npm install playwright` outside the repo's own files, or globally) and ffmpeg. `LOOK_GPU=1` uses the installed Chrome and the graphics card. If there are two, `VK_ICD_FILENAMES` chooses: `/usr/share/vulkan/icd.d/nvidia_icd.json` or `radeon_icd.json`. `--speed` measures instead of taking pictures. The library draws a scene only once per tick of the browser; `Film.render` asks for a new one each time, or tools that go faster than the screen get old pictures.

    LOOK_GPU=1 node tools/look/film.mjs song.mp3 out --lyrics song.lrc --at 30,93,176 --size 1920x1080
    LOOK_GPU=1 node tools/look/film.mjs song.mp3 out --clip 163-176 --size 1920x1080
    node --test tests/*.test.mjs
