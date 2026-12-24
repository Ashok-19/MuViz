import test from 'node:test';
import assert from 'node:assert/strict';
import { analyse } from '../static/muviz/analyse.js';
import { Journey, RATE, intensities } from '../static/muviz/voyage/journey.js';
import { read } from '../static/muviz/world/read.js';
import { LOOKS, lean, between } from '../static/muviz/voyage/looks.js';
import { EDM, BALLAD, RAP, SR } from './synth.mjs';

const maps = Object.fromEntries(Object.entries({ edm: EDM, ballad: BALLAD, rap: RAP }).map(([name, make]) => { const s = make(); return [name, analyse(s.L, s.R, SR)]; }));
const plan = (map, info = {}) => new Journey(map, { temper: read(map, info), ...info });
const each = (fn) => { for (const [name, map] of Object.entries(maps)) for (const seed of [undefined, 11, 4242]) fn(plan(map, { seed }), `${name}/${seed}`); };
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

test('the same song always leads over the same sea; another song over another one', () => {
  const a = plan(maps.edm, {}), b = plan(maps.edm, {}), c = plan(maps.rap, {});
  assert.deepEqual(a.rocks, b.rocks); assert.deepEqual(a.camera(20), b.camera(20)); assert.notDeepEqual(a.rocks.slice(0, 5), c.rocks.slice(0, 5));
});

test('the camera is one unbroken take: it never jumps, never dips under the water, and is never mirrored', () => each((j, id) => {
  let last = null;
  for (let t = 0; t < j.duration; t += 1 / 30) {
    const c = j.camera(t);
    for (const v of [...c.p, ...c.f, ...c.r, ...c.u, c.fov]) assert.ok(Number.isFinite(v), `${id} at ${t}`);
    assert.ok(c.p[1] > 2.5, `${id}: ${c.p[1]} m above the sea at ${t}`);
    assert.ok(Math.abs(dot(c.f, c.r)) < 1e-6 && Math.abs(dot(c.r, c.u)) < 1e-6, id);
    // Right-handed: looking along f with u up, r points to the right.
    const cross = [c.f[1] * c.u[2] - c.f[2] * c.u[1], c.f[2] * c.u[0] - c.f[0] * c.u[2], c.f[0] * c.u[1] - c.f[1] * c.u[0]];
    assert.ok(dot(cross, c.r) > 0.99, `${id}: left and right are swapped`);
    if (last) { assert.ok(Math.hypot(...c.p.map((v, i) => v - last.p[i])) < 2.2, `${id}: a jump at ${t.toFixed(2)}`); assert.ok(dot(c.f, last.f) > 0.9985, `${id}: a jerk at ${t.toFixed(2)}`); }
    last = c;
  }
}));

test('the way is clear: no rock but a gate stands on the route', () => each((j, id) => {
  for (const rock of j.rocks) {
    if (rock.gate) continue;
    for (let i = 0; i < j.length; i += 2) {
      const d = Math.hypot(j.x[i] - rock.x, j.z[i] - rock.z);
      assert.ok(d > rock.size * 0.62 + 5, `${id}: a rock of ${rock.size.toFixed(1)} m is ${d.toFixed(1)} m from the route at ${(i / RATE).toFixed(1)} s`);
    }
  }
}));

test('a gate opens at every drop', () => {
  const j = plan(maps.edm, {}); assert.ok(maps.edm.drops.length);
  for (const d of maps.edm.drops) assert.ok(j.rocks.some((rock) => rock.gate && Math.abs(rock.t - d.t) < 0.1), `no gate at ${d.t}`);
});

test('a song that is loud from end to end still has quieter and louder parts', () => {
  const parts = [0.9, 0.95, 0.88, 1].map((energy, i) => ({ start: i * 20, end: i * 20 + 20, energy })), f = intensities(parts);
  assert.ok(Math.max(...f) - Math.min(...f) > 0.3); assert.equal(f.indexOf(Math.max(...f)), 3);
});

test('loud parts travel faster over a rougher sea', () => {
  const j = plan(maps.edm, {}), S = maps.edm.sections, high = S.reduce((a, b) => (b.energy > a.energy ? b : a)), low = S.reduce((a, b) => (b.energy < a.energy ? b : a)), mid = (s) => (s.start + s.end) / 2;
  assert.ok(j.route(mid(high)).speed > j.route(mid(low)).speed * 1.5); assert.ok(j.weather(mid(high)).waves > j.weather(mid(low)).waves * 1.5);
});

test('the camera is at the water when a drop lands, and gets there without a jump', () => {
  const j = plan(maps.edm, { seed: 11 });
  for (const d of maps.edm.drops) { const at = j.camera(d.t).p[1], waves = j.weather(d.t).waves; assert.ok(at < 5.5 + 1.8 * waves, `${at.toFixed(1)} m high at the drop`); }
});

test('colours stay real colours, however far a look is turned or mixed', () => {
  const names = Object.keys(LOOKS);
  for (const a of names) for (const b of names) for (const k of [0, 0.3, 1]) { const m = between(lean(a, 0.3), lean(b, -0.3), k); for (const c of ['zenith', 'horizon', 'glow', 'sun', 'cloud', 'sea', 'spark']) for (const v of m[c]) assert.ok(Number.isFinite(v) && v >= 0 && v < 1.6, `${a} ${b} ${c} ${v}`); }
});
