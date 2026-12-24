import { test } from 'node:test';
import assert from 'node:assert/strict';
import { whale, fish, jelly } from '../static/muviz/engine/grow/creatures.js';
import { KIND } from '../static/muviz/engine/grow/shape.js';
import { dice } from '../static/muviz/voyage/maths.js';

const LAWS = [
  'order',
  'hardness',
  'growth',
  'age',
  'gravity',
  'density',
  'openness',
  'scale',
  'wetness',
  'warmth',
  'darkness',
  'restlessness',
];
const all = (v) => Object.fromEntries(LAWS.map((k) => [k, v]));
const CASES = [{}, all(0), all(1), { ...all(1), order: 0, scale: 0 }, { ...all(0), growth: 1, age: 1 }];
const triangles = (m) => m.index.length / 3;
const box = (m) =>
  [0, 1, 2].map((c) => {
    let lo = Infinity,
      hi = -Infinity;
    for (let k = c; k < m.position.length; k += 3) {
      lo = Math.min(lo, m.position[k]);
      hi = Math.max(hi, m.position[k]);
    }
    return [lo, hi];
  });

/** Share of faces that are empty, or thinner than one part in two hundred of their longest side. */
function thin(m) {
  let bad = 0;
  for (let k = 0; k < m.index.length; k += 3) {
    const [a, b, c] = [0, 1, 2].map((q) => m.position.subarray(m.index[k + q] * 3, m.index[k + q] * 3 + 3));
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
      v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const twice = Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]);
    const long = Math.max(Math.hypot(...u), Math.hypot(...v), Math.hypot(c[0] - b[0], c[1] - b[1], c[2] - b[2]));
    if (!(twice > 1e-10) || twice / (long * long) < 0.005) bad++;
  }
  return bad / triangles(m);
}

function sound(m, what) {
  for (const name of ['position', 'normal', 'tone'])
    assert.ok(m[name].every(Number.isFinite), `${what}: ${name} has a number that is not finite`);
  for (let k = 0; k < m.normal.length; k += 3)
    assert.ok(Math.abs(Math.hypot(m.normal[k], m.normal[k + 1], m.normal[k + 2]) - 1) < 1e-3, `${what}: a normal is not of length 1`);
  const corners = m.position.length / 3;
  assert.ok(
    m.index.every((i) => i < corners),
    `${what}: an index points nowhere`,
  );
}

test('the same seed gives the same creature', () => {
  for (const make of [whale, fish, jelly]) {
    const a = make(dice(5), { age: 0.8 }),
      b = make(dice(5), { age: 0.8 }),
      c = make(dice(6), { age: 0.8 });
    assert.deepEqual(a, b);
    assert.notDeepEqual(a.position, c.position);
  }
});

test('every creature is finite, has whole faces and keeps to its budget', () => {
  const budgets = [
    [whale, 1, 25000, 60000],
    [whale, 0, 500, 2500],
    [fish, 1, 60, 200],
    [fish, 0, 16, 60],
    [jelly, 1, 2000, 6000],
    [jelly, 0, 100, 700],
  ];
  for (const [make, detail, low, high] of budgets) {
    for (const [n, laws] of CASES.entries()) {
      for (const seed of [1, 7, 23]) {
        const m = make(dice(seed), laws, { detail }),
          what = `${make.name} detail ${detail} laws ${n} seed ${seed}`;
        sound(m, what);
        assert.ok(triangles(m) >= low && triangles(m) <= high, `${what}: ${triangles(m)} triangles`);
        // the far jelly is all hair-thin ribbons, so it is allowed a little more
        assert.ok(thin(m) <= (make === jelly && !detail ? 0.03 : 0.01), `${what}: ${(thin(m) * 100).toFixed(2)}% thin faces`);
      }
    }
  }
});

test('the whale is as long as asked, lies along z with its middle at the origin, and hangs no lower than a whale', () => {
  for (const length of [24, 12]) {
    const m = whale(dice(3), {}, { length }),
      [x, y, z] = box(m),
      k = length / 24;
    assert.equal(m.length, length);
    assert.ok(Math.abs(z[1] - 12 * k) < 0.35 * k && Math.abs(z[0] + 12 * k) < 0.35 * k, `z runs ${z}`);
    assert.ok(x[1] - x[0] > 7 * k && x[1] - x[0] < 13 * k, `width ${x}`);
    assert.ok(y[1] - y[0] > 4.5 * k && y[1] - y[0] < 8 * k, `height ${y}`);
  }
});

test('the whale has 12 to 30 lamps, each on its skin', () => {
  for (const laws of CASES) {
    for (const detail of [0, 1]) {
      const m = whale(dice(9), laws, { detail });
      assert.ok(m.lights.length >= 12 && m.lights.length <= 30, `${m.lights.length} lights`);
      for (const light of m.lights) {
        let near = Infinity;
        for (let k = 0; k < m.position.length / 3; k++) {
          if (Math.round(m.tone[k * 4]) === KIND.lamp)
            near = Math.min(
              near,
              Math.hypot(light[0] - m.position[k * 3], light[1] - m.position[k * 3 + 1], light[2] - m.position[k * 3 + 2]),
            );
        }
        assert.ok(near < (detail ? 0.25 : 0.4), `a light with no lamp: ${near}`);
      }
    }
  }
});

test('the whale body has no hole: every edge of its sheet is shared by two faces', () => {
  // The body is the first sheet built; its corners carry one luck. Weld by place, then count the edges.
  const m = whale(dice(4), {}),
    luck = m.tone[2],
    edges = new Map(),
    key = (i) => [0, 1, 2].map((c) => m.position[i * 3 + c].toFixed(4)).join();
  for (let k = 0; k < m.index.length; k += 3) {
    const f = [m.index[k], m.index[k + 1], m.index[k + 2]];
    if (f.some((i) => m.tone[i * 4 + 2] !== luck)) continue;
    for (let q = 0; q < 3; q++) {
      const a = key(f[q]),
        b = key(f[(q + 1) % 3]);
      if (a === b) continue;
      const e = a < b ? `${a}|${b}` : `${b}|${a}`;
      edges.set(e, (edges.get(e) || 0) + 1);
    }
  }
  assert.ok(edges.size > 10000);
  assert.equal([...edges.values()].filter((n) => n !== 2).length, 0);
});

test('each law that shapes a creature changes it', () => {
  const same = (a, b) =>
    a.position.length === b.position.length && a.position.every((v, i) => v === b.position[i]) && a.tone.every((v, i) => v === b.tone[i]);
  for (const law of [
    'order',
    'hardness',
    'growth',
    'age',
    'gravity',
    'density',
    'openness',
    'scale',
    'warmth',
    'darkness',
    'restlessness',
  ]) {
    assert.ok(!same(whale(dice(2), { [law]: 0.1 }), whale(dice(2), { [law]: 0.9 })), `${law} does nothing to the whale`);
  }
  for (const law of ['hardness', 'gravity', 'warmth', 'restlessness'])
    assert.ok(!same(fish(dice(2), { [law]: 0.1 }), fish(dice(2), { [law]: 0.9 })), `${law} does nothing to the fish`);
  for (const law of ['gravity', 'density', 'age', 'restlessness', 'hardness'])
    assert.ok(!same(jelly(dice(2), { [law]: 0.1 }), jelly(dice(2), { [law]: 0.9 })), `${law} does nothing to the jelly`);
});
