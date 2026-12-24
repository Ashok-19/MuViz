import test from 'node:test';
import assert from 'node:assert/strict';
import { analyse } from '../static/muviz/analyse.js';
import { GROUNDS, HOURS } from '../static/muviz/engine/story.js';
import { PLACES } from '../static/muviz/engine/places.js';
import { READY } from '../static/muviz/engine/heroes.js';
import { direct } from '../static/muviz/engine/director.js';
import { lawsOf } from '../static/muviz/engine/laws.js';
import { airOf } from '../static/muviz/engine/air.js';
import { buildWorld } from '../static/muviz/engine/world.js';
import { dice } from '../static/muviz/voyage/maths.js';
import { EDM, SR } from './synth.mjs';

const sound = EDM(), map = analyse(sound.L, sound.R, SR), TRAITS = ['power', 'tender', 'dance', 'machine', 'raw', 'wordy', 'sung', 'bright', 'weight', 'room', 'drama', 'restless', 'joy', 'sorrow', 'wild', 'dark'], profile = { traits: Object.fromEntries(TRAITS.map((t) => [t, 0.5])), images: {}, words: { trust: 0, feel: 0 } };
const LAWS = lawsOf(profile, 'stone');

test('every ground a story can choose is a place of its own', () => {
  assert.deepEqual(Object.keys(PLACES).sort(), Object.keys(GROUNDS).sort());
  const looks = Object.values(PLACES).map((p) => p.tall.map(([make]) => make.name).join() + p.small.map(([make]) => make.name).join() + (p.floor ?? '') + p.fill); assert.equal(new Set(looks).size, looks.length);
});

test('what stands there is whole, finite, the same for the same dice, and light from far away', () => {
  const seen = new Set(); for (const place of Object.values(PLACES)) for (const [make] of [...place.tall, ...place.small]) { if (seen.has(make) || !['spire', 'blades', 'tree', 'grass'].includes(make.name)) continue; seen.add(make);
    const at = (detail) => make(dice(5), LAWS, { height: 30, width: 9, size: 7, detail }), near = at(1), far = at(0), corners = near.position.length / 3;
    for (const list of [near.position, near.normal, near.tone]) for (const v of list) if (!Number.isFinite(v)) assert.fail(`${make.name}: a number that is none`); for (const i of near.index) if (i >= corners) assert.fail(`${make.name}: a face without a corner`);
    assert.deepEqual(near.position, at(1).position); assert.ok(near.index.length / 3 < 26000 && far.index.length / 3 < 1600, make.name); }
  assert.equal(seen.size, 4);
});

test('every place can be built for its heroes, and the hero always stays above the ground', () => {
  for (const ground of Object.keys(PLACES)) { const treatment = direct({ profile, map, seed: 11, can: READY, where: [ground] }), world = buildWorld({ map, treatment, laws: lawsOf(profile, ground), seed: 11 }); assert.deepEqual(world.realms.map((q) => q.ground), [ground]);
    for (let t = 0; t < map.duration; t += 1.3) { const h = world.way.at(t); assert.ok(h.y >= world.land.height(h.x, h.z, t) - 0.3, `${ground}: under the ground at ${t}`); } }
});

test('the hour changes the light everywhere, least of all deep under water', () => {
  const far = (a, b) => ['top', 'level', 'sun'].reduce((n, k) => n + a[k].reduce((m, v, i) => m + Math.abs(v - b[k][i]), 0), 0), change = (ground) => { const all = Object.keys(HOURS).map((hour) => airOf({ cast: { ground, hour } }, LAWS)); for (const a of all) for (const v of [...a.top, ...a.level, ...a.sun, a.tall, a.strength, a.thick, a.span]) assert.ok(Number.isFinite(v)); return all.reduce((n, a) => n + far(a, all[0]), 0); };
  for (const ground of Object.keys(PLACES)) if (ground !== 'deep') assert.ok(change(ground) > change('deep') * 2, ground);
});
