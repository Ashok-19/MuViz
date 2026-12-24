import test from 'node:test';
import assert from 'node:assert/strict';
import { analyse } from '../static/muviz/analyse.js';
import { direct } from '../static/muviz/engine/director.js';
import { onAt, PIECES } from '../static/muviz/engine/acts.js';
import { steps, figure, JOINTS } from '../static/muviz/engine/grow/people.js';
import { buildWorld } from '../static/muviz/engine/world.js';
import { lawsOf } from '../static/muviz/engine/laws.js';
import { GROUNDS } from '../static/muviz/engine/story.js';
import { READY } from '../static/muviz/engine/heroes.js';
import { EDM, SR } from './synth.mjs';

const s = EDM(), map = analyse(s.L, s.R, SR), TRAITS = ['power', 'tender', 'dance', 'machine', 'raw', 'wordy', 'sung', 'bright', 'weight', 'room', 'drama', 'restless', 'joy', 'sorrow', 'wild', 'dark'], profile = (more) => ({ traits: { ...Object.fromEntries(TRAITS.map((t) => [t, 0.5])), ...more }, images: {}, words: { trust: 0, feel: 0 } });
const PARTY = profile({ dance: 0.95, joy: 0.9, power: 0.8, tender: 0.1, restless: 0.8 }), SOFT = profile({ tender: 0.95, sung: 0.9, dance: 0.15, power: 0.15, joy: 0.3, room: 0.8, restless: 0.1 }), film = (p, seed, more) => direct({ profile: p, map, seed, can: READY, ...more });

test('the great moment brings the most, never more than three things are on, and soft beginnings stay alone with the hero', () => {
  for (const p of [PARTY, SOFT]) for (let seed = 1; seed < 12; seed++) { const t = film(p, seed), total = (a) => Object.values(a).reduce((x, y) => x + y, 0), peak = t.arc.findIndex((a) => a.role === 'peak'); for (const [i, a] of t.arc.entries()) { if (['alone', 'quiet', 'last'].includes(a.role)) assert.deepEqual(t.acts[i], {}); assert.ok(total(t.acts[i]) <= total(t.acts[peak]) + 1e-9); assert.ok(Object.keys(t.acts[i]).length <= 3); } }
});

test('a party dances, a soft song never gets disco lights or fire, and nothing appears where it cannot be', () => {
  for (let seed = 1; seed < 25; seed++) { const all = (t) => new Set(t.acts.flatMap((a) => Object.keys(a))), party = film(PARTY, seed, { where: ['city'] }), soft = all(film(SOFT, seed)); assert.ok(all(party).has('parade')); for (const k of ['parade', 'jets', 'fireworks']) assert.ok(!soft.has(k), k);
    for (const ground of Object.keys(GROUNDS)) for (const k of all(film(PARTY, seed, { where: [ground] }))) assert.ok(!PIECES[k].not.includes(ground), `${k} on ${ground}`); }
});

test('the camera also goes among the people, and always comes back to the hero', () => {
  const p = film(PARTY, 3, { where: ['city'] }); assert.ok(p.shots.some((x) => x.on === 'crowd')); assert.ok(p.shots.filter((x) => !x.on).length >= p.shots.length / 3);
});

test('the film is one take that only cuts where the music tears, and it never jumps or races', () => {
  for (const [p, seed, where, can] of [[PARTY, 3, ['city'], ['masks']], [SOFT, 5, ['deep'], ['whale']], [PARTY, 8, ['sand'], ['car']]]) {
    const t = film(p, seed, { where, can }), w = buildWorld({ map, treatment: t, laws: lawsOf(p, where[0]), seed }); let was = null, take = null, cuts = 0;
    for (let x = 0; x < map.duration - 0.1; x += 1 / 30) { const v = w.operator.at(x), h = w.way.at(x), rel = [v.p[0] - h.x, v.p[1] - h.y, v.p[2] - h.z]; for (const n of [...v.p, ...v.f, ...v.u, v.fov, v.focus]) assert.ok(Number.isFinite(n)); if (v.take !== take) { cuts++; take = v.take; was = null; }
      if (was) { const fast = Math.hypot(...rel.map((c, i) => c - was.rel[i])) * 30, turn = Math.acos(Math.min(1, v.f.reduce((n, c, i) => n + c * was.f[i], 0))) * 30 * 57.3; assert.ok(fast < 80, `${where}: ${fast.toFixed(0)} metres a second at ${x.toFixed(1)}`); assert.ok(turn < 170, `${where}: it turns ${turn.toFixed(0)} degrees a second at ${x.toFixed(1)}`); } was = { rel, f: v.f }; }
    assert.ok(cuts <= 1 + t.shots.length / 3 + 1, `${cuts} cuts in ${t.shots.length} shots`);
  }
});

test('pieces come and go smoothly, except on the blow and the peak', () => {
  const t = film(PARTY, 4, { where: ['city'] }); let was = onAt(t.acts, t.arc, 0, 2); for (let x = 0.05; x < map.duration; x += 0.05) { const on = onAt(t.acts, t.arc, x, 2), role = t.arc.findLast((a) => a.start <= x).role; for (const k in PIECES) { assert.ok((on[k] || 0) >= 0 && (on[k] || 0) <= 1); if (!['peak', 'blow'].includes(role)) assert.ok(Math.abs((on[k] || 0) - (was[k] || 0)) < 0.12, `${k} at ${x}`); } was = on; }
});

test('people are whole, and their steps never tear them apart', () => {
  const g = figure(), n = g.position.length / 3; assert.ok(g.index.length / 3 < 5000 && figure({ detail: 0 }).index.length / 3 < 900); for (const v of [...g.position, ...g.normal]) assert.ok(Number.isFinite(v)); for (let i = 0; i < n; i++) assert.ok(Number.isInteger(g.tone[i * 4 + 3]) && g.tone[i * 4 + 3] < JOINTS.length, `corner ${i} has no part`);
  const at = (m, q, p) => [0, 1, 2].map((j) => m[q * 16 + j] * p[0] + m[q * 16 + 4 + j] * p[1] + m[q * 16 + 8 + j] * p[2] + m[q * 16 + 12 + j]), parent = [-1, 0, 0, 0, 2, 3, 0, 0, 6, 7]; let last = null;
  for (let b = 0; b < 70; b += 0.05) { const m = steps(b, new Float32Array(160)); for (let q = 1; q < 10; q++) { const a = at(m, q, JOINTS[q]), c = at(m, parent[q], JOINTS[q]); assert.ok(Math.hypot(a[0] - c[0], a[1] - c[1], a[2] - c[2]) < 1e-3, `part ${q} came loose at beat ${b}`); } const head = at(m, 1, [0, 1.7, 0]); if (last) assert.ok(Math.hypot(...head.map((v, i) => v - last[i])) < 0.12, `a jump at beat ${b.toFixed(2)}`); last = head; }
});

test('the giant has open ground', () => {
  const GREAT = profile({ drama: 0.95, room: 0.9, weight: 0.9, dance: 0.2, joy: 0.2 }); for (const seed of [2, 9]) { const t = film(GREAT, seed, { where: ['city'] }), w = buildWorld({ map, treatment: t, laws: lawsOf(GREAT, 'city'), seed }); assert.ok(w.giant); for (const [a, b] of w.giant.spans) for (let x = a; x < b; x += 1) { const g = w.giant.at(x); assert.ok(!w.operator.inside([g.x, w.land.height(g.x, g.z) + 4, g.z], 0), `the giant stands in a tower at ${x}`); } }
});
