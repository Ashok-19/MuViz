# The exam

Runs a folder of songs through the engine and says whether it tells them apart and reads them as expected.

```sh
node tools/exam/run.mjs <songs folder> --out <folder> [--only tune|check] [--jobs 2]
```

Needs Node 22 and `ffmpeg`. The songs folder and the out folder both stay outside the repository: the sheet names the songs.

## The songs folder

`songs.json`:

```json
[{ "file": "a.mp3", "title": "...", "artist": "...", "use": "tune", "lyrics": "a.lrc" }]
```

`use` is `tune` or `check`; `lyrics` may be `null`. The tool writes nothing into this folder.

`expect.json` (optional) says what a listener knows to be true. Each entry reads: in `trait`, the song `more` exceeds the song
`less` by at least `by`. `more` and `less` are file names from `songs.json`.

```json
[{ "trait": "warmth", "more": "a.mp3", "less": "b.mp3", "by": 0.2 }]
```

Results are counted apart for `tune` pairs, `check` pairs and `mixed` pairs (one of each). With `--only`, expectations that
need a song left out are skipped.

## Rules

| Rule | Fails when |
|---|---|
| every part ran | a module is missing or does not load, or `expect.json` is broken |
| every song read | decoding, analysis, measuring, words or understanding threw |
| nothing for one song | a title or artist name of two or more words stands in the engine's source |
| values | a trait is missing, not a number or outside 0..1 |
| apart | two songs differ by less than 0.15 (root mean square over the traits) |
| spread | a trait's highest and lowest value differ by less than 0.35 |
| stuck | a trait is above 0.85, or under 0.15, in more than 60% of songs |

With fewer than two songs the last three are not judged. Exit code: 0 nothing failed, 1 a rule or expectation failed, 2 the
exam could not run.

The spread is a plain range, so one unusual song can satisfy it while all the others sit together. Read the distance grid too.

The name search reads `static/muviz/engine/*.js` except `reference.js`, ignoring case and accents, for every song in
`songs.json`. A one-word title or artist, or a single unusual word (5 letters or more) of a longer one, only gives a
`WARNING` to look at. The list of everyday words is short, so some warnings will be harmless.

## Output

A table in the terminal and `sheet.html` in the out folder. `sheet.mjs` takes plain data, and each song may carry
`images: [{ src, label }]` (data URIs or paths relative to the sheet) for later steps.

## Cache

`<out>/cache` holds the results of `analyse()` and `measure()`, keyed by the audio file's content and the source of those
modules and everything they import. Words and traits are computed afresh each run. Old entries are not removed; delete the
folder to start over, for instance after changing the `ffmpeg` version.

`--engine <folder>` takes `measures.js`, `words.js` and `understand.js` from another folder, to try stand-ins.
