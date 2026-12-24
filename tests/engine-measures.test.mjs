// The measures against made-up signals whose truth is known, and against what mastering does to them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { analyse } from '../static/muviz/analyse.js';
import { measure } from '../static/muviz/engine/measures.js';

const SR = 22050, TAU = 2 * Math.PI;

function seeded(seed) {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}

function canvas(seconds) {
  const n = Math.floor(seconds * SR);
  return { L: new Float32Array(n), R: new Float32Array(n) };
}

function put(s, t, length, fn, left = 1, right = left) {
  const from = Math.max(0, Math.round(t * SR)), to = Math.min(s.L.length, from + Math.floor(length * SR));
  for (let i = from; i < to; i++) { const v = fn((i - from) / SR); s.L[i] += v * left; s.R[i] += v * right; }
}

function normalise(s) {
  let top = 0;
  for (let i = 0; i < s.L.length; i++) top = Math.max(top, Math.abs(s.L[i]), Math.abs(s.R[i]));
  if (top > 0) for (let i = 0; i < s.L.length; i++) { s.L[i] *= 0.9 / top; s.R[i] *= 0.9 / top; }
  return s;
}

const each = (s, fn) => ({ ...s, L: s.L.map(fn), R: s.R.map(fn) });
const quieter = s => each(s, x => x * 0.2);
// About 12 dB of drive into a soft clipper: what loud mastering does.
const limited = s => each(s, x => 0.9 * Math.tanh(4 * x / 0.9));

const midi = m => 440 * 2 ** ((m - 69) / 12);
const tone = (f, harmonics = 5) => u => {
  let v = 0;
  for (let h = 1; h <= harmonics; h++) v += Math.sin(TAU * f * h * u) / h;
  return v;
};

function pads(seconds = 16) {
  const s = canvas(seconds);
  for (let t = 0; t < seconds; t += 2) for (const m of [57, 60, 64]) {
    put(s, t, 2, u => tone(midi(m))(u) * 0.15 * Math.min(1, u * 3, (2 - u) * 3));
  }
  return normalise(s);
}

function plucks(seconds = 16) {
  const s = canvas(seconds), notes = [57, 60, 64, 67, 69, 64];
  for (let k = 0; k * 0.25 < seconds; k++) put(s, k * 0.25, 0.2, u => tone(midi(notes[k % 6]))(u) * Math.exp(-u * 25) * 0.5);
  return normalise(s);
}

/** Clicks with a little body on a 16th grid at 100 bpm; `loose` shifts each by up to that many seconds. */
function timing(loose, seconds = 24) {
  const s = canvas(seconds), rnd = seeded(7), noise = seeded(11), sixteenth = 0.15;
  for (let k = 0; k * sixteenth < seconds - 0.2; k++) {
    if (k % 2 && rnd() < 0.5) continue;
    const t = 0.1 + k * sixteenth + (rnd() * 2 - 1) * loose, accent = k % 4 === 0 ? 1 : 0.6;
    put(s, t, 0.08, u => (noise() * 2 - 1 + Math.sin(TAU * 180 * u)) * Math.exp(-u * 60) * 0.4 * accent);
  }
  const beats = Array.from({ length: Math.floor((seconds - 0.1) / 0.6) + 1 }, (_, i) => 0.1 + i * 0.6);
  return { ...normalise(s), map: { bpm: 100, beats, metre: 4, sections: [{ start: 0, end: seconds }] } };
}

function drums(seconds = 16, bpm = 100) {
  const s = canvas(seconds), noise = seeded(3), beat = 60 / bpm;
  for (let k = 0; k * beat < seconds; k++) {
    const t = k * beat;
    put(s, t, 0.3, u => Math.sin(TAU * (45 * u + 7 * (1 - Math.exp(-u * 30)))) * Math.exp(-u * 9) * 0.8);
    if (k % 2) put(s, t, 0.2, u => (noise() * 2 - 1) * Math.exp(-u * 18) * 0.4);
    for (const h of [0, 0.5]) put(s, t + h * beat, 0.05, u => (noise() * 2 - 1) * Math.exp(-u * 70) * 0.2);
  }
  return normalise(s);
}

