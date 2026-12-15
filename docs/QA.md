# QA ledger

Every issue found while reworking MuViz, the commit that fixed it, and how the
fix was checked. "Sweep" means `tools/visual-sweep.js`: each library song
through every scene in headless Chrome on the real GPU, with frame metrics and
console errors (16 distinct songs: rock, pop, R&B, hip-hop, K-pop, Bollywood,
Tamil and Punjabi film songs, plus a vocal-only stem).

## Visuals

| Issue | Fix | Checked by |
|---|---|---|
| Visuals generic and flat: rainbow hue cycling, everything pulsing at once | `ed52061` new WebGL2 engine: HDR bloom, AgX tonemapping, grain/dither, palettes from album art in OKLCH, six hand-built scenes | Shaders compile on AMD Vega 6; GPU cost 0.2–1.2 ms per scene; sweep |
| Visuals out of sync on Bluetooth/high-latency output | `ed52061` analyzer delays features by `outputLatency + baseLatency` | Node analyzer simulation (0.117 s lag at 0.11 s latency) |
| Scene changes on a fixed timer, ignoring the music | `ed52061` cut on drops or 16-beat phrase ends | Live full-song run: changes at 33/63/90/115 s, all phrase ends |
| Aurora port used CC BY-NC-SA Shadertoy code | `ed52061` rewritten as original code | Code review |
| Random scene order could repeat back-to-back | `e09f192` shuffle bag | 600-pick simulation: 0 repeats |
| Aurora nearly black on bass-light songs | `e09f192` brightness follows overall energy | Re-checked on the Tamil track |
| Drop cuts missed when the drop landed on a skipped frame | `71c1180` compare event counters, not one-frame flags | Synthetic EDM drop: cut at 24.48 s (was 27.3 s) |
| Drops after a build (bass returns) never detected | `71c1180` bass-return detector | Offline replay + live: drop at 24.5 s, no false drops |
| Tunnel a small cluster in the middle of 16:9 screens | `34d5c57` rings start beyond the corners | Sweep |
| Ridgeline used a third of the screen width | `34d5c57` wider, taller, aspect-aware | Sweep |
| Echo grey-white on every song | `34d5c57` palette ink, luminance-preserving hue drift, knee limiter | Sweep: distinct colours per song, coverage 20–58% |
| Aurora could sit dim for a minute | `a15a228` curtains pulse | 80 samples (5 per song): none below 15%, median 40% |
| Mandala too dark with four curated palettes | `94734a4` body colours lifted to OKLCH L 0.52 | Sweep: worst frame 6% → 30% |
| Songs without art all walked the same palettes | `66bc048` start and stride hashed from the title | Simulation: same-scene matches 10% (chance 12.5%) |
| Tunnel rings faint on sparse, vocal-led songs | `9a49776`, `46e380d` higher ring floor | Full-resolution peak 0.17 → 0.31–0.34; loud songs unclipped |

## Player and app

| Issue | Fix | Checked by |
|---|---|---|
| Seeking broken (no HTTP Range support) | `090db06` media view with Range | Tests: 206, 416, suffix ranges, path traversal |
| No cover art; library missing | `090db06` cover extraction, deduped library | Tests; browser QA |
| "No file selected" box always visible | `090db06` global `[hidden]` rule | Browser QA |
| Lyrics misses logged as 404 console errors | `090db06` LRC endpoint returns 204 | Test; no console errors in sweep |
| Tests wrote files into the real `media/` | `090db06` isolated temp `MEDIA_ROOT` | Test suite |
| Spectrum mode crashed on start (unknown gradient) | `ed52061` register gradients after construction | Browser: mode starts, 16 gradients |
| Dead duplicate static files and legacy scripts | `428c61d` removed | `git grep`; app loads |
| Untagged uploads (e.g. WAV) stored with no duration | `4040b54` read stream info even without tags; backfill on open | Tests |
| No WebGL2: fell back to Milkdrop, which also needs WebGL, and crashed | `9a571c5` fall back to Spectrum; GPU modes greyed out | Headless Chrome with WebGL disabled |
| Library listed uploads whose file was deleted | `680c4b4` skip missing files | Test; library 24 → 18 playable |
| Dead track stalled a queue; load error never shown (fires on `<source>`, not `<audio>`) | `680c4b4` listen on source, catch early failures, skip in queues | Headless Chrome: skipped to next track and kept playing; lone dead track shows message |
| Fullscreen and `Esc` | Works as built | Headed Chrome on Xvfb with real key events |
| Docker image ran with `DEBUG=True` and the public dev `SECRET_KEY`; cookies not secure | `c5e3d14` settings hardening | `check --deploy` warnings 6 → 2 (redirect/HSTS opt-in); gunicorn smoke test |
| `staticfiles/` build output not ignored | `c5e3d14` added to `.gitignore` | `git status` clean after `collectstatic` |

## Resource safety

The machine crashed once (out of memory) when four research agents and a
WebGL browser tab ran together. Since then: one heavy task at a time, a memory
check before each browser step, and the sweep stops itself below 2 GB free.

## Not decidable by tests

Whether the visuals look *cool* is a judgement only the listener can make.
The sweep proves every scene draws visible, unclipped, error-free content on
every library song; taste feedback per scene is the next input.
