import test from 'node:test';
import assert from 'node:assert/strict';
import { analyse } from '../static/muviz/analyse.js';
import { measure } from '../static/muviz/engine/measures.js';
import { FilmPainter, RECIPE } from '../static/muviz/engine/painter.js';
import { buildWorld } from '../static/muviz/engine/world.js';
import { EDM, SR } from './synth.mjs';

const s = EDM(), map = analyse(s.L, s.R, SR); map.measures = measure(s.L, s.R, SR, map);
const painter = () => new FilmPainter({ width: 640, height: 360 }, () => {}), info = { title: 'A made-up song' }, lines = [{ t: 3, w: 'one small light over the water' }];

test('what is kept of a film is plain and small, and brings back the same film', () => {
  const recipe = painter().write({ map, info, lines }), make = (r) => buildWorld({ map, treatment: r.treatment, laws: r.laws, seed: r.seed, lines, traits: r.traits }), world = make(recipe); recipe.shots = world.operator.shots;
  const text = JSON.stringify(recipe), again = JSON.parse(text); assert.equal(again.v, RECIPE); assert.ok(text.length < 80000, `${text.length} letters`);
  const back = make(again); back.operator.shots = again.shots; for (let t = 0; t < map.duration; t += 0.7) { const a = world.operator.at(t), b = back.operator.at(t); assert.deepEqual([a.p, a.f, a.fov], [b.p, b.f, b.fov], `another view at ${t}`); }
});

test('another film can be asked for, and other songs are kept apart', () => {
  const p = painter(), first = p.write({ map, info, lines }), casts = [first.treatment.cast], second = p.write({ map, info: { ...info, others: casts }, lines }); assert.notEqual(second.treatment.cast.hero, first.treatment.cast.hero);
  assert.notEqual(p.write({ map, info: { ...info, again: 1 }, lines }).seed, first.seed); assert.deepEqual(p.write({ map, info, lines }), first);
});