function stereo(spread, seconds = 12) {
  const s = canvas(seconds);
  [57, 61, 64, 69].forEach((m, i) => {
    const pan = i % 2 ? spread : -spread;
    put(s, 0, seconds, u => tone(midi(m))(u + i * 0.001) * 0.1, 1 - pan, 1 + pan);
  });
  return normalise(s);
}

/** The same hits, dying fast (dry) or slowly (a long room). */
function hits(decay, seconds = 16) {
  const s = canvas(seconds), noise = seeded(5);
  for (let t = 0.2; t < seconds - 1; t += 1.5) put(s, t, 1.5, u => (noise() * 2 - 1) * Math.exp(-u / decay) * 0.5);
  return normalise(s);
}

function colour(harmonics, root, seconds = 12) {
  const s = canvas(seconds);
  for (let t = 0; t < seconds; t += 0.5) put(s, t, 0.45, u => tone(midi(root), harmonics)(u) * Math.exp(-u * 4) * 0.3);
  return normalise(s);
}

/** A I-IV-V-I or i-iv-v-i cycle with a melody on chord notes. */
function harmony(third, seconds = 16, chordSeconds = 2) {
  const s = canvas(seconds), chords = [[0, third], [5, third], [7, third], [0, third]];
  for (let k = 0; k * chordSeconds < seconds; k++) {
    const [root, t3] = chords[k % 4];
    for (const step of [0, t3, 7, 12]) put(s, k * chordSeconds, chordSeconds, u => tone(midi(57 + root + step), 4)(u) * 0.1);
    put(s, k * chordSeconds, chordSeconds, tone(midi(45 + root), 3), 0.2);
  }
  const beats = Array.from({ length: seconds * 2 + 1 }, (_, i) => i * 0.5);
  return { ...normalise(s), map: { bpm: 120, beats, metre: 4, sections: [{ start: 0, end: seconds }] } };
}

/** A voice-like line: held notes with slides and vibrato, over soft low drums. */
function singing(seconds = 16) {
  const s = canvas(seconds), notes = [64, 67, 69, 71, 67, 62];
  let phase = 0, pitch = notes[0];
  put(s, 0, seconds, u => {
    const target = notes[Math.floor(u / 0.8) % notes.length];
    pitch += (target - pitch) * 0.0015;
    phase += midi(pitch + 0.35 * Math.sin(TAU * 5.5 * u)) / SR;
    let v = 0;
    for (let h = 1; h <= 7; h++) v += Math.sin(TAU * h * phase) / h;
    return v * 0.3 * (0.75 + 0.25 * Math.cos(TAU * u / 0.4));
  });
  for (let t = 0; t < seconds; t += 0.8) put(s, t, 0.2, u => Math.sin(TAU * 60 * u) * Math.exp(-u * 15) * 0.2);
  return normalise(s);
}

/** Short bursts of noisy, jumping pitch, like quick speech. */
function rapping(perSecond, seconds = 16) {
  const s = canvas(seconds), rnd = seeded(13);
  for (let t = 0; t < seconds; t += 1 / perSecond) {
    const f = 140 + rnd() * 120, bend = (rnd() - 0.5) * 12, breath = seeded(1 + Math.floor(rnd() * 1e6));
    put(s, t, 0.7 / perSecond, u => {
      const phase = f * (u + bend * u * u / 2);
      let v = 0;
      for (let h = 1; h <= 10; h++) v += Math.sin(TAU * h * phase) / Math.sqrt(h);
      return (v * 0.12 + (breath() - 0.5) * 0.5) * Math.min(1, u * 80, (0.7 / perSecond - u) * 80);
    });
  }
  return normalise(s);
}

