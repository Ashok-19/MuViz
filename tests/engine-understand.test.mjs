import test from 'node:test';
import assert from 'node:assert/strict';
import { profile, makeReader, placeAmong, TRAITS } from '../static/muviz/engine/traits.js';

// A made-up shelf, so that these truths don't depend on the real one.
const names = ['onsets', 'percussive', 'pulse', 'strict', 'tempo', 'held', 'attack', 'bright', 'bass', 'rough', 'width', 'echo', 'range', 'contrast', 'sung', 'glide', 'syllables', 'tonal', 'major', 'changes'];
let seed = 5; const luck = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const rows = [...Array(120)].map(() => names.map((n) => (n === 'tempo' ? 60 + 120 * luck() : n === 'major' ? luck() * 2 - 1 : luck())));
const song = (more) => ({ ...Object.fromEntries(names.map((n) => [n, n === 'tempo' ? 105 : n === 'major' ? 0 : 0.5])), ...more });
const read = makeReader({ names, rows });
const ask = (m, words) => profile({ map: { sections: [{ energy: 0.5 }] }, measures: { song: song(m), parts: [{ start: 0, end: 10, ...song(m) }] }, words, read }).traits;
const ballad = { held: 0.95, glide: 0.9, percussive: 0.05, rough: 0.1, onsets: 0.1, attack: 0.1 }, stormer = { held: 0.05, glide: 0.2, percussive: 0.95, rough: 0.95, onsets: 0.9, attack: 0.95 };
const words = (more) => ({ trust: 1, feel: 0, heat: 0, near: 0.5, images: {}, ...more });

test('a place among others: ends, middle, ties and nonsense', () => {
  assert.equal(placeAmong([1, 2, 3, 4], 0), 0); assert.equal(placeAmong([1, 2, 3, 4], 9), 1); assert.equal(placeAmong([1, 2, 3, 4], 2.5), 0.5);
  assert.equal(placeAmong([2, 2, 2], 2), 0.5); assert.equal(placeAmong([], 3), 0.5); assert.equal(placeAmong([1, 2], NaN), 0.5);
});

test('a ballad is tender and a stormer is powerful, and neither is a little of both', () => {
  const a = ask(ballad), b = ask(stormer);
  assert.ok(a.tender > 0.9 && a.power < 0.1, `ballad: tender ${a.tender}, power ${a.power}`); assert.ok(b.power > 0.9 && b.tender < 0.1, `stormer: power ${b.power}, tender ${b.tender}`);
});

test('traits use their whole range over the shelf', () => {
  const all = rows.map((row) => read(Object.fromEntries(names.map((n, i) => [n, row[i]]))).traits);
  for (const trait of Object.keys(TRAITS)) { const v = all.map((t) => t[trait]).sort((a, b) => a - b); assert.ok(v[12] < 0.2 && v[107] > 0.8, `${trait} stays between ${v[12]} and ${v[107]}`); }
});

test('words move the reading only as far as they are trusted', () => {
  const plain = ask({}), sad = ask({}, words({ feel: -1 })), unsure = ask({}, words({ feel: -1, trust: 0.2 }));
  assert.ok(sad.joy < plain.joy - 0.25 && sad.sorrow > plain.sorrow + 0.25); assert.ok(plain.joy - unsure.joy < 0.15 && unsure.joy < plain.joy);
  assert.deepEqual(ask({}, words({ trust: 0, feel: -1 })), plain);
});

test('every trait of every song stays a real number between 0 and 1', () => {
  for (const m of [{}, ballad, stormer, { held: NaN }, { tempo: 0 }, { bass: 1e9, rough: -1e9 }]) for (const w of [null, words({ feel: 1, heat: 1, near: 1, images: { night: 1, dance: 1 } }), words({ feel: -1, heat: -1, near: 0 })]) for (const [k, v] of Object.entries(ask(m, w))) assert.ok(v >= 0 && v <= 1, `${k} is ${v}`);
});
