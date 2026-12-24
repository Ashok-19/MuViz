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
2. **The judge is written but not connected** (`engine/judge.js`; `Operator.again(i)` finds another place for a shot). Before the film begins, look at a small picture of every shot and send bad ones back.
3. **The great moment is only light so far.** The treatment says what happens ("a wave as tall as a house", "the hero becomes what it was looking for"); nothing shows it yet. The same goes for the motif, and for how the drums and the voice move things.
4. **Heroes are built but not on the stage: every song still gets the whale.** `world.js` must choose by `treatment.cast.hero`, and `draw/stage.js` must draw what it gets.
   - `grow/machines.js`: `car`, `train` (with `track`), `walker` (the director's `machine`), `drum`. Rigid parts moved by bones: `pose(machine, { time, distance, strikes })`, `posed`, `lightsAt`, and `dress(machine, { THREE, noiseAt, matter })` for the look.
   - `grow/flyers.js`: `cloth`, `dancer` (the director's `masks`), `pages` (the director's `letters`), `lantern`, `bird`, `wolf`. `hero.move(t, cue)` is a pure function of time; `cue` carries path, beat, energy and wind. `draw/flyers.js` has their look: `dress(made, { film, sun, sunLight, age })`.
   - They were stopped before their last polish. Known: in the cloth's loop, the dancer's limbs, the ball of pages, the wolf's locks and the bird's feathers a frame can flip for a moment (a visible pop). Look for it in slow motion first.
   - Still missing: boat, kite, moth, falling star (`comet`), glass crown, seed, bell.
5. **Places:** only the drowned city is really finished. `air.js` has first values for the eight other grounds; they need their own things to stand on them (trees, dunes, ice, towers of a dry city, clouds).
6. **Words in the world** (rules in `design-system.md`): solid letters in the scene, lit as they are sung. Not started.
7. **Into the player:** `painter.js` still runs the old engine in `static/muviz/world/`. Keep its messages, replace what is behind them, then remove the old engine.
8. **The player's own faults** from the audit in `design-system.md`: controls vanish over bright worlds; Tab does nothing while they are hidden.
9. **The exam** (`tools/exam`) still fails: two pairs of songs measure too alike, 16 of 20 expectations are met. The stories set too many songs in a city.

## Known weaknesses in the pictures
Fine surface detail and sharpness are below the reference. Broken walls look like paper. The sea floor is plain close up. No material for wood. Fish are simple. The camera sometimes picks a dull angle when a shot has few good places.

## Running the look tools with a graphics card
They need Playwright (`npm install playwright` outside the repo's own files, or globally) and ffmpeg. `LOOK_GPU=1` uses the installed Chrome and the graphics card. If there are two, `VK_ICD_FILENAMES` chooses: `/usr/share/vulkan/icd.d/nvidia_icd.json` or `radeon_icd.json`. `--speed` measures instead of taking pictures.

    LOOK_GPU=1 node tools/look/film.mjs song.mp3 out --lyrics song.lrc --at 30,93,176 --size 1920x1080
    LOOK_GPU=1 node tools/look/film.mjs song.mp3 out --clip 163-176 --size 1920x1080
    node --test tests/*.test.mjs