/** Half soft, half loud: known to differ by 20 dB. */
function steps(quiet, seconds = 24) {
  const s = canvas(seconds);
  for (let t = 0; t < seconds; t += 0.5) {
    const level = t < seconds / 2 ? quiet : 1;
    put(s, t, 0.45, u => tone(220)(u) * Math.exp(-u * 3) * 0.4 * level);
  }
  const half = seconds / 2, sections = [{ start: 0, end: half }, { start: half, end: seconds }];
  return { ...normalise(s), map: { bpm: 120, beats: [], sections } };
}

/** All twelve notes in turn, equally: there is no key to find. */
function chromatic(seconds = 12) {
  const s = canvas(seconds);
  for (let k = 0; k * 0.25 < seconds; k++) put(s, k * 0.25, 0.24, u => tone(midi(57 + (k * 7) % 12), 1)(u) * 0.4);
  return normalise(s);
}

function hiss(seconds = 12) {
  const s = canvas(seconds), noise = seeded(17);
  put(s, 0, seconds, () => (noise() * 2 - 1) * 0.5);
  return normalise(s);
}

const run = s => measure(s.L, s.R, SR, s.map || analyse(s.L, s.R, SR)).song;
const cache = new Map();
const of = (name, make) => {
  if (!cache.has(name)) {
    const s = make(), map = s.map || analyse(s.L, s.R, SR), x = { ...s, map };
    cache.set(name, { plain: run(x), quiet: run(quieter(x)), loud: run(limited(x)) });
  }
  return cache.get(name);
};

const S = {
  pads: () => of('pads', pads), plucks: () => of('plucks', plucks), drums: () => of('drums', drums),
  tight: () => of('tight', () => timing(0)), loose: () => of('loose', () => timing(0.06)),
  wide: () => of('wide', () => stereo(0.8)), mono: () => of('mono', () => stereo(0)),
  dry: () => of('dry', () => hits(0.04)), wet: () => of('wet', () => hits(0.5)),
  dark: () => of('dark', () => colour(2, 40)), bright: () => of('bright', () => colour(12, 72)),
  major: () => of('major', () => harmony(4)), minor: () => of('minor', () => harmony(3)),
  sung: () => of('sung', () => singing()), rap: () => of('rap', () => rapping(6)), slow: () => of('slow', () => rapping(2.5)),
  flat: () => of('flat', () => steps(1)), stepped: () => of('stepped', () => steps(0.1)),
  hiss: () => of('hiss', hiss), chromatic: () => of('chromatic', chromatic)
};

/** `more` must beat `less` by at least `gap`, and neither gain nor limiting may move either by `share` of the difference. */
function separates(name, more, less, gap, { gain = 0.1, limit = 0.34 } = {}) {
  test(`${name}: ${more} above ${less}, through mastering`, t => {
    const a = S[more](), b = S[less](), diff = a.plain[name] - b.plain[name];
    const moved = key => Math.max(Math.abs(a[key][name] - a.plain[name]), Math.abs(b[key][name] - b.plain[name])) / Math.abs(diff);
    const g = moved('quiet'), l = moved('loud');
    t.diagnostic(`${more} ${a.plain[name].toFixed(3)}, ${less} ${b.plain[name].toFixed(3)}; ` +
      `moved by gain ${(g * 100).toFixed(0)}%, ` +
      `by limiting ${(l * 100).toFixed(0)}% of the difference`);
    assert.ok(diff > gap, `difference ${diff}`);
    assert.ok(g <= gain, `gain moves it ${g}`);
    assert.ok(l <= limit, `limiting moves it ${l}`);
  });
}

