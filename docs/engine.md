# The world engine

A design for the part of MuViz that turns any song into its own world, with nobody choosing or tuning anything for that song.

## 1. What it has to do

**Must do**
- Take any song and invent a world for it: the place, its forms, its matter, its light, how it moves, how you travel through it.
- Make that world hold together, so it looks like one place and not like a pile of parts.
- Make two different songs look different, and the same song look the same every time.
- Put the words into the world, and land every change on the music.
- Judge its own work, and throw away what is not good enough.

**How well**

| | Goal |
|---|---|
| Speed | **quality first:** a steady 30 pictures a second at 1080p with true motion blur, as in film (24); 60 where the graphics card has room. Never below 70% resolution |
| Waiting | a world is ready within 30 s the first time a song is played (to be confirmed), sooner after that |
| Privacy | the song never leaves the device; the engine works without a server |
| Reach | any browser with WebGPU, and WebGL 2 as a fallback |

**What we start from:** ten test songs; the existing song analysis, lyrics, player and server; one developer; no build step for the app.

How it should look, with limits that can be checked, is in `design-system.md`.

## 2. What went wrong before

| Attempt | Fault | Lesson |
|---|---|---|
| The current engine | Place, shape, material and camera are mostly rolled separately, then combined. Often nothing fits together. | Everything must come from **one source**. |
| The sea voyage | Coherent, but one hand-made place. Every song would have been a sea. | Places must be **results**, not a list. |
| Both | **Nobody directs.** Effects react to sound, but there is no idea, no story and no reason for any shot. | A world needs a **director**, before anything is built. |
| Both | They trust the song reading. Measured on the ten songs, it calls a slow ballad 0.81 powerful and 0.02 tender, and puts Rap God and Unforgettable 0.05 apart (the furthest two songs are 0.37 apart). | **Understanding comes first.** |

## 3. The idea

**A song sets the natural laws of a world. The world grows from those laws.**

No list of scenes, and no separate dice for each part. About twelve laws, each a number from 0 to 1. Every generator reads the *same* laws, so ground, forms, matter, light and motion agree with each other without being told to.

| Law | At 0 | At 1 | Read from |
|---|---|---|---|
| order | wild, scattered | aligned, repeated | how strict the rhythm is |
| hardness | soft, melted | cut, crystalline | attack of the sounds |
| growth | built | grown | played or programmed |
| age | new, smooth | worn, broken | roughness of the sound |
| gravity | floating | massive, pressed down | bass |
| density | one thing, far apart | crowded | notes and words per second |
| openness | enclosed | endless horizon | reverb, width of the sound |
| scale | intimate | colossal | range from quiet to loud |
| wetness | dust | water | how sounds flow into each other |
| warmth | cold | hot | key, words, cover |
| darkness | bright air | light only from things | brightness of the sound, words |
| restlessness | still | never still | tempo and how it changes |

A sea, an ice field, a canyon, a city or a forest are *regions* among these laws, not entries in a list. Between them lie places nobody has drawn.

### The director

Laws make a world hold together. They don't make it *about* anything. Between understanding a song and building its world stands a director, who answers one question first: **what is the one idea?**

We studied 36 stills and 17 clips from OpenAI's "Animating worlds" (December 2026), which are also made by code driving 3D tools. Measured against 13 pictures of the current MuViz:

| | Theirs, middle value | Ours |
|---|---|---|
| Share of the picture with no detail at all | 4% | 44% |
| Range from dark to light | 0.61 | 0.36 |
| Left like right | 0.22 | 0.41 |
| Amount of colour | 0.09 | 0.10 |

Colour is the same. The difference is not brighter effects; it is what fills the picture, and why. What we saw again and again:

1. **One sentence.** "Carry a red scarf from a market stall to a mountain goat's horns." Someone wants to get somewhere.
2. **One hero, with the only strong colour.** A red scarf before grey-blue mountains; a gold moon in a green night.
3. **Something happens, and has consequences.** The wave hits the tower. The sail tears off and keeps its spin.
4. **A turn in size.** A drop on a leaf, then the forest, then a city. Vast and tiny, never always the same distance.
5. **Light with a source.** You can point at where it comes from.
6. **A camera with a reason.** It follows, discovers or gives way. Long moves, few cuts.
7. **Marks of life.** Scratches, moss, haze, something out of focus in front.

