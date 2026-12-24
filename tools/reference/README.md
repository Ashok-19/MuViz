# The reference shelf

Every sound measure is read as "more than how many songs?". These two scripts make the songs to compare with: a varied set of
freely licensed tracks, of which only numbers enter the repo. The audio stays in a folder outside it.

## 1. Collect

```sh
node tools/reference/collect.mjs <audio folder> [--seconds 90] [--skip skip.json] [--list]
```

Needs `curl`, `ffmpeg` and `ffprobe`. It searches archive.org for Creative Commons and public domain music, mostly from curated
netlabels, a research collection of Indian art music and the Musopen recordings. It works in portions: run it until it says `Done.`

- Aim: 10 tracks in each of 11 kinds, one per release, at most two per artist, MP3, 2 to 7 minutes, under 12 MB, 800 MB in all.
- One request at a time with a pause, two retries, and nothing sent that identifies anyone.
- It writes `shelf.json` (`file`, `kind`, `identifier`, `licence`) and its own `state.json` into the audio folder.

Metadata is often loose, so look through the choice with `--list`. To reject tracks, put their identifiers from `shelf.json` in a
JSON array, pass it with `--skip`, and run again. Keep that file outside the repo too, and pass it on every later run.

A later run from an empty folder need not pick the same tracks: the archive's contents and download ranking change.

## 2. Build the numbers

```sh
node tools/reference/build.mjs <audio folder> <out.js> [--jobs 2] [--measures module.js]
```

Decodes each track in memory, runs `analyse()` and `measure()`, and writes a module with numbers only:

```js
export default { v: 1, count, names: [...], rows: [[one number per name], ...], kinds: [one per row] };
```

Numbers have 4 significant digits, a non-finite one is `null`, and rows are shuffled with a fixed seed. Tracks that are broken,
shorter than 100 s or nearly silent are left out. Each result is cached in `<audio folder>/numbers`, so an interrupted run
carries on; the cache is redone when the analysis or measuring code changes.

## Licences

The tracks carry various Creative Commons licences, many of them non-commercial or no-derivatives. They are only measured here:
no audio and no names are copied into the repo or shipped. `shelf.json` records the licence of each.
