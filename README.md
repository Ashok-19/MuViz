# MuViz

Add a song and watch it. MuViz listens to the whole song first, then plays it full screen with visuals that follow every beat, voice, build-up and drop. There is nothing to set up.

Live: https://muviz.onrender.com/ (free hosting: the first visit after a quiet spell takes about a minute to wake up)

## How it works

1. **You add a song.** MP3, M4A, MP4 (music or video), WAV, FLAC, OGG and Opus work. The file stays in your browser on your device; it is never uploaded.
2. **It listens.** A worker reads the whole song in a few seconds: loudness, kick, snare, hi-hat, voice, melody, key, tempo, beats, bars, parts, build-ups and drops (`analyse.js`).
3. **It grows a world for that song** (`world/`). There is no list of worlds. The song's sound, words, genre and cover answer a set of separate questions, and the answers are built, filmed and cut to that song.
4. **It plays.** The controls fade after a moment. Move the mouse or tap to bring them back.

If a song is too long to read ahead (over 25 minutes), MuViz follows it live instead.

### How a song becomes a world

First the song is read as a temper: how powerful, light-hearted, rough, mechanical, tender, sad or wild it is, and what its words speak of (`world/read.js`, in English, Tamil, Hindi and Spanish). That temper sets the odds for questions that are answered one by one (`world/genes.js`):

| Question | Some of the answers |
|---|---|
| Where are you? | in front of one thing, in a landscape, inside a hall, above a pattern, before a wall, in a shaft, in a swarm, in moving ink, over the sound drawn as lines |
| How is it ordered? | alone, in rows, a grid, rings, a spiral, branching, scattered, waves, a burst |
| What grows there? | forms made by twelve ways of growing, with their own numbers for twist, folds, softness and wear; or the thing the words speak of, like a moon, a door or a crown |
| What is it made of? | stone, metal, skin, glowing veins, lines, pearl, dust, flat colour, light |
| What moves it? | it breathes, spins, rises, falls, swings, bursts, steps on the beat, runs as a wave |
| How is it filmed? | still, pushing in, circling, craning, gliding, very close, by hand, snapping on the beat, revealing |
| What light, what colours? | one strong colour at most. A sad song is nearly grey, a rough one black with one hot colour, a cheerful one bright |
| How is it cut? | on the bar, sooner in loud parts. A part that comes back brings its scene back, further along |

Dozens of sets of answers are tried. The ones that don't suit the mood go, and of the rest the one **least like your other songs** is kept. Its forms are judged too: a plain lump is thrown away and grown again until it has an outline worth looking at. The choice is remembered: the same song gives the same world every time, and each play brings another light, other weather, other colours and other lettering.

The words are part of it (`world/words.js`). Letters are solid things in the scene, in its light. Each line is weighed (is it the chorus, is it shouted, is it held?), and that decides how large it gets and whether it leads or stays aside; every word lights up when it is sung. The layout, slant, weight, wear and the way a line comes and goes are numbers, not presets. A line never takes more than about a third of the picture.

What is a fixed set: the answers in the table above, twenty things the words can call up, seven kinds of weather and seven families of lettering. What fills them in is not.

**Lyrics** are on from the start when properly timed ones exist. The Lyrics button or `L` turns them off, MuViz remembers, and the button says so when a song has none. File names like `Artist Title Explicit 320kbps.mp3` are understood; when it isn't certain that the words belong to the song, none are shown. If your recording has another length than the words expect, they are moved to where the voice is.

### Keys

`Space` play or pause, `←` `→` seek, `↑` `↓` volume, `F` full screen, `L` lyrics on or off, `M` mute, `N` the same world in another light, `Esc` back.

## Run it

```bash
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
python manage.py migrate
python manage.py runserver
```

Open http://127.0.0.1:8000/

## Tests

```bash
python manage.py test visualizer   # pages, links, lyrics, media
node --test tests/*.test.mjs       # listening, worlds, words, file reading (Node 20+, no packages)
```

## Layout

```text
static/muviz/       the app: plain ES modules, no build step
  app.js            player, song list, controls
  analyse.js        reads a whole song      worker.js  runs it off the main thread
  listen.js         the music at one moment (planned, live or idle)
  painter.js        draws the pictures       paint.js   gives it a thread of its own, so the page never waits for it
  world/            read.js    what the song is like and what it speaks of
                    genes.js   the choices, the colours, how far apart two worlds are
                    grow.js    forms, from rules to meshes in four sizes
                    world.js   places things, writes scenes, finds shots, moves everything to the music
                    words.js letters.js   the lyrics as part of the scene
                    stage.js glsl.js      draws it (WebGL2)
  lyrics.js         timed lyrics, and lining them up with the recording
  gl.js             small WebGL2 helpers      palettes.js  colours for songs without a cover
  tags.js store.js  titles and covers, songs kept on the device
templates/          the one page
visualizer/         Django: the page, song links (SoundCloud, Internet Archive, direct), timed lyrics
```

To widen what can grow, add an answer to one of the odds tables in `world/genes.js` and say in `world.js` or `grow.js` what it does. It then combines with everything else.

## Settings (environment)

| Name | Meaning |
|---|---|
| `SECRET_KEY` | required when `DEBUG` is off |
| `DEBUG` | `True` by default for local work |
| `ALLOWED_HOSTS`, `CSRF_TRUSTED_ORIGINS` | comma-separated |
| `DATABASE_URL` | optional; SQLite otherwise |
| `MEDIA_ROOT` | where songs fetched from links are kept |
| `SHARED_LIBRARY` | list songs stored on the server. On for local work, off in production, where it would show everyone's songs to everyone |

Render: `render.yaml` (free plan). Docker: `docker build -t muviz . && docker run -p 8000:8000 -e SECRET_KEY=change-me muviz`.

## Comfort

With "reduce motion" on, shake, flashes and blackouts are turned down. Fonts are in `static/muviz/fonts` with their licences.
