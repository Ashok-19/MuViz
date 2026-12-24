# MuViz design system

One look for everything MuViz shows. It covers two things that share a screen: the **player** (buttons, titles, song list) and the **worlds** (what `docs/engine.md` grows). The player stays quiet and the same for every song. The worlds differ from song to song, but all keep the rules in part 3.

## 1. Audit: where we are

Measured in a browser at 1440×900 and 390×844, with the controls shown over a bright world (`#cfe6ec`) and a dark one (`#0b0f1a`).

### The player

| Check | Bright world | Dark world | Needed |
|---|---|---|---|
| Song title | **2.4** | 19.6 | 3 |
| Artist | **2.2** | 10.2 | 4.5 |
| Clock | **3.5** | 10.3 | 4.5 |
| Lyrics button, none found | **3.5** | 10.3 | 4.5 |
| Back arrow | **1.3** | 19.1 | 3 |
| Play | 5.1 | 19.9 | 3 |

(Contrast ratios against WCAG AA. Phone results are the same within 0.1. The soft text shadow is not counted.) This is common, not rare: in the current engine 43 to 47% of worlds are bright ones (300 worlds for each of four made-up test songs).

| Other checks | Result |
|---|---|
| Touch targets | good: 44 px or more everywhere measured |
| Reduced motion | respected |
| Keyboard, controls shown | good: back, seek, play, next, lyrics, full screen |
| Keyboard, controls hidden | **Tab reaches nothing**, and doesn't bring the controls back |
| Focus ring | white only, so it fades on bright worlds |
| Busy and disabled states | **none** for the link's Play button while a song is fetched |

### Values

| | Named | Written by hand |
|---|---|---|
| Colour | 3 (`--ink`, `--soft`, `--line`) | 17 different see-through colours; the same near-black in 6 strengths |
| Text size | 0 | 14 different sizes |
| Corners | 0 | 8 different |
| Time | 0 | 9 different |
| Easing | 1 (`--ease`) | used in 5 places; others fall back to the browser's own |

### The worlds

| Fault | Where |
|---|---|
| Three unrelated colour systems | 16 palettes (only used for missing covers), colours made by formula in the old engine, 8 hand-set skies in the new code |
| Nothing says which colour does what job | so words, objects and light can all shout at once |
| No common sense of time | each movement has its own speed, unrelated to the beat |
| No limits that can be checked | mirrored, empty and washed-out pictures all got through |

## 2. The player

### Values

```css
:root {
  /* colour */
  --ink: #fff;                       /* text and icons */
  --ink-soft: rgb(255 255 255 / .8); /* second line; was .72 */
  --line: rgb(255 255 255 / .22);
  --night: 5 4 10;                   /* the one near-black: rgb(var(--night) / .6) */
  --paper: #fff;  --on-paper: #0b0912;
  /* text */
  --text-s: 14px;  --text-m: 16px;  --text-l: 18px;
  --title-m: clamp(20px, 2.6vw, 28px);  --title-l: clamp(28px, 5vw, 52px);  --title-xl: clamp(32px, 6vw, 66px);
  /* space: 4, 8, 12, 16, 24, 32, 48 */
  --space-1: 4px;  --space-2: 8px;  --space-3: 12px;  --space-4: 16px;  --space-5: 24px;  --space-6: 32px;  --space-7: 48px;
  /* corners */
  --round-s: 8px;  --round-m: 14px;  --round-full: 999px;
  /* time */
  --quick: .12s;  --normal: .2s;  --slow: .45s;  --ease: cubic-bezier(.2, .7, .2, 1);
}
```

Moving over needs no redesign: 14 text sizes become 6, 8 corners become 3, 9 times become 3.

### Rules
- **Controls bring their own ground.** The dark fade behind the player must be strong enough for white text over a white picture, and the back arrow gets one too. The world's brightness is known, so the fade can follow it and stay light over dark worlds.
- **The focus ring has two colours,** white with a dark line around it, so it shows on anything.
- **Any key brings the controls back,** Tab included.
- **Anything that waits says so,** in the button that was pressed.

## 3. The worlds

### Five jobs for colour
Every colour in a world has exactly one job. The laws choose the colours; the jobs never change.

| Job | What it is | Limit |
|---|---|---|
| Air | sky, haze, distance | the most area, the least colour |
| Ground | what lies below and around | darker or lighter than air by a clear step |
| Matter | the forms | its hue may differ from ground, or its lightness, not both strongly |
| Light | the one main light | one per moment, never flat from the front |
| Spark | the hero, the voice and the words | the purest, brightest colour; under 5% of the picture |

### Time comes from the song
No movement has a speed of its own. All are counted in beats, so everything belongs together at any tempo.

| Name | Length | For |
|---|---|---|
| pulse | up in 1/8 beat, down over 1 beat | kick, snare |
| step | 1 beat | words lighting up |
| sway | 2 bars | things that breathe |
| turn | 2 bars | going from one part to the next |
| break | 1/2 beat | the drop |

### Rules the judge can check
Starting values. Where a number says "studied", it is what 9 in 10 of 36 directed pictures keep to (see "The director" in `engine.md`). The ten-song exam and your marks decide the final ones.

| Rule | Checked as | Start |
|---|---|---|
| Never mirrored | left against right | below 0.5 (studied; middle 0.22. Old mirror 1.00, kaleidoscope 0.72) |
| Never empty | share of the picture with no detail | at most 31% (studied; middle 4%. MuViz today 44%) |
| One strong colour | where the strongest colour lies | on the hero or the words |
| Always deep | near, middle and far all present | at least 2 of 3 in any moment, all 3 in every part |
| Something to look at | one place clearly stronger than the rest, off-centre | 1 to 2 places |
| Not washed out, not black | spread between dark and light areas | at least 0.34 (studied; middle 0.61. MuViz today 0.36) |
| The drop is an event | how different the picture is one bar before and after | at least twice an ordinary bar |
| Easy on the eyes | large changes of brightness | at most 3 a second |

### Words in the world

| | |
|---|---|
| **Problem** | Lyrics must feel part of the place, and still be read at a glance. |
| **Height** | the main line at least 5% of the picture; never more than a third of the picture in all |
| **Contrast** | at least 4.5 against what is really behind it at that moment |
| **Waiting** | there, but dark, up to one line ahead |
| **Sung** | lights up in the spark colour, one step per word |
| **Done** | gone within one beat when the next line starts, otherwise within a bar |
| **Scripts** | Latin, Tamil and Devanagari alike: whole words, never cut into letters |
| **Reduced motion** | words fade in place instead of travelling |

| Do | Don't |
|---|---|
| place a line where the picture has room | put it over the main subject |
| let the chorus be larger than the verse | make every line large |
| use one typeface for a whole song | change style from line to line |

## 4. Order of work

1. Player: contrast over bright worlds, and Tab bringing the controls back. Both are small, and they are faults today.
2. Player: move `style.css` to the values above, with no other visible change.
3. Worlds: build the five colour jobs and beat-based time into the blueprint.
4. Worlds: turn the table of rules into the judge's checks.

## 5. Still open

- Should the player take a hint of the world's spark colour, or stay white for every song? White until there are worlds to try it on.
- The seven lettering families of the old engine: keep them all, or the few that work in all three scripts? To be decided on the exam sheet.
