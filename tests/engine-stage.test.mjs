import test from 'node:test';
import assert from 'node:assert/strict';
import { analyse } from '../static/muviz/analyse.js';
import { Way } from '../static/muviz/engine/stage/way.js';
import { layout } from '../static/muviz/engine/stage/layout.js';
import { Operator } from '../static/muviz/engine/stage/operator.js';
import { lawsOf } from '../static/muviz/engine/laws.js';
import { airOf, lightAt } from '../static/muviz/engine/air.js';
import { direct } from '../static/muviz/engine/director.js';
import { GROUNDS } from '../static/muviz/engine/story.js';
import { measure, faults, blame, LOOK } from '../static/muviz/engine/judge.js';
import { EDM, BALLAD, SR } from './synth.mjs';

const [edm, ballad] = [EDM, BALLAD].map((make) => { const s = make(); return analyse(s.L, s.R, SR); }), TRAITS = ['power', 'tender', 'dance', 'machine', 'raw', 'wordy', 'sung', 'bright', 'weight', 'room', 'drama', 'restless', 'joy', 'sorrow', 'wild', 'dark'];
const profile = (more = {}) => ({ traits: { ...Object.fromEntries(TRAITS.map((t) => [t, 0.5])), ...more }, images: {}, words: { trust: 0, feel: 0 } }), hills = (x, z) => 4 * Math.sin(x / 40) * Math.cos(z / 55);

test('the way is smooth, always goes on, and is faster where the song is stronger', () => {
  for (const map of [edm, ballad]) for (const seed of [3, 77]) {
    const w = new Way(map, seed, { height: (t, x, z) => hills(x, z) + 14 }); let last = w.at(0);
    for (let t = 0.05; t < map.duration; t += 0.05) { const p = w.at(t), d = Math.hypot(p.x - last.x, p.y - last.y, p.z - last.z); assert.ok(d < 1.5, `a jump of ${d.toFixed(2)} m at ${t.toFixed(1)}`); assert.ok(p.z >= last.z - 1e-9, 'it turns back'); last = p; }
  }
  const S = edm.sections, high = S.reduce((a, b) => (b.energy > a.energy ? b : a)), low = S.reduce((a, b) => (b.energy < a.energy ? b : a)), w = new Way(edm, 5), mid = (s) => w.at((s.start + s.end) / 2).speed; assert.ok(mid(high) > mid(low) * 1.6);
});

test('nothing is built on the way, bridges cross above it, and the same seed builds the same place', () => {
  const w = new Way(edm, 9, { height: (t, x, z) => hills(x, z) + 14 }), make = () => layout({ way: w, laws: { density: 0.7, order: 0.4, age: 0.5 }, seed: 9, kit: { towers: 5, small: 6, bridges: 2 }, ground: hills }), a = make(); assert.deepEqual(a, make()); assert.ok(a.towers.length > 60);
  for (const o of a.towers) assert.ok(w.distanceTo(o.x, o.z, 2) > o.radius + 10, 'a tower stands on the way');
  for (const b of a.bridges) for (let k = 0; k <= 4; k++) { const x = b.x + Math.sin(b.turn) * 50 * b.long * k / 4, z = b.z + Math.cos(b.turn) * 50 * b.long * k / 4; if (w.distanceTo(x, z, 2) < 8) assert.ok(b.y - 17 > hills(x, z) + 20, 'a bridge hangs in the way'); }
});

test('the judge wants to see the hero, and would rather have a small fault than lose it', () => {
  const W = LOOK.width, H = LOOK.height, a = new Uint8Array(W * H * 4); for (let i = 0; i < W * H; i++) a.fill((Math.abs(Math.sin(i * 12.9) * 43758.5) % 1) * 255, i * 4, i * 4 + 4); const m = measure(a);
  assert.deepEqual(faults(m, { hero: { alone: 0.02, seen: 0.019 } }), []); assert.deepEqual(faults(m, { hero: { alone: 0.02, seen: 0.01 } }), ['hidden']); assert.deepEqual(faults(m, { hero: { alone: 0, seen: 0 } }), ['no hero']); assert.deepEqual(faults(m, { hero: { alone: 0.9, seen: 0.9 } }), ['too close']);
  assert.ok(blame(['mirrored', 'flat'], { alone: 0.1, seen: 0.1 }) < blame(['hidden'], { alone: 0.1, seen: 0.02 }));
});

