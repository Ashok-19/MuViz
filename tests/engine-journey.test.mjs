import test from 'node:test';
import assert from 'node:assert/strict';
import { analyse } from '../static/muviz/analyse.js';
import { direct } from '../static/muviz/engine/director.js';
import { unlike } from '../static/muviz/engine/journey.js';
import { Front, risen, fresh, REACH } from '../static/muviz/engine/growth.js';
import { buildWorld } from '../static/muviz/engine/world.js';
import { lawsOf } from '../static/muviz/engine/laws.js';
import { GOES } from '../static/muviz/engine/story.js';
import { READY } from '../static/muviz/engine/heroes.js';
import { trace, differs, SEEN, LOOK } from '../static/muviz/engine/judge.js';
import { EDM, SR } from './synth.mjs';

const s = EDM(), map = analyse(s.L, s.R, SR), TRAITS = ['power', 'tender', 'dance', 'machine', 'raw', 'wordy', 'sung', 'bright', 'weight', 'room', 'drama', 'restless', 'joy', 'sorrow', 'wild', 'dark'], traits = (more) => ({ ...Object.fromEntries(TRAITS.map((t) => [t, 0.5])), ...more });
const profile = (more, parts) => ({ traits: traits(more), images: {}, words: { trust: 0, feel: 0 }, parts }), film = (p, seed, more) => direct({ profile: p, map, seed, can: READY, ...more }), PARTY = profile({ dance: 0.95, joy: 0.9 }), SOFT = profile({ tender: 0.95, sung: 0.9, dance: 0.1, joy: 0.2 });

test('a song passes through several places, without a gap, and only where its hero can go', () => {
  for (const p of [PARTY, SOFT]) for (let seed = 1; seed < 16; seed++) {
    const { journey: j, cast } = film(p, seed); assert.ok(j.length >= 3 && j.length <= 8, `${j.length} places`); assert.equal(j[0].from, 0); assert.ok(Math.abs(j[j.length - 1].to - map.sections[map.sections.length - 1].end) < 0.01); assert.equal(j[0].ground, cast.ground);
    j.forEach((c, i) => { assert.ok(c.to - c.from > 8, `only ${(c.to - c.from).toFixed(1)} s`); assert.ok(GOES[cast.hero].includes(c.ground) || !i, `${cast.hero} on ${c.ground}`); if (i) { assert.equal(c.from, j[i - 1].to); assert.notEqual(c.ground, j[i - 1].ground); assert.ok(unlike(c, j[i - 1]) > 0.12, `${j[i - 1].ground} and ${c.ground} look alike`); } });
  }
});

test('the same song goes the same way again, and another one goes elsewhere', () => {
  const say = (t) => t.journey.map((c) => c.ground + c.hour).join(); assert.equal(say(film(PARTY, 4)), say(film(PARTY, 4))); const all = new Set(); for (let seed = 1; seed < 13; seed++) all.add(say(film(seed % 2 ? PARTY : SOFT, seed))); assert.ok(all.size >= 11, `${all.size} of 12`);
});

test('what is sung in a part decides where that part happens', () => {
  const count = (images) => { let n = 0; for (let seed = 1; seed < 20; seed++) { const t = film(profile({}, map.sections.map((q, i) => ({ start: q.start, end: q.end, label: i, traits: traits(), images: i > 0 ? images : {} }))), seed, { can: ['bird'] }); n += t.journey.some((c, i) => i && c.ground === 'ice'); } return n; };
  assert.ok(count({ ice: 1 }) > count({ fire: 1 }) + 4, `${count({ ice: 1 })} against ${count({ fire: 1 })}`);
});

