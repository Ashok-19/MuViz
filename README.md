# MuViz

Add a song and watch it. MuViz listens to the whole song first, then plays it full screen with visuals that follow every beat, voice, build-up and drop. There is nothing to set up.

Live: https://muviz.onrender.com/ (free hosting: the first visit after a quiet spell takes about a minute to wake up)

## How it works

1. **You add a song.** MP3, M4A, MP4 (music or video), WAV, FLAC, OGG and Opus work. The file stays in your browser on your device; it is never uploaded.
2. **It listens.** A worker reads the whole song in a few seconds: loudness, kick, snare, hi-hat, voice, melody, key, tempo, beats, bars, parts, build-ups and drops (`analyse.js`).
3. **It writes a film for that song** (`film/film.js`). A song becomes a road: every moment has a place on it, so a lamp stands where the beat falls, a build-up is a tunnel exactly as long as the build-up, and the drop is the way out into the open. The camera travels that road once, without a single cut.
4. **It plays.** The controls fade after a moment. Move the mouse or tap to bring them back.

If a song is too long to read ahead (over 25 minutes), MuViz follows it live instead.

### What makes each song its own

| | Comes from |
|---|---|
| **The place** (eleven of them) | the title, the words and the sound. Two songs of yours don't share a place while there are free ones |
| **The colours** | a colour script for the place: two darks and three lights that belong together, tuned in OKLCH. The words, the mood and the cover choose among them, and each script brings its own weather and time of night |
| **Three acts** | the song's own parts. Halfway you arrive somewhere you didn't expect, and the way home looks different again. The light only changes under a roof or in a quiet moment, never on a beat |
| **A sign** | one simple figure for the song, like an eye or a broken heart. It hangs over the big moments and gathers in the sky from 230 lights in the choruses |
| **The lettering** | the title and artist stand in the scene, and the lyrics are shown the way that place would show them |

| Place | On the beat | How it shows the words |
|---|---|---|
| Neon city | street lamps, tunnel rings | glass tubes that stutter on |
| Lantern sea | lanterns, temple gates | moonlight on the water |
| Festival street | bulb arches, fireworks | bulbs on a string |
| Night forest | fireflies, glowing stones | sparks that find each other |
| Underground hall | light frames, a wall of sound | one huge word at a time |
| Sunset beach | torches, palms, fires on the sand | handwriting in the sky |
| Snow | lanterns; the voice draws the northern lights | thin letters with light rising from them |
| Palace | chandeliers, columns | turning gold |
| Red theatre | footlights, chandeliers | a follow-spot finds each word |
| Machine city | light gates; code runs down the towers | a terminal |
| Blossom garden | paper lanterns, red gates | petals that gather and let go |

Lyrics are on from the start when properly timed ones exist; the button or `L` turns them off, and MuViz remembers.

### Keys

`Space` play or pause, `←` `→` seek, `↑` `↓` volume, `F` full screen, `L` lyrics on or off, `M` mute, `N` the same song in another place, `Esc` back.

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
node --test tests/*.test.mjs       # listening, films, file reading (Node 20+, no packages)
```

## Layout

```text
static/muviz/       the app: plain ES modules, no build step
  app.js            player, song list, controls
  analyse.js        reads a whole song      worker.js  runs it off the main thread
  listen.js         the music at one moment (planned, live or idle)
  painter.js        draws the pictures       paint.js   gives it a thread of its own, so the page never waits for it
  film/             film.js    writes the film: road, acts, camera
                    settings.js  the places, colour scripts and what words mean
                    land.js shapes.js emblems.js letters.js   what stands in a place
                    stage.js glsl.js   draws it (WebGL2): reflections, lamps, mist, shutter, film stock
  gl.js             small WebGL2 helpers      palettes.js  colours for songs without a cover
  tags.js store.js  titles and covers, songs kept on the device
templates/          the one page
visualizer/         Django: the page, song links (SoundCloud, Internet Archive, direct), timed lyrics
```

A new place is one object in `film/settings.js`: a pace, a camera list, a sky, and a `build` that puts things along the road.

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
