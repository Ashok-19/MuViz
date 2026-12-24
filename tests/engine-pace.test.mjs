import test from 'node:test';
import assert from 'node:assert/strict';
import { Pace } from '../static/muviz/engine/draw/pace.js';

/** Plays for some seconds on a screen, with a graphics card that needs `cost(share)` milliseconds for a picture. A cut comes every 4 s. */
function play(hertz, cost, seconds = 40) {
  const pace = new Pace(), tick = 1000 / hertz, gaps = []; let free = 0, cut = 4000, n = 0; for (let i = 0; i < 10; i++) pace.watch((i - 10) * tick);
  for (let now = 0; now < seconds * 1000; now += tick) { if (now < free) continue; if (now > cut) { pace.settle(); cut += 4000; } const ms = pace.due(now); if (ms) { free = now + cost(pace.share) + (n++ * 7 % 10) * 0.3; if (now > seconds * 500) gaps.push(ms); } }
  return { share: pace.share, mean: gaps.reduce((a, b) => a + b, 0) / gaps.length, spread: Math.max(...gaps) - Math.min(...gaps) };
}

test('a fast card gives 60 or more, in full size', () => {
  for (const hertz of [60, 144]) { const r = play(hertz, () => 9); assert.equal(r.share, 1); assert.ok(r.mean < 17, `${r.mean}`); assert.ok(r.spread < 0.1); }
});

test('a middling card holds one even rhythm instead of stumbling, in full size', () => {
  for (const [hertz, ms] of [[60, 18], [60, 22], [60, 26], [75, 14], [75, 22], [144, 15], [144, 18], [144, 22], [144, 26]]) { const r = play(hertz, () => ms); assert.equal(r.share, 1); assert.ok(r.mean < 36, `${hertz} Hz, ${ms} ms: ${r.mean}`); assert.ok(r.spread < 0.1, `${hertz} Hz, ${ms} ms stumbles by ${r.spread}`); }
});

test('a slow card draws fewer points, but never below 70 percent', () => {
  const r = play(60, (share) => 14 + 34 * share * share); assert.equal(r.share, 0.7); assert.ok(r.mean < 36, `${r.mean}`); assert.equal(play(60, () => 90).share, 0.7);
});
