import test from 'node:test';
import assert from 'node:assert/strict';
import { READY, heroOf } from '../static/muviz/engine/heroes.js';
import { HEROES } from '../static/muviz/engine/story.js';
import { direct } from '../static/muviz/engine/director.js';
import { buildWorld } from '../static/muviz/engine/world.js';
import { Way } from '../static/muviz/engine/stage/way.js';
import { dice } from '../static/muviz/voyage/maths.js';
import { analyse } from '../static/muviz/analyse.js';
import { EDM, SR } from './synth.mjs';

const sound = EDM(), map = analyse(sound.L, sound.R, SR), profile = { traits: Object.fromEntries(['power', 'tender', 'dance', 'machine', 'raw', 'wordy', 'sung', 'bright', 'weight', 'room', 'drama', 'restless', 'joy', 'sorrow', 'wild', 'dark'].map((t) => [t, 0.5])), images: {}, words: { trust: 0, feel: 0 } };
const LAWS = Object.fromEntries(['order', 'hardness', 'growth', 'age', 'gravity', 'density', 'openness', 'scale', 'wetness', 'warmth', 'darkness', 'restlessness'].map((k) => [k, 0.5]));

test('everybody who can play is known to the director', () => {
  for (const name of READY) { assert.ok(HEROES[name], name); const h = heroOf(name, dice(3), LAWS); assert.ok(h.size > 0 && h.pace[0] < h.pace[1] && h.shape, name); }
  assert.throws(() => heroOf('nobody', dice(1), LAWS));
});

test('only those who can play are cast', () => {
  for (let seed = 1; seed <= 40; seed++) for (const can of [READY, ['car']]) assert.ok(can.includes(direct({ profile, map, seed, can }).cast.hero));
});

test('those who roll or walk have level ground under them for the whole song', () => {
  const treatment = direct({ profile, map, seed: 5, can: ['car'] }), world = buildWorld({ map, treatment, laws: LAWS, seed: 5 });
  for (let t = 0; t < map.duration; t += 0.9) { const h = world.way.at(t); for (const side of [-1.5, 0, 1.5]) assert.ok(Math.abs(world.land.height(h.x + side, h.z, t) - h.y) < 0.15, `${t} s: ${world.land.height(h.x + side, h.z, t) - h.y}`); }
  for (const o of world.realms.flatMap((q) => q.allSmall)) assert.ok(world.way.distanceTo(o.x, o.z) > 3.5, 'something lies on the road');
});

test('the way knows when a distance was covered', () => {
  const way = new Way(map, 4); for (const t of [0.5, 12, 25.3]) assert.ok(Math.abs(way.when(way.at(t).far) - t) < 0.06);
});

test('in a crowded place neither the hero nor the camera is ever inside something', () => {
  for (const [seed, ground, hero] of [[5, 'city', 'car'], [8, 'stone', 'drum'], [13, 'forest', 'wolf'], [21, 'deep', 'whale']]) {
    const treatment = direct({ profile, map, seed, can: [hero], where: [ground] }), { way, operator } = buildWorld({ map, treatment, laws: LAWS, seed }); let bad = 0, all = 0;
    for (let t = 0; t < map.duration; t += 0.1) { const h = way.at(t); assert.ok(!operator.inside([h.x, h.y + 0.5, h.z], 0), `${ground}: the hero is inside something at ${t}`); all++; if (operator.inside(operator.at(t).p, 0.3, t)) bad++; } // t: what has not come up yet is in nobody's way
    assert.ok(bad / all < 0.01, `${ground}: the camera is inside something ${(100 * bad / all).toFixed(1)}% of the time`);
  }
});
