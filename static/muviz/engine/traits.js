// Who is this song? Takes what was measured in the sound and read in the words, and says it in traits a listener would agree with.
//
// Nothing here is a fixed limit. "Tender" doesn't mean a certain number, it means more tender than most songs. So every measure is
// first held against a shelf of reference songs, and every trait, once mixed, is held against the same shelf again. That spreads
// songs over the whole range, however alike modern recordings are in loudness.

/** What each trait is made of. A plus counts for it, a minus against it. Loudness is left out on purpose: mastering decides it, not music. */
export const TRAITS = {
  power: { percussive: 1, onsets: 0.7, attack: 0.9, rough: 0.8, bass: 0.3, held: -0.7 },
  tender: { held: 1, glide: 0.9, percussive: -1, rough: -0.7, onsets: -0.7, attack: -0.6 },
  dance: { pulse: 1.2, strict: 0.7, percussive: 0.7, bass: 0.6, tempoFit: 0.8 },
  machine: { strict: 1.3, percussive: 0.4, glide: -0.4, pulse: 0.7, range: -0.5 },
  raw: { rough: 1.4, attack: 0.4, strict: -0.4, tonal: -0.5 },
  wordy: { syllables: 1.2, glide: -0.8, sung: 0.2 },
  sung: { sung: 1.2, glide: 1, held: 0.3 },
  bright: { bright: 1.3, bass: -0.4 },
  weight: { bass: 1.3, bright: -0.4, percussive: 0.3 },
  room: { echo: 1.1, width: 0.8, held: 0.4 },
  drama: { range: 1, contrast: 1.2 },
  restless: { onsets: 0.8, changes: 0.8, tempo: 0.7, held: -0.4 },
};
const SILENT = { trust: 0, feel: 0, heat: 0, near: 0.5, images: {} };

const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);

/** Place of a value among sorted others, 0 to 1. Equal values share their middle, so a shelf of equals answers one half. */
export function placeAmong(sorted, value) {
  if (!sorted.length || !Number.isFinite(value)) return 0.5;
  let below = 0, equal = 0;
  for (const x of sorted) { if (x < value) below++; else if (x === value) equal++; }
  if (equal || below === 0 || below === sorted.length) return (below + equal / 2) / sorted.length;
  const a = sorted[below - 1], b = sorted[below];
  return (below - 0.5 + (value - a) / (b - a)) / sorted.length;
}

/** People move best to about 118 beats a minute; far from it, on a scale of doublings, less so. */
const tempoFit = (bpm) => Math.exp(-((Math.log2(Math.max(30, bpm) / 118) / 0.42) ** 2));
const complete = (m) => ({ ...m, tempoFit: tempoFit(m.tempo) });

/** Holds the reference songs ready, and answers where a song's sound stands among them. */
export function makeReader({ names, rows }) {
  const songs = rows.map((row) => complete(Object.fromEntries(names.map((name, i) => [name, row[i]]))));
  const ladders = Object.fromEntries([...names, 'tempoFit'].map((name) => [name, songs.map((s) => s[name]).filter(Number.isFinite).sort((a, b) => a - b)]));
  const place = (name, m) => placeAmong(ladders[name] || [], m[name]);
  const mixOf = (recipe, m) => Object.entries(recipe).reduce((sum, [name, weight]) => sum + weight * (place(name, m) - 0.5), 0);
  const scales = Object.fromEntries(Object.entries(TRAITS).map(([trait, recipe]) => [trait, songs.map((s) => mixOf(recipe, s)).sort((a, b) => a - b)]));
  return (measures) => {
    const m = complete(measures), traits = {};
    for (const [trait, recipe] of Object.entries(TRAITS)) traits[trait] = placeAmong(scales[trait], mixOf(recipe, m));
    return { traits, major: place('major', m) };
  };
}

/** Adds what the words say, as far as they can be trusted, and the traits that need both. Words count for more than chords: many sad
    songs are in a major key. */
function withWords({ traits, major }, words) {
  const { trust, feel, heat, near, images } = words, t = { ...traits }, move = (trait, by) => { t[trait] = clamp(t[trait] + trust * by); };
  move('power', 0.18 * heat);
  move('tender', 0.22 * (near - 0.5) - 0.12 * Math.max(0, heat));
  move('dance', 0.2 * (images.dance || 0) + 0.06 * heat);
  move('raw', 0.12 * Math.max(0, heat) * Math.max(0, -feel));
  // Joy and sorrow are two things, not one: a song can be both, or neither.
  const lift = 0.45 * major + 0.3 * t.dance + 0.25 * t.bright;
  t.joy = clamp(lift + trust * 0.45 * feel);
  t.sorrow = clamp((1 - lift) * (0.55 + 0.45 * t.tender) - trust * 0.5 * feel);
  t.wild = clamp(0.5 * t.power + 0.3 * t.raw + 0.2 * t.restless + trust * 0.15 * heat);
  // Night is where the bass is heavy, the top is dull and the words say so.
  t.dark = clamp(0.6 * (1 - t.bright) + 0.4 * t.weight + trust * (0.3 * (images.night || 0) - 0.25 * (images.light || 0) - 0.12 * feel));
  return t;
}

/** The profile of a song: its traits, how they change from part to part, and what its words carry. */
export function profile({ map, measures, words, read, partWords = [] }) {
  const said = words?.trust ? words : SILENT;
  const parts = measures.parts.map((part, i) => {
    const s = map.sections[i] || {};
    return { start: part.start, end: part.end, energy: s.energy ?? 0.5, drop: !!s.drop, build: s.build || 0, label: s.label ?? i, traits: withWords(read(part), partWords[i] ?? SILENT), images: partWords[i]?.images ?? {} };
  });
  return { traits: withWords(read(measures.song), said), parts, images: said.images, words: { trust: said.trust, feel: said.feel, heat: said.heat, near: said.near }, tempo: measures.song.tempo };
}
