import test from 'node:test';
import assert from 'node:assert/strict';
import { analyse } from '../static/muviz/analyse.js';
import { Verse, handOf, rowsOf, spotFor } from '../static/muviz/engine/verse.js';
import { parseLrc } from '../static/muviz/lyrics.js';
import { BALLAD, SR } from './synth.mjs';

const sound = BALLAD(), map = analyse(sound.L, sound.R, SR);
// Made-up lines, in three scripts.
const LINES = [{ t: 2, w: 'one small light over the water' }, { t: 6, w: 'மரம் காற்றில் ஆடும்' }, { t: 9, w: '' }, { t: 12, w: 'नदी के पार एक घर' }, { t: 15, w: 'a very long line of words that nobody could ever read in one short look because it simply goes on and on' }, { t: 21, w: 'one small light over the water' }];

test('every word is there once, whole, in order, and sung within its line', () => {
  const v = new Verse(map, LINES); assert.equal(v.lines.flatMap((l) => l.words.map((w) => w.w)).join(' '), LINES.filter((l) => l.w).map((l) => l.w).join(' '));
  let last = -1; for (const l of v.lines) { assert.ok(l.from <= l.t && l.t <= l.end && l.end < l.gone); for (const w of l.words) { assert.ok(w.t > last, w.w); assert.ok(w.t >= l.t - 0.2 && w.t <= l.end + 0.2, `${w.w} at ${w.t}`); last = w.t; } }
});

test('a long line is told in parts, a line that returns weighs more, an empty one ends the one before', () => {
  const v = new Verse(map, LINES), long = v.lines.filter((l) => l.t >= 14.9 && l.t < 20.9); assert.ok(long.length >= 3); for (const l of v.lines) assert.ok(l.words.reduce((n, w) => n + w.w.length + 1, 0) < 55);
  const once = v.lines.find((l) => Math.abs(l.t - 12) < 0.1), again = v.lines.find((l) => l.t === 2); assert.ok(again.force > once.force); assert.ok(v.lines.find((l) => l.t === 6).end <= 9);
  for (let t = 0; t < 30; t += 0.1) assert.ok(v.near(t).filter((l) => l.from <= t).length <= 3, `crowded at ${t}`);
});

test('rows are alike, and nothing in them overlaps', () => {
  for (const widths of [[3], [2, 3, 4], Array.from({ length: 12 }, (_, i) => 1 + (i * 7) % 5)]) { const r = rowsOf(widths); assert.equal(r.at.length, widths.length); r.at.forEach((a, i) => r.at.forEach((b, j) => { if (i < j && a.y === b.y) assert.ok(Math.abs(a.x - b.x) >= (widths[i] + widths[j]) / 2); })); }
});

test('a line stands in the picture, beside the hero and not on it', () => {
  for (const side of [-1, 1]) for (let seed = 1; seed < 30; seed++) {
    const look = () => ({ p: [0, 5, 0], f: [0, 0, 1], u: [0, 1, 0], fov: 40 }), rows = rowsOf([3, 2, 4, 3]), q = spotFor({ rows, force: 0.4, times: [0, 1, 2], look, hero: () => [side * 3, 5, 14], size: 8, free: () => true, ground: () => 0, seed });
    const w2 = rows.wide * q.h * 9 / 16, h2 = rows.high * q.h; assert.ok(Math.abs(q.x) + w2 <= 1 && Math.abs(q.y) + h2 <= 1, 'out of the picture'); assert.ok(q.h >= 0.05, 'too small'); assert.ok(w2 * h2 < 1 / 3, 'too large');
    // The right of the picture is minus x here.
    assert.ok(Math.sign(q.x) === side, `seed ${seed}: on the side of the hero`);
  }
});

test('the lettering follows the character of the song', () => { assert.equal(handOf({ power: 0.95, raw: 0.9 }), 'narrow'); assert.equal(handOf({ joy: 0.95, dance: 0.9 }), 'round'); assert.equal(handOf({ tender: 0.95, room: 0.8 }), 'light'); assert.equal(handOf({}), 'sans'); });

test('a common slip in Tamil text is put right, and right words are left alone', () => { assert.equal(parseLrc('[00:01.00] பாா்க்க மலா்')[0].w, 'பார்க்க மலர்'); assert.equal(parseLrc('[00:01.00] பார்க்க மலர் காடு')[0].w, 'பார்க்க மலர் காடு'); });