separates('held', 'pads', 'plucks', 0.5);
separates('attack', 'plucks', 'pads', 300);
separates('onsets', 'plucks', 'pads', 2.5);
separates('percussive', 'drums', 'pads', 0.4);
separates('pulse', 'tight', 'loose', 0.2);
separates('strict', 'tight', 'loose', 0.45);
separates('width', 'wide', 'mono', 15);
separates('echo', 'wet', 'dry', 0.8);
separates('bright', 'bright', 'dark', 800);
separates('bass', 'dark', 'bright', 15);
separates('rough', 'hiss', 'pads', 12);
separates('major', 'major', 'minor', 1);
separates('tonal', 'major', 'chromatic', 0.5);
separates('changes', 'major', 'pads', 0.5);
separates('sung', 'sung', 'drums', 0.5);
separates('glide', 'sung', 'rap', 0.4);
separates('syllables', 'rap', 'slow', 2);
// Loudness differences are exactly what a limiter removes: only gain is promised, the loss is printed.
separates('range', 'stepped', 'flat', 12, { limit: 1 });
separates('contrast', 'stepped', 'flat', 12, { limit: 1 });

test('onset rate, contrast and syllable rate match the known values', () => {
  assert.ok(Math.abs(S.plucks().plain.onsets - 4) < 0.3, `${S.plucks().plain.onsets} for 4`);
  assert.ok(Math.abs(S.stepped().plain.contrast - 20) < 2, `${S.stepped().plain.contrast} for 20`);
  assert.ok(Math.abs(S.rap().plain.syllables - 6) < 1.2, `${S.rap().plain.syllables} for 6`);
  assert.equal(S.mono().plain.width, -40);
  // A decay with time constant tau falls 20 dB in tau * ln(10).
  assert.ok(Math.abs(S.wet().plain.echo - 1.15) < 0.15, `${S.wet().plain.echo} for 1.15`);
  assert.ok(Math.abs(S.dry().plain.echo - 0.092) < 0.02, `${S.dry().plain.echo} for 0.092`);
});

test('felt tempo survives a map at half or double time', () => {
  const s = drums(16, 92);
  for (const bpm of [46, 92, 184]) {
    const m = measure(s.L, s.R, SR, { bpm, beats: [], sections: [] });
    assert.ok(Math.abs(m.song.tempo - 92) < 1, `${m.song.tempo} from ${bpm}`);
  }
});

test('parts follow the sections and each is measured by itself', () => {
  const a = pads(12), b = drums(12), s = canvas(24);
  s.L.set(a.L); s.L.set(b.L, a.L.length); s.R.set(a.R); s.R.set(b.R, a.R.length);
  const map = { bpm: 100, beats: [], sections: [{ start: 0, end: 12 }, { start: 12, end: 24 }] };
  const m = measure(s.L, s.R, SR, map);
  assert.equal(m.v, 1);
  assert.deepEqual(m.parts.map(p => [p.start, p.end]), [[0, 12], [12, 24]]);
  assert.deepEqual(Object.keys(m.parts[0]).slice(2), Object.keys(m.song));
  assert.ok(m.parts[1].percussive - m.parts[0].percussive > 0.4);
  assert.ok(m.parts[0].held - m.parts[1].held > 0.5);
});

test('silence, mono, two seconds, a few samples and another sample rate stay finite', () => {
  const two = drums(2), noise = seeded(9), cases = [
    [new Float32Array(SR * 10), null, SR], [two.L, two.R, SR], [two.L, two.L, SR], [new Float32Array(100), null, SR],
    [Float32Array.from({ length: 44100 * 3 }, () => noise() - 0.5), null, 44100]
  ];
  for (const [L, R, sr] of cases) {
    const m = measure(L, R || L, sr, analyse(L, R || L, sr));
    for (const o of [m.song, ...m.parts]) for (const [k, v] of Object.entries(o)) assert.ok(Number.isFinite(v), `${k} ${v}`);
  }
  const silence = measure(new Float32Array(SR * 5), new Float32Array(SR * 5), SR, { bpm: 120, beats: [0, 0.5, 1, 1.5] }).song;
  const none = ['onsets', 'percussive', 'pulse', 'strict', 'sung', 'glide', 'syllables', 'tonal', 'range'];
  for (const k of none) assert.equal(silence[k], 0, k);
});