The director writes these down as a **treatment**, before any world exists:

```js
{
  premise: 'A paper lantern crosses a flooded valley to the one window still lit.',
  hero:    { what: 'lantern', matter: 'paper', mark: 'the only warm light' },
  place:   'a flooded valley', time: 'the last hour of night',
  arc:     [ { part: 0, beat: 'still water, alone' }, { part: 2, beat: 'wind; others join' }, /* … */ ],
  motif:   { what: 'rings on water', returns: ['chorus'], grows: true },
  payoff:  { at: 'drop 2', event: 'the clouds tear open', cost: 'the lantern goes out' },
  shots:   [ { from: 0, size: 'near', move: 'follow', why: 'we meet the hero' }, /* … */ ],
  never:   [ 'a second strong colour', 'the hero in the middle' ]
}
```

Five questions decide whether a treatment is kept:
- Can it be said in one sentence?
- Could you point at the hero in any picture?
- Is the end different from the beginning?
- Does the greatest moment of the music carry the greatest event?
- Would it be wrong for another song?

Heroes are things code can draw convincingly in real time: light, cloth, paper, water, birds, boats, trains, trees, stone, machines. Not faces.

**How they are timed.** From five clips watched step by step:
- The scarf catches on the horns half-way through (8 of 16 s). The other half is spent looking at what it means.
- From a drop of dew to a whole city in one move of 23 s, without a cut that can be seen. The last 5 s only let you look.
- The city under the ice stays almost black for 12 s, with one light to follow, before it opens. A person in a lit window then shows how large it is.
- The falling station goes from orange to night blue; colour tells how deep it has fallen.
- Around the broken machine trees grow while the frame stands still: a year in five seconds. Then two birds, close.

So: **hold back, then give; and after the great moment, stay.**

**What this can't give us:** those films were rendered slowly, with millions of light paths, and refined by artists. Fur, feathers and faces like that are out of reach in a browser. Their direction, depth, light and patience are not. We come closer by three choices:
- **Time:** 30 pictures a second with motion blur give each picture twice as long as 60.
- **Light worked out ahead:** what stands still gets its soft light and shade while the song loads, and keeps it.
- **Detail where the camera looks:** the shots are planned before the world is built, so nothing is spent on what is never seen. Darkness and haze do the rest, as they do in those films.

## 4. Parts and data flow

```text
 song, title, words, cover
        │
   1 LISTEN      beats, parts, voice, build-ups, drops                     exists
        │
   2 UNDERSTAND  who is this song, compared with other songs?              to rebuild
        │ profile
   3 DIRECT      one idea: premise, hero, arc, motif, payoff, shots        new
        │ treatment
   4 COMPOSE     treatment + profile → laws → blueprints (24)  ◄───┐
        │ blueprints                                               │ change the best, try again
   5 JUDGE       small pictures of each, scored ───────────────────┘
        │ the winner
   6 GROW        ground, forms, matter, light, words; ahead of the camera, off the main thread
        │ world
   7 PERFORM     each moment: the music moves the world and the camera
        │
   8 DRAW        Three.js on WebGPU
```

Each part only knows the data it is given, so each can be tested and replaced alone.

### The blueprint: the one contract

Plain data, small enough to store with the song. Everything before it decides; everything after it only carries out.

```js
{
  version: 1, seed: 48213, treatment: { /* above */ },
  laws:    { order: .72, hardness: .31, /* … */ },
  ground:  { kind: 'field', layers: [...], water: .2 },
  forms:   [ { rule: [...], size: [...], where: {...} } ],
  matter:  [ { rough, metal, through, glow, pattern } ],
  light:   { sun, sky, air, keys: [...] },          // over the whole song
  journey: { route, pace, camera },
  score:   [ { from: 'kick', to: 'ground.pulse', much: .4 } ],
  letters: { face, matter, how }
}
```

### Understand
- Measure against **other songs**, not fixed limits: every value becomes "more than how many songs?". Modern recordings are all loud, which is why everything reads as powerful today.
- Use what mastering can't flatten: drum density, held or short notes, how much is voice, spacing of the notes, contrast between parts.
- Words by meaning, also in Tamil and Hindi, written in either script.
- If that is still not enough, add a small music-tagging model that runs in the browser. It costs a larger download, and its licence must allow it.