test('a front leaps on the beat, only ever grows, and arrives in time', () => {
  const beats = Array.from({ length: 60 }, (_, i) => i * 0.5), f = new Front({ at: 10, long: 6, x: 3, z: 4, beats }); let was = -1; for (let t = 9; t < 17; t += 0.02) { const R = f.radius(t); assert.ok(R >= was - 1e-9); was = R; } assert.equal(f.radius(10), 0); assert.equal(f.radius(16), REACH);
  for (const d of [5, 60, 300]) assert.ok(Math.abs(f.radius(f.when(d)) - d) < 1.5); const fast = (t) => f.radius(t + 0.05) - f.radius(t); assert.ok(fast(13.01) > 4 * fast(13.44), 'it nearly rests before the next beat');
  assert.equal(f.share(100, 0, 9.9), 0); assert.equal(f.share(100, 0, 16), 1); const o = { born: 5, gone: 9 }; assert.equal(risen(o, 4.9), 0); assert.ok(risen(o, 7) > 0.95); assert.equal(risen(o, 10), 0); assert.ok(fresh(o, 5.05) > 0.8 && fresh(o, 8) < 0.05);
});

test('things come on the drums, the old place goes when the new one arrives, and nothing stands in the lens', () => {
  for (const [p, seed, can] of [[PARTY, 3, ['masks']], [SOFT, 5, ['whale']]]) {
    const treatment = film(p, seed, { can }), w = buildWorld({ map, treatment, laws: lawsOf(p, treatment.cast.ground), seed }), hits = [...w.score.kicks, ...w.score.snares, ...w.score.pulses].map((h) => h.t); assert.equal(w.realms.length, treatment.journey.length);
    w.realms.forEach((q, k) => {
      const came = w.fronts[k - 1], goes = w.fronts[k]; for (const o of [...q.towers, ...q.small]) { assert.ok(o.born < o.gone + 1e-6); if (came) assert.ok(o.born >= came.at - 1e-6, 'it was there before its place'); if (goes) assert.ok(o.gone <= goes.done + 1e-6, 'it stayed behind'); }
      const own = [...q.towers, ...q.small].filter((o) => o.born > (came ? came.done : 0)), on = own.filter((o) => hits.some((h) => o.born > h - 0.02 && o.born < h + 0.28)).length; assert.ok(on >= own.length * 0.75, `${on} of ${own.length} on a beat`);
      // Something new comes all through the stay, not only when one arrives.
      const late = [...q.towers, ...q.small].filter((o) => o.born > q.from + 0.35 * (q.to - q.from)).length; assert.ok(late > 0 || q.towers.length + q.small.length < 5, `${q.ground}: nothing new`);
    });
    for (let t = 0.5; t < map.duration - 1; t += 0.5) { const e = w.operator.at(t).p, k = w.at(t); for (const q of [w.realms[k - 1], w.realms[k]]) for (const o of q?.small ?? []) if (!o.grows && o.born < t && o.gone > t && o.top > e[1]) assert.ok(Math.hypot(o.x - e[0], o.z - e[2]) > o.radius, `something in the lens at ${t}`); }
    // The ground under the hero does not jump while the place around it changes.
    for (const f of w.fronts) for (let t = f.at - 1; t < f.done + 1; t += 0.1) { const h = w.way.at(t); assert.ok(h.y > w.land.height(h.x, h.z, t) - 0.3, `under the ground at ${t.toFixed(1)}`); }
  }
});

test('the judge knows a picture it has already seen', () => {
  const { width: W, height: H } = LOOK, make = (f) => { const a = new Uint8Array(W * H * 4); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) f(x / W, y / H).forEach((v, c) => { a[(y * W + x) * 4 + c] = v * 255; }); return trace(a); };
  const desert = make((x, y) => [0.8 - 0.3 * y, 0.5 - 0.2 * y, 0.3]), again = make((x, y) => [0.78 - 0.3 * y, 0.52 - 0.2 * y, 0.3 + 0.02 * x]), sea = make((x, y) => [0.1, 0.3 + 0.2 * y, 0.5]); assert.ok(differs(desert, again) < SEEN); assert.ok(differs(desert, sea) > 2 * SEEN);
});
