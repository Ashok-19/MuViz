import test from 'node:test';
import assert from 'node:assert/strict';
import { land, rock, rubble, weed, coral, lampPost, wreck } from '../static/muviz/engine/grow/ground.js';
import { dice } from '../static/muviz/voyage/maths.js';

const THINGS = {
  rock: { make: rock, budget: 1500, size: 4 },
  rubble: { make: rubble, budget: 9000, size: 14 },
  weed: { make: weed, budget: 2500, size: 4 },
  coral: { make: coral, budget: 5000, size: 3 },
  lampPost: { make: lampPost, budget: 2500, size: 6 },
  wreck: { make: wreck, budget: 15000, size: 14 },
};
const NAMES = ['order', 'hardness', 'growth', 'age', 'gravity', 'density', 'openness', 'scale', 'wetness', 'restlessness'];
const lawsOf = (seed) => {
  const r = dice(seed * 77 + 3);
  return Object.fromEntries(NAMES.map((name) => [name, r()]));
};
const extremes = (v) => Object.fromEntries(NAMES.map((name) => [name, v]));
const LAWS = [{}, extremes(0), extremes(1), lawsOf(1), lawsOf(2), lawsOf(3)];

const finite = (array) => array.every(Number.isFinite);
/** The share of triangles with next to no area. */
function thin(shape) {
  const P = shape.position,
    I = shape.index;
  let bad = 0;
  for (let k = 0; k < I.length; k += 3) {
    const [a, b, c] = [I[k] * 3, I[k + 1] * 3, I[k + 2] * 3];
    const u = [0, 1, 2].map((i) => P[b + i] - P[a + i]),
      v = [0, 1, 2].map((i) => P[c + i] - P[a + i]);
    const area = Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2;
    if (area < 1e-7) bad++;
  }
  return bad / (I.length / 3);
}
function span(shape) {
  const low = [Infinity, Infinity, Infinity],
    high = [-Infinity, -Infinity, -Infinity];
  shape.position.forEach((v, k) => {
    low[k % 3] = Math.min(low[k % 3], v);
    high[k % 3] = Math.max(high[k % 3], v);
  });
  return { low, wide: high.map((v, k) => v - low[k]) };
}

for (const [name, { make, budget, size }] of Object.entries(THINGS)) {
  test(`${name}: sound, within budget and of the size asked, under any laws`, () => {
    for (const [i, laws] of LAWS.entries()) {
      for (const detail of [1, 0]) {
        const shape = make(dice(10 + i), laws, { size, detail }),
          count = shape.index.length / 3;
        assert.ok(count > 0 && count <= budget * (detail ? 1 : 0.1), `${name} detail ${detail} has ${count} triangles`);
        assert.ok(finite(shape.position) && finite(shape.normal) && finite(shape.tone), 'every number is finite');
        assert.ok(shape.index.every((k) => k < shape.position.length / 3));
        assert.ok(thin(shape) < 0.01, `${name}: ${(thin(shape) * 100).toFixed(1)}% of faces are empty`);
        const { low, wide } = span(shape),
          most = Math.max(...wide);
        assert.ok(most > size * 0.5 && most < size * 1.7, `${name} asked ${size} m, got ${most.toFixed(1)} m`);
        assert.ok(low[1] <= 0.01 && low[1] > -size * 0.12, `${name} stands on the ground, lowest point ${low[1].toFixed(2)}`);
      }
    }
  });

  test(`${name}: the same seed gives the same shape, and the laws change it`, () => {
    const a = make(dice(5), lawsOf(4), { size }),
      b = make(dice(5), lawsOf(4), { size }),
      c = make(dice(5), lawsOf(9), { size });
    assert.deepEqual(a.position, b.position);
    assert.deepEqual(a.tone, b.tone);
    assert.notDeepEqual(a.position, c.position);
  });
}

const route = (z) => 70 * Math.sin(z / 180) + 25 * Math.sin(z / 67);

