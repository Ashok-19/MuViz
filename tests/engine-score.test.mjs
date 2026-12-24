import test from 'node:test';
import assert from 'node:assert/strict';
import { analyse } from '../static/muviz/analyse.js';
import { SongEar } from '../static/muviz/listen.js';
import { Score, RINGS, accents } from '../static/muviz/engine/score.js';
import { arcOf } from '../static/muviz/engine/director.js';
import { Way } from '../static/muviz/engine/stage/way.js';
import { EDM, BALLAD, SR } from './synth.mjs';

const songs = [EDM, BALLAD].map((make) => { const s = make(), map = analyse(s.L, s.R, SR), way = new Way(map, 5); return { map, way, score: new Score(map, arcOf(map.sections), way) }; });

test('of drums that follow each other quickly the strongest is kept, and never more than about three a second', () => {
  assert.deepEqual(accents([1, 1.1, 1.2, 2], (t) => (t === 1.1 ? 1 : 0.8), [1.1, 2], 0.3).map((h) => h.t), [1.1, 2]);
  for (const { score } of songs) for (const list of [score.kicks, score.snares]) for (let i = 1; i < list.length; i++) assert.ok(list[i].t - list[i - 1].t >= 0.27);
});

test('a hit is seen at once and gone within a beat', () => {
  const { score, map } = songs[0], hit = score.kicks.find((h, i) => h.force > 0.6 && (score.kicks[i + 1]?.t ?? 99) - h.t > 0.35); assert.ok(hit);
  assert.ok(score.push([hit], hit.t + 1 / 30, score.fade) > hit.force * 0.7, 'too late'); assert.ok(score.push([hit], hit.t + 60 / map.bpm, score.fade) < hit.force * 0.3, 'it stays'); assert.equal(score.push([hit], hit.t - 0.02, score.fade), 0);
});

test('any moment gives real numbers, and the same ones whether played or jumped to', () => {
  for (const { score, map } of songs) { const ear = new SongEar(map), again = new SongEar(map); for (let t = 0; t < map.duration; t += 0.37) { const s = score.at(t, ear.update(t, 1 / 30)); for (const k of ['much', 'swell', 'burst', 'hit', 'answer', 'voice', 'hat', 'low', 'woken']) assert.ok(Number.isFinite(s[k]) && s[k] >= 0, k); assert.ok(s.rings.length <= RINGS); for (const r of s.rings) assert.ok(Object.values(r).every(Number.isFinite)); }
    const t = map.duration * 0.6; assert.deepEqual(score.at(t, ear.update(t, 1 / 30)).rings, score.at(t, again.update(t, 1 / 30)).rings); }
});

test('those who walk put a foot down on every beat', () => {
  const { map } = songs[0], step = 1.4, way = new Way(map, 5, { slow: 1.6, fast: 3.6, step });
  for (const t of map.beats) { if (t < 0.3 || t > map.duration - 0.3) continue; const n = way.at(t).far / step; assert.ok(Math.abs(n - Math.round(n)) < 0.12, `${t} s: ${n.toFixed(2)} steps`); }
});
