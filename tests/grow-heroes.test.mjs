import test from 'node:test';
import assert from 'node:assert/strict';
import { dice } from '../static/muviz/voyage/maths.js';
import * as machines from '../static/muviz/engine/grow/machines.js';
import * as flyers from '../static/muviz/engine/grow/flyers.js';

const LAWS = ['order', 'hardness', 'growth', 'age', 'gravity', 'density', 'openness', 'scale', 'wetness', 'warmth', 'darkness', 'restlessness'], all = (v) => Object.fromEntries(LAWS.map((k) => [k, v]));
const finite = (list, name) => { for (const v of list) if (!Number.isFinite(v)) assert.fail(`${name}: a number that is none`); };

test('machines: whole, finite, the same for the same seed, and lighter from far away', () => {
  for (const name of ['car', 'train', 'walker', 'drum']) for (const laws of [all(0), all(0.5), all(1)]) {
    const near = machines[name](dice(7), laws, { detail: 1 }), far = machines[name](dice(7), laws, { detail: 0 }), again = machines[name](dice(7), laws, { detail: 1 });
    for (const s of [near, far]) { finite(s.position, name); finite(s.normal, name); finite(s.tone, name); const corners = s.position.length / 3; assert.ok(s.index.length > 30, name); for (const i of s.index) if (i >= corners) assert.fail(`${name}: a face without a corner`); assert.ok(s.lights.length, `${name} has no light`); assert.ok(s.bones.length, `${name} can't move`); }
    assert.deepEqual(near.position, again.position); assert.ok(far.index.length < near.index.length * 0.35, `${name} is too heavy from far away`);
  }
});

test('machines: posing them for any moment gives real numbers', () => {
  for (const name of ['car', 'train', 'walker', 'drum']) { const s = machines[name](dice(3), all(0.5)); for (const t of [0, 1.7, 95.3]) { const matrices = machines.pose(s, { time: t, distance: t * 6, strikes: [] }); finite(Array.from(matrices).flat(Infinity).filter((v) => typeof v === 'number'), name); } }
});

test('soft heroes: they move, and a moment looks the same whether it was reached by playing or by jumping', () => {
  const corners = (h) => h.sheets.flatMap((s) => Object.values(s).filter((v) => v instanceof Float32Array).map((v) => Float32Array.from(v)));
  for (const name of ['cloth', 'dancer', 'pages', 'lantern', 'bird', 'wolf']) {
    const a = flyers[name](dice(7), all(0.5)), b = flyers[name](dice(7), all(0.5)); for (let t = 0; t < 3; t += 0.25) a.move(t); a.move(3); const played = corners(a); b.move(3); const jumped = corners(b); played.forEach((v, i) => finite(v, name)); assert.deepEqual(played, jumped, name);
    a.move(4); assert.notDeepEqual(corners(a), jumped, `${name} stands still`);
  }
});

test('soft heroes: nothing turns over from one picture to the next, not even in their great gesture', () => {
  for (const name of ['cloth', 'dancer', 'pages', 'lantern', 'bird', 'wolf']) for (const seed of [7, 31]) {
    const h = flyers[name](dice(seed), all(0.5), { detail: 0 }), dt = 1 / 60, was = h.sheets.map((s) => s.position.slice()), step = h.sheets.map((s) => new Float32Array(s.position.length)); let wild = 0, seen = 0;
    // From before the gesture until after it. Sparks are left out: they go out in one place and are lit in another.
    for (let t = 5, first = 0; t < 14; t += dt, first++) { h.move(t); h.sheets.forEach((s, k) => { if (s.look === 'spark') return; const p = s.position, q = was[k], d = step[k]; for (let i = 0; i < p.length; i += 3) { const x = p[i] - q[i], y = p[i + 1] - q[i + 1], z = p[i + 2] - q[i + 2]; if (first > 1) { seen++; if (Math.hypot(x - d[i], y - d[i + 1], z - d[i + 2]) > 0.3) wild++; } d[i] = x; d[i + 1] = y; d[i + 2] = z; } q.set(p); }); }
    assert.ok(wild / seen < 5e-5, `${name}, seed ${seed}: ${wild} of ${seen} corners jump`);
  }
});
