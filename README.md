# MuViz

Add a song and watch it. MuViz listens to the whole song first, then plays it full screen with visuals that follow every beat, voice, build-up and drop. There is nothing to set up.

Live: https://muviz.onrender.com/ (free hosting: the first visit after a quiet spell takes about a minute to wake up)

## How it works

1. **You add a song.** MP3, M4A, MP4 (music or video), WAV, FLAC, OGG and Opus work. The file stays in your browser on your device; it is never uploaded.
2. **It listens.** A worker reads the whole song in a few seconds: loudness, kick, snare, hi-hat, voice, melody, key, tempo, beats, bars, parts, build-ups and drops (`analyse.js`).
3. **It plans the show** the way a music video is cut (`director.js`): one world per part, the same world again when the chorus returns, camera changes on the bar, calm parts left to breathe, the biggest look kept for the main drop. Each replay is cut a little differently.
4. **It plays.** The controls fade after a moment. Move the mouse or tap to bring them back.

If a song is too long to read ahead (over 25 minutes), MuViz follows it live instead.

### The ten worlds

| World | What the music does in it |
|---|---|
| Hall | You pass one arch per beat; the lights far ahead are the beats still to come |
| City | Each tower is a note range, its height that sound |
| Sea | Swell is the bass, glitter the cymbals, cloud glow the voice |
| Storm | Kicks light the cloud towers from inside, snares are lightning |
| Mercury | Each kick drops into liquid metal and rings outwards |
| Bloom | A ring of petals opens on every beat |
| Warp | Streaks stretch with the energy; each kick throws a ring at you |
| Silk | The voice travels along hundreds of threads, high notes ride high |
| Swarm | Up to 120,000 sparks tighten with the tension and burst on the drop |
| Ink | A real fluid: the melody paints, kicks push |

### Keys

`Space` play or pause, `←` `→` seek, `↑` `↓` volume, `F` full screen, `L` lyrics (when timed ones exist), `M` mute, `N` another look, `Esc` back.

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
node --test tests/*.test.mjs       # listening, planning, file reading (Node 20+, no packages)
```

## Layout

```text
static/muviz/       the app: plain ES modules, no build step
  app.js            player, song list, controls
  analyse.js        reads a whole song      worker.js  runs it off the main thread
  listen.js         the music at one moment (planned, live or idle)
  director.js       plans and runs the show
  painter.js        draws the pictures       paint.js   gives it a thread of its own, so the page never waits for it
  engine.js gl.js   WebGL2: worlds, transitions, bloom, lens
  worlds/           one file per world      palettes.js  the colours
  tags.js store.js  titles and covers, songs kept on the device
templates/          the one page
visualizer/         Django: the page, song links (SoundCloud, Internet Archive, direct), timed lyrics
```

A new world is one file in `worlds/` that defines `vec3 world(vec2 p)` and says how much energy it suits. The director picks it up from `worlds/index.js`.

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

With "reduce motion" on, shake, flashes and blackouts are turned down. Font: Instrument Sans (SIL Open Font License, in `static/muviz/fonts`).