test('nothing hangs in the way of the hero, however low it flies', () => {
  for (const seed of [9, 40]) for (const lift of [6, 14]) { const w = new Way(edm, seed, { height: (t, x, z) => hills(x, z) + lift }), { bridges } = layout({ way: w, laws: { density: 0.8, order: 0.3, age: 0.5 }, seed, kit: { towers: 5, small: 6, bridges: 2 }, ground: hills, corridor: 17, high: 6 });
    for (const b of bridges) for (let k = 0; k <= 12; k++) { const x = b.x + Math.sin(b.turn) * 50 * b.long * k / 12, z = b.z + Math.cos(b.turn) * 50 * b.long * k / 12, n = w.nearest(x, z, 2); assert.ok(n.distance > 6 || b.y - 17 > n.y + 4, `a bridge ${(b.y - n.y).toFixed(1)} m above the way`); } }
});

test('the camera never stands inside anything or under the ground, and the hero is seen', () => {
  const p = profile({ tender: 0.8 }), treatment = direct({ profile: p, map: edm, seed: 21 }), w = new Way(edm, 21, { height: (t, x, z) => hills(x, z) + 14 }), places = layout({ way: w, laws: { density: 0.6 }, seed: 21, kit: { towers: 5, small: 6, bridges: 0 }, ground: hills }), solids = places.towers.map((o) => ({ x: o.x, z: o.z, radius: o.radius, low: -1e4, top: o.y + 60 * o.tall })), op = new Operator({ way: w, shots: treatment.shots, hero: { size: 24, rise: 0, back: 0 }, solids, ground: hills, seed: 21 }); let hidden = 0, all = 0;
  for (let t = 0.2; t < edm.duration; t += 0.25) { const v = op.at(t), h = w.at(t); for (const n of [...v.p, ...v.f, ...v.u, v.fov, v.focus]) assert.ok(Number.isFinite(n)); assert.ok(!op.inside(v.p, 0), `inside a tower at ${t}`); assert.ok(v.p[1] > hills(v.p[0], v.p[2]) + 0.5, `under the ground at ${t}`); all++; if (op.blocked(v.p, [h.x, h.y, h.z])) hidden++; }
  assert.ok(hidden / all < 0.12, `the hero is hidden ${(hidden / all * 100).toFixed(0)}% of the time`);
});

test('every kind of ground has laws and air of its own, and real numbers in them', () => {
  for (const ground of Object.keys(GROUNDS)) for (const t of [{}, { power: 1, raw: 1, dark: 1 }, { tender: 1, sung: 1, joy: 1, dark: 0 }]) { const laws = lawsOf(profile(t), ground), air = airOf({ cast: { ground } }, laws); assert.equal(Object.keys(laws).length, 12); for (const [k, v] of Object.entries(laws)) assert.ok(v >= 0 && v <= 1, `${ground} ${k} ${v}`); for (const v of Object.values(air).flat()) assert.ok(Number.isFinite(v) && v >= -1, ground); }
  assert.ok(lawsOf(profile(), 'deep').wetness > 0.9 && lawsOf(profile(), 'sand').wetness < 0.2);
});

test('light follows the story: held back before the great moment, open on it', () => {
  const arc = [{ role: 'alone', start: 0, end: 20 }, { role: 'gather', start: 20, end: 40 }, { role: 'peak', start: 40, end: 60 }], open = (t) => lightAt(arc, t, 0.5).open; assert.ok(open(39) < 0.5 && open(41) > 1.8); assert.ok(open(40.02) < open(40.3), 'it opens in a moment, not in a jump');
});

test('the judge knows a good picture from a black, an empty and a mirrored one', () => {
  const { width: W, height: H } = LOOK, make = (f) => { const a = new Uint8Array(W * H * 4); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) a.fill(Math.max(0, Math.min(255, f(x, y) * 255)), (y * W + x) * 4, (y * W + x) * 4 + 4); return faults(measure(a)); }, rough = (x, y) => Math.abs(Math.sin(x * 12.9 + y * 78.2) * 43758.5) % 1;
  const scene = (x, y) => 0.15 + 0.5 * (x / W) + 0.25 * rough(x, y) - (x > 60 && y > 20 ? 0.3 : 0); assert.deepEqual(make(scene), []);
  assert.ok(make(() => 0.01).includes('black')); assert.ok(make((x) => 0.3 + x * 0.001).includes('empty')); assert.ok(make((x, y) => scene(Math.min(x, W - 1 - x), y)).includes('mirrored'));
});
