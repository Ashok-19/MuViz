import test from 'node:test';
import assert from 'node:assert/strict';
import { tower, bridge, gate, landmark } from '../static/muviz/engine/grow/structures.js';
import { KIND } from '../static/muviz/engine/grow/shape.js';
import { dice } from '../static/muviz/voyage/maths.js';

const NAMES = [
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
const every = (v) => Object.fromEntries(NAMES.map((k) => [k, v]));
const MAKE = { tower, bridge, gate, landmark };
/** [most triangles near, most far]. */
const BUDGET = { tower: [60000, 1500], bridge: [20000, 1500], gate: [45000, 2600], landmark: [110000, 2600] };

// Laws that once broke something, the two corners of the cube, then plenty of chance.
const chanceLaws = dice(99);
const LAWS = [
  {},
  every(0),
  every(1),
  {
    order: 0.47,
    hardness: 0.41,
    growth: 0.61,
    age: 0.74,
    gravity: 0.69,
    density: 0.37,
    openness: 0.67,
    scale: 0.62,
    wetness: 1,
    warmth: 0.45,
    darkness: 0.8,
    restlessness: 0.26,
  },
  ...Array.from({ length: 60 }, () =>
    Object.fromEntries(
      NAMES.map((k) => {
        const x = chanceLaws();
        return [k, x < 0.15 ? 0 : x > 0.85 ? 1 : chanceLaws()];
      }),
    ),
  ),
];

/** Looks at every face once. */
function survey(shape) {
  const P = shape.position,
    I = shape.index;
  let thin = 0,
    lit = 0,
    low = Infinity,
    high = -Infinity,
    wide = 0;
  for (let k = 0; k < P.length; k += 3) {
    low = Math.min(low, P[k + 1]);
    high = Math.max(high, P[k + 1]);
    wide = Math.max(wide, Math.abs(P[k]));
  }
  for (let k = 0; k < I.length; k += 3) {
    const a = I[k] * 3,
      b = I[k + 1] * 3,
      c = I[k + 2] * 3;
    const ux = P[b] - P[a],
      uy = P[b + 1] - P[a + 1],
      uz = P[b + 2] - P[a + 2],
      vx = P[c] - P[a],
      vy = P[c + 1] - P[a + 1],
      vz = P[c + 2] - P[a + 2];
    const area = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
    const long = Math.max(ux * ux + uy * uy + uz * uz, vx * vx + vy * vy + vz * vz, (vx - ux) ** 2 + (vy - uy) ** 2 + (vz - uz) ** 2);
    if (area < 1e-5 || long / (2 * area) > 60) thin++;
    if (shape.tone[I[k] * 4] === KIND.lit) lit++;
  }
  return { triangles: I.length / 3, thin: thin / (I.length / 3), lit, low, high, wide };
}

for (const [name, make] of Object.entries(MAKE)) {
  test(`${name}: every seed and law set gives a whole, finite thing within budget, near and far`, () => {
    // the landmark is the slowest, and there is only ever one of it: fewer sets are enough
    const sets = name === 'landmark' ? LAWS.slice(0, 24) : LAWS;
    sets.forEach((laws, i) => {
      for (const detail of [1, 0]) {
        const id = `${name}, set ${i}, detail ${detail}`,
          shape = make(dice(i * 7 + 1), laws, { detail });
        for (const list of [shape.position, shape.normal, shape.tone]) assert.ok(list.every(Number.isFinite), id);
        assert.ok(
          shape.index.every((n) => n < shape.position.length / 3),
          id,
        );
        const s = survey(shape);
        assert.ok(s.triangles > 100 && s.triangles <= BUDGET[name][detail ? 0 : 1], `${id}: ${s.triangles} triangles`);
        assert.ok(s.thin <= 0.01, `${id}: ${(s.thin * 100).toFixed(1)}% slivers`);
        assert.ok(s.lit > 0 || name === 'bridge', `${id}: not one lit window`);
      }
    });
  });
}

test('the same seed and laws give the same shape, another seed a different one', () => {
  for (const [name, make] of Object.entries(MAKE))
    for (const detail of [1, 0]) {
      const a = make(dice(5), {}, { detail }),
        b = make(dice(5), {}, { detail }),
        c = make(dice(6), {}, { detail });
      for (const key of ['position', 'normal', 'tone', 'index']) assert.deepEqual(a[key], b[key], `${name} ${key}`);
      assert.notDeepEqual(a.position, c.position, name);
    }
});

test('sizes are as asked', () => {
  for (let seed = 1; seed <= 12; seed++) {
    for (const [height, width] of [
      [24, 9],
      [60, 18],
      [110, 26],
    ]) {
      const s = survey(tower(dice(seed), {}, { height, width }));
      assert.ok(Math.abs(s.high - height) < height * 0.06, `tower ${seed}: ${s.high} for ${height}`);
      assert.ok(s.low > -0.75, `tower ${seed} reaches ${s.low} under the ground`);
      assert.ok(s.wide > width * 0.3 && s.wide < width * 1.6, `tower ${seed}: half width ${s.wide} for ${width}`);
    }
    const g = survey(gate(dice(seed), {}, { width: 40, height: 45 })),
      l = survey(landmark(dice(seed), {}, { height: 160 }));
    assert.ok(g.wide > 17 && g.wide < 27 && g.high > 34 && g.high < 50, `gate ${seed}: ${g.wide} x ${g.high}`);
    assert.ok(l.high > 148 && l.high < 176, `landmark ${seed}: ${l.high}`);
    const b = bridge(dice(seed), {}, { length: 70 }),
      z = b.position.filter((_, k) => k % 3 === 2);
    assert.ok(Math.min(...z) > -4 && Math.min(...z) < 1 && Math.abs(Math.max(...z) - 70) < 4, `bridge ${seed}`);
  }
});

test('one can fly through every gate', () => {
  for (let seed = 1; seed <= 40; seed++) {
    const P = gate(dice(seed), LAWS[seed], { width: 40, height: 45 }).position;
    // a box somewhere near the middle is free all the way through
    const free = [-4, -2, 0, 2, 4].some((x) => {
      for (let k = 0; k < P.length; k += 3) if (Math.abs(P[k] - x) < 4 && P[k + 1] > 5 && P[k + 1] < 17) return false;
      return true;
    });
    assert.ok(free, `gate ${seed} is blocked`);
  }
});

test('the far tower keeps the outline and the lights of the near one', () => {
  for (let seed = 1; seed <= 10; seed++) {
    const laws = { age: 0.2, growth: seed % 3 ? 0.2 : 0.9 },
      near = tower(dice(seed), laws),
      far = tower(dice(seed), laws, { detail: 0 });
    const a = survey(near),
      b = survey(far);
    assert.ok(Math.abs(a.high - b.high) < 2 && Math.abs(a.wide - b.wide) < 5, `seed ${seed}`);
    const centres = (s) => {
      const out = [];
      for (let k = 0; k < s.index.length; k += 3)
        if (s.tone[s.index[k] * 4] === KIND.lit)
          out.push(
            [0, 1, 2].map(
              (j) => (s.position[s.index[k] * 3 + j] + s.position[s.index[k + 1] * 3 + j] + s.position[s.index[k + 2] * 3 + j]) / 3,
            ),
          );
      return out;
    };
    const N = centres(near),
      F = centres(far),
      found = F.filter((f) => N.some((n) => Math.hypot(n[0] - f[0], n[1] - f[1], n[2] - f[2]) < 2.5));
    assert.ok(F.length > 30 && found.length > F.length * 0.8, `seed ${seed}: ${found.length} of ${F.length} far lamps have a near window`);
  }
});

test('the laws change the result', () => {
  const size = (laws) => tower(dice(3), laws).position;
  for (const k of ['order', 'hardness', 'growth', 'age', 'gravity', 'density', 'scale'])
    assert.notDeepEqual(size({ [k]: 0 }), size({ [k]: 1 }), k);
});