test('land: the way along the path stays low and open, with higher ground beside it', () => {
  for (const [i, laws] of LAWS.entries()) {
    const L = land(dice(20 + i), laws, { path: route });
    let inside = -Infinity,
      beside = 0,
      count = 0;
    for (let z = -300; z <= 4000; z += 7) {
      for (let off = -13; off <= 13; off += 2) inside = Math.max(inside, L.height(route(z) + off, z));
      for (const off of [-90, 90]) {
        beside += L.height(route(z) + off, z);
        count++;
      }
    }
    assert.ok(inside < 3.5, `something ${inside.toFixed(1)} m high stands in the way`);
    assert.ok(beside / count > Math.max(2, inside), `the sides average only ${(beside / count).toFixed(1)} m`);
  }
});

test('land: goes on far from the path, without repeating, and every number is finite', () => {
  const L = land(dice(3), lawsOf(5), { path: route });
  const line = (x, z) => Array.from({ length: 64 }, (_, k) => L.height(x + k * 3, z));
  for (const [x, z] of [
    [-5000, -300],
    [5000, 4000],
    [0, 2000],
  ]) {
    const here = line(x, z);
    assert.ok(here.every(Number.isFinite));
    assert.ok(Math.max(...here) - Math.min(...here) > 0.05, 'the land does not run out into a flat');
    assert.notDeepEqual(here, line(x + 1024, z));
    assert.ok(Number.isFinite(L.slope(x, z)));
  }
});

test('land: a patch agrees with height, meets its neighbours exactly and faces upwards', () => {
  const L = land(dice(8), lawsOf(6), { path: route }),
    a = L.patch(-64, 900, 64, 64),
    b = L.patch(0, 900, 64, 64);
  for (let k = 0; k < a.position.length; k += 3) assert.equal(a.position[k + 1], Math.fround(L.height(a.position[k], a.position[k + 2])));
  for (let j = 0; j <= 64; j++) {
    const east = (j * 65 + 64) * 3,
      west = j * 65 * 3;
    assert.deepEqual(a.position.slice(east, east + 3), b.position.slice(west, west + 3));
    a.normal.slice(east, east + 3).forEach((v, k) => assert.ok(Math.abs(v - b.normal[west + k]) < 1e-5));
  }
  for (let k = 0; k < a.index.length; k += 3) {
    const [p, q, r] = [a.index[k] * 3, a.index[k + 1] * 3, a.index[k + 2] * 3],
      P = a.position;
    assert.ok((P[q + 2] - P[p + 2]) * (P[r] - P[p]) - (P[q] - P[p]) * (P[r + 2] - P[p + 2]) > 0, 'anticlockwise from above');
  }
  assert.ok(finite(a.position) && finite(a.normal) && finite(a.tone));
});

test('land: the same seed gives the same land, and the laws change it', () => {
  const at = (L) => Array.from({ length: 80 }, (_, k) => L.height(-120 + k * 3, k * 11));
  assert.deepEqual(at(land(dice(2), lawsOf(7))), at(land(dice(2), lawsOf(7))));
  for (const name of ['hardness', 'openness', 'age', 'wetness', 'scale']) {
    assert.notDeepEqual(at(land(dice(2), { [name]: 0.1 })), at(land(dice(2), { [name]: 0.9 })), `${name} changes the land`);
  }
});

test('land: height is quick enough to ask for often', () => {
  const L = land(dice(4), lawsOf(8), { path: route });
  let sum = 0;
  for (let i = 0; i < 50000; i++) sum += L.height((i % 331) - 160, i % 4001);
  const start = performance.now();
  for (let i = 0; i < 200000; i++) sum += L.height((i % 331) - 160, i % 4001);
  const each = ((performance.now() - start) / 200000) * 1000;
  assert.ok(Number.isFinite(sum));
  assert.ok(each < 6, `${each.toFixed(2)} microseconds, with room for a busy machine`);
});