### Compose
- Laws first, then details, always from the large to the small: space, ground, forms, matter, light, motion.
- **Forms are grown by rules** (branch, stack, fold, erode, repeat with a difference), not picked from a shelf. The laws choose and bend the rules.
- **The song's shape is the world's shape:** parts that return bring back the same region, changed. The drop gets something held back until then.

### Judge
Each candidate is drawn as four small pictures, taken from a quiet part, a loud part, the drop and a sung line.

| Check | Rejects |
|---|---|
| The treatment | a picture in which the hero can't be found, or a payoff that shows nothing new |
| Left against right | mirrored pictures. The same scene measured 1.00 with the old mirror and 0.37 without. Limits are in `design-system.md` |
| Filled depth | things floating in a void |
| Focus | nothing to look at, or everything shouting |
| Contrast and colour | mud, glare, clashing hues |
| Words | lyrics that can't be read |
| Change over time | a drop that looks like the verse |
| Distance | a world too close to one the listener already has |

These are stand-ins for taste, not taste itself. **Your marks on the test sheets set how much each one counts.**

### Perform
A binding table (`score`) joins music to world, with one budget for the whole song, so that not everything moves at once and the drop has room.

## 5. Will it be fast enough?

- 24 candidates × 4 pictures of 160×90 is 1.4 million pixels, less than one 1080p picture. Drawing them is cheap; **growing rough geometry for 24 worlds is the real cost**, so candidates share simple stand-ins and only the winner is grown in full.
- Preparing shaders can take seconds. So all worlds share a few large shaders steered by the blueprint, instead of new ones per song.
- Three.js adds 354 kB to the download, once.

Not measured yet: generation time and frame rate on a real laptop. Step 1 measures both before anything is built on top.

## 6. When something fails

| What | Then |
|---|---|
| No candidate passes | change the best one for two more rounds, then take the best so far |
| Time runs out | play the best so far |
| Growing falls behind | nearer things first; far ones appear out of the haze |
| Too slow | fewer reflections and steps, then resolution down to 70% |
| Graphics reset | rebuild from the stored blueprint |
| No WebGPU | the same world through WebGL 2, with less detail |

## 7. Choices and what they cost

| Choice | Instead of | Gain | Price |
|---|---|---|---|
| Laws that everything shares | separate choices | worlds hold together | some odd mixtures become impossible |
| Grown forms | a library of models | endless variety, tiny download | harder to make beautiful |
| Try many, keep one | one careful guess | bad worlds never reach the screen | seconds of work per song |
| Large shared shaders | shaders written per song | starts fast, no stutter | surprises come from form more than from surface |
| A built-in director, no language model (decided) | an AI service that writes treatments | free, private, works offline, no key | its ideas come from rules we write, so the craft has to be in the rules |
| Three.js on WebGPU | a game engine (Unreal, Godot) | one link, any computer | less ready-made realism |

A graphics card may round differently on another computer, so the judge could prefer another candidate there. The winner is stored with the song, so on one device a song never changes its world.

## 8. How we keep it from fitting one song

**The exam**, run at every step:
- All ten songs, four moments each, on one sheet, with the scores beside them.
- The engine is tuned on five songs. The other five are only for checking.
- No song's name, and no setting made for one song, may appear in the engine.
- Passing means: no rejected pictures, every pair of songs clearly apart, and each world still recognisable as one place.

## 9. Order of work

| Step | Done when |
|---|---|
| 1. Understand, and the exam itself | the ballad reads as tender, and all ten songs are clearly apart |
| 2. The director | from ten treatments, without titles, you can tell which song is which |
| 3. Laws and blueprints, ground, forms and the hero, in plain grey | ten grey worlds that are obviously ten places |
| 4. Matter, light, air | ten worlds you would want to walk into |
| 5. The judge | it rejects what you would reject |
| 6. Perform, camera and words | whole songs, watched from start to end |
| 7. Into the player | the old engine is removed |

**Kept from the work so far:** Three.js as one file, the route, pace, camera and drop timing of `journey.js`, and its tests. The rocks and hand-set skies give way to what the laws grow.

## 10. To look at again later

- Learning from what each listener replays or skips.
- Songs over 25 minutes and live streams, where the end isn't known at the start.
