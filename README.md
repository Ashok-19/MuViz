# MuViz

MuViz is a Django music visualizer: a cinematic WebGL2 engine with six hand-built scenes, Milkdrop and spectrum modes, and karaoke-style synced lyrics.

***Demo -> [MuViz](https://muviz.onrender.com/)*** 

(might experience some delays in loading times because of free tier hosting)

## Main Features

- Upload local audio (single files or a multi-file queue). Title, artist, album, duration and embedded cover art are read from the file's tags.
- Ingest remote links: SoundCloud, Internet Archive, direct audio URLs (artwork is fetched too).
- Library on the landing page: recent tracks with covers; click one (or **Play all**) to play the library as a queue. Uploads whose file has gone missing from disk are left out.
- Full-screen player with three visual modes:
  - **Cinematic** (default): MuViz's own WebGL2 engine with six hand-built scenes.
  - **Milkdrop**: `butterchurn` with a quality-scored preset catalog.
  - **Spectrum**: `audiomotion-analyzer` styles.
- Seekable playback (HTTP Range), volume/mute, fullscreen, queue with auto-advance, Media Session (hardware media keys).
- Synced karaoke-style lyrics (LRCLIB, then `syncedlyrics`), resolved in the background so playback never waits.

## Cinematic Engine

Files: `static/js/audio-analyzer.js`, `static/js/muviz-renderer.js`, `static/js/muviz-scenes.js`.

Scenes:

| # | Scene | What it is |
|---|-------|------------|
| 1 | Halo | Album art as a glass disc, ringed by anti-aliased spectrum hairlines; the kick lands on its rim light. |
| 2 | Tunnel | Rails of light where angle = frequency and depth = time, so the music streams away from you. |
| 3 | Aurora | Folded curtains of light, built as a volume of stacked slices, over a mirrored sea; hi-hats make the stars twinkle. |
| 4 | Mandala | Domain-warped marbling (after Inigo Quilez) folded into a seamless six-way mirror. |
| 5 | Ridgeline | The *Unknown Pleasures* pulsar plot, drawn live from the spectrum history with true occlusion. |
| 6 | Echo | MilkDrop-style feedback with radius-dependent zoom, frame-rate independent decay and a soft limit. |

Design rules the scenes follow (from a research pass over MilkDrop's authoring guide, Inigo Quilez's articles, Apple/Spotify motion-art guidelines, colour-science and MIR literature):

- **Hierarchy, not "everything pulses".** Each scene has one focal element and one or two audio-reactive channels; everything else drifts slowly.
- **Audio signals by role** (`AudioAnalyzer`): levels (bass/mid/treble/energy), hits (kick, beat, hi-hat), presence (`intensity`, a slow section trend where 1 = normal), clocks (`flow` integrates energy into motion; `phase` follows the tempo) and events (beats, drops).
- **Visuals land when you hear the sound**: features are delayed by the AudioContext output latency (matters most on Bluetooth).
- **Scene changes follow the music**: on a detected drop, or on a 16-beat phrase boundary once the cycle time is up.
- **Restrained colour**: role-based palettes (ground, body, light, highlight) instead of hue cycling. Album-art palettes take only the artwork's hues (OKLCH) and assign lightness and chroma by role, so they never turn muddy.
- **Filmic finish**: energy-conserving bloom (Karis-averaged, no hard threshold), AgX tonemapping (saturated lights roll off to white without hue skew), faint halation, mid-tone grain, ~1 px edge aberration, a gentle vignette and triangular dither against banding.
- **Light on hardware**: internal render target capped at ~1.6 MP (upscaled), adaptive resolution, ~60 fps cap (30 fps while paused), Milkdrop canvas capped at ~2 MP.

## Tech Stack

- Backend: Django 5
- Database: SQLite by default (PostgreSQL via `DATABASE_URL`)
- Audio metadata: `mutagen`
- Remote ingestion/lyrics HTTP calls: `requests`
- SoundCloud resolution/download: `yt-dlp`
- Static serving in deployment: `whitenoise`
- Frontend: Django templates + vanilla JS + CSS

## Current Source Types

`Track.source` values:

- `upload`
- `soundcloud`
- `internet_archive`
- `remote_url`
- `youtube` (legacy value retained for existing records)

Notes:

- SoundCloud is loaded as cached file download in backend flow.
- If SoundCloud formats are preview-only, `preview_only=true` is stored and a warning is shown in player UI.
- Internet Archive and direct URLs may stream directly if CORS + byte-range headers are available; otherwise they are cached locally.

## Project Layout

```text
MuViz/
  manage.py
  requirements.txt
  build.sh  Dockerfile  render.yaml
  muviz/            settings.py, urls.py
  visualizer/
    models.py  views.py  urls.py  forms.py  admin.py
    media.py          # media serving with HTTP Range (seeking)
    services/
      artwork.py      # embedded / remote cover art
      lyrics.py       # LRCLIB + syncedlyrics, miss cache
      remote_audio.py # SoundCloud / Internet Archive / direct URLs
    migrations/
    tests.py
  templates/visualizer/  base.html  index.html  player.html
  static/
    css/  design-system.css  layout.css  visualizer.css
    js/
      app.js               # landing page: uploads, links, library
      visualizer-engine.js # player: modes, settings, queue, lyrics, shortcuts
      audio-analyzer.js    # FFT -> musical features
      muviz-renderer.js    # WebGL2 pipeline (HDR, bloom, grade)
      muviz-scenes.js      # scene shaders + palettes
      lyrics-display.js    # karaoke lyric renderer
      presets.js           # spectrum presets
  media/  tracks/  covers/
```

## Local Setup

1. Create and activate virtual environment.

```bash
python3 -m venv .venv
source .venv/bin/activate
```

2. Install dependencies.

```bash
pip install -r requirements.txt
```

3. Run migrations.

```bash
python manage.py migrate
```

4. Start server.

```bash
python manage.py runserver
```

5. Open:

```text
http://127.0.0.1:8000/
```

## Environment and Settings

Defined in `muviz/settings.py`.

- `SECRET_KEY` (required whenever `DEBUG` is off; startup refuses without it)
- `DEBUG` (default: `True` for local development; the Docker image sets `False`)
- `ALLOWED_HOSTS` (CSV, default: `*`)
- `DATABASE_URL` (optional, enables non-SQLite DB)
- `CSRF_TRUSTED_ORIGINS` (CSV)
- `MEDIA_ROOT` (default: `<BASE_DIR>/media`)
- `SECURE_COOKIES` (default: on when `DEBUG` is off; set `false` to serve over plain HTTP)
- `SECURE_SSL_REDIRECT`, `SECURE_HSTS_SECONDS` (opt-in; leave off if your host already redirects to HTTPS)

Upload constraints:

- Max size: 50 MB
- Allowed extensions: `.mp3`, `.wav`, `.ogg`, `.flac`, `.aac`, `.m4a`, `.webm`

## API Endpoints

- `GET /` -> landing page
- `GET /play/<track_id>/` -> player page
- `POST /api/upload/` -> upload local file
- `POST /api/link/` -> ingest remote link (JSON or form)
- `GET /api/presets/` -> list presets
- `POST /api/presets/save/` -> create custom preset
- `DELETE /api/presets/<preset_id>/delete/` -> delete non-built-in preset
- `GET /api/lyrics/<track_id>/` -> lyrics availability + provider metadata
- `GET /api/lyrics/<track_id>/lrc/` -> normalized LRC plain text (`204` when no lyrics exist)

## Data Models

### Track

- Metadata: `title`, `artist`, `album`, `duration`
- Storage and playback: `file`, `playback_url`, `mime_type`, `file_size`
- Source fields: `source`, `source_url`, `source_identifier`
- Lyrics cache: `lyrics_lrc`
- Remote status: `preview_only`
- Cover art: `cover`
- Helper properties: `audio_url`, `cover_url`, `has_audio_source`

### Preset

- `name`
- `config` (JSON)
- `is_builtin`

## Player Behavior

Player template: `templates/visualizer/player.html`; orchestration: `static/js/visualizer-engine.js`.

- Click-to-start splash (browsers need a gesture before audio), then the controls auto-hide after a few seconds of stillness.
- Settings (mode, scene, palette, sensitivity, bloom, quality, volume, lyrics) persist in `localStorage`.
- Milkdrop and Spectrum libraries are lazy-loaded the first time those modes are opened.
- Double-click toggles fullscreen.
- A queued track that fails to load (deleted file, dead link) is skipped after a short notice and the queue keeps playing; a single track that fails says so on screen.
- Without WebGL2 the player falls back to Spectrum mode and greys out the GPU-only modes.

Keyboard shortcuts:

- `Space` / `K`: play / pause
- `F`: fullscreen, `H`: hide / show controls, `C`: settings panel, `Esc`: close panel
- `L`: lyrics on / off, `M`: mute
- `N` / `P` / `R`: next / previous / random scene (or Milkdrop preset)
- `1`–`6`: jump to a cinematic scene
- `B`: Milkdrop switch-on-drops
- `[` / `]`: previous / next track in the queue
- `Left` / `Right`: seek -/+ 5 s, `Up` / `Down`: volume -/+ 5%

## Lyrics Resolution Flow

Backend service: `visualizer/services/lyrics.py`

Resolution order:

1. Use cached `Track.lyrics_lrc` if available.
2. Query LRCLIB (`https://lrclib.net/api/search`).
3. Fallback to `syncedlyrics` package lookup.
4. If only plain lyrics are found, estimate timestamps into LRC.

Frontend renderer: `static/js/lyrics-display.js`

- Parses synced and plain lyrics.
- Rebuilds compact/collapsed text into display tokens.
- Computes per-word progress and highlights active word segment.

## Development Commands

```bash
python manage.py check
python manage.py makemigrations
python manage.py migrate
python manage.py test
```

`python manage.py test visualizer` runs 32 tests (uploads with tag/cover extraction, untagged-file durations, link ingest, library incl. missing files, player, lyrics cache, Range requests incl. 206/416 and path traversal). Tests write media into a temporary directory, never into `media/`.

`docs/QA.md` lists every issue found during the rework, the commit that fixed it and how it was checked.

### Visual QA sweep

`tools/visual-sweep.js` plays every library song through all six cinematic scenes in headless Chrome (on the real GPU), measures each frame (brightness, coverage, clipping, colourfulness, motion), records console errors per page and writes a contact sheet to `visual-sweep/contact-sheet.png`. With the dev server running:

```bash
NODE_PATH=$(npm root -g) node tools/visual-sweep.js
```

It needs Playwright (`npm i -g playwright`) and Google Chrome; see the header of the script for options.

## Deployment

### Render

- Build: `bash build.sh`
- Start: `gunicorn muviz.wsgi:application --bind 0.0.0.0:$PORT --workers 2 --timeout 180`

### Docker

```bash
docker build -t muviz .
docker run -p 8000:8000 -e SECRET_KEY="$(python3 -c 'import secrets; print(secrets.token_urlsafe(50))')" muviz
```

The image runs with `DEBUG=False`. Over plain HTTP (no TLS in front), add `-e SECURE_COOKIES=false`.

Container startup command runs `collectstatic`, `migrate`, then `gunicorn`.

## Troubleshooting

- Upload rejected: check extension/size limits in `muviz/settings.py`.
- Cinematic and Milkdrop modes need WebGL2 (any current browser). Without it the player falls back to Spectrum mode, which only needs a 2D canvas. Milkdrop / Spectrum load `butterchurn` / `audiomotion-analyzer` from a CDN on first use.
- Lyrics not available: provider may not have track data; app returns `available=false`.
- Frontend changes not appearing: hard refresh the browser to clear cached static assets.
